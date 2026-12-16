// 插话, the part the main process and the page both go by: what waits, as it goes in one piece.
import { MAX_ATTACHMENTS } from './attachments.ts'
import type { Attachment } from './attachments.ts'
import type { WaitingMessage, WaitingShown } from './types.ts'

/**
 * What waits, in the order it was sent, as it goes in one message: the words with an empty line
 * between, the files one after another. One message, because several of the person's in a row
 * are not taken by every server (a chat template can insist that the two sides take turns), and
 * because the model is to read all of it before it answers any of it.
 */
export function saidTogether(waiting: readonly WaitingMessage[]): { text: string; attachments: Attachment[] } {
  return {
    text: waiting.map((message) => message.text.trim()).filter(Boolean).join('\n\n'),
    attachments: waiting.flatMap((message) => message.attachments ?? [])
  }
}

/** How many files these messages hold together. */
export const filesIn = (messages: readonly WaitingMessage[]): number => messages.reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0)

/**
 * What was left of a conversation, parted into what goes in one message each (`saidTogether`).
 * One message carries `MAX_ATTACHMENTS` files and no more, and what several turns left behind can
 * hold more than that together. In the order it was said, each part as much as goes in one
 * message; what the person sent as one message stays whole.
 */
export function inParts(left: readonly WaitingMessage[]): WaitingMessage[][] {
  const parts: WaitingMessage[][] = []
  for (const message of left) {
    const last = parts.at(-1)
    if (last && filesIn([...last, message]) <= MAX_ATTACHMENTS) last.push(message)
    else parts.push([message])
  }
  return parts
}

/**
 * What goes where the person sends what was left. In a conversation at rest the first part begins
 * a turn (`send`), and the next is said into that turn at once (`say`), where it waits for the
 * model to finish a step. In one at work the first part is said into the turn. Everything else is
 * left as it was, to be sent with another press: what waits together holds no more files than
 * one message either.
 */
export function leftGoes(left: readonly WaitingMessage[], running: boolean): { send?: WaitingMessage[]; say?: WaitingMessage[] } {
  const [first, next] = inParts(left)
  return running ? { say: first } : { send: first, say: next }
}

/** A waiting message as the page is told of it while it waits (`WaitingShown`): of its files the names alone. */
export function shownOf(message: WaitingMessage): WaitingShown {
  const files = (message.attachments ?? []).map((file) => file.name)
  return { id: message.id, text: message.text, ...(files.length ? { files } : {}), at: message.at }
}
