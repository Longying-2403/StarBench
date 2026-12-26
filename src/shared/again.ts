// 重新发送 and 修改, the buttons under a message of the person's: the conversation goes back to
// that message, which is sent once more, as it was or as changed. What came after it goes from
// the conversation: the answers, the later messages, what plugins wrote meanwhile, and the errors
// those turns ended in. What the turns did stays done: files they changed, commits and merges of
// a worktree. A merge also stays in the conversation's record, which can take it back.

import type { Session, StoredMessage } from './types.ts'

type PersonMessage = Extract<StoredMessage, { role: 'user' }>

/**
 * Which message the page means: the person's message of turn `turn` (counted from 1, as turns
 * are), which it shows as `said`. The page names it by its place and its words, not by its time:
 * the time the page has of a message it sent is the page's own, not the one kept in the file.
 */
export interface Again {
  turn: number
  said: string
}

/** What arrives from the page, checked: an `Again`, nothing, or an error for anything else. */
export function readAgain(value: unknown): Again | undefined {
  if (value === undefined || value === null) return undefined
  const { turn, said } = typeof value === 'object' ? (value as { turn?: unknown; said?: unknown }) : {}
  if (typeof turn !== 'number' || !Number.isSafeInteger(turn) || turn < 1 || typeof said !== 'string') {
    throw new Error('A message is sent again by its turn and its words.')
  }
  return { turn, said }
}

/**
 * Where that message stands among the messages; or why it cannot be sent again: it is not there
 * as the page showed it (`gone`: changed, or deleted, or the conversation is another by now), or
 * it stands above a summary (`summed-up`), which would have to go with it, and with the summary
 * what the model is told of everything before it.
 */
export function againIndex(messages: readonly StoredMessage[], again: Again): number | 'gone' | 'summed-up' {
  let turns = 0
  const index = messages.findIndex((message) => message.role === 'user' && ++turns === again.turn)
  const message = messages[index]
  if (message?.role !== 'user' || message.content !== again.said) return 'gone'
  const summary = messages.findLastIndex((m) => m.role === 'compaction' && m.summary !== undefined)
  return index < summary ? 'summed-up' : index
}

/**
 * Takes the conversation back to just before the person's message at `index`, and gives that
 * message back: it and everything after it are out of `messages`, and so are the errors of the
 * turns that went; a merge made in one of them stays in the record, at the end of the turn before.
 */
export function takeBackTo(session: Pick<Session, 'messages' | 'failures' | 'merges'>, index: number): PersonMessage {
  const message = session.messages[index]
  if (message?.role !== 'user') throw new Error('Only a message of the person can be sent again.')
  // The turn of that message, as turns are counted (`turnsOf` in main/index.ts): the person's messages up to it.
  const turn = session.messages.slice(0, index + 1).filter((m) => m.role === 'user').length
  session.messages = session.messages.slice(0, index)
  if (session.failures) {
    const kept = session.failures.filter((failure) => failure.turn < turn)
    if (kept.length) session.failures = kept
    else delete session.failures
  }
  if (session.merges) session.merges = session.merges.map((merge) => (merge.turn >= turn ? { ...merge, turn: turn - 1 } : merge))
  // Pictures that were left out at a point which went with the rest go to the model again: those of
  // the message itself, which are what is asked about, and those of the messages before it.
  const marks = new Set(session.messages.flatMap((m) => (m.role === 'compaction' ? [m.at] : [])))
  for (const kept of [...session.messages, message]) {
    if (kept.role !== 'user') continue
    for (const file of kept.attachments ?? []) if (file.kind === 'image' && file.left !== undefined && !marks.has(file.left)) delete file.left
  }
  return message
}
