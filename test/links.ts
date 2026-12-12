// Links of every kind that a test can make, each to a folder that the test has made for it.
//
// A link a test makes leads only into folders of that test's own, never outside them: a junction by
// the number of the volume above all (`byVolume`). `clear` below goes through no link (H1). But the
// git and worktree tests still delete whole folders of theirs as they run, in many places, with
// `fs.rm` and `recursive`; and `fs.rm` can take such a junction for a folder, go into it, and
// delete what it leads to. Until those are changed too, this holds for every test.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { letGoOfAll } from './hold.ts'
import { deleteListed } from './temp-folders.ts'

const windows = process.platform === 'win32'

/**
 * Makes a junction that names its place by the number of the volume, and not by the letter of the
 * drive. One that a drive is mounted by does so, too. Node knows no such link: `lstat` tells of what
 * it leads to. Whether there is something is not asked as it is made.
 *
 * A test makes one only to a folder of its own (H1). `clear` below goes through no link, but tests
 * still delete whole folders of theirs as they run, with `fs.rm` and `recursive`; and `fs.rm` takes
 * such a junction for a folder, goes into it, and deletes what it leads to.
 */
function byVolume(target: string, at: string): void {
  const { root } = path.parse(target)
  const volume = execFileSync('mountvol.exe', [root, '/L'], { encoding: 'latin1', windowsHide: true }).trim()
  execFileSync('cmd.exe', ['/d', '/c', 'mklink', '/J', at, `${volume}${target.slice(root.length)}`], { windowsHide: true, stdio: 'ignore' })
}

const symbolic = (type: 'dir' | 'file') => (target: string, at: string): Promise<void> => fs.symlink(target, at, type)
const all: Record<string, (target: string, at: string) => unknown> = {
  'a symbolic link': symbolic('dir'),
  ...(windows ? { 'a junction': (target: string, at: string) => fs.symlink(target, at, 'junction'), 'a junction by the volume': byVolume } : {})
}

/** The kinds of links to a folder that can be made in `scratch`, by what they are called. Windows does not let everybody make a symbolic link, and not every drive has a number. */
export async function linkKinds(scratch: string): Promise<[kind: string, link: (target: string, at: string) => Promise<unknown>][]> {
  const kinds: [string, (target: string, at: string) => Promise<unknown>][] = []
  for (const [kind, make] of Object.entries(all)) {
    const link = async (target: string, at: string): Promise<unknown> => make(target, at)
    const at = path.join(scratch, 'a link to try')
    const made = await link(scratch, at).then(() => true, () => false)
    if (made) await dropLink(at)
    if (made) kinds.push([kind, link])
  }
  return kinds
}

/** Deletes a link to a folder, and nothing else. On Windows, it goes as an empty folder: Node cannot delete each of them as a link. */
export const dropLink = (at: string): Promise<void> => (windows ? fs.rmdir(at) : fs.unlink(at))

/**
 * How often a folder that is still there is gone through again, the last time after a wait of a
 * second: a program that held a file in it can take a moment to end once it is let go of.
 */
const ROUNDS = 10
const there = (at: string): Promise<boolean> => fs.lstat(at).then(
  () => true,
  () => false
)

/**
 * Deletes the folder of a test (H1). Where the test failed, there can still be links of every kind
 * in it, files that are held, and other functions in the place of some in `fs`. It goes as the
 * temporary folders of the tests go (`deleteListed` in temp-folders.ts): only what is listed is
 * gone through, a link of whatever kind goes itself and is never gone into, and what another
 * program still holds stays. `fs.rm` takes a junction by the volume (`byVolume`) for a folder, as
 * `lstat` does, went into it and deleted what it leads to.
 *
 * Each time through, nothing is tried twice. The waiting is done here, between the times, with the
 * event loop going on: a program of its own that is told to let go (`holdForReading`) is told so
 * only then, and ends only then.
 */
export async function clear(root: string): Promise<void> {
  letGoOfAll()
  for (let round = 1; ; round++) {
    deleteListed(root, 0)
    if (round > ROUNDS || !(await there(root))) return
    await new Promise((resolve) => setTimeout(resolve, round * 100))
  }
}
