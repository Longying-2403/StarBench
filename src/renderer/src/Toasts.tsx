// The notices in the top right corner of the window. What a notice is, how long it stays and how
// many are shown at once is in shared/toasts.ts; this draws them.

import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import { DrawnToasts, TOAST_CLOSE_MS, TOAST_IN_MS, TOAST_MS, TOAST_OUT_MS, ToastStore } from '../../shared/toasts.ts'
import type { DrawnToast, ToastInput } from '../../shared/toasts.ts'
import { ui } from '../../shared/ui-text.ts'

/** The notices of this window. */
export const toasts = new ToastStore()
/**
 * Whether the person has asked the system for less movement: then a notice is there at once and
 * gone at once (styles.css). Asked as a notice comes or goes, never as this file loads.
 */
const lessMovement = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** What is drawn of them: those on show and, while they slide away, those that have just gone. */
const drawn = new DrawnToasts(toasts, () => !lessMovement())

/** How long a notice takes to come in, for toast-in in styles.css. */
const COMING = { animationDuration: `${TOAST_IN_MS}ms` }
/** How long the two steps of a notice's going take, for toast-out and toast-close: sliding away, then the room it took closing up. */
const GOING = { animationDuration: `${TOAST_OUT_MS}ms, ${TOAST_CLOSE_MS}ms`, animationDelay: `0ms, ${TOAST_OUT_MS}ms` }

/**
 * A press of the pointer on a notice that has not stood still for a moment does nothing: the
 * notice may have come under a pointer that was aimed at something else. A press of the keyboard
 * is where the person put it, and counts.
 */
const heldBack =
  (id: number) =>
  (event: ReactMouseEvent): void => {
    if (event.detail === 0 || drawn.takesPress(id)) return
    event.preventDefault()
    event.stopPropagation()
  }

/** Shows a notice in the corner of the window. Returns its number, for taking it away early. */
export const notify = (input: ToastInput | (() => ToastInput)): number => toasts.add(input)

/** How far below the lowest notice the conversation begins (D27). */
const ROOM_GAP = 8
/** How long a click in the conversation is not taken once what is in it has moved (D27). */
const SETTLE_MS = 250

/**
 * Keeps room at the top of `host` for the notices on show (D27): as much as reaches from its top
 * down to the lowest edge of a notice, as `--notices-room` on it (styles.css). Without it a short
 * conversation lies under them, buttons among it (allow and deny, the view and undo of a merge),
 * out of reach until the notices go. Where they are and how wide is the rule `.toasts`; this only
 * measures them.
 *
 * As the room changes, what is in the conversation moves, and can come to lie under the pointer
 * just as it presses: a click meant for what lay there before would land on what came. So for
 * `SETTLE_MS` after each change a click in the conversation is not taken, nor one of the middle
 * button (`auxclick`). Nothing in a conversation follows a press of the wheel today (a link of an
 * answer has no `href`, AnswerText.tsx); it is held all the same, so that it stays that way.
 */
function useNoticeRoom(stack: RefObject<HTMLDivElement | null>, host: RefObject<HTMLElement | null> | undefined, list: readonly unknown[]): void {
  /** The conversation the room was last set on, the room as it is set there, and when it last changed. */
  const applied = useRef<{ on: HTMLElement | null; room: string }>({ on: null, room: '' })
  const movedAt = useRef(Number.NEGATIVE_INFINITY)
  // The conversation comes and goes with the page, after the notices are there: it is looked for each
  // time, and whatever it is, the click is held back on the same one the room is set on.
  useLayoutEffect(() => {
    const area = stack.current
    const into = host?.current
    if (!area || !into) return
    if (applied.current.on !== into) applied.current = { on: into, room: into.style.getPropertyValue('--notices-room') }
    const settle = (event: MouseEvent): void => {
      if (performance.now() - movedAt.current >= SETTLE_MS) return
      event.preventDefault()
      event.stopPropagation()
    }
    // Before anything in the conversation hears of the click.
    into.addEventListener('click', settle, true)
    into.addEventListener('auxclick', settle, true)
    const measure = (): void => {
      let bottom = 0
      // One that is on its way out (`data-leaving`) keeps its room while it slides away, so that nothing of the
      // conversation comes to lie under a notice that is still to be seen. Then its room closes (toast-close: its
      // height, and the gap below it by a margin below zero, which counts here), and the conversation follows.
      for (const notice of area.querySelectorAll<HTMLElement>('.toast')) bottom = Math.max(bottom, notice.getBoundingClientRect().bottom + Number.parseFloat(getComputedStyle(notice).marginBottom))
      const room = bottom > 0 ? Math.ceil(bottom + ROOM_GAP - into.getBoundingClientRect().top) : 0
      const next = room > 0 ? `${room}px` : ''
      if (next === applied.current.room) return
      applied.current.room = next
      movedAt.current = performance.now()
      if (next) into.style.setProperty('--notices-room', next)
      else into.style.removeProperty('--notices-room')
    }
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(area)
    resized.observe(into)
    // As a notice goes, the room it took closes up at the end (toast-close) and those below it move up:
    // they are measured again where they come to rest.
    area.addEventListener('animationend', measure)
    window.addEventListener('resize', measure)
    return () => {
      into.removeEventListener('click', settle, true)
      into.removeEventListener('auxclick', settle, true)
      resized.disconnect()
      area.removeEventListener('animationend', measure)
      window.removeEventListener('resize', measure)
    }
  }, [stack, host, list])
  // Gone with the notices: no room is left behind.
  useLayoutEffect(
    () => () => {
      applied.current.on?.style.removeProperty('--notices-room')
      applied.current = { on: null, room: '' }
    },
    []
  )
}

/** How far above a question about a call a notice has to end to be drawn. */
const QUESTION_GAP = 8

/**
 * Holds back the notices that would lie on a question about a call (`.permission`, App.tsx): one
 * whose lower edge comes within `QUESTION_GAP` of the top of the question is not drawn while the
 * question is there and takes no press (`data-covered`, styles.css), and the time it has left
 * stands still (`ToastStore.cover`). What a question says is what the person goes by when they
 * allow a call, and nothing else is to be read in its place: a notice says, among other things,
 * the name of a conversation, which a model may have written.
 *
 * The question is looked for in the column of the conversation (`main`), where it stands below
 * the conversation. Under a page of the app that column is `inert` and the question not to be
 * seen: nothing is held back then. Where the question begins follows from how high each part of
 * the column is, so every part is watched, and the column for parts that come and go. The watching
 * is set up once; each time the notices change they are measured again.
 */
function useQuestionClear(stack: RefObject<HTMLDivElement | null>, list: readonly DrawnToast[]): void {
  const again = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    const area = stack.current
    if (!area) return
    const column = area.ownerDocument.querySelector('main')
    const measure = (): void => {
      const question = column && !column.inert ? column.querySelector(':scope > .permission') : null
      const floor = question ? question.getBoundingClientRect().top - QUESTION_GAP : Number.POSITIVE_INFINITY
      for (const notice of area.querySelectorAll<HTMLElement>('.toast[data-toast]')) toasts.cover(Number(notice.dataset.toast), notice.getBoundingClientRect().bottom > floor)
    }
    again.current = measure
    measure()
    const resized = new ResizeObserver(measure)
    const watch = (): void => {
      resized.disconnect()
      resized.observe(area)
      if (column) for (const part of column.children) resized.observe(part)
    }
    watch()
    const changed = new MutationObserver(() => {
      watch()
      measure()
    })
    if (column) changed.observe(column, { childList: true, attributes: true, attributeFilter: ['inert'] })
    // As a notice goes, those below it move up: they are measured again where they come to rest.
    area.addEventListener('animationend', measure)
    window.addEventListener('resize', measure)
    return () => {
      again.current = () => {}
      resized.disconnect()
      changed.disconnect()
      area.removeEventListener('animationend', measure)
      window.removeEventListener('resize', measure)
      // Gone with the notices' corner: none is left held back, its time standing still.
      for (const toast of toasts.snapshot()) toasts.cover(toast.id, false)
    }
  }, [stack])
  useLayoutEffect(() => again.current(), [list])
}

/**
 * The notices on show, newest at the top. Each has a band down its left side in the colour of
 * its kind. One that goes away by itself has its time running out along its lower edge, and the
 * time stands still while the pointer is on it or the keyboard is in it; a failure stays until
 * it is closed. A notice comes in from the right and goes the way it came: one that has gone,
 * whether its time was up or it was closed, is drawn a moment longer while it slides away, with
 * nothing in it to press and nothing of it read out. With `roomIn`, the conversation there keeps
 * clear of them (D27). One that would lie on a question about a call is held back while the
 * question is there (`useQuestionClear`).
 */
export function ToastStack({ roomIn }: { roomIn?: RefObject<HTMLElement | null> } = {}) {
  const rows = useSyncExternalStore(drawn.subscribe, drawn.snapshot)
  const stack = useRef<HTMLDivElement>(null)
  useNoticeRoom(stack, roomIn, rows)
  useQuestionClear(stack, rows)
  return (
    // There from the start, also while empty: a screen reader announces what is put into a region it already knows.
    <div className="toasts" role="region" aria-label={ui('通知')} ref={stack}>
      {rows.map(({ toast, leaving }) => {
        const words = toast.words?.() ?? toast
        return (
          <div
            key={toast.id}
            className={`toast toast-${toast.kind}`}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            data-toast={toast.id}
            data-paused={toast.paused ? '' : undefined}
            data-covered={toast.covered ? '' : undefined}
            data-leaving={leaving ? '' : undefined}
            aria-hidden={leaving || undefined}
            inert={leaving}
            style={leaving ? GOING : COMING}
            onClickCapture={heldBack(toast.id)}
            onAuxClickCapture={heldBack(toast.id)}
            onPointerEnter={() => toasts.pause(toast.id)}
            onPointerLeave={() => toasts.resume(toast.id)}
            onFocus={() => toasts.pause(toast.id)}
            onBlur={() => toasts.resume(toast.id)}
          >
            <div className="toast-words">
              <div className="toast-title">{words.title}</div>
              {words.text && <div className="toast-text">{words.text}</div>}
              {words.link && (
                <a className="toast-link" href={words.link.href} target="_blank" rel="noreferrer">
                  {words.link.label}
                </a>
              )}
              {words.actions && (
                <div className="toast-actions">
                  {words.actions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      className="toast-action"
                      onClick={() => {
                        // Done once: the notice goes with the press.
                        toasts.dismiss(toast.id)
                        action.run()
                      }}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="icon-btn toast-close" aria-label={ui('关闭通知')} onClick={() => toasts.dismiss(toast.id)}>
              ×
            </button>
            {!toast.sticky && <span className="toast-bar" style={{ animationDuration: `${TOAST_MS}ms` }} aria-hidden="true" />}
          </div>
        )
      })}
    </div>
  )
}
