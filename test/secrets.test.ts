// Keys and passwords stay out of whatever is told of a request that failed: how they are found in a
// text and in an error (secrets.ts), and that no adapter lets one out, however a service says it
// back. All of them are made up, and put together here from two halves, so that nothing in this
// file looks like a real one.
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { after, test } from 'node:test'
import { inspect } from 'node:util'
import OpenAI from 'openai'
import { compactConversation, runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { installInterfaceLanguage, setInterfaceLanguage } from '../src/main/interface-language.ts'
import { DocumentsRefused, ImagesRefused, RequestTooLarge } from '../src/main/providers/attachments.ts'
import { GeminiError } from '../src/main/providers/gemini.ts'
import { adapterFor } from '../src/main/providers/index.ts'
import type { Connection, ModelRequest } from '../src/main/providers/index.ts'
import { fitsHeader, hiding, namesUser, unusable, withoutSecrets } from '../src/main/providers/secrets.ts'
import { ToolsRefused } from '../src/main/providers/types.ts'
import { problemOf } from '../src/main/service-problem.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import type { ExchangeDraft } from '../src/main/trace.ts'
import { tryProvider } from '../src/main/try-provider.ts'
import { inFull } from '../src/main/uncaught.ts'
import { BalanceError, askDeepSeekBalance } from '../src/main/usage.ts'
import type { Attachment } from '../src/shared/attachments.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { FAILURE_TEXT_MAX, failureOf } from '../src/shared/failures.ts'
import { cutAt } from '../src/shared/well-formed.ts'
import type { AgentEvent, ProviderKind, StoredMessage } from '../src/shared/types.ts'
import { busyFor } from './waiting.ts'

/** Everything that is written to the console. Kept from before any client was made: a client goes on using the console it found first. */
const written: string[] = []
for (const name of ['error', 'warn', 'log', 'info', 'debug'] as const) {
  console[name] = (...args: unknown[]) => void written.push(args.map((arg) => (typeof arg === 'string' ? arg : inspect(arg, { depth: 20 }))).join(' '))
}

const KINDS: readonly ProviderKind[] = ['openai-chat', 'openai-responses', 'anthropic', 'gemini']
/** A key with characters that JSON and addresses write in another way. */
const KEY = `sk-${'made-up'}/1234567890+abcdef==`
const HIDDEN = '[API Key]'
const at = (code: number): string => String.fromCharCode(code)

/** Whether something holds a text, wherever it is kept in it: in any value, in headers, in what an error came of. */
function holds(value: unknown, text: string, seen = new Set<unknown>()): boolean {
  if (typeof value === 'string') return value.includes(text)
  if (typeof value !== 'object' || value === null || seen.has(value)) return false
  seen.add(value)
  if (value instanceof Headers) return [...value].some(([, held]) => held.includes(text))
  const own = value instanceof Error ? [value.message, value.stack] : []
  return [...own, ...Reflect.ownKeys(value).flatMap((name) => [name, (value as Record<PropertyKey, unknown>)[name]])].some((held) => holds(held, text, seen))
}

test('a key is found however often it is there, and in the ways JSON and addresses write it', () => {
  const hide = hiding({ apiKey: KEY })
  assert.equal(hide(`no ${KEY}, and not ${KEY}${KEY}`), `no ${HIDDEN}, and not ${HIDDEN}${HIDDEN}`)
  assert.equal(hide(`?key=${encodeURIComponent(KEY)}&x`), `?key=${HIDDEN}&x`)
  assert.equal(hide(KEY.replace('+', '%2b').replace('=', '%3d')), HIDDEN)
  assert.equal(hide(`"${KEY.replaceAll('/', '\\/')}"`), `"${HIDDEN}"`)
  assert.equal(hide(JSON.stringify(JSON.stringify({ key: KEY }).replaceAll('/', '\\/'))), JSON.stringify(JSON.stringify({ key: HIDDEN })))
  for (const number of ['002b', '002B']) assert.equal(hide(KEY.replace('+', `\\u${number}`)), HIDDEN)
  for (const number of ['43', '0043', 'x2b', 'X002B']) assert.equal(hide(KEY.replace('+', `&#${number};`)), HIDDEN)

  // Characters that mean something in a pattern mean themselves.
  const odd = 'a*b+c?d^e$f|g(h)i{j}k[l]m\\n.o\\\\p"q'
  const hideOdd = hiding({ apiKey: odd })
  assert.equal(hideOdd(`<${odd}> <${JSON.stringify(odd)}> <${encodeURIComponent(odd)}>`), `<${HIDDEN}> <"${HIDDEN}"> <${encodeURIComponent('*') === '*' ? HIDDEN : ''}>`)
  for (const other of ['aab+c?d^e$f|g', 'a*b+c?d^e$f|g(h)i{j}k[l]mXn.o']) assert.equal(hideOdd(other), other)

  // Backslashes go with the sign after them, in all of these ways. With others than its own it is another key.
  const slashed = `a\\+b\\\\\\/c\\\nd\\e\\`
  const hideSlashed = hiding({ apiKey: slashed })
  const inJson = JSON.stringify(slashed)
  for (const form of [slashed, inJson, JSON.stringify(inJson), inJson.replaceAll('/', '\\/').replace('+', '\\u002b'), encodeURIComponent(slashed), slashed.replace('+', '&#43;')]) {
    assert.equal(hideSlashed(`<${form}>`).replaceAll(/[\\"]+/g, ''), `<${HIDDEN}>`, form)
  }
  for (const other of [slashed.replaceAll('\\', ''), slashed.replace('\\+', '+'), slashed.replace('+', '\\'.repeat(8) + '+')]) assert.equal(hideSlashed(other), other)

  // It may hold a line break or another character that cannot be sent: fetch quotes it as it is.
  for (const gap of ['\n', '\r\n', '\t\n', at(0), at(7), '\b', '\f', at(0x7f), '钥匙', at(0xff0c), at(0x2028), at(0xd83d)]) {
    const broken = `sk-${'made-up'}${gap}1234567890`
    assert.equal(hiding({ apiKey: broken })(`Headers.append: "Bearer ${broken}" is an invalid header value.`), `Headers.append: "Bearer ${HIDDEN}" is an invalid header value.`, JSON.stringify(gap))
    assert.equal(hiding({ apiKey: broken })(JSON.stringify({ broken })), JSON.stringify({ broken: HIDDEN }), JSON.stringify(gap))
  }
  // What stands around a key does not go out with it.
  assert.equal(hiding({ apiKey: `${KEY}\r\n` })(`no ${KEY}.`), `no ${HIDDEN}.`)
})

test('a key is also found without its beginning, and that beginning is none by itself', () => {
  const key = `sk-${'abcdef'}1234567890`
  const hide = hiding({ apiKey: key })
  assert.equal(hide(`${key}, or ${key.slice(3)}`), `${HIDDEN}, or ${HIDDEN}`)
  for (const other of ['Keys begin with sk-, or with sk-proj-.', `sk-${'other'}1234567890`, 'abcdef123456789', 'sk-']) assert.equal(hide(other), other)
  // Too little of it would be left, so it is only known as a whole.
  assert.equal(hiding({ apiKey: 'sk-1234' })('sk-1234 and 1234'), `${HIDDEN} and 1234`)
  // Pasted along with the word that goes before it.
  assert.equal(hiding({ apiKey: `Bearer ${key}` })(`${key}, or Bearer ${key}`), `sk-${HIDDEN}, or ${HIDDEN}`)
})

test('a word that is used as the key is only hidden where it is spoken of as the key', () => {
  for (const word of ['ollama', 'lm-studio', 'not needed', 'EMPTY-KEY', '123456']) {
    const hide = hiding({ apiKey: word })
    for (const text of [`try running \`${word} pull\``, `registry.${word}.ai/library/x does not support tools`, `The key is bad. Run ${word} again.`, `${word}: no such model`]) assert.equal(hide(text), text)
    const called = (key: string): string[] => [
      `Incorrect API key provided: ${key}. You can find yours online.`,
      `API key '${key}' is invalid`,
      `Authorization: Bearer ${key}`,
      `x-api-key: ${key}`,
      `?api_key=${key}`,
      `{"api_key":"${key}"}`,
      `"{\\"api_key\\":\\"${key}\\"}"`,
      `access_token = ${key}`,
      `无效的令牌：${key}`,
      `密钥“${key}”无效`
    ]
    assert.deepEqual(called(word).map(hide), called(HIDDEN))
  }
  // Not words: what has both letters and digits, what begins as keys do, and what is as long as keys are.
  for (const key of ['token-abc123', `sk-${'very-secret'}`, 'correct-horse-battery-staple', '12345678901234567890']) {
    assert.equal(hiding({ apiKey: key })(`it was ${key}`), `it was ${HIDDEN}`)
  }
  // Too short to be told from a part of a word, like the one that is sent where there is none (\`NO_KEY\`).
  for (const key of ['', 'key', 'local', 'ab-12']) assert.equal(hiding({ apiKey: key })(`not a local address, key: ${key}`), `not a local address, key: ${key}`)

  // The name of the model, or a part of it or of the address, is no secret either.
  const model = { apiKey: 'llama3.1', model: 'llama3.1:8b', baseURL: 'http://gpu01.lan:8000/v1' }
  assert.equal(hiding(model)('model llama3.1:8b not found. Incorrect API key provided: llama3.1'), `model llama3.1:8b not found. Incorrect API key provided: ${HIDDEN}`)
  assert.equal(hiding({ ...model, apiKey: 'gpu01.lan' })('no answer from gpu01.lan:8000'), 'no answer from gpu01.lan:8000')
  const name = 'meta-llama/Llama-3.1-8B-Instruct'
  assert.equal(hiding({ apiKey: name, model: name })(`${name} is not there`), `${name} is not there`)
  // But one as long as keys are is one in an address as well.
  const inPath = { apiKey: 'a1b2c3d4e5'.repeat(3), baseURL: `https://gateway.example.com/${'a1b2c3d4e5'.repeat(3)}/v1` }
  assert.equal(hiding(inPath)(`Cannot POST ${new URL(inPath.baseURL).pathname}`), `Cannot POST /${HIDDEN}/v1`)
})

test('a user and a password in an address are hidden, and so is a key', () => {
  const hide = hiding({ apiKey: '', baseURL: 'https://api.example.com/v1' })
  assert.equal(
    hide('http://someone:pass%40word@127.0.0.1:9/v1?x, https://someone@host/, postgres://u:p@ss@db/x and http:\\/\\/u:p@host\\/v1; write to me@example.com'),
    'http://***@127.0.0.1:9/v1?x, https://***@host/, postgres://***@db/x and http:\\/\\/***@host\\/v1; write to me@example.com'
  )
  for (const address of ['https://gateway.example.com/v1/@cf/meta', 'https://api.example.com/v1?to=me@example.com']) assert.equal(hide(address), address)
  // A password can hold what ends a host. The address then reads as none, or as one of another host: with a user, or without any.
  for (const [user, readable, unnamed] of [
    ['some one:pa/ss?w#rd', false, true],
    ['user:p@ss/word', true, false],
    ['user:12/ss', true, true],
    ['user:12#ss', true, true],
    ['user:12?ss', true, true]
  ] as const) {
    const baseURL = `http://${user}@host/v1`
    assert.deepEqual([URL.canParse(baseURL), namesUser(baseURL)], [readable, !unnamed], baseURL)
    assert.equal(hiding({ apiKey: '', baseURL })(`Failed to parse URL from ${baseURL}/models`), 'Failed to parse URL from http://***@host/v1/models')
  }

  // By the names that keys have there. A version is none.
  const address = 'https://gateway.example.com/v1?api-version=2024-10-21&api_key=ab%2Bcd12efgh#access_token=unused1234'
  assert.equal(
    hiding({ apiKey: '', baseURL: address })('GET /v1?api-version=2024-10-21&api_key=ab%2Bcd12efgh: ab+cd12efgh is not valid for 2024-10-21'),
    `GET /v1?api-version=2024-10-21&api_key=${HIDDEN}: ${HIDDEN} is not valid for 2024-10-21`
  )
  for (const name of ['code', 'pwd', 'credential', 'sig', 'x-functions-key', 'Authorization']) {
    assert.equal(hiding({ apiKey: '', baseURL: `https://h/v1?${name}=abc123def` })('no abc123def'), `no ${HIDDEN}`, name)
  }
  // One can be the beginning of the other. Nothing of the longer one is left.
  assert.equal(hiding({ apiKey: 'abc123def', baseURL: 'https://h/v1?key=abc123def456ghi' })('abc123def456ghi, abc123def'), `${HIDDEN}, ${HIDDEN}`)

  for (const named of ['http://u:p@h/', 'http://u@h/', 'http://:p@h/', 'https://u:p%40x@h/v1', ' http://u:p@h ']) assert.equal(namesUser(named), true, named)
  for (const unnamed of ['http://h/', 'http://h/@u', 'http://h/?a@b', 'http://@h/', 'no address', '']) assert.equal(namesUser(unnamed), false, unnamed)
})

test('what is quoted of an answer that cannot be read is not a part of the key', () => {
  const said = (text: string): string => {
    try {
      return String(JSON.parse(text))
    } catch (err) {
      return (err as Error).message
    }
  }
  const hide = hiding({ apiKey: KEY })
  for (const text of [KEY, `{"a": ${KEY}}`, `[1,\n${KEY}]`]) {
    assert.ok(said(text).includes(KEY.slice(0, 10)), 'it quotes the beginning of the key')
    assert.equal(hide(said(text)), "Unexpected token 's', What came is not valid JSON")
  }
  for (const text of ['<!doctype html><title>Welcome</title>', 'undefined', '{"a": sk-}']) assert.equal(hide(said(text)), said(text))
})

test('long texts and long keys take no time, and nothing about them is quoted', () => {
  // Such a text would take a careless pattern minutes.
  const hide = hiding({ apiKey: KEY, baseURL: `https://h/v1?key=${'ab'}12cd34ef` })
  const size = 2_000_000
  for (const text of ['a', '\\', '"', '://', `${KEY.slice(0, -1)}`, '%2', 'sk-', 'x" is not valid JSON"'].map((part) => part.repeat(size / part.length))) {
    const took = busyFor(() => assert.equal(hide(text).length, text.length))
    assert.ok(took < 10_000, `${text.slice(0, 10)}…: ${took} ms`)
  }
  // Nor does a text that fits a key of many signs but for its end, however the signs are written.
  for (const sign of ['\\+', '\\\\+', '\\%', '%', '&', '%25', '&#38;', '\\\n', '\\', '/\\']) {
    for (const key of [`a${sign.repeat(40)}bcdef`, sign.repeat(60)]) {
      for (const form of [key, JSON.stringify(key), JSON.stringify(JSON.stringify(key)), encodeURIComponent(key), encodeURIComponent(encodeURIComponent(key)), key.replaceAll('&', '&#38;'), key.replaceAll(/[^A-Za-z0-9]/g, '\\\\\\$&')]) {
        const took = busyFor(() => hiding({ apiKey: key })(`${form.slice(0, -3)}!${form}`.repeat(3)))
        assert.ok(took < 10_000, `${sign}: ${took} ms`)
      }
    }
  }
  // As patterns, keys of this length could not be used, and the error that says so would quote them.
  for (const part of ['aB3-', '+/=~', '\\', '\\+']) {
    for (const length of [4000, 4001, 100_000]) {
      const key = part.repeat(length).slice(0, length)
      assert.ok(hiding({ apiKey: key })(`before ${key} after, 前后 ${key}`) === `before ${HIDDEN} after, 前后 ${HIDDEN}`, `${part} ${length}`)
    }
  }
})

test('an error is rid of the key in all it holds, and is still the same error', () => {
  const hide = hiding({ apiKey: KEY })
  const answered = new OpenAI.AuthenticationError(
    401,
    { message: `no ${KEY}`, code: KEY, param: `x ${KEY}`, type: 'auth', list: [{ deeper: [KEY], [KEY]: { [`not ${KEY}`]: 1 } }] } as object,
    undefined,
    new Headers({ 'www-authenticate': `Bearer error="${KEY}"`, 'x-request-id': 'req_1' })
  )
  assert.ok(holds(answered, KEY) && inFull(answered).includes(KEY))
  assert.equal(withoutSecrets(answered, hide), answered)
  assert.ok(answered instanceof OpenAI.AuthenticationError)
  assert.deepEqual([answered.status, answered.type, answered.requestID, answered.message, answered.param], [401, 'auth', 'req_1', `401 no ${HIDDEN}`, `x ${HIDDEN}`])
  assert.equal(answered.headers.get('www-authenticate'), `Bearer error="${HIDDEN}"`)
  assert.deepEqual((answered.error as { list: unknown }).list, [{ deeper: [HIDDEN], [HIDDEN]: { [`not ${HIDDEN}`]: 1 } }])

  const round = Object.assign(new Error(`round ${KEY}`), { code: 'ECONNRESET' })
  round.cause = new TypeError(`under ${KEY}`, { cause: round })
  const gone = new DOMException(`gone ${KEY}`, 'AbortError')
  const several = new AggregateError([new Error(KEY), KEY, { key: KEY }], `all ${KEY}`)
  for (const err of [round, gone, several]) assert.equal(withoutSecrets(err, hide), err)
  for (const err of [answered, round, gone, several]) {
    assert.equal(holds(err, KEY), false, err.name)
    assert.equal(inFull(err).includes(KEY), false, err.name)
  }
  assert.deepEqual([gone.name, gone.message, gone instanceof DOMException], ['AbortError', `gone ${HIDDEN}`, true])
  assert.deepEqual([round.code, (round.cause as Error).cause === round], ['ECONNRESET', true])

  // Wherever it is, be it nowhere else.
  const withStack = new Error('x')
  withStack.stack = `Error: ${KEY}`
  // With a stack of its own: the usual one is only written when it is first looked at, and then begins with the message as it is.
  const withMessage = Object.defineProperty(new Error('x'), 'message', { get: () => KEY, configurable: true })
  withMessage.stack = 'Error: x'
  const alone: Record<string, unknown> = {
    'what it says': new Error(KEY),
    'its stack': withStack,
    'what it says, behind a getter': withMessage,
    'a value': Object.assign(new Error('x'), { code: KEY }),
    'the name of a value': Object.assign(new Error('x'), { [`a ${KEY}`]: 1 }),
    'its headers': Object.assign(new Error('x'), { headers: new Headers({ a: KEY }) }),
    'what it came of': new Error('x', { cause: new Error('y', { cause: KEY }) }),
    'one of several': new AggregateError([new Error('y'), new DOMException(KEY)]),
    'an answer': Object.assign(new Error('x'), { error: { list: [1, [{ deep: KEY }]] } }),
    'the name of something in an answer': Object.assign(new Error('x'), { error: [{ [KEY]: 1 }] }),
    'headers in an answer': Object.assign(new Error('x'), { error: { headers: new Headers({ a: KEY }) } })
  }
  for (const [name, err] of Object.entries(alone)) {
    assert.equal(holds(err, KEY), true, name)
    assert.equal(withoutSecrets(err, hide), err, name)
    assert.deepEqual([holds(err, KEY), holds(err, HIDDEN), inFull(err).includes(KEY)], [false, true, false], name)
  }

  // Anything can be thrown.
  assert.equal(withoutSecrets(`a text with ${KEY}`, hide), `a text with ${HIDDEN}`)
  for (const thrown of [undefined, null, 7, false]) assert.equal(withoutSecrets(thrown, hide), thrown)
})

test('what an error holds is copied, and never changed itself: it can be in use', () => {
  const connection = { apiKey: KEY, baseURL: 'http://127.0.0.1:9/v1', model: 'm' }
  const messages = [{ role: 'user', content: `is ${KEY} right?` }]
  const tools = [{ name: 'look', parameters: { [KEY]: { type: 'string' } } }]
  const request = { connection, messages, tools, signal: new AbortController().signal }
  const before = structuredClone({ connection, messages, tools })
  const hide = hiding(connection)
  const under = Object.assign(new Error('under'), { request })
  const err = Object.assign(new Error(`no ${KEY}`, { cause: under }), { request, error: messages })
  const several = Object.assign(new AggregateError([under, connection, Object.assign(new Error(KEY), { tools })], 'several'), { messages })
  for (const thrown of [err, several]) {
    assert.equal(withoutSecrets(thrown, hide), thrown)
    assert.equal(holds(thrown, KEY), false)
  }
  // What is in use is as it was, and the next request goes out with the key.
  assert.deepEqual({ connection, messages, tools }, before)
  assert.equal(hide(KEY), HIDDEN)
  // What the error says of it is the same, but for the key.
  assert.deepEqual(err.request, { connection: { ...connection, apiKey: HIDDEN }, messages: [{ role: 'user', content: `is ${HIDDEN} right?` }], tools: [{ name: 'look', parameters: { [HIDDEN]: { type: 'string' } } }], signal: request.signal })
  // One object in several places is one copy in all of them.
  assert.equal(err.request.messages, err.error)
  // A thrown object that is no error is in use as well, as far as anyone knows.
  const plain = { message: KEY, connection }
  assert.deepEqual(withoutSecrets(plain, hide), { message: HIDDEN, connection: { ...connection, apiKey: HIDDEN } })
  assert.deepEqual([plain.message, plain.connection.apiKey], [KEY, KEY])

  // Where there is nothing to hide, nothing is copied, changed or replaced.
  const body = Object.freeze({ code: 7, list: Object.freeze([1, { a: null }]) })
  const harmless = Object.freeze(Object.assign(new Error('fine'), { error: body }))
  assert.equal(withoutSecrets(harmless, hide), harmless)
  assert.equal(harmless.error, body)
})

test('a copy is like what it was made of', () => {
  const hide = hiding({ apiKey: KEY })
  const copyOf = <T>(value: T): T => (withoutSecrets(Object.assign(new Error(KEY), { value }), hide) as Error & { value: T }).value

  // A name that would otherwise mean the prototype is one like any other.
  const named = JSON.parse(`{"__proto__": {"key": "${KEY}"}, "constructor": "${KEY}", "a": 1}`) as Record<string, unknown>
  const copy = copyOf(named)
  assert.deepEqual([Object.getPrototypeOf(copy), Object.keys(copy)], [Object.prototype, ['__proto__', 'constructor', 'a']])
  assert.deepEqual(Object.getOwnPropertyDescriptor(copy, '__proto__')?.value, { key: HIDDEN })
  assert.equal(Object.hasOwn(Object.prototype, 'key'), false)
  const own = copyOf(JSON.parse(`{"__proto__${KEY}": 1, "${KEY}": {"${KEY}": 2}}`) as object)
  assert.deepEqual(Object.entries(own), [[`__proto__${HIDDEN}`, 1], [HIDDEN, { [HIDDEN]: 2 }]])
  // Two names that are the same without the key: the last one counts, also where the object was frozen.
  const alike = copyOf(Object.freeze({ [KEY]: 1, b: 2, [encodeURIComponent(KEY)]: 3 }) as Record<string, number>)
  assert.deepEqual(Object.entries(alike), [[HIDDEN, 3], ['b', 2]])

  // Lists with places that hold nothing, in the middle and at the end.
  const gaps: unknown[] = [KEY, 2]
  gaps[4] = 'x'
  gaps.length = 7
  const list = copyOf(gaps)
  assert.ok(Array.isArray(list))
  assert.deepEqual([list.length, Object.keys(list), list[0]], [7, ['0', '1', '4'], HIDDEN])
  assert.deepEqual(copyOf([]), [])
  // Objects without a prototype, and frozen ones, also inside others.
  const bare = Object.assign(Object.create(null) as Record<string, unknown>, { key: KEY, frozen: Object.freeze([Object.freeze({ key: KEY })]) })
  const bared = copyOf(bare)
  assert.deepEqual([Object.getPrototypeOf(bared), bared.key, bared.frozen], [null, HIDDEN, [{ key: HIDDEN }]])
  // Those that hold themselves, or each other.
  interface Ring {
    key: string
    self?: Ring
    list?: Ring[]
  }
  const one: Ring = { key: KEY }
  const two: Ring = { key: 'two', self: one, list: [one] }
  Object.assign(one, { self: one, list: [two, one, two] })
  const ring = copyOf(one)
  assert.deepEqual([ring.key, ring.self === ring, ring.list?.[1] === ring, ring.list?.[0] === ring.list?.[2], ring.list?.[0].self === ring, ring.list?.[0].list?.[0] === ring], [HIDDEN, true, true, true, true, true])
  assert.deepEqual([one.self === one, one.list?.[0] === two, one.key], [true, true, KEY])
  // What is behind a getter is not looked at, and not told either. What is no data is left as it is.
  let asked = 0
  const hidden = copyOf(Object.defineProperty({ key: KEY, when: new Date(0) } as Record<string, unknown>, 'more', { get: () => (asked++, KEY), enumerable: true }))
  assert.deepEqual([hidden, asked], [{ key: HIDDEN, when: new Date(0) }, 0])
})

test('where an error holds very many values, they are left out, which takes no time', () => {
  // None of these is handed to `assert`: where a comparison fails, it works out the differences, and
  // for a list of a million that took 38 GB. So they are compared here, and only with ===.
  const LEFT_OUT = '[left out]'
  const hide = hiding({ apiKey: KEY })
  const texts = (count: number, text = KEY): string[] => Array.from({ length: count }, (_, i) => `${i} ${text}`)
  let deep: unknown = KEY
  for (let i = 0; i < 20_000; i++) deep = i % 2 ? [deep] : { deep }
  const bodies: Record<string, unknown> = {
    'many texts': texts(1_000_000),
    'many texts without a key': texts(1_000_000, 'x'),
    'many objects': texts(200_000).map((text, i) => ({ text, i })),
    'many lists': texts(100_000).map((text) => [text, [text]]),
    'many names': Object.fromEntries(texts(100_000).map((text) => [text, text])),
    'much in a few': Array.from({ length: 50 }, () => texts(5_000)),
    'one in another': deep,
    'nothing, but in very many places': new Array(1e9)
  }
  for (const [name, error] of Object.entries(bodies)) {
    const under = Object.assign(new Error(KEY), { code: 'ECONNREFUSED' })
    const err = Object.assign(new Error(`much ${KEY}`, { cause: new Error('under', { cause: under }) }), { status: 500, code: 'x', error, list: [1], headers: new Headers({ a: KEY }) })
    let same = false
    const took = busyFor(() => (same = withoutSecrets(err, hide) === err))
    assert.ok(took < 10_000, `${name}: ${took} ms`)
    // What it says is told, and all that errors are told apart by, also of those it came of.
    const left = [same, err.error === LEFT_OUT, (err.list as unknown) === LEFT_OUT, (err.cause as Error).cause === under]
    assert.deepEqual(left, [true, true, true, true], name)
    assert.deepEqual([err.message, err.status, err.code, err.headers.get('a')], [`much ${HIDDEN}`, 500, 'x', HIDDEN], name)
    assert.deepEqual([under.code, under.message, holds(err, KEY)], ['ECONNREFUSED', HIDDEN, false], name)
  }
  // The values themselves stay as they were.
  assert.deepEqual([(bodies['many texts'] as string[])[7], (bodies['many texts'] as string[]).length], [`7 ${KEY}`, 1_000_000])
  const many = new AggregateError(texts(50_000).map((text) => new Error(text)), 'many')
  assert.deepEqual([withoutSecrets(many, hide) === many, many.message, (many.errors as unknown) === LEFT_OUT], [true, 'many', true])
  // As much as there may be is told in full: one more value is too much.
  const just = (count: number): Error & { list?: unknown } => Object.assign(new Error(KEY), { list: texts(count, 'x') })
  const [most, more] = [just(9_996), just(9_997)]
  withoutSecrets(most, hide)
  withoutSecrets(more, hide)
  assert.deepEqual([(most.list as string[]).length, (most.list as string[]).at(-1), more.list === LEFT_OUT], [9_996, '9995 x', true])
})

test('an error that cannot be changed is replaced by one that says the same', () => {
  const hide = hiding({ apiKey: KEY })
  const frozen = Object.freeze(Object.assign(new RangeError(`frozen ${KEY}`), { status: 429, code: 'slow_down', param: KEY }))
  const instead = withoutSecrets(frozen, hide) as typeof frozen
  assert.notEqual(instead, frozen)
  assert.deepEqual([instead instanceof Error, instead.name, instead.message, instead.status, instead.code, instead.param], [true, 'RangeError', `frozen ${HIDDEN}`, 429, 'slow_down', HIDDEN])

  const fixed = Object.defineProperty(new Error('x'), 'message', { value: `fixed ${KEY}` })
  const held = Object.assign(new Error('held'), { cause: Object.freeze(new Error(KEY)) })
  const frozenDom = Object.freeze(new DOMException(`gone ${KEY}`, 'AbortError'))
  const throws = Object.defineProperty(new Error('x'), 'message', {
    get: () => {
      throw new Error(KEY)
    }
  })
  const fail = (): never => {
    throw new Error(KEY)
  }
  const proxy = new Proxy(new Error(KEY), { ownKeys: fail })
  const closed = new Proxy(new Error(KEY), { getPrototypeOf: fail, get: fail, ownKeys: fail })
  for (const [err, message] of [
    [fixed, `fixed ${HIDDEN}`],
    [held, 'held'],
    [frozenDom, `gone ${HIDDEN}`],
    [throws, 'The request failed.'],
    [proxy, HIDDEN],
    [closed, 'The request failed.'],
    [Object.assign(new Error('around'), { cause: closed }), 'around']
  ] as const) {
    const other = withoutSecrets(err, hide) as Error
    assert.deepEqual([other instanceof Error, other.message, holds(other, KEY)], [true, message, false])
  }
  // One that holds nothing to hide is left alone, whether or not it could be changed.
  const harmless = Object.freeze(new Error('fine'))
  assert.equal(withoutSecrets(harmless, hide), harmless)
})

interface Asked {
  url: string
  headers: http.IncomingHttpHeaders
  body: string
}
type Answer = (res: http.ServerResponse, asked: Asked, count: number) => void

/** A service that answers as it is told. Closed when the run ends, also where a test failed. */
async function service(answer: Answer) {
  const asked: Asked[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (part) => (body += part))
    req.on('end', () => {
      asked.push({ url: req.url ?? '', headers: req.headers, body })
      answer(res, asked.at(-1)!, asked.filter((one) => one.body).length)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  after(() => void server.close())
  after(() => void server.closeAllConnections())
  return { asked, baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` }
}

const connectionTo = (kind: ProviderKind, baseURL: string, more: Partial<Connection> = {}): Connection => ({ provider: 'p', kind, apiKey: KEY, baseURL, model: 'm', reasoningEffort: 'default', ...more })
const requestTo = (connection: Connection): ModelRequest => ({ connection, system: 's', messages: [{ role: 'user', content: 'hi' }], tools: [], signal: new AbortController().signal, onText: () => {}, onReasoning: () => {} })

/** One turn, with all that was told of it: to the page, into the conversation's file, and to the plugins that watch. */
async function turn(connection: Connection, more: Partial<TurnOptions> = {}) {
  const events: AgentEvent[] = []
  const traced: ExchangeDraft[] = []
  const messages: StoredMessage[] = [{ role: 'user', content: 'hi' }]
  const tools = new ToolRegistry()
  tools.register({ name: 'look', description: 'Looks.', needsPermission: false, run: () => 'seen' }, 'builtin')
  await runTurn({
    connection,
    workspace: os.tmpdir(),
    messages,
    signal: new AbortController().signal,
    tools,
    alwaysAllowed: new Set(),
    emit: (event) => events.push(event),
    checkpoint: () => {},
    requestPermission: async () => 'allow',
    trace: { active: true, record: (exchange) => traced.push(exchange) },
    ...more
  })
  const errors = events.flatMap((event) => (event.type === 'error' ? [event] : []))
  return {
    errors: errors.map((event) => event.message),
    text: events.flatMap((event) => (event.type === 'text_delta' ? [event.text] : [])).join(''),
    notices: events.flatMap((event) => (event.type === 'notice' ? [[event.code, event.detail]] : [])),
    traced,
    /** All of it, with what is written into the conversation's file. */
    told: { events, traced, messages: more.messages ?? messages, kept: errors.map((event) => failureOf(event, 1, 1)) }
  }
}

const refuse = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void =>
  void res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/html' : 'application/json', ...headers }).end(typeof body === 'string' ? body : JSON.stringify(body))
const sse = (events: readonly object[], named = false): string =>
  events.map((event) => `${named ? `event: ${(event as { type?: string }).type}\n` : ''}data: ${JSON.stringify(event)}\n\n`).join('')
const stream = (res: http.ServerResponse, text: string): void => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(text)

/** How each kind of service says something went wrong, with everything it has a place for. */
const refusalOf = (kind: ProviderKind, said: string): object =>
  kind === 'anthropic'
    ? { type: 'error', error: { type: 'authentication_error', message: said, details: { error_code: KEY } }, request_id: KEY }
    : kind === 'gemini'
      ? { error: { code: 401, message: said, status: 'UNAUTHENTICATED', details: [{ key: KEY }] } }
      : { error: { message: said, type: KEY, code: KEY, param: KEY, more: [{ key: KEY }] } }

/** A reply that begins with "Hel", in the format of each kind, and what can follow. */
const begun: Record<ProviderKind, object[]> = {
  'openai-chat': [{ id: 'r', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'Hel' }, finish_reason: null }] }],
  'openai-responses': [{ type: 'response.output_text.delta', delta: 'Hel' }],
  anthropic: [
    { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hel' } }
  ],
  gemini: [{ candidates: [{ content: { role: 'model', parts: [{ text: 'Hel' }] }, index: 0 }] }]
}
const named = (kind: ProviderKind): boolean => kind === 'anthropic' || kind === 'openai-responses'

test('a key a service says back is nowhere in what is told of the request, whatever was asked', async () => {
  for (const kind of KINDS) {
    const model = await service((res) => refuse(res, 401, refusalOf(kind, `Incorrect API key provided: ${KEY}. Not ${KEY}.`), { 'x-request-id': KEY.replaceAll('/', ''), 'www-authenticate': `Bearer error="${KEY}"` }))
    const connection = connectionTo(kind, model.baseURL)
    const done = await turn(connection)
    assert.equal(done.errors.length, 1, kind)
    assert.match(done.errors[0], /Incorrect API key provided: \[API Key\]\. Not \[API Key\]\./, kind)
    assert.equal(holds(done.told, KEY), false, kind)
    assert.equal(done.traced.length, 1)
    assert.match(done.traced[0].error ?? '', /\[API Key\]/, kind)

    // The error itself, as it would be written to the console if nobody caught it.
    for (const ask of [
      () => adapterFor(kind).complete(requestTo(connection)),
      () => adapterFor(kind).listModels(connection),
      () => adapterFor(kind).modelInfo({ ...connection, model: 'other' })
    ]) {
      await assert.rejects(ask, (err: Error & { status?: number }) => {
        assert.deepEqual([err.status, holds(err, KEY), inFull(err).includes(KEY)], [401, false, false], `${kind}: ${ask}`)
        return true
      })
    }
    assert.equal(model.asked.every(({ headers }) => [headers.authorization, headers['x-api-key'], headers['x-goog-api-key']].some((sent) => String(sent).endsWith(KEY))), true, `${kind}: the key itself was sent`)
    // The button that tries a service out comes to what it did.
    for (const step of ['list', 'model'] as const) assert.equal((await tryProvider(connection, step)).problem?.reason, 'API Key 无效（401）', `${kind}, ${step}`)
  }
})

test('neither is one that comes after a reply has begun, or with why it ended early', async () => {
  const failed: Record<ProviderKind, object[]> = {
    'openai-chat': [{ error: { message: `Lost ${KEY}`, code: KEY } }],
    'openai-responses': [
      { type: 'error', message: `Lost ${KEY}`, code: KEY, param: KEY },
      { type: 'response.failed', response: { error: { code: KEY, message: `Lost ${KEY}` } } }
    ],
    anthropic: [{ type: 'error', error: { type: 'api_error', message: `Lost ${KEY}` } }],
    gemini: [{ error: { code: 500, message: `Lost ${KEY}`, status: 'INTERNAL' } }]
  }
  for (const kind of KINDS) {
    for (const failure of failed[kind]) {
      const model = await service((res) => stream(res, sse([...begun[kind], failure], named(kind))))
      const done = await turn(connectionTo(kind, model.baseURL))
      assert.deepEqual([done.text, done.errors.length, holds(done.told, KEY)], ['Hel', 1, false], kind)
      assert.match(done.errors[0], /Lost \[API Key\]/, kind)
    }
  }

  const ended: Record<Exclude<ProviderKind, 'openai-chat'>, object[]> = {
    'openai-responses': [{ type: 'response.incomplete', response: { incomplete_details: { reason: KEY } } }],
    anthropic: [
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'refusal', stop_sequence: null, stop_details: { type: 'refusal', category: KEY, explanation: null } }, usage: { output_tokens: 1 } },
      { type: 'message_stop' }
    ],
    gemini: [{ candidates: [{ content: { role: 'model', parts: [] }, finishReason: 'OTHER', finishMessage: `Because of ${KEY}`, index: 0 }] }]
  }
  for (const [kind, end] of Object.entries(ended) as [ProviderKind, object[]][]) {
    const model = await service((res) => stream(res, sse([...begun[kind], ...end], named(kind))))
    const done = await turn(connectionTo(kind, model.baseURL))
    assert.deepEqual([done.text, done.errors.length], ['Hel', 1], kind)
    assert.match(done.errors[0], /\[API Key\]/, kind)
    assert.match(done.traced[0].stopped ?? '', /\[API Key\]/, kind)
    assert.equal(holds(done.told, KEY), false, kind)
    assert.equal(done.traced[0].finish, { 'openai-responses': HIDDEN, anthropic: 'refusal', gemini: 'OTHER' }[kind as 'gemini'])
  }
})

test('a localized turn failure hides the key in the page, the saved failure and the original trace', async (t) => {
  installInterfaceLanguage()
  setInterfaceLanguage('zh-Hant')
  t.after(() => setInterfaceLanguage('zh-CN'))
  const end = { type: 'response.incomplete', response: { incomplete_details: { reason: KEY } } }
  const model = await service((res) => stream(res, sse([...begun['openai-responses'], end])))
  const done = await turn(connectionTo('openai-responses', model.baseURL))
  assert.deepEqual(done.errors, [`服務提前結束了回覆（${HIDDEN}）。`])
  assert.equal(done.told.kept[0].message, done.errors[0])
  assert.equal(done.traced[0].stopped, `The service ended the reply early (${HIDDEN}).`)
  assert.equal(holds(done.told, KEY), false)
})

test('a piece of a reply that cannot be read tells nothing of the key, on the console neither', async () => {
  for (const kind of KINDS) {
    for (const piece of [`{"half ${KEY}`, KEY, `{"a": ${KEY}}`]) {
      const model = await service((res) => stream(res, `event: content_block_delta\ndata: ${piece}\n\n`))
      written.length = 0
      const done = await turn(connectionTo(kind, model.baseURL))
      assert.equal(done.errors.length, 1, `${kind}: ${piece}`)
      for (const part of [KEY, KEY.slice(0, 10)]) assert.equal(holds([done.told, written], part), false, `${kind}: ${piece}`)
    }
  }
})

test('what a service said is told without the key in notices too, and what is done about it is done all the same', async () => {
  const reply = sse([...begun['openai-chat'], { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }])
  /** A service that refuses the first request with something to be dealt with, and answers the next. */
  const once = (status: number, message: string): Promise<Awaited<ReturnType<typeof service>>> =>
    service((res, _asked, count) => (count === 1 ? refuse(res, status, { error: { message: `${message} (${KEY})`, code: 'invalid_request_error', param: null } }) : stream(res, reply)))
  const image: Attachment = { kind: 'image', name: 'cat.png', type: 'image/png', data: 'iVBORw0KGgo=' }
  const pdf: Attachment = { kind: 'pdf', name: 'plan.pdf', type: 'application/pdf', data: 'JVBERi0xLjQ=', size: 8, path: 'D:\\in\\plan.pdf', pages: 1 }
  const withFile = (file: Attachment): Partial<TurnOptions> => ({ messages: [{ role: 'user', content: 'hi', attachments: [file] }] })
  for (const [code, message, connection, more] of [
    ['images-refused', 'unknown variant `image_url`, expected `text`', {}, withFile(image)],
    ['documents-refused', 'unknown variant `file`, expected `text`', { pdfs: true }, withFile(pdf)],
    ['tools-as-text', 'this model does not support tools', {}, {}],
    ['effort-refused', 'Unsupported parameter: reasoning_effort', { reasoningEffort: 'high' }, {}]
  ] as [string, string, Partial<Connection>, Partial<TurnOptions>][]) {
    const model = await once(400, message)
    const done = await turn(connectionTo('openai-chat', model.baseURL, connection), more)
    assert.deepEqual([done.text, done.errors, done.notices], ['Hel', [], [[code, `400 ${message} (${HIDDEN})`]]], code)
    assert.equal(holds(done.told, KEY), false, code)
    assert.equal(model.asked.length, 2, code)
  }
  // The cost of a reply is not asked for again, and the person is not told.
  const strict = await once(422, 'Extra inputs are not permitted: stream_options')
  const strictly = await turn(connectionTo('openai-chat', strict.baseURL))
  assert.deepEqual([strictly.text, strictly.errors, strictly.notices, strict.asked.map(({ body }) => /stream_options/.test(body))], ['Hel', [], [], [true, false]])

  // Google's own words for a level, and an answer at the usual speed.
  const level = await service((res, asked, count) =>
    !asked.body ? refuse(res, 404, {}) : count === 1 ? refuse(res, 400, { error: { code: 400, message: `Thinking level is not supported for ${KEY}.`, status: 'INVALID_ARGUMENT' } }) : stream(res, sse([...begun.gemini, { candidates: [{ finishReason: 'STOP' }] }]))
  )
  const leveled = await turn(connectionTo('gemini', level.baseURL, { reasoningEffort: 'high' }))
  assert.deepEqual([leveled.text, leveled.errors, leveled.notices], ['Hel', [], [['effort-refused', `Thinking level is not supported for ${HIDDEN}. (HTTP 400 INVALID_ARGUMENT)`]]])
  const fast = await service((res, _asked, count) => (count === 1 ? refuse(res, 400, { detail: `Unsupported service_tier: priority, ${KEY}` }) : stream(res, sse([...begun['openai-responses'], { type: 'response.completed', response: { status: 'completed' } }], true))))
  const hurried = await turn(connectionTo('openai-responses', fast.baseURL, { fast: true }))
  assert.deepEqual([hurried.text, hurried.errors, hurried.notices.map(([code]) => code)], ['Hel', [], ['fast-mode-refused']])
  for (const done of [strictly, leveled, hurried]) assert.equal(holds(done.told, KEY), false)

  // Errors the adapters have a kind of their own for.
  for (const [kind, message, refused, more] of [
    ['openai-chat', 'no tools: tools are not supported', ToolsRefused, { tools: [{ name: 'look', description: '', parameters: {} }] }],
    ['anthropic', 'image is not supported', ImagesRefused, withFile(image)],
    ['gemini', 'Unsupported MIME type: application/pdf', DocumentsRefused, withFile(pdf)],
    ...(['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const).map((kind) => [kind, 'Request exceeds the maximum size', RequestTooLarge, withFile(image)])
  ] as [ProviderKind, string, typeof ToolsRefused, Partial<ModelRequest>][]) {
    const model = await service((res) => refuse(res, 400, refusalOf(kind, `${message} (${KEY})`)))
    await assert.rejects(adapterFor(kind).complete({ ...requestTo(connectionTo(kind, model.baseURL, { pdfs: true })), ...more }), (err) => err instanceof refused && !holds(err, KEY))
  }
})

test('a conversation that is too long is compacted when the service says so, and what it says is told without the key', async () => {
  const talk = (): StoredMessage[] =>
    Array.from({ length: 6 }, (_, i) => [{ role: 'user', content: `u${i} ${'x'.repeat(200)}` }, { role: 'assistant', content: `a${i} ${'x'.repeat(2000)}` }] as StoredMessage[]).flat()
  const say = (text: string): string => sse([{ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }])
  let long = 0
  const model = await service((res, asked) => {
    if (!/"tools"/.test(asked.body)) stream(res, say('A summary.'))
    else if (long++ === 0) refuse(res, 400, { error: { message: `This model's maximum context length is 4096 tokens (${KEY})`, code: 'context_length_exceeded' } })
    else stream(res, say('Hello'))
  })
  const room = { settings: { ...COMPACTION_DEFAULTS, auto: false } }
  const done = await turn(connectionTo('openai-chat', model.baseURL), { messages: [...talk(), { role: 'user', content: 'and now?' }], room })
  assert.deepEqual([done.text, done.errors, long], ['Hello', [], 2])
  assert.equal(done.told.messages.filter((message) => message.role === 'compaction').length, 1)
  assert.equal(holds(done.told, KEY), false)

  // A summary that cannot be had: said in a notice, and to the person who asked for one.
  const failing = await service((res, asked) => (/"tools"/.test(asked.body) ? stream(res, say('Hello')) : refuse(res, 403, { error: { message: `Not with ${KEY}` } })))
  const tight = { window: 4000, settings: COMPACTION_DEFAULTS }
  const without = await turn(connectionTo('openai-chat', failing.baseURL), { messages: [...talk(), { role: 'user', content: 'and now?' }], room: tight })
  assert.deepEqual([without.text, without.errors, without.notices], ['Hello', [], [['compaction-failed', `403 Not with ${HIDDEN}`]]])
  assert.equal(holds(without.told, KEY), false)
  const report = await compactConversation({
    connection: connectionTo('openai-chat', failing.baseURL),
    workspace: os.tmpdir(),
    messages: talk(),
    signal: new AbortController().signal,
    tools: new ToolRegistry(),
    alwaysAllowed: new Set(),
    emit: () => {},
    checkpoint: () => {},
    requestPermission: async () => 'deny',
    room: tight
  })
  assert.deepEqual(report, { done: false, problem: `403 Not with ${HIDDEN}` })
})

test('of a ChatGPT plan, the token that was used is hidden, and a new one is still asked for', async () => {
  const [first, second] = [`at_${'made-up'}-first-0123456789`, `at_${'made-up'}-second-0123456789`]
  const model = await service((res, asked) => {
    const token = String(asked.headers.authorization).slice('Bearer '.length)
    refuse(res, 401, { error: { message: `Bad token ${token}`, code: token, param: token } }, { 'x-request-id': token })
  })
  const asked: (string | undefined)[] = []
  const plan = { token: async (rejected?: string) => (asked.push(rejected), rejected ? second : first) }
  const done = await turn(connectionTo('openai-responses', model.baseURL, { apiKey: 'another token', plan }))
  assert.deepEqual([asked, model.asked.map(({ headers }) => headers.authorization)], [[undefined, first], [`Bearer ${first}`, `Bearer ${second}`]])
  assert.equal(done.errors.length, 1)
  assert.match(done.errors[0], /^ChatGPT did not accept the sign-in for this request\. \(\[API Key\], in \[API Key\], HTTP 401, request \[API Key\]\)$/)
  for (const token of [first, second]) assert.equal(holds(done.told, token), false)
})

test('a key is taken out before anything is cut to a length', async () => {
  for (const before of [280, 290, 299]) {
    const page = await service((res) => refuse(res, 500, `${'x'.repeat(before)}${KEY} and more`.padEnd(5000, 'y')))
    const connection = connectionTo('gemini', page.baseURL)
    for (const ask of [() => adapterFor('gemini').listModels(connection), () => adapterFor('gemini').complete({ ...requestTo(connection), once: true })]) {
      await assert.rejects(ask, (err) => {
        assert.ok(err instanceof GeminiError)
        assert.equal(err.message, `${cutAt(`${'x'.repeat(before)}${HIDDEN} and more${'y'.repeat(300)}`, 300)} (HTTP 500)`)
        return true
      })
    }
  }
  for (const kind of KINDS) {
    const model = await service((res) => refuse(res, 400, refusalOf(kind, `${'x'.repeat(FAILURE_TEXT_MAX - 10)}${KEY}`)))
    const [failure] = (await turn(connectionTo(kind, model.baseURL))).told.kept
    assert.ok(failure.message.length <= FAILURE_TEXT_MAX, kind)
    assert.equal(failure.message.includes(KEY.slice(0, 8)), false, kind)
  }
})

test('what cannot be used is not sent, and is said without being repeated', async () => {
  const model = await service((res) => refuse(res, 500, {}))
  const host = model.baseURL.slice('http://'.length)
  const password = `pass-${'word'}`
  const ADDRESS = '地址里不能带用户名和密码'
  const CHARACTERS = 'API Key 里有不能用的字符（例如换行、中文或全角字符）'
  const UNREADABLE = '接口地址写得不对'
  const cases: [string, Partial<Connection>, string[]][] = [
    ...['http://[broken/v1', `http://my server/${password}`, `http://someone:${password}@127.0.0.1:99999/v1`, 'not an address'].map((baseURL): [string, Partial<Connection>, string[]] => [UNREADABLE, { baseURL }, [password, 'broken', 'some', 'my server', 'not an']]),
    ...[`someone:${password}@`, `${password}@`, `:${password}@`, `someone:${password}%40@`, `some%20one:p@${password}@`].map((user): [string, Partial<Connection>, string[]] => [ADDRESS, { baseURL: `http://${user}${host}` }, [password, 'some']]),
    ...['\n', '\r\n', '\t\n', at(0), at(1), at(0x7f), '钥', at(0xff0d), at(0x2028), at(0xd83d)].map((gap): [string, Partial<Connection>, string[]] => [CHARACTERS, { apiKey: `sk-${'made-up'}${gap}1234567890` }, ['made-up', '1234567890']])
  ]
  for (const kind of KINDS) {
    for (const [reason, wrong, secrets] of cases) {
      const connection = connectionTo(kind, model.baseURL, wrong)
      const name = `${kind}: ${JSON.stringify(wrong)}`
      const message = `${reason}，所以请求没有发出去。请到设置里修改这个服务。`
      const done = await turn(connection)
      assert.deepEqual(done.errors, [message], name)
      for (const secret of secrets) assert.equal(holds(done.told, secret), false, name)
      for (const ask of [() => adapterFor(kind).complete(requestTo(connection)), () => adapterFor(kind).listModels(connection), () => adapterFor(kind).modelInfo(connection)]) await assert.rejects(ask, { message })
      // Beside its form, the button says it of "this" address, as before.
      for (const step of ['list', 'model'] as const) assert.deepEqual((await tryProvider(connection, step)).problem, { reason: reason === UNREADABLE ? '这个地址写得不对' : reason }, name)
    }
  }
  assert.equal(model.asked.length, 0, 'nothing was sent')

  // Where there is no address, a service can have one of its own (Claude's and Gemini's kinds).
  for (const baseURL of ['', ' ']) assert.equal(unusable({ baseURL, apiKey: KEY }), undefined)

  // White space around a key is left out on the way, and letters like é are sent.
  for (const key of [`${KEY}\n`, `${KEY}\r\n`, `${KEY} `, `caf${at(0xe9)}-12345678`, 'a\tb-12345678']) {
    assert.equal(fitsHeader(key), true, JSON.stringify(key))
    for (const kind of KINDS) {
      model.asked.length = 0
      await assert.rejects(adapterFor(kind).listModels(connectionTo(kind, model.baseURL, { apiKey: key })))
      assert.equal(model.asked.length, 1, `${kind}: ${JSON.stringify(key)}`)
    }
  }
  // What an address has after its path can hold a key as well, and is left out.
  const unreached = await turn(connectionTo('openai-chat', `http://127.0.0.1:9/v1?key=${KEY}#x`))
  assert.deepEqual(unreached.errors, ['Could not reach the model server at http://127.0.0.1:9/v1. Is it running?'])
  // One that reads as one without a user is not told either where there is an @ in it all the same.
  for (const kind of KINDS) {
    // Nothing is asked of any other computer: port 9 is one that fetch does not use.
    for (const user of [`127.0.0.1:9/${password}`, `127.0.0.1:9#${password}`, `127.0.0.1:9?${password}`]) {
      const connection = connectionTo(kind, `http://${user}@127.0.0.1:99999/v1`)
      await assert.rejects(adapterFor(kind).complete({ ...requestTo(connection), once: true }), (err: Error) => {
        for (const secret of [password, '127.0.0.1:9']) assert.equal(holds(err, secret), false, `${kind}, ${user}: ${err.message}`)
        return true
      })
    }
  }
})

test("DeepSeek's balance is asked for without telling the key either", async () => {
  for (const gap of ['\n', '\r\n', at(0), '钥', at(0xff0d)]) {
    const key = `sk-${'made-up'}${gap}1234567890`
    await assert.rejects(askDeepSeekBalance(key, { url: 'http://127.0.0.1:9/' }), (err) => err instanceof BalanceError && err.problem === 'key' && !holds(err, 'made-up') && !holds(err, '1234567890'))
  }
  const model = await service((res) => refuse(res, 200, { is_available: true }))
  assert.deepEqual(await askDeepSeekBalance(`${KEY}\n`, { url: model.baseURL }), { is_available: true })
})

test('what the button that tries a service out shows is as it was, but for words that are used as a key', () => {
  const said = (message: string, apiKey: string): string | undefined => problemOf(Object.assign(new Error(message), { status: 500 }), { apiKey, baseURL: 'https://api.example.com/v1' }, 'model').said
  assert.equal(said(`no account for ${KEY}`, KEY), `no account for ${HIDDEN}`)
  assert.equal(said(`{"error":{"message":"not ${KEY.replace('/', '\\/')}"}}`, KEY), `not ${HIDDEN}`)
  assert.equal(said('try running `ollama pull`', 'ollama'), 'try running `ollama pull`')
  assert.equal(said('Incorrect API key provided: ollama', 'ollama'), `Incorrect API key provided: ${HIDDEN}`)
})
