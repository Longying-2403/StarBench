// The blue dots of what is new (shared/news.ts): which tabs bear one, as the app says when the page
// first asks, and gone from a tab as soon as it is opened. The sidebar shows one on the way to such a
// tab, the page on the tab itself.

import { useSyncExternalStore } from 'react'
import type { NewsPlace } from '../../shared/news.ts'
import { ui } from '../../shared/ui-text.ts'
import './News.css'

let places: readonly NewsPlace[] = []
let asked = false
/** Openings the app has not answered yet: only the answer to the last one counts, so that a dot does not flicker back in between. */
let pending = 0
const listeners = new Set<() => void>()

function tell(next: readonly NewsPlace[]): void {
  places = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!asked) {
    asked = true
    window.harness.newsState().then(
      (state) => {
        if (pending === 0) tell(state.places)
      },
      () => {}
    )
  }
  return () => {
    listeners.delete(listener)
  }
}

const snapshot = (): readonly NewsPlace[] => places

/** The tabs that bear a dot. Where the page is put together without a window (the tests), none. */
export function useNews(): readonly NewsPlace[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Whether one of the tabs of a page bears a dot. */
export const newsOn = (news: readonly NewsPlace[], page: 'settings' | 'plugins'): boolean => news.some((place) => place.startsWith(`${page}/`))

/** Whether the tab bears a dot: "settings/about", "plugins/mcp". */
export const hasNews = (news: readonly NewsPlace[], place: string): boolean => (news as readonly string[]).includes(place)

/** A tab was opened: its dot goes at once, and the app writes that down. */
export function newsSeen(place: string): void {
  const opened = places.find((p) => p === place)
  if (!opened) return
  tell(places.filter((p) => p !== opened))
  pending += 1
  window.harness.newsSeen(opened).then(
    (state) => {
      pending -= 1
      if (pending === 0) tell(state.places)
    },
    () => {
      pending -= 1
    }
  )
}

/** The dot, and what it says to a screen reader within the name of what it is on. */
export function NewsDot() {
  return (
    <>
      <span className="news-dot" aria-hidden="true" />
      <span className="news-said">{ui('有新功能')}</span>
    </>
  )
}
