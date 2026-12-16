// The notices the app shows in a corner of the window for a moment: what they are, how many are
// shown at once, and when each goes away by itself. Nothing here draws anything; Toasts.tsx does.

/**
 * What a notice is about, which is also the colour of the band down its side: something to
 * know, something that went well, something to mind, something that failed.
 */
export type ToastKind = 'info' | 'success' | 'warning' | 'error'

/** Something to do about what a notice says, in a word or two. Doing it takes the notice away. */
export interface ToastAction {
  label: string
  run(): void
}

export interface ToastInput {
  /** `info` unless said otherwise. */
  kind?: ToastKind
  title: string
  /** A sentence under the title. */
  text?: string
  /** A place on the web that goes with it, opened in the browser. */
  link?: { label: string; href: string }
  /** What can be done about it there and then, such as looking at what was changed or taking it back. */
  actions?: readonly ToastAction[]
  /** Stays until it is closed. A failure stays unless this says otherwise: it must not go by unseen. */
  sticky?: boolean
  /** Says what the notice is of. A second one of the same thing takes the place of the first, and `dismissKey` takes it away. */
  key?: string
}

export interface Toast {
  /** Rebuilds app-authored text in the current interface language while this notice is on screen. */
  words?: () => ToastInput
  id: number
  kind: ToastKind
  title: string
  text?: string
  link?: { label: string; href: string }
  actions?: readonly ToastAction[]
  sticky: boolean
  key?: string
  /** Whether it is being looked at: the pointer is on it, or the keyboard is in it. */
  looked: boolean
  /** Whether the time it has left stands still: it is looked at or held back. One that stays until it is closed has no time, and this is never so of it. */
  paused: boolean
  /**
   * Held back: it would lie on a question about a call, and is not drawn while that question is
   * there (Toasts.tsx). Nothing else is to be read where a question stands.
   */
  covered: boolean
}

/** How long a notice that goes away by itself stays. */
export const TOAST_MS = 6000
/** How many are shown at once. One more pushes out the oldest that would have gone by itself anyway. */
export const TOAST_LIMIT = 3
/** How long a notice takes to come in from the right. */
export const TOAST_IN_MS = 220
/** How long a notice that has gone takes to slide away to the right, and how long the room it took then takes to close up. */
export const TOAST_OUT_MS = 200
export const TOAST_CLOSE_MS = 120
/**
 * How long a notice has to have stood still before a press of the pointer on it counts. One that
 * has just come, or has just moved because another came or went, may have come under a pointer
 * that was aimed at something else: a press on its way, or the second of two meant for the notice
 * that stood there before. What a notice's buttons do is not all taken back as easily as it is done.
 */
export const TOAST_STILL_MS = 250

/** The time a notice has left: how much, and since when that has been running. No timer while it stands still. */
interface Clock {
  left: number
  since: number
  timer?: ReturnType<typeof setTimeout>
}

/** The notices on show, newest first, and the clocks of those that go away by themselves. */
export class ToastStore {
  private toasts: readonly Toast[] = []
  /**
   * Notices that wait to be closed and were pushed out because more came than are shown at once,
   * newest first. They are not gone: each comes back as soon as there is room again, unless what
   * it is of was taken away meanwhile (`dismissKey`) or a newer one of the same thing took its place.
   */
  private parked: readonly Toast[] = []
  private clocks = new Map<number, Clock>()
  private listeners = new Set<() => void>()
  private count = 0

  /** Shows a notice and returns its number. */
  add(source: ToastInput | (() => ToastInput)): number {
    const input = typeof source === 'function' ? source() : source
    const kind = input.kind ?? 'info'
    const toast: Toast = {
      id: ++this.count,
      ...(typeof source === 'function' ? { words: source } : {}),
      kind,
      title: input.title,
      ...(input.text ? { text: input.text } : {}),
      ...(input.link ? { link: { ...input.link } } : {}),
      ...(input.actions?.length ? { actions: [...input.actions] } : {}),
      sticky: input.sticky ?? kind === 'error',
      ...(input.key !== undefined ? { key: input.key } : {}),
      looked: false,
      paused: false,
      covered: false
    }
    // One of the same thing is not said twice: the newer takes its place, and its time starts anew.
    let next = input.key === undefined ? [...this.toasts] : this.toasts.filter((t) => t.key !== input.key || this.stop(t.id))
    if (input.key !== undefined) this.parked = this.parked.filter((t) => t.key !== input.key)
    next = [toast, ...next]
    while (next.length > TOAST_LIMIT) {
      // The oldest that would have left by itself goes first; one that waits to be closed is kept as long as there is room.
      const out = [...next].reverse().find((t) => !t.sticky && t.id !== toast.id) ?? next[next.length - 1]
      this.stop(out.id)
      next = next.filter((t) => t !== out)
      // One that waits to be closed is kept aside, and comes back once there is room (`bringBack`).
      if (out.sticky && out.id !== toast.id) this.parked = [out, ...this.parked]
    }
    this.toasts = next
    if (!toast.sticky) this.run(toast.id, TOAST_MS)
    this.tell()
    return toast.id
  }

  /** Takes a notice away. */
  dismiss(id: number): void {
    if (!this.toasts.some((t) => t.id === id)) return
    this.stop(id)
    this.toasts = this.toasts.filter((t) => t.id !== id)
    this.bringBack()
    this.tell()
  }

  /** Takes away the notice of that thing, if one is on show or kept aside. */
  dismissKey(key: string): void {
    this.parked = this.parked.filter((t) => t.key !== key)
    for (const toast of this.toasts) if (toast.key === key) this.dismiss(toast.id)
  }

  /** Brings back the notices kept aside while there is room, the newest first, each where its age puts it. */
  private bringBack(): void {
    while (this.toasts.length < TOAST_LIMIT && this.parked.length > 0) {
      const [back, ...rest] = this.parked
      this.parked = rest
      this.toasts = [...this.toasts, { ...back, looked: false, paused: false, covered: false }].sort((a, b) => b.id - a.id)
    }
  }

  /** Holds the time a notice has left where it is, for as long as it is being looked at. */
  pause(id: number): void {
    this.set(id, { looked: true })
  }

  /** Lets the time run on, unless the notice is held back. */
  resume(id: number): void {
    this.set(id, { looked: false })
  }

  /**
   * Holds a notice back, or lets it be drawn again (Toasts.tsx: it would lie on a question about a
   * call). While it is held back the time it has left stands still, so that it does not go by
   * unseen: it runs on only once the notice is drawn again and not looked at.
   */
  cover(id: number, covered: boolean): void {
    this.set(id, { covered })
  }

  /** The notices on show, newest first. The same list until something changes, as React wants it. */
  snapshot = (): readonly Toast[] => this.toasts

  /** Has `listener` called whenever the list changes, and returns the function that stops that. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private run(id: number, ms: number): void {
    this.clocks.set(id, { left: ms, since: Date.now(), timer: setTimeout(() => this.dismiss(id), ms) })
  }

  /** Ends the clock of a notice. Returns false, so that it can stand in a filter that drops the notice. */
  private stop(id: number): false {
    const clock = this.clocks.get(id)
    if (clock?.timer !== undefined) clearTimeout(clock.timer)
    this.clocks.delete(id)
    return false
  }

  /**
   * Says of a notice on show that it is looked at or held back, or no longer, and has the time it
   * has left stand still while it is either and run on when it is neither. One that stays until
   * it is closed has no time to hold. Told of only where something changed.
   */
  private set(id: number, to: { looked?: boolean; covered?: boolean }): void {
    const toast = this.toasts.find((t) => t.id === id)
    if (!toast) return
    const next = { ...toast, ...to }
    if (next.looked === toast.looked && next.covered === toast.covered) return
    const clock = this.clocks.get(id)
    next.paused = clock !== undefined && (next.looked || next.covered)
    if (clock && next.paused !== (clock.timer === undefined)) {
      if (next.paused) {
        clearTimeout(clock.timer)
        clock.timer = undefined
        clock.left = Math.max(0, clock.left - (Date.now() - clock.since))
      } else this.run(id, clock.left)
    }
    this.toasts = this.toasts.map((t) => (t === toast ? next : t))
    this.tell()
  }

  private tell(): void {
    for (const listener of [...this.listeners]) listener()
  }
}

/** A notice as it is drawn: on show, or gone and still seen going. */
export interface DrawnToast {
  toast: Toast
  /** Gone from the notices on show, and drawn a moment longer while it slides away. Nothing in it can be pressed. */
  leaving: boolean
}

/**
 * What is drawn of a store's notices: those on show and, for a moment, those that have just
 * gone, each where it stood, so that it is seen going instead of being cut off: whether its time
 * was up, it was closed, what it was of was taken away, or a newer one pushed it out. One whose
 * place a newer notice of the same thing has taken is not kept: that is the same notice, said anew.
 *
 * It also knows since when each notice on show has stood still, which is what makes a press of
 * the pointer on it count (`TOAST_STILL_MS`). One that was held back and is drawn again has come
 * as suddenly as a new one, and stands still from that moment.
 *
 * Where less movement is asked for, a notice is there at once and gone at once: none is kept to
 * be seen going, and one that has come or moved stands still from that moment. The moment it has
 * to have stood still is the same: the quicker a notice jumps under the pointer, the likelier a
 * press meant for another lands on it.
 */
export class DrawnToasts {
  private readonly store: ToastStore
  /** Whether notices are seen coming and going. Asked each time: what the person asks of the system can change. */
  private readonly moves: () => boolean
  private rows: readonly DrawnToast[]
  /** From when each notice on show stands still where it is drawn. */
  private still = new Map<number, number>()
  private listeners = new Set<() => void>()

  constructor(store: ToastStore, moves: () => boolean = () => true) {
    this.store = store
    this.moves = moves
    this.rows = store.snapshot().map((toast) => ({ toast, leaving: false }))
    for (const { toast } of this.rows) this.still.set(toast.id, Date.now())
    store.subscribe(() => this.follow())
  }

  /** What is drawn, from the top. The same list until something changes, as React wants it. */
  snapshot = (): readonly DrawnToast[] => this.rows

  /** Has `listener` called whenever what is drawn changes, and returns the function that stops that. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Whether a press of the pointer on a notice counts now: it is on show, and has stood still for a moment. */
  takesPress = (id: number): boolean => {
    const since = this.still.get(id)
    return since !== undefined && Date.now() >= since + TOAST_STILL_MS
  }

  /** The notices on show have changed: new ones come in at the top, and those that went stay where they stood for a moment. */
  private follow(): void {
    const now = Date.now()
    const list = this.store.snapshot()
    const onShow = new Map(list.map((toast) => [toast.id, toast]))
    const keys = new Set(list.flatMap((toast) => (toast.key === undefined ? [] : [toast.key])))
    const drawn = new Set(this.rows.map((row) => row.toast.id))
    const fresh = list.filter((toast) => !drawn.has(toast.id))
    const moves = this.moves()
    for (const toast of fresh) this.still.set(toast.id, now + (moves ? TOAST_IN_MS : 0))
    // From when the notices below the one at hand stand still again, once something above them has changed.
    // A new one comes in at the top, and all that are drawn move down at once to make room for it.
    let moved: number | null = fresh.length > 0 ? now : null
    const kept: DrawnToast[] = []
    for (const row of this.rows) {
      const { id } = row.toast
      const toast = onShow.get(id)
      if (toast) {
        if (moved !== null) this.still.set(id, Math.max(this.still.get(id) ?? 0, moved))
        // Held back until now, and drawn again where a press may be on its way to what stood there.
        if (row.toast.covered && !toast.covered) this.still.set(id, Math.max(this.still.get(id) ?? 0, now))
        kept.push(toast === row.toast ? row : { toast, leaving: false })
      } else if (!moves || (row.toast.key !== undefined && keys.has(row.toast.key))) {
        // Not seen going, or no longer, and what is below it moves up at once: less movement is asked for,
        // or it is said anew, a newer notice of the same thing being on show.
        this.still.delete(id)
        moved = Math.max(moved ?? 0, now)
      } else if (row.leaving) kept.push(row)
      else {
        // Gone: it slides away, and then what is below it moves up.
        this.still.delete(id)
        moved = Math.max(moved ?? 0, now + TOAST_OUT_MS + TOAST_CLOSE_MS)
        kept.push({ toast: row.toast, leaving: true })
        setTimeout(() => this.drop(id), TOAST_OUT_MS + TOAST_CLOSE_MS)
      }
    }
    this.rows = [...fresh.map((toast) => ({ toast, leaving: false })), ...kept]
    this.tell()
  }

  /** One that has gone has been seen going: it is drawn no more. */
  private drop(id: number): void {
    if (!this.rows.some((row) => row.toast.id === id)) return
    this.rows = this.rows.filter((row) => row.toast.id !== id)
    this.tell()
  }

  private tell(): void {
    for (const listener of [...this.listeners]) listener()
  }
}
