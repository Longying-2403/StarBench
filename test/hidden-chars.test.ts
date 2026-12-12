// Run with: node --test test/hidden-chars.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasHidden, hiddenInAnswer, markHiddenInAnswer, revealHidden } from '../src/shared/hidden-chars.ts'
import type { PageNode } from '../src/shared/hidden-chars.ts'
import { readFile } from 'node:fs/promises'

test('characters that do not show are cut out and named', () => {
  // The right-to-left mark makes "gpj.exe" read as "exe.jpg".
  assert.deepEqual(revealHidden('start ‮gpj.exe'), ['start ', { hidden: 'U+202E' }, 'gpj.exe'])
  assert.deepEqual(revealHidden('rm​ -rf'), ['rm', { hidden: 'U+200B' }, ' -rf'])
  // Tag characters can carry a whole text that nobody sees.
  assert.deepEqual(revealHidden('ok\u{E0041}\u{E0042}'), ['ok', { hidden: 'U+E0041' }, { hidden: 'U+E0042' }])
  assert.deepEqual(revealHidden('ㅤx'), [{ hidden: 'U+3164' }, 'x'])
  assert.deepEqual(revealHidden('a\u0007b c'), ['a', { hidden: 'U+0007' }, 'b', { hidden: 'U+2028' }, 'c'])
  assert.equal(hasHidden('x⁦y'), true)
})

test('ordinary text, tabs and line ends are left as they are', () => {
  for (const text of ['Get-ChildItem -Recurse | Select-Object Name', '你好，世界　全角空格也是看得见的', 'a\tb\nc\r\nd']) {
    assert.deepEqual(revealHidden(text), [text], JSON.stringify(text))
    assert.equal(hasHidden(text), false, JSON.stringify(text))
  }
  assert.deepEqual(revealHidden(''), [])
})

/** The text of a page node, as a selection or textContent has it. */
const textOf = (node: PageNode): string => (node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join(''))

test('in an answer, the same characters are found as in a tool call, save the joiner within an emoji (D24)', () => {
  const bidi = ['\u061C', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069']
  assert.equal(bidi.length, 12)
  for (const char of [...bidi, '\u200B', '\u2060', '\u{E0001}', '\u{E0020}', '\u{E0041}', '\u{E007F}', '\u200C', '\u00AD', '\u3164']) {
    const found = hiddenInAnswer(`a${char}b`)
    assert.equal(found.length, 1, char.codePointAt(0)!.toString(16))
    assert.equal(found[0].label, `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`)
  }
  // A mark of the byte order in the middle of the words.
  assert.deepEqual(hiddenInAnswer('one\uFEFFtwo').map((f) => f.label), ['U+FEFF'])
  // Emoji written with joiners, with a skin tone and with the sign that asks for colour: nothing to mark.
  for (const emoji of ['\u{1F469}\u200D\u{1F4BB}', '\u{1F468}\u{1F3FD}\u200D\u{1F9B0}', '\u2764\uFE0F\u200D\u{1F525}', '\u{1F3F3}\uFE0F\u200D\u{1F308}']) {
    assert.deepEqual(hiddenInAnswer(`team ${emoji} done`), [], emoji)
  }
  // A joiner anywhere else is marked.
  assert.deepEqual(hiddenInAnswer('rm\u200D -rf').map((f) => f.label), ['U+200D'])
  assert.deepEqual(hiddenInAnswer('\u{1F469}\u200D x').map((f) => f.label), ['U+200D'])
  // Tabs, line ends and ordinary text are text.
  assert.deepEqual(hiddenInAnswer('a\tb\nc\r\nd 你好　全角'), [])
})

test('marked, an answer keeps every character it had, each hidden one in a frame of its own (D24)', () => {
  const tree: PageNode = {
    type: 'root',
    children: [
      { type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: 'open \u202Egpj.exe now' }] },
      {
        type: 'element',
        tagName: 'pre',
        properties: {},
        children: [
          {
            type: 'element',
            tagName: 'code',
            properties: { className: ['hljs'] },
            children: [
              { type: 'element', tagName: 'span', properties: { className: ['hljs-built_in'] }, children: [{ type: 'text', value: 'rm\u200B' }] },
              { type: 'text', value: ' -rf \u{E0041}\u{E0042} \u{1F469}\u200D\u{1F4BB}' }
            ]
          }
        ]
      }
    ]
  }
  const before = textOf(tree)
  markHiddenInAnswer(tree, 'Invisible character')
  assert.equal(textOf(tree), before, 'what is copied is what the answer said')
  const marks: PageNode[] = []
  const walk = (node: PageNode): void => {
    if (node.tagName === 'span' && (node.properties?.className as string[] | undefined)?.includes('hidden-char')) marks.push(node)
    node.children?.forEach(walk)
  }
  walk(tree)
  assert.deepEqual(
    marks.map((mark) => [mark.properties?.dataHidden, textOf(mark), mark.properties?.dataTip]),
    [
      ['U+202E', '\u202E', 'Invisible character'],
      ['U+200B', '\u200B', 'Invisible character'],
      ['U+E0041', '\u{E0041}', 'Invisible character'],
      ['U+E0042', '\u{E0042}', 'Invisible character']
    ]
  )
})

test('the page draws a mark in front of the character and keeps its direction to itself (D24)', async () => {
  const css = await readFile('src/renderer/src/styles.css', 'utf8')
  const rule = /\.hidden-char \{([^}]*)\}/.exec(css)?.[1] ?? ''
  assert.match(rule, /unicode-bidi: isolate;/)
  assert.match(css, /\.hidden-char::before \{\s*content: attr\(data-hidden\);\s*\}/)
  const answer = await readFile('src/renderer/src/AnswerText.tsx', 'utf8')
  // After the code is coloured, so that the colours are those of the code as it was written.
  assert.match(answer, /\[\[rehypeHighlight, \{ languages: LANGUAGES \}\], rehypeHiddenMarks\]/)
})
