import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { cutItems, itemsFromSession } from '../src/renderer/src/items.ts'
import { viewsReducer } from '../src/renderer/src/views.ts'
import type { Views } from '../src/renderer/src/views.ts'
import { againIndex, readAgain, takeBackTo } from '../src/shared/again.ts'
import type { TurnFailure } from '../src/shared/failures.ts'
import type { Session, StoredMessage } from '../src/shared/types.ts'
import type { MergeRecord } from '../src/shared/worktree.ts'

const said = (content: string, at: number): StoredMessage => ({ role: 'user', memoryContext: 'none', content, at }) as StoredMessage
const answered = (content: string, at: number): StoredMessage => ({ role: 'assistant', content, at }) as StoredMessage
const summary = (at: number): StoredMessage => ({ role: 'compaction', at, before: 9000, after: 900, summary: { text: 'so far', sent: 'so far', covers: 4, said: 1, files: 0 } })
const cleared = (at: number): StoredMessage => ({ role: 'compaction', at, before: 9000, after: 7000, cleared: 2 })
const plugin = (content: string, at: number): StoredMessage => ({ role: 'plugin', plugin: 'bot', name: 'Bot', content, at })
const failure = (turn: number, at: number): TurnFailure => ({ turn, at, message: `failed in turn ${turn}` }) as TurnFailure
const merge = (turn: number, at: number): MergeRecord => ({ id: `m${turn}`, at, turn }) as unknown as MergeRecord

test('what the page sends for a message to go again is checked: a turn counted from 1, and the words it shows', () => {
  assert.equal(readAgain(undefined), undefined)
  assert.equal(readAgain(null), undefined)
  assert.deepEqual(readAgain({ turn: 2, said: 'hello', extra: 1 }), { turn: 2, said: 'hello' })
  for (const odd of [{ turn: 0, said: 'x' }, { turn: 1.5, said: 'x' }, { turn: '1', said: 'x' }, { turn: 1 }, { turn: 1, said: 3 }, 'again', 7]) {
    assert.throws(() => readAgain(odd), Error, JSON.stringify(odd))
  }
})

test('a message goes again only as the page showed it, and not from above a summary', () => {
  const messages = [said('one', 1), answered('a1', 2), plugin('hi', 3), said('two', 4), answered('a2', 5), summary(6), said('three', 7), answered('a3', 8)]
  assert.equal(againIndex(messages, { turn: 3, said: 'three' }), 6)
  assert.equal(againIndex(messages, { turn: 3, said: 'three, changed since' }), 'gone')
  assert.equal(againIndex(messages, { turn: 4, said: 'three' }), 'gone')
  assert.equal(againIndex(messages, { turn: 1, said: 'one' }), 'summed-up')
  assert.equal(againIndex(messages, { turn: 2, said: 'two' }), 'summed-up')
  // Tool results cleared to make room are no summary: what stands above such a mark can go again.
  const lighter = [said('one', 1), answered('a1', 2), cleared(3), said('two', 4)]
  assert.equal(againIndex(lighter, { turn: 1, said: 'one' }), 0)
})

test('the conversation is taken back to before that message: the turns after it go with their errors, and merges stay', () => {
  const session: Pick<Session, 'messages' | 'failures' | 'merges'> = {
    messages: [said('one', 1), answered('a1', 2), said('two', 3), answered('a2', 4), plugin('hi', 5), said('three', 6), answered('a3', 7)],
    failures: [failure(1, 2), failure(2, 4), failure(3, 7)],
    merges: [merge(1, 2), merge(2, 4), merge(3, 7)]
  }
  const message = takeBackTo(session, 2)
  assert.equal(message.role === 'user' && message.content, 'two')
  assert.deepEqual(session.messages, [said('one', 1), answered('a1', 2)])
  assert.deepEqual(session.failures?.map((f) => f.turn), [1])
  // Made all the same: still in the record, now at the end of the turn before, where the conversation goes on.
  assert.deepEqual(session.merges?.map((m) => [m.id, m.turn]), [['m1', 1], ['m2', 1], ['m3', 1]])

  const first: Pick<Session, 'messages' | 'failures' | 'merges'> = { messages: [said('one', 1), answered('a1', 2)], failures: [failure(1, 2)], merges: [merge(1, 2)] }
  takeBackTo(first, 0)
  assert.deepEqual(first.messages, [])
  assert.equal('failures' in first, false)
  assert.deepEqual(first.merges?.map((m) => m.turn), [0])

  assert.throws(() => takeBackTo({ messages: [said('one', 1), answered('a1', 2)] }, 1), Error)
})

test('the page takes its conversation back as the main process does, and counts turns as it does', () => {
  const session = {
    messages: [said('one', 1), answered('a1', 2), said('two', 3), answered('a2', 4), said('three', 5), answered('a3', 6)],
    merges: [merge(2, 4)],
    failures: [failure(3, 6)]
  }
  const items = itemsFromSession(session)
  const cut = cutItems(items, 2)
  assert.deepEqual(
    cut.map((item) => item.kind),
    ['user', 'assistant', 'merge'],
    'the merge of a turn that went stays, after what is left'
  )
  assert.deepEqual(cutItems(items, 9), items, 'a turn the page does not have changes nothing')

  // The turn the page counts for a message is the one the main process finds it by.
  let turn = 0
  for (const item of items) {
    if (item.kind !== 'user') continue
    turn++
    assert.equal(againIndex(session.messages, { turn, said: item.text }), session.messages.findIndex((m) => m.role === 'user' && m.content === item.text))
  }

  const views: Views = viewsReducer({}, { type: 'opened', id: 's1', items, stats: null, running: false })
  const after = viewsReducer(views, { type: 'cut', key: 's1', turn: 3 })
  assert.deepEqual(after.s1.items.map((item) => item.kind), ['user', 'assistant', 'user', 'assistant', 'merge'])
  assert.equal(viewsReducer(views, { type: 'cut', key: 'other', turn: 1 }), views)
})

test('a message of the person keeps its place in the transcript by its turn, so a summary put in above it does not draw it anew', async () => {
  // Drawn anew, the box a message is being changed in would lose what was written there, and 发送 would send the old words.
  const app = await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8')
  assert.match(app, /<Fragment key=\{item\.kind === 'user' \? `turn-\$\{turnAt\[index\]\}` : index\}>/)
  // The turns it goes by are those the main process counts: one for each message of the person, from 1.
  const items = itemsFromSession({ id: 's', title: 't', workspace: 'w', updatedAt: 0, messages: [said('one', 1), answered('a', 2), said('two', 3), answered('b', 4)] } as unknown as Session)
  let counted = 0
  assert.deepEqual(items.map((item) => (item.kind === 'user' ? ++counted : 0)).filter(Boolean), [1, 2])
})
