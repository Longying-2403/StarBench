// Files whose names git for Windows does not read as they are, made by the bytes of their names:
// as text, some of them would be other names.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

/** The mark for what cannot be read, which git for Windows reads half a character as. */
export const UNREADABLE = String.fromCharCode(0xfffd)
/** Half a character, which is no text: its bytes. Not every system lets something be called so. */
export const HALF = Buffer.from([0xed, 0xa0, 0x80])

/** Some text and half a character after it, as a name. */
export const withHalf = (text: string, end = ''): Buffer => Buffer.concat([Buffer.from(text), HALF, Buffer.from(end)])

/** Makes a file in `folder`, and the folders on the way to it. */
export async function putNamed(folder: string, ...names: (string | Buffer)[]): Promise<void> {
  let at = Buffer.from(path.toNamespacedPath(folder))
  for (const [i, name] of names.entries()) {
    at = Buffer.concat([at, Buffer.from(path.sep), Buffer.from(name)])
    if (i < names.length - 1) await fs.mkdir(at).catch((err: NodeJS.ErrnoException) => (err.code === 'EEXIST' ? undefined : Promise.reject(err)))
    else await fs.writeFile(at, 'only here\n')
  }
}

/** Takes the right to read something on Windows away from everybody. Gives it back when it is called. */
export function closed(at: string): () => void {
  const run = (...args: string[]): void => void execFileSync('icacls.exe', [at, ...args], { windowsHide: true, stdio: 'ignore' })
  run('/deny', '*S-1-1-0:(RD)')
  return () => run('/remove:d', '*S-1-1-0')
}
