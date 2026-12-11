// The order in which things are done with the file of a session (store.ts): one after another, as
// they were asked for, the saves of a turn among them.
//
// Nothing in this file depends on Electron.

/**
 * What is done with the file of one session is done one thing after another. A change reads the
 * file, alters what it read and writes that back: were another change to land in between, or a
 * deletion, or a turn saving the session from memory, one of the two would be undone, or a
 * session that was deleted would be there again.
 */
const sessionQueues = new Map<string, Promise<void>>()

export function oneByOne<T>(id: string, work: () => Promise<T>): Promise<T> {
  // Whatever became of what went before: the next thing is done all the same.
  const done = (sessionQueues.get(id) ?? Promise.resolve()).then(work, work)
  const settled = done.then(
    () => {},
    () => {}
  )
  sessionQueues.set(id, settled)
  void settled.then(() => {
    if (sessionQueues.get(id) === settled) sessionQueues.delete(id)
  })
  return done
}

/** The saves of a session that a turn, or a compaction, works on in memory. */
export interface Saver {
  /** Saves the session as `text` has it, as it was at that moment (`sessionText`). */
  save(text: string): void
  /** Resolves once all that was saved so far is in the file, and rejects where some of it could not be written. */
  saved(): Promise<void>
}

/**
 * Saves through `write`, which puts each save into the queue of its session (`oneByOne`). A save
 * is handed over the moment it is made, and not once the one before it is written: so whatever is
 * asked of the file later comes after it. Saves used to wait for one another outside the queue.
 * When a turn ended, its last save was still waiting there, and what was asked of the file in the
 * meantime got in first and was written over: the name the model had just written for the
 * conversation, for one.
 */
export function saver(write: (text: string) => Promise<void>): Saver {
  let all: Promise<void> = Promise.resolve()
  return {
    save(text) {
      const written = write(text)
      // Whoever waits for the saves is told of one that failed (`saved`); until then it is no error that nobody handled.
      written.catch(() => {})
      all = all.then(() => written)
      all.catch(() => {})
    },
    saved: () => all
  }
}
