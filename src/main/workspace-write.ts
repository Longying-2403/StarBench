import { randomUUID } from 'node:crypto'
import { rmdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { oneByOne } from './session-queue.ts'

const missing = (err: unknown): boolean => (err as NodeJS.ErrnoException).code === 'ENOENT'

/**
 * A file larger than this is not written over. Its recovery copy is a whole copy, made in the app's
 * data folder before anything is changed, however little is to be written: of a file of many
 * gigabytes, or of a sparse one, which is there as large as it says it is, that would fill the disk
 * of the app's data. Nothing is written without the copy, so such a file is left as it is.
 */
export const MAX_RECOVERY_BYTES = 256 * 1024 * 1024
/** Left free on the disk of the copies beside what a copy takes. */
export const RECOVERY_RESERVE_BYTES = 64 * 1024 * 1024

export interface WriteLimits {
  /** The largest file that is written over, in bytes. */
  maxBytes?: number
  /** Left free on the disk of the copies beside what a copy takes, in bytes. */
  reserveBytes?: number
  /** How many bytes are free where `folder` lies. Null where that cannot be told. For tests. */
  free?: (folder: string) => Promise<bigint | null>
}

/** How many bytes are free on the disk of a folder, or of the nearest folder above it that is there, where it is still to be made. Null where the system does not say. */
async function freeAt(folder: string): Promise<bigint | null> {
  let place = folder
  for (;;) {
    try {
      const { bavail, bsize } = await fs.statfs(place, { bigint: true })
      return bavail * bsize
    } catch (err) {
      const above = path.dirname(place)
      if (!missing(err) || above === place) return null
      place = above
    }
  }
}

const MB = 1024 * 1024
/** A size in megabytes, for the model and the person it tells. */
const sizeTold = (bytes: bigint | number): string => `${(Number(bytes) / MB).toFixed(Number(bytes) < 10 * MB ? 1 : 0)} MB`
const unchanged = 'The file changed while the write was being prepared. Read it again before writing.'
const statOf = (file: string) => fs.lstat(file, { bigint: true })
type Identity = Awaited<ReturnType<typeof statOf>>
// Some network drives report no distinguishing inode or birth time. Identity then rests on the checked path, as it did for direct writes.
const sameFile = (a: Identity, b: Identity): boolean => a.dev === b.dev && a.ino === b.ino && a.birthtimeNs === b.birthtimeNs

/**
 * Use explicit positions: a handle read for the backup is also the handle used to change or restore the file.
 * With `bytes`, that much of the source is copied and no more, whatever it has grown to since it was looked at.
 */
async function copy(source: FileHandle, target: FileHandle, bytes?: number): Promise<void> {
  const buffer = Buffer.allocUnsafe(128 * 1024)
  let offset = 0
  const size = bytes ?? (await source.stat()).size
  while (offset < size) {
    const { bytesRead } = await source.read(buffer, 0, Math.min(buffer.length, size - offset), offset)
    if (!bytesRead) throw new Error(unchanged)
    let done = 0
    while (done < bytesRead) {
      const { bytesWritten } = await target.write(buffer, done, bytesRead - done, offset + done)
      if (!bytesWritten) throw new Error('File write made no progress.')
      done += bytesWritten
    }
    offset += bytesRead
  }
  await target.truncate(offset)
  await target.sync()
}

/** What a copy that was just made says. Undefined where it cannot be read: nobody waits for it but the count of lines, and the write goes on. */
async function readBack(copied: FileHandle, size: number): Promise<Buffer | undefined> {
  try {
    const bytes = Buffer.alloc(size)
    return (await copied.read(bytes, 0, size, 0)).bytesRead === size ? bytes : undefined
  } catch {
    return undefined
  }
}

async function durable(file: string, content: string): Promise<void> {
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await handle.writeFile(content, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function syncDir(dir: string): Promise<void> {
  // Windows flushes the individual file handles. Node cannot open a directory for FlushFileBuffers.
  if (process.platform === 'win32') return
  const directory = await fs.open(dir, 'r')
  try { await directory.sync() } finally { await directory.close() }
}

async function clean(dir: string): Promise<void> {
  // Only these app-created names are removed, even if a recovery folder contains something unexpected.
  try {
    for (const name of ['ready', 'destination.txt', 'original', 'new-content']) {
      await fs.unlink(path.join(dir, name)).catch(err => { if (!missing(err)) throw err })
    }
    await fs.rmdir(dir)
  } catch (err) {
    console.warn('Could not remove the workspace write recovery record', dir, err)
  }
}

export class WorkspaceWrites {
  private active = new Set<string>()

  readonly folder: string
  private readonly tell: () => void
  private readonly limits: Required<WriteLimits>

  constructor(folder: string, tell: () => void = () => {}, limits: WriteLimits = {}) {
    this.folder = folder
    this.tell = tell
    this.limits = { maxBytes: limits.maxBytes ?? MAX_RECOVERY_BYTES, reserveBytes: limits.reserveBytes ?? RECOVERY_RESERVE_BYTES, free: limits.free ?? freeAt }
  }

  /**
   * Refuses a file whose copy is not to be made: one larger than any that is copied, or than the
   * room on the disk of the copies leaves, with something to spare. Asked before anything is made
   * there. Where the system does not say how much is free, the copy is made, and fails as it did
   * before if it does not fit.
   */
  private async roomFor(size: bigint): Promise<void> {
    if (size > BigInt(this.limits.maxBytes)) {
      throw new Error(
        `The file is ${sizeTold(size)}, and was not changed. A whole copy of a file is kept before it is written over, to put back if the write fails, and none is kept of a file larger than ${sizeTold(this.limits.maxBytes)}. Write to a new file instead, or ask the user to see to this one.`
      )
    }
    const free = await this.limits.free(this.folder).catch(() => null)
    if (free !== null && free < size + BigInt(this.limits.reserveBytes)) {
      throw new Error(
        `The file was not changed. A whole copy of it (${sizeTold(size)}) is kept before it is written over, to put back if the write fails, and the disk of the app's data has only ${sizeTold(free)} free. Ask the user to make room there.`
      )
    }
  }

  /** Completed recovery records contain a full copy and destination. Never write to a recorded workspace path on startup. */
  async hasRecovery(): Promise<boolean> {
    const entries = await fs.readdir(this.folder, { withFileTypes: true }).catch(err => {
      if (missing(err)) return []
      throw err
    })
    let found = false
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^write-[a-f0-9-]{36}$/.test(entry.name)) continue
      const dir = path.join(this.folder, entry.name)
      if (this.active.has(dir)) continue
      const ready = await fs.lstat(path.join(dir, 'ready')).catch(err => {
        if (missing(err)) return null
        throw err
      })
      if (ready) found = true
      else await clean(dir)
    }
    return found
  }

  /**
   * Resolves with what was written over, as the copy has it that was made of it: null where there
   * was no such file. Undefined where that is more than `most` bytes, or cannot be read.
   */
  async write(file: string, content: string, checked: () => Promise<string>, expected?: string, most = -1): Promise<Buffer | null | undefined> {
    const before = await statOf(file).catch(err => {
      if (missing(err)) return null
      throw err
    })
    const key = before?.ino ? before.dev + '/' + before.ino : file
    return oneByOne('workspace write ' + key, () => this.change(file, content, before, checked, expected, most))
  }

  private async change(file: string, content: string, before: Identity | null, checked: () => Promise<string>, expected: string | undefined, most: number): Promise<Buffer | null | undefined> {
    if (await checked() !== file) throw new Error(unchanged)
    if (before && !before.isFile()) throw new Error('Only regular files can be changed.')
    let target: FileHandle | undefined
    let backup: FileHandle | undefined
    let ready = false
    let altered = false
    let keep = false
    let created = false
    let over: Buffer | null | undefined = before ? undefined : null
    const dir = path.join(this.folder, 'write-' + randomUUID())
    this.active.add(dir)
    try {
      if (before) target = await fs.open(file, 'r+')
      const initial = await target?.stat({ bigint: true })
      if (before && (!initial || !sameFile(before, initial))) throw new Error(unchanged)
      if (!before && expected !== undefined) throw new Error(unchanged)
      // Looked at before the folder of the copy is made: a file that is not copied leaves nothing there.
      if (initial) await this.roomFor(initial.size)
      await fs.mkdir(this.folder, { recursive: true, mode: 0o700 })
      await fs.mkdir(dir, { mode: 0o700 })
      created = true
      const copyFile = path.join(dir, before ? 'original' : 'new-content')
      backup = await fs.open(copyFile, 'wx+', 0o600)
      if (target && initial) {
        // As much as there was room found for: a file that grew since then is not the one that was looked at, which is found out below.
        await copy(target, backup, Number(initial.size))
        if (expected !== undefined && !(await fs.readFile(copyFile)).equals(Buffer.from(expected, 'utf8'))) throw new Error(unchanged)
        if (initial.size <= most) over = await readBack(backup, Number(initial.size))
      } else {
        await backup.writeFile(content, 'utf8')
        await backup.sync()
      }
      await durable(path.join(dir, 'destination.txt'), file)
      await durable(path.join(dir, 'ready'), '')
      ready = true
      await syncDir(dir)
      await syncDir(this.folder)
      await syncDir(path.dirname(this.folder))
      if (await checked() !== file) throw new Error(unchanged)
      if (target && initial) {
        const now = await statOf(file)
        if (!sameFile(initial, now) || now.size !== initial.size || now.ctimeNs !== initial.ctimeNs || now.mtimeNs !== initial.mtimeNs) throw new Error(unchanged)
      } else {
        // A link or a regular file appearing during preparation must never be followed or overwritten.
        target = await fs.open(file, 'wx+')
        altered = true
      }
      if (!sameFile(await target.stat({ bigint: true }), await statOf(file)) || await checked() !== file) throw new Error(unchanged)
      altered = true
      if (before) {
        // All reads from the target used explicit positions, so this starts at zero. Preserve the inode, links and named streams.
        await target.writeFile(content, 'utf8')
        await target.truncate(Buffer.byteLength(content))
        await target.sync()
      } else {
        await copy(backup, target)
        await syncDir(path.dirname(file))
      }
      return over
    } catch (err) {
      if (altered && target && backup) {
        try {
          if (before) await copy(backup, target)
          else {
            const identity = await target.stat({ bigint: true })
            await target.close()
            target = undefined
            if (await checked() !== file || !sameFile(identity, await statOf(file))) throw new Error(unchanged)
            await fs.unlink(file)
            await syncDir(path.dirname(file))
          }
        } catch {
          keep = true
          this.tell()
          throw new Error('The file write could not finish. A complete recovery copy was kept and the user has been notified.', { cause: err })
        }
      }
      throw err
    } finally {
      try {
        const [fileClose, backupClose] = await Promise.allSettled([target?.close(), backup?.close()])
        if (backupClose.status === 'rejected') console.warn('Could not close the workspace write recovery copy', dir, backupClose.reason)
        if (fileClose.status === 'rejected') {
          if (ready) this.tell()
          throw fileClose.reason
        }
        if (created && !keep) await clean(dir)
      } finally {
        this.active.delete(dir)
      }
    }
  }
}

/**
 * Where the copies go until the app says where (it sets a folder in its data, index.ts): so in the
 * tests. A process that writes makes this folder, by a name of chance, in the folder for temporary
 * files. As it ends it is taken away again where it is empty, as it is after every write that went
 * well (H1); a copy that was kept stays in it, and so does the folder.
 */
const firstFolder = path.join(os.tmpdir(), 'starbench-write-' + randomUUID())
process.once('exit', () => {
  try {
    rmdirSync(firstFolder)
  } catch {
    // Never made, or a copy is kept in it.
  }
})
let writes = new WorkspaceWrites(firstFolder)
export function useWorkspaceWrites(store: WorkspaceWrites): void { writes = store }
export function writeWorkspaceFile(file: string, text: string, checked: () => Promise<string>, expected?: string, most?: number): Promise<Buffer | null | undefined> {
  return writes.write(file, text, checked, expected, most)
}
