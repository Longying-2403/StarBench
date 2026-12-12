// Where a text stops being JSON (main/json-place.ts). The app says it by itself, in a line and a
// column, because what JSON.parse says quotes the text, which in a file written by hand can be a
// token. Held against JSON.parse here: wherever that names a place it is the same one, and where it
// quotes the text instead, what it quotes stands around the place that was found.
// Run with: node --test test/json-place.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jsonFaultAt, jsonPlace } from '../src/main/json-place.ts'

/** What JSON.parse makes of a text. */
type Said =
  | { kind: 'whole' }
  /** A place, and where this V8 counts them, the line and the column. */
  | { kind: 'place'; offset: number; line?: number; column?: number }
  /** The text ends before it is whole. */
  | { kind: 'end' }
  /** No place, but the character it stopped at and the text around it. */
  | { kind: 'quoted'; token: string; message: string }
  | { kind: 'other'; message: string }

function said(text: string): Said {
  let message: string
  try {
    JSON.parse(text)
    return { kind: 'whole' }
  } catch (err) {
    message = (err as Error).message
  }
  const place = / at position (\d+)(?: \(line (\d+) column (\d+)\))?$/.exec(message)
  if (place) return { kind: 'place', offset: Number(place[1]), ...(place[2] ? { line: Number(place[2]), column: Number(place[3]) } : {}) }
  if (message === 'Unexpected end of JSON input') return { kind: 'end' }
  const token = /^Unexpected token '([^])', /.exec(message)
  return token ? { kind: 'quoted', token: token[1], message } : { kind: 'other', message }
}

const shown = (text: string): string => JSON.stringify(text)

test('the mistakes somebody makes who writes a configuration by hand, each by its line and column', () => {
  const cases: [what: string, text: string, line: number, column: number][] = [
    ['a comma before the closing brace', '{\n  "mcpServers": {\n    "a": { "command": "x", },\n  }\n}', 3, 28],
    ['no comma between two properties', '{\n  "mcpServers": {\n    "a": { "command": "x" "args": [] }\n  }\n}', 3, 27],
    ['a value without its quotes', '{\n  "mcpServers": { "a": { "env": { "TOKEN": sk-secret-123456 } } }\n}', 2, 44],
    ['a comment', '{\n  // my servers\n  "mcpServers": {}\n}', 2, 3],
    ['a comment after the end', '{}\n// c', 2, 1],
    ['cut short in a string', '{\n  "mcpServers": { "a": { "env": { "TOKEN": "sk-secret-1234', 2, 59],
    ['cut short after a comma', '{\n  "a": 1,\n', 3, 1],
    ['single quotes', "{ 'mcpServers': {} }", 1, 3],
    ['a comma before the closing bracket', '{"args": ["-y", "x",]}', 1, 21],
    ['a backslash of a Windows path', '{"cwd": "C:\\Users\\me"}', 1, 13],
    ['the line ends of Windows', '{\r\n  "a": 1,\r\n  "b": x\r\n}', 3, 8],
    ['the line ends of an old Mac', '{\r  "a": 1,\r  "b": x\r}', 3, 8],
    ['one more closing brace', '{\n  "mcpServers": {}\n}\n}\n', 4, 1],
    ['nothing at all', '', 1, 1],
    ['blanks alone', ' \n\t', 2, 2],
    ['a mark in front of the text', '\ufeff{}', 1, 1]
  ]
  for (const [what, text, line, column] of cases) {
    assert.deepEqual(jsonPlace(text), { line, column }, what)
    assert.notEqual(said(text).kind, 'whole', `${what} is no JSON to JSON.parse either`)
  }
  for (const whole of ['{}', '  [1, 2]\n', '"a"', '0', 'null', '{"mcpServers": {"a": {"command": "x", "args": [], "env": {"T": "\\u00e9\\n"}}}}']) {
    assert.equal(jsonFaultAt(whole), -1, whole)
    assert.equal(jsonPlace(whole), null, whole)
    assert.equal(said(whole).kind, 'whole', whole)
  }
})

/** Texts that are JSON, with every kind of value, number and escape between them, and every kind of line end. */
const WHOLE = [
  '{\n  "mcpServers": {\n    "files": { "command": "npx", "args": ["-y", "@x/files", "C:\\\\Users\\\\me"], "env": { "TOKEN": "sk-live-0123456789" } },\n    "web": { "url": "https://example.com/mcp", "headers": { "Authorization": "Bearer abc.def" }, "disabled": true }\n  }\n}\n',
  '[0, -0, 1, -12, 3.25, -0.5, 1e9, 1E-9, 2.5e+10, 10.01E0, "", "a\\"b\\\\c\\/d\\b\\f\\n\\r\\t\\u00e9\\uD83D\\uDE00\\uabCD", "é😀", true, false, null, [], {}, [[]], [ ], { }, {"a": {"b": [1, {"c": null}]}}]',
  '{\r\n  "a": [1,\r\n 2],\r  "b": "x",\n\n\t"c": -1.5e-3\r\n}\r\n',
  'true',
  ' -0.0e+00 '
]
/** What is put into them, one at a time, and put in the place of what they have. */
const PUT = ['{', '}', '[', ']', ',', ':', '"', '\\', '0', '1', '9', '-', '+', '.', 'e', 'E', 't', 'r', 'f', 'n', 'l', 'u', 'a', 'x', 'G', ' ', '\n', '\r', '\t', '\u0001', '\u007f', '/', "'", 'é', '\ud83d']

/** Every text that is one of `WHOLE` but for one character: taken out, put in, or changed. And each cut short at every place. */
function* nearlyWhole(): Generator<string> {
  for (const whole of WHOLE) {
    for (let i = 0; i <= whole.length; i++) {
      yield whole.slice(0, i)
      if (i < whole.length) yield whole.slice(0, i) + whole.slice(i + 1)
      for (const c of PUT) {
        yield whole.slice(0, i) + c + whole.slice(i)
        if (i < whole.length) yield whole.slice(0, i) + c + whole.slice(i + 1)
      }
    }
  }
}

test('wherever JSON.parse names a place it is the place found here, and what it quotes instead stands around that place', (t) => {
  const counted = { whole: 0, place: 0, lines: 0, end: 0, quoted: 0, other: 0 }
  for (const text of nearlyWhole()) {
    const fault = jsonFaultAt(text)
    const says = said(text)
    counted[says.kind]++
    if (says.kind === 'whole') {
      assert.equal(fault, -1, shown(text))
      continue
    }
    assert.ok(fault >= 0 && fault <= text.length, `a fault is found in ${shown(text)}`)
    if (says.kind === 'place') {
      assert.equal(fault, says.offset, shown(text))
      if (says.line !== undefined) {
        counted.lines++
        assert.deepEqual(jsonPlace(text), { line: says.line, column: says.column }, shown(text))
      }
    } else if (says.kind === 'end') {
      assert.equal(fault, text.length, shown(text))
    } else if (says.kind === 'quoted') {
      // Up to ten characters before the place and ten from it on are what it quotes, in a long text and in a short one.
      assert.equal(text[fault], says.token, shown(text))
      assert.ok(says.message.includes(text.slice(Math.max(0, fault - 10), fault + 10)), `${shown(text)}: ${says.message}`)
    }
  }
  t.diagnostic(`texts: ${JSON.stringify(counted)}`)
  // Each way JSON.parse has of saying it was met, and often: were its words to change so that they
  // are not known any more, nothing would be held against anything. A text ends too early in fewer
  // ways than it goes wrong.
  const least = { whole: 5000, place: 5000, end: 100, quoted: 2000 } as const
  for (const kind of ['whole', 'place', 'end', 'quoted'] as const) assert.ok(counted[kind] >= least[kind], `${kind}: ${counted[kind]}`)
  // What it says in another way still is a few texts that are a word of JavaScript's and no JSON ("NaN"), if any.
  assert.ok(counted.other < 20, `other: ${counted.other}`)
  if (!counted.lines) t.diagnostic('this V8 names no line and column, so only the first test holds those')
})

test('a text that goes deeper than any stack is read to its end', () => {
  const deep = 200_000
  assert.equal(jsonFaultAt('['.repeat(deep) + ']'.repeat(deep)), -1)
  assert.equal(jsonFaultAt('{"a":'.repeat(deep) + '1' + '}'.repeat(deep)), -1)
  assert.equal(jsonFaultAt('['.repeat(deep)), deep)
  assert.equal(jsonFaultAt('['.repeat(deep) + ']'.repeat(deep - 1) + '}'), 2 * deep - 1)
  assert.deepEqual(jsonPlace(`${'[\n'.repeat(deep)}x`), { line: deep + 1, column: 1 })
})
