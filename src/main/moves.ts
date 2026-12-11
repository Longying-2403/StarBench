// A conversation moved into another workspace (the sidebar: dragged there, or 移到… in its menu).
// From its next message it works in that folder; what came before names paths of the folder it
// was in then, and the model is told so in its instructions (`movedNote`).
// Nothing in this file depends on Electron.

import type { SessionMove, StoredMessage } from '../shared/types.ts'

/** At most this many moves are kept of a conversation, the latest ones. */
export const MOVES_KEPT = 20

/**
 * The moves of a conversation with one more, from `from` to `to`, made at `at`. Moves with nothing
 * said in between are one: a folder the conversation passed through without a word there is of no
 * account to the model, and a move back to where it was takes the move away (the 撤销 of the
 * notice among them). `lastWorked` is when the conversation was last gone on with (`updatedAt`),
 * which a move does not change; `same` says whether two spellings name one folder (`folderKey`).
 */
export function withMove(
  moves: readonly SessionMove[] | undefined,
  from: string,
  to: string,
  at: number,
  lastWorked: number,
  same: (a: string, b: string) => boolean
): SessionMove[] {
  const kept = [...(moves ?? [])]
  const last = kept.at(-1)
  if (last && last.at >= lastWorked) {
    kept.pop()
    if (same(last.from, to)) return kept
    return [...kept, { from: last.from, to, at }].slice(-MOVES_KEPT)
  }
  if (same(from, to)) return kept
  return [...kept, { from, to, at }].slice(-MOVES_KEPT)
}

/** The moves as a session's file has them, held to what the app writes there: a file can be changed by hand. */
export function readMoves(raw: unknown): SessionMove[] {
  if (!Array.isArray(raw)) return []
  const moves: SessionMove[] = []
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const { from, to, at } = entry as Record<string, unknown>
    if (typeof from !== 'string' || !from.trim() || typeof to !== 'string' || !to.trim()) continue
    if (typeof at !== 'number' || !Number.isFinite(at)) continue
    moves.push({ from, to, at })
  }
  return moves.slice(-MOVES_KEPT)
}

/**
 * What the model is told of the moves of its conversation, beside its other instructions: the
 * folders the earlier messages were written in, in order, and that its tools reach only the one it
 * is in now. Undefined for a conversation that never moved.
 */
export function movedNote(moves: readonly SessionMove[] | undefined): string | undefined {
  if (!moves?.length) return undefined
  return [
    `This conversation was moved by the user from one folder to another while it went on: ${folderPath(moves)}. It works in the last of them now, which is the workspace root.`,
    '- Earlier messages were written in the folder the conversation was in at the time: the paths and files they name are of that folder, which the file tools cannot reach any more.',
    '- A file in the workspace root with the name of one named before is another file, in another folder: not the earlier one changed. Where the two differ, say that they are the files of two folders.',
    '- Do not take an earlier path as it was. Look for the file anew in the workspace root, and say so where something named before is not there.'
  ].join('\n')
}

/**
 * What the model that writes the summary of a moved conversation is told beside its instructions
 * (compaction.ts, by way of agent.ts): the summary stands in the place of the record, and must not
 * give a file of an earlier folder as one of the folder the conversation works in now. Undefined
 * for a conversation that never moved.
 */
export function movedSummaryNote(moves: readonly SessionMove[] | undefined): string | undefined {
  if (!moves?.length) return undefined
  return [
    `The conversation was moved by the user from one folder to another while it went on: ${folderPath(moves)}. The assistant works in the last of them now.`,
    '- The record does not mark where a move fell. Where it shows which folder a file or path is in, keep that in the summary.',
    '- Do not give a file named while the conversation was in an earlier folder as one of the folder it works in now: a file of the same name there is another file. Say in the summary that the conversation was moved, and from where to where.'
  ].join('\n')
}

/** The folders a conversation went through, in order, as the notes name them. */
const folderPath = (moves: readonly SessionMove[]): string =>
  [moves[0].from, ...moves.map((move) => move.to)].map((folder) => `"${folder}"`).join(' -> ')

/** What stands around the word of the app in front of a message, so that it is not taken for the user's. */
export const MOVED_OPEN = '<conversation-moved>'
export const MOVED_CLOSE = '</conversation-moved>'

/**
 * The conversation as it is sent, with a word of the app in front of the first message the user
 * wrote after each move: the model reads of the move where it bears on what is asked, and not only
 * among its instructions, which a model may pass over (a real DeepSeek did, three times of three,
 * on 2026-11-27, and took the new folder's file for the old one changed). Each message where it
 * falls is put by when it was sent (`at`). What is kept and shown of the user's words is not
 * changed: `messages` is copied where a word goes in.
 *
 * Given the conversation as it is kept, marks of compaction and all, before `sendable` makes what
 * is sent of it: a word whose message went into a summary goes with it (the summary was written
 * knowing of the move, `movedSummaryNote`), and one whose message is the first after a summary
 * stands between the summary and the user's words. Put in after `sendable`, it would slip onto a
 * later message, which carries no summary and so has kept its time.
 */
export function withMoveNotes(messages: readonly StoredMessage[], moves: readonly SessionMove[] | undefined): StoredMessage[] {
  if (!moves?.length) return [...messages]
  const pending = [...moves].sort((a, b) => a.at - b.at)
  return messages.map((message) => {
    if (message.role !== 'user' || typeof message.at !== 'number' || pending.length === 0) return message
    const told: SessionMove[] = []
    while (pending.length > 0 && pending[0].at <= message.at) told.push(pending.shift() as SessionMove)
    if (told.length === 0) return message
    const now = told[told.length - 1].to
    const word = [
      MOVED_OPEN,
      `Just before this message, the user moved this conversation from one folder to another: ${folderPath(told)}. It works in "${now}" from here on.`,
      'A file there with the name of one read before the move is another file, in another folder: not the earlier one changed.',
      MOVED_CLOSE
    ].join('\n')
    return { ...message, content: `${word}\n\n${message.content}` }
  })
}
