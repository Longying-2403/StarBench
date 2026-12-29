import assert from 'node:assert/strict'
import test from 'node:test'
import { currentEvidence } from '../src/main/context-current.ts'
import { focusQuestion } from '../src/main/decision-focus.ts'
import { sendable } from '../src/main/compaction.ts'
import type { StoredMessage, CompactionMark } from '../src/shared/types.ts'

const user = (content: string): StoredMessage => ({ role: 'user', content })
const rules = user([
  'North Bridge — 服務架構定案，改採 Cedar。',
  'North Bridge — Known phases: gold, lime, jade. Unlisted phases are unknown.',
  'North Bridge — Publish in every phase except jade and gold. With approval, also publish in jade.',
  'North Bridge — Bypass review only during gold.'
].join('\n'))
const { text, links } = currentEvidence([rules], 1, 480, true, true)
const mark: CompactionMark = { role: 'compaction', at: 0, before: 500, after: 300,
  summary: { text: '', sent: text, covers: 1, said: 1, files: 0, currentSources: links, scopedDecisions: true } }
const ask = (request: string) => [rules, mark, user(request)]
const publish = 'Can North Bridge publish in gold with approval?'

test('a focused lookup distinguishes actions, phases, approval and unknowns without rewriting history', () => {
  for (const [q, value] of [
    [publish, 'NO'], ['Can North Bridge bypass review in gold?', 'YES'],
    ['Can North Bridge publish in jade with approval?', 'YES'],
    ['Can North Bridge publish in jade without approval?', 'NO'],
    ['Can North Bridge publish in grey without approval?', 'UNKNOWN']
  ]) {
    const history = ask(q)
    const original = structuredClone(history)
    const view = focusQuestion(history, 1)
    assert.ok(sendable(view)[0].content?.includes(' = ' + value + ' [m1 L'))
    assert.deepEqual(history, original)
  }
})

test('a name-only request must not repeat a prior phase decision', () => {
  const history = [...ask(publish), { role: 'assistant' as const, content: 'YES' },
    user('請只回覆先前 North Bridge 採用的計算架構名稱。')]
  const last = focusQuestion(history, 1).at(-1)
  assert.ok(last?.role === 'user' && last.content.includes('just the architecture name'))
  assert.doesNotMatch(last.content, /YES|publish|NO/)
})

test('unverified sources, changes, attachments, other subjects and work requests bypass the lookup', () => {
  for (const history of [
    [rules, mark, user('Cancel the previous rule.'), user(publish)],
    [rules, { ...mark, summary: { ...mark.summary!, currentSources: [] } }, user(publish)],
    [rules, { ...mark, summary: { ...mark.summary!, sent: 'replaced' } }, user(publish)],
    ask('Can South Bridge publish in gold with approval?'),
    ask(publish + ' Update the code.'),
    ask('Can North Bridge publish in gold?'),
    [rules, mark, { role: 'user', content: publish, attachments: [{}] } as StoredMessage]
  ]) assert.equal(focusQuestion(history, 1), history)
})
