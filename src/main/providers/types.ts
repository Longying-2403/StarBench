// What the agent loop needs from a model service, whatever format the service speaks.

import type { Cited } from '../../shared/cited.ts'
import type { ChatMessage, CustomPrompt, ErrorHint, ModelChoice, ModelInfo, ProviderKind, ReasoningEffort, WebActivity } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import type { UiKey } from '../../shared/ui-text.ts'
import { forInterface, forModel } from '../interface-language.ts'
import type { ToolDefinition } from '../tools.ts'
import type { WireProbe } from '../trace.ts'

/** Everything needed to reach one model of one configured provider. */
export interface Connection {
  /** Id of the configured provider; recorded on the messages it writes. */
  provider: string
  /** The provider's name as the settings show it, which the model is told along with its own. */
  providerName?: string
  kind: ProviderKind
  /** The API key or, for a ChatGPT sign-in, the access token of the moment. */
  apiKey: string
  baseURL: string
  model: string
  reasoningEffort: ReasoningEffort
  /** The person's own instructions for this provider's models, which follow the app's or stand in their place. */
  prompt?: CustomPrompt
  /** Ask the service to write the answer faster, at its higher price. Set only where the model offers that. */
  fast?: boolean
  /**
   * Let the model search the web, and read pages, with the service's own tool for that, which
   * runs on the service's side (`webSearchService` in shared/types.ts). Set only where there is one.
   */
  webSearch?: boolean
  /**
   * Set once a server turned out not to stream a reply while tools are offered (LLaMA-Factory's
   * API is one). Replies are then asked for in one piece, and the conversation is kept to strict
   * turns with one tool call at a time, which is all such a server takes.
   */
  wholeReplies?: boolean
  /**
   * Set once a server turned out to take no tool definitions: a model whose template knows none,
   * or a server that was started without what it needs to hand calls over (vLLM without
   * `--enable-auto-tool-choice`, llama.cpp without `--jinja`). The tools are then described at the
   * end of the instructions, the model writes its calls into the answer, where they are read
   * (tool-text.ts), and the results go back as text. Only chat completions knows this.
   */
  textTools?: boolean
  /**
   * Set once a model turned out to take no pictures (`ImagesRefused` in attachments.ts). The
   * pictures the person attached are then left out, and the model is told in words that there
   * were some (`userText` in history.ts).
   */
  noImages?: boolean
  /**
   * Send the PDFs the person attached as they are. Set only for a service that reads them
   * (`readsPdfs` in shared/attachments.ts); any other model is told where they lie instead.
   */
  pdfs?: boolean
  /**
   * Set once the service turned down the PDFs of a request (`DocumentsRefused` in attachments.ts),
   * or a request with them stayed too long for the model after the conversation was compacted. The
   * PDFs are then told of by where they lie, as for a service that reads none.
   */
  noDocuments?: boolean
  /**
   * The most a PDF may be guessed to weigh, in tokens, and still go as it is: what the model's
   * context holds less the instructions and the tools, set by the turn where the size of the
   * context is known (`pdfRoomOf` in agent.ts). A larger one is told of by where it lies from the
   * start, rather than after a compaction that could not have made room for it.
   */
  pdfRoom?: number
  /**
   * Set when requests are paid for by the signed-in person's ChatGPT plan. Its tokens last an
   * hour, so `token` is asked before every request: it resolves with one that is good now, getting
   * a new one when needed. `rejected` names a token the service has just turned down.
   */
  plan?: { token(rejected?: string): Promise<string> }
}

/** An adapter error keeps its original message for classification and traces. Only a person sees the optional translation. */
export class ProviderFailure extends Error {
  readonly pageMessage?: string

  constructor(message: string, pageMessage?: string) {
    super(message)
    if (pageMessage !== undefined && pageMessage !== message) this.pageMessage = pageMessage
  }
}

/** An error the page presents with a way out, not just as text. */
export class ServiceError extends ProviderFailure {
  readonly hint: ErrorHint
  /** The HTTP status, when the error came as one. */
  readonly status?: number
  constructor(message: string, hint: ErrorHint, status?: number, pageMessage?: string) {
    super(message, pageMessage)
    this.hint = hint
    this.status = status
  }
}

/**
 * Thrown, before anything of a reply arrived, when the service will not take tool definitions
 * for this model. The message is what the service said. The request can be made again with the
 * tools described in the instructions instead; see `Connection.textTools`.
 */
export class ToolsRefused extends Error {}

/**
 * Thrown when nothing of what the service answered with is a reply: a web page, for one. The
 * address is most likely another one than that of the API, unless the service said why in its
 * answer, as some do instead of refusing the request.
 */
export class NoReply extends Error {
  /** What the service said in the place of a reply, where it said something. */
  readonly said?: string
  constructor(said?: string, options?: ErrorOptions) {
    super(`The service did not answer with a reply${said ? `: ${said}` : '.'}`, options)
    if (said) this.said = said
  }
}

export type AssistantMessage = Extract<ChatMessage, { role: 'assistant' }>

export interface ModelRequest {
  connection: Connection
  system: string
  /** The conversation so far, ending with a user message or with tool results. */
  messages: readonly ChatMessage[]
  tools: readonly ToolDefinition[]
  /**
   * Request fields plugins asked to add, under the names the service knows them by: the
   * temperature and the like. Only chat completions sends them so far, and there they never
   * replace a field the app sets itself.
   */
  sampling?: Readonly<Record<string, unknown>>
  /**
   * A name for the conversation this request belongs to: the same for every request of it, and
   * telling nothing else about it. Handed to a service that sends the requests of one
   * conversation to one server by it (`routesByConversation`), and to no other.
   */
  conversation?: string
  /**
   * Nobody reads this reply as it comes: the app takes its text and puts it to use as it stands
   * (the summary of a conversation). What a person is shown can be put right by what they see
   * next; this cannot. So an adapter makes nothing of such a reply on a guess, and where the
   * reply was cut short it says so (`ModelReply.stopped`) instead of handing on what there is.
   */
  unattended?: boolean
  /**
   * A provider is being tried out (main/try-provider.ts), and how the request fails is what is
   * asked for. So it is not made again by itself where the service is busy or the connection
   * fails, and what cannot be read is said as it is. What a service will not take is left out,
   * and asked for in another way, as in a conversation.
   */
  once?: boolean
  signal: AbortSignal
  onText(delta: string): void
  onReasoning(delta: string): void
  /**
   * Called when what was handed on of the reply so far has to be read differently: text that
   * came as the answer was the model's thinking, or held a tool call that was taken out of it.
   * `shown` is all of the reply as it stands now; more of it may follow, as before.
   */
  onRewrite?(shown: { text: string; reasoning: string }): void
  /**
   * Called when the service began a web search or page read of its own (`Connection.webSearch`),
   * and again as more of it is known, under the same id. The reply's `web` holds the last word on each.
   */
  onWebActivity?(activity: WebActivity): void
  /** Called when the reply has named another page as its source, with all it names by now. The reply's `cited` holds the same. */
  onCited?(cited: Cited): void
  /**
   * Called when the service turned down the faster answers `connection.fast` asked for (not
   * every model or account has them) and the request went out again without.
   */
  onFastRefused?(): void
  /**
   * Called when the service turned down the level of thinking `connection.reasoningEffort` named
   * (the model takes none, or not that one) and then took the request without one. `said` is the
   * service's refusal in its own words. The two OpenAI formats find out this way (effort.ts), and
   * Gemini's own API (`refusesLevel` in gemini.ts).
   */
  onEffortRefused?(said: string): void
  /**
   * Called when the server would not stream this reply because tools were offered, and the reply
   * was asked for in one piece instead; see `Connection.wholeReplies`.
   */
  onStreamRefused?(): void
  /**
   * There while someone watches what passes between the app and the model (trace.ts). The
   * adapter tells it what it sends and what the service says of the reply, and may ask the
   * service for what it only tells when asked, such as the cost of a streamed reply.
   */
  probe?: WireProbe
}

export interface ModelReply {
  message: AssistantMessage
  /**
   * Set when the reply must not be acted on, with the reason to show the user: the service
   * declined the request, or cut the output short. Tool calls in such a message are not run.
   */
  stopped?: string
  /** App-authored wording for a person where the interface language differs. Traces use stopped. */
  pageReason?: string
  /** Set when that reason is that the conversation no longer fits the model's context: compacting it may help. */
  tooLong?: boolean
}

/** Keeps the original reason for traces alongside the one to record in a new turn failure. */
export function stopReason(key: UiKey, ...args: string[]): { stopped: string; pageReason?: string } {
  const words = () => ui(key, ...args)
  const stopped = forModel(words)
  const pageReason = forInterface(words)
  return pageReason === stopped ? { stopped } : { stopped, pageReason }
}

/** How a list of models is asked for. */
export interface ListOptions {
  /** Ends the asking: nobody waits for the list any more. */
  signal?: AbortSignal
  /** How long the whole list is given, where it comes in pages. For tests. */
  timeoutMs?: number
}

export interface ProviderAdapter {
  /**
   * Streams one assistant message. Resolves with whatever arrived when the request is aborted;
   * rejects when the service reports an error, with `ToolsRefused` when the error is that the
   * model takes no tools.
   */
  complete(request: ModelRequest): Promise<ModelReply>
  listModels(connection: Connection, options?: ListOptions): Promise<ModelChoice[]>
  /** Null when the service has nothing usable to say about the model. */
  modelInfo(connection: Connection): Promise<ModelInfo | null>
}
