// For tests that wait for something, or that say how long something may take. On a busy computer
// anything can take long, so nothing is expected within a set time. A limit is only there for a
// test to end where what it waits for never comes, and is far from how long that usually takes.

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'

/** As long as anything is waited for. What must not be waited for goes on for a lot longer. */
export const WAITED_MS = 60_000
export const GOES_ON_MS = 5 * WAITED_MS

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Waits until something holds. */
export async function until(holds: () => boolean | Promise<boolean>): Promise<void> {
  for (const end = performance.now() + WAITED_MS; !(await holds()); await pause(5)) {
    if (performance.now() > end) assert.fail(`This never came to hold: ${String(holds)}`)
  }
}

/** What comes of some work, which has to be over at some time. */
export async function over<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('This was never over.')), WAITED_MS)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The code of a program that goes on for long, for what must not wait for it. It says its number,
 * writes it into a file, and ends once that is deleted, which is done when the test is over,
 * however it ends. What the program holds open would be waited for otherwise. `number` resolves
 * once the program has said it.
 *
 * What is asked for first is done first after a test. So this is asked for before the test has a
 * folder: that cannot be deleted while a program runs in it. Nothing is ended by its number, which
 * can be that of another program by then.
 */
export async function longProgram(t: TestContext): Promise<{ code: string; number(): Promise<number> }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'starbench number '))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  const file = path.join(dir, 'number.txt')
  const name = JSON.stringify(file)
  return {
    code: `import fs from 'node:fs'
process.stdout.write('number ' + process.pid + '\\n', () => {
  fs.writeFileSync(${name}, process.pid + '\\n')
  setInterval(() => fs.existsSync(${name}) || process.exit(), 50)
})
setTimeout(() => process.exit(), ${GOES_ON_MS})
`,
    number: async () => {
      let text = ''
      await until(async () => /^\d+\n$/.test((text = await readFile(file, 'utf8').catch(() => ''))))
      return Number(text)
    }
  }
}

/** Whether a program is running, by its number. */
export function runs(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

/**
 * How long some work keeps the processor busy, in milliseconds. What the computer does besides is
 * not in that. So a limit for it only has to be far from what it takes on a slow computer.
 */
export function busyFor(work: () => unknown): number {
  const before = process.cpuUsage()
  work()
  const { user, system } = process.cpuUsage(before)
  return (user + system) / 1000
}
