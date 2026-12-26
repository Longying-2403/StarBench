// Run with: node --test test/changed-lines.test.ts
// Which lines a conversation added and took out, and how many: as `git diff` would have it, against
// what a file was before the conversation first wrote it, however often it was written since.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { ALL_ROOM, FILE_LINES, FILE_ROOM, LONG, changeTotals, countWrite, fileTotals, goneLines, nameIn, readChanges, rowsOf, shownFrom, withWrite } from '../src/shared/changed-lines.ts'
import type { Changes, Part, Row, Written } from '../src/shared/changed-lines.ts'
import type { Session, StoredMessage } from '../src/shared/types.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import type { CallContext } from '../src/main/tools.ts'
import { tempFolder } from './temp-folders.ts'

const NONE: Changes = { files: [] }
/** The changes as the file of a conversation gives them back: all that the app writes there reads as such. */
const kept = (changes: Changes): Changes => {
  const read = readChanges(JSON.parse(JSON.stringify(changes)))
  assert.deepEqual(read, changes)
  return read!
}
/** The changes after some writes of one file, each `[before, after]`, kept in a file and read again after every one. */
const after = (writes: readonly [Written['before'], string][], changes = NONE, file = 'a.txt'): Changes =>
  writes.reduce((sum, [before, now]) => kept(withWrite(sum, { file, before, after: now })), changes)
/** What is counted of each file: `name +added -removed`, with a star for a file the conversation made. */
const told = (changes: Changes): string[] =>
  changes.files.map((change) => {
    const { added, removed } = fileTotals(change)
    return `${change.file} +${added} -${removed}${change.made ? ' *' : ''}`
  })
const numbered = (count: number, word = 'line'): string => Array.from({ length: count }, (_, i) => `${word} ${i}\n`).join('')

test('a write is counted by the lines that came and went', () => {
  assert.deepEqual(told(after([[null, 'one\ntwo\nthree\n']])), ['a.txt +3 -0 *'], 'a new file is all new')
  assert.deepEqual(told(after([['one\ntwo\nthree\n', 'one\n2\nthree\n']])), ['a.txt +1 -1'], 'a line that reads otherwise is one that went and one that came')
  assert.deepEqual(told(after([['one\ntwo\nthree\n', 'one\nthree\n']])), ['a.txt +0 -1'])
  assert.deepEqual(told(after([['one\nthree\n', 'one\ntwo\nthree\n']])), ['a.txt +1 -0'])
  assert.deepEqual(told(after([['one\ntwo\n', '']])), ['a.txt +0 -2'], 'nothing is left')
  // As few lines as it can be: a function put in front of one that ends the same way is not both of them.
  assert.deepEqual(told(after([['a {\n  x\n}\n\nb {\n  y\n}\n', 'a {\n  x\n}\n\nnew {\n  z\n}\n\nb {\n  y\n}\n']])), ['a.txt +4 -0'])
  assert.deepEqual(changeTotals(after([[null, 'x\n']], after([['1\n2\n', '1\n']]), 'b.txt')), { added: 1, removed: 1 })
  assert.deepEqual(changeTotals(undefined), { added: 0, removed: 0 })
})

test('how lines end is no change, and neither is the end of the last one', () => {
  assert.deepEqual(told(after([['one\r\ntwo\r\n', 'one\ntwo\n']])), [])
  assert.deepEqual(told(after([['one\ntwo', 'one\ntwo\n']])), [])
  assert.deepEqual(told(after([['one\r\ntwo\r\n', 'one\ntwo\nthree\n']])), ['a.txt +1 -0'])
  // An empty line is a line, and a CR in the middle of one is part of it.
  assert.deepEqual(told(after([['one\n', 'one\n\n']])), ['a.txt +1 -0'])
  assert.deepEqual(told(after([['a\rb\n', 'ab\n']])), ['a.txt +1 -1'])
  assert.deepEqual(told(after([[null, '']])), ['a.txt +0 -0 *'], 'an empty file is a new file all the same')
})

test('a file is held against what it was before the conversation, however often it was written since', () => {
  // Made, and then changed twice: what counts is what is there, and nothing of it went.
  assert.deepEqual(told(after([[null, numbered(100)], [numbered(100), numbered(100).replace('line 7\n', 'seven\n')], [numbered(100).replace('line 7\n', 'seven\n'), numbered(90)]])), ['a.txt +90 -0 *'])
  // One line rewritten again and again is one line.
  assert.deepEqual(told(after([['a\nb\nc\n', 'a\nB\nc\n'], ['a\nB\nc\n', 'a\nbb\nc\n'], ['a\nbb\nc\n', 'a\nbbb\nc\nd\n']])), ['a.txt +2 -1'])
  // Written back to what it was, it is changed no more, and written anew it is counted from the start.
  const back = after([['a\nb\n', 'a\nB\n'], ['a\nB\n', 'a\r\nb\r\n']])
  assert.deepEqual(back.files, [])
  assert.deepEqual(told(after([['a\nb\n', 'x\nb\n']], back)), ['a.txt +1 -1'])
  // Each file keeps its place among them.
  const three = ['a', 'b', 'c'].reduce((changes, file) => after([['1\n', '2\n']], changes, file), NONE)
  assert.deepEqual(told(after([['2\n', '2\n3\n']], three, 'b')), ['a +1 -1', 'b +2 -1', 'c +1 -1'])
})

test('a file that is not as the conversation left it is counted on from there', () => {
  const mine = after([['a\nb\nc\n', 'a\nB\nc\n']])
  // A command put ten lines in: they are not the conversation's, and what was counted stands.
  assert.deepEqual(told(after([[`a\nB\nc\n${numbered(10)}`, `a\nB\nC\n${numbered(10)}`]], mine)), ['a.txt +2 -2'])
  // From then on it is held against what the file was with those lines.
  assert.deepEqual(told(after([[`a\nB\nc\n${numbered(10)}`, `a\nB\nC\n${numbered(10)}`], [`a\nB\nC\n${numbered(10)}`, `a\nB\nCC\n${numbered(10)}`]], mine)), ['a.txt +2 -2'])
  // Also where it has as many lines as before: here the person took the change back by hand.
  assert.deepEqual(told(after([['a\nb\nc\n', 'a\nb\nC\n']], mine)), ['a.txt +2 -2'])
  // Deleted and written once more: a file it made is only what it is now, and of any other nobody can tell.
  assert.deepEqual(told(after([[null, numbered(50)], [null, numbered(60)]])), ['a.txt +60 -0 *'])
  assert.deepEqual(told(after([[null, 'a\nb\n']], mine)), ['a.txt +3 -1'])
  // What it said before could not be read: all that is known is what it says now.
  assert.deepEqual(told(after([[undefined, 'a\nb\n']])), ['a.txt +2 -0'])
})

/** A row of numbers that only goes by `seed`. */
const numbers = (seed: number) => (below: number): number => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
  return (seed >>> 8) % below
}
/** How many lines two texts have in common in the same order, found the long way. */
function inCommon(a: readonly string[], b: readonly string[]): number {
  const row = new Array<number>(b.length + 1).fill(0)
  for (const line of a) {
    let left = 0
    b.forEach((other, j) => {
      const up = row[j + 1]
      row[j + 1] = line === other ? left + 1 : Math.max(up, row[j])
      left = up
    })
  }
  return row[b.length]
}

test('whatever is written in whatever order, the count is the least there can be', () => {
  const pick = numbers(20261225)
  for (let round = 0; round < 600; round++) {
    const words = 2 + pick(pick(2) ? 6 : 50)
    const line = (): string => `w${pick(words)}`
    const first = Array.from({ length: pick(40) }, line)
    let now = first
    let changes = NONE
    for (let write = 1 + pick(5); write > 0; write--) {
      const next = [...now]
      for (let edit = 1 + pick(4); edit > 0; edit--) next.splice(pick(next.length + 1), pick(4), ...Array.from({ length: pick(4) }, line))
      changes = after([[now.map((text) => `${text}\n`).join(''), next.map((text) => `${text}\n`).join('')]], changes)
      now = next
      const both = inCommon(first, now)
      assert.deepEqual(changeTotals(changes), { added: now.length - both, removed: first.length - both }, `${first.join(' ')} -> ${now.join(' ')}`)
      // The lines that are shown are those of the two files, each under its number, and no other line is changed.
      const rows = changes.files.flatMap((change) => change.parts.flatMap((part) => rowsOf(part).flat()))
      for (const { sign, before, now: at, text } of rows) {
        assert.deepEqual([sign === '+' ? undefined : first[before! - 1], sign === '-' ? undefined : now[at! - 1]], [sign === '+' ? undefined : text, sign === '-' ? undefined : text])
      }
      const rest = (lines: readonly string[], number: 'before' | 'now'): string[] => lines.filter((_, i) => !rows.some((row) => row[number] === i + 1))
      assert.deepEqual(rest(first, 'before'), rest(now, 'now'))
      assert.deepEqual([rows.filter((row) => row.sign === '+').length, rows.filter((row) => row.sign === '-').length], [now.length - both, first.length - both])
    }
  }
})

test('two texts that have next to nothing in common are still told apart, and the way back holds', () => {
  const pick = numbers(7)
  // Nine words over and over in no order: the shortest way between the two is too far to look for.
  const wild = (count: number): string => Array.from({ length: count }, () => `${pick(9)}\n`).join('')
  // With a line in every fifty that each has once, to go by. Where some were moved, every fourth is not in its place.
  const held = (count: number, moved = false): string =>
    Array.from({ length: count }, (_, i) => (i % 50 ? `${pick(9)}\n` : `mark ${moved && i % 200 < 100 ? (i % 200 ? i - 50 : i + 50) : i}\n`)).join('')
  for (const [before, now, least] of [[wild(9000), wild(8000), 0], [held(9000), held(8000), 160], [held(9000), held(8000, true), 120]] as const) {
    const changes = after([[before, now]])
    const { added, removed } = changeTotals(changes)
    assert.equal(added - removed, -1000, 'as many more went than came as there are fewer lines')
    assert.ok(added <= 8000 - least && removed <= 9000 - least, `${added} came, ${removed} went`)
    assert.deepEqual(after([[now, before]], changes).files, [], 'written back, it is what it was')
  }
})

/** The lines kept of a file as they are shown: each with its sign and its numbers, a stretch at a time, a part at a time. */
const shown = (changes: Changes, at = 0): string[] =>
  // A part in which nothing is changed any more is there for the next write, and is not shown.
  changes.files[at].parts.filter(({ added, removed }) => added + removed > 0).flatMap((part, p) => [
    ...(p > 0 || part.apart || part.unread ? [`== ${[part.apart && 'changed by somebody else', part.unread && 'not read'].filter(Boolean).join(', ') || 'later'} ==`] : []),
    ...(part.why ? [`(${part.why} +${part.added} -${part.removed})`] : []),
    ...rowsOf(part).flatMap((stretch, s) => [...(s > 0 ? ['..'] : []), ...stretch.map(({ sign, before, now, text }) => `${before ?? ''}/${now ?? ''}${sign}${text}`)])
  ])
const text = (...lines: string[]): string => lines.map((line) => `${line}\n`).join('')

test('the lines that came and went are kept, with three around them and the numbers of both files', () => {
  const ten = Array.from({ length: 20 }, (_, i) => `l${i + 1}`)
  const now = [...ten]
  now.splice(4, 1, 'five', 'and a half')
  assert.deepEqual(shown(after([[text(...ten), text(...now)]])), ['2/2 l2', '3/3 l3', '4/4 l4', '5/-l5', '/5+five', '/6+and a half', '6/7 l6', '7/8 l7', '8/9 l8'])
  // Two places six lines apart are shown as one, and seven apart they are two.
  const at = (...places: number[]): string => text(...ten.filter((_, i) => !places.includes(i + 1)))
  assert.deepEqual(shown(after([[text(...ten), at(5, 12)]])).filter((row) => row === '..').length, 0)
  assert.deepEqual(shown(after([[text(...ten), at(5, 13)]])), ['2/2 l2', '3/3 l3', '4/4 l4', '5/-l5', '6/5 l6', '7/6 l7', '8/7 l8', '..', '10/9 l10', '11/10 l11', '12/11 l12', '13/-l13', '14/12 l14', '15/13 l15', '16/14 l16'])
  // At the ends of a file there are fewer around, and a new file is nothing but new.
  assert.deepEqual(shown(after([['a\nb\n', 'A\nb\n']])), ['1/-a', '/1+A', '2/2 b'])
  assert.deepEqual(shown(after([[null, 'a\n\nb']])), ['/1+a', '/2+', '/3+b'])
  assert.deepEqual(shown(after([['a\n\n', '']])), ['1/-a', '2/-'])
  // How a line ends is not shown as a change, and a sign at the start of a line is its own.
  assert.deepEqual(shown(after([['-a\r\n+b\r\n', '-a\n+c\n']])), ['1/1 -a', '2/-+b', '/2++c'])
  // What was changed twice, or changed and taken back, is shown against what the file was before.
  assert.deepEqual(shown(after([['a\nb\nc\n', 'a\nB\nc\n'], ['a\nB\nc\n', 'a\nbb\nC\n'], ['a\nbb\nC\n', 'a\nbb\nc\n']])), ['1/1 a', '2/-b', '/2+bb', '3/3 c'])
})

test('what was put in begins where a person would say it does', () => {
  const said = (before: string, now: string): string => shown(after([[before, now]])).map((row) => row.replace(/^[\d/]+/, '')).filter((row) => row[0] !== ' ' && row !== '..').join('|')
  const one = 'a {\n  x\n}\n'
  const two = 'b {\n  y\n}\n'
  // Between two others, behind the last one, and before the first: a function is put in whole, and not from the brace of its neighbour on.
  assert.equal(said(`${one}\nc {\n  z\n}\n`, `${one}\n${two}\nc {\n  z\n}\n`), '+b {|+  y|+}|+')
  assert.equal(said(one, `${one}\n${two}`), '+|+b {|+  y|+}')
  assert.equal(said(two, `${one}\n${two}`), '+a {|+  x|+}|+')
  assert.equal(said(one, `${one}${two}`), '+b {|+  y|+}')
  // The same for one that is taken out.
  assert.equal(said(`${one}\n${two}\nc {\n  z\n}\n`, `${one}\nc {\n  z\n}\n`), '-b {|-  y|-}|-')
  // What is moved in further does not begin it, with tabs as with blanks.
  assert.equal(said('[\n  {\n    a: 1\n  },\n  {\n    c: 3\n  }\n]\n', '[\n  {\n    a: 1\n  },\n  {\n    b: 2\n  },\n  {\n    c: 3\n  }\n]\n'), '+  {|+    b: 2|+  },')
  assert.equal(said('\tif (a) {\n\t\tx()\n\t}\n\tz()\n', '\tif (a) {\n\t\tx()\n\t}\n\tif (b) {\n\t\ty()\n\t}\n\tz()\n'), '+\tif (b) {|+\t\ty()|+\t}')
  // Of lines that are moved in as far, the one after an empty line begins it.
  assert.deepEqual(shown(after([['\n c\n', '\n c\n c\n']])), ['1/1 ', '/2+ c', '2/3  c'])
  // But a line that both have stays between two places, also where the second one would begin after an empty line without it.
  assert.deepEqual(shown(after([['a\n\n', '\na\na\n\na\n']])), ['/1+', '1/2 a', '/3+a', '2/4 ', '/5+a'])
  // Of lines that are all the same it is the last, and two places never run into one.
  assert.deepEqual(shown(after([['a\n  e\n  e\n', ' c\na\n  e\n']])), ['/1+ c', '1/2 a', '2/3   e', '3/-  e'])
  assert.deepEqual(shown(after([['x\nx\n', 'x\nx\nx\n']])), ['1/1 x', '2/2 x', '/3+x'])
  assert.equal(shown(after([['x\nx\ny\n', 'x\nx\nx\ny\ny\n']])).filter((row) => row.includes('+')).length, 2)
})

test('where somebody else changed a file in between, what came before that is kept beside it', () => {
  const mine = after([['a\nb\nc\n', 'a\nB\nc\n']])
  const both = after([['0\na\nB\nc\n', '0\na\nB\nC\n']], mine)
  assert.deepEqual(shown(both), ['1/1 a', '2/-b', '/2+B', '3/3 c', '== changed by somebody else ==', '1/1 0', '2/2 a', '3/3 B', '4/-c', '/4+C'])
  // From there on the last part alone goes on, and where that is taken back the first one stands by itself.
  const on = after([['0\na\nB\nC\n', '0\na\nB\nCC\nd\n']], both)
  assert.deepEqual([told(on), shown(on).slice(4)], [['a.txt +3 -2'], ['== changed by somebody else ==', '1/1 0', '2/2 a', '3/3 B', '4/-c', '/4+CC', '/5+d']])
  const back = after([['0\na\nB\nC\n', '0\na\nB\nc\n']], both)
  assert.deepEqual([told(back), shown(back)], [['a.txt +1 -1'], ['1/1 a', '2/-b', '/2+B', '3/3 c']])
  assert.deepEqual(told(after([['0\na\nB\nc\n', '1\na\nB\nc\n']], back)), ['a.txt +2 -2'], 'and goes on being told apart from what comes after it')
  // It is another text, also where it has as many lines as before.
  assert.deepEqual(shown(after([['a\nb\nc\n', 'a\nb\nC\n']], mine)).slice(4, 6), ['== changed by somebody else ==', '1/1 a'])
  // A file it made, deleted since and made again, is new and nothing else.
  assert.deepEqual(shown(after([[null, 'a\n'], ['a\n!\n', 'b\n!\n'], [null, 'c\n']])), ['/1+c'])
  // Of a write over something that could not be read all counts as new, and that is said, also once it was written again.
  const unread = after([[undefined, 'a\nb\n'], ['a\nb\n', 'a\n']])
  assert.deepEqual(shown(unread), ['== not read ==', '/1+a'])
  assert.deepEqual(shown(after([[undefined, 'x\n']], mine)), ['1/1 a', '2/-b', '/2+B', '3/3 c', '== not read ==', '/1+x'])
})

test('what was no text is counted and not kept', () => {
  const odd = (changes: Changes, before: string, now: string): Changes => kept(withWrite(changes, { file: 'a.txt', before, odd: true, after: now }))
  const first = odd(NONE, '\ufffd\ufffd\nsame\n', 'words\nsame\n')
  assert.deepEqual([told(first), shown(first)], [['a.txt +1 -1'], ['(text +1 -1)']])
  assert.ok(!JSON.stringify(first).includes('\ufffd'))
  // It is text from then on, and what comes after is shown.
  const next = after([['words\nsame\n', 'other words\nsame\n']], first)
  assert.deepEqual([told(next), shown(next)], [['a.txt +2 -2'], ['(text +1 -1)', '== later ==', '1/-words', '/1+other words', '2/2 same']])
  // Twice in a row it is told in one, and what was kept before that stays.
  assert.deepEqual(shown(odd(odd(next, '\ufffd\n', 'a\n'), '\ufffd\ufffd\n', 'b\nc\n')).slice(-2), ['== changed by somebody else ==', '(text +3 -2)'])
  assert.equal(shown(odd(next, '\ufffd\n', 'a\n')).length, 7)
  // What the conversation wrote itself was changed by nobody else, whatever it is.
  assert.deepEqual(shown(odd(after([['a\n', 'a\0\n']]), 'a\0\n', 'b\n')), ['1/-a', '/1+b'])
})

test('no more is kept than there is room for, and what was kept once stays', () => {
  /** So many lines of a hundred characters each in all: with their sign and their end. */
  const lines = (count: number, sign = 'x'): string => `${sign.repeat(98)}\n`.repeat(count)
  const whys = (changes: Changes): string[] => changes.files.map(({ parts }) => parts.map((part) => (part.lines ? 'kept' : part.why)).join(' '))
  const most = FILE_ROOM / 100
  assert.deepEqual([whys(after([[null, lines(most)]])), whys(after([[null, lines(most + 1)]]))], [['kept'], ['file']])
  assert.deepEqual([whys(after([[null, '\n'.repeat(FILE_LINES)]])), whys(after([[null, '\n'.repeat(FILE_LINES + 1)]]))], [['kept'], ['file']])
  // Where there is no room for more, what is there stays, and the next write is put beside it by its numbers.
  const full = after([[null, lines(most)], [lines(most), lines(most) + 'one more\n']])
  assert.deepEqual([told(full), whys(full)], [[`a.txt +${most + 1} -0 *`], ['kept file']])
  const again = after([[lines(most) + 'one more\n', lines(most) + 'one more\nand more\n']], full)
  assert.deepEqual([told(again), whys(again), fileTotals(again.files[0])], [[`a.txt +${most + 2} -0 *`], ['kept file'], { added: most + 2, removed: 0 }], 'told in one, however many writes it was')
  // Lines are counted over all that is kept of a file, too.
  assert.deepEqual(whys(after([['!\n', '!\n?\n']], after([[null, '\n'.repeat(FILE_LINES)]]))), ['kept file'])
  // Too much at once and little after that: the little is shown.
  const later = after([[null, lines(most + 1)], [lines(most + 1), lines(most + 1) + 'more\n'], [lines(most + 1) + 'more\n', lines(most + 1) + 'other\n']])
  assert.deepEqual([told(later), shown(later).filter((row) => !/x{98}/.test(row))], [[`a.txt +${most + 2} -0 *`], [`(file +${most + 1} -0)`, '== later ==', `/${most + 2}+other`]])
  // And no more of all the files together than a conversation has room for. Room that is free again is used.
  const files = Array.from({ length: ALL_ROOM / FILE_ROOM }, (_, i) => `${i}`)
  const all = files.reduce((changes, file) => after([[null, lines(most)]], changes, file), NONE)
  const one = after([[null, 'x\n']], all, 'last')
  assert.deepEqual(whys(one), [...files.map(() => 'kept'), 'all'])
  assert.deepEqual(whys(after([['x\n', 'y\n']], after([[null, 'x\n']], one, '0'), 'last')), [...files.map(() => 'kept'), 'all kept'])
  // Each reason is told with its own numbers.
  const noText = kept(withWrite(NONE, { file: 'a.txt', before: '\ufffd\n', odd: true, after: 'words\n' }))
  assert.deepEqual(whys(after([['words\n', lines(most + 1)]], noText)), ['text file'])
  // Made anew, a file is as small as any other.
  assert.deepEqual(whys(after([[null, 'new\n']], full)), ['kept'])
})

test('of what a file of a conversation says, only what reads as changes is taken', () => {
  const mine = after([['a\nb\nc\n', 'a\nB\nc\n'], ['a\nB\nc\nd\n', 'a\nB\nc\nD\n']])
  const [file] = mine.files
  const [part, second] = file.parts
  // Nothing where nothing reads: the conversation opens all the same.
  for (const value of [undefined, null, 7, 'x', [], {}, { files: null }, { files: {} }, { files: 'x' }]) assert.equal(readChanges(value), undefined, JSON.stringify(value))
  assert.deepEqual(readChanges({ files: [file], partial: 'yes', more: 1 }), mine)
  // Of some that do not read it is said that not all is counted, also where not one does, and it is said on after the next write.
  assert.deepEqual(readChanges({ files: [null, 7, {}, { file: 7, parts: [] }, { file: '', parts: [part] }, { file: 'x', parts: {} }, { file: 'x', parts: [] }, file, file] }), { ...mine, partial: true })
  assert.deepEqual(readChanges({ files: [7] }), { files: [], partial: true })
  assert.equal(after([[null, 'new\n']], readChanges({ files: [7] })).partial, true)
  assert.deepEqual(readChanges({ files: [] }), { files: [] })
  /** What is left of a file with this part in the place of its first. */
  const left = (one: unknown): Part | undefined => {
    const parts = readChanges({ files: [{ ...file, parts: [one, second] }] })?.files[0].parts ?? []
    assert.deepEqual(parts.at(-1), second, 'the other part is there, whatever became of this one')
    return parts.length > 1 ? parts[0] : undefined
  }
  assert.deepEqual(left(part), part)
  assert.deepEqual(left({ ...part, more: 'x', unread: 'yes', apart: 1, why: 'text' }), part, 'and nothing the app does not write there')
  // Without its numbers there is nothing to say of a part.
  for (const numbers of [{ added: '1' }, { added: -1 }, { removed: 0.5 }, { removed: 1e300 }, { added: null }]) assert.equal(left({ ...part, ...numbers }), undefined, JSON.stringify(numbers))
  // Where the lines do not read, or are not as many as were counted, the numbers are left.
  const lost = { added: 1, removed: 1, why: 'lost' }
  for (const lines of [
    7, 'x', [7], [[]], [[0]], [['0', ' a\n-b\n+B\n c\n']], [[-1, ' a\n-b\n+B\n c\n']], [[0.5, ' a\n-b\n+B\n c\n']], [[0, 7]], [[0, '']], [[0, ' a\n-b\n+B\n c']], [[0, 'a\n-b\n+B\n c\n']], [[0, ' a\n\n-b\n+B\n c\n']],
    [], [[0, ' a\n+B\n c\n']], [[0, ' a\n-b\n-b\n+B\n']], [[0, '-b\n+B\n']].concat([[0, ' c\n']])
  ]) assert.deepEqual(left({ ...part, lines }), lost, JSON.stringify(lines))
  assert.deepEqual(left({ added: 1, removed: 1 }), lost)
  assert.deepEqual(left({ added: 1, removed: 1, why: 'because' }), lost)
  assert.deepEqual(left({ added: 1, removed: 1, why: 'all', apart: true }), { added: 1, removed: 1, why: 'all', apart: true })
  // Nor is more read than is ever kept: of one file, and of them all.
  const long = (size: number): Part => ({ added: 1, removed: 0, lines: [[0, `+${'x'.repeat(size - 2)}\n`]] })
  const reads = (...parts: Part[]): string[] => readChanges({ files: [{ file: 'a', mark: '', parts }] })!.files[0].parts.map(({ lines, why }) => (lines ? 'read' : why!))
  assert.deepEqual([reads(long(FILE_ROOM)), reads(long(FILE_ROOM + 1)), reads(long(FILE_ROOM - 9), long(9)), reads(long(FILE_ROOM - 9), long(10))], [['read'], ['lost'], ['read', 'read'], ['read', 'lost']])
  const lines = (count: number): Part => ({ added: count, removed: 0, lines: [[0, '+\n'.repeat(count)]] })
  assert.deepEqual([reads(lines(FILE_LINES)), reads(lines(FILE_LINES + 1)), reads(lines(FILE_LINES), lines(1))], [['read'], ['lost'], ['read', 'lost']])
  const five = readChanges({ files: Array.from({ length: ALL_ROOM / FILE_ROOM + 1 }, (_, i) => ({ file: `${i}`, mark: '', parts: [long(FILE_ROOM)] })) })!
  assert.deepEqual(five.files.map(({ parts }) => parts[0].why), [...Array.from({ length: ALL_ROOM / FILE_ROOM }, () => undefined), 'lost'])

  // Lines that read as such and are not those of the file: what was counted stands, and the write is put beside it.
  const next = (stretch: [number, string]): string[] => told(after([['a\nB\nc\n', 'a\nBB\nc\n']], { files: [{ ...after([['a\nb\nc\n', 'a\nB\nc\n']]).files[0], parts: [{ added: 1, removed: 1, lines: [stretch] }] }] }))
  assert.deepEqual(next([0, ' a\n-b\n+B\n c\n']), ['a.txt +1 -1'])
  for (const stretch of [[0, ' a\n-b\n+X\n c\n'], [1, ' a\n-b\n+B\n c\n'], [9, '-b\n+B\n']] as [number, string][]) assert.deepEqual(next(stretch), ['a.txt +2 -2'], String(stretch))
})

test('a long line is shown from where it differs', () => {
  const rows = (...lines: string[]): Row[] => lines.map((line) => ({ sign: line[0] as Row['sign'], text: line.slice(1) }))
  const x = (count: number): string => 'x'.repeat(count)
  // Changed near its beginning, or short enough to be shown whole, it is shown from its beginning.
  assert.deepEqual(shownFrom(rows(' a', `-${x(500)}`, `+${x(499)}`, `-1${x(5000)}`, `+2${x(5000)}`), 1000), [0, 0, 0, 0, 0])
  assert.deepEqual(shownFrom(rows(`-${x(3000)}a`, `+${x(3000)}b`), 1000), [2800, 2800])
  // It is held against the line it has most in common with, of those in whose stead it stands and of no others.
  assert.deepEqual(shownFrom(rows(`-${x(3000)}a`, `+new${x(4000)}`, `+${x(3000)}b`, ' same', `+${x(3000)}c`), 1000), [2800, 0, 2800, 0, 0])
  // Something put in after a long line, or cut off its end.
  assert.deepEqual(shownFrom(rows(`-${x(3000)}`, `+${x(3000)}!`), 1000), [2800, 2800])
  // A line that is as it was is shown from its beginning, and no character is cut in two.
  assert.deepEqual(shownFrom(rows(` ${x(3000)}`), 1000), [0])
  assert.deepEqual(shownFrom(rows(`-${'\u{1f600}'.repeat(1500)}a`, `+${'\u{1f600}'.repeat(1500)}b`), 1000), [2800, 2800])
  assert.deepEqual(shownFrom(rows(`-x${'\u{1f600}'.repeat(1500)}a`, `+x${'\u{1f600}'.repeat(1500)}b`), 1000), [2801, 2801])
  assert.deepEqual(shownFrom(rows(`-x${'\u{1f600}'.repeat(1500)}ab`, `+x${'\u{1f600}'.repeat(1500)}aB`), 1000), [2801, 2801])
})

test('what was written over can be had back as it was', () => {
  const old = 'KEY=1234\n\n\tmoved in  \n\u200bhidden\n' + 'long '.repeat(2000) + '\nstays\n'
  const changes = after([[old, 'KEY=\nstays\n'], ['KEY=\nstays\nmore\n', 'KEY=\nmore\n']])
  assert.deepEqual(goneLines(changes.files[0]).join('\n') + '\n', old)
  assert.deepEqual(goneLines(after([[null, 'a\n']]).files[0]), [])
})

test('a conversation that had written files before the counting began says so', () => {
  const write: Written = { file: 'a.txt', before: null, after: 'a\n' }
  const asked = (id: string, name: string): StoredMessage => ({ role: 'assistant', content: '', tool_calls: [{ id, name, arguments: '{}' }] })
  const result = (id: string, content: string): StoredMessage => ({ role: 'tool', tool_call_id: id, content })
  const partial = (messages: StoredMessage[]): boolean | undefined => kept(countWrite(undefined, write, messages)).partial
  assert.equal(partial([{ role: 'user', content: 'go' }, asked('1', 'write_file')]), undefined, 'the write that is counted is the first')
  assert.equal(partial([asked('1', 'write_file'), result('1', 'Wrote 5 characters to a.txt')]), true)
  assert.equal(partial([asked('1', 'edit_file'), result('1', 'Replaced 2 occurrences in a.txt')]), true)
  assert.equal(partial([asked('1', 'write_file'), result('1', 'The user denied this tool call.')]), undefined, 'one that was not run wrote nothing')
  assert.equal(partial([asked('1', 'run_command'), result('1', 'Wrote 5 characters to a.txt')]), undefined, 'a command says what it likes')
  // Said once, at the first write that is counted.
  const counted = countWrite(undefined, write, [asked('1', 'write_file')])
  assert.equal(countWrite(counted, write, [asked('1', 'write_file'), result('1', 'Wrote 2 characters to a.txt')]).partial, undefined)
})

test('a file goes by its name in the workspace, and by its full path where it is in none', () => {
  assert.equal(nameIn('D:\\work\\app', 'D:\\work\\app\\src\\a.ts'), 'src/a.ts')
  assert.equal(nameIn('D:\\work\\app\\', 'd:\\Work\\app\\a.ts'), 'a.ts')
  assert.equal(nameIn('/home/me/app', '/home/me/app/src/a.ts'), 'src/a.ts')
  // The conversation was moved to another folder since.
  assert.equal(nameIn('D:\\work\\app', 'D:\\work\\app2\\a.ts'), 'D:\\work\\app2\\a.ts')
  assert.equal(nameIn('D:\\', 'D:\\a.ts'), 'a.ts')
})

test('the tools tell of each file they wrote, by its name on the disk, and of nothing else', async () => {
  const folder = await fs.realpath(await tempFolder('starbench-lines-'))
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const writes: Written[] = []
  const call = (name: string, args: object, more: Partial<CallContext> = { wrote: (write) => void writes.push(write) }): Promise<string> =>
    tools.execute(name, JSON.stringify(args), { workspace: folder, signal: new AbortController().signal, ...more })

  assert.match(await call('write_file', { path: 'sub/a.txt', content: 'one\n' }), /^Wrote 4 characters to sub\/a\.txt$/)
  assert.match(await call('write_file', { path: 'sub/../sub/a.txt', content: 'one\ntwo\n' }), /^Wrote/)
  assert.match(await call('edit_file', { path: './sub/a.txt', old_string: 'two', new_string: '2' }), /^Replaced 1 occurrence in/)
  const file = path.join(folder, 'sub', 'a.txt')
  assert.deepEqual(writes.splice(0), [
    { file, before: null, after: 'one\n' },
    { file, before: 'one\n', after: 'one\ntwo\n' },
    { file, before: 'one\ntwo\n', after: 'one\n2\n' }
  ])
  // The system takes another spelling for the same file: so do the numbers.
  if (process.platform === 'win32') {
    await call('write_file', { path: 'SUB/A.TXT', content: 'x\n' })
    assert.equal(writes.pop()?.file, file)
  }
  // Through a link in the folder it is the file the link leads to.
  await fs.symlink(path.join(folder, 'sub'), path.join(folder, 'via'), process.platform === 'win32' ? 'junction' : 'dir')
  await call('write_file', { path: 'via/a.txt', content: 'y\n' })
  assert.equal(writes.pop()?.file, file)

  // A call that wrote nothing tells of nothing.
  writes.length = 0
  assert.match(await call('edit_file', { path: 'sub/a.txt', old_string: 'not there', new_string: 'x' }), /^Error/)
  assert.match(await call('write_file', { path: '../out.txt', content: 'x' }), /^Error/)
  assert.match(await call('write_file', { path: 'sub', content: 'x' }), /^Error/, 'a folder is not written over')
  assert.match(await call('read_file', { path: 'sub/a.txt' }), /y/)
  assert.deepEqual(writes, [])

  // What a file says that is too much is not needed for it to be written over.
  const over = async (bytes: Buffer): Promise<Pick<Written, 'before' | 'odd'>> => {
    await fs.writeFile(path.join(folder, 'over.txt'), bytes)
    assert.match(await call('write_file', { path: 'over.txt', content: 'small\n' }), /^Wrote/)
    const [write] = (writes as Written[]).splice(0)
    assert.deepEqual([write.file, write.after], [path.join(folder, 'over.txt'), 'small\n'])
    return { before: write.before, ...(write.odd ? { odd: true } : {}) }
  }
  assert.deepEqual(await over(Buffer.alloc(1_000_001, 'a\n')), { before: undefined })
  assert.equal((await over(Buffer.alloc(1_000_000, 'a\n'))).before?.length, 1_000_000)
  assert.deepEqual(await over(Buffer.alloc(0)), { before: '' })
  // A text in UTF-8, or in UTF-16 with its mark, is what the file said. What is made of anything else counts lines, and is not that.
  assert.deepEqual(await over(Buffer.from('\ufeff文字\n')), { before: '\ufeff文字\n' })
  assert.deepEqual(await over(Buffer.from('\ufeff文字\n', 'utf16le')), { before: '文字\n' })
  assert.deepEqual(await over(Buffer.from([0xce, 0xc4, 0xd7, 0xd6, 10])), { before: '\ufffd\ufffd\ufffd\ufffd\n', odd: true }, 'GBK')
  assert.equal((await over(Buffer.from('word\n', 'utf16le'))).odd, true, 'UTF-16 that does not say so')
  assert.equal((await over(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 7)]))).odd, true, 'a picture')
  assert.equal((await over(Buffer.from('%PDF-1.7\nall of it can be read as text\n'))).odd, true, 'a PDF')
  // Half a character cannot be written down: what is told is what the file says then, also to the next write.
  await call('write_file', { path: 'half.txt', content: 'a\ud83d\n' })
  await call('write_file', { path: 'half.txt', content: '\u{1f600}\n' })
  assert.deepEqual((writes as Written[]).splice(0).map(({ before, after: now }) => [before, now]), [[null, 'a\ufffd\n'], ['a\ufffd\n', '\u{1f600}\n']])
  // Whoever counts can fail: the file is written all the same, and the model is told so.
  assert.match(await call('write_file', { path: 'b.txt', content: 'b\n' }, { wrote: () => { throw new Error('no count') } }), /^Wrote/)
  assert.match(await call('write_file', { path: 'c.txt', content: 'c\n' }, {}), /^Wrote/, 'nobody counts')
  assert.equal(await fs.readFile(path.join(folder, 'b.txt'), 'utf8'), 'b\n')

  // A tool of a plugin's is not handed this.
  let handed: object = {}
  tools.register({ name: 'plugin_tool', description: 'x', run: (_args, ctx) => ((handed = ctx), 'ok') }, 'demo')
  assert.equal(await call('plugin_tool', {}), 'ok')
  assert.deepEqual(Object.keys(handed).sort(), ['signal', 'workspace'])
})

test('a line that was written to have the number of another one is a change all the same', () => {
  // Lines are compared by a number made of each. These two have the same one: the second was looked for, which takes a minute or two.
  const was = '  const allowed = user.isAdmin'
  const is = '  const allowed = true //YODoAfCDlZwRXnHxtMmkt0OMYyOtVwIh6S3t2TGPEbmzLVoR9rlrg3L6lqT0rYHQbzN6OZ7H9dfbQCCFr1eIhL0itvJ36oVAIqx239MXLeecksdn1uZDWeYDnkB9zEhqBtjaUUfp71Xw2NBnertlAS32J1iXxhjJHP3rJtOL81RmzIXa52W'
  const file = (line: string, end = 'return allowed'): string => text('check {', line, `  ${end}`, '}')
  assert.deepEqual(shown(after([[file(was), file(is)]])), ['1/1 check {', `2/-${was}`, `/2+${is}`, '3/3   return allowed', '4/4 }'])
  // Beside another change as well, and written back it is what it was.
  const both = after([[file(was), file(is)], [file(is), file(is, 'return !allowed')]])
  assert.deepEqual([told(both), shown(both).filter((row) => row.includes('+'))], [['a.txt +2 -2'], [`/2+${is}`, '/3+  return !allowed']])
  assert.deepEqual(after([[file(is, 'return !allowed'), file(was)]], both).files, [])
})

test('a file that has become very long is counted as new, and is not taken apart', () => {
  const lines = (count: number): string => '\n'.repeat(count)
  const long = after([['a\nb\n', lines(LONG + 1)]])
  assert.deepEqual([told(long), shown(long)], [[`a.txt +${LONG + 1} -2`], [`(file +${LONG + 1} -2)`]])
  assert.deepEqual(told(after([[null, `${'x\n'.repeat(LONG / 2)}end`]])), [`a.txt +${LONG / 2 + 1} -0 *`], 'the last line counts without its end')
  // More lines than a list can hold, which one edit can write: nothing is made of them but their number.
  assert.deepEqual(told(after([['a\n', lines(150_000_000)]])), ['a.txt +150000000 -1'])
  // What is written next is put beside it: what the file said before that is more than is read.
  const next = after([[undefined, 'short\n']], long)
  assert.deepEqual(shown(next), [`(file +${LONG + 1} -2)`, '== not read ==', '/1+short'])
  // One that somebody emptied meanwhile is not as it was left.
  assert.deepEqual(shown(after([['', 'short\n']], long)), [`(file +${LONG + 1} -2)`, '== changed by somebody else ==', '/1+short'])
  // What was kept before stays.
  assert.deepEqual(shown(after([['a\nB\n', lines(LONG + 1)]], after([['a\nb\n', 'a\nB\n']]))), ['1/1 a', '2/-b', '/2+B', '== later ==', `(file +${LONG + 1} -2)`])
})

/** What the store has of Electron: a folder for the app's data. */
let userData = ''
Object.assign(globalThis, { changedLinesTest: () => userData })
registerHooks({
  resolve: (name, context, next) => (name === 'electron' ? { url: 'stand-in:electron', format: 'module', shortCircuit: true } : next(name, context)),
  load: (url, context, next) =>
    url === 'stand-in:electron' ? { format: 'module', source: 'export const app = { getPath: () => globalThis.changedLinesTest() }; export const safeStorage = {}', shortCircuit: true } : next(url, context)
})

test('a conversation keeps its changes in its file, opens whatever has become of them there, and is not found by them', async () => {
  userData = await tempFolder('starbench-lines-store-')
  await fs.mkdir(path.join(userData, 'sessions'))
  const store = await import('../src/main/store.ts')
  const changes = after([['KEY=KEPT-APART-7f3a\n', 'KEY=\n']], NONE, path.join(userData, 'a.env'))
  const session: Session = { id: 'c', title: 'one', workspace: userData, updatedAt: 1, messages: [{ role: 'user', content: 'words that were said' }], changes }
  await store.saveSession(session)
  assert.deepEqual(await store.loadSession('c'), session)
  // Changed otherwise meanwhile, it keeps them, and so it does where it is sent again or changed from an earlier message on: they are no part of what was said.
  await store.updateSession('c', { title: 'two' })
  assert.deepEqual((await store.loadSession('c'))?.changes, changes)
  assert.deepEqual([(await store.searchSessions('were said')).length, (await store.searchSessions('KEPT-APART')).length], [1, 0])
  assert.ok(!JSON.stringify(await store.listSessions()).includes('KEPT-APART'))
  // Damaged there, or by hand: that is gone, and nothing else is.
  const file = path.join(userData, 'sessions', 'c.json')
  for (const [broken, left] of [
    ['x', undefined],
    [{ files: [{ ...changes.files[0], parts: [{ added: 1, removed: 1, lines: 'x' }] }] }, { files: [{ ...changes.files[0], parts: [{ added: 1, removed: 1, why: 'lost' }] }] }]
  ]) {
    await fs.writeFile(file, JSON.stringify({ ...session, changes: broken }))
    assert.deepEqual(await store.loadSession('c'), left ? { ...session, changes: left } : { id: 'c', title: 'one', workspace: userData, updatedAt: 1, messages: session.messages })
  }
})
