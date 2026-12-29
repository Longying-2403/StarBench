// Types shared between the main process, the preload bridge and the renderer.

import type { Attachment, AttachmentsRead } from './attachments.ts'
import type { Changes } from './changed-lines.ts'
import type { Cited } from './cited.ts'
import type { CompressionChange, CompressionPreferences } from './compression-profile.ts'
import type { WriteMark } from './connector-writes.ts'
import type { ConnectorId, ConnectorsState } from './connectors.ts'
import type { TurnFailure } from './failures.ts'
import type { GitHubRepo } from './github.ts'
import type { MemoryEntry } from './memory.ts'
import type { ModelPicks } from './model-picks.ts'
import type { NewsPlace, NewsState } from './news.ts'
import type { PermissionMode } from './permissions.ts'
import type { EnterKey } from './shortcuts.ts'
import type { SessionStats } from './stats.ts'
import type { TextLook, TextLookChange } from './text-look.ts'
import type { Theme } from './theme.ts'
import type { UiLanguage } from './ui-language.ts'
import { ui } from './ui-text.ts'
import type { UpdateEvent, UpdateState } from './update.ts'
import type { LeftTree, MergeRecord, Unchecked, WorktreeInfo } from './worktree.ts'

export interface ToolCall {
  id: string
  name: string
  /** Raw JSON string of the arguments, exactly as the model produced it. */
  arguments: string
}

/** This snapshot travels only to the local permission dialog, never in model arguments. */
export interface PermissionCall extends ToolCall {
  memoryBefore?: MemoryEntry
  memorySensitive?: boolean
  /**
   * Set by the main process on a question about a call that writes through a connector
   * (agent.ts): the card for writing is drawn by this and never by the tool's name, and such a
   * question has no answer that stands for the calls after it.
   */
  write?: WriteMark
}

/**
 * A web search, or a page read, that a model service did on its own side while writing a reply,
 * with its own search tool, which the person switched on (`webSearchService`). The app runs
 * nothing for it and asks no permission: it shows what the service says was done.
 */
export interface WebActivity {
  /**
   * The service's id for it. It names one search or page read within a turn: a later step of the
   * turn may tell more of it under the same id (Gemini names a search's pages with the answer that
   * follows the step that searched), and the page shows it once, where it stood first.
   */
  id: string
  kind: 'search' | 'open'
  /** What was searched for. Some services search for several things at once. */
  queries?: string[]
  /** The page that was opened, or looked through. */
  url?: string
  status: 'running' | 'done' | 'failed'
  /** Why it failed, in the service's words. */
  error?: string
  /** The pages it found or read, with their titles where the service gave them. */
  sources?: { url: string; title?: string }[]
  /**
   * HTML that the service requires to be shown with an answer its search went into: Google's
   * Search Suggestions, a row of links to the same searches on Google (Gemini API Additional
   * Terms, "Grounding with Google Search"). Shown as it came, in a frame of its own that runs nothing.
   */
  suggestions?: string
}

/** The wire format a model service speaks. */
export type ProviderKind = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'
export const PROVIDER_KINDS: readonly ProviderKind[] = ['openai-chat', 'openai-responses', 'anthropic', 'gemini']

export interface MemoryBoundary {
  model: string
  reason: 'local' | 'off'
}

/**
 * One message of the conversation, in a form every provider's format can be built from:
 * text, the calls the model made, and the results of those calls.
 */
export type ChatMessage =
  | {
      role: 'user'
      content: string
      /** Applies to this whole turn, including replies, tool results and summaries derived from it. */
      memoryContext?: 'none' | 'shared' | 'local'
      /** This message starts the history available to later model requests. */
      memoryContextStart?: MemoryBoundary
      /**
       * The notes of the memory this turn gave its model, by their names: those listed for it and
       * those it read. A note among them can be kept to this computer later on, and the turn counts
       * by that then (main/memory-history.ts). Not there for a turn of an earlier version, nor where
       * there were more than are written down: of such a turn it is not known which notes it read.
       */
      memoryRead?: string[]
      /**
       * A skill the user picked for this message. `prompt` is the skill text exactly as it was
       * sent to the model, kept so later requests replay the same conversation. `memory` is there
       * where it has the name of one of the memory's commands: whether it was the memory's own, and
       * not a skill of the user's or of a plugin of that name (`memoryCommandOf` in shared/memory.ts).
       */
      skill?: { name: string; prompt: string; memory?: boolean }
      /**
       * The files the person put with the message (shared/attachments.ts): text files, whose
       * content goes in front of what was typed, and pictures, which go to a model that can see.
       */
      attachments?: Attachment[]
      /**
       * When the person sent it, in milliseconds since 1970. Shown under the message, and sent to
       * no service. Absent on messages from before the app wrote it down.
       */
      at?: number
      /**
       * Set when the message went out as a plain chat: with no tools and nothing of the app's
       * beside it (`TurnOptions.plain` in main/agent.ts). Shown under the message, and sent to
       * no service.
       */
      plain?: true
      /**
       * Set when the person sent it while the conversation was at work, and the model was handed
       * it between two steps of that turn (插话: `TurnOptions.interjected` in main/agent.ts). It is
       * part of the turn it arrived in: what that turn read of the memory counts for what follows
       * it too (main/memory-history.ts). Shown under the message, and sent to no service.
       */
      interjected?: true
    }
  | {
      role: 'assistant'
      content: string
      /** When the model had finished writing it, in milliseconds since 1970: shown under the last reply of a turn, and sent to no service. */
      at?: number
      /** The model's thinking, or the summary of it the service returned. Shown to the user. */
      reasoning_content?: string
      tool_calls?: ToolCall[]
      /**
       * The web searches and page reads the service did by itself while writing this reply, with
       * its own search tool. Shown with the reply. What a service wants back of them travels in
       * `origin.replay`, like everything else of its own.
       */
      web?: WebActivity[]
      /**
       * The pages the reply names as its sources, and where in `content` it names them, as the
       * service told it (shared/cited.ts). Shown in the reply and under it, and sent to no service:
       * its own service gets it back in `origin.replay`.
       */
      cited?: Cited
      /**
       * Who wrote the message. `replay` holds what that service wants to see again to carry on from
       * this message exactly (signed thinking blocks, encrypted reasoning); only the same provider
       * reads it, anyone else builds the message from the fields above. Absent on messages written
       * before the app knew more than one provider.
       */
      origin?: {
        provider: string
        kind: ProviderKind
        model: string
        replay?: unknown
        omitThinking?: boolean
        /**
         * What the service counted for writing this reply, thinking among it, where it said. A
         * service may keep the thinking with the reply and count it again every time the reply
         * is sent back: this is then what the message takes of the model's context, which can
         * be many times what its text suggests (main/compaction.ts goes by it).
         */
        tokens?: number
      }
    }
  | {
      role: 'tool'
      tool_call_id: string
      content: string
      /**
       * Set once the result was cleared from what the model is sent, to make room in its context
       * (main/compaction.ts): the line that is sent in its place, kept so that it is the same line
       * every time. `content` stays as it was, for the person to read.
       */
      cleared?: string
      repeatNote?: string
      viewV1?: import('./tool-view.ts').ToolView
    }

/**
 * A place where a conversation was compacted to fit the model's context: old tool results were
 * cleared from what is sent, or everything before the mark was replaced by a summary. It stands
 * among the messages where that was done, is shown there as a line, and is never sent itself.
 */
export interface CompactionMark {
  trigger?: 'auto' | 'manual' | 'retry'
  aboveTarget?: boolean
  role: 'compaction'
  /** When it was done, in milliseconds since 1970. */
  at: number
  /** Tokens in the context before and after, as near as could be told, and the room the model had where that was known. */
  before: number
  after: number
  window?: number
  /**
   * Set while `after` is the app's own guess. The next request, where one follows at once, is the
   * compacted conversation and nothing else: what the service counts of it then takes the place
   * of the guess, and this goes.
   */
  rough?: boolean
  /** How many tool results were cleared at this point. */
  cleared?: number
  /** How many pictures are no longer sent from this point on, because a service takes no more of them at once (`ImageAttachment.left`). */
  pictures?: number
  /** Present when everything before the mark is no longer sent, and this is sent in its place. */
  summary?: {
    card?: import('./tool-view.ts').StateCard
    memorySources?: import('./tool-view.ts').MemorySources
    /** Source pointers only. Previous decision text stays in the original history. */
    scopedDecisions?: boolean
    actionView?: 'mark' | 'only' | 'route' | 'split' | 'lean'
    currentSources?: { topic: string; at: {source:number;line:number}; previous?: {source:number;line:number} }[]
    decisionHistory?: import('./decision-history.ts').DecisionHistory
    /** What the model wrote of the conversation up to here. Shown to the person. */
    text: string
    /**
     * What is sent in place of the earlier messages: the summary, with what the app adds to it
     * without asking a model (what the person wrote, and the files that were touched). Kept as
     * it was first sent, since a text that changed would count as a changed conversation.
     */
    sent: string
    /** How many messages of the person and of the model it stands for, and of plugins (GitHub issue #3). */
    covers: number
    /** How many of the person's messages are quoted in it, and how many files are listed. */
    said: number
    files: number
  }
}

/**
 * A message a plugin wrote into the conversation (`ctx.chat.append`, GitHub issue #3), under a name
 * of its own: a bot of a group chat, a reminder, the result of a build. Never the person's or the
 * model's: the page shows it with that name and the plugin's, the model reads it as said by
 * another participant of the conversation (main/plugin-chat.ts), and it is no turn of its own.
 */
export interface PluginMessage {
  role: 'plugin'
  /** The id of the plugin that wrote it: its folder's name. */
  plugin: string
  /** The name it was written under, as it is shown. */
  name: string
  content: string
  /** When it was written, in milliseconds since 1970. */
  at: number
}

/** A conversation as it is kept: its messages, the marks of where it was compacted, and what plugins wrote into it. */
export type StoredMessage = ChatMessage | CompactionMark | PluginMessage

/**
 * The marks a session can be given in the list, to tell it from the others at a glance. These
 * are the names a session's file stores; the page holds the drawings.
 */
export const SESSION_ICONS = [
  'star',
  'heart',
  'flag',
  'bookmark',
  'pin',
  'bolt',
  'bulb',
  'rocket',
  'bug',
  'code',
  'terminal',
  'flask',
  'book',
  'pencil',
  'chat',
  'globe',
  'check'
] as const
export type SessionIcon = (typeof SESSION_ICONS)[number]
export const isSessionIcon = (value: unknown): value is SessionIcon => (SESSION_ICONS as readonly unknown[]).includes(value)

export interface Session {
  id: string
  title: string
  /** The folder the conversation works in: where its files are, and where a command runs. */
  workspace: string
  /**
   * Set for a conversation that works in a worktree of a repository (shared/worktree.ts): its
   * `workspace` is the worktree's folder then, and in the list it belongs to the repository
   * (`projectFolder`).
   */
  worktree?: WorktreeInfo
  /** The merges of its worktree's work into the main folder, in the order they were made. */
  merges?: MergeRecord[]
  /**
   * The turns that ended in an error, with what went wrong (shared/failures.ts): shown at the end
   * of each such turn whenever the conversation is opened, and sent to no model.
   */
  failures?: TurnFailure[]
  /**
   * Its moves to another workspace, in the order they were made (main/moves.ts). What came before a
   * move names paths of the folder it was in then, and the model is told so.
   */
  moves?: SessionMove[]
  /**
   * The model it goes on with: the one its last turn was sent to, or the one the person picked in
   * it since. Opened again, the conversation is given it back (shared/conversation-model.ts).
   */
  model?: ConversationModel
  updatedAt: number
  /** Put away: kept, but out of the main list. */
  archived?: boolean
  /**
   * The category it stands in among the archived ones, by the name the person gave the category
   * (GitHub issue #6, shared/archive-categories.ts). Only an archived conversation has one:
   * brought back to the list, it stands in none.
   */
  archiveCategory?: string
  /** The mark shown before the name in the list. */
  icon?: SessionIcon
  /** What the model may do in this conversation without asking (shared/permissions.ts). Absent, every tool that asks is asked about. */
  permissionMode?: PermissionMode
  messages: StoredMessage[]
  /** What was measured of the conversation since the app began to keep count (shared/stats.ts). */
  stats?: SessionStats
  /**
   * The lines the app's own tools added to files and took out of them, while the app keeps count
   * (shared/changed-lines.ts). It holds what files said, those written over without having been read
   * among them: it is for the person to look at, and is handed to no model, plugin or log.
   */
  changes?: Changes
}

/**
 * A conversation moved into another workspace (the sidebar: dragged there, or 移到… in its menu):
 * from which folder to which, and when, in milliseconds since 1970.
 */
export interface SessionMove {
  from: string
  to: string
  at: number
}

/** A model of one of the providers of the settings, as a conversation keeps it: the provider's id and the model's. */
export interface ConversationModel {
  provider: string
  model: string
}

/**
 * A workspace kept in the list of the sidebar while no conversation stands in it: one the person
 * added with the + beside 工作区, or one whose last conversation was moved away. The folder as it
 * was chosen, and when it came into the list, which places it among the others.
 */
export interface ListedWorkspace {
  folder: string
  at: number
}

export type SessionSummary = Pick<Session, 'id' | 'title' | 'workspace' | 'worktree' | 'updatedAt' | 'archived' | 'archiveCategory' | 'icon'> & {
  /** A turn of the session is under way, or it is being compacted. Said of the sessions that are; absent of the rest. */
  running?: true
}

/** A conversation that a search found. */
export interface SessionHit {
  id: string
  /**
   * A piece of the message the words were found in, when not all of them stand in the name.
   * `marks` are the places of the words in that piece: where each starts, and where it ends.
   */
  snippet?: { text: string; marks: [number, number][] }
}

/**
 * How hard the model thinks before it answers, lowest first. `default` sends nothing and leaves
 * the choice to the service; `none` turns thinking off. The others are the names the services
 * use; no service offers all of them.
 */
export const REASONING_EFFORTS = ['default', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number]
/** A level the user can put the slider on, as opposed to "nothing chosen". */
export type EffortLevel = Exclude<ReasoningEffort, 'default'>
export const isReasoningEffort = (value: unknown): value is ReasoningEffort =>
  (REASONING_EFFORTS as readonly unknown[]).includes(value)

const hostOf = (url: string): string => {
  try {
    return new URL(url).host.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * The host the rules for a service go by. xAI also serves its API from an address of its own
 * for one region (`us.api.x.ai`): the same service, so the same rules. An address that only has
 * the name somewhere in it (`api.x.ai.example.com`) is another service.
 */
export const serviceHost = (url: string): string => {
  const host = hostOf(url)
  return host.endsWith('.api.x.ai') ? 'api.x.ai' : host
}

/**
 * Whether an address is on this computer or on the network around it. That is where the model
 * servers people run themselves are found (Ollama, LM Studio, llama.cpp, vLLM), and those ask
 * for no API key. Only the address is looked at; nothing is looked up.
 */
export function isLocalAddress(baseURL: string): boolean {
  let host: string
  try {
    host = new URL(baseURL).hostname.toLowerCase()
  } catch {
    return false
  }
  // IPv6, written in brackets: this computer, an address of the local network, or one of the link.
  if (host.startsWith('[')) return /^\[(::1|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*)\]$/.test(host)
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host)
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    // This computer, the three private ranges, the link, and the shared range that VPNs between one's own machines use.
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)
  }
  // A name without a dot is a machine of the local network; the endings are the ones kept for such networks.
  return host === 'localhost' || (host !== '' && !host.includes('.')) || /\.(localhost|local|lan|internal|home\.arpa)$/.test(host)
}

/**
 * The ladder most services have settled on (OpenAI and Anthropic both use exactly this one).
 * Thinking cannot be switched off on their current models, so there is no "none".
 */
const COMMON_EFFORTS: readonly EffortLevel[] = ['low', 'medium', 'high', 'xhigh', 'max']
/** Where Google's Gemini API is reached, through its OpenAI-compatible endpoint as well as its own. */
const GEMINI_HOST = 'generativelanguage.googleapis.com'
/** The services whose models take other levels, by the host of their address. */
const EFFORTS_BY_HOST: Record<string, readonly EffortLevel[]> = {
  // Thinking can be switched off here, and there is nothing between low and high.
  'api.deepseek.com': ['none', 'low', 'high', 'max'],
  // The scale ends one step earlier.
  'api.x.ai': ['low', 'medium', 'high', 'xhigh'],
  // What its OpenAI-compatible endpoint maps to the models' own levels. Gemini 3 and later cannot
  // stop thinking, and only two Gemini 4 models go above high (https://ai.google.dev/gemini-api/docs/openai#thinking).
  [GEMINI_HOST]: ['minimal', 'low', 'medium', 'high']
}

/** Whether an address is Google's Gemini API. */
export function isGemini(baseURL: string): boolean {
  return serviceHost(baseURL) === GEMINI_HOST
}
/**
 * For a model server on one's own machine. Most of the open models think or do not, so switching
 * it off is the choice that matters; Ollama takes these names, and servers that do not know the
 * request field leave it aside.
 */
const LOCAL_EFFORTS: readonly EffortLevel[] = ['none', 'low', 'medium', 'high']

/**
 * The levels to offer when a service does not say which ones a model takes. A level the model
 * turns out not to know is reported by the service when a message is sent. `kind` is the format
 * the service is spoken to in, when that is known.
 */
export function usualEfforts(baseURL: string, kind: ProviderKind = 'openai-chat'): readonly EffortLevel[] {
  if (kind === 'openai-chat' && isLocalAddress(baseURL)) return LOCAL_EFFORTS
  return EFFORTS_BY_HOST[serviceHost(baseURL)] ?? COMMON_EFFORTS
}

/** A level of thinking, as opposed to none at all. */
export type ThinkingLevel = Exclude<EffortLevel, 'none'>
/** The levels as the services write them. */
const EFFORT_NAMES: Record<ThinkingLevel, string> = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'xHigh', max: 'Max' }
/** Where a service has a name of its own for a level: OpenAI's products call `xhigh` "Extra High". */
const EFFORT_NAMES_BY_HOST: Record<string, Partial<Record<ThinkingLevel, string>>> = {
  'api.openai.com': { xhigh: 'Extra High' }
}

/**
 * What a level is called: the name its service gives it, as the service writes it, and not a
 * word of the app's own. Put into Chinese, the step above "high" read like the "Ultra" some
 * products have above their highest level (OpenAI's Codex, which does not offer it over the API),
 * and the highest like the end of every scale, which it is not for a service whose scale ends a
 * step earlier. The service is told by the address it is reached at; with an API key or with a
 * ChatGPT sign-in, OpenAI's is the same.
 */
export function effortName(level: ThinkingLevel, baseURL = ''): string {
  return EFFORT_NAMES_BY_HOST[serviceHost(baseURL)]?.[level] ?? EFFORT_NAMES[level]
}

/**
 * Whether a service wants to be told which conversation a request belongs to. xAI keeps what it
 * has read of a conversation on the server that read it, and only there is the next request
 * charged the lower price for what is the same as before. A request that says nothing lands on
 * any server: measured on 2026-11-23, of 8,300 tokens that had all been sent before, 1,150 came
 * back as read from the cache. Told the conversation, it tries to send the request where the
 * others went, and mostly does.
 */
export function routesByConversation(baseURL: string): boolean {
  return serviceHost(baseURL) === 'api.x.ai'
}

/** What the model service reports about the configured model. Services differ, so everything is optional. */
export interface ModelInfo {
  /** Readable name with the version, e.g. "DeepSeek-V4.1-Flash". */
  name?: string
  /** The thinking levels the model accepts. */
  efforts?: EffortLevel[]
  /** The level the service uses when none is sent. */
  defaultEffort?: EffortLevel
  /**
   * How many tokens the model's context holds, and who says so: the person, who typed it in; the
   * service, in its list of models; or the list of well-known models that comes with the app.
   */
  contextWindow?: number
  contextSource?: 'manual' | 'service' | 'known'
}

/** A model a provider offers, for the list the user picks from. */
export interface ModelChoice {
  id: string
  /** Readable name, when the service gives one. */
  name?: string
}

/** The ChatGPT account behind a provider that is signed in to rather than given a key. */
export interface ChatGptAccount {
  /** Whether a sign-in is in place. */
  signedIn: boolean
  /** The account's address, to tell accounts apart. Still known after signing out. */
  email?: string
  /** False when the account is signed in but did not allow the app to use its plan for requests. */
  planUsage: boolean
}

/**
 * Instructions of the person's own for the models of one provider: a preference they hold, or
 * the system prompt a model of theirs was trained with.
 */
export interface CustomPrompt {
  text: string
  /** Stands in place of the app's own instructions, instead of following them. */
  replace: boolean
}
/** The longest custom prompt that is kept, in characters. */
export const CUSTOM_PROMPT_LIMIT = 20000

/** A configured model service, as the page sees it: everything but the key. */
export interface ProviderInfo {
  id: string
  name: string
  kind: ProviderKind
  baseURL: string
  /** The model used with this provider; empty until one is chosen. */
  model: string
  /**
   * Whether requests can be made: a key is stored, the service is a local one that asks for none
   * (see `isLocalAddress`) or, for a ChatGPT sign-in, the account is signed in and allows its plan
   * to be used.
   */
  ready: boolean
  /** Whether a key is stored. The key itself, like the tokens of a sign-in, never leaves the main process. */
  hasApiKey: boolean
  /** What the person added to, or put in place of, the app's instructions for this provider's models. */
  prompt?: CustomPrompt
  /** Set when requests use a person's ChatGPT plan after signing in, instead of an API key. */
  auth?: 'chatgpt'
  /** Present exactly when `auth` is. */
  account?: ChatGptAccount
  /** Which of its models show in the list of models (shared/model-picks.ts). Absent while nothing was changed: all of them do. */
  picks?: ModelPicks
}

export interface ProviderInput {
  /** Omit to add a provider; give the id to change one. */
  id?: string
  name: string
  kind: ProviderKind
  baseURL: string
  model: string
  /** Omit to keep the stored key; empty string clears it. */
  apiKey?: string
}

/**
 * One of the two steps in which a provider is tried out as its form has it, unsaved: asking its
 * service for the models it has, and having the model of the form answer.
 */
export type ProviderTestStep = 'list' | 'model'

/** Why a service did not do what it was asked, in a few words for the person, and what the service, or the app itself, said of it, where that adds something. */
export interface ServiceProblem {
  reason: string
  said?: string
}

/** The reason given where a model server on one's own computer or network does not answer: as a rule it was not started. */
export const LOCAL_UNREACHED = "连不上，本地的模型服务启动了吗？"

/** The first line of this app-generated service problem is stable across the IPC boundary. Further lines are the service’s own words. */
export const isLocalUnreachable = (reason: string): boolean => reason.split('\n', 1)[0] === LOCAL_UNREACHED
export const serviceDisplayText = (reason: string): string => isLocalUnreachable(reason) ? ui(LOCAL_UNREACHED) + reason.slice(LOCAL_UNREACHED.length) : reason

/** What one step of trying a provider out came to. */
export interface ProviderTestResult {
  /** Absent when the step worked. */
  problem?: ServiceProblem
  /** Of the first step: how many models the service listed. */
  models?: number
  /**
   * Of the first step: the service has no list to give, or an empty one. Its model may work all
   * the same, so the second step is worth taking; by itself this says nothing of the key.
   */
  unlisted?: boolean
  /** Of the second step: how long the model took to answer, in milliseconds. */
  ms?: number
  /** Of the second step: the service took the request, and the model wrote nothing. */
  silent?: boolean
  /** Of the second step: the model's answer was cut short, or it declined. Why, in the app's words for it. */
  stopped?: string
}

export interface Settings {
  providers: ProviderInfo[]
  /** The provider messages are sent to: that of the conversation on the page, or else the one picked last. Its `model` is the one in use. */
  activeProviderId: string
  /** The fields below describe the active provider, for the parts of the page that only care about that one. */
  kind: ProviderKind
  model: string
  /** The effort chosen for the active provider's current model. */
  reasoningEffort: ReasoningEffort
  /** Whether faster answers were asked for with that model. It only has an effect where `offersFastMode` says so. */
  fastMode: boolean
  /** Whether that model may search the web with its service's own search tool. It only has an effect where `webSearchService` names one. */
  webSearch: boolean
  /** Whether requests can be made with it; see `ProviderInfo.ready`. */
  ready: boolean
  /** Whether the app keeps count of what conversations cost: requests, time, tokens, and how full the context is. */
  stats: boolean
  /** Whether, and from where on, a conversation is compacted as it fills the model's context. */
  compaction: CompressionPreferences
  /**
   * The names the person gave workspaces, by the key of the folder (`folderKey` in
   * shared/folders.ts). A workspace that is not in here goes by the name of its folder.
   */
  workspaceNames: Record<string, string>
  /**
   * The workspaces the list keeps while no conversation stands in them (`ListedWorkspace`), until
   * the workspace is deleted. A workspace with conversations is in the list by them.
   */
  listedWorkspaces: ListedWorkspace[]
  /**
   * The folders the person said a model may read, as they were chosen. Any other folder is asked
   * about first (`trustFolder`). So is one of these that leads somewhere else by now, which is
   * not told from this list (`folderTrust`).
   */
  trustedFolders: string[]
  /** The look of the app: its dark colours, its light ones, or those the system is set to (shared/theme.ts). */
  theme: Theme
  /** The language chosen for the app's interface. */
  uiLanguage: UiLanguage
  /**
   * Whether a conversation is named by the model once its first turn is over: a short title of
   * what it is about, in the place of the first words the person wrote. One small request more
   * for each conversation.
   */
  titles: boolean
  /** Whether the list of conversations says under each one when it was last gone on with. It takes a line of each row. */
  sessionTimes: boolean
  /** How large the conversation is written, and in which fonts the app and its code are (shared/text-look.ts). */
  textLook: TextLook
  /** What the Enter key does in the message box: sends the message, or makes a new line (shared/shortcuts.ts). */
  enterKey: EnterKey
  /**
   * The sites whose links in an answer open without the question first, the latest first: each
   * one the person said "do not ask again" for (`WebPlace.site` in shared/links.ts).
   */
  trustedSites: string[]
  /**
   * The repositories the person said git may be run in, by their folders, the latest first. The
   * app runs git there to make, merge and take away worktrees (main/git.ts), and nowhere else.
   */
  gitRepos: string[]
}

/** The Claude models that answer faster on request, with nothing to apply for first. */
const FAST_CLAUDE = new Set(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-opus-5-5'])

/**
 * Whether a provider's current model can be asked to write its answers faster, for a higher
 * price ("fast mode"). OpenAI offers this on its own API and with a ChatGPT sign-in, Anthropic
 * for some models on its own API; a gateway in front of either may not know the request field.
 */
export function offersFastMode(provider: Pick<ProviderInfo, 'kind' | 'baseURL' | 'model' | 'auth'>): boolean {
  if (!provider.model) return false
  const host = hostOf(provider.baseURL)
  if (provider.kind === 'openai-responses') return provider.auth === 'chatgpt' || host === 'api.openai.com'
  if (provider.kind === 'anthropic') return host === 'api.anthropic.com' && FAST_CLAUDE.has(provider.model)
  return false
}

/** The services whose own web search the app can switch on for their models. */
export type WebSearchService = 'openai' | 'xai' | 'anthropic' | 'deepseek' | 'google'

/**
 * Whether a Gemini model can search Google and call the app's tools in the same request. Those of
 * Gemini 3 and later can, in preview (Google's tool-combination documentation, 2026-11-23); with
 * Gemini 2.5 and earlier a request has one or the other.
 */
export function geminiSearchesWithTools(model: string): boolean {
  return /^(?:models\/)?gemini-(?![12]\.)/i.test(model.trim())
}

/**
 * Whose own web search a provider's models can use, if anyone's. Each is a tool of the request
 * that runs on the service's side: OpenAI's (with an API key or a ChatGPT sign-in) and xAI's in
 * the Responses format, Anthropic's on its own API, DeepSeek's in chat completions, and Google's
 * on the Gemini API for Gemini 3 and later (`geminiSearchesWithTools`). A gateway in front of any
 * of them may not know the tool. Gemini's OpenAI-compatible endpoint has none for chat (only for
 * making pictures), and xAI has its search in the Responses format only.
 */
export function webSearchService(provider: Pick<ProviderInfo, 'kind' | 'baseURL' | 'model' | 'auth'>): WebSearchService | undefined {
  if (!provider.model) return undefined
  const host = serviceHost(provider.baseURL)
  if (provider.kind === 'openai-responses') {
    if (provider.auth === 'chatgpt' || host === 'api.openai.com') return 'openai'
    return host === 'api.x.ai' ? 'xai' : undefined
  }
  if (provider.kind === 'anthropic') return host === 'api.anthropic.com' ? 'anthropic' : undefined
  if (provider.kind === 'gemini') return host === GEMINI_HOST && geminiSearchesWithTools(provider.model) ? 'google' : undefined
  return host === 'api.deepseek.com' ? 'deepseek' : undefined
}

/**
 * Whether the service's own search can go out with the model's thinking set as it is. DeepSeek
 * takes its search beside the app's tools only while the model thinks: with thinking switched off
 * it refused every such request (400 "client tools can only be used together with
 * `deepseek_web_search` in thinking mode", 2026-11-24). Gemini needs no such rule: the models that
 * have its search cannot switch their thinking off.
 */
export function searchWorksAt(service: WebSearchService | undefined, effort: ReasoningEffort): boolean {
  return service !== undefined && !(service === 'deepseek' && effort === 'none')
}

/**
 * What keeps the model service in use from being asked, in the person's words: no key or sign-in
 * yet, or no model chosen. Empty where nothing does, and where the settings are not read yet it
 * is the first. The page says it before a message is sent; the main process says the same where
 * it is asked for something the page does not stop first, such as compacting a conversation now.
 */
export function notReadyText(settings: Pick<Settings, 'ready' | 'model' | 'providers' | 'activeProviderId'> | null | undefined): string {
  const active = settings?.providers.find((p) => p.id === settings.activeProviderId)
  if (!settings?.ready) {
    if (active?.auth !== 'chatgpt') return ui('请先在设置中填写 API Key')
    return active.account?.signedIn ? ui('请先在设置中启用 ChatGPT 套餐额度') : ui('请先在设置中用 ChatGPT 登录')
  }
  return settings.model ? '' : ui('请先在右下角选择模型')
}

/** Starting points for the services the app knows how to talk to. */
export const PROVIDER_PRESETS: readonly (Omit<ProviderInfo, 'ready' | 'hasApiKey'> & { keyHint: string })[] = [
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai-chat', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash', keyHint: 'sk-…' },
  { id: 'openai', name: 'OpenAI', kind: 'openai-responses', baseURL: 'https://api.openai.com/v1', model: '', keyHint: 'sk-…' },
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseURL: 'https://api.anthropic.com', model: 'claude-opus-5-5', keyHint: 'sk-ant-…' },
  // The Responses format: xAI's documentation recommends it and calls chat completions deprecated
  // (2026-12-10), and only in it do its models search the web. Chat completions still work for a
  // provider set up that way.
  { id: 'xai', name: 'xAI', kind: 'openai-responses', baseURL: 'https://api.x.ai/v1', model: '', keyHint: 'xai-…' },
  // Its own API: only there do its models search Google. Its OpenAI-compatible endpoint
  // (`/v1beta/openai`, chat completions) still works for a provider set up that way.
  { id: 'gemini', name: 'Gemini', kind: 'gemini', baseURL: `https://${GEMINI_HOST}/v1beta`, model: '', keyHint: 'AIza…' }
]

/**
 * The programs people run models with on their own computer, and the address each one listens at
 * unless told otherwise. All of them speak chat completions there. The first is what a new local
 * provider starts from.
 */
export const LOCAL_SERVERS: readonly { name: string; baseURL: string }[] = [
  { name: 'Ollama', baseURL: 'http://localhost:11434/v1' },
  { name: 'LM Studio', baseURL: 'http://localhost:1234/v1' },
  { name: 'llama.cpp', baseURL: 'http://localhost:8080/v1' },
  { name: 'vLLM', baseURL: 'http://localhost:8000/v1' }
]

/** Where a person sees and limits what apps use of their ChatGPT plan. */
export const CHATGPT_USAGE_URL = 'https://chatgpt.com/settings/usage'
/** OpenAI's own explanations of using a ChatGPT plan in other apps. */
export const CHATGPT_HELP_URL = 'https://help.openai.com'

/** What may be asked for when starting a ChatGPT sign-in. */
export interface SignInOptions {
  /** The provider to sign in to again. Without one, a provider is added. */
  providerId?: string
  /** Forget the account that provider was registered with and let the person pick any account. */
  otherAccount?: boolean
  /** Ask the account again for the permission to use its plan. */
  consent?: boolean
}

/** How a ChatGPT sign-in ended. */
export type SignInResult =
  | {
      ok: true
      settings: Settings
      /**
       * The provider the sign-in is with. Several accounts can be signed in, each as a provider of
       * its own and each once. An account here is a registration with OpenAI: one person and one
       * of their workspaces, so the personal plan and a Team workspace of one address are two.
       * Where another provider held the registration that signed in, this is that provider, not
       * the one the sign-in was started for.
       */
      providerId: string
      /** True the first time a sign-in with plan usage succeeds on this computer: the moment to explain what it means. */
      welcome: boolean
      /** The registration was in the list already: the sign-in went to the provider that held it, and none was added. */
      already?: true
    }
  | {
      ok: false
      /** `denied`: the person said no on the sign-in page. */
      reason: 'cancelled' | 'denied' | 'timeout' | 'failed'
      detail: string
    }

/** Errors the page presents with a way out (a link, a button) instead of as plain text. */
export type ErrorHint = 'chatgpt-usage' | 'chatgpt-sign-in'

export interface PluginInfo {
  /** Folder name under the plugins directory. */
  id: string
  name: string
  version: string
  description: string
  /** It came with the app and was not put into the plugins folder by the person. */
  builtin: boolean
  enabled: boolean
  /**
   * `waiting`: enabled, but a service it injects is not available yet, or it is still being
   * loaded or applied. `held`: enabled, and not started because the app was started with every
   * plugin left out.
   */
  status: 'disabled' | 'active' | 'waiting' | 'error' | 'held'
  error?: string
  /** Names of the tools it currently provides. */
  tools: string[]
  /** Names of the skills it currently provides. */
  skills: string[]
  /** It is running with `chat`: it hears what is said in the conversations, and may write into them under names of its own. */
  chat: boolean
  /** It is running and has an interface for the page to load: a `ui/index.js` in its folder. */
  ui: boolean
  /** That interface comes with a style sheet, a `ui/index.css`, for the page to put in force for it. */
  uiStyle: boolean
  /** Which start of a plugin this is, counted since the app started; 0 while it is not running. Another number means it was started again, and its interface is to be loaded again. */
  run: number
  /** What it failed at where nobody caught it, since it was started. Of one that is not running, since it was stopped: in what it set going and did not stop. */
  failure?: PluginFailure
  /**
   * When the app gave up waiting for it to stop, the latest time if there were several. Absent
   * once it has stopped altogether. What it has not undone may go on. Of one that runs, an earlier
   * run is meant, which may go on beside the present one.
   */
  unstopped?: number
}

/** What a plugin failed at where nobody caught it: in code the app does not call, such as a timer or a server of its own (main/uncaught.ts). */
export interface PluginFailure {
  /** What the latest failure said. */
  message: string
  /** Where in its folder the latest came from, by its stack: `index.js:20`. Absent where the stack names none of its files. */
  where?: string
  /** When the latest was. */
  at: number
  /** How many there were. */
  count: number
}

/** A failure nobody caught, as the person is told of it in the corner of the window. */
export interface UncaughtNotice {
  /** What it said. */
  message: string
  /** The plugin it came from, whether that is running, and where in its folder the failure came from, where that is known. Absent where nothing says that it was a plugin's. */
  plugin?: { id: string; name: string; running: boolean; where?: string }
  /** Nothing says that it is the app's own either: a plugin may be behind it. */
  unsure?: boolean
}

export interface McpServerStatus {
  name: string
  transport: 'stdio' | 'http'
  state: 'disabled' | 'connecting' | 'connected' | 'error'
  error?: string
  /** Names of its tools as the model sees them (`mcp__server__tool`). */
  tools: string[]
  /** Once it is connected: how long starting it and getting its whole list of tools took, in milliseconds. */
  startedMs?: number
  /** Once it is connected: a guess at the tokens its tools take in every request (names, descriptions, parameters). */
  toolTokens?: number
  /** What the form on the page shows of it: its entry in mcp.json, but for the values of `env` and `headers`. */
  setup: McpServerSetup
}

/**
 * A server's entry in mcp.json as the page may see it. The values of `env` and `headers` stay in
 * the main process: only their names come to the page, and a value only ever goes the other way, to
 * be sealed.
 */
export interface McpServerSetup {
  command?: string
  args?: string[]
  cwd?: string
  url?: string
  /** The names in `env` (a local process) or in `headers` (a remote service). */
  secretKeys: string[]
}

/** A server as the form on the page sends it, to be added or changed. */
export interface McpServerInput {
  name: string
  /** One of `command` and `url`, not both. */
  command?: string
  args?: string[]
  cwd?: string
  url?: string
  /**
   * The names in `env` (with `command`) or in `headers` (with `url`), in order. One without a value
   * keeps the value saved under that name before; one with a value is given that value, sealed.
   */
  secrets: { key: string; value?: string }[]
}

/** One server of a configuration copied from another app, as it would be added. */
export interface McpPastedServer {
  name: string
  transport: 'stdio' | 'http'
  /** What it runs, a local process: shown before it is added, as pasted text is often from a web page. */
  command?: string
  args?: string[]
  /** Where it connects, a remote service. */
  url?: string
  /** The names in its `env` or `headers`: their values are sealed as it is added. */
  secretKeys: string[]
  /** There is a server of that name already, and it is replaced. */
  replaces: boolean
  /** Why it cannot be added as it is. */
  problem?: string
}

export interface SkillInfo {
  name: string
  description: string
  /** "user" for the user's own skills folder, "builtin" for those that come with the app, otherwise the id of the plugin that ships it. */
  source: string
  /** A command: only the person picks it (指令), and the model is not told of it (`user-only` in its front matter). */
  userOnly?: boolean
}

export type PermissionDecision = 'allow' | 'always' | 'deny'

/** What goes with a message besides its text and its skill. */
export interface SendExtras {
  /** What the model may do in the conversation without asking, as the page shows it at this moment. */
  mode?: PermissionMode
  /** The files put with the message. */
  attachments?: Attachment[]
  /**
   * With the first message of a new chat in a repository: the conversation is to work in a
   * worktree of that name, which is made before its turn begins (shared/worktree.ts).
   */
  worktree?: { name: string }
}

/**
 * How it stands with a folder that a model is to read: whether the person said yes to it, and
 * whether it still leads where it did then. Any folder on the way to it can become a link with
 * the next `git pull`, and the same path then leads somewhere else (main/folder-trust.ts).
 */
export type FolderTrust =
  /** They said yes, and it leads where it did, as far as that can be told: it may not be there just now. */
  | { kind: 'trusted' }
  /** They are to be asked. */
  | {
      kind: 'ask'
      /** Where it leads, where that is another place than its path says: a link is on the way. */
      leads?: string
      /** That is on another computer, as the link says. Nobody went there yet. */
      away?: true
      /** They said yes to this path before. */
      said?: true
      /** Where it led then, where that was written down. */
      before?: string
    }
  /** A link is on the way, and where it leads cannot be told: the folder cannot be used. */
  | { kind: 'unclear' }

/**
 * A message was not sent, as the person has to say yes to a folder first: `ask` is the folder
 * (`folderTrust`). Nothing was changed, and it can be sent again once they have, where they can.
 */
export interface AskFirst {
  ask: string
}

/** How taking a workspace out of the app ended. */
export type WorkspaceRemoval =
  /** `left` are the worktrees that stay, as other conversations than the deleted ones work in them. */
  | { kind: 'removed'; settings: Settings; left: LeftTree[]; /** The conversations deleted with it, by their ids. */ ids: string[] }
  /**
   * Some of its conversations work in worktrees of a repository that is not looked at, so nobody
   * can tell what those hold. `names` are the worktrees. Nothing was changed: the person is asked
   * first whether the conversations are to go alone (`uncheckedWords` in shared/worktree.ts).
   */
  | (Unchecked & { names: string[] })

/** What became of a message that was sent. */
export interface Sent {
  /** The session it went into: a new one, where none was named. */
  id: string
  /** It went out as a plain chat (`plain` on the message), which is for the main process to say and not for the page. */
  plain?: true
  /** The new conversation works in a worktree that was made for it: the worktree, and its folder, which is the conversation's `workspace`. */
  worktree?: WorktreeInfo & { folder: string }
}

/**
 * A message the person sent into a conversation that is at work (插话, main/interjections.ts): it
 * waits in the main process until the model has finished the step it is at, and is handed to it
 * then, with the others that wait. One that still waits when the work is over was handed to nobody.
 */
export interface WaitingMessage {
  /** Its name while it waits, which the main process gives it: by this it is taken back. */
  id: string
  text: string
  attachments?: Attachment[]
  /** When the person sent it, in milliseconds since 1970. */
  at: number
}

/**
 * A waiting message as the page is told of it for as long as it waits: its words, and of its files
 * the names alone. What the files hold stays in the main process until the message is handed
 * over, taken back (`withdraw`) or left when the work ends (`over`): the list is told again at
 * every step of a turn, and is not to carry them each time.
 */
export interface WaitingShown {
  id: string
  text: string
  /** The names of its files, in their order. */
  files?: string[]
  at: number
}

/** How the work of a conversation ended: by itself, by a stop, or in an error. */
export type WorkOver = 'done' | 'stopped' | 'error'

export type AgentEvent =
  | { type: 'reasoning_delta'; text: string }
  | { type: 'text_delta'; text: string }
  /**
   * What came of the message being written so far reads differently now: text that was taken for
   * the answer was the model's thinking (or the other way round), or held a tool call that was
   * taken out of it. `text` and `reasoning` are all of the message as it stands, in place of
   * what the deltas added up to; more deltas may follow.
   */
  | { type: 'assistant_rewrite'; text: string; reasoning: string }
  /** The model finished one assistant message (text and/or tool calls). */
  | { type: 'assistant_done' }
  | { type: 'tool_start'; call: ToolCall }
  | { type: 'tool_result'; id: string; output: string; viewV1?: import('./tool-view.ts').ToolView }
  /** The service searched the web, or read a page, with its own search tool. Told again under the same id as it goes on. */
  | { type: 'web_activity'; activity: WebActivity }
  /** What the message being written cites by now, all of it: told again whenever it names another source. */
  | { type: 'cited'; cited: Cited }
  | { type: 'permission_request'; id: string; call: PermissionCall }
  | { type: 'turn_end' }
  /**
   * What the person sent into the conversation while it was at work and the model has not been
   * handed (插话), all of it, as it stands now: told whenever it changes, of its files the names
   * alone (`WaitingShown`). With `over`, the work has ended that way, after `turn_end`, or never
   * began, and what the list holds was handed to nobody: it is the page's from here on, whole,
   * to send as any message is sent or to give back to the person.
   * `now`: it can go to the model at once (立即发送), which is so while a request of the turn is
   * under way; told again whenever that changes for words that wait.
   * `later`: another model was picked for the conversation than the one at work, so what waits,
   * and what is sent into the turn from here on, is for that one: none of it reaches the model
   * at work, and it goes once the turn is over. Told whenever a pick changes that, whether or
   * not anything waits: the message box says where a message sent now goes.
   */
  | { type: 'waiting'; messages: WaitingShown[]; over?: undefined; now?: boolean; later?: boolean }
  | { type: 'waiting'; messages: WaitingMessage[]; over: WorkOver }
  /**
   * The model is handed what the person sent while it worked: `message`, theirs, which stands in
   * the conversation from here on. Between two steps of a turn, after the answers of the calls;
   * or at once, where the person cut the request under way short for it (立即发送).
   */
  | { type: 'interjected'; message: Extract<StoredMessage, { role: 'user' }> }
  /** A plugin wrote a message into the conversation, and it has been kept (main/plugin-chat.ts). Between turns, never in one. */
  | { type: 'plugin_message'; message: PluginMessage }
  /** The numbers of the conversation, after a request or a tool call changed them. */
  | { type: 'stats'; stats: SessionStats }
  /** What the conversation has changed of files, after a file was written. Not with the numbers above, which come at every step: this can be a million characters. */
  | { type: 'changes'; changes: Changes }
  /**
   * The conversation has another name: the one the model wrote for it once its first turn was
   * over. It comes when it comes, a moment after that turn or well into the next one, and says
   * nothing of the turn: the list of sessions is what it is for.
   */
  | { type: 'titled'; title: string }
  /** A summary of the conversation is being asked of the model, which takes a while, or that has ended. */
  | { type: 'compacting'; on: boolean }
  /** The conversation was compacted. `messages` is all of it as it is kept now, with the mark of that in its place. */
  | { type: 'compacted'; messages: StoredMessage[] }
  /** The service has counted the conversation as the compaction made at `at` left it: `after` tokens, in place of the guess. */
  | { type: 'compaction_counted'; at: number; after: number }
  /**
   * The work of the conversation's worktree was merged into the main folder, by the person or by
   * the model. It can come at any time, in a turn or between two. `name` is that of the worktree.
   */
  | { type: 'merged'; record: MergeRecord; name: string }
  /** The merge `id` of the conversation was taken back, at `at`. */
  | { type: 'merge_undone'; id: string; at: number }
  /** `provider` is whose request failed, where the way out depends on that: which ChatGPT account, of the several that can be signed in. `at` is when, as the conversation keeps it. */
  | { type: 'error'; message: string; hint?: ErrorHint; provider?: string; at?: number }
  /**
   * Something the person should know that did not stop the turn. `code` is what the page words it
   * by; `detail` is what the service itself said, when that helps to look the matter up.
   */
  | {
      type: 'notice'
      code: 'fast-mode-refused' | 'effort-refused' | 'tools-as-text' | 'stream-refused' | 'compaction-failed' | 'images-refused' | 'documents-refused' | 'document-too-long' | 'plain-call-dropped' | 'memory-context-restarted'
      message: string
      detail?: string
      boundary?: MemoryBoundary
    }

export interface SessionEvent {
  sessionId: string
  event: AgentEvent
}

/** What became of an attempt to compact a conversation. */
export interface CompactionReport {
  /** Whether anything was done: results cleared, or a summary put in place. */
  done: boolean
  /** Earlier messages were outside this model's history and the remainder could not be compacted. */
  withheldFor?: string
  /** Why no summary was made although one was called for, in the words of whoever refused it. */
  problem?: string
}

/**
 * Why a file that an answer points to cannot be shown or opened: it is not there, it is not in the
 * folder of the conversation, or that folder itself leads somewhere else by now (`FolderTrust`).
 */
export type FileProblem = 'missing' | 'outside' | 'moved'

/** A picture an answer shows, as an address the page can draw, or why there is none. */
export type ImagePreview = { ok: true; url: string } | { ok: false; reason: FileProblem | 'not-image' | 'too-large' }

/**
 * What became of a press on a link to a file. `revealed`: the file was pointed out in its folder
 * and not opened, as is done with every kind of file that opening might run. Neither was done where
 * Windows would have gone to something else by its path: `elsewhere`, for one of the names in it, or
 * `redirected`, for the `desktop.ini` of one of the folders, which `detail` is the path of
 * (shell-path.ts). `remote`: a file the person put with a message lies on another computer, which
 * the system would go to (`openAttached`, workspace-files.ts).
 */
export type OpenOutcome =
  | { ok: true; how: 'opened' | 'revealed' }
  /** A text file that a link names at a line of it (D11): shown in the app's own window, at that line. */
  | { ok: true; how: 'shown'; name: string; text: string; line: number }
  | { ok: false; reason: FileProblem | 'elsewhere' | 'redirected' | 'remote' | 'failed'; detail?: string }

/**
 * What became of a page on the web that an answer links to. Opened, it is in the person's
 * browser, and `settings` are there when the site was kept as one not to ask about again. Not
 * opened: `ask` says the person is to be asked first, `not-web` that the address is no page on
 * the web, `failed` that the system could not open it.
 */
export type LinkOutcome = { opened: true; settings?: Settings } | { opened: false; reason: 'ask' | 'not-web' | 'failed' }

export interface HarnessApi {
  /** The interface language the window was opened in. The page goes by it until it has the settings. */
  openedIn: UiLanguage
  /** Rejects where they cannot be read, and were not read before: the app goes by nothing else in their place. */
  getSettings(): Promise<Settings>
  /**
   * Told when the settings are to be asked for again: the app gave those of a first start, as the
   * file was not there to be read, and it is there by now (D16). Returns the function that stops the telling.
   */
  onSettingsRead(listener: () => void): () => void
  /** What the running app is: its version, as it was built. */
  appInfo(): Promise<{ version: string }>
  /** What is known about newer builds: the one running, when the app last looked, and what it found (shared/update.ts). */
  updateState(): Promise<UpdateState>
  /** Looks on GitHub now whether a newer build is published. Always resolves: a look that fails says so in the state. */
  checkForUpdate(): Promise<UpdateState>
  /** Whether the app looks by itself, once a day at most. */
  setAutoUpdateCheck(on: boolean): Promise<UpdateState>
  /** The page is up and listening: the app looks by itself now if the person lets it and a look is due. */
  autoCheckForUpdate(): Promise<UpdateState>
  /** Told when what is known about updates changes, and when a look of the app's own finds a newer build. */
  onUpdateEvent(listener: (event: UpdateEvent) => void): () => void
  /** The tabs that bear a blue dot for a new feature the person has not opened yet (shared/news.ts). */
  newsState(): Promise<NewsState>
  /** The person opened a tab: its dot goes. Resolves with the tabs that still bear one. */
  newsSeen(place: NewsPlace): Promise<NewsState>
  /** Adds a provider or changes one. Resolves with the updated settings. */
  saveProvider(input: ProviderInput): Promise<Settings>
  /** The last provider cannot be removed. */
  removeProvider(id: string): Promise<Settings>
  /**
   * Opens the ChatGPT sign-in page in the browser. Resolves once it is open, with the page's
   * address for a person whose browser did not come up; `finishSignIn` tells how it ended.
   */
  startSignIn(options?: SignInOptions): Promise<{ url: string }>
  /** Resolves when the sign-in started last has ended, one way or another. */
  finishSignIn(): Promise<SignInResult>
  cancelSignIn(): Promise<void>
  /**
   * Signs a provider out of ChatGPT. `revoked` is false when OpenAI could not be told: the tokens
   * are gone from this computer either way, but the person may want to disconnect the app in ChatGPT.
   */
  signOut(providerId: string): Promise<{ settings: Settings; revoked: boolean }>
  /**
   * Makes a provider and one of its models the one messages go to, and the one new chats start
   * with: the person picked it. With `sessionId`, the saved conversation on the page keeps it as
   * the model it goes on with (`Session.model`), wherever the conversation is just then: at work,
   * or in its file.
   */
  selectModel(providerId: string, model: string, sessionId?: string): Promise<Settings>
  /**
   * Has messages go to the model a conversation goes on with, as it is opened, or with null to the
   * one picked last, as a new chat begins. Nothing is picked by this, and nothing written down.
   */
  resumeModel(model: ConversationModel | null): Promise<Settings>
  /**
   * The models a provider offers. Rejects when the service cannot be asked (no key, unreachable):
   * the first line of the error says why in a few words, and what follows, if anything, is what was said of it.
   */
  listModels(providerId: string): Promise<ModelChoice[]>
  /** Keeps which of a provider's models show in the list of models, in place of what was kept. Resolves with the updated settings. */
  setModelPicks(providerId: string, picks: ModelPicks): Promise<Settings>
  /**
   * Takes one step of trying out a provider as its form has it, unsaved. A key goes along by the
   * rules of saving: one typed in, or the stored one while the host stays, and neither where it
   * would cross the network as it is. What the service refuses is in the answer; rejects where
   * the form itself cannot be tried, with the reason.
   */
  testProvider(input: ProviderInput, step: ProviderTestStep): Promise<ProviderTestResult>
  /** Nobody waits for the answer of the model that is being tried any more: the form was left or changed. */
  endProviderTest(): void
  /** Applies to the current model, from the next message on. Resolves with the updated settings. */
  setReasoningEffort(effort: ReasoningEffort): Promise<Settings>
  /** Asks for faster answers from the current model, or stops asking. Resolves with the updated settings. */
  setFastMode(on: boolean): Promise<Settings>
  /** Lets the current model search the web with its service's own search tool, or stops it. Resolves with the updated settings. */
  setWebSearch(on: boolean): Promise<Settings>
  /** Asks the model service about the current model. Null when it has nothing to say or cannot be reached. */
  getModelInfo(): Promise<ModelInfo | null>
  /** Says how many tokens the context of a model holds, for a model the app cannot find it out for. Null takes the number back. */
  setContextWindow(providerId: string, model: string, tokens: number | null): Promise<Settings>
  /** Switches the counting of what conversations cost on or off. */
  setStats(on: boolean): Promise<Settings>
  /** Chooses the look of the app: dark, light, or as the system is set. It holds at once. Resolves with the updated settings. */
  setTheme(theme: Theme): Promise<Settings>
  /** Chooses the interface language and resolves with the updated settings. */
  setUiLanguage(language: UiLanguage): Promise<Settings>
  /** Switches the naming of conversations by the model, after their first turn, on or off. */
  setTitles(on: boolean): Promise<Settings>
  /** Shows, or no longer shows, under each conversation in the list when it was last gone on with. */
  setSessionTimes(on: boolean): Promise<Settings>
  /** Changes how large the conversation is written, or the font of the app or of its code. What is left out stays as it is. */
  setTextLook(change: TextLookChange): Promise<Settings>
  /** Has the Enter key in the message box send the message, or make a new line. */
  setEnterKey(key: EnterKey): Promise<Settings>
  /** Changes whether, and from where on, conversations are compacted by themselves. What is left out stays as it is. */
  setCompaction(change: CompressionChange): Promise<Settings>
  /** The instructions the app itself gives every model, for showing them next to the person's own. */
  builtinPrompt(): Promise<string>
  /**
   * Gives a provider's models instructions of the person's own; null, or a prompt without text,
   * takes them away. Counts from the next message. Resolves with the updated settings.
   */
  setPrompt(providerId: string, prompt: CustomPrompt | null): Promise<Settings>
  listPlugins(): Promise<PluginInfo[]>
  /** Whether the app was started with every plugin left out (`--no-plugins`), the way out when a plugin keeps it from being usable. */
  pluginsHeld(): Promise<boolean>
  /** Resolves with the refreshed list. */
  setPluginEnabled(id: string, enabled: boolean): Promise<PluginInfo[]>
  /** Stops a running plugin and starts it again, to take up changes in its folder. Resolves with the refreshed list. */
  reloadPlugin(id: string): Promise<PluginInfo[]>
  /**
   * Tells when a plugin was switched on or off, so that the page loads or drops its interface, and
   * when one that nobody waited for any more has started, has failed to, or has come to its stop
   * (`unstopped`). Returns the function that stops the telling.
   */
  onPluginsChanged(listener: () => void): () => void
  /** The version of the Git for Windows on this computer where it is one with known security problems ("2.53.0.windows.4"); null for any other git, and for none. */
  oldGit(): Promise<string | null>
  /** The failures nobody caught that the person was not told of yet. Each is handed out once: whoever asks tells the person. */
  takeUncaught(): Promise<UncaughtNotice[]>
  /** Tells that something failed where nobody caught it, in a plugin or in the app itself: once a second at most. Returns the function that stops the telling. */
  onUncaught(listener: () => void): () => void
  /** Asks the main-process half of a plugin a question on behalf of its interface. Rejects when the plugin is off or has no answer to it. */
  callPlugin(plugin: string, name: string, payload?: unknown): Promise<unknown>
  /** What the main-process halves of plugins tell their interfaces. Returns the function that stops the telling. */
  onPluginEvent(listener: (told: { plugin: string; event: string; payload: unknown }) => void): () => void
  openPluginsFolder(): Promise<void>
  listSkills(): Promise<SkillInfo[]>
  openSkillsFolder(): Promise<void>
  /**
   * The text of mcp.json and the state of each server in it. Every value of `env` and `headers` is
   * written as a placeholder there; saved as it is, it keeps the value. `error` is set when the file
   * could not be loaded. `config` is null where the file is no JSON: nothing of it is shown then,
   * and it is put right in another program (`showMcpFile`). Each time this is asked while the file
   * did not load, the file is read anew.
   */
  getMcp(): Promise<{ config: string | null; servers: McpServerStatus[]; error?: string }>
  /** Points mcp.json out in its folder. */
  showMcpFile(): Promise<void>
  /** Validates and saves the text, then reconnects. Rejects with a readable message when it is invalid. */
  saveMcp(config: string): Promise<McpServerStatus[]>
  reconnectMcp(): Promise<McpServerStatus[]>
  mcpStatus(): Promise<McpServerStatus[]>
  /** Switches one server on or off in mcp.json, and connects or closes that one alone. Resolves with every server's state. */
  setMcpEnabled(name: string, enabled: boolean): Promise<McpServerStatus[]>
  /** Adds a server (`was` null), or changes the one called `was`, then connects that one alone. Rejects with a readable message when it is invalid. */
  saveMcpServer(was: string | null, server: McpServerInput): Promise<McpServerStatus[]>
  /** Takes a server out of mcp.json and closes it. */
  removeMcpServer(name: string): Promise<McpServerStatus[]>
  /** Connects one server again, as mcp.json has it. */
  reconnectMcpServer(name: string): Promise<McpServerStatus[]>
  /** The servers in a configuration copied from another app, each checked. Rejects where the text is no such configuration. */
  readPastedMcp(text: string): Promise<McpPastedServer[]>
  /** Adds the named servers of a pasted configuration, in place of those of the same name, and connects them. */
  addPastedMcp(text: string, names: string[]): Promise<McpServerStatus[]>
  /** How it stands with the connectors (connectors.ts). No token is in it, sealed or not. */
  connectorsState(): Promise<ConnectorsState>
  /**
   * Connects one with a token the person pasted, in place of the token that is kept where there is
   * one. The token is checked before anything is sent, and kept only once the service took it.
   * Rejects with a readable message where it did not connect: what was kept before is still kept then.
   */
  connectConnector(id: ConnectorId, token: string): Promise<ConnectorsState>
  /** Connects one again with the token that is kept. */
  retryConnector(id: ConnectorId): Promise<ConnectorsState>
  /** Switches one off, which closes it and keeps its token, or on again. */
  setConnectorEnabled(id: ConnectorId, enabled: boolean): Promise<ConnectorsState>
  /** Closes one, takes its tools back, and deletes the token that is kept here. */
  disconnectConnector(id: ConnectorId): Promise<ConnectorsState>
  /**
   * Switches on what a connector may write, with a second token, or puts that token in place of
   * the one kept for writing. Rejects with what to tell the person where it did not connect: what
   * was kept before is still kept then.
   */
  enableConnectorWrite(id: ConnectorId, token: string): Promise<ConnectorsState>
  /** Connects the connection that writes again with the token kept for it. */
  retryConnectorWrite(id: ConnectorId): Promise<ConnectorsState>
  /** Switches writing off: its connection is closed, its tools are taken back, and the token kept for it is deleted. Reading goes on. */
  disableConnectorWrite(id: ConnectorId): Promise<ConnectorsState>
  /**
   * Allows merging pull requests through a connector that writes, or takes that back. The tool
   * that merges is offered to a model only while it is allowed, and every call of it is asked about.
   */
  setConnectorMerge(id: ConnectorId, allowed: boolean): Promise<ConnectorsState>
  /** Opens the system folder dialog. Resolves with null when it is cancelled. The folder is not remembered until it is trusted or used. */
  pickWorkspace(): Promise<string | null>
  /** Looks how it stands with a folder: whether the person is to be asked before a model reads it. */
  folderTrust(folder: string): Promise<FolderTrust>
  /**
   * Says that models may read a folder: the person's yes to the question that is asked of a folder
   * before a model reads it for the first time, and again where it leads somewhere else by now.
   * `leads` is where they were shown that it does (`FolderTrust`); where that has changed again,
   * this rejects. The folder is remembered among those used. Resolves with the updated settings.
   */
  trustFolder(folder: string, leads?: string): Promise<Settings>
  /** Folders used before that still exist, most recent first. */
  listWorkspaces(): Promise<string[]>
  /**
   * Gives a workspace a name of the person's own, for the lists of the app: the folder on the disk
   * keeps its name. An empty name, or the folder's own, takes a given one back. Resolves with the
   * updated settings.
   */
  renameWorkspace(folder: string, name: string): Promise<Settings>
  /** Archives the sessions the list shows under a workspace. Resolves with their ids. */
  archiveWorkspace(folder: string): Promise<string[]>
  /**
   * Takes a workspace out of the app: deletes the named sessions of it, which are the ones the
   * person was shown and said yes to, no longer offers the folder, and forgets the name it was
   * given. Its archived sessions stay. Nothing in the folder itself is touched but the worktrees
   * those sessions work in, which go with them as in `deleteSession`. `leaveWorktrees` is the
   * person's yes to leaving the ones that cannot be looked at. Resolves with the updated
   * settings, or with what they are to be asked first.
   */
  removeWorkspace(folder: string, sessions: string[], opts?: { leaveWorktrees?: boolean }): Promise<WorkspaceRemoval>
  /**
   * Puts a folder in the list as a workspace, with no conversation in it yet (the + beside 工作区).
   * Only a folder that is there and that the person said a model may read (`trustFolder`). Resolves
   * with the updated settings.
   */
  addWorkspace(folder: string): Promise<Settings>
  /** A picture in the workspace that an answer shows. `address` is what the answer wrote: a path, or a file: address. */
  readImage(workspace: string, address: string): Promise<ImagePreview>
  /** Opens a file or folder in the workspace that an answer points to, with the program the system has for it. */
  openFile(workspace: string, address: string): Promise<OpenOutcome>
  /**
   * Opens a file the person put with one of their messages in the conversation `session`, pressed
   * there: as a file an answer links to is opened, or pointed out in its folder. `file` is where it
   * lay as it was put with the message; only such a place is opened.
   */
  openAttachment(session: string, file: string): Promise<OpenOutcome>
  /**
   * Opens a page on the web that an answer links to, in the person's browser. Without `answer` it
   * is opened only where the person said not to ask again about its site; otherwise the page is
   * told to ask them (`LinkOutcome`). With `answer`, their yes to that question, it is opened,
   * and its site is kept when they said so.
   */
  openWeb(address: string, answer?: { remember: boolean }): Promise<LinkOutcome>
  /** Takes a site off those whose links open without the question first. Resolves with the updated settings. */
  forgetSite(site: string): Promise<Settings>
  /**
   * The repository on GitHub that a workspace is a clone of, by what its own settings name as the
   * origin. Null when it is none, or when the folder is not one a model may read.
   */
  githubRepo(workspace: string): Promise<GitHubRepo | null>
  /** The saved conversations. One whose file cannot be read for now is listed as it was read last. */
  listSessions(): Promise<SessionSummary[]>
  /** Told when that list is to be asked for again: some conversations can be read by now. Returns the function that stops the telling. */
  onSessionsChanged(listener: () => void): () => void
  /** The conversations in which every word of `query` is found, in the name or in what was said. */
  searchSessions(query: string): Promise<SessionHit[]>
  /** Null for a conversation that is gone. Rejects where its file cannot be read for now, or is broken: that one is there. */
  loadSession(id: string): Promise<Session | null>
  /**
   * Tells the main process which saved conversation is open on the page, or that none is (a new chat
   * with no message yet): it is where a plugin's message goes that names no conversation.
   */
  pageConversation(id: string | null): void
  /**
   * Deletes a conversation, and with it a worktree it has, as long as that holds nothing of its
   * own. `leaveWorktree` is the person's yes to deleting the conversation alone where its
   * worktree cannot be looked at (`unchecked` in shared/worktree.ts): the worktree stays where it is.
   * It also stays where another conversation works in it, which is told; null where it does not.
   */
  deleteSession(id: string, opts?: { leaveWorktree?: boolean }): Promise<LeftTree | null>
  renameSession(id: string, title: string): Promise<void>
  /**
   * Archived sessions stay on disk and can be brought back. Archived with a `category`, the session
   * stands in that one among them (shared/archive-categories.ts); with none, in no category, also
   * one that was archived before. Brought back, it stands in none.
   */
  setSessionArchived(id: string, archived: boolean, category?: string | null): Promise<void>
  /**
   * Gives a category of the archived sessions another name, or, with null, takes the category
   * away: its sessions stay archived, in no category. A name that another category has puts the
   * two together. None of the sessions is deleted or brought back.
   */
  renameArchiveCategory(from: string, to: string | null): Promise<void>
  /** The mark before the session's name in the list; null takes it away. */
  setSessionIcon(id: string, icon: SessionIcon | null): Promise<void>
  /**
   * Moves a conversation into the workspace of `folder`: from its next message it works in that
   * folder, and the model is told it moved. Not one at work, nor one in a worktree, whose files
   * belong to its repository. Resolves with the updated settings: the workspace it leaves stays
   * in the list, emptied (`listedWorkspaces`).
   */
  moveSession(id: string, folder: string): Promise<Settings>
  /**
   * Starts a turn. Creates the session when `sessionId` is null. Resolves with the session's id,
   * and with whether the message went out as a plain chat. Where the person has to say yes to the
   * folder first, nothing is done, and it resolves with that folder (`AskFirst`).
   * `skill` names a skill the user picked for this message; `extras` holds what else goes with it.
   */
  send(sessionId: string | null, workspace: string, text: string, skill?: string, extras?: SendExtras): Promise<Sent | AskFirst>
  /**
   * Opens the system dialog for picking files to put with a message, and reads those picked.
   * Resolves with nothing in it when the dialog is cancelled.
   */
  pickAttachments(): Promise<AttachmentsRead>
  /**
   * Reads files the person dropped on the message box, or pasted into it, the way picked ones are
   * read: each as its bytes (only its beginning, for one larger than any picture that is read
   * whole), how large it is, and where it lies (`pathOf`).
   */
  readAttachments(files: { name: string; data: ArrayBuffer; size: number; path: string }[]): Promise<AttachmentsRead>
  /** Where a dropped or pasted file lies on the disk, in full; empty for one that lies nowhere, such as a picture copied from a page. */
  pathOf(file: File): string
  /**
   * Sets what the model may do in a saved conversation without asking. It counts from the next
   * tool call, also in a turn that is under way; a question that is already waiting still waits
   * for its answer.
   */
  setPermissionMode(sessionId: string, mode: PermissionMode): Promise<void>
  /**
   * Compacts a conversation now, with the model in use, whatever its context still holds. What
   * was done is told through `onEvent`, as in a turn. `done` is false when there was nothing
   * worth compacting; `problem` says why no summary could be had.
   */
  compactSession(sessionId: string): Promise<CompactionReport>
  resultPage(sessionId: string, id: string, offset: number, column: number): Promise<import('./tool-view.ts').ResultPage | null>
  stop(sessionId: string): Promise<void>
  /**
   * Sends a message into a conversation that is at work (插话): it waits there, and the model is
   * handed it, with the others that wait, once it has finished the step it is at. One sent while
   * the turn is still on its way to its beginning waits for it. Resolves with the name it waits
   * under; or with `idle` where the conversation is not at work, or not any more: nothing was
   * taken then, and the page keeps the message for the person, who says what becomes of it.
   * `at`: when they first sent it, of one that an earlier turn left behind; otherwise it is now.
   */
  interject(sessionId: string, text: string, extras?: Pick<SendExtras, 'attachments'> & { at?: number }): Promise<{ id: string } | { idle: true }>
  /** Takes back a message that still waits (`interject`). Resolves with it, or with null where the model has it by now. */
  withdraw(sessionId: string, id: string): Promise<WaitingMessage | null>
  /**
   * 立即发送: what waits in a conversation at work goes to the model at once. The request it has
   * under way is cut short, what it had written by then stays, and it is asked again with these
   * words at the end. Resolves with false where that cannot be done just now (a tool runs, a
   * question waits for the person, another model was picked): they wait on.
   */
  sayNow(sessionId: string): Promise<boolean>
  /**
   * What waits in a conversation at work just now, whether it can go at once (`sayNow`), and
   * whether it is for another model by now than the one at work (`later` of the `waiting`
   * event): for a page that did not follow its turn from the start.
   */
  waiting(sessionId: string): Promise<{ messages: WaitingShown[]; now: boolean; later: boolean }>
  respondPermission(id: string, decision: PermissionDecision): Promise<void>
  onEvent(listener: (e: SessionEvent) => void): () => void
}
