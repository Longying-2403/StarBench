// The agent loop: send the conversation to the model, run the tools it asks for,
// feed the results back, repeat until it answers without tool calls.
// Nothing in this file depends on Electron.

import type { Written } from '../shared/changed-lines.ts'
import { COMPACTION_DEFAULTS, compactFrom, contextBudget } from '../shared/compaction.ts'
import { continueResult, continueTool, makeView, searchTool } from './active-context.ts'
import type { ActiveContext, Capture } from './active-context.ts'
import { ContextCost } from './context-cost.ts'
import { decisionView } from './decision-view.ts'
import { focusQuestion } from './decision-focus.ts'
import { forResult, loadOf } from './context-adaptive.ts'
import { digest } from './result-store.ts'
import type { CompactionSettings } from '../shared/compaction.ts'
import { LOOK_NOT_DONE, looksFirst } from '../shared/connector-writes.ts'
import type { MergeLook } from '../shared/connector-writes.ts'
import { isReservedToolName } from '../shared/connectors.ts'
import { DEFAULT_PERMISSION_MODE, TOOL_REGISTRATION_CHANGED, VIEW_ONLY_RESULT, rulingFor } from '../shared/permissions.ts'
import type { PermissionMode, Ruling } from '../shared/permissions.ts'
import type { AgentEvent, CompactionMark, CompactionReport, CustomPrompt, PermissionDecision, SessionMove, StoredMessage, ToolCall } from '../shared/types.ts'
import { isLocalAddress } from '../shared/types.ts'
import { ui } from '../shared/ui-text.ts'
import { KEPT_PICTURES, STEP_SHARE, TARGET_SHARE, carriedTokens, dropThinkingOnDocuments, fitTokens, lastSummary, leavePictures, saysTooLong, sendable, storedWeight, windowSaid } from './compaction.ts'
import { compactWithSchemaRetry } from './schema-retry.ts'
import { forInterface, InterfaceError } from './interface-language.ts'
import { languageOf } from './language.ts'
import { movedSummaryNote, withMoveNotes } from './moves.ts'
import { plainMessages, plainReply, plainWeight } from './plain.ts'
import { DocumentsRefused, ImagesRefused, RequestTooLarge, carriesDocuments, pdfWithheld } from './providers/attachments.ts'
import { SEARCH_TOOLS_OF_DEEPSEEK, addsSearchTools } from './providers/chat.ts'
import { adapterFor } from './providers/index.ts'
import type { Connection, ModelReply, ModelRequest, ProviderAdapter } from './providers/index.ts'
import { NoReply, ProviderFailure, ServiceError, ToolsRefused, stopReason } from './providers/types.ts'
import { Repeats, TOLD_FROM, repeatedNote, stuckText, withNote } from './repeats.ts'
import { SummaryError, type SummaryFailure } from './summary-recovery.ts'
import type { CapacityPlan, EvidenceMeter } from './summary-capacity.ts'
import { targetOf } from './sampling.ts'
import type { SamplingRegistry } from './sampling.ts'
import { WRITE_NOT_ALLOWED } from './tools.ts'
import type { CallContext, ToolRegistry } from './tools.ts'
import { estimateTokens, expected, fitParts, fitTo, halves, partsTotal, sentTokens } from '../shared/stats.ts'
import type { CompactionDone, ContextParts, Fit, StepMeasure } from '../shared/stats.ts'
import { whole, wholeText } from '../shared/well-formed.ts'
import { meterStep, weigh } from './meter.ts'
import type { MeterHints } from './meter.ts'
import { watchExchange } from './trace.ts'
import type { ExchangeDraft } from './trace.ts'
import { historyRange } from './memory-history.ts'
import type { TightenedNotes } from './memory-tightened.ts'
import { memoryBoundaryNotice, memorySettingsUnreadText, memoryTightenedUnreadText } from '../shared/memory-history.ts'
import type { MemoryHistorySetting } from '../shared/memory-history.ts'

const MAX_STEPS = 50
/** The least a tool result is given room for, in tokens as guessed, however small the model's context. */
const RESULT_MIN = 200

/** What a turn is told about keeping the conversation within the model's context (compaction.ts). */
export interface RoomOptions {
  limits?: import('../shared/compaction.ts').ContextLimits
  /** How many tokens the context of the model holds, where that is known. */
  window?: number
  /** What the person set: whether the conversation is compacted unasked, and from where on. */
  settings: CompactionSettings
  /** How the app's guesses compared with what the service counted of the requests to this model before, where it said. */
  fit?: Fit
}

export interface TurnOptions {
  activeContext?: ActiveContext
  /** The provider and model this turn talks to. */
  connection: Connection
  workspace: string
  /**
   * Where that folder is to lead, for the whole turn (`HeldFolder` in tools.ts): what the tools do
   * there is held to it. Left out, the folder is to lead to its own path.
   */
  place?: string | null
  /**
   * Conversation so far as it is kept, ending with the new user message. Mutated in place as the
   * turn proceeds. What is sent of it is `sendable(messages)`: less, once it was compacted.
   */
  messages: StoredMessage[]
  /** Extra system prompt text, such as the list of available skills. */
  systemExtra?: string
  /**
   * The conversation's moves to other workspaces (main/moves.ts). The model that writes a summary
   * of it is told of them too (`movedSummaryNote`): the summary stands in the place of the record.
   */
  moves?: readonly SessionMove[]
  /**
   * What the memory tells the model, which goes last in the instructions (main/memory.ts). The
   * same at every step of a turn, and at every turn of a conversation unless the notes it sees
   * changed: the start of the requests stays as it was, for the services' caches.
   */
  memory?: string
  /** The destination's memory setting also applies to memory read in previous turns. */
  memoryHistory?: MemoryHistorySetting
  /** The notes that were kept to this computer after turns may have read them (memory-tightened.ts); 'unknown' while that cannot be told. */
  memoryTightened?: TightenedNotes | 'unknown'
  /** Current remote providers, for the origins of replies in unmarked, older conversations. */
  remoteProviders?: ReadonlySet<string>
  /** A name for this conversation that tells nothing else about it; see `ModelRequest.conversation`. */
  conversation?: string
  /**
   * A plain chat: the model is sent what was said and nothing of the app's. No tools go with the
   * request, be they the app's, a plugin's, an MCP server's or the service's own search, and none
   * is described in words for a server that takes no definitions. The instructions are the
   * person's own for this provider and nothing else, and none at all where they wrote none: not
   * the workspace, not the date, not the list of skills, nothing of the memory. What the
   * conversation holds of earlier tool calls is told in words (plain.ts). The turn is one request,
   * and a call the reply holds all the same is not run. What the person attached still goes, and
   * so do the sampling fields and the thinking effort they chose, and the name of the
   * conversation where a service is sent one (`conversation`): that one says nothing to the model.
   */
  plain?: boolean
  signal: AbortSignal
  /**
   * Whether the app is about to quit (git-work.ts). From then on the turn begins nothing: a tool
   * call that is not running yet is not run, and is answered as after a stop, and once the calls
   * of a step have their answers the model is asked nothing more. What runs by then is not broken
   * off, as a stop would break it off: it goes on for as long as the app does.
   */
  quitting?(): boolean
  /** Read on every model request, so tools added mid-turn are picked up at the next step. */
  tools: Pick<ToolRegistry, 'specs' | 'needsPermission' | 'execute'> &
    Partial<Pick<ToolRegistry, 'list' | 'accessOf' | 'accessFor' | 'permissionKey' | 'refusalOf' | 'writesOf' | 'lookOf'>> & {
      /**
       * Whether a call has to be asked about although the conversation would let it run: a note
       * the memory is to keep that looks as if it holds a secret or personal data, and every call
       * of a tool that writes through a connector. A call the conversation does not let run at all
       * is still not run.
       */
      mustAsk?(name: string, rawArgs: string): boolean
    }
  /** Asked on every model request for the fields plugins add to it, so a changed setting counts from the next step. */
  sampling?: Pick<SamplingRegistry, 'paramsFor'>
  /** Tool registrations the user chose to always allow; owned by the caller so it outlives one turn. */
  alwaysAllowed: Set<string>
  /**
   * What the model may do in this conversation without asking (shared/permissions.ts). Asked
   * before every tool call, so that a change the person makes while the turn runs counts from
   * the next call. Without it, every tool that asks is asked about.
   */
  permissionMode?(): PermissionMode
  /**
   * What the person sent while the turn was at work (插话, interjections.ts), asked for between
   * two steps: once the calls of a step have their answers, and before the model is asked again.
   * Never between a call and its answer. Resolves with their message, which the caller has put at
   * the end of `messages` by then, as it puts the message a turn begins with; or with nothing.
   * It goes to the model with the next request and is part of this turn. Not asked for after a
   * stop, nor in a plain chat, which is one request, nor before the last step a turn may take.
   * It is asked for at once, in a plain chat too, where the person cut a request short to say it
   * (`asking`).
   */
  interjected?(): Promise<Extract<StoredMessage, { role: 'user' }> | undefined>
  /**
   * 立即发送: told with `cut` while a request of the turn is under way that the person may cut
   * short to say something at once, and told with nothing once that request is over, however it
   * ended. After a cut, what had come of the reply is kept as after a stop and none of its calls
   * is run; the turn asks `interjected` for what the person said and makes the request again
   * with that at the end. Where nothing was said after all, the turn ends there. Not offered at
   * the last step a turn may take: no step would be left to answer in. A stop of the whole turn
   * (`signal`) goes before it.
   */
  asking?(cut?: () => void): void
  emit(event: AgentEvent): void
  /** Asks the user whether a tool call may run. */
  requestPermission(call: Extract<AgentEvent, { type: 'permission_request' }>['call']): Promise<PermissionDecision>
  /** Called whenever `messages` reached a consistent state worth persisting. */
  checkpoint(): void
  /** Called when the service would not give this model the faster answers that were asked for, so the choice can be taken back. */
  onFastRefused?(): void
  /**
   * Called when the service would not take the level of thinking chosen for this model and the
   * turn went on without one, so the choice can be taken back.
   */
  onEffortRefused?(): void
  /**
   * Called when the server turned out to take no tool definitions and the turn went on with the
   * tools described in the instructions, so that later turns can start that way (`connection.textTools`).
   */
  onToolsRefused?(): void
  /**
   * Called when the server turned out not to stream replies while tools are offered, so later
   * turns can ask for whole replies from the start (`connection.wholeReplies`).
   */
  onStreamRefused?(): void
  /**
   * Called when the model turned out to take no pictures and the turn went on with the pictures
   * told in words, so that later turns can start that way (`connection.noImages`).
   */
  onImagesRefused?(): void
  /**
   * Called when the service turned down the PDFs of a request, or a request with them stayed too
   * long after the conversation was compacted, and the turn went on with the PDFs told of by where
   * they lie, so that later turns can start that way (`connection.noDocuments`).
   */
  onDocumentsRefused?(): void
  /**
   * Where a record of each request and its reply goes while someone watches (trace.ts). `active`
   * is read before every request, so that watching can begin and end in the middle of a turn;
   * while it is false no record is made.
   */
  trace?: { readonly active: boolean; record(exchange: ExchangeDraft): void }
  /**
   * Where what is measured of the turn goes, while the app keeps count of what conversations
   * cost: each request as its reply ends, and the time each tool took to run. With it, every
   * request is measured and the service is asked what the reply cost. `compacted` is told when
   * the conversation was compacted: what the next request is expected to weigh, and what the
   * summary cost. `wrote` is told of each file the app's own tools wrote.
   */
  onSummaryFailure?(reason: SummaryFailure): void
  onCapacityPlan?(plan: CapacityPlan): void
  onEvidenceCost?: EvidenceMeter
  stats?: { step(measure: StepMeasure): void; tool(ms: number): void; compacted?(done: CompactionDone): void; attempt?(cost: StepMeasure): void; wrote?(write: Written): void }
  /**
   * With it, the conversation is kept within the model's context: tool results are cut to fit
   * as they come, and the conversation is compacted when it has grown to the line drawn here, or
   * when the service says it no longer fits. Without it, nothing of that is done.
   */
  room?: RoomOptions
}

/** The date where the person is. Told to the model as it stands on their calendar, not as it is in Greenwich. */
export function today(now = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** What the system prompt is made from. */
export interface PromptParts {
  workspace: string
  /** The model in use as the settings name it, and the provider it is asked from, so that it can say what it is. */
  model?: { id: string; provider?: string }
  /** The person's own instructions for the provider in use. */
  custom?: CustomPrompt
  /** What goes after the instructions, such as the list of skills. */
  extra?: string
  /** What the memory tells the model: last of all, after the skills, also where the person's own instructions stand in place of the app's. */
  memory?: string
  /** The language the person writes in, where their writing shows it (`languageOf`): the model is asked to think in it. */
  language?: string
  /** The model can search the web with its service's own tool (`Connection.webSearch`). */
  webSearch?: boolean
  /** That search adds tools under names of its own, as DeepSeek's does (`addsSearchTools`): the line on the search then tells of two groups of tools. */
  searchAddsTools?: boolean
  /** The request defines tools of connected services (`mcp__server__tool`). Told in that line as a yes or a no, never by a name. */
  serviceTools?: boolean
}

/**
 * What the model is told about questions like "who are you?". Two things were learned from real
 * models. A prompt that opens with "You are a coding agent" is taken for a name, and the model
 * says it is "a coding agent". And left to its memory, a model may name another one altogether,
 * or say it was not told: so it is told which model the settings name.
 */
function askedWho(parts: PromptParts): string {
  const name = parts.model
    ? 'name the model in use given above instead of answering from memory'
    : 'say what model you are, as you would anywhere'
  return `What this prompt describes is your job in this app, not who you are. When asked who you are or which model you are, ${name}, and say that you are working in StarBench.`
}

/**
 * What the model is told about the language of its thinking, which the person reads as well as
 * the answer. Learned from a real model that thinks in English by habit (DeepSeek): "answer in
 * the language the user writes in" does not reach the thinking, and neither does a mild "think in
 * it too", nor a prompt that is in Chinese throughout. Asked with weight but left to see the
 * language for itself, it thought in Chinese in three tries of seven. Told as a fact which
 * language the person writes in, as here, it did in every try with Chinese, at the highest effort
 * and between tool calls too. With Korean it did in one try of two.
 *
 * The answer is not spoken of: it follows what the person wrote last, as the instructions say
 * elsewhere, while this language is that of the conversation (`languageOf`).
 */
function thinkingIn(language: string): string {
  return `IMPORTANT: The user writes in ${language}. Write your reasoning (your thinking before the answer) in ${language} as well, never in English.`
}

/** What the model has to know about where it runs, whoever wrote the rest of the prompt: the tools depend on it. */
function surroundings(parts: PromptParts): string[] {
  const shell = process.platform === 'win32' ? 'PowerShell' : '/bin/sh'
  return [`Workspace root: ${parts.workspace}`, `Operating system: ${process.platform}`, `Shell used by run_command: ${shell}`, `Today's date: ${today()}`]
}

/** When the model is to search and what it is to name: the same whatever the service. */
const SEARCH_WHEN = 'whenever the answer may have changed since your training or you are not sure, and name the pages you relied on.'

/**
 * The line on the service's own search. The search tool is the service's own and comes with the
 * service's own instructions; this says when to reach for it here, and that it is there at all.
 * Told only that it could search with its service's own tools, deepseek-flash answered in 9 tries
 * of 24 that it had no web access (2026-11-24, asked for the latest Electron release, at high and
 * low effort). With the search told apart from the app's tools and the access said outright, it
 * searched in all 16; questions it searched for anyway went on as before.
 *
 * DeepSeek has a line of its own. It turns its search into four tools of its own, which the model
 * is told of in a place apart, and with many functions in the request (41; not with 24) the model
 * took those four for all it had: asked about a repository of the user's with the GitHub connector
 * there, deepseek-flash called a function of the request in 1 try of 6 and went to the web in the
 * others (2026-12-15). The line above was no help: of the request's functions it names the ones
 * for files and commands only. Told that two groups of tools are there, and that the second does
 * not stand in place of the first, it called one in 5 tries of 6.
 *
 * Nothing but fixed words goes into the line. The four names are the app's own
 * (`SEARCH_TOOLS_OF_DEEPSEEK`); of the tools of connected services it says only that there are
 * some, never a name or a description that a server gave. That what such a service holds is asked
 * of its own tools and not of the web is asked of the model: nothing holds the model to it.
 */
function searchLine(parts: PromptParts): string {
  if (!parts.searchAddsTools)
    return `- Web search is on in this conversation. Besides this app's tools for files and commands, the service you run on gives you its own tools to search the web and read pages, so you do have internet access. Use them ${SEARCH_WHEN}`
  const theirs = parts.serviceTools ? ', and the tools of connected services, whose names begin with mcp__' : ''
  const there = parts.serviceTools ? " For what a connected service holds, such as the user's own repositories, call that service's tools instead of searching the web." : ''
  return `- Web search is on in this conversation. You have two groups of tools here, and you can call both directly: every function defined in this request (this app's tools for files and commands${theirs}), and the tools that the service you run on adds by itself to search the web and read pages (${SEARCH_TOOLS_OF_DEEPSEEK.join(', ')}), so you do have internet access. That second group does not replace the first: a function defined in this request is there and works. Use the web tools ${SEARCH_WHEN}${there}`
}

/** The app's own instructions, with what it knows of the model and its surroundings in their place. */
function ownInstructions(parts: PromptParts): string {
  const model = parts.model ? [`Model in use: ${parts.model.id}${parts.model.provider ? ` (provider: ${parts.model.provider})` : ''}`] : []
  // Last, where it was when real models were tried with it.
  const thinking = parts.language ? ['', thinkingIn(parts.language)] : []
  const web = parts.webSearch ? [searchLine(parts)] : []
  return [
    'You are working as a coding agent inside StarBench, a desktop app on the user\'s computer.',
    'You help with software tasks by reading and editing files and running commands through the provided tools.',
    '',
    ...model,
    ...surroundings(parts),
    '',
    'Guidelines:',
    '- All file paths are relative to the workspace root; you cannot access files outside it.',
    '- Look before you change: read a file before editing it, and inspect the project before making assumptions.',
    '- Prefer edit_file for changes to existing files; use write_file for new files.',
    '- The user approves file changes and commands individually. If a request is denied, do not retry it unchanged; adjust or ask.',
    '- When the work is done, reply with a short summary of what changed. Answer in the language the user writes in.',
    ...web,
    `- ${askedWho(parts)}`,
    ...thinking
  ].join('\n')
}

/**
 * The system prompt. The person's own instructions follow the app's, or stand in their place;
 * then nothing of the app's is left but the surroundings. The name of the model is not among
 * what is left: a prompt written for a model of one's own says who that model is. Nor is the
 * language to think in: that is an instruction, and the instructions are now the person's.
 */
export function systemPrompt(parts: PromptParts): string {
  const custom = parts.custom?.text.trim()
  const sections = custom && parts.custom?.replace ? [custom, surroundings(parts).join('\n')] : [ownInstructions(parts), ...(custom ? [custom] : [])]
  if (parts.extra) sections.push(parts.extra)
  if (parts.memory) sections.push(parts.memory)
  return sections.join('\n\n')
}

/**
 * The app's own instructions as the page shows them, with words where the model, the workspace
 * and the language of a conversation would be. The line about the language is shown although a
 * conversation in a language that is not named has none: it is the one a prompt of the person's
 * own, put in place of this one, would have to bring along.
 */
export function builtinPrompt(): string {
  return ownInstructions({
    workspace: '<the workspace folder of the conversation>',
    model: { id: '<the model chosen>', provider: '<its provider>' },
    language: '<the language of the conversation>'
  })
}

/** Result texts the UI recognises to label a call as cancelled or refused. */
const CANCELLED = 'Cancelled by user'
const DENIED = 'The user denied this tool call.'
/** The results of calls that were not run. The page knows them by being exactly this, so nothing is added to them. */
const NOT_RUN: ReadonlySet<string> = new Set([CANCELLED, DENIED, VIEW_ONLY_RESULT])

/** Produces the result of one tool call. Always resolves: every call needs a result, or the next request is rejected. `nowSays` is told what the file says that the call wrote. */
async function runToolCall(call: ToolCall, opts: TurnOptions, resultTokens: number | undefined, writes: { asked: number }, nowSays: (text: string) => void, capture?: CallContext['capture']): Promise<string> {
  // Nor is anything begun, or asked about, once the app is about to quit.
  if (opts.signal.aborted || opts.quitting?.()) return CANCELLED
  // What the conversation is set to says whether the call is run, asked about, or not run at all.
  // Judged by the call where the tools can (a write into `.git` is more than an edit), else by the tool.
  const folder = { workspace: opts.workspace, place: opts.place === undefined ? opts.workspace : opts.place }
  const keyOf = (): string => opts.tools.permissionKey?.(call.name) ?? call.name
  const key = keyOf()
  const access =
    (await opts.tools.accessFor?.(call.name, call.arguments, folder)) ??
    opts.tools.accessOf?.(call.name) ??
    (opts.tools.needsPermission(call.name) ? 'other' : 'read')
  const ruling: Ruling = rulingFor(opts.permissionMode?.() ?? DEFAULT_PERMISSION_MODE, access)
  if (ruling === 'refuse') return VIEW_ONLY_RESULT
  // A call that would not be sent whatever the answer is not asked about: the model is told what
  // is wrong with it (a tool that writes through a connector, tools.ts `refusalOf`).
  const unfit = opts.tools.refusalOf?.(call.name, call.arguments) ?? null
  if (unfit !== null) return unfit
  // Asked about whatever was allowed for the conversation: what the call holds is what it is asked about.
  const forced = opts.tools.mustAsk?.(call.name, call.arguments) === true
  if (keyOf() !== key) return TOOL_REGISTRATION_CHANGED
  // Whether the person was asked about this very call as a write, and said yes: the tools that
  // write through a connector are run only with that (tools.ts `execute`).
  let allowedWrite = false
  // What the person is shown of a call that the app looked into by itself first (merging).
  let shown: MergeLook | undefined
  // A question about a write is marked as one, for the card: by what the tool was registered with,
  // never by its name.
  const writing = forced ? opts.tools.writesOf?.(call.name) : undefined
  // A tool of a name that only the tools that write through a connector have is asked about as a
  // write or not at all: where that cannot be done here (whatever hands the tools on did not hand
  // on what the question needs), nobody is asked about a call that would not be sent after a yes.
  if (!writing && isReservedToolName(call.name) && opts.tools.needsPermission(call.name)) return `Error: ${WRITE_NOT_ALLOWED}`
  if (writing && looksFirst(writing.tool)) {
    // Looked into before anyone is asked, and after the call passed what is asked of its
    // arguments: a call that is not run here, or not fit, sends nothing, this look neither.
    const looked = (await opts.tools.lookOf?.(call.name, call.arguments, opts.signal)) ?? null
    if (opts.signal.aborted || opts.quitting?.()) return CANCELLED
    // Not looked into: then there is nothing to show, and such a call is asked about with what was found or not at all.
    if (looked === null) return `Error: ${LOOK_NOT_DONE}`
    if ('refusal' in looked) return looked.refusal
    if (keyOf() !== key) return TOOL_REGISTRATION_CHANGED
    shown = looked.seen
  }
  if (forced || (ruling === 'ask' && !opts.alwaysAllowed.has(key))) {
    // The count is of the questions about writes in this turn.
    const asked: Parameters<TurnOptions['requestPermission']>[0] = writing ? { ...call, write: { ...writing, nth: ++writes.asked, ...(shown ? { merge: shown } : {}) } } : call
    // The answer to a question that was asked stands, whatever the setting was changed to meanwhile.
    const decision = await opts.requestPermission(asked)
    // A stop while the prompt was open ends the wait; that is a cancellation, not a refusal.
    if (opts.signal.aborted) return CANCELLED
    // Only a yes runs the call: an answer of any other kind is none.
    if (decision !== 'allow' && decision !== 'always') return DENIED
    if (keyOf() !== key) return TOOL_REGISTRATION_CHANGED
    if (decision === 'always' && !forced) opts.alwaysAllowed.add(key)
    allowedWrite = writing !== undefined
  }
  // Looked at once more right before the call would run: the app can have been told to quit while
  // the folder was looked at, or while the person was asked. Their yes does not run it then.
  if (opts.quitting?.()) return CANCELLED
  // The time the tool takes to run, which begins once it was allowed. Many tools take less than a millisecond.
  const started = performance.now()
  let waitingForConfirmation = 0
  try {
    const context: CallContext = { ...folder, signal: opts.signal, ...(opts.stats?.wrote ? { wrote: opts.stats.wrote } : {}), ...(allowedWrite ? { allowedWrite } : {}), ...(allowedWrite && shown ? { shown } : {}) }
    if (capture) context.capture = capture
    if (call.name === 'read_file' && resultTokens !== undefined) context.resultTokens = resultTokens
    if (call.name === 'write_file' || call.name === 'edit_file') context.nowSays = nowSays
    // What read_file says of a file that is no text suggests a command only where one can run.
    if (call.name === 'read_file') context.commandsRun = rulingFor(opts.permissionMode?.() ?? DEFAULT_PERMISSION_MODE, 'other') !== 'refuse'
    if (call.name === 'remember' || call.name === 'forget') {
      context.confirmMemory = async (memoryBefore, memorySensitive) => {
        if (opts.signal.aborted || opts.quitting?.()) return false
        const askedAt = performance.now()
        try {
          const choice = await opts.requestPermission({ ...call, memoryBefore, memorySensitive })
          return !opts.signal.aborted && !opts.quitting?.() && (choice === 'allow' || choice === 'always')
        } finally {
          waitingForConfirmation += performance.now() - askedAt
        }
      }
    }
    return await opts.tools.execute(call.name, call.arguments, context)
  } finally {
    opts.stats?.tool(Math.max(0, performance.now() - started - waitingForConfirmation))
  }
}

/** Says of each tool where it comes from, for telling the weight of the app's own tools from that of the others. */
function toolKinds(tools: TurnOptions['tools']): (name: string) => 'builtin' | 'plugin' | 'mcp' {
  const sources = new Map((tools.list?.() ?? []).map((tool) => [tool.name, tool.source]))
  return (name) => {
    const source = sources.get(name) ?? 'builtin'
    return source === 'builtin' ? 'builtin' : source.startsWith('mcp:') ? 'mcp' : 'plugin'
  }
}

const statusOf = (err: unknown): unknown => (typeof err === 'object' && err !== null ? (err as { status?: unknown }).status : undefined)

/**
 * A request with every text in it whole (shared/well-formed.ts): what the model is told, the
 * conversation, and what is said of the tools. Half a character anywhere in it makes a body that
 * services turn down, at this request and at every one after it for as long as the conversation
 * holds that half: a result an earlier version cut in the middle of an emoji, or one a tool
 * brought. Every request goes out through `ask`, whichever format the service takes, so this is
 * the one place where that is put right; the conversation itself is left as it is kept.
 */
export function sound(request: ModelRequest): ModelRequest {
  const system = whole(request.system)
  const messages = wholeText(request.messages)
  const tools = wholeText(request.tools)
  if (system === request.system && messages === request.messages && tools === request.tools) return request
  return { ...request, system, messages, tools }
}

/**
 * Makes one request to the model. A provider that is signed in to is asked for a token that is
 * good now; should the service turn that one down before anything arrived, a new one is
 * fetched and the request made once more.
 */
async function ask(adapter: ProviderAdapter, asked: ModelRequest): Promise<ModelReply> {
  const request = sound(asked)
  const { plan } = request.connection
  if (!plan) return adapter.complete(request)
  let arrived = false
  const withToken = (apiKey: string): ModelRequest => ({
    ...request,
    connection: { ...request.connection, apiKey },
    onText: (delta) => ((arrived = true), request.onText(delta)),
    onReasoning: (delta) => ((arrived = true), request.onReasoning(delta))
  })
  const token = await plan.token()
  try {
    return await adapter.complete(withToken(token))
  } catch (err) {
    if (statusOf(err) !== 401 || arrived || request.signal.aborted) throw err
    const fresh = await plan.token(token)
    // The same token again means there was no newer one to be had.
    if (fresh === token) throw err
    return adapter.complete(withToken(fresh))
  }
}

/** There was a reply to what was asked aside, and it was cut short or the request declined: it is not to be used. The message says why. */
export class ReplyStopped extends ProviderFailure {}

/**
 * Asks a model one thing that is no part of a conversation, and resolves with what it wrote: the
 * name a conversation is to go by (title.ts), or a word to show that the model can be reached at
 * all (try-provider.ts, which wants `once`: see `ModelRequest`). The model is given no tools and no
 * search, and is not asked for faster answers at their price. Nobody reads the reply as it comes,
 * so it is taken whole or not at all (`ModelRequest.unattended`). Rejects when the service
 * refuses, and with `ReplyStopped` when it cut the reply short. `measured` hears what the request cost, where the app keeps
 * count of what the services were asked (main/usage.ts).
 */
export async function askAside(job: {
  connection: Connection
  system: string
  text: string
  signal: AbortSignal
  once?: boolean
  trace?: TurnOptions['trace']
  measured?: (measure: StepMeasure) => void
}): Promise<string> {
  const connection: Connection = { ...job.connection, fast: false, webSearch: false }
  const watch = job.trace?.active ? watchExchange(connection) : undefined
  const meter = job.measured ? meterStep(connection) : undefined
  const bare: ModelRequest = {
    connection,
    system: job.system,
    messages: [{ role: 'user', content: job.text }],
    tools: [],
    unattended: true,
    ...(job.once ? { once: true } : {}),
    signal: job.signal,
    onText: () => {},
    onReasoning: () => {}
  }
  const watched = watch ? watch.over(bare) : bare
  const reply = await ask(adapterFor(connection.kind), meter ? meter.over(watched) : watched).catch((err: unknown) => {
    if (watch) job.trace?.record(watch.failed(err))
    throw err
  })
  if (watch) job.trace?.record(watch.done(reply))
  if (meter) job.measured?.(meter.done())
  if (reply.stopped) throw new ReplyStopped(reply.stopped, reply.pageReason)
  return reply.message.content
}

/** What a turn, or a compaction asked for by hand, knows of the conversation it works on, as it goes. */
interface Talk {
  /** Estimated on the outgoing request, replaced by reported input when available. */
  loadTokens?: number
  cost?: ContextCost
  opts: TurnOptions
  /** The first transcript entry available to this model for this turn or manual compaction. */
  contextStart: number
  adapter: ProviderAdapter
  /** The connection as it is now: a turn learns things about it on the way (see `requestOf` and `runTurn`). */
  connection: Connection
  /** The person writes nothing more while the turn runs, so their language is the same at every step of it. */
  language: string | undefined
  /** How many tokens the model's context holds, as far as known: told beforehand, or said by the service when it refused a request. */
  window: number | undefined
  /** How the app's guesses compare with what the service counts, as far as it has told (`Fit` in shared/stats.ts). */
  fit: Fit | undefined
  /**
   * A summary was called for in this turn and could not be had. It is not asked for again at every
   * step that follows, each time for nothing; a request the service refuses as too long still is.
   */
  summaryFailed?: boolean
  /**
   * The mark of a compaction made just before a request of this turn. What it says the
   * conversation weighs now is a guess; that request is the compacted conversation and nothing
   * else, so what the service counts of it is put in the place of the guess.
   */
  uncounted?: CompactionMark
  /**
   * The signal of the request under way, where it has one of its own: ended by a stop of the
   * turn, and by the person cutting this one request short (`TurnOptions.asking`).
   */
  asking?: AbortSignal
  /**
   * While a request is tried with fewer pictures than the conversation has (`tryFewer`): the
   * messages as they go then, which are copies, and what makes the conversation itself like that.
   * It is called at the first sign that the service took the request. Until then nothing is
   * changed, saved or shown, so that no picture is given up for a request that failed all the same.
   */
  trying?: { messages: StoredMessage[]; taken(): void }
  /** What the turn has asked for and been told, for noticing a model that goes round (repeats.ts). */
  repeats?: Repeats
}

/** The part of the conversation that is available to this model, as it is kept. */
function keptOf(talk: Talk): StoredMessage[] {
  return talk.contextStart ? talk.opts.messages.slice(talk.contextStart) : talk.opts.messages
}

/** The same as requests are made from it: as it is kept, or as it is being tried. */
function historyOf(talk: Talk): StoredMessage[] {
  return talk.trying?.messages ?? keptOf(talk)
}

function talkOf(opts: TurnOptions, start: number): Talk {
  return {
    cost: opts.activeContext?.economy ? new ContextCost(opts.activeContext.rates) : undefined,
    opts,
    contextStart: start,
    adapter: adapterFor(opts.connection.kind),
    connection: opts.connection,
    language: languageOf(start ? opts.messages.slice(start) : opts.messages),
    window: opts.room?.window,
    fit: opts.room?.fit
  }
}

/** The parts of a request that are the same at every step of a turn: the instructions, the tools, and what the memory tells. */
const FIXED_PARTS = ['system', 'custom', 'skills', 'memory', 'tools', 'pluginTools', 'mcpTools'] as const

/**
 * The most a PDF may be guessed to weigh and still go to the model as it is (`Connection.pdfRoom`):
 * what the model's context holds, a twentieth kept for the reply, less what the instructions, the
 * tools and the memory take. No compaction could make room for a larger one. Undefined where the
 * size of the context is not known.
 */
function pdfRoomOf(talk: Talk): number | undefined {
  if (talk.window === undefined) return undefined
  const parts = weigh(requestOf(talk), hintsOf(talk))
  const fixed = FIXED_PARTS.reduce((sum, part) => sum + (parts[part] ?? 0), 0)
  return Math.max(0, Math.floor(talk.window * 0.95) - fixed)
}

/** The talk, with how much one PDF may weigh set on its connection (`pdfRoomOf`). */
function fitPdfs(talk: Talk): Talk {
  const pdfRoom = pdfRoomOf(talk)
  if (pdfRoom !== undefined) talk.connection = { ...talk.connection, pdfRoom }
  return talk
}

/** What plugins add to a request to this connection. */
function samplingOf(opts: TurnOptions, connection: Connection): ModelRequest['sampling'] {
  return opts.sampling?.paramsFor(targetOf(connection))
}

/** The tools of a turn that has none: nothing to offer, and nothing that runs. */
const NO_TOOLS: TurnOptions['tools'] = {
  specs: () => [],
  needsPermission: () => true,
  execute: async () => 'Error: this conversation has no tools.'
}

/** What a plain chat is made from: the turn it was asked as, less the tools and what the app would add to the instructions. */
function plainTurn(opts: TurnOptions): TurnOptions {
  const { systemExtra: _skills, memory: _memory, ...rest } = opts
  return { ...rest, tools: NO_TOOLS }
}

/** What tells the parts of a request apart when it is weighed. */
function hintsOf(talk: Talk): MeterHints {
  return { custom: talk.connection.prompt?.text, skills: talk.opts.systemExtra, memory: talk.opts.memory, toolKind: toolKinds(talk.opts.tools) }
}

/** The next request, as things stand now. */
function requestOf(talk: Talk): ModelRequest {
  const { opts } = talk
  const plain = opts.plain === true
  // A plain chat offers no search of the service's and writes no tools into the instructions,
  // whatever the connection was set to or has learned: the adapters go by these two.
  const connection: Connection = plain ? { ...talk.connection, webSearch: false, textTools: false } : talk.connection
  // What is kept, less what was compacted away. A conversation moved to another folder has a word of
  // the app in front of the first message after each move (main/moves.ts), put in before what was
  // compacted is taken away; a plain chat has nothing of the app's.
  const context = historyOf(talk)
  let view: readonly StoredMessage[] = context
  if (!plain && !opts.moves?.length) {
    if (opts.activeContext?.decisionRead)
      view = decisionView(context, lastSummary(context), opts.activeContext.decisionRead)
    else if (opts.activeContext?.decisionFocus)
      view = focusQuestion(context, lastSummary(context))
  }
  const kept = sendable(plain ? context : withMoveNotes(view, opts.moves))
  // Asked for once: the instructions say whether tools of connected services are among them.
  const tools = plain ? [] : [...opts.tools.specs()]
  const active = opts.activeContext
  if (
    active?.filter &&
    !plain &&
    ((!active.adaptive && talk.connection.kind === 'anthropic') ||
      context
        .slice(lastSummary(context) + 1)
        .some(
          (m) => m.role === 'tool' && m.cleared === undefined && m.viewV1?.scope === active.scope &&
            m.viewV1.sessionId === active.sessionId && m.viewV1.text.includes('read_tool_result ' + m.viewV1.resultId)
        )) &&
    !tools.some((t) => t.name === continueTool.name)
  ) {
    tools.push(active.adaptive ? { ...continueTool, description: 'Read saved result lines from 1-based offset. charOffset counts code points.' } : continueTool)
    if (active.index && !tools.some(t => t.name === searchTool.name))
      tools.push(active.adaptive ? { ...searchTool, description: 'Find literal case-sensitive text in saved output. Returns numbered snippets.' } : searchTool)
  }
  if (
    active?.dedupe && !active.adaptive &&
    (active.verify || talk.connection.kind === 'anthropic' ||
      context.slice(lastSummary(context) + 1).some((m) => m.role === 'tool' && m.viewV1?.range && m.cleared === undefined))
  ) {
    const i = tools.findIndex((t) => t.name === 'read_file')
    if (i >= 0) {
      const params = tools[i].parameters
      tools[i] = {
        ...tools[i],
        parameters: {
          ...params,
          properties: {
            ...(params.properties as object),
            ...(active.verify
              ? { mode: { type: 'string', enum: ['auto', 'verify', 'full'],
                  description: 'All modes read current disk contents. Default auto. Use verify after edits (diff or unchanged is verified). Only use full if you need the entire page again.' } }
              : { force: { type: 'boolean', description: 'Repeat full page even if unchanged' } })
          }
        }
      }
    }
  }
  /** Tells the page of something of the reply. The first of it says that the service took the request. */
  const tell = (event: AgentEvent): void => {
    talk.trying?.taken()
    opts.emit(event)
  }
  return {
    connection,
    // In a plain chat the person's own instructions, as they wrote them, or none.
    system: plain
      ? (connection.prompt?.text.trim() ?? '')
      : systemPrompt({
          workspace: opts.workspace,
          model: { id: connection.model, provider: connection.providerName },
          custom: connection.prompt,
          extra: opts.systemExtra,
          memory: opts.memory,
          language: talk.language,
          webSearch: connection.webSearch,
          searchAddsTools: addsSearchTools(connection),
          serviceTools: tools.some((tool) => tool.name.startsWith('mcp__'))
        }),
    messages: plain ? plainMessages(kept) : kept,
    tools,
    sampling: samplingOf(opts, connection),
    ...(opts.conversation ? { conversation: opts.conversation } : {}),
    signal: talk.asking ?? opts.signal,
    onText: (text) => tell({ type: 'text_delta', text }),
    onReasoning: (text) => tell({ type: 'reasoning_delta', text }),
    onRewrite: (shown) => tell({ type: 'assistant_rewrite', ...shown }),
    onWebActivity: (activity) => tell({ type: 'web_activity', activity }),
    onCited: (cited) => tell({ type: 'cited', cited }),
    onFastRefused: () => {
      // Not asked again for the rest of the turn: it would be refused at every step.
      talk.connection = { ...talk.connection, fast: false }
      opts.emit({
        type: 'notice',
        code: 'fast-mode-refused',
        message: 'The service does not offer Fast Mode for this model here. It was switched off and the message sent at the usual speed.'
      })
      opts.onFastRefused?.()
    },
    onEffortRefused: (said) => {
      // Not named again for the rest of the turn: it would be refused at every step.
      talk.connection = { ...talk.connection, reasoningEffort: 'default' }
      opts.emit({
        type: 'notice',
        code: 'effort-refused',
        message: 'The service does not take the level of thinking chosen for this model. The message was sent without one, and the choice was taken back.',
        detail: said
      })
      opts.onEffortRefused?.()
    },
    onStreamRefused: () => {
      // Asked for in one piece from here on: streaming would fail again at every step.
      talk.connection = { ...talk.connection, wholeReplies: true }
      opts.emit({
        type: 'notice',
        code: 'stream-refused',
        message: 'This model server cannot stream a reply while tools are offered, so each reply appears all at once when it is finished. Nothing moving for a while is normal.'
      })
      opts.onStreamRefused?.()
    }
  }
}

/**
 * A message as the page is handed it when the whole conversation is: without what a service
 * wants back to carry on from it (signed thinking, encrypted reasoning), which the page neither
 * shows nor needs, and which can weigh as much as the conversation itself.
 */
function forPage(message: StoredMessage): StoredMessage {
  if (message.role !== 'assistant' || message.origin?.replay === undefined) return message
  const { replay: _kept, ...origin } = message.origin
  return { ...message, origin }
}

/**
 * What a request weighs beyond its messages, and what each message weighs as it is sent, where
 * the whole is expected to be counted as `weight.tokens`. A message weighs its text; a reply of
 * this provider's weighs, beyond its text, a share of what the service counted for writing it
 * (`origin.tokens`): the thinking, which a service may keep with the reply and count again each
 * time the reply is sent back. How much of that it does is not asked but read from the count:
 * what the count holds beyond the instructions, the tools and the text is that thinking, as far
 * as there is thinking to account for it. One service counts all of it (xAI: a reply of 300
 * tokens with 10,900 of thinking made the next request 11,200 heavier), another none.
 */
function weigher(talk: Talk, parts: ContextParts, weight: { tokens: number; scale: number }): { base: number; weigh(message: StoredMessage): number } {
  // In a plain chat a message weighs what it is sent as there (plain.ts): a tool's result cut
  // short, a reply as its text, and no thinking that comes back with it. Weighed as in a turn
  // with tools, the messages would not add up to the request, and clearing old results would
  // seem to free what was never sent.
  const plain = talk.opts.plain === true
  // A PDF weighs what goes for it to the connection as it is now: a refusal of PDFs changes that within the turn.
  const text = (message: StoredMessage): number => weight.scale * (plain ? plainWeight(message, talk.connection) : storedWeight(message, talk.connection))
  const beyond = (message: StoredMessage): number =>
    !plain && message.role === 'assistant' && message.origin?.tokens && message.origin.provider === talk.connection.provider ? Math.max(0, message.origin.tokens - text(message)) : 0
  let visible = 0
  let hidden = 0
  for (const message of sendable(historyOf(talk))) {
    visible += text(message)
    hidden += beyond(message)
  }
  // What the instructions and tools weigh: known where a request held nothing else, and otherwise taken at the guess.
  const guessed = halves(parts).base
  const fixed = talk.fit?.pinned !== undefined ? talk.fit.base * guessed : guessed
  const share = hidden > 0 ? Math.min(1, Math.max(0, (weight.tokens - fixed - visible) / hidden)) : 0
  return { base: Math.max(0, weight.tokens - visible - share * hidden), weigh: (message) => text(message) + share * beyond(message) }
}

/**
 * Why room is made: the conversation has grown `full` to the line drawn for it, the person
 * `asked` for it, or the service `refused` a request as too long, or as too `large` in bytes
 * with no picture in it that could be left out. The last says nothing of how many tokens the
 * model takes, or of how the app's guesses compare with what the service counts.
 */
type Why = 'full' | 'asked' | 'refused' | 'large'

/**
 * What follows once room was made in the conversation (`mark` says how): the numbers of the
 * conversation are brought up to date, it is saved, and the page is told. `cost` is what the
 * request for a summary took, where one was made; `follows` says that a request comes at once.
 */
function roomMade(talk: Talk, mark: CompactionMark, follows: boolean, cost?: StepMeasure): void {
  const { opts } = talk
  // The answers of this turn that are not sent any more: the model may well ask for those again.
  // sendable projects tool messages into fresh objects. Keep the original identities for repeat tracking.
  const kept = keptOf(talk)
  talk.repeats?.keepSent(new Set(kept.slice(lastSummary(kept) + 1).filter(m => m.role === 'tool' && m.cleared === undefined)))
  // The next request is not the last one grown: what it weighs says nothing of what was added since.
  if (talk.fit?.last) {
    const { last: _gone, ...kept } = talk.fit
    talk.fit = kept
  }
  // What the next request is expected to weigh, part by part. The parts are text; what the mark
  // says beyond their sum is the thinking kept with the replies that are still sent, and goes to the messages.
  const left = fitParts(weigh(requestOf(talk), hintsOf(talk)), talk.fit)
  const beyond = mark.after - partsTotal(left)
  if (beyond > 0) left.messages = (left.messages ?? 0) + beyond
  opts.stats?.compacted?.({
    parts: left,
    provider: talk.connection.provider,
    model: talk.connection.model,
    ...(talk.fit ? { fit: talk.fit } : {}),
    ...(cost ? { cost } : {}),
    ...(mark.pictures ? { pictures: true } : {})
  })
  talk.uncounted = follows ? mark : undefined
  // After the numbers were brought up to date: they are saved with the conversation.
  opts.checkpoint()
  // All of it, and not what changed: the page rebuilds what it shows, with the mark in its place.
  opts.emit({ type: 'compacted', messages: opts.messages.map(forPage) })
}

/** A message of its own as far as `leavePictures` changes one; the pictures themselves are not copied. */
function copyOf(message: StoredMessage): StoredMessage {
  if (message.role === 'user' && message.attachments) return { ...message, attachments: message.attachments.map((file) => ({ ...file })) }
  if (message.role === 'assistant' && message.origin) return { ...message, origin: { ...message.origin } }
  return message
}

/**
 * Has the next request made with the older pictures of the conversation left out, but for `share`
 * of them (`leavePictures` in compaction.ts). Once the service has taken it, the same is done to
 * the conversation, and the page and its numbers are told (`Talk.trying`). Returns how many are left out.
 */
function tryFewer(talk: Talk, share: number): number {
  const weighed = (): ContextParts => weigh(requestOf(talk), hintsOf(talk))
  const parts = weighed()
  const { tokens, scale } = expected(parts, talk.fit)
  const at = Date.now()
  const kept = keptOf(talk)
  const messages = kept.map(copyOf)
  const pictures = leavePictures(messages, share, at)
  const taken = (): void => {
    talk.trying = undefined
    // The model turned out to take no pictures at all: it is told of every one of them now, and none is given up.
    if (talk.connection.noImages) return
    leavePictures(kept, share, at)
    // Above the message that is being answered, where nothing of an answer is there yet: sent
    // again, it finds the mark still there, and nothing is turned down for its size once more.
    const { messages: stored } = talk.opts
    stored.splice(stored.at(-1)?.role === 'user' ? stored.length - 1 : stored.length, 0, mark)
    roomMade(talk, mark, true)
  }
  talk.trying = { messages, taken }
  const mark: CompactionMark = {
    role: 'compaction',
    at,
    before: tokens,
    after: Math.max(0, tokens - Math.round(scale * (partsTotal(parts) - partsTotal(weighed())))),
    ...(talk.window !== undefined ? { window: talk.window } : {}),
    rough: true,
    pictures
  }
  return pictures
}

/**
 * Compacts the conversation where that is called for (compaction.ts), and tells the page and the
 * numbers of the conversation what was done. Resolves with whether anything was.
 */
async function makeRoom(talk: Talk, why: Why, refusal?: unknown): Promise<CompactionReport> {
  const { opts } = talk
  if (!opts.room || (why === 'full' && talk.summaryFailed)) return { done: false }
  const history = historyOf(talk)
  if (!history.length) return { done: false }
  // An error that says how much the model takes is the best word there is on it.
  if (why === 'refused') {
    const reported = windowSaid(refusal)
    if (reported && (opts.activeContext?.budget || !talk.window)) talk.window = Math.min(talk.window ?? Infinity, reported)
  }
  const parts = weigh(requestOf(talk), hintsOf(talk))
  let weight = expected(parts, talk.fit)
  const from = opts.activeContext?.budget
    ? contextBudget(opts.room.settings, talk.window, opts.room.limits).threshold
    : compactFrom(opts.room.settings, talk.window)
  let limit: number
  if (why === 'full') {
    if (from === undefined || weight.tokens < from) return { done: false }
    limit = Math.floor(from * TARGET_SHARE)
  } else if (why === 'asked') {
    // Under the line a compaction made unasked aims for, and in any case a good deal less than there is now.
    limit = Math.floor(Math.min(from === undefined ? Infinity : from * TARGET_SHARE, weight.tokens * 0.8))
  } else {
    // The service counts more than was guessed here: the guess is brought up to what it must be at the least.
    if (why === 'refused' && talk.window !== undefined && weight.tokens > 0 && weight.tokens < talk.window) {
      const more = Math.min(4, (talk.window * 1.05) / weight.tokens)
      talk.fit = { base: (talk.fit?.base ?? 1) * more, said: (talk.fit?.said ?? 1) * more }
      weight = expected(parts, talk.fit)
    }
    limit = Math.floor(weight.tokens * 0.5)
  }

  let cost: StepMeasure | undefined
  let summarizing = false
  const weights = weigher(talk, parts, weight)
  const result = await compactWithSchemaRetry({
    active: opts.activeContext,
    onSummaryFailure: opts.onSummaryFailure,
    onCapacityPlan: opts.onCapacityPlan,
    onEvidenceCost: opts.onEvidenceCost,
    trigger: why === 'full' ? 'auto' : why === 'asked' ? 'manual' : 'retry',
    messages: history,
    base: weights.base,
    scale: weight.scale,
    weigh: weights.weigh,
    window: opts.activeContext?.budget ? contextBudget(opts.room.settings, talk.window, opts.room.limits).hard : talk.window,
    limit,
    language: talk.language,
    signal: opts.signal,
    onSummarizing: () => {
      summarizing = true
      opts.emit({ type: 'compacting', on: true })
    },
    summarize: async (system, record, maxOutput) => {
      // Retrying replaces the last measure. Account for the rejected request
      // before starting a new meter, even if the next input fails preflight.
      if (cost && opts.stats?.attempt) {
        opts.stats.attempt(cost)
        opts.checkpoint()
      }
      cost = undefined
      // Not at the price of faster answers: nobody is waiting to read these words as they come.
      // Nor with a search: the summary is of what was said, and nothing on the web belongs in it.
      const connection: Connection = { ...talk.connection, fast: false, webSearch: false }
      const watch = opts.trace?.active ? watchExchange(connection) : undefined
      const meter = opts.stats ? meterStep(connection) : undefined
      // Without the name of the conversation: this is a request about it, not one of it, and
      // nothing a server has kept of the conversation is at the start of this one.
      // A conversation moved from folder to folder says so: the summary must not give a file of an earlier folder as one of the folder it works in now.
      const moved = movedSummaryNote(opts.moves)
      const sampling = samplingOf(opts,connection)
      const capped = maxOutput && connection.kind === 'openai-chat' &&
        /^https:\/\/api\.deepseek\.com(\/v1)?\/?$/i.test(connection.baseURL) &&
        sampling?.max_completion_tokens === undefined
      const bare: ModelRequest = {
        connection,
        system: moved ? `${system}\n\n${moved}` : system,
        messages: [{ role: 'user', content: record }],
        tools: [],
        sampling: capped ? { ...sampling,
          ...(opts.activeContext?.capacityJson && sampling?.response_format === undefined ? {response_format:{type:'json_object'}} : {}),
          max_tokens: Math.min(maxOutput,
          typeof sampling?.max_tokens === 'number' ? sampling.max_tokens : maxOutput) } : sampling,
        // What comes back is put in the place of the conversation as it stands: half a summary,
        // or the thinking before one, must not be taken for it.
        unattended: true,
        signal: opts.signal,
        onText: () => {},
        onReasoning: () => {}
      }
      if (opts.activeContext?.budget && opts.room) {
        const { hard } = contextBudget(opts.room.settings, talk.window, opts.room.limits)
        if (hard !== undefined && partsTotal(weigh(bare)) + (maxOutput ?? 0) > hard)
          throw new SummaryError('input', 'Summary request exceeds input budget.')
      }
      const watched = watch ? watch.over(bare) : bare
      const reply = await ask(talk.adapter, meter ? meter.over(watched) : watched).catch((err: unknown) => {
        cost = meter?.done()
        if (watch) opts.trace?.record(watch.failed(err))
        if (err instanceof NoReply && !err.said) throw new SummaryError('empty', err.message)
        throw err
      })
      if (watch) opts.trace?.record(watch.done(reply))
      cost = meter?.done()
      if (reply.stopped || reply.tooLong) {
        const truncated = reply.stopped === stopReason('The model ran out of output space before it finished.').stopped
        throw new SummaryError(reply.tooLong ? 'input' : truncated ? 'incomplete' : 'service',
          reply.pageReason ?? reply.stopped ?? 'Incomplete summary.')
      }
      return reply.message.content
    }
  })
  if (summarizing) opts.emit({ type: 'compacting', on: false })
  if (!result.mark && cost && opts.stats?.attempt) {
    opts.stats.attempt(cost)
    opts.checkpoint()
  }
  if (result.mark) {
    // The slice shares its message objects (including cleared results). Only the mark is new.
    if (talk.contextStart) opts.messages.splice(talk.contextStart + history.indexOf(result.mark), 0, result.mark)
    // A request follows at once, unless the person asked for this between two turns.
    roomMade(talk, result.mark, why !== 'asked', cost)
  }
  // Said after the page was told of what was done, so that it stands below it. A person who asked is answered instead.
  if (result.problem) talk.summaryFailed = true
  if (result.problem && why !== 'asked') {
    opts.emit({
      type: 'notice',
      code: 'compaction-failed',
      message: 'The conversation could not be summarized to make room in the context of the model, so it goes on as it is.',
      detail: result.problem
    })
  }
  return { done: Boolean(result.mark), ...(result.problem ? { problem: result.problem } : {}) }
}

/**
 * What each result of a step's tool calls may weigh, in tokens as guessed: together they take a
 * share of the size from which the conversation is compacted, so that one step cannot fill the
 * context. Undefined where no size is known to take a share of.
 */
function resultBudget(talk: Talk, calls: number): number | undefined {
  const room = talk.opts.room
  if (!room) return undefined
  // With compacting switched off, the line it would be drawn at as the app comes still says what fits.
  const threshold = talk.opts.activeContext?.budget
    ? contextBudget(room.settings, talk.window, room.limits).threshold
    : compactFrom(room.settings, talk.window)
  const from = threshold ?? (talk.window !== undefined ? talk.window * COMPACTION_DEFAULTS.share : undefined)
  if (from === undefined) return undefined
  const each = Math.floor((from * STEP_SHARE) / (talk.fit?.said ?? 1) / Math.max(1, calls))
  return talk.opts.activeContext?.budget ? Math.max(1, each - 12) : Math.max(RESULT_MIN, each)
}

/**
 * Compacts a conversation because the person asked for it, whatever room its model still has.
 * Takes what a turn takes, of which it uses what a request is made from; `room` has to be there.
 */
export async function compactConversation(opts: TurnOptions): Promise<CompactionReport> {
  const range = historyRange(opts.messages, opts.connection.baseURL, opts.memoryHistory, opts.remoteProviders, undefined, opts.memoryTightened)
  if (range.reason) return { done: false, withheldFor: opts.connection.model }
  const report = await makeRoom(fitPdfs(talkOf(opts, range.start)), 'asked')
  return !report.done && !report.problem && range.start ? { ...report, withheldFor: opts.connection.model } : report
}

/** An error that ends a turn, as the person is told of it: in the words of whoever said so, but where nothing that came was a reply. */
function wordsFor(err: unknown): string {
  if (err instanceof InterfaceError) return err.describe()
  if (err instanceof ProviderFailure && err.pageMessage !== undefined) return err.pageMessage
  if (err instanceof NoReply) return err.said ? ui('模型服务返回的不是回答，而是：{0}', err.said) : ui('模型服务返回的不是回答，接口地址或接口类型可能不对。')
  return err instanceof Error ? err.message : String(err)
}

export async function runTurn(asked: TurnOptions): Promise<void> {
  // A plain chat has no tools from here on, whatever the caller handed over: none to offer, none to run.
  const opts = asked.plain === true ? plainTurn(asked) : asked.activeContext ? { ...asked } : asked
  const current = opts.messages.at(-1)
  const setting = opts.memoryHistory ?? 'allowed'
  const local = isLocalAddress(opts.connection.baseURL)
  const range = historyRange(opts.messages, opts.connection.baseURL, setting, opts.remoteProviders, current, opts.memoryTightened)
  let start = range.start
  if (current?.role === 'user') {
    if (range.reason === 'unknown' || range.reason === 'unread' || (!range.reason && setting === 'unknown' && local && start > 0)) {
      // Nothing was sent, so nothing of the memory reached a model with this message.
      current.memoryContext = 'none'
      delete current.memoryRead
      const unread = range.reason === 'unread'
      opts.emit({ type: 'error', message: forInterface(() => (unread ? memoryTightenedUnreadText : memorySettingsUnreadText)(opts.connection.model)) })
      opts.checkpoint()
      opts.emit({ type: 'turn_end' })
      return
    }
    if (range.reason) {
      const boundary = { model: opts.connection.model, reason: range.reason }
      current.memoryContextStart = boundary
      start = opts.messages.length - 1
      opts.checkpoint()
      opts.emit({ type: 'notice', code: 'memory-context-restarted', message: forInterface(() => memoryBoundaryNotice(boundary)), boundary })
    } else if (local && setting === 'allowed') {
      const boundary = opts.messages[start]
      if (boundary !== current && boundary?.role === 'user' && boundary.memoryContextStart) {
        current.memoryContext = 'local'
        start = 0
        opts.checkpoint()
      }
    }
  }
  if (opts.activeContext) {
    const scope = digest(JSON.stringify([opts.activeContext.scope, opts.place ?? opts.workspace, start]))
    opts.activeContext = { ...opts.activeContext, scope }
  }
  const talk = fitPdfs(talkOf(opts, start))
  if (opts.activeContext?.budget && opts.room && contextBudget(opts.room.settings, talk.window, opts.room.limits).invalidTier) {
    opts.emit({ type: 'notice', code: 'compaction-failed', message: 'Invalid pricing tier or buffer. Using the normal context limit.' })
  }
  const stored = opts.messages
  // A PDF of a message of the person's that is longer than the model's context holds goes as a
  // note from the start (`pdfWithheld`), instead of after a compaction that could not make room
  // for it. The person is told once, with the message it came with: the one the turn begins
  // with, and each one they send into the turn meanwhile (插话).
  const tellLongPdfs = (message: StoredMessage | undefined): void => {
    if (message?.role !== 'user' || !(message.attachments ?? []).some((file) => file.kind === 'pdf' && pdfWithheld(file, talk.connection) === 'long')) return
    opts.emit({
      type: 'notice',
      code: 'document-too-long',
      message: "A PDF of this message is longer than this model's context holds, so it was not sent as it is: the model was told where it lies instead."
    })
  }
  tellLongPdfs(stored.findLast((message) => message.role === 'user'))

  /**
   * From now on the PDFs of the conversation are told of by where they lie (`Connection.noDocuments`),
   * and the person is told why, with the service's own words for looking it up.
   */
  const dropDocuments = (detail: string): void => {
    for (const messages of [keptOf(talk), historyOf(talk)]) dropThinkingOnDocuments(messages, talk.connection)
    talk.connection = { ...talk.connection, noDocuments: true }
    opts.emit({
      type: 'notice',
      code: 'documents-refused',
      message: 'The model service did not take the PDFs, so they were left out and the model was told where they lie instead.',
      detail
    })
    opts.onDocumentsRefused?.()
  }

  /** Makes one request with the conversation as it stands, measured and written down as far as anyone asked for that. */
  const exchange = async (): Promise<ModelReply> => {
    // While someone watches, this request and its reply are written down, however it ends.
    const watch = opts.trace?.active ? watchExchange(talk.connection) : undefined
    // While the app keeps count, the request is measured as well, which costs next to nothing.
    const meter = opts.stats || talk.cost ? meterStep(talk.connection, hintsOf(talk)) : undefined
    const next = (): ModelRequest => {
      const request = requestOf(talk)
      if (opts.activeContext?.budget && (opts.room || opts.activeContext.adaptive)) {
        const hard = opts.room && contextBudget(opts.room.settings, talk.window, opts.room.limits).hard
        const parts = weigh(request, hintsOf(talk))
        const expectedInput = expected(parts, talk.fit).tokens
        if (opts.activeContext.adaptive) talk.loadTokens = expectedInput
        if (hard !== undefined && expectedInput > hard) {
          const largest = Object.entries(parts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'messages'
          throw new Error(`Input exceeds the configured budget (${hard}, largest component: ${largest}). Reduce attachments or start a new conversation.`)
        }
      }
      const watched = watch ? watch.over(request) : request
      return meter ? meter.over(watched) : watched
    }
    /**
     * The request, made again where the model turned out to take no pictures: with those the
     * person attached told in words instead (`Connection.noImages`). The person is told, with
     * the service's own words for looking it up.
     */
    const withoutImages = (err: unknown): Promise<ModelReply> => {
      if (!(err instanceof ImagesRefused) || talk.connection.noImages) throw err
      talk.connection = { ...talk.connection, noImages: true }
      opts.emit({
        type: 'notice',
        code: 'images-refused',
        message: 'This model does not take pictures, so the pictures were left out and it was told their file names instead.',
        detail: err.message
      })
      opts.onImagesRefused?.()
      // A request that also carries PDFs may be turned down for those next.
      return ask(talk.adapter, next()).catch(withoutDocuments)
    }
    /** The same for the PDFs the person attached: the request made again with those told of by where they lie (`Connection.noDocuments`). */
    const withoutDocuments = (err: unknown): Promise<ModelReply> => {
      if (!(err instanceof DocumentsRefused) || talk.connection.noDocuments) throw err
      dropDocuments(err.message)
      return ask(talk.adapter, next()).catch(withoutImages)
    }
    const reply = await ask(talk.adapter, next())
      .catch(withoutDocuments)
      .catch(withoutImages)
      .catch((err: unknown) => {
        if (!(err instanceof ToolsRefused) || talk.connection.textTools) throw err
        // The server takes no tool definitions. That says little of the model: many a model
        // that calls tools well runs on a server that was not started for it. So the message
        // goes out again with the tools described in the instructions, and the calls are read
        // from what the model writes. The person is told what that means; the service's own
        // words go along for looking it up.
        talk.connection = { ...talk.connection, textTools: true }
        opts.emit({
          type: 'notice',
          code: 'tools-as-text',
          message:
            'This model server does not accept tool definitions, so the tools are described in the instructions instead, and the calls the model writes in its answers are read from the text. A model that never learned to call tools may not manage it.',
          detail: err.message
        })
        opts.onToolsRefused?.()
        // A server that takes no tools may take no pictures or PDFs either, and says so only now.
        return ask(talk.adapter, next()).catch(withoutDocuments).catch(withoutImages)
      })
      .catch((err: unknown) => {
        if (watch) opts.trace?.record(watch.failed(err))
        const attempt = meter?.done()
        if (attempt?.usage && opts.stats?.attempt) {
          opts.stats.attempt(attempt)
          opts.checkpoint()
        }
        throw err
      })
    if (watch) opts.trace?.record(watch.done(reply))
    // Taken as well where nothing of the reply was shown, as with a call alone; not where a stop ended it before anything came.
    if (!(talk.asking ?? opts.signal).aborted) talk.trying?.taken()
    const settled = talk.uncounted
    talk.uncounted = undefined
    if (meter) {
      const asItCame = opts.plain !== true && reply.message.origin?.replay !== undefined
      // With a guess at what the reply weighs once it is part of the conversation: the next request carries it.
      const { carried, held, ...measured } = meter.done(asItCame && Boolean(reply.message.web?.length))
      const measure: StepMeasure = { ...measured, reply: storedWeight(reply.message) }
      // A service may tell what the context held in the end, and not what the request weighed when
      // it was made: that is taken to be what it was expected to, and the rest came with the reply.
      let came = carried
      if (held !== undefined) {
        measure.sent = Math.min(held, expected(measure.parts, talk.fit).tokens)
        measure.expected = true
        came = held - measure.sent
      }
      // And with how much of what the service counted for the reply comes back with it, where
      // that is not all of it: thinking that stays behind fills no later request. What the service
      // found on the web comes back only with a reply that goes back as it came.
      const counted = (asItCame ? came : undefined) ?? measure.usage?.output
      const output = counted === undefined ? undefined : carriedTokens(reply.message, counted)
      if (output !== undefined && output !== measure.usage?.output) measure.carried = output
      opts.stats?.step(measure)
      talk.cost?.observe(measure.usage)
      const sent = measure.sent ?? sentTokens(measure.usage)
      if (opts.activeContext?.adaptive && sent !== undefined) talk.loadTokens = sent
      // Kept with the reply: it is what the reply may take of the context when it is sent back (see `weigher`).
      if (reply.message.origin && output !== undefined) reply.message.origin.tokens = output
      // What the service counted of this request says how far the guesses are off, for the next one.
      talk.fit = fitTo(talk.fit, { ...measure, sent, output }, measure.parts, measure.reply, measure.fresh)
      if (settled && sent !== undefined && !measure.expected) {
        settled.after = sent
        delete settled.rough
        opts.emit({ type: 'compaction_counted', at: settled.at, after: sent })
      }
    }
    return reply
  }

  /**
   * A request that was more than the service takes in one piece, too large in bytes or with too many
   * pictures in it (`RequestTooLarge`). As a rule that comes of the pictures, which every request of
   * the conversation brings again: it is made once more with the older half of them left out, and
   * where that is still too much, with fewer (`KEPT_PICTURES`), at last with those of the person's
   * last message alone. Any other error, and one that is left after that, goes on to the caller, with
   * the conversation as it was. So does one that says the conversation is too long for the model,
   * whatever its status: a compaction is what helps there.
   */
  const withFewerPictures = async (refused: unknown): Promise<ModelReply> => {
    let err = refused
    let left = 0
    for (const share of KEPT_PICTURES) {
      if (opts.signal.aborted || !(err instanceof RequestTooLarge) || !err.pictures || saysTooLong(err)) break
      try {
        const pictures = tryFewer(talk, share)
        // As many as before is the same request again.
        if (pictures <= left) continue
        left = pictures
        return await exchange()
      } catch (again) {
        err = again
      } finally {
        talk.trying = undefined
      }
    }
    throw err
  }
  /** Makes the request of a step: as the conversation stands, and with fewer pictures where the service takes no more of them. */
  const send = (): Promise<ModelReply> => exchange().catch(withFewerPictures)

  /**
   * A request still too long for the model after the conversation was compacted, or one that could
   * not be compacted. Where it carries PDFs, those are as a rule what is too much (each page goes as
   * its text and a picture of it), so it is made once more with them told of by where they lie.
   * Anything else stays the error it was.
   */
  const tooLongWithDocuments = (err: unknown): Promise<ModelReply> => {
    if (opts.signal.aborted || !saysTooLong(err) || talk.connection.noDocuments || !carriesDocuments(requestOf(talk))) throw err
    dropDocuments(err instanceof Error ? err.message : String(err))
    return send()
  }

  // How many questions about a write through a connector this turn has asked: each is told its number (`runToolCall`).
  const writes = { asked: 0 }
  const repeats = (talk.repeats = new Repeats())
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      // Before the request: the conversation is compacted once it has grown to the line drawn for it.
      await makeRoom(talk, 'full')
      // A stop while the summary was written ends the turn like a stop anywhere else.
      if (opts.signal.aborted) return
      // The request of this step has a signal of its own. A stop of the turn ends it; and so does
      // the person who has something to say at once (立即发送), which ends this one request and
      // not the turn. Not offered at the last step: no step would be left to answer in.
      const asking = new AbortController()
      let cut = false
      // 立即发送 is offered only while a request is under way that it can cut short: not while the
      // conversation is compacted in between, nor once the turn is stopped. Not at the last step
      // either: no step would be left to answer in.
      const offer = (): void => {
        if (step + 1 >= MAX_STEPS || asking.signal.aborted || opts.signal.aborted) return
        opts.asking?.(() => {
          if (asking.signal.aborted) return
          cut = true
          asking.abort()
        })
      }
      const withdraw = (): void => opts.asking?.()
      const stopToo = (): void => {
        asking.abort()
        withdraw()
      }
      opts.signal.addEventListener('abort', stopToo, { once: true })
      talk.asking = asking.signal
      offer()
      let reply: ModelReply
      let retried = false
      try {
        reply = await send().catch(async (err: unknown) => {
          // The service says the conversation is too long. Compacted, it is sent once more; and where
          // that cannot be done, or it is still too long, once more with its PDFs told of by where
          // they lie, since one PDF can be more than a model takes (`tooLongWithDocuments`).
          // Too large in bytes without a picture in it, that is the words, which a summary makes
          // fewer. With one it is the pictures of the last message, which a summary leaves as they are.
          const tooLong = saysTooLong(err)
          const tooLarge = err instanceof RequestTooLarge && !err.pictures
          if (opts.signal.aborted || !(tooLong || tooLarge) || (err instanceof ServiceError && [401, 403, 429].includes(err.status ?? 0))) throw err
          retried = true
          withdraw()
          const room = await makeRoom(talk, tooLong ? 'refused' : 'large', err)
          offer()
          if (!room.done) return tooLongWithDocuments(err)
          if (!opts.activeContext?.budget) return send().catch(tooLongWithDocuments)
          return send().catch((again: unknown) => {
            if (saysTooLong(again)) throw new Error('Request still too long. Reduce attachments or start a new conversation.')
            throw again
          })
        })
        // The same, found out while the reply was being written: what came of it is dropped, and the page shows the conversation anew.
        if (reply.tooLong && !opts.signal.aborted) {
          if (retried && opts.activeContext?.budget) throw new Error('Request still too long. Reduce attachments or start a new conversation.')
          withdraw()
          const room = await makeRoom(talk, 'refused')
          offer()
          if (room.done) reply = await send()
          if (reply.tooLong && opts.activeContext?.budget) throw new Error('Request still too long. Reduce attachments or start a new conversation.')
        }
      } finally {
        // Over, however it ended: there is nothing to cut short until the next request.
        opts.asking?.()
        opts.signal.removeEventListener('abort', stopToo)
        talk.asking = undefined
      }
      const { message: assistant, stopped } = reply
      // A reply the person cut short runs none of its calls, which came before what they have to
      // say, also where it was whole by the time the cut reached it. Without its calls it goes
      // back to its service as its words alone, the way a reply of another service does.
      // An interrupted trial step must not leave a tool request without a result on disk.
      if (opts.activeContext && assistant.tool_calls && (opts.signal.aborted || stopped)) cut = true
      if (cut && assistant.tool_calls) {
        delete assistant.tool_calls
        if (assistant.origin) delete assistant.origin.replay
      }
      // A plain chat offered no tools, so a call in the reply is one nobody asked for: a server
      // that makes them up, or a model that was trained to. It is not run and not kept, and the
      // reply is kept as its text and nothing its service would want back (`plainReply`).
      const dropped = opts.plain === true ? plainReply(assistant) : []
      // When it was finished: the page says it under the last reply of the turn.
      assistant.at = Date.now()
      if (assistant.content || assistant.tool_calls || assistant.reasoning_content || assistant.web?.length) stored.push(assistant)
      opts.emit({ type: 'assistant_done' })
      opts.checkpoint()
      // The service declined, or cut the reply short: what came is kept, nothing in it is run.
      if (stopped) {
        opts.emit({ type: 'error', message: reply.pageReason ?? stopped })
        return
      }
      if (dropped.length) {
        opts.emit({
          type: 'notice',
          code: 'plain-call-dropped',
          message: `The model tried to call a tool (${dropped.join(', ')}). This is a plain chat, which runs no tools, so the call was dropped.`
        })
      }
      // The person cut the request short to say something at once (立即发送): it goes to the model
      // now, after what had come of the reply, and the model is asked again, in a plain chat as
      // well. A stop of the turn goes before it. Where nothing was said after all the turn ends
      // here: the conversation would end in a reply that was cut off, and the model would be
      // asked to go on from that.
      if (cut) {
        if (opts.signal.aborted || opts.quitting?.()) return
        const said = await opts.interjected?.()
        if (!said) return
        opts.emit({ type: 'interjected', message: said })
        tellLongPdfs(said)
        repeats.clear()
        opts.checkpoint()
        // A stop that came while the words were taken up: they stand in the conversation, and the
        // model is asked nothing more. No room is made for a request that is not to come.
        if (opts.signal.aborted || opts.quitting?.()) return
        continue
      }
      // The one request of a plain chat is made.
      if (opts.plain === true || !assistant.tool_calls || opts.signal.aborted) return

      // Cut to fit before they are ever sent: nothing that the service has read is changed by that.
      const each = resultBudget(talk, assistant.tool_calls.length)
      const limits = opts.activeContext?.adaptive && opts.room
        ? contextBudget(opts.room.settings, talk.window, opts.room.limits) : undefined
      const load = opts.activeContext?.adaptive
        ? loadOf(historyOf(talk), (talk.loadTokens ?? 0) + storedWeight(assistant, talk.connection), limits?.threshold ?? limits?.hard)
        : undefined
      for (const call of assistant.tool_calls) {
        opts.emit({ type: 'tool_start', call })
        let now: string | undefined
        const active = opts.activeContext
        const history = historyOf(talk)
        let captured: Capture | undefined
        const continuation = active?.filter && (call.name === continueTool.name || (active.index && call.name === searchTool.name)) &&
          !opts.tools.specs().some((t) => t.name === call.name)
        const result =
          continuation && !opts.signal.aborted && !opts.quitting?.()
            ? await continueResult(active, history.slice(lastSummary(history) + 1), call, each)
            : await runToolCall(
                call,
                opts,
                each,
                writes,
                (text) => (now = text),
                active?.capture
                  ? (value) => {
                      captured = value
                    }
                  : undefined
              )
        const answer: Extract<StoredMessage, { role: 'tool' }> = { role: 'tool' as const, tool_call_id: call.id, content: result }
        // What was asked and answered before in this turn says so, for the model to do something else. Gone by is the
        // answer as the tool gave it: how much of it fits is not the same at every step.
        const { times, anew } = repeats.add(step, call, result, answer, now)
        // Not the answer to a write through a connector: the card of the next one goes by its very words (`unknownBefore`).
        const note = times >= TOLD_FROM && !NOT_RUN.has(result) && !opts.tools.writesOf?.(call.name) ? repeatedNote(call, result, times, anew) : undefined
        // Keep the repeat hint inside the active step's token budget.
        const exhausted = active?.budget && each !== undefined && each < 64
        const includeNote = note && (each === undefined || !active?.budget || each > estimateTokens(note) + 32)
        // A page must stay parseable as numbered rows plus a footer. Send its hint separately.
        const pageNote = includeNote && captured?.kind === 'page' ? note : undefined
        if (exhausted) answer.content = '[Step budget exhausted. Request fewer tools.]'
        else {
          if (each !== undefined) answer.content = fitTokens(result, includeNote ? each - estimateTokens(note) : each)
          if (pageNote) answer.repeatNote = pageNote
          else if (includeNote) answer.content = withNote(answer.content, note)
        }
        const output = answer.content
        let selected = active && captured && load ? forResult(active, load, captured, output) : active
        // A plugin owning either name must not be given an internal result identifier to resolve.
        if (selected?.adaptive && captured && captured.kind !== 'page' &&
            opts.tools.specs().some(t => t.name === continueTool.name || t.name === searchTool.name)) selected = undefined
        const view = selected && captured ? await makeView(selected, captured, call, output, history, each, talk.cost) : undefined
        if (view) answer.viewV1 = view
        else if (answer.repeatNote) {
          answer.content = withNote(answer.content, answer.repeatNote)
          delete answer.repeatNote
        }
        if (load) load.used += storedWeight(answer)
        stored.push(answer)
        opts.emit({ type: 'tool_result', id: call.id, output: answer.content, ...(view ? { viewV1: view } : {}) })
      }
      opts.checkpoint()
      // After a stop the model is asked nothing more, and neither once the app is about to quit:
      // no call it makes then would be run, and it would only go on making them.
      if (opts.signal.aborted || opts.quitting?.()) return
      // What the person sent meanwhile (插话) goes with the next request, after the answers of this
      // step's calls: the model reads it as it reads them, and goes on from there. Where no step is
      // left to answer it in, it is not taken: it stays with the caller, who gives it back.
      const said = step + 1 < MAX_STEPS ? await opts.interjected?.() : undefined
      if (said) {
        opts.emit({ type: 'interjected', message: said })
        tellLongPdfs(said)
        repeats.clear()
        opts.checkpoint()
      }
      // A stop, or the app about to quit, that came while they were taken up: as after the step itself.
      if (opts.signal.aborted || opts.quitting?.()) return
      // The model goes round and was told so more than once: it is asked nothing more until the person has said how to go on.
      const stuck = repeats.stuck()
      if (stuck) {
        opts.emit({ type: 'error', message: forInterface(() => stuckText(stuck)) })
        return
      }
    }
    opts.emit({ type: 'error', message: forInterface(() => ui('Stopped after {0} steps without finishing.', MAX_STEPS)) })
  } catch (err) {
    opts.emit({
      type: 'error',
      message: forInterface(() => wordsFor(err)),
      // With whose request it was: several ChatGPT accounts can be signed in, and the way out is that account's.
      ...(err instanceof ServiceError ? { hint: err.hint, provider: talk.connection.provider } : {})
    })
  } finally {
    opts.checkpoint()
    opts.emit({ type: 'turn_end' })
  }
}
