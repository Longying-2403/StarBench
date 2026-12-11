// A file that another program holds, as far as anybody else can tell.

import assert from 'node:assert/strict'
import { closeSync, constants, openSync, readFileSync } from 'node:fs'

/** What has libuv open a file for nobody else (`UV_FS_O_EXLOCK`), which it does on Windows alone. */
const FOR_ITSELF = 0x10000000

/** What lets go of each file that is held. */
const holds = new Set<() => void>()

/** Holds a file on Windows, so that nothing else is let open it. Lets go of it when it is called, and once is enough. */
export function hold(file: string): () => void {
  const held = openSync(file, constants.O_RDONLY | FOR_ITSELF)
  const letGo = (): void => {
    if (holds.delete(letGo)) closeSync(held)
  }
  holds.add(letGo)
  try {
    assert.throws(() => readFileSync(file), { code: 'EBUSY' })
  } catch (err) {
    letGo()
    throw err
  }
  return letGo
}

/** Lets go of every file. A test that has failed can still hold some. */
export function letGoOfAll(): void {
  for (const letGo of [...holds]) letGo()
}
