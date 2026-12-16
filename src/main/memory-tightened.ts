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
//
// Beside the name of a note is written down where it is: with those that hold everywhere, or with
// those of a workspace. A name is taken once among the notes that hold everywhere and those of one
// workspace, so that notes of two workspaces can have the same. One that can be shared again takes
// away only what was written down of itself, not of another workspace's note of its name, which
// may still be kept back. Which turns count goes by the name alone (memory-history.ts): the note
// can have been moved to another place since a turn read it, and the conversation to another
// workspace. Where that takes a turn for one that read such a note and it read another of its
// name, the turn counts for longer than it has to, never the other way round.
//
// Up to version 0.1.0-r.17 the names alone were written down, and an earlier version started
// again writes them so anew. Where their notes are is asked for then (`places`), once every note
// can be read: each note of that name that is kept to this computer is taken for one of them. Of a
// name that none has any more, as the note was deleted, or let be shared in its file with an
// editor, nobody can tell whose it was: that stays.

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

/** Where a note is: with those that hold everywhere, or with those of a workspace (memory.ts). Only ever compared. */
export type NotePlace = string

/** The notes that are kept to this computer now, by name, with each place one of that name is in, and whether every note could be read. */
export interface KeptBackNow {
  places: ReadonlyMap<string, readonly NotePlace[]>
  whole: boolean
}

/** Where a note was kept back that an earlier version wrote down by its name alone, until that is found out. */
const UNTOLD: NotePlace = '?'
/** The same once it was looked for, and no note of that name is kept to this computer any more: it stays. */
const NOWHERE: NotePlace = ''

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
  /**
   * Asked where the file names notes without telling where they are, as earlier versions wrote it:
   * where those are that are kept to this computer now. Asked again later, where not every note
   * could be read, or it rejects.
   */
  places?(): Promise<KeptBackNow>
}

const isTime = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** When a note was kept back last, wherever notes of its name were. */
const latest = (places: ReadonlyMap<NotePlace, number>): number => Math.max(...places.values())

export class Tightenings {
  /** By name, with each place a note of that name was kept back in and when. None is empty, and none is changed once it is in here. */
  private readonly notes = new Map<string, ReadonlyMap<NotePlace, number>>()
  private before: number | null = null
  /**
   * The file was not as this writes it, or was not there while notes may have been kept back, and
   * is to be written anew: what it could not tell is told by `before` from then on. Until what it
   * held is kept beside it, nothing else is written to it.
   */
  private mended = false
  /** There was no file, and whether notes were kept back all the same has not been asked yet. */
  private missing = false
  /** Where the notes are that were written down by name alone has been asked for in this run. */
  private asked = false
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
        const { notes, where } = value
        if ('where' in value && !isRecord(where)) whole = false
        if (isRecord(notes)) {
          for (const [id, at] of Object.entries(notes)) {
            if (!isTime(at)) {
              whole = false
              continue
            }
            const places = new Map<NotePlace, number>()
            const told = isRecord(where) && Object.hasOwn(where, id) ? where[id] : undefined
            for (const [place, time] of Object.entries(isRecord(told) ? told : {})) {
              if (isTime(time)) places.set(place, time)
              else whole = false
            }
            if (told !== undefined && !isRecord(told)) whole = false
            // Kept back last at a time that no place accounts for: where, nobody has told.
            if (!places.size || at > latest(places)) places.set(UNTOLD, at)
            this.notes.set(id, places)
          }
          if (isRecord(where) && Object.keys(where).some((id) => !Object.hasOwn(notes, id))) whole = false
        } else whole = false
        if (isTime(value.before)) this.before = value.before
        else if ('before' in value) whole = false
        if (!whole) {
          this.before = opts.now()
          this.mended = true
        }
        this.trim()
      },
      text: () => `${JSON.stringify(this.written(), null, 2)}\n`
    })
  }

  /** As the file holds it. `notes` is all that versions up to 0.1.0-r.17 read and write: each name with the last time its note was kept back. */
  private written(): Record<string, unknown> {
    return {
      version: 1,
      ...(this.before === null ? {} : { before: this.before }),
      notes: Object.fromEntries([...this.notes].map(([id, places]) => [id, latest(places)])),
      ...(this.notes.size ? { where: Object.fromEntries([...this.notes].map(([id, places]) => [id, Object.fromEntries(places)])) } : {})
    }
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
    const oldestFirst = [...this.notes].map(([id, places]) => [id, latest(places)] as const).sort((a, b) => a[1] - b[1])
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
    const placed = !this.asked && (await this.findPlaces())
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
    } else if (placed) await this.writePlaces()
    return true
  }

  /**
   * Finds out where the notes are that an earlier version wrote down by their names alone. While
   * not every note can be read, it cannot be told, and nothing changes: one of those may be the
   * one. Resolves with whether it is known now where each is, as far as anyone can tell.
   */
  private async findPlaces(): Promise<boolean> {
    this.asked = true
    if (!this.opts.places || ![...this.notes.values()].some((places) => places.has(UNTOLD))) return false
    const now = await this.opts.places().catch((err: unknown) => {
      console.error('[memory] where the notes are that were made private cannot be told:', err instanceof Error ? err.message : err)
      return null
    })
    if (!now?.whole) return false
    for (const [id, places] of this.notes) {
      const at = places.get(UNTOLD)
      if (at === undefined) continue
      const told = new Map(places)
      told.delete(UNTOLD)
      const found = now.places.get(id)
      for (const place of found?.length ? found : [NOWHERE]) told.set(place, Math.max(told.get(place) ?? at, at))
      this.notes.set(id, told)
    }
    return true
  }

  /** Where it cannot be written, it is found out again by the next run. */
  private async writePlaces(): Promise<void> {
    await this.file.write().catch((err: unknown) => {
      console.error('[memory] where the notes are that were made private could not be written down:', err instanceof Error ? err.message : err)
    })
  }

  /** What is written down, or 'unknown' while the file cannot be read: nobody can tell then which notes were kept back. */
  told(): Promise<TightenedNotes | 'unknown'> {
    return this.inTurn(async () =>
      (await this.ready()) ? { notes: new Map([...this.notes].map(([id, places]) => [id, latest(places)])), before: this.before } : 'unknown'
    )
  }

  /**
   * To be done before a note that is kept to this computer is changed: where an earlier version
   * wrote it down by its name alone, and where it is could not be found out yet, that is found out
   * while the note is still as it was. Never rejects.
   */
  settle(): Promise<void> {
    return this.inTurn(async () => {
      if ((await this.ready()) && !this.mended && (await this.findPlaces())) await this.writePlaces()
    })
  }

  /**
   * Writes down that the note in that place is kept to this computer from now on. To be done
   * before the note itself is changed: it rejects where that cannot be written down, and the note
   * is then to be left as it is. One that is written down already is from now on as well: a turn
   * may have read it since, while the file of the note said that it could be shared.
   */
  note(id: string, place: NotePlace): Promise<void> {
    return this.inTurn(async () => {
      if (!(await this.ready())) throw new Error('What is kept of the notes that were made private cannot be read right now.')
      if (this.mended) throw new Error('What is kept of the notes that were made private could not be put in order.')
      const [notes, before] = [new Map(this.notes), this.before]
      this.notes.set(id, new Map([...(this.notes.get(id) ?? []), [place, this.opts.now()]]))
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
   * The note in that place can be shared again: what was written down of it there goes, and what
   * was written down of a note of its name in another place stays. Never rejects. Where that
   * cannot be written, it stays written down, and turns that read the note go on counting for
   * longer than they have to.
   */
  lift(id: string, place: NotePlace): Promise<void> {
    return this.change(id, place, 'a note that can be shared again is still written down as private')
  }

  /** The note is in another place now, kept to this computer as before: what was written down of it goes along. Never rejects, like `lift`. */
  move(id: string, from: NotePlace, to: NotePlace): Promise<void> {
    return this.change(id, from, 'where a private note is now could not be written down', to)
  }

  /** Takes what was written down of the note in a place away, or to another one. */
  private change(id: string, from: NotePlace, failed: string, to?: NotePlace): Promise<void> {
    return this.inTurn(async () => {
      if (!(await this.ready()) || this.mended) return
      const was = this.notes.get(id)
      const at = was?.get(from)
      if (!was || at === undefined) return
      const places = new Map(was)
      places.delete(from)
      if (to !== undefined) places.set(to, Math.max(places.get(to) ?? at, at))
      if (places.size) this.notes.set(id, places)
      else this.notes.delete(id)
      try {
        await this.file.write()
      } catch (err) {
        this.notes.set(id, was)
        console.error(`[memory] ${failed}:`, err instanceof Error ? err.message : err)
      }
    })
  }
}
