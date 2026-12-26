// The pages an answer rests on, and where in it each is named: what the service that wrote the
// answer says of that in fields of its own (Claude's citations of its web search). The words of
// the answer are never read for it. An address, or a "[1]", that a model writes into them is text
// like any other, and becomes no source by that.

import type { MarkdownNode } from './github.ts'
import { revealHidden } from './hidden-chars.ts'
import { webPlace } from './links.ts'
import type { WebPlace } from './links.ts'
import { cutAt } from './well-formed.ts'

/** A page an answer names as its source. */
export interface CitedPage {
  /** Its address; left out where what the service gave leads to no page on the web. */
  url?: string
  /** Its title, as `citedTitle` leaves it; left out where it has none. */
  title?: string
}

/** What an answer cites. */
export interface Cited {
  /** Each page once, in the order the answer first names them: the first is number 1. */
  pages: CitedPage[]
  /**
   * The words that rest on them, in the order of the text: `at` is where the words end, as how much
   * of the answer's text that is (in UTF-16 units), `page` which of `pages` it is, counted from 0.
   */
  marks: { at: number; page: number }[]
}

/** How many pages of an answer get a number, and how many numbers it can hold. What is past that stays as it was written, without one. */
export const MAX_CITED_PAGES = 100
export const MAX_CITED_MARKS = 500
/** How long a title may be, in UTF-16 units. */
const MAX_TITLE = 160

/**
 * The title of a page as it is kept and shown. The page's author wrote it, so it is one line,
 * without the characters that do not show or that turn the direction of what stands around them.
 */
export function citedTitle(title: unknown): string | undefined {
  if (typeof title !== 'string') return undefined
  const shown = revealHidden(title.replace(/\s+/g, ' ')).filter((piece) => typeof piece === 'string').join('').trim()
  return shown.length > MAX_TITLE ? `${cutAt(shown, MAX_TITLE - 1).trimEnd()}…` : shown || undefined
}

/** A page a service names, as it is kept; null where it names none: neither an address on the web nor a title. */
export function citedPage(url: unknown, title: unknown): CitedPage | null {
  const address = typeof url === 'string' ? webPlace(url)?.address : undefined
  const name = citedTitle(title)
  return address || name ? { ...(address ? { url: address } : {}), ...(name ? { title: name } : {}) } : null
}

/**
 * Where a source leads: what its number and its title go to, and the site it is listed with. Null
 * where nothing can be opened: there is no address on the web, or one with a name in front of the
 * site (`https://github.com@elsewhere.example/`), which makes one site read as another.
 */
export function citedPlace(page: CitedPage): WebPlace | null {
  const place = page.url ? webPlace(page.url) : null
  return place?.named ? null : place
}

const isBag = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isIndex = (value: unknown, below: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

/**
 * What an answer (`text`) cites, as the file of its conversation has it. A file can be broken, or
 * have been changed, so every page goes through what it went through when the service named it.
 * Where anything is not as the app writes it the answer has no sources at all: a number that
 * stood behind other words, or for another page, would be worse than none.
 */
export function citedOf(value: unknown, text: string): Cited | undefined {
  if (!isBag(value) || !Array.isArray(value.pages) || !Array.isArray(value.marks)) return undefined
  if (!value.marks.length || value.marks.length > MAX_CITED_MARKS || value.pages.length > MAX_CITED_PAGES) return undefined
  const pages: CitedPage[] = []
  for (const kept of value.pages as unknown[]) {
    const page = isBag(kept) ? citedPage(kept.url, kept.title) : null
    if (!page) return undefined
    pages.push(page)
  }
  const marks: Cited['marks'] = []
  for (const mark of value.marks as unknown[]) {
    // The words before a number are there, and end no later than the answer.
    if (!isBag(mark) || !mark.at || !isIndex(mark.at, text.length + 1) || !isIndex(mark.page, pages.length)) return undefined
    marks.push({ at: mark.at, page: mark.page })
  }
  return { pages, marks }
}

/**
 * What an answer cites, once its text (`text`, as far as it is written) has a piece at its end,
 * from `from` on, that rests on `named`. The same object where that adds nothing.
 */
export function citing(before: Cited | undefined, text: string, from: number, named: readonly CitedPage[]): Cited | undefined {
  const at = text.trimEnd().length
  // Nothing in the piece can be seen, so there is nothing a number could stand by.
  if (at <= from) return before
  const pages = [...(before?.pages ?? [])]
  const marks = [...(before?.marks ?? [])]
  for (const page of named) {
    if (marks.length >= MAX_CITED_MARKS) break
    // A page is told by its address, and by its title only where it has none.
    let index = pages.findIndex((known) => (page.url ? known.url === page.url : !known.url && known.title === page.title))
    if (index < 0) {
      if (pages.length >= MAX_CITED_PAGES) continue
      index = pages.push(page) - 1
    }
    // Several passages of one page behind one piece are one number.
    if (!marks.some((mark) => mark.at === at && mark.page === index)) marks.push({ at, page: index })
  }
  return marks.length === (before?.marks.length ?? 0) ? before : { pages, marks }
}

/** A node of the Markdown tree with where it stands in the text, and what it becomes on the page. */
interface PlacedNode extends MarkdownNode {
  children?: PlacedNode[]
  position?: { start: { offset?: number }; end: { offset?: number } }
  data?: { hName: string; hProperties: Record<string, unknown> }
}

/** What a number is on the page until the page draws it. Markdown makes no such element of an answer's own words. */
export const CITED_ELEMENT = 'cite'

/** The parts of a text that words stand in, and so the numbers among them. */
const HOLDS_WORDS = new Set(['paragraph', 'heading', 'tableCell', 'emphasis', 'strong', 'delete'])
/** The parts that hold others below one another, where the numbers can have a line of their own. */
const HOLDS_LINES = new Set(['root', 'blockquote', 'listItem', 'footnoteDefinition'])

/** Where a node stands in the text. A number that was put in stands nowhere. */
const startOf = (node: PlacedNode): number => node.position?.start.offset ?? Infinity
const endOf = (node: PlacedNode): number => node.position?.end.offset ?? Infinity
const wordsOf = (node: PlacedNode): string => node.value ?? (node.children ?? []).map(wordsOf).join('')

/** A sign that is written by its name or its number: `&amp;`, `&#8217;`. */
const NAMED_SIGN = /&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});/iy

/**
 * Where in the text between `from` and `to` each unit of `words` ends. The words are what is
 * written there, save for what Markdown takes out (a backslash before a sign, what a line of a
 * list or a quote begins with) and for the signs it reads by their names.
 */
function endsIn(text: string, from: number, to: number, words: string): number[] {
  const ends: number[] = []
  for (let i = from; i < to && ends.length < words.length; ) {
    NAMED_SIGN.lastIndex = i
    const named = NAMED_SIGN.exec(text)?.[0]
    if (named && !words.startsWith(named, ends.length)) {
      const units = (words.codePointAt(ends.length) ?? 0) > 0xffff ? 2 : 1
      i += named.length
      for (let n = 0; n < units; n++) ends.push(i)
    } else {
      i++
      if (text[i - 1] === words[ends.length]) ends.push(i)
    }
  }
  return ends
}

/**
 * Says of every part of the tree where it stands. Markdown leaves that out where it finds an
 * address written out in a piece of text, and makes several parts of that piece.
 */
function settle(node: PlacedNode, text: string): void {
  let at = startOf(node)
  node.children?.forEach((part, i, parts) => {
    if (!part.position) {
      const next = parts.slice(i + 1).find((one) => one.position)
      const end = endsIn(text, at, next ? startOf(next) : endOf(node), wordsOf(part)).at(-1) ?? at
      part.position = { start: { offset: at }, end: { offset: end } }
    }
    at = endOf(part)
    settle(part, text)
  })
}

/** Puts `numbers` into `parent` at the place `at` of the text. False where it has no place for them. */
function putIn(parent: PlacedNode, text: string, at: number, numbers: PlacedNode[]): boolean {
  const parts = (parent.children ??= [])
  const among = HOLDS_WORDS.has(parent.type)
  const index = parts.findLastIndex((part) => startOf(part) < at)
  const part = index < 0 ? undefined : parts[index]
  if (part?.type === 'text' && at < endOf(part)) {
    const words = part.value ?? ''
    const written = text.slice(startOf(part), at)
    // As a rule the words are the text itself. Otherwise they are counted.
    const cut = words.startsWith(written) ? written.length : endsIn(text, startOf(part), at, words).length
    parts.splice(index, 1, { ...part, value: words.slice(0, cut) }, ...numbers, ...(cut < words.length ? [{ type: 'text', value: words.slice(cut) }] : []))
    return true
  }
  // Bold words that end here keep their end: the number stands behind it. Nor does a number stand
  // in a link, where a press would be for both.
  const inside = part?.children && part.type !== 'link' && part.type !== 'linkReference' && !(among && at >= endOf(part))
  if (inside && putIn(part, text, at, numbers)) return true
  // After a block that holds no words, one of code for one, the numbers have a line of their own.
  if (among) parts.splice(index + 1, 0, ...numbers)
  else if (part && HOLDS_LINES.has(parent.type)) parts.splice(index + 1, 0, { type: 'paragraph', children: numbers })
  else return false
  return true
}

/** The end of a sentence right after its last word: its full stop, with the quotes, the brackets and the ends of bold words around it. A point inside a word or a number ends none. */
const SENTENCE_END = /[*_~"'”’)\]」』）】》〉]*(?:[。！？…]+|[.!?]+(?![\p{L}\p{N}]))["'”’)\]」』）】》〉]*/uy

/** Where the number of words that end at `at` stands: behind the sentence where they are the last of it, or else right behind them. */
function placeOf(text: string, at: number): number {
  SENTENCE_END.lastIndex = at
  return at + (SENTENCE_END.exec(text)?.[0].length ?? 0)
}

/** Signs as wide as a letter with the second half of them empty: a number stands closer to one, or it would seem to belong to what follows it. */
const HALF_EMPTY = /[。，、；：！？）」』】》〉]/
/** Words that follow at once, so that a number needs a gap before them. A space is one, and a sign belongs right behind the number. */
const WORDS_FOLLOW = /[*_~]*[^\s*_~|，。、；：！？）」』】》〉…,.;:!?)\]"'”’]/y

/**
 * Puts the numbers of what an answer cites into the Markdown tree that was read from its text
 * (`text`), each behind the words it belongs to, as an element that says which page it is
 * (`dataPage`). Of the first in a place it says whether it follows a sign that is half empty
 * (`dataNear`), of the last whether words follow it at once (`dataApart`). The page draws it
 * (`CitedMark` in Cited.tsx).
 */
export function markCited(tree: MarkdownNode, text: string, cited: Cited): void {
  const byPlace = new Map<number, Set<number>>()
  for (const { at, page } of cited.marks) {
    if (!cited.pages[page]) continue
    const place = placeOf(text, at)
    byPlace.set(place, (byPlace.get(place) ?? new Set()).add(page))
  }
  if (!byPlace.size) return
  settle(tree, text)
  // From the end on: what is put in changes nothing of where the words before it stand.
  for (const [place, pages] of [...byPlace].sort(([a], [b]) => b - a)) {
    const numbers = [...pages].map((page): PlacedNode => ({ type: 'cited', data: { hName: CITED_ELEMENT, hProperties: { dataPage: page } } }))
    if (HALF_EMPTY.test(text[place - 1])) numbers[0].data!.hProperties.dataNear = ''
    WORDS_FOLLOW.lastIndex = place
    if (WORDS_FOLLOW.test(text)) numbers.at(-1)!.data!.hProperties.dataApart = ''
    putIn(tree, text, place, numbers)
  }
}
