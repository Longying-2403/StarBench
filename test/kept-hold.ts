// Holds a file as another program does that has it open: for the tests of what the app does
// meanwhile. No tests in here.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import type { TestContext } from 'node:test'

/** Only Windows keeps others from a file while somebody has it open, and the app is only packaged for it. */
export const onlyWindows = { skip: process.platform === 'win32' ? false : 'only Windows holds files' }

/** libuv's flag for opening a file so that nobody else can (UV_FS_O_EXLOCK). Node has no name for it. */
const FOR_ITSELF = 0x10000000

/** Opens it. One that was just written may be held itself for a moment, as by a virus scanner. */
function opened(file: string, alone: boolean): number {
  for (let tries = 0; ; tries++) {
    try {
      return fs.openSync(file, fs.constants.O_RDONLY | (alone ? FOR_ITSELF : 0))
    } catch (err) {
      if (tries === 200 || (err as NodeJS.ErrnoException).code !== 'EBUSY') throw err
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
    }
  }
}

/**
 * Calls `begun` each time the app begins to write a file of that name anew, which it does beside
 * it. Let go only then, a file that is held can be replaced, so nothing but the app keeps it.
 */
export function watchWrites(t: TestContext, name: string, begun: () => void): void {
  const { open } = fs.promises
  t.mock.method(fs.promises, 'open', (...given: Parameters<typeof open>) => {
    const opened = path.basename(String(given[0]))
    if (opened.startsWith(`${name}.`) && opened.endsWith('.tmp')) begun()
    return open(...given)
  })
}

/**
 * Holds a file, and returns what lets it go. Nobody else can open it then, or, where it is
 * `shared`, everybody can read it and nobody can replace it, as with any file that is open. It is
 * made sure that this is so.
 */
export function hold(file: string, how: 'alone' | 'shared' = 'alone'): () => void {
  const fd = opened(file, how === 'alone')
  let open = true
  const free = (): void => {
    if (open) fs.closeSync(fd)
    open = false
  }
  try {
    if (how === 'alone') assert.throws(() => fs.readFileSync(file), { code: 'EBUSY' })
    else {
      fs.readFileSync(file)
      const other = `${file}.other`
      fs.writeFileSync(other, '')
      try {
        assert.throws(() => fs.renameSync(other, file), { code: 'EPERM' })
      } finally {
        fs.rmSync(other, { force: true })
      }
    }
  } catch (err) {
    free()
    throw err
  }
  return free
}
