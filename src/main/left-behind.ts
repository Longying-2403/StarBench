// What a deleted conversation left behind: files of its own that could not be deleted as it was,
// because another program held one of them just then, as happens with an attachment that was
// opened from the conversation (since 0.1.0-r.16). The conversation is gone all the same. Its id is
// written down here, in a file in the app's data folder, and what is left of it is tried again at
// the next deletion and when the app is started next.
// Nothing in this file depends on Electron.

import { KeptFile } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'

/**
 * A conversation's id, as the store takes one before it makes a path of it (`sessionFile` in
 * store.ts, `picturesDir` in session-files.ts). What the file holds is looked at the same way:
 * only the app writes it, and still nothing in it becomes a path as it stands.
 */
const ID = /^[a-z0-9-]{1,100}$/i

/** As many conversations as are written down at most. Each is tried at every start, and more than this would be no list of leftovers. */
export const MAX_LEFT_BEHIND = 500

export interface LeftBehindOptions {
  /** Where the ids are kept. */
  file: string
  /** What the person is told of the file. Nothing by default: it only says what is still to be tidied. */
  kept?: KeptFileTold
  /**
   * Whether there is a conversation of this id, now. Of one that is there nothing is deleted, however
   * its id came to be written down: put back from a copy, say. Rejects where that cannot be told.
   */
  exists(id: string): Promise<boolean>
  /**
   * Each deletes one kind of thing a deleted conversation kept, and rejects where it cannot.
   * Deleting what is not there is no failure.
   */
  drop: readonly ((id: string) => Promise<void>)[]
}

export class LeftBehind {
  private readonly ids = new Set<string>()
  private readonly file: KeptFile
  private readonly opts: LeftBehindOptions
  /** What is done with the list is done one thing after the other. */
  private turn: Promise<unknown> = Promise.resolve()

  constructor(opts: LeftBehindOptions) {
    this.opts = opts
    this.file = new KeptFile(opts.file, {
      ...opts.kept,
      take: (value) => {
        const held = this.ids.size
        for (const id of Array.isArray(value?.sessions) ? value.sessions : []) this.note(id)
        // What was written down while the file could not be read goes into it now that it can be.
        if (held) void this.inTurn(() => this.save())
      },
      text: () => `${JSON.stringify({ sessions: [...this.ids] }, null, 2)}\n`
    })
  }

  /** Writes down that something of a deleted conversation is still there. Never rejects. */
  add(id: string): Promise<void> {
    return this.inTurn(async () => {
      if (this.note(id)) await this.save()
    })
  }

  /**
   * Tries again to delete what is written down, of every conversation but `but`, which was only
   * just written down. Never rejects. Resolves with the conversations of which something is still left.
   */
  again(but?: string): Promise<string[]> {
    return this.inTurn(async () => {
      // What earlier runs wrote down is part of it.
      await this.file.read()
      let fewer = false
      for (const id of [...this.ids]) {
        if (id === but || !(await this.gone(id))) continue
        this.ids.delete(id)
        fewer = true
      }
      if (fewer) await this.save()
      return [...this.ids]
    })
  }

  private inTurn<T>(step: () => Promise<T>): Promise<T> {
    const done = this.turn.then(step)
    this.turn = done.catch(() => {})
    return done
  }

  /** Takes an id into the list. False where it is none, is there already, or the list is full. */
  private note(id: unknown): boolean {
    if (typeof id !== 'string' || !ID.test(id) || this.ids.has(id) || this.ids.size >= MAX_LEFT_BEHIND) return false
    this.ids.add(id)
    return true
  }

  /** Whether nothing of a conversation is left behind any more: deleted now, or not to be deleted at all. */
  private async gone(id: string): Promise<boolean> {
    let there: boolean
    try {
      there = await this.opts.exists(id)
    } catch {
      // Not to be told for now: nothing is deleted, and it is tried again another time.
      return false
    }
    if (there) return true
    const tried = await Promise.allSettled(this.opts.drop.map(async (drop) => drop(id)))
    return tried.every((one) => one.status === 'fulfilled')
  }

  /** Writes the list down, once the file has been read: what an earlier run left in it is in the list by then. */
  private async save(): Promise<void> {
    try {
      if (await this.file.read()) await this.file.write()
    } catch (err) {
      console.error('[files] what deleted conversations left behind could not be written down:', err instanceof Error ? err.message : err)
    }
  }
}
