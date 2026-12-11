// Keeps keys and passwords out of what is told of a request that failed. A service can say the key
// back in its refusal, and fetch quotes an address or a key that it cannot use. What an error says
// goes to the page and into the conversation's file, to the plugins that watch requests (trace.ts)
// and to the console. So what the adapters report passes through here before anybody else sees it
// (index.ts), and before it is cut to a length, which could leave half a key.
// Nothing in this file depends on Electron.

import type { UiKey } from '../../shared/ui-text.ts'
import type { Connection } from './types.ts'

/** What stands in the place of a key. */
const HIDDEN = '[API Key]'
/** What is shorter could be part of any word. `NO_KEY` (settings-model.ts) is such a word. */
const SHORTEST = 6
/** From this length on, a key is nothing but a key: a word is shorter, and what an address has that is longer can be a key. */
const SURELY_A_KEY = 20
/** The longest key a pattern is made of. A token of a ChatGPT sign-in is about 2000 long; one of 32,000 made a pattern that V8 could not use. */
const PATTERN_MAX = 4000
/** How much has to follow the "sk-" of a key for it to be known by that alone. */
const REST_MIN = 12

/** What comes right before a key that is spoken of as one: "Incorrect API key provided: ", `"api_key":"`, "Bearer ". */
const CALLED_KEY = /(?:(?:key|token|bearer)\b|密钥|令牌)\\{0,3}["'`]?(?:\s+(?:provided|given|sent|received|used|is|was))?\s*[:=：]?\s*\\{0,3}["'`“「(<[]?$/i
/** How much of what comes before is looked at for that. */
const CALLED_WITHIN = 60

/**
 * What JSON.parse says of a text it cannot read, with what it quotes of it: up to ten characters on
 * each side of the place where it gave up, which can be a part of a key.
 */
const UNREADABLE = ' is not valid JSON'
const QUOTED = /"[^]{1,24}"(?:\.{3})?(?= is not valid JSON)/g
/** So many characters in a row of a key are a part of it. */
const PART = 6

/** A user, with or without a password, in front of the host of an address. */
const USER_INFO = /(:(?:\\{0,3}\/){2})[^\s/?#"'`<>\\]+@/g

/** What an address can carry a key in, by the name it has there: "?key=…", "&access_token=…". */
const SECRET_NAME = /key|token|secret|passw|pwd|auth|sig|cred|code/i

/** The short forms JSON has for characters that cannot be written as they are. */
const SHORT: Readonly<Record<string, string>> = { '\b': 'b', '\t': 't', '\n': 'n', '\f': 'f', '\r': 'r' }

/** What a request goes out with, as far as it says what is secret and what is not. */
type Asked = Pick<Connection, 'apiKey'> & Partial<Pick<Connection, 'baseURL' | 'model'>>

/** The digits of a number as a pattern, in capital letters or small ones. */
const anyCase = (hex: string): string => hex.replace(/[a-f]/g, (digit) => `[${digit}${digit.toUpperCase()}]`)

/**
 * A key, or a part of one, as a pattern that finds it in every way it can be written: each
 * character as it is, as an address has it (%2B), as a page can have it (&#43;), or as JSON can: after
 * a backslash, or by its number. JSON can itself stand in JSON, which doubles the backslashes.
 *
 * Backslashes go together with the sign that follows them, which can have some of its own: taken
 * apart, those of a text could be shared out between the two in more than one way, and a text that
 * fits but for its end would take four times as long with each such sign of the key. As it is,
 * there is one way, and whatever can be repeated has a limit.
 */
function spelled(text: string): string {
  return text.replace(/\\+[^A-Za-z0-9\\]?|[^A-Za-z0-9\\]/g, (found) => {
    const sign = found.replace(/^\\+/, '')
    const slashes = found.length - sign.length
    const inAddress = `(?:%5[cC]){${slashes}}`
    if (!sign) return `(?:\\\\{${slashes},${slashes * 4}}|${inAddress})`
    const code = sign.charCodeAt(0)
    const hex = code.toString(16)
    const number = hex.padStart(4, '0')
    const ways = [`\\u${number}`, `&#(?:0{0,5}${code}|[xX]0{0,5}${anyCase(hex)});`, ...(code < 0x80 ? [`%${anyCase(number.slice(2))}`] : [])].join('|')
    const inJson = [`u${anyCase(number)}`, ...(SHORT[sign] ? [SHORT[sign]] : [])].join('|')
    const most = slashes * 4 + 3
    return `(?:\\\\{${slashes},${most}}(?:${ways})|\\\\{${slashes + 1},${most}}(?:${inJson})${slashes ? `|${inAddress}(?:${ways})` : ''})`
  })
}

/**
 * A key as a pattern, which finds it without the "sk-" it begins with as well, which some gateways
 * leave out, and without a "Bearer " that was pasted along with it. Undefined for one that is too
 * long, which is only looked for as it is.
 */
function patternOf(key: string): RegExp | undefined {
  if (key.length > PATTERN_MAX) return undefined
  const [begins] = /^(?:bearer\s+)?(?:sk-)?/i.exec(key) ?? ['']
  const rest = key.slice(begins.length)
  return new RegExp(begins && rest.length >= REST_MIN ? `(?:${spelled(begins)})?${spelled(rest)}` : spelled(key), 'g')
}

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** An address without its query, in which a key can stand. */
const withoutQuery = (address: string): string => address.replace(/[?#].*$/s, '')

/**
 * The user and the password in an address: whatever stands before its last @. They end there
 * although the address may read as one without a user, or not be one at all: a slash, a question
 * mark or a # in a password that is not written as %2F, %3F or %23 ends the host, and what comes
 * before it is taken for that. Empty where there is no @.
 */
const userIn = (address: string): string => /^(?:[^/]*:\/\/)?(.*)@/s.exec(address.trim())?.[1] ?? ''

/** An address as it can be told. Undefined where it holds an @, since what comes before that can be a password (`userIn`). */
export const tellable = (address: string): string | undefined => (address.includes('@') ? undefined : withoutQuery(address))

/** The keys a request goes out with: its own, and any in its address. */
function keysOf({ apiKey, baseURL = '' }: Asked): string[] {
  const inAddress = (/\?([^#]*)/.exec(baseURL)?.[1] ?? '').split('&').flatMap((part) => {
    const at = part.indexOf('=')
    return at > 0 && SECRET_NAME.test(part.slice(0, at)) ? [decoded(part.slice(at + 1))] : []
  })
  // What stands around a key does not go out with it, and so is not said back. The longest come first: one can hold another.
  return [...new Set([apiKey, ...inAddress].map((key) => key.trim()))].filter((key) => key.length >= SHORTEST).sort((a, b) => b.length - a.length)
}

/**
 * Whether a key can stand in an error without being meant: a word, a number, or the name of the
 * model or a part of the address. A server of one's own takes any key, and many are given the name
 * of the program ("ollama", "lm-studio"), which has its place in "try running `ollama pull`". Such
 * a key is hidden only where the error speaks of it as the key (`CALLED_KEY`).
 */
function isOrdinary(key: string, { baseURL = '', model = '' }: Asked): boolean {
  if (model.includes(key)) return true
  return key.length < SURELY_A_KEY && (/^(?!sk-)(?:[a-z]+(?:[ ._-][a-z]+)*|\d+)$/i.test(key) || withoutQuery(baseURL).includes(key))
}

/** Whether a text holds a part of a key. */
function holdsPart(text: string, key: string): boolean {
  for (let at = 0; at + PART <= key.length; at++) if (text.includes(key.slice(at, at + PART))) return true
  return false
}

/** Whether an address names a user or a password. */
export function namesUser(address: string): boolean {
  if (!URL.canParse(address)) return false
  const { username, password } = new URL(address)
  return Boolean(username || password)
}

/**
 * Whether a key can be sent at all, in the header it goes in. One that cannot holds a line break
 * or another control character, or a character beyond ISO 8859-1, such as a Chinese one or a
 * full-width one. White space around a key does no harm.
 * (Tried with each character from 0 to 0x110 in Node 26.3 and in Electron 45's Node 24.22, 2026-11-30.)
 */
export const fitsHeader = (key: string): boolean => !/[^\t\x20-\x7e\x80-\xff]/.test(key.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, ''))

/**
 * Why a service cannot be asked for anything, in a few words for the person, where its address or
 * its key cannot be used. Such a request fails before it is sent, and what is said of that then can
 * hold all of the address or the key. Nothing of either is in these words.
 */
export function unusable({ baseURL, apiKey }: Pick<Connection, 'baseURL' | 'apiKey'>): UiKey | undefined {
  // Where there is none, some kinds of service have one of their own.
  if (baseURL.trim() && !URL.canParse(baseURL)) return "接口地址写得不对"
  if (namesUser(baseURL)) return "地址里不能带用户名和密码"
  return fitsHeader(apiKey) ? undefined : "API Key 里有不能用的字符（例如换行、中文或全角字符）"
}

/**
 * What makes of a text what can be told: the text without the key the request went out with, any
 * key in its address, and the user and the password of an address, be it that one or another.
 * They are hidden however often they occur, and also as JSON or an address would write them.
 */
export function hiding(asked: Asked): (text: string) => string {
  const keys = keysOf(asked).map((key) => ({ key, pattern: patternOf(key), ordinary: isOrdinary(key, asked) }))
  const user = userIn(asked.baseURL ?? '')
  return (text) => {
    let told = text
    for (const { key, pattern, ordinary } of keys) {
      const before = told
      const instead = (found: string, at: number): string => (ordinary && !CALLED_KEY.test(before.slice(Math.max(0, at - CALLED_WITHIN), at)) ? found : HIDDEN)
      try {
        told = before.replaceAll(pattern ?? key, instead)
      } catch {
        // A pattern that cannot be used is quoted in the error that says so, and the key with it.
        told = before.replaceAll(key, instead)
      }
    }
    // Quoted, a key can be cut already, and then it was not found above.
    if (told.includes(UNREADABLE)) told = told.replace(QUOTED, (quoted) => (keys.some(({ key, ordinary }) => !ordinary && holdsPart(quoted, key)) ? 'What came' : quoted))
    if (user) told = told.replaceAll(`${user}@`, '***@')
    return told.replace(USER_INFO, '$1***@')
  }
}

/** The most values an error can hold, all in all, for the lists and objects among them to be told. No service needs that many to say what is wrong, and more would take their time. */
const MOST = 10_000
/** What stands in the place of those where there are more. */
const LEFT_OUT = '[left out]'

/** Whether something is gone through: an error, a list, or an object that is nothing but its values, such as one read from JSON. */
function isHolder(value: object): boolean {
  if (value instanceof Error || Array.isArray(value)) return true
  const kind: unknown = Object.getPrototypeOf(value)
  return kind === Object.prototype || kind === null
}

/** Whether what was thrown holds anything that `hide` would change, be it the name of something or a header, or more than can be told (`MOST`). */
function whatIsIn(thrown: unknown, hide: (text: string) => string): 'nothing' | 'secrets' | 'too much' {
  let left = MOST
  let secrets = false
  // Gone through one by one, also what is added on the way, and not by recursion: what a service
  // answers can be nested to any depth.
  const holders = new Set<object>()
  const look = (value: unknown): void => {
    if (typeof value === 'string') secrets ||= hide(value) !== value
    else if (value instanceof Headers) for (const [, text] of value) look(text)
    else if (typeof value === 'object' && value !== null && isHolder(value)) holders.add(value)
  }
  look(thrown)
  for (const holder of holders) {
    // The names alone of what a long list holds take their time.
    if (Array.isArray(holder) && holder.length > left) return 'too much'
    for (const name of Reflect.ownKeys(holder)) {
      if (--left < 0) return 'too much'
      look(name)
      const held = Reflect.getOwnPropertyDescriptor(holder, name)
      if (held && 'value' in held) look(held.value)
    }
    if (!(holder instanceof Error)) continue
    look(holder.message)
    look(holder.stack)
  }
  return secrets ? 'secrets' : 'nothing'
}

/** What errors are told apart by, besides their kind. */
const MARKS = ['name', 'status', 'code', 'param', 'type', 'hint'] as const

/** An error that says what `err` does, and has what errors are told apart by, for where `err` itself cannot be changed. */
function standIn(err: object, hide: (text: string) => string): Error {
  const read = (name: string): unknown => {
    try {
      return (err as Record<string, unknown>)[name]
    } catch {
      return undefined
    }
  }
  const message = read('message')
  const other = new Error(typeof message === 'string' ? hide(message) : 'The request failed.')
  for (const name of MARKS) {
    const mark = read(name)
    if (typeof mark === 'string' || typeof mark === 'number') Object.defineProperty(other, name, { value: typeof mark === 'string' ? hide(mark) : mark, writable: true, configurable: true })
  }
  return other
}

/**
 * What was thrown, without what `hide` hides (see `withoutSecrets`). With `tooMuch` in it, its
 * lists and objects are left out. Throws where something cannot be changed.
 */
function cleared(thrown: unknown, hide: (text: string) => string, tooMuch: boolean): unknown {
  /** What is told in the place of each object: of an error itself, of anything else a copy. One for each, so that what holds itself does so afterwards as well. */
  const told = new Map<object, object>()
  const clear = (value: unknown): unknown => {
    if (typeof value === 'string') return hide(value)
    if (typeof value !== 'object' || value === null) return value
    // Headers do not hold their values as properties, and those of an answer cannot be set.
    if (value instanceof Headers) return new Headers([...value].map(([name, text]): [string, string] => [name, hide(text)]))
    if (!isHolder(value)) return value
    if (tooMuch && !(value instanceof Error)) return LEFT_OUT
    const known = told.get(value)
    if (known) return known
    const other: object = value instanceof Error ? value : Array.isArray(value) ? new Array(value.length) : (Object.create(Object.getPrototypeOf(value) as object | null) as object)
    told.set(value, other)
    return other
  }
  const result = clear(thrown)
  // One by one as well, and not by recursion.
  for (const [value, other] of told) {
    for (const name of Reflect.ownKeys(value)) {
      const held = Reflect.getOwnPropertyDescriptor(value, name)
      // A copy of a list was made with its length.
      if (!held || !('value' in held) || (name === 'length' && Array.isArray(value))) continue
      // A service can answer with the key as the name of something as well.
      const shown = typeof name === 'string' ? hide(name) : name
      const now = clear(held.value)
      if (other !== value) {
        Object.defineProperty(other, shown, { value: now, enumerable: held.enumerable, writable: true, configurable: true })
      } else if (shown !== name || now !== held.value) {
        if (shown !== name) delete (value as Record<PropertyKey, unknown>)[name]
        Object.defineProperty(value, shown, { ...held, value: now })
      }
    }
    if (!(value instanceof Error)) continue
    // An error has its stack behind a getter, and some have their message behind one too. The stack begins with the message.
    for (const name of ['message', 'stack'] as const) {
      const said: unknown = value[name]
      const now = clear(said)
      if (typeof said === 'string' && now !== said) Object.defineProperty(value, name, { value: now, writable: true, configurable: true })
    }
  }
  return result
}

/**
 * What was thrown, without what `hide` hides: not in what it says nor in its stack, and not in
 * anything it holds, such as what the service answered, with which headers, and the errors it came
 * of. All of that is written to the console where nobody catches it (uncaught.ts).
 *
 * An error stays the very error it was, since errors are told apart by their kind, their status and
 * their code; only one that cannot be looked at or changed is replaced by another. Lists and objects
 * in it are replaced by copies, and never changed themselves: they can be in use, as the connection
 * of the request is, and a key hidden there would be sent like that. Where there are too many values
 * in them they are left out, and where there is nothing to hide, nothing is changed at all. Never
 * throws itself.
 */
export function withoutSecrets(thrown: unknown, hide: (text: string) => string): unknown {
  try {
    const held = whatIsIn(thrown, hide)
    return held === 'nothing' ? thrown : cleared(thrown, hide, held === 'too much')
  } catch {
    // Only an object can be like that. What it is like is not told: that could hold a key as well.
    return standIn(thrown as object, hide)
  }
}
