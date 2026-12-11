// On Windows, git does not find all that is in a folder, though Node does:
//
//   - Windows takes dots and blanks off the end of a name as git asks for what is in a folder. So
//     git is told of what is in the folder without them, or that there is none. That is just one
//     dot, but all of them where git keeps what it has read of folders (`core.fscache`). Its
//     installer has it do so, and the app does not (git.ts). All of them count here anyway.
//   - Half a character in a name (a surrogate that stands alone) is read by git as the mark for
//     what cannot be read. It goes by that name, and finds nothing, or something else that is
//     called so.
//   - It cannot look into a folder that the person may not list.
//   - It passes over all that is called `.git` further down, be it a repository or not.
//
// None of that is in a list of changes. At most, git says that it could not open a folder. So it
// could not delete most of it with a worktree either. The app can (delete-folder.ts), and looks
// for it first. What lies too deep for git is not looked for here: git finds that where it is told to use
// long paths (`RunOptions.longPaths` in git.ts).
//
// Nor does git find what its rules take back (`!name` in a `.gitignore`) while it cannot read
// those. It says so where it cannot open the file, and that is seen to elsewhere (worktrees.ts). It
// says nothing where it can open the file, and not read it. Another program can have locked what
// is in there. So each of these files is read here.
//
// Names are kept as the bytes that they are told as. As text, one with half a character in it
// would be another one.
//
// Nothing in this file depends on Electron.

import { isUtf8 } from 'node:buffer'
import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { unreadable } from './git.ts'
import { isOwnFolder, toldByGit } from './real-path.ts'

/** As many folders as are read at the same time. */
const AT_ONCE = 32

const SEPARATOR = Buffer.from(path.sep)
const SLASH = Buffer.from('/')
/** What Windows can take off the end of a name: dots and blanks. */
const TAKEN_OFF = new Set<number | undefined>([0x2e, 0x20])
/** Whether something is called so, in letters of any case. */
const isCalled = (name: Buffer, called: string): boolean => name.length === called.length && name.toString('latin1').toLowerCase() === called

/** How often rules are read that cannot be, and how long is waited in between. */
const LOOKS = 4
const LOOK_AGAIN_MS = 50

/** Whether rules can be read. That is not asked of what cannot be opened, as git says so itself. */
async function canBeRead(full: Buffer): Promise<boolean> {
  for (let looks = 1; looks <= LOOKS; looks++) {
    if (looks > 1) await delay(LOOK_AGAIN_MS)
    const file = await fs.open(full).catch(() => null)
    const read = await file?.readFile().then(() => true, () => false)
    await file?.close()
    if (read !== false) return true
  }
  return false
}

/** A folder that is looked into. */
interface Place {
  full: Buffer
  /** Its path from the top, with `/`. Empty for the top itself. */
  name: Buffer
  /** Git does not get there. What it would find by that path is something else, its rules for what to ignore among it. */
  lost: boolean
}

/**
 * What something is that is told as a link. Windows tells more as links than links, such as a
 * folder that is kept in the cloud. One with half a character in its name cannot be told from a
 * link that Node does not know (real-path.ts), so it is not gone into, and counts as a file.
 */
async function behind(full: Buffer, at: string | null): Promise<'link' | 'folder' | 'file'> {
  const stat = await fs.lstat(full).catch(() => null)
  if (!stat || stat.isSymbolicLink()) return 'link'
  if (!stat.isDirectory() || at === null) return 'file'
  return (await isOwnFolder(at, stat)) ? 'folder' : 'link'
}

/**
 * What git for Windows does not find in a folder, up to `most` of it, by its paths from there: files
 * and links, folders that cannot be read, and what is called `.git`, but for the one right in
 * there, which is git's own. No link is gone into. Throws where rules for what is ignored can be
 * opened, and not read, in a folder that git gets to.
 *
 * `passed` are folders that are not gone into, by the bytes of their paths, as text in latin1.
 * Those can be ones that git ignores, but only by a rule for the folder itself: git also ignores
 * one where it ignores all that it finds in there.
 */
export async function missedFiles(folder: string, passed: ReadonlySet<string>, most: number): Promise<string[]> {
  const missed: string[] = []
  const lookInto = async ({ full, name, lost }: Place): Promise<Place[]> => {
    const entries = await fs.readdir(full, { encoding: 'buffer', withFileTypes: true }).catch((err: NodeJS.ErrnoException): Dirent<Buffer>[] | null => (err.code === 'ENOENT' ? [] : null))
    if (!entries) {
      missed.push(toldByGit(name) || '.')
      return []
    }
    const further: Place[] = []
    for (const entry of entries) {
      const half = !isUtf8(entry.name)
      const passedOver = name.length > 0 && isCalled(entry.name, '.git')
      const rules = !lost && isCalled(entry.name, '.gitignore')
      // That is what git finds.
      if (entry.isFile() && !lost && !half && !passedOver && !rules) continue
      const at = { full: Buffer.concat([full, SEPARATOR, entry.name]), name: name.length > 0 ? Buffer.concat([name, SLASH, entry.name]) : entry.name }
      const told = half || !isUtf8(name) ? null : path.join(folder, ...at.name.toString().split('/'))
      const kind = entry.isSymbolicLink() ? await behind(at.full, told) : entry.isDirectory() ? 'folder' : 'file'
      if (rules && kind === 'file' && !(await canBeRead(at.full))) throw unreadable(told ?? folder)
      if (passedOver || (kind !== 'folder' && (lost || half))) {
        missed.push(toldByGit(at.name))
      } else if (kind === 'folder') {
        const there = { ...at, lost: lost || half || TAKEN_OFF.has(entry.name.at(-1)) }
        if (there.lost || !passed.has(at.name.toString('latin1'))) further.push(there)
      }
    }
    return further
  }
  let places: Place[] = [{ full: Buffer.from(path.toNamespacedPath(path.resolve(folder))), name: Buffer.alloc(0), lost: false }]
  while (places.length > 0 && missed.length < most) {
    const further = await Promise.all(places.splice(-AT_ONCE).map(lookInto))
    places = places.concat(...further)
  }
  return missed.sort().slice(0, most)
}
