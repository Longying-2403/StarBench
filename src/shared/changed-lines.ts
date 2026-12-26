// Which lines a conversation has added to files and taken out of them, and how many: as `git diff`
// would say it, with each file held against what it was before the conversation first wrote it,
// however often it was written since. A line that was written twice counts once, and a file that is
// again what it was counts not at all.
//
// All of it is kept in the file of the conversation, and goes with it: the numbers, and the lines
// themselves, those that are gone as well as those that are new, with a few around them. So they can
// be looked at (ChangesPage.tsx), and what was written over can be had back, whatever has become of
// the file since; and no file is read for it again.
//
// Nothing here draws anything, and nothing here reads a file: the tools that write files hand over
// what a file said before and after (main/tools.ts).

import type { StoredMessage } from './types.ts'
import { cutAt } from './well-formed.ts'

/** One write of a file that went well. */
export interface Written {
  /** The file, by its full path. */
  file: string
  /** What it said before. Null where there was no such file; left out where that could not be read. */
  before?: string | null
  /** What it said before is no text in UTF-8 or UTF-16. `before` is what can be made of it: good for counting lines, and not to be kept. */
  odd?: true
  /** What it says now. */
  after: string
}

/**
 * A stretch of a file around what was changed in it: from which line on, counted from 0 in the file
 * as it is now, and the lines, each with a sign before it and a line end after it. The sign is a
 * blank for a line that is as it was, `+` for one that is new, and `-` for one that is gone.
 */
export type Stretch = [at: number, lines: string]

/**
 * Why there are no lines, only numbers: too much of the file changed ('file'), or of all the files
 * together ('all'); the file was no text before ('text'); or what was kept does not read as lines
 * any more ('lost').
 */
export type WhyNone = 'file' | 'all' | 'text' | 'lost'

/** What was changed from one text of a file to a later one: by one write, or by several of the conversation's with nobody else's in between. */
export interface Part {
  /** Lines the later text has and the earlier one had not. */
  added: number
  /** Lines the earlier text had and the later one has not. */
  removed: number
  /** Those lines, a stretch at a time. Left out where they are not kept. */
  lines?: Stretch[]
  /** Said where they are not. */
  why?: WhyNone
  /** The earlier text could not be read: all of the later one counts as new. */
  unread?: true
  /** Somebody else changed the file after the part before this one: of that nothing is counted. */
  apart?: true
}

/** What a conversation has changed of one file. */
export interface FileChange {
  file: string
  /** There was no such file before the conversation made it. */
  made?: true
  /** Which text the conversation left the file with (`markOf`). */
  mark: string
  /** One after the other: another one begins where the file is not as the conversation left it, and where the lines so far leave no room. */
  parts: Part[]
}

/** What a conversation has changed, a file at a time, in the order it first wrote them. */
export interface Changes {
  files: FileChange[]
  /** Not all that the conversation wrote is counted: it had written files before the counting began, or what was kept of one could not be read back. */
  partial?: true
}

/** So much is kept of the lines of one file, and of those of a whole conversation, in characters. */
export const FILE_ROOM = 250_000
export const ALL_ROOM = 1_000_000
/** And no more lines of one file than this that came or went. */
export const FILE_LINES = 20_000
/**
 * A file that says more than this now, in characters, is not held against what it was line by line:
 * all of it counts as new. The tools read no file of that size either, and one edit can make one of
 * very many lines out of a small one, more than there is room for in memory.
 */
export const LONG = 1_000_000

/** How many lines a text has, as `linesOf` takes it apart. */
function lineCount(text: string): number {
  let count = 0
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) count++
  return text === '' || text.endsWith('\n') ? count : count + 1
}

/** The lines of a text. How a line ends is no part of it (LF, or CR and LF), nor is whether the last one ends at all. */
function linesOf(text: string): string[] {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  return lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line))
}

/**
 * Each line as a number: two lines have the same one where they say the same. The number has 53
 * bits, made the way of cyrb53, which is in the public domain.
 */
function numbersOf(lines: readonly string[]): Float64Array {
  return Float64Array.from(lines, (line) => {
    let a = 0xdeadbeef
    let b = 0x41c6ce57
    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i)
      a = Math.imul(a ^ code, 2654435761)
      b = Math.imul(b ^ code, 1597334677)
    }
    const x = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
    const y = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(x ^ (x >>> 13), 3266489909)
    return 4294967296 * (2097151 & y) + (x >>> 0)
  })
}

/** Which text these lines are, in a few letters. */
function markOf(lines: Float64Array): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (const line of lines) {
    a = Math.imul(a ^ (line >>> 0), 2654435761) ^ (a >>> 15)
    b = Math.imul(b ^ Math.floor(line / 4294967296) ^ a, 1597334677) ^ (b >>> 13)
  }
  return [lines.length, a >>> 0, b >>> 0].map((part) => part.toString(36)).join('.')
}

/** How far apart two texts may be, in lines, for the shortest way between them to be looked for (`shortest`). */
const FAR = 2000
/** How many steps are taken in all to compare two texts, from line to line and past lines that are the same. Whatever is not settled by then counts as changed. */
const STEPS = 20_000_000

/** Some lines of a text, by where they stand in it. */
type Places = Int32Array

/** Where each line stands among these, by its number; -1 for one that is there more than once. */
function standing(text: Float64Array, places: Places): Map<number, number> {
  const at = new Map<number, number>()
  places.forEach((place, i) => at.set(text[place], at.has(text[place]) ? -1 : i))
  return at
}

/** Of pairs that stand in the order of their first number, the most that stand in the order of their second as well. */
function inOrder(pairs: readonly [number, number][]): [number, number][] {
  /** For each length, the pair at the end of a row that long, the one with the least second number. */
  const ends: number[] = []
  const before = new Int32Array(pairs.length)
  pairs.forEach(([, second], at) => {
    let low = 0
    for (let high = ends.length; low < high; ) {
      const middle = (low + high) >> 1
      if (pairs[ends[middle]][1] < second) low = middle + 1
      else high = middle
    }
    before[at] = low > 0 ? ends[low - 1] : -1
    ends[low] = at
  })
  const row: [number, number][] = []
  for (let at = ends.at(-1) ?? -1; at >= 0; at = before[at]) row.push(pairs[at])
  return row.reverse()
}

/**
 * Which lines of `a` are gone in `b`, and which of `b` are new: as few as there can be, unless the
 * two are too far apart to find that out in a moment.
 */
function compared(a: Float64Array, b: Float64Array): [gone: Uint8Array, came: Uint8Array] {
  const gone = new Uint8Array(a.length)
  const came = new Uint8Array(b.length)
  let steps = STEPS

  /**
   * The shortest way from one to the other, by the greedy way of Myers (1986): after `d` lines taken
   * out or put in, how far each diagonal reaches. False where it takes more than `FAR` of them.
   */
  const shortest = (p: Places, q: Places): boolean => {
    const most = Math.min(p.length + q.length, FAR)
    const middle = most + 1
    const reach = new Int32Array(2 * most + 3)
    const rounds: Int32Array[] = []
    for (let d = 0; d <= most; d++) {
      steps -= d + 1
      if (steps < 0) return false
      const round = new Int32Array(d + 1)
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && reach[middle + k - 1] < reach[middle + k + 1]) ? reach[middle + k + 1] : reach[middle + k - 1] + 1
        let y = x - k
        const from = x
        while (x < p.length && y < q.length && a[p[x]] === b[q[y]]) {
          x++
          y++
        }
        steps -= x - from
        reach[middle + k] = x
        round[(k + d) / 2] = x
        if (x < p.length || y < q.length) continue
        // There. Back along the way that led here, one line at a time.
        x = p.length
        y = q.length
        for (let left = d; left > 0; left--) {
          const at = x - y
          const before = rounds[left - 1]
          const of = (diagonal: number): number => before[(diagonal + left - 1) / 2]
          const down = at === -left || (at !== left && of(at - 1) < of(at + 1))
          x = down ? of(at + 1) : of(at - 1)
          y = x - (down ? at + 1 : at - 1)
          if (down) came[q[y]] = 1
          else gone[p[x]] = 1
        }
        return true
      }
      rounds.push(round)
    }
    return false
  }

  const settle = (p: Places, q: Places): void => {
    let from = 0
    while (from < p.length && from < q.length && a[p[from]] === b[q[from]]) from++
    let end = 0
    while (end < p.length - from && end < q.length - from && a[p[p.length - 1 - end]] === b[q[q.length - 1 - end]]) end++
    // A line that the other side does not have at all is changed, whatever becomes of the rest.
    const those = p.subarray(from, p.length - end)
    const these = q.subarray(from, q.length - end)
    const ofA = standing(a, those)
    const ofB = standing(b, these)
    for (const at of those) if (!ofB.has(a[at])) gone[at] = 1
    for (const at of these) if (!ofA.has(b[at])) came[at] = 1
    const left = those.filter((at) => ofB.has(a[at]))
    const right = these.filter((at) => ofA.has(b[at]))
    if (left.length === 0 || right.length === 0 || shortest(left, right)) return
    // Too far apart. The lines that each side has once are taken for the same, as many of them as
    // stand in the same order on both, and what lies between two of them is compared for itself.
    const there = standing(b, right)
    const once = [...standing(a, left)].flatMap(([line, i]): [number, number][] => (i >= 0 && (there.get(line) ?? -1) >= 0 ? [[i, there.get(line)!]] : []))
    if (once.length === 0 || steps < 0) {
      for (const at of left) gone[at] = 1
      for (const at of right) came[at] = 1
      return
    }
    let i = 0
    let j = 0
    for (const [x, y] of [...inOrder(once), [left.length, right.length]]) {
      settle(left.subarray(i, x), right.subarray(j, y))
      i = x + 1
      j = y + 1
    }
  }
  settle(new Int32Array(a.length).map((_, at) => at), new Int32Array(b.length).map((_, at) => at))
  return [gone, came]
}

/**
 * What `compared` found, held against what the lines say. It goes by their numbers, and a line can be
 * written that has the number of another one on purpose: that would be a change nobody is shown.
 */
function heldTogether(before: readonly string[], after: readonly string[], [gone, came]: [gone: Uint8Array, came: Uint8Array]): [gone: Uint8Array, came: Uint8Array] {
  for (let i = 0, j = 0; i < before.length; i++) {
    if (gone[i]) continue
    while (came[j]) j++
    if (before[i] !== after[j]) gone[i] = came[j] = 1
    j++
  }
  return [gone, came]
}

/** A place where a file differs from what it was: `gone` lines from line `i` on of what it was, and in their stead `came` lines from line `j` on of what it is. */
interface Place {
  i: number
  gone: number
  j: number
  came: number
}

/** The places where lines are `gone` or `came`, one after the other. At least one line that both have lies between two of them. */
function placesOf(gone: Uint8Array, came: Uint8Array): Place[] {
  const places: Place[] = []
  for (let i = 0, j = 0; i < gone.length || j < came.length; i++, j++) {
    const place = { i, gone: 0, j, came: 0 }
    while (gone[i]) i++
    while (came[j]) j++
    place.gone = i - place.i
    place.came = j - place.j
    if (place.gone > 0 || place.came > 0) places.push(place)
    // Here is a line that both have, or the end of both.
  }
  return places
}

/** How far a line is moved in. A tab counts for four. */
const movedIn = (line: string): number => [.../^[ \t]*/.exec(line)![0]].reduce((sum, sign) => sum + (sign === '\t' ? 4 : 1), 0)

/** So many lines further up or down is looked for a better place to begin (`settled`). */
const SLIDE = 100

/**
 * The places as a person would mark them. Where lines were only put in, or only taken out, it can
 * be left open which of them those were: of a function put after another one, the last brace of the
 * one above can stand for its own. Taken are the lines that begin furthest to the left, rather
 * after an empty line, and of what is left the last.
 */
function settled(places: readonly Place[], before: readonly string[], after: readonly string[]): Place[] {
  const out: Place[] = []
  places.forEach((place, n) => {
    const last = out.at(-1)
    const next = places[n + 1]
    // One line that both have stays between two places.
    const up = Math.min(SLIDE, last ? place.j - last.j - last.came - 1 : place.j)
    const down = Math.min(SLIDE, next ? next.j - place.j - place.came - 1 : after.length - place.j - place.came)
    const [lines, from, count] = place.came > 0 ? [after, place.j, place.came] : [before, place.i, place.gone]
    let first = 0
    let end = 0
    if (place.gone === 0 || place.came === 0) {
      while (first > -up && lines[from + first - 1] === lines[from + first + count - 1]) first--
      while (end < down && lines[from + end] === lines[from + end + count]) end++
    }
    /** How little speaks for this many lines further down. */
    const against = (by: number): number => {
      let at = from + by
      while (at < from + by + count - 1 && lines[at].trim() === '') at++
      return 2 * movedIn(lines[at]) + (lines[at - 1]?.trim() === '' ? 0 : 1)
    }
    let by = end
    if (first < end) for (let least = against(end), at = end - 1; at >= first; at--) if (against(at) < least) [by, least] = [at, against(at)]
    out.push({ ...place, i: place.i + by, j: place.j + by })
  })
  return out
}

/** So many lines are kept around what was changed, above it and below. */
const AROUND = 3

/** The stretches around these places: one for several of them where they lie close together. */
function stretchesOf(places: readonly Place[], before: readonly string[], after: readonly string[]): Stretch[] {
  const stretches: Stretch[] = []
  let at = 0
  let lines: string[] = []
  const put = (sign: string, text: readonly string[], from: number, to: number): void => {
    for (let i = from; i < to; i++) lines.push(`${sign}${text[i]}\n`)
  }
  places.forEach(({ i, gone, j, came }, n) => {
    if (lines.length === 0) {
      at = Math.max(0, j - AROUND)
      put(' ', after, at, j)
    }
    put('-', before, i, i + gone)
    put('+', after, j, j + came)
    const end = j + came
    const next = places[n + 1]?.j ?? Infinity
    const close = next - end <= 2 * AROUND
    put(' ', after, end, close ? next : Math.min(after.length, end + AROUND))
    if (close) return
    stretches.push([at, lines.join('')])
    lines = []
  })
  return stretches
}

/** The lines of a stretch, each with its sign. */
const signedLines = (lines: string): string[] => lines.split('\n').slice(0, -1)

/** The lines of a file as it was before, from those it has now. Null where the stretches are not of these lines. */
function takenBack(now: readonly string[], stretches: readonly Stretch[]): string[] | null {
  const lines: string[] = []
  let from = 0
  for (const [at, text] of stretches) {
    if (at > now.length) return null
    while (from < at) lines.push(now[from++])
    for (const line of signedLines(text)) {
      const said = line.slice(1)
      if (line[0] !== '-' && now[from++] !== said) return null
      if (line[0] !== '+') lines.push(said)
    }
  }
  while (from < now.length) lines.push(now[from++])
  return lines
}

/** How many lines came and went in these parts. */
const countOf = (parts: readonly Part[]): { added: number; removed: number } =>
  parts.reduce((sum, { added, removed }) => ({ added: sum.added + added, removed: sum.removed + removed }), { added: 0, removed: 0 })
const isChange = ({ added, removed }: Part): boolean => added + removed > 0

/** What the lines kept in these parts take, in characters. */
const roomOf = (parts: readonly Part[]): number => parts.reduce((sum, { lines = [] }) => sum + lines.reduce((all, [, text]) => all + text.length, 0), 0)

/**
 * The changes with one more write counted. As long as nobody but the conversation writes a file, it
 * is held against what it was before the conversation first wrote it. Where a file is not as the
 * conversation left it (a command changed it, or the person did), what was changed of it so far
 * stands, and the write is put beside that, against the file as it was right before. So it is where
 * there is no room for the lines of both together: what was kept once stays.
 */
export function withWrite(changes: Changes, { file, before, odd, after }: Written): Changes {
  const found = changes.files.find((change) => change.file === file)
  // Made by the conversation, deleted since, and made once more: all of it is new.
  const known = found?.made && before === null ? undefined : found
  const files = changes.files.filter((change) => change !== found)
  const right = linesOf(before ?? '')
  const long = after.length > LONG
  const now = long ? [] : linesOf(after)
  const numbers = numbersOf(now)
  // Of a long one nothing is known afterwards: the next write is put beside this one.
  const mark = long ? '' : markOf(numbers)
  const elsewhere = files.reduce((sum, { parts }) => sum + roomOf(parts), 0)

  /** The part that leads from these lines to those there are now, kept beside some others. Lines that are no text are only counted. */
  const partFrom = (first: readonly string[], beside: readonly Part[], noText = false): Part => {
    if (long) return { added: lineCount(after), removed: first.length, why: noText ? 'text' : 'file' }
    const places = placesOf(...heldTogether(first, now, compared(numbersOf(first), numbers)))
    const part: Part = { added: places.reduce((sum, { came }) => sum + came, 0), removed: places.reduce((sum, { gone }) => sum + gone, 0) }
    if (noText) return { ...part, why: 'text' }
    const kept = countOf(beside.filter(({ lines }) => lines))
    if (kept.added + kept.removed + part.added + part.removed > FILE_LINES) return { ...part, why: 'file' }
    const lines = stretchesOf(settled(places, first, now), first, now)
    const room = roomOf([{ ...part, lines }]) + roomOf(beside)
    return room > FILE_ROOM ? { ...part, why: 'file' } : room + elsewhere > ALL_ROOM ? { ...part, why: 'all' } : { ...part, lines }
  }

  const goesOn = known !== undefined && known.mark === markOf(numbersOf(right))
  const earlier = known?.parts ?? []
  const last = earlier.at(-1)
  const first = goesOn && last?.lines ? takenBack(right, last.lines) : null
  let parts: Part[] | undefined
  if (last && first) {
    const { unread, apart } = last
    const part = partFrom(first, earlier.slice(0, -1))
    if (part.lines) parts = [...earlier.slice(0, -1), { ...part, ...(unread ? { unread } : {}), ...(apart ? { apart } : {}) }]
  }
  if (!parts) {
    const beside = earlier.filter(isChange)
    const former = beside.at(-1)
    const part = partFrom(right, beside, odd)
    // Of what there is no room for the numbers are told in one, however many writes it was.
    if (former?.why && former.why === part.why) parts = [...beside.slice(0, -1), { ...former, ...countOf([former, part]) }]
    else parts = [...beside, { ...part, ...(before === undefined ? { unread: true } : {}), ...(former && !goesOn && before !== undefined ? { apart: true } : {}) }]
  }
  const made = found ? found.made === true : before === null
  // A file that is again what it was is changed no more. Any other keeps its place among them.
  if (made || parts.some(isChange)) files.splice(found ? changes.files.indexOf(found) : files.length, 0, { file, ...(made ? { made: true } : {}), mark, parts })
  return { ...changes, files }
}

/** Whether the conversation has written a file before: a result says so of a call to one of the tools that do. */
function wroteBefore(messages: readonly StoredMessage[]): boolean {
  const calls = new Set<string>()
  return messages.some((message) => {
    if (message.role === 'assistant') for (const call of message.tool_calls ?? []) if (call.name === 'write_file' || call.name === 'edit_file') calls.add(call.id)
    return message.role === 'tool' && calls.has(message.tool_call_id) && /^(?:Wrote|Replaced) \d/.test(message.content)
  })
}

/** What a conversation has changed with one more write counted. `messages` is the conversation as it stands, the result of this write not yet in it. */
export function countWrite(changes: Changes | undefined, write: Written, messages: readonly StoredMessage[]): Changes {
  return withWrite(changes ?? { files: [], ...(wroteBefore(messages) ? { partial: true } : {}) }, write)
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

/** The stretches of a part, where they read as such: one behind the other, and with as many lines that came and went as the part counts. */
function readLines(value: unknown, { added, removed }: Part): Stretch[] | null {
  if (!Array.isArray(value)) return null
  const lines: Stretch[] = []
  const signs = { ' ': 0, '+': 0, '-': 0 }
  let from = 0
  for (const stretch of value as unknown[]) {
    const [at, text] = Array.isArray(stretch) ? (stretch as unknown[]) : []
    if (!isCount(at) || at < from || typeof text !== 'string' || text.length > FILE_ROOM || !text.endsWith('\n')) return null
    from = at
    for (const [sign] of signedLines(text)) {
      if (sign !== ' ' && sign !== '+' && sign !== '-') return null
      signs[sign]++
      if (sign !== '-') from++
    }
    lines.push([at, text])
  }
  return signs['+'] === added && signs['-'] === removed ? lines : null
}

/**
 * What a conversation's file holds of its changes, as the app writes it. The file can be damaged, or
 * changed by hand. Of a part whose lines do not read as such, or are more than are ever kept, the
 * numbers are left; a file without numbers is left out, and it is said that not all is counted; and
 * where nothing reads, there is nothing.
 */
export function readChanges(value: unknown): Changes | undefined {
  const { files, partial } = record(value)
  if (!Array.isArray(files)) return undefined
  const read: FileChange[] = []
  let room = 0
  for (const entry of files as unknown[]) {
    const { file, made, mark, parts } = record(entry)
    if (typeof file !== 'string' || !file || read.some((other) => other.file === file) || !Array.isArray(parts)) continue
    const its: Part[] = []
    for (const one of parts as unknown[]) {
      const { added, removed, lines, why, unread, apart } = record(one)
      if (!isCount(added) || !isCount(removed)) continue
      const part: Part = { added, removed }
      const told = lines === undefined ? null : readLines(lines, part)
      const takes = told ? roomOf([{ ...part, lines: told }]) : 0
      const kept = countOf(its.filter((other) => other.lines))
      const fits = kept.added + kept.removed + added + removed <= FILE_LINES && roomOf(its) + takes <= FILE_ROOM && room + takes <= ALL_ROOM
      its.push({
        ...part,
        ...(told && fits ? { lines: told } : { why: lines === undefined && (why === 'file' || why === 'all' || why === 'text') ? why : 'lost' }),
        ...(unread === true ? { unread: true } : {}),
        ...(apart === true ? { apart: true } : {})
      })
      if (told && fits) room += takes
    }
    if (its.length > 0) read.push({ file, ...(made === true ? { made: true } : {}), mark: typeof mark === 'string' ? mark : '', parts: its })
  }
  return { files: read, ...(partial === true || read.length < files.length ? { partial: true } : {}) }
}

/** What a file comes to, and what all of them do. */
export const fileTotals = ({ parts }: FileChange): { added: number; removed: number } => countOf(parts)
export const changeTotals = (changes: Changes | null | undefined): { added: number; removed: number } => countOf((changes?.files ?? []).flatMap(({ parts }) => parts))

/** A line as it is looked at: its sign, its number in the file as it was and as it is, and what it says. */
export interface Row {
  sign: ' ' | '+' | '-'
  before?: number
  now?: number
  text: string
}

/** The lines of a part, stretch by stretch, each with its numbers. */
export function rowsOf({ lines = [] }: Part): Row[][] {
  /** How many lines more there are now than there were, down to where we are. */
  let more = 0
  return lines.map(([at, text]) => {
    let line = at
    return signedLines(text).map((said): Row => {
      const words = said.slice(1)
      if (said[0] === '-') return { sign: '-', before: line + 1 - more--, text: words }
      line++
      if (said[0] === ' ') return { sign: ' ', before: line - more, now: line, text: words }
      more++
      return { sign: '+', now: line, text: words }
    })
  })
}

/** So much is shown of a long line before the place where it differs from the one in whose stead it stands. */
const LEAD = 200

/**
 * From which character on each of these lines is shown where no more than `wide` of one are. A line
 * that is longer and was changed further on would look the same before and after: it is shown from
 * a little before that place on, beside the line on the other side that it has most in common with.
 */
export function shownFrom(rows: readonly Row[], wide: number): number[] {
  const from = rows.map(() => 0)
  let start = 0
  while (start < rows.length) {
    let end = start
    while (end < rows.length && rows[end].sign !== ' ') end++
    const long = Array.from({ length: end - start }, (_, i) => start + i).filter((i) => rows[i].text.length > wide)
    for (const i of long) {
      let same = 0
      for (const j of long) {
        if (rows[j].sign === rows[i].sign) continue
        const [a, b] = [rows[i].text, rows[j].text]
        let at = 0
        while (at < a.length && at < b.length && a.charCodeAt(at) === b.charCodeAt(at)) at++
        same = Math.max(same, at)
      }
      if (same > wide - LEAD) from[i] = cutAt(rows[i].text, same - LEAD).length
    }
    start = Math.max(end, start + 1)
  }
  return from
}

/** The lines of a file that are gone, as they were: what can be had back of it. */
export const goneLines = ({ parts }: FileChange): string[] =>
  parts.flatMap(({ lines = [] }) => lines.flatMap(([, text]) => signedLines(text).filter((line) => line[0] === '-').map((line) => line.slice(1))))

/** A file by its name in the workspace, with forward slashes. One that is not in it goes by its full path: the conversation was moved here from another folder since. */
export function nameIn(workspace: string, file: string): string {
  const [root, full] = [workspace, file].map((folder) => folder.replace(/\\/g, '/'))
  const within = root.endsWith('/') ? root : root + '/'
  return full.toLowerCase().startsWith(within.toLowerCase()) ? full.slice(within.length) : file
}
