// The app's own git work while it is under way (worktrees.ts), with what is written down right
// after it, such as the record of a merge. The app waits for it before it quits (index.ts), as
// either of two things happens to a git that is at work when the app is gone, by how it was
// started. The launcher of Git for Windows (`cmd\git.exe`, the one PATH mostly names) ends with
// the app, and the git it started does not: that one finishes the merge, and the app never writes
// down its record. A git that the app started itself ends with the app, and one that is ended in
// the middle of a merge leaves half of it in the main folder. Files are written and not committed,
// others are not written, and git's lock on the index can be left there.
//
// What is waited for is what was begun. Once the app is about to quit, nothing is begun any more:
// a piece of work that was asked for and has not begun is refused as a stop refuses it, and
// nothing is changed by it. Nor does a conversation begin anything from then on (`quitting`,
// agent.ts): the app is waited for, and what a model does meanwhile nobody would see.
//
// Git that a model runs by a command of its own is none of this: it is not waited for, as no
// other program that a command started is. Whether it ends with the app was not tried.
//
// Nothing in this file depends on Electron, or on git.

export class GitWork {
  /** The pieces that were begun and are not over. Each resolves when its piece is over, however that ended. */
  private underWay = new Set<Promise<void>>()
  /** Set once the app is about to quit. */
  private closed = false

  /** Whether the app is about to quit: from the moment it is told to wait (`finish`), and for good. */
  get quitting(): boolean {
    return this.closed
  }

  /**
   * Does a piece of work, and has the app wait for it before it quits. One that is asked for once
   * the app is about to quit is not begun: this rejects as git does where it was stopped before it
   * was started. A piece can be done within another, such as a merge within the merge with its
   * record. Each is asked for by itself, so the inner one is not begun either where it comes late.
   */
  run<T>(piece: () => Promise<T>): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Cancelled.'))
    // What `piece` throws before it has a promise to give is how the piece ended as well.
    const done = (async () => piece())()
    const over = done.then(
      () => {},
      () => {}
    )
    this.underWay.add(over)
    void over.then(() => this.underWay.delete(over))
    return done
  }

  /**
   * The same for a piece that is not over when a function is, such as the making of a worktree
   * with the first save of its chat: the app waits before it quits until what this returns is
   * called. Asked for once the app is about to quit, nothing is waited for, and what belongs to the
   * piece is refused where it is asked for.
   */
  hold(): () => void {
    let end = (): void => {}
    this.run(() => new Promise<void>((resolve) => (end = resolve))).catch(() => {})
    return () => end()
  }

  /**
   * For the app that is about to quit. From here on nothing is begun. Resolves with true once all
   * that was begun is over, and with false where it is not after `limitMs`: the app does not wait
   * for longer, and what is still under way goes on until the app has quit. With nothing under way,
   * nothing is waited for at all.
   */
  async finish(limitMs: number): Promise<boolean> {
    this.closed = true
    if (this.underWay.size === 0) return true
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), limitMs)
    })
    // Nothing is begun any more, so these are all there will be.
    const over = Promise.all(this.underWay).then(() => true)
    try {
      return await Promise.race([over, late])
    } finally {
      clearTimeout(timer)
    }
  }
}

/**
 * What the app does before it quits, in its order. First its own git work is waited for, for as
 * long as `gitMs`, with the rest of the app as it was: a merge writes its record down with its
 * conversation. Then what holds something is told to let go of it (`release`), and is given
 * `releaseMs` for that. Nothing here keeps the app from quitting: this resolves whatever fails or
 * takes long.
 */
export async function beforeQuitting(work: Pick<GitWork, 'finish'>, release: () => Promise<unknown>, limits: { gitMs: number; releaseMs: number }): Promise<void> {
  await work.finish(limits.gitMs).catch((err: unknown) => console.error('[main] git work was not waited for:', err))
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, limits.releaseMs)
  })
  try {
    await Promise.race([release(), late])
  } catch (err) {
    console.error('[main] shutdown failed:', err)
  } finally {
    clearTimeout(timer)
  }
}

/**
 * What the app answers each time it is asked to quit (`before-quit` in index.ts): whether that is
 * held for now. The first time it is, and `before` is begun. Once that is over, however it ended,
 * the app is told to quit again (`quit`), and from then on it is let go. Asked meanwhile, as by
 * its window being closed while it waits, it is held as well, and nothing is begun a second time.
 */
export function quitHeld(before: () => Promise<unknown>, quit: () => void): () => boolean {
  let state: 'no' | 'waiting' | 'now' = 'no'
  return () => {
    if (state === 'now') return false
    if (state === 'no') {
      state = 'waiting'
      const go = (): void => {
        state = 'now'
        quit()
      }
      // What `before` throws before it has a promise to give is how it ended as well.
      void (async () => before())().then(go, go)
    }
    return true
  }
}
