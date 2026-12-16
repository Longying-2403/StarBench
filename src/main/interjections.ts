// What the person sends into a conversation that is at work (插话). A turn takes one message and
// then works by itself, step after step: the model writes, calls tools, reads what they gave, and
// writes again. Until now nothing could be said to it meanwhile but "stop". A message sent then
// waits here, in the main process, and the turn takes up what waits between two steps: once the
// calls of a step have their answers and before the model is asked again (`TurnOptions.interjected`
// in agent.ts). Never between a call and its answer, which breaks the next request.
//
// What waits is the person's own and nobody else's: it comes from the page of the app alone
// (page-guard.ts), and what plugins write into a conversation does not go this way (plugin-chat.ts,
// which keeps theirs until the turn is over). It answers no question about a tool call either: a
// turn that waits for a yes or a no has no step that ends, so the message waits with it.
//
// The person can have what waits go at once instead (立即发送): the request the turn has under
// way is cut short for it, what had come of the reply is kept, and the request is made again with
// their words at the end. That is theirs to ask for, one time at a time; nothing goes that way by
// itself. From the moment it is asked for, what waits is on its way and is not taken back (`go`).
//
// Nothing in this file depends on Electron.
import { randomUUID } from 'node:crypto'
import { MAX_ATTACHMENTS } from '../shared/attachments.ts'
import type { Attachment } from '../shared/attachments.ts'
import { saidTogether, shownOf } from '../shared/interject.ts'
import type { StoredMessage, WaitingMessage, WaitingShown, WorkOver } from '../shared/types.ts'

type PersonMessage = Extract<StoredMessage, { role: 'user' }>

/** How many messages can wait in one conversation: the person is told to let the model catch up, and nothing grows without end. */
export const WAITING_MAX = 10

/** Why a message was not taken: there are `WAITING_MAX` already, or its files would make more than one message may hold. */
export type NotTaken = 'full' | 'files'

/**
 * When the person sent a message that is said into a turn: now, unless an earlier turn left it
 * behind and they send it once more. That one comes with the time they first sent it at
 * (`extras.at`), and keeps it: should it be left again, it stands where it stood among the others
 * (views.ts). What comes with it is the page's word, and nothing was sent after now.
 */
export function sentAt(extras: unknown, now: number): number {
  const at = typeof extras === 'object' && extras !== null ? (extras as { at?: unknown }).at : undefined
  return typeof at === 'number' && Number.isSafeInteger(at) && at > 0 && at < now ? at : now
}

/**
 * What waits as one message of the person's (`saidTogether` in shared/interject.ts), handed over
 * at `at`. `interjected` says how it came: in the middle of a turn, which it is part of.
 */
export function asOneMessage(waiting: readonly WaitingMessage[], at: number): PersonMessage {
  const { text, attachments } = saidTogether(waiting)
  return { role: 'user', content: text, ...(attachments.length ? { attachments } : {}), at, interjected: true }
}

/** The messages that wait in one conversation at work. */
export class Interjections {
  private waiting: WaitingMessage[] = []
  /**
   * What waits is on its way to the model: the request the turn had under way was cut short for
   * it (立即发送). Until the turn has taken it, none of it is taken back; more can still join it.
   */
  private going = false

  /** Takes a message to wait, or says why not. `attachments` are read and checked by then (`readAttachments`). */
  add(text: string, attachments: readonly Attachment[], at: number, id: string = randomUUID()): WaitingMessage | NotTaken {
    if (this.waiting.length >= WAITING_MAX) return 'full'
    // Handed over, they are one message: together they hold no more files than one message may.
    const files = this.waiting.reduce((sum, message) => sum + (message.attachments?.length ?? 0), 0)
    if (files + attachments.length > MAX_ATTACHMENTS) return 'files'
    const message: WaitingMessage = { id, text, ...(attachments.length ? { attachments: [...attachments] } : {}), at }
    this.waiting.push(message)
    return message
  }

  /** Takes one back that still waits: the person has it again. Null where the model has it by now or is about to (`go`), or it never waited here. */
  withdraw(id: string): WaitingMessage | null {
    if (this.going) return null
    const index = this.waiting.findIndex((message) => message.id === id)
    return index < 0 ? null : this.waiting.splice(index, 1)[0]
  }

  /** All that wait, as they are now: a list of its own. */
  all(): WaitingMessage[] {
    return [...this.waiting]
  }

  /** All that wait, as the page is told of them while they wait: of their files the names alone (`shownOf`). */
  shown(): WaitingShown[] {
    return this.waiting.map(shownOf)
  }

  /**
   * 立即发送: what waits is to go to the model now, and the caller cuts the request under way
   * short for it. From here until it is taken, none of it is taken back: a request cut short for
   * words that are gone by then would have been cut for nothing. False where nothing waits.
   */
  go(): boolean {
    if (this.waiting.length === 0) return false
    this.going = true
    return true
  }

  /** Hands over all that wait, as one message (`asOneMessage`): they wait no longer. Nothing where none waits. */
  take(at: number): PersonMessage | undefined {
    if (this.waiting.length === 0) return undefined
    return asOneMessage(this.drain(), at)
  }

  /** All that wait, taken out as they are: the work is over, and they were handed to nobody. Nothing is on its way after that (`go`). */
  drain(): WaitingMessage[] {
    this.going = false
    return this.waiting.splice(0)
  }
}

/**
 * What the person sent into sessions whose work is on its way (插话): a turn was asked for and has
 * not begun. Each waits here and is its run's as that begins (`take`); where no work begins after
 * all, it was handed to nobody (`left`). The page was once answered that such a session is not at
 * work: it kept the words to send by itself, and sent them as a turn of their own after a stop.
 */
export class SaidEarly {
  private readonly waiting = new Map<string, Interjections>()

  /** The messages that wait for the work of a session to begin: a list made with the first of them. */
  of(id: string): Interjections {
    let said = this.waiting.get(id)
    if (!said) this.waiting.set(id, (said = new Interjections()))
    return said
  }

  /** The same, where something was sent: no list is made for the asking. */
  peek(id: string): Interjections | undefined {
    return this.waiting.get(id)
  }

  /** What waits for a run as it begins: what was sent while it was on its way, or nothing yet. The run's from here on. */
  take(id: string): Interjections {
    const said = this.waiting.get(id) ?? new Interjections()
    this.waiting.delete(id)
    return said
  }

  /** No work began: what was sent meanwhile, whole, handed to nobody. Nothing waits for the session any more. */
  left(id: string): WaitingMessage[] {
    const left = this.waiting.get(id)?.drain() ?? []
    this.waiting.delete(id)
    return left
  }
}

/**
 * What was left in sessions that are being deleted. Deleting a session stops its work, which ends
 * a moment later, before or after its file is gone. What was left then is told to nobody: it is
 * kept back here, and told only where the session turns out to stay after all. The page is not to
 * hold words, nor show a notice, for a conversation it cannot open any more.
 */
export class LeftWhileDeleted {
  private readonly held = new Map<string, { messages: WaitingMessage[]; over: WorkOver } | null>()

  /** A session is about to be deleted. False where it is being deleted already: the one that began sees to its end. */
  begin(id: string): boolean {
    if (this.held.has(id)) return false
    this.held.set(id, null)
    return true
  }

  /** Keeps back what was left in a session that is being deleted. False where it is not: then it is told as ever. */
  keep(id: string, messages: WaitingMessage[], over: WorkOver): boolean {
    if (!this.held.has(id)) return false
    this.held.set(id, { messages: [...(this.held.get(id)?.messages ?? []), ...messages], over })
    return true
  }

  /** The deleting is through, however it went: what was kept back meanwhile, for a session that is still there. */
  end(id: string): { messages: WaitingMessage[]; over: WorkOver } | null {
    const left = this.held.get(id) ?? null
    this.held.delete(id)
    return left
  }
}
