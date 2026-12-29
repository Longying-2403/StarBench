// The transcript as the UI shows it, built either from a stored session or
// incrementally from streamed agent events.

import type { Attachment } from '../../shared/attachments.ts'
import { citedOf } from '../../shared/cited.ts'
import type { Cited } from '../../shared/cited.ts'
import type { TurnFailure } from '../../shared/failures.ts'
import { memoryBoundaryNotice } from '../../shared/memory-history.ts'
import type { AgentEvent, CompactionMark, ErrorHint, Session, StoredMessage, ToolCall, WebActivity } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import type { MergeRecord } from '../../shared/worktree.ts'

export type Item =
  /**
   * `skill` is the name of a skill the user picked for the message; `attachments` are the files put with it; `at` is when it was sent;
   * `plain` says it went out as a plain chat, with no tools and nothing of the app's beside it;
   * `interjected` that it was sent while the conversation was at work, and handed to the model between two steps (插话).
   */
  | { kind: 'user'; text: string; skill?: string; attachments?: Attachment[]; at?: number; plain?: true; interjected?: true }
  /** `open` is true while the model is still streaming into this message; `at` is when it had finished; `cited` is what it names as its sources. */
  | { kind: 'assistant'; reasoning: string; text: string; open: boolean; at?: number; cited?: Cited }
  /**
   * `cleared`: the result is no longer sent to the model, to make room in its context. It is still shown.
   * `at` is when the model had finished the reply the call was made in: a reply that is calls and no words leaves no other trace of it.
   */
  | { kind: 'tool'; call: ToolCall; output?: string; cleared?: boolean; at?: number; viewV1?: import('../../shared/tool-view.ts').ToolView }
  /** A web search or page read that the model's service did by itself, with its own search tool. */
  | { kind: 'web'; activity: WebActivity }
  /** `hint` marks errors that are shown with a way out instead of as plain text; `provider` is whose request it was, for those. */
  | { kind: 'error'; message: string; hint?: ErrorHint; provider?: string; at?: number }
  /** Something worth knowing that did not stop the turn. */
  | { kind: 'notice'; text: string }
  /** A place where the conversation was compacted: a line across it, which says what was done there. */
  | { kind: 'mark'; mark: CompactionMark }
  /** The work of the conversation's worktree was merged into the main folder: a record of it, at the end of the turn it was made in. */
  | { kind: 'merge'; record: MergeRecord }
  /** What a plugin wrote into the conversation, under `name` (GitHub issue #3): no turn of its own, and never the person's. */
  | { kind: 'plugin'; plugin: string; name: string; text: string; at: number }

/** What the notices say, by the code they come with. */
const NOTICES: Record<Exclude<Extract<AgentEvent, { type: 'notice' }>['code'], 'memory-context-restarted'>, string> = {
  get 'fast-mode-refused'() { return ui('这个模型在当前账户下不支持 Fast Mode，已经自动关闭，这条消息按普通速度发送。') },
  get 'effort-refused'() { return ui('模型服务不接受给这个模型选的思考档位，所以这条消息没有带档位发出，选的档位也已经取消。') },
  get 'tools-as-text'() { return ui('这个模型服务不接受工具定义，所以改用文字方式调用工具：工具的说明写进了提示词，模型在回答里写出的调用由应用识别并执行。没有学过工具调用的模型可能用不好。') },
  get 'stream-refused'() { return ui('这个模型服务在使用工具时不能边生成边显示，所以每次回答会在生成完之后一次出现。中间一段时间没有动静是正常的。') },
  get 'compaction-failed'() { return ui('上下文快满了，但没能让模型把较早的对话写成摘要，对话按现在的样子继续。') },
  get 'images-refused'() { return ui('这个模型不能看图片，所以图片没有发给它，只告诉了它图片的文件名。换成能看图的模型后，这个对话里的图片会照常发送。') },
  get 'documents-refused'() { return ui('模型服务没有接受 PDF（常见原因是页数太多、请求太大、文件损坏，或者这个模型不读 PDF，以服务的原话为准），所以这次改成只告诉模型 PDF 文件的位置，重新发了一次。这个对话里，这个模型之后也只收到位置；换成别的模型后，PDF 会照常直接发送。') },
  get 'document-too-long'() { return ui('这条消息里有一份 PDF 页数太多，估计放不进这个模型的上下文，所以没有直接发送，只告诉了模型文件的位置（模型可以用工具分段去读）。换成上下文更大的模型后，它会照常直接发送。') },
  get 'plain-call-dropped'() { return ui('这条消息是以纯对话发出的，没有给模型任何工具，但它的回应里仍然带了工具调用。纯对话不执行工具调用，这次调用已经丢弃。') }
}

/** A moment, as a part of an item that is only there when the moment is known. */
const timed = (at: number | undefined): { at?: number } => (at !== undefined ? { at } : {})

/**
 * Where the row of a search or page read stands in the last turn on the page: -1 when it has none
 * there. An id names one of them within a turn (`WebActivity.id`), and a later step of the turn
 * may tell more of it: Gemini names a search's pages with the answer that follows the step that
 * searched.
 */
function rowInTurn(items: readonly Item[], id: string): number {
  for (let at = items.length - 1; at >= 0; at--) {
    const item = items[at]
    // What the person sent while the model worked (插话) is part of the turn it came in: a search
    // told more of after it is the same one, as the main process finds it (`geminiEarlierSearch`).
    if (item.kind === 'user' && !item.interjected) break
    if (item.kind === 'web' && item.activity.id === id) return at
  }
  return -1
}

export function itemsFromMessages(messages: readonly StoredMessage[]): Item[] {
  const items: Item[] = []
  for (const message of messages) {
    if (message.role === 'user') {
      items.push({
        kind: 'user',
        text: message.content,
        skill: message.skill?.name,
        ...(message.attachments?.length ? { attachments: message.attachments } : {}),
        ...timed(message.at),
        ...(message.plain ? { plain: true as const } : {}),
        ...(message.interjected ? { interjected: true as const } : {})
      })
      const boundary = message.memoryContextStart
      if (boundary) items.push({ kind: 'notice', get text() { return memoryBoundaryNotice(boundary) } })
    } else if (message.role === 'assistant') {
      // The service's own searches stand above what it wrote with them, as they did while it wrote.
      // One that a later step of the turn told more of stays where it stood first, as it was told last.
      for (const activity of message.web ?? []) {
        const at = rowInTurn(items, activity.id)
        if (at >= 0) items[at] = { kind: 'web', activity }
        else items.push({ kind: 'web', activity })
      }
      if (message.content || message.reasoning_content) {
        const cited = citedOf(message.cited, message.content)
        items.push({
          kind: 'assistant',
          reasoning: message.reasoning_content ?? '',
          text: message.content,
          open: false,
          ...timed(message.at),
          ...(cited ? { cited } : {})
        })
      }
      for (const call of message.tool_calls ?? []) items.push({ kind: 'tool', call, ...timed(message.at) })
    } else if (message.role === 'compaction') {
      items.push({ kind: 'mark', mark: message })
    } else if (message.role === 'plugin') {
      items.push({ kind: 'plugin', plugin: message.plugin, name: message.name, text: message.content, at: message.at })
    } else {
      const index = items.findLastIndex((i) => i.kind === 'tool' && i.call.id === message.tool_call_id)
      const item = items[index]
      if (item?.kind === 'tool') items[index] = { ...item, output: message.content, ...(message.viewV1 ? {viewV1:message.viewV1}:{}), ...(message.cleared !== undefined ? { cleared: true } : {}) }
    }
  }
  return items
}

/**
 * What a conversation keeps beside its messages and shows among them: the merges of its
 * worktree, and the errors that ended turns. Each belongs to a turn, and stands at its end.
 */
interface Beside {
  /** The turn of the person's message of that number. */
  turn: number
  item: Extract<Item, { kind: 'merge' | 'error' }>
}

/** When one of them happened. An error the page itself tells of has no time. */
const timeOf = (item: Beside['item']): number | undefined => (item.kind === 'merge' ? item.record.at : item.at)

const isBeside = (item: Item): item is Beside['item'] => item.kind === 'merge' || item.kind === 'error'

/**
 * Puts one of them where it belongs: at the end of its turn, after whatever that turn holds by
 * now, and so after one of the same turn that was put there before it. One of before the first
 * message stands first; one of a turn that is not there stands last. A line that was drawn later,
 * such as when the next message was sent, stays below it: it says nothing of the turn before.
 */
function placeBeside(items: readonly Item[], placed: Beside): Item[] {
  let turns = 0
  // The first thing of the turn after it: it goes in front of that.
  const next = items.findIndex((item) => item.kind === 'user' && ++turns > placed.turn)
  let at = next < 0 ? items.length : next
  const time = timeOf(placed.item) ?? Infinity
  for (let above = items[at - 1]; above?.kind === 'mark' && above.mark.at > time; above = items[at - 1]) at--
  return [...items.slice(0, at), placed.item, ...items.slice(at)]
}

/** The merges and the errors a page shows, in the order it shows them, each with the turn it belongs to. */
function besideOf(items: readonly Item[]): Beside[] {
  const beside: Beside[] = []
  let turns = 0
  for (const item of items) {
    if (item.kind === 'user') turns++
    // A merge knows its turn; an error is of the turn it stands in.
    else if (item.kind === 'merge') beside.push({ turn: item.record.turn, item })
    else if (item.kind === 'error') beside.push({ turn: turns, item })
  }
  return beside
}

/** What was said, with the merges and the errors put in their places, in the order given. Those that were there are taken out first. */
function withBeside(items: readonly Item[], beside: readonly Beside[]): Item[] {
  return beside.reduce<Item[]>(placeBeside, items.filter((item) => !isBeside(item)))
}

/** An error that ended a turn, as it is shown. */
const errorItem = (failure: TurnFailure): Extract<Item, { kind: 'error' }> => ({
  kind: 'error',
  message: failure.message,
  at: failure.at,
  ...(failure.hint ? { hint: failure.hint, ...(failure.provider ? { provider: failure.provider } : {}) } : {})
})

/**
 * A conversation as its file has it: what was said, and in their places what is kept beside it,
 * the merges of its worktree and the errors that ended turns, in the order they happened.
 */
export function itemsFromSession(session: Pick<Session, 'messages' | 'merges' | 'failures'>): Item[] {
  const beside: (Beside & { at: number })[] = [
    ...(session.merges ?? []).map((record) => ({ at: record.at, turn: record.turn, item: { kind: 'merge' as const, record } })),
    ...(session.failures ?? []).map((failure) => ({ at: failure.at, turn: failure.turn, item: errorItem(failure) }))
  ]
  return withBeside(itemsFromMessages(session.messages), beside.sort((a, b) => a.at - b.at))
}

/**
 * The conversation taken back to just before the person's message of turn `turn` (counted from
 * 1), for 重新发送 and 修改 (shared/again.ts): that message and what follows it go, but for the
 * merges of its worktree, which were made all the same and stay, now at the end of the turn before.
 */
export function cutItems(items: readonly Item[], turn: number): Item[] {
  let turns = 0
  const at = items.findIndex((item) => item.kind === 'user' && ++turns === turn)
  if (at < 0) return [...items]
  return [...items.slice(0, at), ...items.slice(at).filter((item) => item.kind === 'merge')]
}

/**
 * Where what the model is still sent begins: the place of the last summary. Everything above it
 * is shown, and no longer sent. -1 when nothing was summed up.
 */
export function lastSummaryAt(items: readonly Item[]): number {
  return items.findLastIndex((item) => item.kind === 'mark' && item.mark.summary !== undefined)
}

/**
 * Where the model's part of each turn that is over ends, and when: the place of the last thing it
 * wrote in the turn (an answer, or a call), and the moment it had finished it. What may stand
 * after that in the turn (an error, a notice, the line of a compaction) is not of the model, so
 * the time goes above it. A turn is what follows a message of the person, up to their next one.
 * The turn that is still under way (`running`) has no end yet, and a turn in which the model wrote
 * nothing, or of which no time was kept, is not in here.
 */
export function turnEnds(items: readonly Item[], running: boolean): Map<number, number> {
  const ends = new Map<number, number>()
  let last = -1
  let finished = 0
  const close = (): void => {
    if (last >= 0) ends.set(last, finished)
    last = -1
    finished = 0
  }
  items.forEach((item, index) => {
    if (item.kind === 'user') close()
    else if ((item.kind === 'assistant' || item.kind === 'tool') && item.at !== undefined) {
      last = index
      finished = Math.max(finished, item.at)
    }
  })
  if (!running) close()
  return ends
}

/**
 * What the model wrote in the turn that ends at `end` (one of `turnEnds`): its answers one after
 * another, as written, which is Markdown. This is what 复制 under the turn takes (ReplyActions in
 * MessageActions.tsx). Its thinking, the tools it called and what they gave are left out; empty
 * where it wrote no words.
 */
export function answerOf(items: readonly Item[], end: number): string {
  const parts: string[] = []
  for (let index = end; index >= 0; index--) {
    const item = items[index]
    if (item.kind === 'user') break
    if (item.kind === 'assistant' && item.text.trim()) parts.unshift(item.text.trim())
  }
  return parts.join('\n\n')
}

/**
 * Whether the model wrote any words in the turn that ends at `end`: where it did, the turn has its
 * 复制. Asked each time the conversation is drawn, which is often while a turn is under way, so it
 * puts nothing together: `answerOf` does that, once the button is pressed.
 */
export function hasAnswer(items: readonly Item[], end: number): boolean {
  for (let index = end; index >= 0; index--) {
    const item = items[index]
    if (item.kind === 'user') return false
    if (item.kind === 'assistant' && /\S/.test(item.text)) return true
  }
  return false
}

/** `at` is the time by the clock of the page, for what the action brings about: a message sent, a reply finished. */
export type ItemsAction =
  | { type: 'reset'; items: Item[] }
  | { type: 'user'; text: string; skill?: string; attachments?: Attachment[]; at?: number }
  /** The message that was sent at `at` went out as a plain chat, which the main process says once it has taken the message. */
  | { type: 'plain'; at: number }
  /** The message that was sent at `at` was not sent after all. */
  | { type: 'unsent'; at: number }
  | { type: 'event'; event: AgentEvent; at?: number }

function appendDelta(items: Item[], field: 'reasoning' | 'text', text: string): Item[] {
  const last = items.at(-1)
  if (last?.kind === 'assistant' && last.open) {
    return [...items.slice(0, -1), { ...last, [field]: last[field] + text }]
  }
  return [...items, { kind: 'assistant', reasoning: '', text: '', open: true, [field]: text }]
}

export function itemsReducer(items: Item[], action: ItemsAction): Item[] {
  if (action.type === 'reset') return action.items
  if (action.type === 'user') {
    return [...items, { kind: 'user', text: action.text, skill: action.skill, ...(action.attachments?.length ? { attachments: action.attachments } : {}), ...timed(action.at) }]
  }
  if (action.type === 'plain') {
    // The message it was said of, wherever the reply to it has got to meanwhile: told by the
    // moment it was sent, so that a page which shows another conversation by now marks nothing.
    const at = items.findLastIndex((item) => item.kind === 'user' && item.at === action.at)
    return at < 0 ? items : items.map((item, index) => (index === at && item.kind === 'user' ? { ...item, plain: true as const } : item))
  }

  if (action.type === 'unsent') return items.filter((item) => !(item.kind === 'user' && item.at === action.at))

  const { event } = action
  switch (event.type) {
    case 'reasoning_delta':
      return appendDelta(items, 'reasoning', event.text)
    case 'text_delta':
      return appendDelta(items, 'text', event.text)
    case 'assistant_rewrite': {
      // The message being written, as it reads now, in place of what was shown of it: what was
      // taken for the answer was thinking, or held a tool call that is now a call. A message of
      // which nothing is left is not shown at all.
      const last = items.at(-1)
      const rest = last?.kind === 'assistant' && last.open ? items.slice(0, -1) : items
      return event.text || event.reasoning ? [...rest, { kind: 'assistant', reasoning: event.reasoning, text: event.text, open: true }] : rest
    }
    case 'assistant_done':
    case 'turn_end': {
      // What was being written is finished, and that is when it was.
      const closed = items.map((i): Item => (i.kind === 'assistant' && i.open ? { ...i, open: false, ...timed(action.at) } : i))
      // A merge the model made in the turn stood where it was made while the turn went on. Now it
      // goes to the end of the turn, where it stands when the conversation is read from its file.
      return event.type === 'turn_end' && closed.some((i) => i.kind === 'merge') ? withBeside(closed, besideOf(closed)) : closed
    }
    case 'tool_start':
      return [...items, { kind: 'tool', call: event.call, ...timed(action.at) }]
    case 'tool_result':
      return items.map((i) => (i.kind === 'tool' && i.call.id === event.id ? { ...i, output: event.output, ...(event.viewV1 ? {viewV1:event.viewV1}:{}) } : i))
    case 'web_activity': {
      const item: Item = { kind: 'web', activity: event.activity }
      // Told again as it goes on, in this step or a later one of the turn: the row it has already is brought up to date.
      const at = rowInTurn(items, event.activity.id)
      if (at >= 0) return items.map((i, index) => (index === at ? item : i))
      // A new one goes above the reply being written, where it stands once the reply is kept.
      const last = items.at(-1)
      return last?.kind === 'assistant' && last.open ? [...items.slice(0, -1), item, last] : [...items, item]
    }
    case 'cited': {
      const last = items.at(-1)
      return last?.kind === 'assistant' && last.open ? [...items.slice(0, -1), { ...last, cited: event.cited }] : items
    }
    case 'compacted': {
      // The conversation as it is kept now, with the mark in its place and the cleared results
      // told as such. What the page showed beyond the conversation itself (a notice, the beginning
      // of a reply that was given up) is not part of it. The merges of its worktree and the errors
      // that ended turns are: they are kept beside the messages, and stay where they were.
      const kept = withBeside(itemsFromMessages(event.messages), besideOf(items))
      if (event.messages.at(-1)?.role !== 'user') return kept
      // Nothing has been answered yet: what was just said of the request stays below the message it
      // is about, such as that the service did not take the PDFs either.
      const said = new Set(kept.flatMap((item) => (item.kind === 'notice' ? [item.text] : [])))
      const asked = items.findLastIndex((item) => item.kind === 'user')
      return [...kept, ...items.slice(asked + 1).filter((item) => item.kind === 'notice' && !said.has(item.text))]
    }
    case 'merged': {
      // Told once more of one it shows already (the page read the conversation from its file meanwhile), it shows it once.
      const others = besideOf(items).filter((kept) => !(kept.item.kind === 'merge' && kept.item.record.id === event.record.id))
      return withBeside(items, [...others, { turn: event.record.turn, item: { kind: 'merge', record: event.record } }])
    }
    case 'merge_undone':
      return items.map((i) => (i.kind === 'merge' && i.record.id === event.id ? { kind: 'merge', record: { ...i.record, undone: event.at } } : i))
    case 'compaction_counted':
      // The service's count of what the compaction left, in place of the guess on its line.
      return items.map((i) => {
        if (i.kind !== 'mark' || i.mark.at !== event.at) return i
        const { rough: _guess, ...mark } = i.mark
        return { kind: 'mark', mark: { ...mark, after: event.after } }
      })
    case 'error':
      return [...items, { kind: 'error', message: event.message, ...(event.hint ? { hint: event.hint, ...(event.provider ? { provider: event.provider } : {}) } : {}), ...(event.at !== undefined ? { at: event.at } : {}) }]
    case 'notice': {
      return [...items, { kind: 'notice', get text() {
        const text = event.code === 'memory-context-restarted'
          ? (event.boundary ? memoryBoundaryNotice(event.boundary) : event.message)
          : NOTICES[event.code] ?? event.message
        return event.detail ? ui('{0}（服务返回：{1}）', text, event.detail) : text
      } }]
    }
    // What the person sent while the model worked is handed to it now, and stands in the conversation from here on (插话).
    case 'interjected': {
      const { content, attachments, at, plain } = event.message
      return [...items, { kind: 'user', text: content, ...(attachments?.length ? { attachments } : {}), ...timed(at), ...(plain ? { plain: true as const } : {}), interjected: true }]
    }
    // Kept in the conversation by then, between turns: shown where it stands, at its end.
    case 'plugin_message': {
      const { plugin, name, content, at } = event.message
      return [...items, { kind: 'plugin', plugin, name, text: content, at }]
    }
    default:
      return items
  }
}
