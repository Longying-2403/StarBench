// Deletes a folder with all that is in it, and nothing that a link in there leads to.
//
// On Windows, neither git nor Node can be left to it:
//
//   - Git for Windows before 2.54 goes into a junction as it deletes a folder, and deletes what it
//     leads to.
//   - So does `fs.rm` of Node 26, where Windows does not let the junction itself be deleted.
//   - Some junctions are told as the folder that they lead to (`isOwnFolder` in real-path.ts).
//   - Electron takes an asar archive for a folder, and keeps it open once it has looked at it, so
//     that `fs.rm` cannot delete it any more. So nothing is asked about what is listed as a file.
//
// The system is asked to delete everything else as an empty folder first (`rmdir`), and what it
// answers tells what that is. A link to a folder is deleted itself, of whatever kind it is. Only
// of a folder with something in it, it says that there is (`ENOTEMPTY`). It never says so of a
// link, so nothing else is gone into, for whatever reason it could not be deleted. Nor is anything
// changed so that it can be, such as its rights: that would be done to what a link leads to.
//
// Something else can come to lie in the place of a folder while it is gone through. So it is
// looked at again before each part of what is in it. What tells it from any other (`printOf`) was
// asked before the system said that it is a folder. What is put there in the middle of a part goes
// unseen.
//
// Names are kept as the bytes that they are told as. As text, one with half a character in it
// would be another one.
//
// Nothing in this file depends on Electron.

import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

/** Something is tried again so many times, each time after a longer wait: another program can have it open for a moment. */
const TRIED_AGAIN = 3
const WAIT_MS = 100
const PASSING = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'EMFILE', 'ENFILE'])

/** In as many folders is something deleted at the same time, and as much in each of them. */
const FOLDERS_AT_ONCE = 16
const AT_ONCE = 64

const SEPARATOR = Buffer.from(path.sep)
const codeOf = (err: unknown): string => (err as NodeJS.ErrnoException).code ?? ''

/** Thrown where something else lies in the place of a folder by now. That is not gone into. */
export class Replaced extends Error {
  at: string

  constructor(at: string) {
    super(`Something else lies in the place of this folder by now: ${at}`)
    this.at = at
  }
}

/**
 * What tells a folder from any other that comes to lie at its place. Null where there is none, and
 * for a link. Windows does not soon give a number again, where a drive has any. Otherwise, the
 * time that the folder was made at counts as well. Some drives tell the last change in it as that.
 */
export async function printOf(folder: string | Buffer): Promise<string | null> {
  const stat = await fs.lstat(folder, { bigint: true }).catch(() => null)
  if (!stat?.isDirectory()) return null
  return [stat.dev, stat.ino, process.platform === 'win32' && stat.ino !== 0n ? 0 : stat.birthtimeNs].join(' ')
}

/** What stays the same of that while things in the folder are deleted. */
const lasting = (print: string): string => print.slice(0, print.lastIndexOf(' '))

/** A path as it is told, without what stands before it for Windows to go by it as it is written. */
const told = (at: string): string => (process.platform === 'win32' ? at.replace(/^\\\\\?\\(UNC\\)?/i, (_start, share: string | undefined) => (share ? '\\\\' : '')) : at)

async function patiently<T>(act: () => Promise<T>): Promise<T> {
  for (let again = 1; ; again++) {
    try {
      return await act()
    } catch (err) {
      if (again > TRIED_AGAIN || !PASSING.has(codeOf(err))) throw err
      await delay(again * WAIT_MS)
    }
  }
}

/** Deletes what is there as an empty folder, and tells what it is where it is none. Windows says of a file that there is no such folder. */
async function deleteEmpty(at: Buffer): Promise<'deleted' | 'full' | 'no-folder'> {
  try {
    await fs.rmdir(at)
    return 'deleted'
  } catch (err) {
    if (['ENOTEMPTY', 'EEXIST'].includes(codeOf(err))) return 'full'
    if (['ENOENT', 'ENOTDIR'].includes(codeOf(err))) return 'no-folder'
    throw err
  }
}

/** Nothing has to be deleted that is gone. */
const unlessGone = (err: unknown): void => {
  if (codeOf(err) !== 'ENOENT') throw err
}

/** What all of it comes to, once none of it is at work any more. The first failure is thrown then. */
async function all<T>(work: readonly Promise<T>[]): Promise<T[]> {
  const ends = await Promise.allSettled(work)
  return ends.map((end) => {
    if (end.status === 'rejected') throw end.reason
    return end.value
  })
}

/** A folder with something in it. */
interface Full {
  at: Buffer
  print: string | null
}

/** Whether a folder is still there. Throws where something else is by now. */
async function isThere({ at, print }: Full): Promise<boolean> {
  const now = await printOf(at)
  if (now !== null && print !== null && lasting(now) === lasting(print)) return true
  if (await fs.lstat(at).then(() => true, (err: unknown) => codeOf(err) !== 'ENOENT')) throw new Replaced(at.toString())
  return false
}

/**
 * Deletes a folder, and what is in it, as long as it is the one that `print` tells of (`printOf`).
 * What is right in it by the name `last`, in small letters, goes after everything else. It is still
 * there where something else could not be deleted.
 *
 * Once that is so, nothing more is begun. It is thrown when all that had been begun has ended.
 * What somebody else deletes in the meantime is no failure. What comes to lie in a folder after it
 * was listed is not deleted: nobody has looked at that. The folder is told as one that is not empty
 * then.
 */
export async function deleteFolder(folder: string, print: string | null, last = ''): Promise<void> {
  let failed = false
  const watched = async <T>(work: Promise<T>): Promise<T> => {
    try {
      return await work
    } catch (err) {
      failed = true
      throw err
    }
  }

  let room = FOLDERS_AT_ONCE
  const waiting: (() => void)[] = []
  /** Does something in a folder once there is room for it. The last one to ask comes first, so that not all folders of a large tree are found before any is gone. */
  const withRoom = async <T>(work: () => Promise<T>): Promise<T> => {
    if (room > 0) room--
    else await new Promise<void>((go) => waiting.push(go))
    try {
      return await work()
    } finally {
      const next = waiting.pop()
      if (next) next()
      else room++
    }
  }

  /** Deletes one thing. What is told is a folder with something in it, which is left. */
  const deleteOne = async (at: Buffer, isFile: boolean): Promise<Full | null> => {
    if (failed) return null
    const print = isFile ? null : await printOf(at)
    const what = isFile ? 'no-folder' : await patiently(() => deleteEmpty(at))
    if (what === 'no-folder') await patiently(() => fs.unlink(at).catch(unlessGone))
    return what === 'full' ? { at, print } : null
  }

  const deleteFull = async (dir: Full, last: string): Promise<void> => {
    const { at } = dir
    const deleteThese = async (entries: readonly Dirent<Buffer>[]): Promise<void> => {
      const full = await withRoom(async () => {
        const found: (Full | null)[] = []
        for (let i = 0; i < entries.length && !failed && (await isThere(dir)); i += AT_ONCE) {
          const part = entries.slice(i, i + AT_ONCE)
          found.push(...(await all(part.map((entry) => watched(deleteOne(Buffer.concat([at, SEPARATOR, entry.name]), entry.isFile()))))))
        }
        return found.filter((one) => one !== null)
      })
      await all(full.map((one) => watched(deleteFull(one, ''))))
    }
    const isLast = ({ name }: Dirent<Buffer>): boolean => last !== '' && name.toString('latin1').toLowerCase() === last
    const list = (): Promise<Dirent<Buffer>[]> =>
      fs.readdir(at, { encoding: 'buffer', withFileTypes: true }).catch(async (err: unknown) => {
        if (await isThere(dir)) throw err
        return []
      })
    const entries = failed ? [] : await withRoom(() => patiently(list))
    await deleteThese(entries.filter((entry) => !isLast(entry)))
    await deleteThese(entries.filter(isLast))
    if (!failed) await patiently(() => fs.rmdir(at).catch(unlessGone))
  }

  try {
    const at = Buffer.from(path.toNamespacedPath(path.resolve(folder)))
    if (print === null || (await printOf(at)) !== print) throw new Replaced(at.toString())
    if ((await patiently(() => deleteEmpty(at))) === 'full') await watched(deleteFull({ at, print }, last))
  } catch (err) {
    if (err instanceof Replaced) throw new Replaced(told(err.at))
    const { path: at } = err as NodeJS.ErrnoException
    throw typeof at === 'string' ? Object.assign(err as NodeJS.ErrnoException, { path: told(at) }) : err
  }
}
