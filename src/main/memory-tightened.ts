// Which notes of the memory could be shared once and are kept to this computer now.
//
// A turn that read a note while it could be shared is told nothing of that (`memoryContext`
// 'shared'). Where its answers came from a model on this computer, they have not left it, and
// are not to leave it once the note is kept to this computer: the history that goes to another
// service starts after such a turn (memory-history.ts). So each such change of a note that the
// app makes is written down here, with its time, in a file of the app's own. That file is kept by
// the rules of all of those (json-file.ts): never written to before it was read, so that nothing
// another run wrote down is lost. While it cannot be read, nobody can tell which notes were kept
// back, and that is said (`told`), not taken for none.
//
// What is written down goes once the app lets the note be shared again, and stays where the note
// is deleted: what a turn has of it is still in its conversation. A note that the person marks in
// its file with an editor is not written down: nothing tells when that was done.
//
// Where there is no file, nothing was written down: by a version that did not do so yet, or
// because the file was taken away. Notes may have been kept back all the same. So the memory is
// asked once then whether any is kept to this computer now (`unwritten`), and where one is, or
// that cannot be told, all that was read up to then counts (`before`), and that is written down.
// Where none is, the file is written as well, naming none: that there is a file says from then on
// that whatever is kept back is written down in it.

import { KeptFile, keepBroken, look } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'

/**
 * The notes that were kept back, each with the time it was, and the time before which every note
 * counts for one that may have been (`before`; null where each of them is known by its name).
 */
export interface TightenedNotes {
  notes: ReadonlyMap<string, number>
  before: number | null
}

/** More than this many are not kept by name: the oldest go, and all that was read before they were kept back counts. */
export const TIGHTENED_MAX = 2000

export interface TighteningsOptions {
  file: string
  now(): number
  /** How many are kept by name; `TIGHTENED_MAX` unless a test says otherwise. */
  max?: number
  kept?: KeptFileTold
  /**
   * Asked where there is no file, the first time it is looked for: whether a note may have been
   * kept back all the same, before anything was written down. Where it rejects, that cannot be
   * told, which counts like a yes.
   */
  unwritten?(): Promise<boolean>
}

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export class Tightenings {
  private readonly notes = new Map<string, number>()
  private before: number | null = null
  /**
   * The file was not as this writes it, or was not there while notes may have been kept back, and
   * is to be written anew: what it could not tell is told by `before` from then on. Until what it
   * held is kept beside it, nothing else is written to it.
   */
  private mended = false
  /** There was no file, and whether notes were kept back all the same has not been asked yet. */
  private missing = false
  private readonly file: KeptFile
  private readonly opts: TighteningsOptions
  /** What is done with the file is done one thing after the other. */
  private turn: Promise<unknown> = Promise.resolve()

  constructor(opts: TighteningsOptions) {
    this.opts = opts
    this.file = new KeptFile(opts.file, {
      ...opts.kept,
      take: (value, broken) => {
        this.notes.clear()
        this.before = null
        this.mended = false
        this.missing = false
        // What a broken file held cannot be told: any note may have been among them, up to now.
        // It is written anew with that at once (json-file.ts).
        if (broken) {
          this.before = opts.now()
          return
        }
        // No file: nothing was written down. Whether any note was kept back all the same is asked before anything is told (`ready`).
        if (value === undefined) {
          this.missing = true
          return
        }
        // Nor can it be told of one that is not as this writes it, as far as it is not.
        let whole = true
        const notes = value.notes
        if (typeof notes === 'object' && notes !== null && !Array.isArray(notes)) {
          for (const [id, at] of Object.entries(notes)) {
            if (isTime(at)) this.notes.set(id, at)
            else whole = false
          }
        } else whole = false
        if (isTime(value.before)) this.before = value.before
        else if ('before' in value) whole = false
        if (!whole) {
          this.before = opts.now()
          this.mended = true
        }
        this.trim()
      },
      text: () => `${JSON.stringify({ version: 1, ...(this.before === null ? {} : { before: this.before }), notes: Object.fromEntries(this.notes) }, null, 2)}\n`
    })
  }

  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.turn.then(task, task)
    this.turn = result.catch(() => {})
    return result
  }

  /** The oldest go where there are too many, and all that was read before they were kept back counts from then on. */
  private trim(): void {
    const max = this.opts.max ?? TIGHTENED_MAX
    if (this.notes.size <= max) return
    const oldestFirst = [...this.notes].sort((a, b) => a[1] - b[1])
    for (const [id, at] of oldestFirst.slice(0, this.notes.size - max)) {
      this.notes.delete(id)
      this.before = Math.max(this.before ?? at, at)
    }
  }

  /**
   * Reads the file, unless that has been done. Resolves with whether it is known what it holds.
   * One that was not as this writes it is written anew then, and so is one that was not there
   * while notes may have been kept back, so that the time it tells of (`before`) stays the same
   * from one run to the next. What it held is kept beside it first, like that of a broken one.
   */
  private async ready(): Promise<boolean> {
    if (!(await this.file.read())) return false
    if (this.missing) {
      this.missing = false
      const may = this.opts.unwritten
        ? await this.opts.unwritten().catch((err: unknown) => {
            console.error('[memory] whether notes were made private before cannot be told:', err instanceof Error ? err.message : err)
            return true
          })
        : false
      if (may) {
        this.before = this.opts.now()
        this.mended = true
      } else if (this.opts.unwritten) {
        // From now on there is a file, which says that every note that is kept back is written
        // down in it: a note that is made one for this computer only later on, and never could be
        // shared, is then not taken for one that may have been kept back before.
        await this.file.write().catch((err: unknown) => {
          console.error('[memory] that no note was made private yet could not be written down:', err instanceof Error ? err.message : err)
        })
      }
    }
    if (this.mended) {
      try {
        const found = await look(this.opts.file)
        if (found.kind === 'unread') throw found.error
        if (found.kind === 'there') await keepBroken(this.opts.file, found.bytes)
        await this.file.write()
        this.mended = false
      } catch (err) {
        console.error('[memory] what is kept of the notes that were made private could not be written anew:', err instanceof Error ? err.message : err)
      }
    }
    return true
  }

  /** What is written down, or 'unknown' while the file cannot be read: nobody can tell then which notes were kept back. */
  told(): Promise<TightenedNotes | 'unknown'> {
    return this.inTurn(async () => ((await this.ready()) ? { notes: new Map(this.notes), before: this.before } : 'unknown'))
  }

  /**
   * Writes down that a note is kept to this computer from now on. To be done before the note
   * itself is changed: it rejects where that cannot be written down, and the note is then to be
   * left as it is. One that is written down already is from now on as well: a turn may have read
   * it since, while the file of the note said that it could be shared.
   */
  note(id: string): Promise<void> {
    return this.inTurn(async () => {
      if (!(await this.ready())) throw new Error('What is kept of the notes that were made private cannot be read right now.')
      if (this.mended) throw new Error('What is kept of the notes that were made private could not be put in order.')
      const [notes, before] = [new Map(this.notes), this.before]
      this.notes.set(id, this.opts.now())
      this.trim()
      try {
        await this.file.write()
      } catch (err) {
        this.notes.clear()
        for (const [one, at] of notes) this.notes.set(one, at)
        this.before = before
        throw err
      }
    })
  }

  /**
   * A note can be shared again: what was written down of it goes. Never rejects. Where that cannot
   * be written, it stays written down, and turns that read the note go on counting for longer
   * than they have to.
   */
  lift(id: string): Promise<void> {
    return this.inTurn(async () => {
      if (!(await this.ready()) || this.mended || !this.notes.has(id)) return
      const at = this.notes.get(id)!
      this.notes.delete(id)
      try {
        await this.file.write()
      } catch (err) {
        this.notes.set(id, at)
        console.error('[memory] a note that can be shared again is still written down as private:', err instanceof Error ? err.message : err)
      }
    })
  }
}
