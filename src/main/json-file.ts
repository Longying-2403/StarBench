// Small JSON files (sessions, settings, plugin state) read and replaced atomically.
//
// On Windows a file cannot be replaced while anything has it open, even just
// for reading. Reads and replacements of the same file are therefore queued
// behind each other here, and both are tried again for a while in case
// another program (a virus scanner, a backup) is holding the file.
//
// Such a program can keep everybody else from reading a file. That is not the
// same as there being none: taken for that, the file would be begun anew, and
// what it holds be lost. So whoever reads one is told which it is, missing,
// unread or broken (`lookAtJson`), and writes to no file that was not read.
// For a file that is read once and then gone by, `KeptFile` sees to that.
// What a broken file holds is kept beside it before it is written over
// (`keepBroken`).
//
// Nothing in this file depends on Electron.

import { promises as fs } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'

/** For how long a file is tried again at most, in milliseconds, unless said otherwise. Tests set other times. */
export const FILE_WAITS = {
  /** One that another program holds. */
  held: 5000,
  /** One that is broken: another program may be writing it just then. */
  broken: 1000
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const queues = new Map<string, Promise<unknown>>()

/** A file by its name, as the system tells them apart. */
function keyOf(file: string): string {
  const resolved = path.resolve(file)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

/** Runs `task` after every earlier task of the same key has finished. */
function queued<T>(key: string, task: () => Promise<T>): Promise<T> {
  const result = (queues.get(key) ?? Promise.resolve()).then(task, task)
  const tail = result.catch(() => {})
  queues.set(key, tail)
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key)
  })
  return result
}

/**
 * Does `work` again and again, with short breaks, until what comes of it can stay. `most` says for
 * how long after the first time something of its kind is done again at most: 0 for what can stay.
 */
async function repeated<T>(work: () => Promise<T>, most: (result: T) => number): Promise<T> {
  const start = performance.now()
  for (let wait = 10; ; wait = Math.min(wait + 10, 200)) {
    const result = await work()
    const left = start + most(result) - performance.now()
    if (left <= 0) return result
    await pause(Math.min(wait, left))
  }
}

/** What came of reading a file. */
export type Look =
  | { kind: 'there'; bytes: Buffer }
  | { kind: 'missing' }
  /** It cannot be read for now, so nobody can tell what it holds. `error` says why. */
  | { kind: 'unread'; error: NodeJS.ErrnoException }

/** What came of reading a JSON file. */
export type JsonLook =
  /** The object it holds, which is what every file of the app's holds. */
  | { kind: 'read'; value: Record<string, unknown> }
  | Exclude<Look, { kind: 'there' }>
  /** It holds something else, or nothing at all: `bytes`. */
  | { kind: 'broken'; bytes: Buffer }

function lookOnce(file: string): Promise<Look> {
  return queued(keyOf(file), () =>
    fs.readFile(file).then(
      (bytes): Look => ({ kind: 'there', bytes }),
      (error: NodeJS.ErrnoException): Look => (error.code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unread', error })
    )
  )
}

/** Reads a file. One that cannot be read is tried again for up to `wait` milliseconds, and others can read and write it in between. */
export function look(file: string, wait = FILE_WAITS.held): Promise<Look> {
  return repeated(
    () => lookOnce(file),
    ({ kind }) => (kind === 'unread' ? wait : 0)
  )
}

/** The object in JSON that a file holds. Undefined where it holds anything else. */
function objectIn(bytes: Buffer): Record<string, unknown> | undefined {
  try {
    const text = bytes.toString('utf8')
    // Some editors put a mark in front of the text, which is no JSON.
    const value: unknown = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/** `look` for a JSON file. One that is broken is read again as well, for up to `broken` milliseconds. */
export function lookAtJson(file: string, wait = FILE_WAITS.held, broken = Math.min(wait, FILE_WAITS.broken)): Promise<JsonLook> {
  return repeated(
    async (): Promise<JsonLook> => {
      const found = await lookOnce(file)
      if (found.kind !== 'there') return found
      const value = objectIn(found.bytes)
      return value ? { kind: 'read', value } : { kind: 'broken', bytes: found.bytes }
    },
    ({ kind }) => (kind === 'unread' ? wait : kind === 'broken' ? broken : 0)
  )
}

/**
 * What a JSON file holds, or null where nothing can be had of it, for whatever reason. Never for a
 * file the app writes to: one that cannot be read would be taken for missing.
 */
export async function peekJson<T>(file: string): Promise<T | null> {
  const found = await lookAtJson(file, 1000, 0)
  return found.kind === 'read' ? (found.value as T) : null
}

/** Whether something could not be done with a file because another program holds it, as far as the system tells. */
export function isHeld(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
}

/**
 * Writes a file that was just opened, down to the disk, and closes it. Were it left to the system
 * when to do that, a computer that loses its power could leave the file empty, or full of zeros.
 */
async function writeThrough(handle: FileHandle, data: string | Uint8Array): Promise<void> {
  try {
    await handle.writeFile(data)
    await handle.sync().catch((err: NodeJS.ErrnoException) => {
      // Anything else says that this kind of disk cannot tell. The file is written all the same.
      if (err.code === 'ENOSPC' || err.code === 'EDQUOT' || err.code === 'EIO') throw err
    })
  } finally {
    await handle.close()
  }
}

/** Does something to a file. While another program holds it, that is tried again for up to `wait` milliseconds, and others can read it in between. */
async function insist(file: string, work: () => Promise<void>, wait: number): Promise<void> {
  const failed = await repeated(
    () =>
      queued(keyOf(file), work).then(
        () => null,
        (err: Error) => err
      ),
    (err) => (isHeld(err) ? wait : 0)
  )
  if (failed) throw failed
}

/** Deletes a file, where there is one. */
export function removeFile(file: string, wait = FILE_WAITS.held): Promise<void> {
  return insist(file, () => fs.rm(file, { force: true }), wait)
}

let writeCounter = 0

export async function writeJson(file: string, value: unknown): Promise<void> {
  return writeJsonText(file, JSON.stringify(value, null, 2))
}

/**
 * `writeJson` for a value already written out as JSON: what is saved is the value as it was when
 * it was written out. What is written to one file is written in the order it was asked for.
 */
export function writeJsonText(file: string, text: string): Promise<void> {
  return writeTextFile(file, text)
}

/** Install a new file without overwriting another writer's destination. */
async function installNewText(tmp: string, file: string, text: string | Uint8Array): Promise<void> {
  try {
    await fs.link(tmp, file)
    return
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw err
  }
  // Drivers report unsupported hard links differently. Exclusive creation still checks the destination itself.
  const handle = await fs.open(file, 'wx')
  try {
    await writeThrough(handle, text)
  } catch (err) {
    await fs.rm(file, { force: true }).catch(() => {})
    throw err
  }
}

/** Publish a complete text file. A new destination must never replace an existing file. */
export function writeTextFile(file: string, text: string, createOnly = false): Promise<void> {
  return writeWholeFile(file, text, createOnly)
}

/**
 * `writeTextFile` for bytes as well: a picture or a PDF of a conversation (A14). The file is
 * written beside its place under a name of its own, made anew, and down to the disk before it
 * takes the name: a computer that loses its power leaves the old file or the new one, never half
 * of one or one full of zeros. A link that has the name is replaced itself, not followed.
 */
export function writeWholeFile(file: string, text: string | Uint8Array, createOnly = false): Promise<void> {
  return queued(`write ${keyOf(file)}`, async () => {
    await fs.mkdir(path.dirname(file), { recursive: true })
    // Write to a temp file first so a crash mid-write cannot corrupt the original.
    // A prior process with the same PID may have left a file behind. Only clean up the file we opened.
    let tmp: string
    let handle: FileHandle
    for (;;) {
      tmp = `${file}.${process.pid}.${writeCounter++}.tmp`
      try {
        handle = await fs.open(tmp, 'wx')
        break
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      }
    }
    try {
      await writeThrough(handle, text)
      if (createOnly) await installNewText(tmp, file, text)
      else await insist(file, () => fs.rename(tmp, file), FILE_WAITS.held)
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => {})
    }
  })
}

/**
 * Has the folder's list of names down on the disk, as a file that was renamed into it changed it.
 * Windows writes that list with the file's own handle; Node cannot open a folder there to flush it
 * (as in workspace-write.ts), so this does nothing on Windows.
 */
export async function syncFolder(dir: string): Promise<void> {
  if (process.platform === 'win32') return
  const folder = await fs.open(dir, 'r')
  try {
    await folder.sync()
  } finally {
    await folder.close()
  }
}

const two = (n: number): string => String(n).padStart(2, '0')

/** A moment as it can stand in the name of a file: "2026-12-01-163005". */
const inName = (at: Date): string =>
  `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`

/**
 * Keeps what a broken file holds, before it is written over: in a new file beside it, such as
 * settings.broken-2026-12-01-163005.json. Resolves with the path of that. Nothing kept before is
 * written over, and what is kept already is not kept a second time.
 */
export function keepBroken(file: string, bytes: Buffer): Promise<string> {
  return queued(`keep ${keyOf(file)}`, async () => {
    const { dir, name, ext } = path.parse(file)
    const start = `${name}.broken-`
    for (const other of await fs.readdir(dir)) {
      if (!other.startsWith(start) || !other.endsWith(ext)) continue
      const before = await fs.readFile(path.join(dir, other)).catch(() => null)
      if (before?.equals(bytes)) return path.join(dir, other)
    }
    const now = inName(new Date())
    for (let n = 1; ; n++) {
      const kept = path.join(dir, `${start}${now}${n > 1 ? `-${n}` : ''}${ext}`)
      // Only where there is none of that name.
      const handle = await fs.open(kept, 'wx').catch((err: NodeJS.ErrnoException) => {
        if (err.code === 'EEXIST') return null
        throw err
      })
      if (!handle) continue
      try {
        await writeThrough(handle, bytes)
        return kept
      } catch (err) {
        await fs.rm(kept, { force: true }).catch(() => {})
        throw err
      }
    }
  })
}

export interface KeptFileOptions {
  /**
   * Takes up what the file holds, before anything is written to it. Undefined where there is no
   * file, and where it is `broken`: what it held is then kept beside it, and cannot be used.
   */
  take(value: Record<string, unknown> | undefined, broken: boolean): void
  /** For a missing file only. Install these first settings without overwriting a concurrent writer. */
  initial?(): Promise<Record<string, unknown>>
  /** What the file is to hold now, written out as JSON. */
  text(): string
  /** Told that the file cannot be read for now (true), and that it could be after all (false). */
  unread?(on: boolean): void
  /** Told that the file is broken, and in which file what it held is kept. */
  broken?(kept: string): void
  /** Other times to wait than the usual ones, for tests. */
  waits?: Partial<typeof KEPT_WAITS>
}

/** What whoever has such a file kept can be told of it, for the person to know (own-files.ts). */
export type KeptFileTold = Pick<KeptFileOptions, 'unread' | 'broken' | 'waits'>

/** How long a kept file is waited for at most, in milliseconds. */
const KEPT_WAITS = {
  /** Where it is read for the first time. */
  get first() {
    return FILE_WAITS.held
  },
  /** Where it could not be read then: whoever asks for it is told that it still cannot be. */
  again: 500,
  /** Until it is tried again without being asked for. */
  pause: 2000
}

/**
 * A file the app reads once and then goes by for as long as it runs. It is written to only once it
 * has been read, so that nothing is lost of what another run left there. While it cannot be read,
 * it is tried again and again.
 */
export class KeptFile {
  private readonly file: string
  private readonly opts: KeptFileOptions
  private readonly waits: typeof KEPT_WAITS
  private known = false
  /** It could not be read when it was tried last. */
  private failed = false
  private reading: Promise<boolean> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(file: string, opts: KeptFileOptions) {
    this.file = file
    this.opts = opts
    this.waits = { ...KEPT_WAITS, ...opts.waits }
  }

  /** Whether it has been read, so that it is known what it holds. */
  get isRead(): boolean {
    return this.known
  }

  /** Reads the file, unless that has been done. Resolves with whether it is known what the file holds: only then can it be written to. */
  async read(): Promise<boolean> {
    if (this.known) return true
    this.reading ??= this.attempt().finally(() => {
      this.reading = null
    })
    return this.reading
  }

  /** Writes to the file what it is to hold now. Rejects where it has not been read. */
  async write(text = this.opts.text()): Promise<void> {
    if (!this.known) throw new Error(`${path.basename(this.file)} has not been read, so it is not written to.`)
    await writeJsonText(this.file, text)
  }

  private async attempt(): Promise<boolean> {
    clearTimeout(this.timer)
    try {
      await this.takeUp()
    } catch (err) {
      this.timer = setTimeout(() => void this.read(), this.waits.pause)
      this.timer.unref()
      if (!this.failed) {
        this.failed = true
        // With its folder: two of these files go by the same name.
        console.error(`[files] ${path.join(path.basename(path.dirname(this.file)), path.basename(this.file))} cannot be used for now:`, err instanceof Error ? err.message : err)
        this.opts.unread?.(true)
      }
      return false
    }
    this.known = true
    if (this.failed) {
      this.failed = false
      this.opts.unread?.(false)
    }
    return true
  }

  /** Rejects where nobody can tell what the file holds, and where it is broken and what it holds cannot be kept. */
  private async takeUp(): Promise<void> {
    const read = () => lookAtJson(this.file, this.failed ? this.waits.again : this.waits.first, FILE_WAITS.broken)
    let found = await read()
    if (found.kind === 'missing' && this.opts.initial) {
      const defaults = await this.opts.initial()
      try {
        await writeTextFile(this.file, JSON.stringify(defaults, null, 2), true)
        return this.opts.take(defaults, false)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      }
      found = await read()
      if (found.kind === 'missing') throw new Error('The settings changed while they were being opened.')
    }
    if (found.kind === 'unread') throw found.error
    if (found.kind !== 'broken') return this.opts.take(found.kind === 'read' ? found.value : undefined, false)
    const kept = await keepBroken(this.file, found.bytes)
    this.opts.broken?.(kept)
    this.opts.take(undefined, true)
    // Written over at once: at the next start the file is then neither broken nor missing.
    await writeJsonText(this.file, this.opts.text())
  }
}
