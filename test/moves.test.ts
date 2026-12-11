// A conversation moved into another workspace: how its moves are kept, and what the model is told of them.
// Run with: node --test test/moves.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MOVED_OPEN, MOVES_KEPT, movedNote, movedSummaryNote, readMoves, withMove, withMoveNotes } from '../src/main/moves.ts'
import type { ChatMessage, SessionMove } from '../src/shared/types.ts'

/** Two spellings of one folder, as on Windows. */
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

test('a move is kept with where it came from and when', () => {
  assert.deepEqual(withMove(undefined, 'D:\\A', 'D:\\B', 100, 50, same), [{ from: 'D:\\A', to: 'D:\\B', at: 100 }])
  // Into the folder it is in: no move.
  assert.deepEqual(withMove(undefined, 'D:\\A', 'd:\\a', 100, 50, same), [])
})

test('moves with nothing said in between are one, and a move back takes the move away', () => {
  const first = withMove(undefined, 'D:\\A', 'D:\\B', 100, 50, same)
  // Moved on before a word was said in B: from A to C, B is of no account.
  assert.deepEqual(withMove(first, 'D:\\B', 'D:\\C', 120, 50, same), [{ from: 'D:\\A', to: 'D:\\C', at: 120 }])
  // Moved back to A before a word was said in B (the 撤销 of the notice): no move at all.
  assert.deepEqual(withMove(first, 'D:\\B', 'd:\\a', 120, 50, same), [])
  // After a turn in B, the next move is one of its own, a move back among them: what was said in B was said there.
  assert.deepEqual(withMove(first, 'D:\\B', 'D:\\C', 300, 200, same), [...first, { from: 'D:\\B', to: 'D:\\C', at: 300 }])
  assert.deepEqual(withMove(first, 'D:\\B', 'D:\\A', 300, 200, same), [...first, { from: 'D:\\B', to: 'D:\\A', at: 300 }])
})

test('only the latest moves are kept', () => {
  let moves: SessionMove[] = []
  // A turn between every two moves, so that none of them is one with the next.
  for (let i = 0; i < MOVES_KEPT + 5; i++) moves = withMove(moves, `D:\\${i}`, `D:\\${i + 1}`, 1000 + i * 10, 1000 + i * 10 - 5, same)
  assert.equal(moves.length, MOVES_KEPT)
  assert.equal(moves[0].from, 'D:\\5')
  assert.equal(moves.at(-1)?.to, `D:\\${MOVES_KEPT + 5}`)
})

test('the model is told the folders a moved conversation went through, and nothing where it never moved', () => {
  assert.equal(movedNote(undefined), undefined)
  assert.equal(movedNote([]), undefined)
  const note = movedNote([
    { from: 'D:\\A', to: 'D:\\B', at: 1 },
    { from: 'D:\\B', to: 'D:\\C', at: 2 }
  ])
  assert.ok(note)
  assert.ok(note.includes('"D:\\A" -> "D:\\B" -> "D:\\C"'), note)
  assert.match(note, /workspace root/)
  assert.match(note, /cannot reach/)
  // A file of the same name in the new folder is another file, not the earlier one changed (a real DeepSeek took it for that on 2026-11-27).
  assert.match(note, /another file, in another folder: not the earlier one changed/)
})

test('the model that writes the summary of a moved conversation is told of the moves as well', () => {
  assert.equal(movedSummaryNote(undefined), undefined)
  assert.equal(movedSummaryNote([]), undefined)
  const note = movedSummaryNote([{ from: 'D:\\A', to: 'D:\\B', at: 1 }])
  assert.ok(note)
  assert.ok(note.includes('"D:\\A" -> "D:\\B"'), note)
  assert.match(note, /a file of the same name there is another file/)
  assert.match(note, /Say in the summary that the conversation was moved/)
})

test('the first message the user wrote after a move is sent with a word of the app in front of it, and nothing kept is changed', () => {
  const conversation: ChatMessage[] = [
    { role: 'user', content: 'read notes.txt', at: 100 },
    { role: 'assistant', content: 'It says MANGO-11.', at: 110 },
    { role: 'user', content: 'read it again', at: 300 },
    { role: 'assistant', content: 'KIWI-22.', at: 310 },
    { role: 'user', content: 'and once more', at: 500 },
    { role: 'assistant', content: 'ok', at: 510 },
    // From a build of before messages were timed: nothing is told in front of it.
    { role: 'user', content: 'untimed' }
  ]
  const before = structuredClone(conversation)
  const moves: SessionMove[] = [
    { from: 'D:\\B', to: 'D:\\C', at: 400 },
    { from: 'D:\\A', to: 'D:\\B', at: 200 }
  ]
  const sent = withMoveNotes(conversation, moves)
  const said = sent.map((m) => (m.role === 'user' ? m.content : ''))
  assert.equal(said[0], 'read notes.txt', 'nothing in front of what came before the first move')
  assert.ok(said[2].startsWith(`${MOVED_OPEN}\nJust before this message, the user moved this conversation from one folder to another: "D:\\A" -> "D:\\B". It works in "D:\\B" from here on.`), said[2])
  assert.ok(said[2].endsWith('</conversation-moved>\n\nread it again'), said[2])
  assert.ok(said[4].includes('"D:\\B" -> "D:\\C"') && said[4].endsWith('\n\nand once more'), said[4])
  assert.equal(said[6], 'untimed')
  assert.match(said[2], /another file, in another folder: not the earlier one changed/)
  assert.deepEqual(conversation, before, 'what is kept is not changed')
  assert.equal(sent[1], conversation[1], 'what has nothing in front of it is the message itself')
  // Two moves before one message, with something else done in between that was no message of the user's: told together.
  const together = withMoveNotes(conversation, [
    { from: 'D:\\A', to: 'D:\\B', at: 200 },
    { from: 'D:\\B', to: 'D:\\C', at: 250 }
  ])
  assert.ok((together[2] as { content: string }).content.includes('"D:\\A" -> "D:\\B" -> "D:\\C". It works in "D:\\C"'))
  // Without moves, the conversation as it is.
  assert.deepEqual(withMoveNotes(conversation, undefined), conversation)
  assert.deepEqual(withMoveNotes(conversation, []), conversation)
})

test('moves are read from a session file as far as they make sense', () => {
  assert.deepEqual(
    readMoves([{ from: 'D:\\A', to: 'D:\\B', at: 5 }, { from: '', to: 'D:\\B', at: 1 }, { from: 'D:\\A', to: 'D:\\B' }, null, 'D:\\A', { from: 'D:\\A', to: 'D:\\B', at: Infinity }, { from: 'D:\\A', to: 7, at: 3 }]),
    [{ from: 'D:\\A', to: 'D:\\B', at: 5 }]
  )
  for (const odd of [undefined, null, 'D:\\A', 5, {}]) assert.deepEqual(readMoves(odd), [], String(odd))
  const many = Array.from({ length: MOVES_KEPT + 2 }, (_, i) => ({ from: `D:\\${i}`, to: `D:\\${i + 1}`, at: i + 1 }))
  assert.equal(readMoves(many).length, MOVES_KEPT)
})
