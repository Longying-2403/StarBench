// Where a text stops being JSON: a line and a column, and nothing of the text.
//
// `JSON.parse` says what is wrong in words of its own, which differ from one version of V8 to the
// next. Of some faults it names no place and quotes the text around it instead, ten characters to
// each side ("Unexpected token 's', ...\"TOKEN\": sk-live-1\"... is not valid JSON"). In a file
// that somebody wrote by hand, with tokens in it as they were typed, what stands beside the fault
// is as likely as anything to be one of them: a value without its quotes is such a fault. So
// nothing `JSON.parse` says of a text is shown, or written to a log. Whether a text is JSON is
// still its to say, and where the text goes wrong is found here, by reading it once more.
// Nothing in this file depends on Electron.

/** A place in a text as an editor counts it: lines and columns from 1. */
export interface JsonPlace {
  line: number
  column: number
}

const QUOTE = 0x22
const BACKSLASH = 0x5c
const COMMA = 0x2c
const COLON = 0x3a
const MINUS = 0x2d
const PLUS = 0x2b
const DOT = 0x2e
const ZERO = 0x30
const OPEN_BRACE = 0x7b
const CLOSE_BRACE = 0x7d
const OPEN_BRACKET = 0x5b
const CLOSE_BRACKET = 0x5d
const LOWER_E = 0x65
const UPPER_E = 0x45
const LOWER_U = 0x75
/** What may follow a backslash in a string, `u` and its four digits apart. */
const ESCAPED: ReadonlySet<number> = new Set([...'"\\/bfnrt'].map((c) => c.charCodeAt(0)))
/** The words a value can be, by the letter each begins with. */
const WORDS: ReadonlyMap<number, string> = new Map(['true', 'false', 'null'].map((word) => [word.charCodeAt(0), word]))

const isSpace = (c: number): boolean => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09
const isDigit = (c: number): boolean => c >= 0x30 && c <= 0x39
const isHex = (c: number): boolean => isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66)

/**
 * Where `text` stops being JSON: the offset of the first character with which it cannot go on, its
 * length where it ends before it is whole, and -1 where nothing is wrong with it. JSON as
 * `JSON.parse` takes it (ECMA-404): no comments, no comma before a closing bracket, no quotes
 * but double ones. However deep the text goes, this does not go deeper into the stack.
 */
export function jsonFaultAt(text: string): number {
  const length = text.length
  let i = 0
  /** The character at an offset; -1 past the end, which is no character that can stand anywhere. */
  const at = (offset: number): number => (offset < length ? text.charCodeAt(offset) : -1)
  const space = (): void => {
    while (isSpace(at(i))) i++
  }
  /** Each of these reads what begins at `i`. False where it cannot go on, with `i` at that place. */
  const string = (): boolean => {
    for (i++; ; i++) {
      const c = at(i)
      if (c === QUOTE) {
        i++
        return true
      }
      // The end of the text, or a character that a string holds only when it is escaped.
      if (c < 0x20) return false
      if (c !== BACKSLASH) continue
      const escaped = at(++i)
      if (escaped === LOWER_U) {
        for (let digits = 0; digits < 4; digits++) if (!isHex(at(++i))) return false
      } else if (!ESCAPED.has(escaped)) return false
    }
  }
  const digits = (): boolean => {
    if (!isDigit(at(i))) return false
    while (isDigit(at(i))) i++
    return true
  }
  const number = (): boolean => {
    if (at(i) === MINUS) i++
    if (at(i) === ZERO) {
      // Nothing but a lone zero begins with one.
      if (isDigit(at(++i))) return false
    } else if (!digits()) return false
    if (at(i) === DOT) {
      i++
      if (!digits()) return false
    }
    if (at(i) === LOWER_E || at(i) === UPPER_E) {
      i++
      if (at(i) === PLUS || at(i) === MINUS) i++
      if (!digits()) return false
    }
    return true
  }
  const word = (whole: string): boolean => {
    for (let k = 0; k < whole.length; k++, i++) if (at(i) !== whole.charCodeAt(k)) return false
    return true
  }
  /** The name of a property and its colon. */
  const name = (): boolean => {
    if (at(i) !== QUOTE || !string()) return false
    space()
    if (at(i) !== COLON) return false
    i++
    return true
  }

  /** What is open around the place: true for an object, false for an array. */
  const open: boolean[] = []
  for (;;) {
    // A value is to begin here.
    space()
    const c = at(i)
    if (c === OPEN_BRACE || c === OPEN_BRACKET) {
      const object = c === OPEN_BRACE
      i++
      space()
      if (at(i) !== (object ? CLOSE_BRACE : CLOSE_BRACKET)) {
        open.push(object)
        if (object && !name()) return i
        continue
      }
      i++
    } else if (c === QUOTE) {
      if (!string()) return i
    } else if (c === MINUS || isDigit(c)) {
      if (!number()) return i
    } else {
      const whole = WORDS.get(c)
      if (!whole || !word(whole)) return i
    }
    // A value has ended: what it stands in is closed, as far as it is, or goes on with another.
    for (;;) {
      space()
      const object = open.at(-1)
      if (object === undefined) return i < length ? i : -1
      const next = at(i)
      if (next === (object ? CLOSE_BRACE : CLOSE_BRACKET)) {
        i++
        open.pop()
        continue
      }
      if (next !== COMMA) return i
      i++
      if (object) {
        space()
        if (!name()) return i
      }
      break
    }
  }
}

/**
 * The line and the column at which a text stops being JSON, null where nothing is found wrong with
 * it. Lines end with a line feed, a carriage return, or the two together, and a column is counted
 * in the units a JavaScript string has, as V8 counts both.
 */
export function jsonPlace(text: string): JsonPlace | null {
  const fault = jsonFaultAt(text)
  if (fault < 0) return null
  let line = 1
  let lineStart = 0
  for (let i = 0; i < fault; i++) {
    const c = text.charCodeAt(i)
    if (c !== 0x0a && c !== 0x0d) continue
    if (c === 0x0d && i + 1 < fault && text.charCodeAt(i + 1) === 0x0a) i++
    line++
    lineStart = i + 1
  }
  return { line, column: fault - lineStart + 1 }
}
