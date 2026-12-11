// Whether the shell of Windows finds by a path what Node finds there. It is the shell that opens
// files, and points them out in their folder.
//
// Node takes every name in a path as it is written, and the shell does not. So what was looked at
// with Node may not be what is opened. The shell goes to something else
//
//   - by the names that all of Windows takes for other ones (`asWritten`, real-path.ts). It writes
//     out short names first: `DOCS~1` is no way around that where it is short for `docs.`.
//   - by the name of a folder that ends with a dot and the GUID of a place of its own in braces:
//     it looks in that place, and not in the folder. One of these places is a link: it leads to
//     where the file `target.lnk` in the folder says, another computer among it. The shell goes
//     there as soon as it is handed the path of anything in the folder. A clone or a pull can
//     bring such a folder.
//   - in the same way where the `desktop.ini` of a folder has such a GUID. The folder has to be
//     marked as read only or as one of the system as well, which a clone or a pull does not
//     bring. But what unpacks files may mark it, and so may whoever else can change the folder.
//
// So no path like that is handed to it. What it reads by itself to show a folder is not up to the
// app. Where icons on another computer were tried (Windows 11), it did not go there for them.
//
// Nothing in this file depends on Electron.

import fs from 'node:fs/promises'
import path from 'node:path'
import { asWritten } from './real-path.ts'

const GUID = '\\{[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\\}'

/** A name that ends as that of a place of the shell's does. Anything behind it, or no dot in front, makes it an ordinary name. */
const PLACE_NAME = new RegExp(`\\.${GUID}(?:[\\\\/]|$)`, 'i')

/** A GUID in a `desktop.ini`, but for one that a section is called by (`[{…}]`), as where somebody put a note on their folder. */
const GIVEN_GUID = new RegExp(`(?<!\\[)${GUID}`, 'i')

/** Those that Windows makes itself have some hundred bytes. It reads much larger ones as well, so one of these counts as if it had a GUID in it. */
const MAX_INI_BYTES = 1024 * 1024

/**
 * Whether the `desktop.ini` of a folder leaves it what it is. One that sets anything to a GUID does
 * not. What is set cannot be gone by: Windows takes some names for `CLSID` that have more in them
 * than these letters. And Node does not tell whether a folder is marked as one of the system. Nor
 * does a link leave it that: the shell would go by it, which is not done here.
 */
async function staysItself(folder: string): Promise<boolean> {
  const file = path.join(folder, 'desktop.ini')
  try {
    const stat = await fs.lstat(file)
    if (stat.isDirectory()) return true
    if (!stat.isFile() || stat.size > MAX_INI_BYTES) return false
    // Without the zeros, it reads the same in either of the ways Windows takes it to be written: in UTF-16, or with a byte for each letter.
    return !GIVEN_GUID.test((await fs.readFile(file, 'latin1')).replaceAll('\0', ''))
  } catch (err) {
    // What the person is not let read, the shell is not let read for them either.
    return ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes((err as NodeJS.ErrnoException).code ?? '')
  }
}

/** Every folder that is gone through on the way to `full`, up to the top of its drive or share. */
function foldersAbove(full: string): string[] {
  const above = path.dirname(full)
  return above === full ? [] : [above, ...foldersAbove(above)]
}

/** Why the shell would go to something else by a path: for one of its names, or for the `desktop.ini` of a folder on the way, which `detail` is the path of. */
export type Stray = { reason: 'elsewhere' } | { reason: 'redirected'; detail: string }

/**
 * Finds out whether the shell would go to something else by the path `full` than what lies there,
 * and why: null where it finds just that. `real` is the same place as the system itself writes it.
 * That shows what short names stand for, also in the part of the path that the workspace was
 * opened by.
 */
export async function strays({ full, real, directory }: { full: string; real: string; directory: boolean }): Promise<Stray | null> {
  if (process.platform !== 'win32') return null
  if ([full, real].some((target) => !asWritten(target) || PLACE_NAME.test(target))) return { reason: 'elsewhere' }
  // A folder that is opened is gone into.
  const folders = directory ? [full, ...foldersAbove(full)] : foldersAbove(full)
  const themselves = await Promise.all(folders.map(staysItself))
  const other = themselves.indexOf(false)
  return other < 0 ? null : { reason: 'redirected', detail: path.join(folders[other], 'desktop.ini') }
}
