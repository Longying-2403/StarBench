// Claude through the Anthropic Messages API, with the official SDK.

import Anthropic from '@anthropic-ai/sdk'
import { normalizeUsage, sentTokens } from '../../shared/stats.ts'
import type { ChatMessage, ModelChoice, ModelInfo, ToolCall } from '../../shared/types.ts'
import type { WebActivity } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { saysTooLong } from '../compaction.ts'
import { InterfaceError } from '../interface-language.ts'
import { DocumentsRefused, ImagesRefused, RequestTooLarge, carriesDocuments, carriesImages, refusesDocuments, refusesImages, saysTooLarge, userDocuments, userImages } from './attachments.ts'
import { isErrorResult, newReply, replayOf, searchNote, userText, withSearchNote, withToolResults } from './history.ts'
import { modelRequestError } from './redirect.ts'
import { anthropicClient } from './sdk-clients.ts'
import { ProviderFailure, stopReason } from './types.ts'
import type { AssistantMessage, Connection, ListOptions, ModelReply, ModelRequest, ProviderAdapter } from './types.ts'
import { CitedLog, WebLog, claudeCall, claudeResult } from './web-search.ts'

type MessageParam = Anthropic.Beta.BetaMessageParam
type BlockParam = Anthropic.Beta.BetaContentBlockParam
type ResultBlock = Anthropic.Beta.BetaToolResultBlockParam
/** What the service answers one request with, and the blocks it is made of. */
type Answer = Anthropic.Beta.BetaMessage
type Block = Anthropic.Beta.BetaContentBlock
type Usage = Anthropic.Beta.BetaUsage
/** What `client.beta.messages.stream` takes. */
type StreamParams = Parameters<Anthropic['beta']['messages']['stream']>[0]

const OFFICIAL_API = 'https://api.anthropic.com'
const TIMEOUT_MS = 8000

/**
 * The list of models comes in pages, and only the service says whether there is another. One that
 * always does, a gateway gone wrong or one that means to, would keep the app asking for as long as
 * it runs: each page has its own time, and the client fetches the next by itself. So the list is
 * held to limits, as the list of an MCP server's tools is (`listTools` in mcp.ts), and one that
 * goes past them is not used at all.
 */
export const MAX_MODEL_PAGES = 50
export const MAX_MODELS = 5000
/** How long the whole list is given. */
const LIST_TIMEOUT_MS = 30_000
/** Room for the answer and the thinking of one step; every current model can write more than this. */
const MAX_OUTPUT_TOKENS = 64_000
/** The levels `output_config.effort` takes. */
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
type Effort = (typeof EFFORTS)[number]

/**
 * Models that can decline a request for safety reasons and for which the service can hand the
 * request to another model instead of returning the refusal. Other models reject the parameter
 * or ignore it, so it is sent only for these. Which model takes over goes by what the request was
 * declined for, and the service decides that; for some reasons there is none, and the refusal stands.
 */
const WITH_FALLBACK = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5'])
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

/**
 * Claude's own web search and page reading, which run on Anthropic's side. These versions are
 * called by the model directly; the later ones go through code execution first by default, which
 * took 18 s and 37k tokens for a question the direct search answered in 4 s (tried 2026-11-23).
 * Claude may search and read this many times. By its documentation the service counts that over a
 * whole turn: the requests that bring nothing but results of the app's tools, or go on with a paused
 * reply, count with those before them. A page read gives the model at most this many tokens of the
 * page. Searches cost $10 per 1,000; reading costs only the tokens it adds.
 * Reading takes only addresses that are already in the conversation: the service sees to that.
 */
/**
 * What Claude is to do with a thinking block it is sent back when the conversation before the
 * block is no longer the one it was written in (other instructions, other tools, earlier messages
 * changed): leave the block out and go on. Without this, Claude Opus 5.5 refused the next request
 * once web search had been switched off, which changes the tools, the instructions and the
 * earlier replies (tried 2026-11-23). Haiku 5.5 takes the setting too.
 */
const BINDING_BETA = 'thinking-binding-controls-2026-08-01'

const SERVER_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  { type: 'web_search_20250305', name: 'web_search', max_uses: 8 },
  { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 8, max_content_tokens: 40_000 }
]

/**
 * How many times one reply is gone on with after the service paused it. Claude's searches run
 * within the request, and after some rounds of them (ten, as its documentation has it) the
 * service stops in the middle of the reply and hands over what there is (`pause_turn`). Sent
 * back to it as it came, as the last message, it goes on from there, and may stop again. How often
 * Claude may search counts over all of these requests (see above), so a few of them are enough.
 * A service that pauses still after that is not asked again: from then on it is for the person to
 * say whether the reply should go on.
 */
const MAX_RESUMES = 5

const baseURLOf = (connection: Connection): string => connection.baseURL.trim().replace(/\/+$/, '') || OFFICIAL_API
/** A gateway in front of the API may not know the newer request fields, so those go to the real API only. */
const isOfficial = (connection: Connection): boolean => baseURLOf(connection) === OFFICIAL_API

function clientFor(connection: Connection, timeout?: number, once = false): Anthropic {
  // Nothing set in the environment of whoever starts the app is used with it (sdk-clients.ts).
  return anthropicClient({
    apiKey: connection.apiKey,
    baseURL: baseURLOf(connection),
    ...(timeout ? { timeout } : {}),
    ...(timeout || once ? { maxRetries: 0 } : {})
  })
}

/** What the service says about a model, as far as the requests depend on it. */
export interface ModelFacts {
  name: string
  maxTokens: number | null
  /** How many tokens of input the model takes: its context window. */
  contextWindow: number | null
  /** Whether the model takes `thinking: { type: "adaptive" }`. */
  adaptive: boolean
  /** The effort levels it takes; empty when it has no effort setting. */
  efforts: Effort[]
}

const factsCache = new Map<string, Promise<ModelFacts>>()

function factsFor(connection: Connection): Promise<ModelFacts> {
  const key = `${baseURLOf(connection)}\n${connection.apiKey}\n${connection.model}`
  let facts = factsCache.get(key)
  if (!facts) {
    facts = clientFor(connection, TIMEOUT_MS)
      .models.retrieve(connection.model)
      .then((info) => {
        const caps = info.capabilities
        return {
          name: info.display_name,
          maxTokens: info.max_tokens,
          contextWindow: info.max_input_tokens,
          adaptive: caps ? caps.thinking.types.adaptive.supported : true,
          efforts: caps?.effort.supported ? EFFORTS.filter((level) => caps.effort[level]?.supported) : []
        }
      })
    factsCache.set(key, facts)
    // A failed lookup is asked again next time instead of being remembered.
    facts.catch(() => factsCache.delete(key))
  }
  return facts
}

/** Ids from another service can hold characters the Messages API does not take in a tool id. */
const safeId = (id: string): string => id.replace(/[^a-zA-Z0-9_-]/g, '_') || 'call'

function parseInput(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}')
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * A block of a reply of Claude's as it goes back to a request without the search tools: a
 * search becomes a note of what it looked for and found (`searchNote`), its results are left
 * out, and the text loses the citations that pointed into them. Sent as they were, the model
 * went on writing its citations into the answer as text, like `(cite index="4-1">…</cite>`; sent
 * without a word of the search, it took its own sources back as made up (both tried 2026-11-23).
 * Thinking blocks are not touched. `begun` names the searches the reply began itself: the results
 * of one that was begun in the reply before it are told of where they stand.
 */
function withoutSearch(block: BlockParam, web: readonly WebActivity[], begun: ReadonlySet<string>): BlockParam[] {
  const results = resultsFor(block)
  if (results !== undefined && begun.has(results)) return []
  const id = block.type === 'server_tool_use' ? block.id : results
  if (id !== undefined) {
    const searched = web.find((a) => a.id === id) ?? claudeCall(block)
    return searched ? [{ type: 'text', text: searchNote(searched) }] : []
  }
  if (block.type === 'text' && block.citations) {
    const { citations: _gone, ...rest } = block
    return [rest]
  }
  return [block]
}

/** The search or page read whose results a block holds, by its id. Undefined for any other block. */
const resultsFor = (block: BlockParam | Block): string | undefined =>
  block.type === 'web_search_tool_result' || block.type === 'web_fetch_tool_result' ? block.tool_use_id : undefined

/** What of a reply is the affair of the model that wrote it: what it thought, what it said between calls, and the tools of the app it called. */
const ITS_OWN = new Set(['thinking', 'redacted_thinking', 'connector_text', 'tool_use'])

/**
 * The blocks of an answer, or of a whole reply, as they are kept, to go back as they came. Where
 * another model took over (`fallback`), it went on from the words of the one before it alone. What
 * that one had thought stays behind, by the service's documentation, and so does a tool it called:
 * the call is not run and has no result. A search it had begun stays behind where it has no
 * results: it is run by nobody. And so does a text with nothing in it, where that one was stopped
 * as it began to speak: the service may refuse such a text, and every message after it as well.
 */
function keptBlocks<B extends Block | BlockParam>(blocks: readonly B[]): B[] {
  const taken = blocks.findLastIndex((b) => b.type === 'fallback')
  const answered = new Set(blocks.flatMap((b) => resultsFor(b) ?? []))
  return blocks.filter((b, at) => {
    if (at > taken) return true
    if (b.type === 'server_tool_use') return answered.has(b.id)
    return b.type === 'text' ? b.text.trim() !== '' : !ITS_OWN.has(b.type)
  })
}

/** The searches and page reads that are begun in these blocks, by their ids. */
const begunIn = (blocks: readonly (BlockParam | Block)[]): Set<string> => new Set(blocks.flatMap((b) => (b.type === 'server_tool_use' ? [b.id] : [])))

/**
 * Claude's own replies as they go back to it, each in the place of its message: exactly as they
 * came, since thinking blocks are signed and must not change. The searches in them go back only
 * to a request that offers them (`withoutSearch`), and only with both their sides. The service
 * refuses a conversation in which one is missing, and would refuse every message after it too.
 *
 * A search without results is one that still waits to be run. The service runs it with the next
 * request, as long as nothing but the results of the app's own tools comes after the reply: Claude
 * called one of those along with it. Once anything else was said (the person stopped the turn and
 * wrote something new, say) it is never run, and is told of as one that brought nothing.
 *
 * Results without their search are left where the reply before them, which began it, went into a
 * summary. Such a reply goes back without its searches, as the words in it cite what is not there.
 */
function ownReplies(messages: readonly ChatMessage[], connection: Connection, withFallback: boolean, withSearch: boolean): (BlockParam[] | undefined)[] {
  const replies = messages.map((message) => {
    const blocks = message.role === 'assistant' ? replayOf(message, connection) : undefined
    // A block marking a hand-over to a fallback model is only understood together with that feature.
    // Conversations of earlier versions still hold what is to stay behind with it.
    return Array.isArray(blocks) ? keptBlocks(blocks as BlockParam[]).filter((b) => withFallback || b.type !== 'fallback') : undefined
  })
  /** The searches that go back as they were begun, and those of them that go back with results. */
  const begun = new Set<string>()
  const answered = new Set<string>()
  const asTheyCame = replies.map((blocks = []) => {
    const own = begunIn(blocks)
    const results = blocks.flatMap((b) => resultsFor(b) ?? [])
    if (!withSearch || !results.every((id) => own.has(id) || begun.has(id))) return false
    for (const id of own) begun.add(id)
    for (const id of results) answered.add(id)
    return true
  })
  const last = messages.findLastIndex((message) => message.role !== 'tool')
  return replies.map((blocks, at) => {
    const own = begunIn(blocks ?? [])
    const web = (messages[at] as AssistantMessage).web ?? []
    return blocks?.flatMap((b) => (asTheyCame[at] && (b.type !== 'server_tool_use' || answered.has(b.id) || at === last) ? [b] : withoutSearch(b, web, own)))
  })
}

function toMessages(request: ModelRequest, withFallback: boolean, withSearch: boolean): MessageParam[] {
  const out: MessageParam[] = []
  const messages = withToolResults(request.messages)
  const own = ownReplies(messages, request.connection, withFallback, withSearch)
  /** The user message the results of one step's tool calls are collected in: they must arrive together. */
  let results: ResultBlock[] | null = null
  /** The calls in Claude's own reply before them, by their ids. Undefined where that reply was put together here, with all its calls. */
  let called: Set<string> | undefined
  for (const [at, message] of messages.entries()) {
    if (message.role === 'tool') {
      // The result of a call that stays behind (`keptBlocks`) does so too.
      if (called && !called.has(message.tool_call_id)) continue
      if (!results) {
        results = []
        out.push({ role: 'user', content: results })
      }
      results.push({
        type: 'tool_result',
        tool_use_id: safeId(message.tool_call_id),
        content: message.content || '(no output)',
        ...(isErrorResult(message.content) ? { is_error: true } : {})
      })
      continue
    }
    results = null
    called = undefined
    if (message.role === 'user') {
      const text = userText(message, request.connection)
      const images = userImages(message, request.connection)
      const documents = userDocuments(message, request.connection)
      // PDFs and pictures go in front of the words about them, which is where Claude reads them best. A PDF carries its name as its title.
      const blocks: BlockParam[] = [
        ...documents.map((pdf): BlockParam => ({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.data }, title: pdf.name })),
        ...images.map((image): BlockParam => ({ type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } })),
        ...(text ? [{ type: 'text' as const, text }] : [])
      ]
      out.push({ role: 'user', content: images.length || documents.length ? blocks : text })
      continue
    }

    const blocks = own[at]
    if (blocks) {
      called = new Set(blocks.flatMap((b) => (b.type === 'tool_use' ? [b.id] : [])))
      if (blocks.length) out.push({ role: 'assistant', content: blocks })
      continue
    }
    const content: BlockParam[] = []
    // Another service's reply, with its searches told in words.
    const text = withSearchNote(message)
    if (text.trim()) content.push({ type: 'text', text })
    for (const call of message.tool_calls ?? []) {
      content.push({ type: 'tool_use', id: safeId(call.id), name: call.name, input: parseInput(call.arguments) })
    }
    if (content.length) out.push({ role: 'assistant', content })
  }
  return out
}

/**
 * The request for one step of a turn. `facts` is what the service said about the model, or null
 * when it could not be asked: the defaults used then fit every current model. `paused` is what
 * the service handed over each time it paused the reply (`MAX_RESUMES`): it goes last, and as it
 * came, for the service to go on from there.
 */
export function anthropicParams(request: ModelRequest, facts: ModelFacts | null, paused: readonly Block[][] = []): StreamParams {
  const { connection } = request
  const official = isOfficial(connection)
  const withFallback = official && WITH_FALLBACK.has(connection.model)
  // A gateway in front of the API may not know the server tools.
  const withSearch = official && Boolean(connection.webSearch)
  const adaptive = facts?.adaptive !== false
  const betas = [...(withFallback ? [FALLBACK_BETA] : []), ...(official && adaptive ? [BINDING_BETA] : [])]
  const effort = connection.reasoningEffort
  const tools: Anthropic.Beta.BetaToolUnion[] = [
    ...(withSearch ? SERVER_TOOLS : []),
    ...request.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: { ...t.parameters, type: 'object' as const },
      // Lets long tool inputs stream as they are written. The service then no longer checks
      // them, which is why arguments are checked before a tool runs (see ToolRegistry.execute).
      ...(official ? { eager_input_streaming: true } : {})
    }))
  ]
  return {
    model: connection.model,
    max_tokens: Math.min(MAX_OUTPUT_TOKENS, facts?.maxTokens ?? MAX_OUTPUT_TOKENS),
    // Left out where there are none: a plain chat of someone who wrote no instructions of their own.
    ...(request.system ? { system: request.system } : {}),
    messages: [
      ...toMessages(request, withFallback, withSearch),
      ...paused.filter((blocks) => blocks.length > 0).map((blocks): MessageParam => ({ role: 'assistant', content: blocks as BlockParam[] }))
    ],
    // Caches the unchanging start of the conversation, which every step of a turn sends again.
    cache_control: { type: 'ephemeral' },
    ...(tools.length ? { tools } : {}),
    // "summarized" asks for a readable summary of the thinking; by default none is returned.
    ...(adaptive
      ? { thinking: { type: 'adaptive', display: 'summarized', ...(official ? { block_binding: { prefix_mismatch_behavior: 'drop_block' as const } } : {}) } }
      : {}),
    ...((EFFORTS as readonly string[]).includes(effort) && facts?.efforts.length !== 0
      ? { output_config: { effort: effort as Effort } }
      : {}),
    // "Fast mode": the same model writing faster, at twice the price. Only some models have it,
    // which is decided before the connection is marked (see `offersFastMode`).
    ...(connection.fast && official ? { speed: 'fast' as const } : {}),
    ...(withFallback ? { fallbacks: 'default' as const } : {}),
    ...(betas.length ? { betas } : {})
  }
}

type Round = NonNullable<Usage['iterations']>[number]

/**
 * What each round of a request cost, by which the app knows what the conversation weighs from what
 * it cost to read it once a round (`roundsOf` in shared/stats.ts). The service tells that for some
 * models only. Where it does not, the request is one round, unless `start` is given: what the
 * service told as the reply began, which is its first round alone. The others are then taken
 * together as the last. What a search found is put in the service's cache before the model reads
 * on, so what the first round read from there, and all that was written, is the conversation,
 * counted once. Seen with Claude Haiku 5.5 (2026-12-24): the 36,974 tokens that all the rounds of a
 * reply had written were what the next request read. The whole reply is taken for the last round's:
 * what the model wrote between its searches counts twice, until the next request is counted.
 */
function eachRound(usage: Usage, start?: Usage): Round[] {
  if (Array.isArray(usage.iterations) && usage.iterations.length > 0) return usage.iterations
  const whole: Round = {
    type: 'message',
    model: null,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    cache_creation: usage.cache_creation,
    cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: usage.cache_read_input_tokens ?? 0
  }
  const first = normalizeUsage('anthropic', start)
  const all = normalizeUsage('anthropic', usage)
  const began = sentTokens(first)
  if (!began || (sentTokens(all) ?? 0) <= began) return [whole]
  const { input = 0, cacheRead = 0, cacheWrite = 0 } = first!
  return [
    { ...whole, input_tokens: input, output_tokens: 0, cache_creation: null, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead },
    {
      ...whole,
      input_tokens: Math.max(0, (all?.input ?? 0) - input),
      cache_creation: null,
      cache_creation_input_tokens: Math.max(0, (all?.cacheWrite ?? 0) - cacheWrite),
      cache_read_input_tokens: cacheRead + cacheWrite
    }
  ]
}

/**
 * What the requests of one reply cost together, in the service's own shape: its counts added up,
 * and the rounds it tells of one after the other.
 */
function together(before: Usage | undefined, now: Usage | undefined): Usage | undefined {
  // A gateway may tell nothing of it.
  if (!before || !now) return now ?? before
  // A number neither of them tells stays untold.
  const sum = (a: number | null | undefined, b: number | null | undefined): number => (a == null && b == null ? (null as unknown as number) : (a ?? 0) + (b ?? 0))
  const cached = [before.cache_creation, now.cache_creation]
  const written = [before.output_tokens_details, now.output_tokens_details]
  const used = [before.server_tool_use, now.server_tool_use]
  return {
    ...now,
    input_tokens: sum(before.input_tokens, now.input_tokens),
    output_tokens: sum(before.output_tokens, now.output_tokens),
    cache_creation_input_tokens: sum(before.cache_creation_input_tokens, now.cache_creation_input_tokens),
    cache_read_input_tokens: sum(before.cache_read_input_tokens, now.cache_read_input_tokens),
    cache_creation: cached.some(Boolean)
      ? {
          ephemeral_1h_input_tokens: sum(cached[0]?.ephemeral_1h_input_tokens, cached[1]?.ephemeral_1h_input_tokens),
          ephemeral_5m_input_tokens: sum(cached[0]?.ephemeral_5m_input_tokens, cached[1]?.ephemeral_5m_input_tokens)
        }
      : null,
    output_tokens_details: written.some(Boolean) ? { thinking_tokens: sum(written[0]?.thinking_tokens, written[1]?.thinking_tokens) } : null,
    server_tool_use: used.some(Boolean)
      ? {
          web_fetch_requests: sum(used[0]?.web_fetch_requests, used[1]?.web_fetch_requests),
          web_search_requests: sum(used[0]?.web_search_requests, used[1]?.web_search_requests)
        }
      : null,
    iterations: [...eachRound(before), ...eachRound(now)]
  }
}

/**
 * Makes one request and collects what comes into `message`, which keeps what arrived if the
 * request fails. The message is empty, or it holds what had come of the reply when the service
 * paused it, and goes on from there (`paused`). Resolves with the whole of what came, and with
 * what each round of it cost.
 */
async function attempt(request: ModelRequest, message: AssistantMessage, cites: CitedLog, paused: readonly Block[][]): Promise<{ final: Answer; rounds: Round[] }> {
  const { connection, signal } = request
  // Not knowing the model is no reason to fail.
  const facts = await factsFor(connection).catch(() => null)
  const stream = clientFor(connection, undefined, request.once).beta.messages.stream(anthropicParams(request, facts, paused), { signal })
  /** What the reply cost when it began. Copied as it comes: the client writes the later counts into the same object, before the loop below may have read it. */
  let start: Usage | undefined
  stream.on('streamEvent', (event) => {
    if (event.type === 'message_start') start = { ...event.message.usage }
  })
  const web = new WebLog(message, request.onWebActivity)
  /** The searches and page reads being written, by the index of their block, with their input as far as it came. */
  const writing = new Map<number, { block: unknown; input: string }>()
  /** Thinking begins behind thinking that is there already: a blank line goes between them, with the first words of it. */
  let apart = false
  /** Takes in the results of a search or page read, one of the reply before among them: it waited there for a tool of the app's, and what it was asked goes with its results. */
  const answered = (results: WebActivity): void => web.put(web.has(results.id) ? results : { ...toldBefore(request.messages, results.id), ...results })

  for await (const event of stream) {
    if (event.type === 'content_block_start' && event.content_block.type === 'thinking') apart = Boolean(message.reasoning_content)
    if (event.type === 'content_block_start' && event.content_block.type === 'text') cites.begin(event.index, event.content_block.citations)
    if (event.type === 'content_block_start') {
      // A search begins (its words follow as input), or its results arrive whole.
      const begun = claudeCall(event.content_block)
      if (begun) {
        writing.set(event.index, { block: event.content_block, input: '' })
        web.put(begun)
      }
      const ended = claudeResult(event.content_block)
      if (ended) answered(ended)
      if (begun || ended) request.probe?.arrived()
    }
    if (event.type === 'content_block_stop') {
      cites.end(event.index)
      const call = writing.get(event.index)
      writing.delete(event.index)
      if (call) {
        let input: unknown
        try {
          input = JSON.parse(call.input || '{}')
        } catch {
          // Half an input says nothing yet; the reply as a whole is read again at its end.
        }
        const known = claudeCall(call.block, input)
        if (known) web.put(known)
      }
    }
    if (event.type !== 'content_block_delta') continue
    if (event.delta.type === 'input_json_delta' && writing.has(event.index)) writing.get(event.index)!.input += event.delta.partial_json
    // Text, thinking, or the input of a tool call being written.
    request.probe?.arrived()
    if (event.delta.type === 'text_delta') {
      message.content += event.delta.text
      request.onText(event.delta.text)
    } else if (event.delta.type === 'citations_delta') {
      cites.name(event.index, event.delta.citation)
    } else if (event.delta.type === 'thinking_delta') {
      const thought = apart && event.delta.thinking ? `\n\n${event.delta.thinking}` : event.delta.thinking
      if (event.delta.thinking) apart = false
      message.reasoning_content = (message.reasoning_content ?? '') + thought
      request.onReasoning(thought)
    }
  }
  const final = await stream.finalMessage()
  // The whole reply has the last word on each search: what it searched for, and what came of it.
  for (const block of final.content) {
    const searched = claudeCall(block) ?? claudeResult(block)
    if (searched) web.put(searched)
  }
  // Only Claude's own address is asked to search, and only its first count is known to be that of
  // the first round: a gateway may tell nothing, or a guess, until the reply is whole.
  const readAgain = isOfficial(connection) && final.content.some((b) => resultsFor(b) !== undefined)
  return { final, rounds: final.usage ? eachRound(final.usage, readAgain ? start : undefined) : [] }
}

/** A search or page read as an earlier reply told of it last. */
const toldBefore = (messages: readonly ChatMessage[], id: string): WebActivity | undefined =>
  messages.flatMap((message) => (message.role === 'assistant' ? (message.web ?? []) : [])).findLast((activity) => activity.id === id)

/**
 * The parts of a reply that the service pauses, once one more has come, each as it is kept
 * (`keptBlocks`): where another model took over in the last of them, that counts for those before it too.
 */
function keptParts(parts: readonly (readonly Block[])[]): Block[][] {
  const kept = new Set(keptBlocks(parts.flat()))
  return parts.map((blocks) => blocks.filter((b) => kept.has(b)))
}

/** What is made of a reply that has come to its end. `replay` is all of it as the service wrote it, for the requests after it. */
function ended(final: Answer, message: AssistantMessage, replay: readonly Block[]): ModelReply {
  if (final.stop_reason === 'refusal') {
    const category = final.stop_details?.category
    return { message, ...(category ? stopReason('The model declined this request ({0}).', category) : stopReason('The model declined this request.')) }
  }
  if (final.stop_reason === 'model_context_window_exceeded') {
    return { message, ...stopReason("The conversation no longer fits in the model's context window."), tooLong: true }
  }
  const calls: ToolCall[] = []
  // A tool is run where the call to it goes back: not one that the model before a hand-over called.
  for (const block of replay) {
    if (block.type === 'tool_use') calls.push({ id: block.id, name: block.name, arguments: JSON.stringify(block.input ?? {}) })
  }
  if (final.stop_reason === 'max_tokens') {
    // A tool input cut off here usually still parses, as a shorter input. It must not run.
    return {
      message,
      ...stopReason(calls.length
        ? 'The model ran out of output space in the middle of a tool call, so the call was not run.'
        : 'The model ran out of output space before it finished.')
    }
  }
  if (calls.length) message.tool_calls = calls
  if (message.origin) message.origin.replay = replay
  return { message }
}

/** Why a reply ends where its next request failed: in the words a request that fails is told of in (index.ts). */
function whyFailed(err: unknown, connection: Connection): Pick<ModelReply, 'stopped' | 'pageReason'> {
  const said = modelRequestError(err, baseURLOf(connection))
  const page = said instanceof ProviderFailure ? said.pageMessage : undefined
  return { stopped: said instanceof Error ? said.message : String(said), ...(page !== undefined ? { pageReason: page } : {}) }
}

/** How much of a reply the person was shown so far. */
const lengthShown = (message: AssistantMessage): number => message.content.length + (message.reasoning_content?.length ?? 0)

export const anthropicAdapter: ProviderAdapter = {
  async complete(asked: ModelRequest): Promise<ModelReply> {
    let request = asked
    /** The reply before the request under way: empty, or what had come of it when the service paused. */
    let before = newReply(request.connection)
    /** What the service handed over each time it paused, as far as it goes back. */
    let paused: Block[][] = []
    let spent: Usage | undefined
    /** What each round of the reply cost so far, one after the other. */
    const rounds: Round[] = []
    let tries = 0
    for (;;) {
      const message: AssistantMessage = { ...before }
      const cites = new CitedLog(message, request.onCited)
      try {
        const { final, rounds: more } = await attempt(request, message, cites, paused)
        spent = together(spent, final.usage)
        rounds.push(...more)
        request.probe?.usage(spent, rounds)
        if (final.stop_reason) request.probe?.finished(final.stop_reason)
        const parts = keptParts([...paused, final.content])
        // Where a tool of the app's was called, that has to be run before anything goes on.
        if (final.stop_reason !== 'pause_turn' || parts.flat().some((b) => b.type === 'tool_use')) return ended(final, message, parts.flat())
        paused = parts
        before = message
        tries = 0
        if (paused.length <= MAX_RESUMES) continue
        if (message.origin) message.origin.replay = paused.flat()
        return { message, ...stopReason('模型搜索网页太久，回答还没有写完，先停在这里。发送“继续”，它会接着写。') }
      } catch (err) {
        cites.end()
        /** Whether this request brought anything the person was shown. */
        const shown = lengthShown(message) > lengthShown(before)
        // What was handed over is the whole of a paused reply as long as nothing was shown behind
        // it. It is then kept with it as it came, so that Claude still has all it had found.
        const kept: AssistantMessage = paused.length > 0 && !shown && message.origin ? { ...message, origin: { ...message.origin, replay: paused.flat() } } : message
        // A stop request keeps whatever text arrived; unfinished tool calls are dropped.
        if (request.signal.aborted) return { message: kept }
        // Faster answers have limits and capacity of their own. When those are used up, the usual
        // speed still works, so the request is made again without asking for speed.
        const noRoom = err instanceof Anthropic.APIError && (err.status === 429 || err.status === 529)
        if (noRoom && request.connection.fast && !shown) {
          request = { ...request, connection: { ...request.connection, fast: false } }
          continue
        }
        // The PDFs were what was turned down (too many pages, a request too large with them): the
        // caller can send the message again with those told of by where they lie. Not once the
        // service has paused in the reply to them: then it took them.
        if (!paused.length && !shown && carriesDocuments(request) && refusesDocuments(err)) throw new DocumentsRefused((err as Error).message)
        // The request was more than the service takes at once. The caller knows whether less can go.
        if (!paused.length && !shown && saysTooLarge(err)) throw new RequestTooLarge(err, request)
        // The pictures were what was turned down, as a gateway in front of the API may do: the
        // caller can send the message again with those told in words.
        if (!paused.length && !shown && carriesImages(request) && refusesImages(err)) throw new ImagesRefused((err as Error).message)
        // What the service reports (bad key, rate limit, invalid request) is for the user to see.
        // What is left is a dropped connection, or a tool input the SDK could not read at all.
        // Asking again is safe only while nothing this request brought has been shown.
        if (!(err instanceof Anthropic.APIError) && !shown && tries < 2 && !request.once) {
          tries++
          continue
        }
        if (!paused.length) throw err
        // The reply was well under way: what there is of it is kept, with the reason it ends there.
        if (saysTooLong(err)) return { message, ...stopReason("The conversation no longer fits in the model's context window."), tooLong: true }
        // The service took everything before the reply when it began it. What it turns down now is
        // what it handed over itself, so that is not sent again: the reply goes back as its words.
        // (Too large is told with 413; a gateway may tell of a request it cannot take with 422.)
        const refused = err instanceof Anthropic.APIError && [400, 413, 422].includes(err.status ?? 0)
        return { message: refused ? message : kept, ...whyFailed(err, request.connection) }
      }
    }
  },

  async listModels(connection: Connection, options: ListOptions = {}): Promise<ModelChoice[]> {
    const choices: ModelChoice[] = []
    const client = clientFor(connection, TIMEOUT_MS)
    const whole = options.timeoutMs ?? LIST_TIMEOUT_MS
    const until = Date.now() + whole
    const late = (): Error => new InterfaceError(() => ui('这个服务在 {0} 秒内没有列完它的模型。', Math.round(whole / 1000)))
    /** Where the pages asked for so far began. */
    const asked = new Set<string>()
    let listed = 0
    let after: string | undefined
    // One page at a time, asked for here: the client would go on to the next by itself, for as long as there is one.
    for (let page = 1; ; page++) {
      const left = until - Date.now()
      if (left <= 0) throw late()
      const found = await client.models.list(after ? { after_id: after } : undefined, { timeout: Math.min(TIMEOUT_MS, left), ...(options.signal ? { signal: options.signal } : {}) }).catch((err: unknown) => {
        // The page that ran into the end of the list's time is told as that, and not as a service that does not answer.
        throw !options.signal?.aborted && Date.now() >= until ? late() : err
      })
      listed += found.data.length
      if (listed > MAX_MODELS) throw new InterfaceError(() => ui('这个服务列出的模型超过 {0} 个。', MAX_MODELS))
      for (const model of found.data) {
        if (model.lifecycle !== 'retired') choices.push({ id: model.id, name: model.display_name })
      }
      // Whether there is another page, and where it begins, as the client itself tells it (core/pagination.js).
      const next = found.hasNextPage() ? found.last_id : null
      if (!next) return choices
      if (asked.has(next)) throw new InterfaceError(() => ui('这个服务的模型列表没有尽头：它两次指向同一个下一页。'))
      if (page >= MAX_MODEL_PAGES) throw new InterfaceError(() => ui('这个服务的模型列表超过 {0} 页。', MAX_MODEL_PAGES))
      asked.add(next)
      after = next
    }
  },

  async modelInfo(connection: Connection): Promise<ModelInfo | null> {
    const facts = await factsFor(connection)
    return {
      name: facts.name,
      ...(facts.efforts.length ? { efforts: facts.efforts } : {}),
      ...(facts.contextWindow ? { contextWindow: facts.contextWindow } : {})
    }
  }
}
