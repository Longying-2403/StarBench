// A file that another program holds, as far as anybody else can tell.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { closeSync, constants, openSync, readFileSync } from 'node:fs'
import { windowsPowerShell } from '../src/main/program-path.ts'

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

/**
 * What a PowerShell does to hold a file as a program does that reads it: others can read it too,
 * and nobody can write or delete it (`FileShare.Read`). Node opens no file that way. It says so
 * once it holds the file, and lets go by itself: when what it is told by ends, and after two
 * minutes at the latest.
 */
const HOLDS_FOR_READING = [
  "$ErrorActionPreference = 'Stop'",
  "$held = [System.IO.File]::Open($env:STARBENCH_HELD_FILE, 'Open', 'Read', 'Read')",
  "[Console]::Out.WriteLine('held')",
  '$told = [Console]::OpenStandardInput().ReadAsync((New-Object byte[] 1), 0, 1)',
  '$null = $told.Wait(120000)',
  '$held.Close()'
].join('; ')

/**
 * Holds a file on Windows for reading (`HOLDS_FOR_READING`). Resolves once it is held, with what
 * lets go of it, and waits until the program that held it is over. That program is never ended by
 * its number, which Windows gives to another one afterwards: it ends when it is told nothing more,
 * as it is when the test itself is gone.
 */
export async function holdForReading(file: string): Promise<() => Promise<void>> {
  const child = spawn(windowsPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', HOLDS_FOR_READING], {
    env: { ...process.env, STARBENCH_HELD_FILE: file },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  })
  // It can be over before it is told to let go.
  child.stdin.on('error', () => {})
  const over = new Promise<void>((resolve) => child.once('close', () => resolve()))
  const tell = (): void => {
    if (holds.delete(tell)) child.stdin.end()
  }
  holds.add(tell)
  const letGo = (): Promise<void> => {
    tell()
    return over
  }
  let said = ''
  let failed = ''
  child.stderr.on('data', (chunk: Buffer) => (failed += chunk.toString()))
  try {
    await new Promise<void>((resolve, reject) => {
      child.stdout.on('data', (chunk: Buffer) => {
        said += chunk.toString()
        if (said.includes('held')) resolve()
      })
      child.once('error', reject)
      child.once('close', () => reject(new Error(`The file is not held: ${failed.trim() || 'PowerShell said nothing.'}`)))
    })
  } catch (err) {
    await letGo()
    throw err
  }
  return letGo
}

/** Lets go of every file. A test that has failed can still hold some. */
export function letGoOfAll(): void {
  for (const letGo of [...holds]) letGo()
}
