// The categories of the archived conversations (GitHub issue #6): the person sorts what they have
// put away under names of their own. A category is nothing but its name, kept with each
// conversation that stands in it (`Session.archiveCategory`): there is no list of categories
// beside the conversations. So a category is there for as long as a conversation stands in it, a
// conversation stands in one at most, and only an archived one stands in any. The name is shown as
// text and compared as text; it is never made part of a path or of a key of the settings. Used by
// both the main process and the page.

import type { SessionSummary } from './types.ts'
import { cutAt, whole } from './well-formed.ts'

/** How long the name of a category may be. */
export const CATEGORY_NAME_LIMIT = 40

/**
 * A name for a category as it is kept: on one line, without space around it, without characters
 * that only steer a terminal, without the ones that turn the direction of text around (with
 * those, a name shows as letters in another order than it has), spelled one way where Unicode has
 * two for the same letters, and no longer than names may be. Empty when nothing is left, and for
 * what is no text. What joins several characters into one stays: an emoji can be written with it.
 * A name that a file holds is read through this as well (`categoryOf`), so one kept before the
 * direction marks were taken out reads without them everywhere, and can be renamed like any other.
 */
export function cleanCategoryName(name: unknown): string {
  if (typeof name !== 'string') return ''
  const plain = whole(name).normalize('NFC').replace(/\p{Bidi_Control}+/gu, '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim()
  return cutAt(plain, CATEGORY_NAME_LIMIT).trim()
}

/**
 * The category an archived conversation stands in, as its file names it. Undefined for one that is
 * not archived, and where the file names none that reads like a name: a file can be changed by hand.
 */
export function categoryOf(session: { archived?: unknown; archiveCategory?: unknown }): string | undefined {
  return session.archived ? cleanCategoryName(session.archiveCategory) || undefined : undefined
}

/**
 * Which of two names comes first, in the way of the language the interface is shown in; a number
 * in a name counts as a number. Names that are the same to that way are told apart by their
 * letters, so that the order never depends on the order they came in.
 */
function byName(language: string | undefined): (a: string, b: string) => number {
  let collator: Intl.Collator
  try {
    collator = new Intl.Collator(language, { numeric: true })
  } catch {
    // Not a language the system knows by that name: its own way, then.
    collator = new Intl.Collator(undefined, { numeric: true })
  }
  return (a, b) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0)
}

export interface CategoryGroup {
  name: string
  /** In the order they were given: most recent first, as the list has them. */
  sessions: SessionSummary[]
}

/**
 * Sorts archived conversations into their categories. `groups` are the categories by name, and
 * `rest` holds the conversations that stand in none. Inside each the conversations keep the order
 * they came in.
 */
export function groupByCategory(sessions: readonly SessionSummary[], language?: string): { groups: CategoryGroup[]; rest: SessionSummary[] } {
  const groups = new Map<string, CategoryGroup>()
  const rest: SessionSummary[] = []
  for (const session of sessions) {
    const name = categoryOf(session)
    if (!name) {
      rest.push(session)
      continue
    }
    let group = groups.get(name)
    if (!group) {
      group = { name, sessions: [] }
      groups.set(name, group)
    }
    group.sessions.push(session)
  }
  const order = byName(language)
  return { groups: [...groups.values()].sort((a, b) => order(a.name, b.name)), rest }
}

/** The names of the categories that conversations stand in, in the order the list shows them. */
export function categoriesOf(sessions: readonly SessionSummary[], language?: string): string[] {
  return groupByCategory(sessions, language).groups.map((group) => group.name)
}
