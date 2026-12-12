// Folders that the tests make in the folder for temporary files, and take away again (H1): every
// run used to leave its own behind, tens of thousands of them by now.
//
// Each one is made here, right in that folder, by a name that starts with "starbench" and ends in
// letters of chance (`mkdtemp`). It is taken away as the process of its file of tests ends, or, for
// a test that asks for that, as soon as that test is over; and only while it is still the folder
// that was made (`printOf`). Not by a hook of the file: one that is set as the file is read runs as
// soon as the tests above a top-level `await` are over, before what is made below it.
//
// It goes as the app takes away a worktree (src/main/delete-folder.ts), at once and not with `fs.rm`:
// the tests put links, junctions, names with half a character and links to other computers into
// their folders, and `fs.rm` of Node and Electron goes into a junction and deletes what it leads to.
// Here, only what is listed is gone through. Everything that is not listed as a file is asked to
// go as an empty folder first, and a link of whatever kind then goes itself; only a folder with
// something in it says that it has (`ENOTEMPTY`), and only that is gone into. Nothing is followed,
// so no link to another computer is asked about either. Names are kept as the bytes they are told
// as. What cannot be deleted, because another program holds it, stays where it is, and nothing is
// said of it: the tests are about something else.

import syncFs from 'node:fs'
import type { Dirent } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'

/**
 * The functions of `fs` as they are when this file is read. A test can put others in their place
 * (`syncBuiltinESMExports`), and one that failed can leave them there: nothing is deleted by those.
 */
const { lstatSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync } = syncFs

/** Where a folder is made: right in the folder for temporary files, by a name of the tests' own. */
function startOf(name: string): string {
  if (!/^starbench[^\\/]*$/i.test(name)) throw new Error(`A temporary folder of the tests is named "starbench…", with no folder in its name: ${name}`)
  return path.join(os.tmpdir(), name)
}

/** What tells a folder from any other that comes to lie at its place, as `printOf` in delete-folder.ts. Null for what is no folder, a link among it. */
function printOf(at: string | Buffer): string | null {
  try {
    const stat = lstatSync(at, { bigint: true })
    if (!stat.isDirectory()) return null
    return [stat.dev, stat.ino, process.platform === 'win32' && stat.ino !== 0n ? 0 : stat.birthtimeNs].join(' ')
  } catch {
    return null
  }
}

const SEPARATOR = Buffer.from(path.sep)
const codeOf = (err: unknown): string => (err as NodeJS.ErrnoException).code ?? ''

/** As in delete-folder.ts: something is tried again so many times, each time after a longer wait, as another program can have it open for a moment. */
const TRIED_AGAIN = 3
const WAIT_MS = 100
const PASSING = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'EMFILE', 'ENFILE'])
const pause = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/** Does something, again after a while where it could not be done for now; what still cannot be done is left as it is. */
function patiently(act: () => void, tries = TRIED_AGAIN): void {
  for (let again = 1; ; again++) {
    try {
      return act()
    } catch (err) {
      if (again > tries || !PASSING.has(codeOf(err))) return
      pause(again * WAIT_MS)
    }
  }
}

/** Takes away what is not listed as a file or a folder: a link of whatever kind, as itself, and nothing behind it. */
function dropItself(at: Buffer, tries = TRIED_AGAIN): void {
  try {
    rmdirSync(at)
  } catch (err) {
    // A link to a file is no folder to take away.
    if (['ENOENT', 'ENOTDIR'].includes(codeOf(err))) patiently(() => unlinkSync(at), tries)
    else patiently(() => rmdirSync(at), tries)
  }
}

/** Deletes what is listed in a folder, and then the folder. */
function emptyAndDelete(at: Buffer, tries = TRIED_AGAIN): void {
  let entries: Dirent<Buffer>[] = []
  patiently(() => (entries = readdirSync(at, { encoding: 'buffer', withFileTypes: true })), tries)
  for (const entry of entries) {
    const inside = Buffer.concat([at, SEPARATOR, entry.name])
    if (entry.isFile()) {
      patiently(() => unlinkSync(inside), tries)
      continue
    }
    try {
      rmdirSync(inside)
    } catch (err) {
      if (['ENOTEMPTY', 'EEXIST'].includes(codeOf(err))) emptyAndDelete(inside, tries)
      else if (['ENOENT', 'ENOTDIR'].includes(codeOf(err))) patiently(() => unlinkSync(inside), tries)
      else patiently(() => rmdirSync(inside), tries)
    }
  }
  patiently(() => rmdirSync(at), tries)
}

/**
 * Deletes a folder that a test made in a way of its own (`clear` in links.ts) as the folders made
 * here go. What lies at its place is told by the listing of the folder it lies in, as everything
 * in it is told by its own: `lstat` takes a junction by the number of the volume for a folder.
 * A folder is emptied and deleted; a link in its place goes itself, and nothing behind it is gone
 * through. Where nothing is there, nothing is done. `tries`: how often what could not be done for
 * now is tried again, each time after a longer wait that holds up everything else (0: not again).
 */
export function deleteListed(folder: string, tries = TRIED_AGAIN): void {
  const full = path.toNamespacedPath(path.resolve(folder))
  const parent = Buffer.from(path.dirname(full))
  const name = Buffer.from(path.basename(full))
  let entries: Dirent<Buffer>[] = []
  patiently(() => (entries = readdirSync(parent, { encoding: 'buffer', withFileTypes: true })), tries)
  const same = (a: Buffer): boolean => a.equals(name) || (process.platform === 'win32' && a.toString('latin1').toLowerCase() === name.toString('latin1').toLowerCase())
  const entry = entries.find((one) => same(one.name))
  if (!entry) return
  const at = Buffer.concat([parent, SEPARATOR, entry.name])
  if (entry.isFile()) patiently(() => unlinkSync(at), tries)
  else if (entry.isDirectory()) emptyAndDelete(at, tries)
  else dropItself(at, tries)
}

/** The folders made here and not taken away yet, each with what tells it from any other. */
const made = new Map<string, string | null>()

/** Takes away a folder made here, as long as it is the one that was made. One that is still there is tried again as the process ends. */
function takeAway(folder: string): void {
  const print = made.get(folder)
  const at = Buffer.from(path.toNamespacedPath(path.resolve(folder)))
  if (print !== null && print !== undefined && printOf(at) === print) emptyAndDelete(at)
  if (print === null || print === undefined || printOf(at) !== print) made.delete(folder)
}

// As the process of the file of tests ends, after everything else of it.
process.once('exit', () => {
  for (const folder of [...made.keys()]) takeAway(folder)
})

/**
 * A folder of the tests' own in the folder for temporary files, taken away as the process of the
 * file of tests ends. `name` is how its name starts: "starbench" and what the tests are about.
 *
 * With `t`, it is taken away as soon as that test is over (`t.after`), in its turn among what the
 * test asked to be done then: for a test that needs it gone by then, such as one whose program ends
 * once its file is gone (`longProgram` in waiting.ts).
 */
export async function tempFolder(name: string, t?: TestContext): Promise<string> {
  const folder = await mkdtemp(startOf(name))
  made.set(folder, printOf(folder))
  if (t) t.after(() => takeAway(folder))
  return folder
}

/** `tempFolder`, made at once: for a folder made as the file is read. */
export function tempFolderSync(name: string): string {
  const folder = mkdtempSync(startOf(name))
  made.set(folder, printOf(folder))
  return folder
}
