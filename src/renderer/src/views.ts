// The conversations the page holds at once. Several can be at work at the same time: the page
// shows one of them and goes on following the others, so that going back to one shows it as it
// stands by then. A view is kept for each conversation the page has on show, has sent a message
// to, or has heard at work, and every event goes to the view of the conversation it is of.
// Nothing here touches the page or the main process.

import type { Attachment } from '../../shared/attachments.ts'
import type { Changes } from '../../shared/changed-lines.ts'
import type { SessionStats } from '../../shared/stats.ts'
import type { AgentEvent, WaitingMessage, WaitingShown } from '../../shared/types.ts'
import { cutItems, itemsReducer } from './items.ts'
import type { Item } from './items.ts'

/** What the page holds of one conversation. */
export interface View {
  items: Item[]
  /** A turn of it is under way, or the app is at work on it otherwise (`betweenTurns`). */
  running: boolean
  /** The model is writing the summary of the conversation, which takes a while and shows nothing. */
  compacting: boolean
  /**
   * The app is at work on the conversation without a turn being under way: a compaction the person
   * asked for. The last turn is over all the same, and keeps the time it was finished at.
   */
  betweenTurns: boolean
  /** What was measured of the conversation, as far as the app has kept count of it. */
  stats: SessionStats | null
  /** What it has changed of files, counted for as long. */
  changes: Changes | null
  /**
   * The page did not follow the turn under way from its start: the turn was begun elsewhere, or the
   * page was loaded anew while it ran. What the view shows of that turn may have gaps, so the
   * conversation is read from its file again once the turn is over. A view made only to say that a
   * plugin wrote into the conversation is partial too: it holds nothing else of it.
   */
  partial: boolean
  /**
   * A turn of it ended while another conversation was on the page, or a plugin wrote into it then,
   * and it has not been looked at since. The view is kept until then, with whatever the turn ended in.
   */
  unseen: boolean
  /**
   * What the person sent into the conversation while it was at work and the model has not been
   * handed yet (插话), as the main process, which keeps it, last told (Waiting.tsx).
   */
  waiting: WaitingShown[]
  /**
   * Whether what waits can go to the model at once (立即发送), as the main process last told:
   * only while the model itself is at something that can be cut short.
   */
  canSayNow: boolean
  /**
   * Whether what is sent into the turn at work goes only once it is over, as the main process
   * last told: another model was picked for the conversation than the one at work, and the
   * words are for that one. Only of a conversation at work, and gone with its work.
   */
  saidLater: boolean
  /** What was handed to nobody when the work ended: the page's alone from then on, in no file. */
  left?: Left
  /**
   * The person pressed 停止 in the conversation, and no work has begun in it since. Nothing that is
   * left of its work goes by itself then, however the main process says that work ended: a stop
   * can reach it a moment after the work ended by itself, and stops nothing there.
   */
  stopPressed?: true
}

/**
 * Messages the person sent into a conversation at work that the model was never handed. `how`:
 * 'send' where the work ended by itself while the person was looking at the conversation, and the
 * page sends them at once, as one message like any other; 'held' after a stop or an error, where
 * the person was elsewhere (in another conversation, whose model is the one in use, or on another
 * page of the app), or where the main process found no work to say them into: then they say what
 * becomes of them, and nothing goes by itself. Nor does anything go by itself once something else
 * has begun in the conversation, or once the person has pressed 停止 in it: 'send' is 'held' from
 * then on (`put`), and what is held stays held.
 */
export interface Left {
  messages: WaitingMessage[]
  how: 'send' | 'held'
  /**
   * Where `how` is 'send' and only some of it goes by itself: these, by their ids, and the rest
   * stays held. That is what comes back from a turn that ended by itself while something the
   * person sent after it was held already: of what they sent with one press, the part that waited
   * in that turn, beside the part after it, which goes with another press (`leftGoes`).
   */
  goes?: readonly string[]
}

/** What of it goes by itself. */
export const goingOf = ({ messages, how, goes }: Left): WaitingMessage[] => (how === 'held' ? [] : goes ? messages.filter((message) => goes.includes(message.id)) : messages)
/** What of it is held. */
const heldOf = ({ messages, how, goes }: Left): WaitingMessage[] => (how === 'held' ? messages : goes ? messages.filter((message) => !goes.includes(message.id)) : [])

/**
 * What was left before with what is left now, in the order the person sent it: some of it can have
 * been on its way again meanwhile, while the rest stayed, and stands where it stood. Something that
 * was held stays held, and nothing goes by itself after it. What would go by itself and was sent
 * before all that is held goes all the same (`goes`): in its place, in front of it.
 */
const leftWith = (had: Left | undefined, messages: WaitingMessage[], how: Left['how']): Left => {
  const all = [...(had?.messages ?? []), ...messages].sort((one, other) => one.at - other.at)
  const held = had ? heldOf(had) : []
  if (how === 'held') return { messages: all, how: 'held' }
  if (held.length === 0) return { messages: all, how: 'send' }
  const going = [...(had ? goingOf(had) : []), ...messages]
  const first = Math.min(...held.map((message) => message.at))
  return going.every((message) => message.at < first) ? { messages: all, how: 'send', goes: going.map((message) => message.id) } : { messages: all, how: 'held' }
}

/** What is left once some of it is gone. What was to go by itself, gone, leaves the rest held. */
const leftLess = (left: Left, messages: WaitingMessage[]): Left => {
  if (!left.goes) return { ...left, messages }
  const goes = left.goes.filter((id) => messages.some((message) => message.id === id))
  return goes.length > 0 ? { messages, how: left.how, goes } : { messages, how: 'held' }
}

/** The view with what was left in it held from here on: the person says what becomes of it. */
const withLeftHeld = (view: View): View => (view.left?.how === 'send' ? { ...view, left: { messages: view.left.messages, how: 'held' } } : view)

export const EMPTY_VIEW: View = { items: [], running: false, compacting: false, betweenTurns: false, stats: null, changes: null, partial: false, unseen: false, waiting: [], canSayNow: false, saidLater: false }

/** The views, each under the id of its conversation; a chat that has no id yet goes by a key of the page's own (`draftKey`). */
export type Views = Readonly<Record<string, View>>

/** The key of a chat that has not been sent yet, and so has no id. Each new chat gets one of its own: one that is being sent stays apart from the next. */
export const draftKey = (n: number): string => `draft:${n}`
export const isDraft = (key: string): boolean => key.startsWith('draft:')

export type ViewsAction =
  /** A conversation was read from its file. `running`: a turn of it is under way all the same, which the page did not follow from its start. */
  | { type: 'opened'; id: string; items: Item[]; stats: SessionStats | null; changes?: Changes; running: boolean }
  /** A new, empty chat. */
  | { type: 'draft'; key: string }
  /**
   * 重新发送, 修改: the conversation is taken back to just before the person's message of turn
   * `turn` (counted from 1), as the main process takes it back once the message goes (shared/again.ts).
   */
  | { type: 'cut'; key: string; turn: number }
  /** The person sent a message: it shows at once, and the conversation is at work from then on. */
  | { type: 'user'; key: string; text: string; skill?: string; attachments?: Attachment[]; at: number }
  /** A chat that had no id was given one by the main process, which has begun its first turn. `onPage`: it is the conversation on show. */
  | { type: 'bound'; key: string; id: string; onPage: boolean }
  /** The message sent at `at` went out as a plain chat. */
  | { type: 'plain'; key: string; at: number }
  /**
   * Something happened in a conversation. `onPage`: it is the one on show. `away`: it is, but
   * another page of the app (settings, plugins, the memory) is in front of it, so the person is
   * not looking at it: what was left in it then goes nowhere by itself.
   */
  | { type: 'event'; key: string; event: AgentEvent; at?: number; onPage: boolean; away?: boolean }
  /** The app began, or ended, work on a conversation that is no turn (a compaction the person asked for). */
  | { type: 'work'; key: string; on: boolean }
  /** A message could not be sent. */
  | { type: 'failed'; key: string; message: string }
  /**
   * The message sent at `at` was not sent after all, and the person has it back in the box: it
   * shows no longer. `working`: it did not go because the conversation is at work already, as the
   * main process said (a turn the page had not heard of): it counts as at work from here on.
   */
  | { type: 'unsent'; key: string; at: number; working?: boolean }
  /**
   * Messages the page itself keeps for a conversation until its work is over: sent into it as it
   * was at work, when the main process found it at work no longer (`interject`); or left there
   * before, and on their way again, but not sent after all (`leaveAgain`).
   */
  | { type: 'left'; key: string; messages: WaitingMessage[]; how: Left['how'] }
  /**
   * Some of what was left of a conversation went out as a message, or is back in the box: the
   * view holds those no longer, by their names (`ids`). What joined them since stays: the page
   * takes what it saw when it was last drawn, and another can have been left a moment later.
   */
  | { type: 'left_gone'; key: string; ids: readonly string[] }
  /**
   * The person pressed 停止 in the conversation on show. Told as it is pressed, whatever comes of
   * it in the main process: nothing that is left there goes by itself from here on, until work
   * begins in the conversation again.
   */
  | { type: 'stop'; key: string }
  /** The conversation is on show: what happened in it has been seen. */
  | { type: 'seen'; key: string }
  /**
   * The page holds the conversation no longer. With `keep`, it was let go of as another took its
   * place: what was left unsent in it is the page's alone, in no file, and stays to be found there.
   */
  | { type: 'dropped'; key: string; keep?: 'left' }

/**
 * The events that only come while a turn is under way: one of them, of a conversation the page
 * knows nothing of, says that it is at work. A notice is one of them: it is said in a turn, or in a
 * compaction the page itself asked for of a conversation it has open, and may come before anything
 * else of a turn (one of a PDF too long for the model is told as the turn begins, before the page
 * knows a new chat's id). A notice said outside both would leave a view that seems at work for good.
 */
const IN_TURN: ReadonlySet<AgentEvent['type']> = new Set(['reasoning_delta', 'text_delta', 'assistant_rewrite', 'assistant_done', 'tool_start', 'tool_result', 'web_activity', 'cited', 'permission_request', 'stats', 'notice', 'interjected'])

/** The view without the press of 停止 that was noted in it. */
const pressBehind = (view: View): View => {
  const { stopPressed: _pressed, ...rest } = view
  return rest
}

/**
 * Puts a view. What was left in it goes by itself (`Left`) only as long as nothing else has begun
 * in the conversation and the person has not pressed 停止 there. It is held, and stays so:
 * - where work begins in the conversation, whoever began it and however the page heard of it;
 * - where a turn is under way as the page hears of it. The end of a turn is told before what was
 *   left in it, so that is a new turn, which the person began in the moment the other ended. Work
 *   that is no turn (`betweenTurns`) is over for the page only after what was left in it was told,
 *   and what is left of that goes once it is over;
 * - where 停止 was pressed and no work has begun since (`stopPressed`).
 * So no work that was stopped is followed by a turn the person did not ask for.
 */
const put = (views: Views, key: string, view: View): Views => {
  const began = view.running && !views[key]?.running
  // Work that begins leaves the press of 停止 behind: that was for what went before.
  const next = began ? pressBehind(view) : view
  const holds = next.stopPressed || began || (next.running && !next.betweenTurns)
  return { ...views, [key]: holds ? withLeftHeld(next) : next }
}
const without = (views: Views, key: string): Views => {
  const { [key]: _gone, ...rest } = views
  return rest
}

export function viewsReducer(views: Views, action: ViewsAction): Views {
  switch (action.type) {
    case 'opened': {
      // What was left unsent in it is the page's alone, in no file: it stays through a reading of the
      // conversation. So does that 停止 was pressed there, which no file says either.
      const had = views[action.id]
      return put(views, action.id, {
        ...EMPTY_VIEW,
        items: action.items,
        stats: action.stats,
        changes: action.changes ?? null,
        running: action.running,
        partial: action.running,
        ...(had?.left ? { left: had.left } : {}),
        ...(had?.stopPressed ? { stopPressed: true as const } : {})
      })
    }
    case 'draft':
      return put(views, action.key, EMPTY_VIEW)
    case 'cut': {
      const view = views[action.key]
      return view ? put(views, action.key, { ...view, items: cutItems(view.items, action.turn) }) : views
    }
    case 'user': {
      const view = views[action.key] ?? EMPTY_VIEW
      const { type: _type, key: _key, ...message } = action
      return put(views, action.key, { ...view, items: itemsReducer(view.items, { type: 'user', ...message }), running: true, saidLater: false })
    }
    case 'bound': {
      const draft = views[action.key] ?? EMPTY_VIEW
      // What was heard of the conversation before its id was known here follows what the page had of it.
      const early = views[action.id]
      const merged: View = early ? { ...early, items: [...draft.items, ...early.items], partial: false, unseen: action.onPage ? false : early.unseen } : draft
      return put(without(views, action.key), action.id, merged)
    }
    case 'plain': {
      const view = views[action.key]
      return view ? put(views, action.key, { ...view, items: itemsReducer(view.items, { type: 'plain', at: action.at }) }) : views
    }
    case 'event': {
      const { event } = action
      const known = views[action.key]
      // What waits in a conversation at work (插话), or was left when its work ended (`over`). No
      // word of a turn: it makes no view of a conversation the page holds nothing of, unless
      // something was left, which is kept for the person then, to be found where they sent it.
      // Whether it is for another model by now (`later`) is kept of a conversation at work alone
      // and goes with its work: the next turn begins with the model picked.
      if (event.type === 'waiting') {
        const remains = event.over !== undefined && event.messages.length > 0
        if (!known && !remains) return views
        const view = known ?? { ...EMPTY_VIEW, partial: true }
        if (event.over === undefined) return put(views, action.key, { ...view, waiting: event.messages, canSayNow: event.messages.length > 0 && event.now === true, saidLater: view.running && event.later === true })
        if (!remains) return put(views, action.key, { ...view, waiting: [], canSayNow: false, saidLater: false })
        // By itself only where the person is looking at this conversation: it is on show, with
        // no other page of the app in front of it. Otherwise they find it held where they sent it.
        const how = event.over === 'done' && action.onPage && !action.away ? 'send' : 'held'
        return put(views, action.key, { ...view, waiting: [], canSayNow: false, saidLater: false, left: leftWith(view.left, event.messages, how), unseen: view.unseen || !action.onPage })
      }
      // A plugin wrote into a conversation the page holds nothing of (GitHub issue #3): new there to a
      // person who is elsewhere. The view is made only to say so: partial, so that the conversation
      // is read from its file when it is opened.
      if (!known && event.type === 'plugin_message') return action.onPage ? views : put(views, action.key, { ...EMPTY_VIEW, partial: true, unseen: true })
      // A conversation the page holds nothing of: only what says it is at work makes a view of it.
      if (!known && !IN_TURN.has(event.type)) return views
      const view = known ?? { ...EMPTY_VIEW, running: true, partial: true }
      const next: View = { ...view, items: itemsReducer(view.items, { type: 'event', event, ...(action.at !== undefined ? { at: action.at } : {}) }) }
      // One the page heard of only partly and that was not at work, as such a view, is at work again
      // once what only a turn brings comes for it.
      if (known?.partial && !known.running && IN_TURN.has(event.type)) next.running = true
      if (event.type === 'stats') next.stats = event.stats
      else if (event.type === 'changes') next.changes = event.changes
      else if (event.type === 'compacting') next.compacting = event.on
      else if (event.type === 'turn_end') {
        next.running = false
        next.compacting = false
        next.saidLater = false
        // Off the page, the list says that something is new there. What was followed of the turn is
        // kept until it is looked at: a notice of the turn is in no file, only here. The error a
        // turn ended in is kept with the conversation (shared/failures.ts).
        if (!action.onPage) next.unseen = true
      }
      // A plugin wrote into it (GitHub issue #3): new there as well, to a person who is elsewhere.
      else if (event.type === 'plugin_message' && !action.onPage) next.unseen = true
      return put(views, action.key, next)
    }
    case 'work': {
      const view = views[action.key]
      return view ? put(views, action.key, { ...view, running: action.on, betweenTurns: action.on, compacting: action.on ? view.compacting : false, saidLater: false }) : views
    }
    case 'failed': {
      // Made anew where the page let go of the conversation meanwhile: partial, as with what was left (below).
      const view = views[action.key] ?? { ...EMPTY_VIEW, partial: true }
      return put(views, action.key, { ...view, running: false, saidLater: false, items: itemsReducer(view.items, { type: 'event', event: { type: 'error', message: action.message } }) })
    }
    case 'unsent': {
      const view = views[action.key]
      return view ? put(views, action.key, { ...view, running: action.working === true, saidLater: false, items: itemsReducer(view.items, { type: 'unsent', at: action.at }) }) : views
    }
    case 'left': {
      // Where the page let go of the conversation meanwhile (the person went elsewhere in the moment
      // it was sent from, D43), the view is made anew to keep what was left: partial, so that the
      // conversation is read from its file once it is opened, as with what was left at the end of its
      // work (above). Not partial, it showed as the page had followed it, which was nothing of it.
      const view = views[action.key] ?? { ...EMPTY_VIEW, partial: true }
      return put(views, action.key, { ...view, left: leftWith(view.left, action.messages, action.how) })
    }
    case 'left_gone': {
      const view = views[action.key]
      if (!view?.left) return views
      const messages = view.left.messages.filter((message) => !action.ids.includes(message.id))
      if (messages.length === view.left.messages.length) return views
      if (messages.length > 0) return put(views, action.key, { ...view, left: leftLess(view.left, messages) })
      const { left: _gone, ...rest } = view
      return put(views, action.key, rest)
    }
    case 'stop': {
      const view = views[action.key]
      return view ? put(views, action.key, { ...view, stopPressed: true }) : views
    }
    case 'seen': {
      const view = views[action.key]
      return view?.unseen ? put(views, action.key, { ...view, unseen: false }) : views
    }
    case 'dropped': {
      const view = views[action.key]
      if (!view) return views
      // Only what was left stays of it, and held: nothing goes by itself in a conversation the
      // person has left. The rest is read from its file when it is gone back to.
      if (action.keep === 'left' && view.left) return put(views, action.key, { ...EMPTY_VIEW, partial: true, left: { messages: view.left.messages, how: 'held' } })
      return without(views, action.key)
    }
  }
}

/** The conversations at work, by their ids: a chat that has no id yet is not in the list of conversations. */
export const workingIds = (views: Views): string[] => Object.keys(views).filter((key) => views[key].running && !isDraft(key))
/** The conversations in which a turn ended that the person has not looked at since. */
export const unseenIds = (views: Views): string[] => Object.keys(views).filter((key) => views[key].unseen)
