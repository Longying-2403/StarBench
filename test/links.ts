// Links of every kind that a test can make, each to a folder that the test has made for it.

import { execFileSync } from 'node:child_process'
import { readdirSync, rmdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { letGoOfAll } from './hold.ts'

const windows = process.platform === 'win32'

/**
 * Makes a junction that names its place by the number of the volume, and not by the letter of the
 * drive. One that a drive is mounted by does so, too. Node knows no such link: `lstat` tells of what
 * it leads to. Whether there is something is not asked as it is made.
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

/** Deletes the links to folders in a folder on Windows, however deep they lie. */
function dropLinks(dir: string): void {
  const entries = quietly(() => readdirSync(dir, { withFileTypes: true })) ?? []
  for (const entry of entries) {
    const at = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) quietly(() => rmdirSync(at))
    else if (entry.isDirectory()) dropLinks(at)
  }
}

function quietly<T>(act: () => T): T | null {
  try {
    return act()
  } catch {
    return null
  }
}

/**
 * Deletes the folder of a test. Where the test failed, there can still be links of every kind in
 * it, and files that are held, and other functions in the place of some in `fs`. On Windows,
 * `fs.rm` cannot delete each kind of link, nor what is held, and tries for minutes, or for hours.
 */
export async function clear(root: string): Promise<void> {
  letGoOfAll()
  if (windows) dropLinks(root)
  await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
