// Connectors: the app's own entries to services (shared/connectors.ts). Each is an MCP server
// whose address the code gives. Here its token is checked, kept and sent; the connection, the
// tools and their limits are the MCP manager's (`setFixed`, mcp.ts).
//
// The token: only a fine-grained one is taken. It is sealed the way API keys are and written to
// connectors.json, which holds no address. Opened again, it is in one place only: the fetch that
// every request of the connection is made through (`guarded`), where it is added once the address
// was looked at. It is in no configuration, in nothing a transport is made with, and in nothing
// the page is told.
//
// Writing: a connector reads through one connection and, where the person switched that on, writes
// through a second one. The second has a token of its own and an address of its own, and goes
// through a `guarded` of its own, so neither token is ever sent to the other's address. It offers
// the tools of shared/connector-writes.ts and no others, each of them asked about at every call
// (tools.ts `ToolGate`), and it is there only while the connection for reading is (`needs`).
//
// Merging: the tool that merges a pull request is offered only where the person allowed that by
// itself. What a call of it would merge is not in the call, so the app reads the pull request
// first (`lookAtPull`): through the connection that reads, with the token for reading, by the
// repository and the number of the call and nothing else. What it read goes to the card and to no
// model, and the call is asked about only where the pull request is one that is merged here.
// Nothing in this file depends on Electron.

import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js'
import { BRANCHES_PER_PAGE, BRANCHES_TOOL, NO_BRANCHES_READ, REPOS_TOOL, branchPage, defaultBranchJudged, defaultBranchQuery, isWriteTool, looksFirst, mergeLook, mergeRefusal, offeredSchema, resultNotKnown, showsLook, writeNote, writeRefusal, writeToolsOffered } from '../shared/connector-writes.ts'
import type { MergeLook } from '../shared/connector-writes.ts'
import { CONNECTORS, CONNECTOR_IDS, isAccountName, isConnectorId, tokenRefusal } from '../shared/connectors.ts'
import type { ConnectorId, ConnectorStatus, ConnectorWriteStatus, ConnectorsState, TokenRefusal } from '../shared/connectors.ts'
import { NOT_SAVED, notSaved } from '../shared/own-files.ts'
import { ui } from '../shared/ui-text.ts'
import { InterfaceError } from './interface-language.ts'
import { KeptFile, isHeld } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'
import type { FixedServer, FixedStatus, SecretBox } from './mcp.ts'

/** Why a token is not taken, said to the person. Nothing is sent for one of these. */
const REFUSED: Record<TokenRefusal, () => string> = {
  empty: () => ui('请先粘贴令牌。'),
  classic: () =>
    ui('这是旧式令牌（ghp_ 开头）。它只要能读私人仓库，就能读写你所有的仓库，没法只给几个仓库，所以这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。'),
  'other-kind': () => ui('这种令牌是给应用用的，不是个人访问令牌，这里不收。请在 GitHub 创建细粒度令牌（github_pat_ 开头）。'),
  unknown: () => ui('这不像 GitHub 的细粒度令牌：它以 github_pat_ 开头，只有字母、数字和下划线。请检查是不是复制完整了。')
}

/** What stands in a text in place of a token that a server said back. */
const HIDDEN = '[token]'

/** A request that was not sent. */
class Unsent extends Error {
  readonly why: 'address' | 'refused'

  constructor(why: 'address' | 'refused') {
    super(`Not sent (${why}).`)
    this.why = why
  }
}

/** What a connection has seen that decides what is sent from then on. */
interface Seen {
  /** The service answered 401: the token is not taken there, and nothing more is sent with it. */
  refused: boolean
}

/**
 * The fetch that every request of a connection is made through, and the only place its token is
 * in. It reaches the one address and no other. No redirect is followed, whatever whoever calls it
 * says of redirects: the answer to one is an error. After the first 401 nothing more is sent: not
 * a call, not a stream, and not the same request again.
 */
export function guarded(address: string, token: string, seen: Seen): FetchLike {
  const only = new URL(address).href
  return async (url, init) => {
    let asked: string | undefined
    try {
      asked = new URL(String(url)).href
    } catch {
      asked = undefined
    }
    if (asked !== only) throw new Unsent('address')
    if (seen.refused) throw new Unsent('refused')
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${token}`)
    const response = await fetch(only, { ...init, headers, redirect: 'error' })
    if (response.status === 401) seen.refused = true
    return response
  }
}

/** What went wrong, as far as it decides what is said. Nothing of what a server wrote is in it. */
type Failure =
  | { kind: 'refused' | 'address' | 'timeout' | 'closed' | 'redirect' | 'other' }
  | { kind: 'http'; status: number }
  | { kind: 'answered'; code: number }
  | { kind: 'network'; code?: string }

function failureOf(err: unknown, seen: Seen): Failure {
  if (seen.refused) return { kind: 'refused' }
  if (err instanceof Unsent) return { kind: err.why }
  const code = typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined
  if (typeof code === 'number' && Number.isInteger(code)) {
    // The transport gives the status of an answer that was no success as the error's code.
    if (code >= 300 && code <= 599) return { kind: 'http', status: code }
    // The protocol's own codes: not answered in time, the connection closed, and an error the
    // server answered a request with. Of that only the number is told: its words are the server's.
    if (code === -32001) return { kind: 'timeout' }
    if (code === -32000) return { kind: 'closed' }
    if (code >= -32768 && code < -32001) return { kind: 'answered', code }
  }
  if (err instanceof TypeError) {
    // What `fetch` rejects with: the reason is in its cause, as a code of the system's, or as words where a redirect was refused.
    const cause: unknown = (err as { cause?: unknown }).cause
    if (cause instanceof Error && /redirect/i.test(cause.message)) return { kind: 'redirect' }
    const reason = typeof cause === 'object' && cause !== null ? (cause as { code?: unknown }).code : undefined
    return { kind: 'network', ...(typeof reason === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(reason) ? { code: reason } : {}) }
  }
  return { kind: 'other' }
}

/** What the person is told of a failure. `label` is the connector's name. */
function saidOf(failure: Failure, label: string): () => string {
  switch (failure.kind) {
    case 'refused':
      return () => ui('{0} 没有接受这个令牌（401）：它可能到期了，或者已经在 {0} 上被撤销。请更换令牌。', label)
    case 'address':
      return () => ui('没有发送：要去的地址不是这个连接器的地址。')
    case 'http': {
      const { status } = failure
      return status === 403
        ? () => ui('{0} 拒绝了请求（403）：可能是令牌的权限不够，或者仓库所属的组织不允许这种令牌。', label)
        : () => ui('{0} 返回了错误（HTTP {1}），没有连上。', label, status)
    }
    case 'answered': {
      const { code } = failure
      return () => ui('{0} 返回了错误（MCP {1}），没有连上。', label, code)
    }
    case 'timeout':
      return () => ui('{0} 没有在规定的时间内回应。', label)
    case 'closed':
      return () => ui('和 {0} 的连接断开了。', label)
    case 'redirect':
      return () => ui('{0} 把请求转到了别的地址。为了不把令牌发到别处，没有跟过去。', label)
    case 'network': {
      const { code } = failure
      return code === undefined ? () => ui('连不上 {0}。请检查网络后重试。', label) : () => ui('连不上 {0}（{1}）。请检查网络后重试。', label, code)
    }
    default:
      return () => ui('连接 {0} 时出错了。', label)
  }
}

/** What `fetch` gives as its reason where nothing was sent at all: the name was not found, or no connection was made. */
const NOTHING_SENT: ReadonlySet<string> = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'])
/** The errors of the protocol that are about the request itself, which was not carried out then: it could not be read, was no request, named no such method, or had arguments that are not taken. */
const NOT_CARRIED_OUT: readonly number[] = [-32700, -32600, -32601, -32602]

/**
 * Whether a call that failed this way may have reached the service all the same, and been carried
 * out: it was sent, or may have been, and nothing came back that says what became of it (not
 * answered in time, the connection closed or broke, an error of the service's own or of what
 * stands in front of it). Not so where nothing was sent (another address, a token that was
 * refused, a name that was not found, a connection that was not made), and not where the service
 * answered that it does not take the request (a redirect, a status below 500, an error of the
 * protocol about the request itself). Where it cannot be told, it may have.
 */
function mayHaveArrived(failure: Failure): boolean {
  switch (failure.kind) {
    case 'refused':
    case 'address':
    case 'redirect':
      return false
    case 'http':
      return failure.status >= 500
    case 'answered':
      return !NOT_CARRIED_OUT.includes(failure.code)
    case 'network':
      return failure.code === undefined || !NOTHING_SENT.has(failure.code)
    default:
      return true
  }
}

/**
 * The same for the model, where a call failed on the way: what happened, and what the person can
 * do. Of a call that writes it is never said to be not completed where it may have arrived: what
 * it asked for may have been done then, and a model that sends it again would do it twice.
 */
function toModelOf(failure: Failure, label: string, which: 'read' | 'write'): string {
  if (which === 'write' && mayHaveArrived(failure)) return resultNotKnown(label)
  switch (failure.kind) {
    case 'refused':
      return which === 'write'
        ? `${label} did not accept the saved token for writing (HTTP 401): the call was not completed, and the tools that write are gone until the user replaces that token on the Connectors tab of the Plugins page.`
        : `${label} did not accept the saved token (HTTP 401): the call was not completed, and the tools of this connector are gone until the user replaces the token on the Connectors tab of the Plugins page.`
    case 'http':
      return `${label} answered with HTTP ${failure.status}; the call was not completed.`
    case 'answered':
      return `${label} answered the call with an error (MCP error ${failure.code}); the call was not completed.`
    case 'timeout':
      return `${label} did not answer in time; the call was not completed.`
    case 'closed':
      return `The connection to ${label} was closed; the call was not completed.`
    case 'redirect':
      return `${label} redirected the request, and redirects are not followed; the call was not completed.`
    case 'network':
      return `${label} could not be reached; the call was not completed.`
    default:
      return `The call to ${label} was not completed.`
  }
}

/**
 * Whose token it is, as the service says when it is asked once: a name of the form such names
 * have, or none. Whatever else the answer holds is dropped here; nothing of it is logged, and it
 * goes into no conversation.
 */
async function accountOf(call: (tool: string, args: Record<string, unknown>) => Promise<string>): Promise<string | undefined> {
  try {
    const said: unknown = JSON.parse(await call('get_me', {}))
    const login = typeof said === 'object' && said !== null ? (said as { login?: unknown }).login : undefined
    return isAccountName(login) ? login : undefined
  } catch {
    return undefined
  }
}

/** What the person is told where merging was taken back and that could not be written down. */
const MERGE_NOT_SAVED = (): string => ui('已经不再允许合并，但这一项没能保存，下次启动应用时还会是允许的。请再点一次“不再允许合并”。')
/** What the person is told where writing was switched off and its token could not be deleted here. */
const WRITE_NOT_DELETED = (): string => ui('写入已经关掉，但这里保存的写入令牌没能删掉，下次启动应用时还会连上。请再点一次“关闭写入”。')

/** What is kept of one connector. The tokens are sealed; there is no address. */
interface Kept {
  token: string
  disabled?: true
  account?: string
  /**
   * The token of the connection that writes, where the person switched writing on, and whether
   * they allowed merging as well. A version that does not know of it drops it at its next save.
   */
  write?: { token: string; merge?: true }
}

/** What connectors.json holds, as far as it can be used: an entry without a token is none. What is not a connector of this version is kept as it is. */
function keptOf(value: Record<string, unknown> | undefined): { ours: Partial<Record<ConnectorId, Kept>>; others: Record<string, unknown> } {
  const ours: Partial<Record<ConnectorId, Kept>> = {}
  const others: [string, unknown][] = []
  for (const [key, entry] of Object.entries(value ?? {})) {
    if (!isConnectorId(key)) {
      others.push([key, entry])
      continue
    }
    if (typeof entry !== 'object' || entry === null) continue
    const { token, disabled, account, write } = entry as { token?: unknown; disabled?: unknown; account?: unknown; write?: unknown }
    if (typeof token !== 'string' || token === '') continue
    const second = typeof write === 'object' && write !== null ? (write as { token?: unknown }).token : undefined
    // Merging is allowed only where the file says so in so many words: anything else is a no.
    const merge = typeof write === 'object' && write !== null && (write as { merge?: unknown }).merge === true
    ours[key] = {
      token,
      ...(disabled === true ? { disabled: true as const } : {}),
      ...(isAccountName(account) ? { account } : {}),
      ...(typeof second === 'string' && second !== '' ? { write: { token: second, ...(merge ? { merge: true as const } : {}) } } : {})
    }
  }
  // By `Object.fromEntries`, so that every name is a key, whatever the name is.
  return { ours, others: Object.fromEntries(others) }
}

export interface ConnectorsOptions {
  /** Path of connectors.json. */
  file: string
  /** The MCP manager, which makes the connections (`setFixed`). */
  mcp: {
    setFixed(name: string, server: FixedServer | undefined): Promise<void>
    fixedStatus(name: string): FixedStatus | undefined
    /** Calls a tool of one of those servers for the app itself (`McpManager.callFixed`). Without it nothing is read for a merge, and none is asked about. */
    callFixed?(name: string, tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string>
  }
  /** How a token is kept on disk: sealed the way API keys are. Where that cannot be done, none is kept. */
  secrets: SecretBox
  /** Who is told that connectors.json cannot be read for now, or was found broken (own-files.ts). */
  kept?: KeptFileTold
  /**
   * For tests alone: another address for a connector, so that none of them asks the real service.
   * The app itself gives none (index.ts): its addresses are those of shared/connectors.ts.
   */
  addresses?: Partial<Record<ConnectorId, string>>
  /** For tests alone, the same for the address a connector writes through. */
  writeAddresses?: Partial<Record<ConnectorId, string>>
}

export class Connectors {
  private readonly opts: ConnectorsOptions
  private readonly file: KeptFile
  private kept: Partial<Record<ConnectorId, Kept>> = {}
  /** What connectors.json holds besides: written back as it was read. */
  private others: Record<string, unknown> = {}
  /** Why one that has a token is not connected, where the connection is not there to say it. */
  private readonly why = new Map<ConnectorId, () => string>()
  /** Those that are being connected just now, as far as the connection is not there yet to say so. */
  private readonly trying = new Set<ConnectorId>()
  /** The same three for the connection that writes. */
  private readonly whyWrite = new Map<ConnectorId, () => string>()
  private readonly tryingWrite = new Set<ConnectorId>()
  /** Writing was switched off and its token could not be deleted: it is not connected again while the app runs, unless the person asks. */
  private readonly writeClosed = new Set<ConnectorId>()
  /** Merging was taken back and that could not be written down: the tool that merges is not offered again while the app runs, unless the person allows it anew. */
  private readonly mergeClosed = new Set<ConnectorId>()
  /**
   * Every token this process has opened or was given, and each as it is sealed: taken out of
   * whatever a server of either connection says back (`clean`). Kept for as long as the app runs,
   * also of a token that was replaced or deleted since.
   */
  private readonly hidden = new Set<string>()
  private work: Promise<unknown> = Promise.resolve()
  private writing: Promise<void> = Promise.resolve()

  constructor(opts: ConnectorsOptions) {
    this.opts = opts
    this.file = new KeptFile(opts.file, {
      ...opts.kept,
      take: (value) => {
        const { ours, others } = keptOf(value)
        this.kept = ours
        this.others = others
      },
      text: () => JSON.stringify({ ...this.others, ...this.kept }, null, 2),
      unread: (on) => {
        opts.kept?.unread?.(on)
        // Read after all: what it holds is connected now, as it would have been at the start.
        if (!on) void this.startAll()
      }
    })
  }

  /**
   * Reads what is kept and connects those that are switched on: once, and never again by itself.
   * While the file cannot be read nothing is connected; it is tried again, and connected then.
   */
  async init(): Promise<void> {
    if (await this.file.read()) await this.startAll()
  }

  /** How it stands with every connector. No token is in it, sealed or not. */
  status(): ConnectorsState {
    return { connectors: CONNECTOR_IDS.map((id) => this.statusOf(id)), unread: !this.file.isRead }
  }

  private statusOf(id: ConnectorId): ConnectorStatus {
    const reading = this.readStatusOf(id)
    return { ...reading, write: this.writeStatusOf(id, reading.state === 'connected') }
  }

  /** How it stands with the connection that writes. `reading`: whether the one for reading is there. */
  private writeStatusOf(id: ConnectorId, reading: boolean): ConnectorWriteStatus {
    const kept = this.kept[id]
    const merge = {
      ...(kept?.write?.merge === true ? { merge: true as const } : {}),
      // Taken back, and still written down as allowed: said until taking it back is written down.
      ...(kept?.write?.merge === true && this.mergeClosed.has(id) ? { mergeNote: MERGE_NOT_SAVED() } : {})
    }
    // While it connects, what is kept of merging is said as it is: the row for it does not go and come back.
    if (this.tryingWrite.has(id)) return { state: 'connecting', tools: [], ...merge }
    if (!kept?.write) return { state: 'none', tools: [] }
    // Switched off, and the token for it is still written down: whether reading is there or not,
    // nothing is offered but switching it off once more (`closed`).
    if (this.writeClosed.has(id)) return { state: 'error', error: (this.whyWrite.get(id) ?? (() => ui('还没有连上。')))(), tools: [], closed: true, ...merge }
    if (kept.disabled || !reading) return { state: 'waiting', tools: [], ...merge }
    const why = this.whyWrite.get(id)
    if (why) return { state: 'error', error: why(), tools: [], ...merge }
    const fixed = this.opts.mcp.fixedStatus(CONNECTORS[id].write.server)
    if (!fixed || fixed.state === 'disabled') return { state: 'error', error: ui('还没有连上。'), tools: [], ...merge }
    return {
      ...merge,
      state: fixed.state,
      ...(fixed.error !== undefined ? { error: fixed.error() } : {}),
      tools: fixed.tools,
      ...(fixed.toolTokens !== undefined ? { toolTokens: fixed.toolTokens } : {})
    }
  }

  private readStatusOf(id: ConnectorId): Omit<ConnectorStatus, 'write'> {
    const kept = this.kept[id]
    if (!kept) return { id, state: this.trying.has(id) ? 'connecting' : 'none', tools: [] }
    const account = kept.account !== undefined ? { account: kept.account } : {}
    if (kept.disabled) return { id, state: 'disabled', ...account, tools: [] }
    const why = this.why.get(id)
    if (why) return { id, state: 'error', ...account, error: why(), tools: [] }
    const fixed = this.opts.mcp.fixedStatus(CONNECTORS[id].server)
    if (!fixed || fixed.state === 'disabled') {
      return this.trying.has(id) ? { id, state: 'connecting', ...account, tools: [] } : { id, state: 'error', ...account, error: ui('还没有连上。'), tools: [] }
    }
    return {
      id,
      state: fixed.state,
      ...account,
      ...(fixed.error !== undefined ? { error: fixed.error() } : {}),
      tools: fixed.tools,
      ...(fixed.toolTokens !== undefined ? { toolTokens: fixed.toolTokens } : {})
    }
  }

  /** One thing after the other: what is kept, and which connection is the connector's, is never changed from two sides. */
  private queue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.work.then(work, work)
    this.work = run.catch(() => {})
    return run
  }

  /** Rejects where connectors.json cannot be read for now: what it holds is not known then, and it is not written to. */
  private async known(): Promise<void> {
    if (!(await this.file.read())) throw new InterfaceError(() => notSaved('connectors'))
  }

  /** Writes what is kept. Rejects with what to tell the person: that another program holds the file, or what the system says of it, by its code. */
  private write(): Promise<void> {
    const written = this.writing.then(() => this.file.write())
    this.writing = written.catch(() => {})
    return written.catch((err: unknown) => {
      if (isHeld(err)) throw new InterfaceError(() => notSaved('connectors'))
      const code = (err as NodeJS.ErrnoException | null)?.code
      const told = typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(code) ? code : '?'
      throw new InterfaceError(() => ui('{0}连接器的设置文件（connectors.json）写不进去（{1}）。', NOT_SAVED, told))
    })
  }

  /**
   * What the app reads of a pull request for a call that merges it: asked of the connection that
   * reads, which alone has the token for reading, by the repository and the number of the call,
   * which passed the checks of its arguments. The answer goes to nobody but `mergeLook`, which
   * judges it; nothing of it is logged, and nothing of it is in what a model is told.
   */
  private async lookAtPull(id: ConnectorId, args: Record<string, unknown>, when: { again: boolean; signal: AbortSignal }): Promise<{ refusal: string } | { seen: MergeLook }> {
    const { owner, repo, pullNumber } = args
    let answer: string
    try {
      const call = this.opts.mcp.callFixed
      if (!call) throw new Error('Nothing can be read here.')
      answer = await call.call(this.opts.mcp, CONNECTORS[id].server, 'pull_request_read', { method: 'get', owner, repo, pullNumber }, when.signal)
    } catch {
      return { refusal: mergeRefusal('unread', when.again) }
    }
    return mergeLook(args, answer, this.kept[id]?.account, when.again)
  }

  /**
   * What the app reads of a repository's branches for a call that writes files: asked of the
   * connection that reads, with the token for reading, by the repository of the call, which
   * passed the checks of its arguments. Page after page, each judged by `branchPage`, which also
   * says whether another is read: until the branch is found, the list has ended, or it cannot be
   * read on. No page is asked for twice. The answers go to nobody else, nothing of them is
   * logged, and nothing of them is in what a model is told. A look that is stopped reads no further.
   */
  private async lookAtBranches(id: ConnectorId, args: Record<string, unknown>, when: { again: boolean; signal: AbortSignal }): Promise<{ refusal: string } | { seen?: undefined }> {
    const { owner, repo } = args
    // Which branch is the default first: nothing is written to it or deleted from it, whatever its
    // name. Read anew each time, before the question and after the yes alike, as the branches are.
    let found: string | null
    try {
      const call = this.opts.mcp.callFixed
      if (!call) throw new Error('Nothing can be read here.')
      found = await call.call(this.opts.mcp, CONNECTORS[id].server, REPOS_TOOL, defaultBranchQuery(String(owner), String(repo)), when.signal)
    } catch {
      found = null
    }
    const judged = defaultBranchJudged(args, found, when.again)
    if (judged) return judged
    let read = NO_BRANCHES_READ
    for (;;) {
      let answer: string | null
      try {
        const call = this.opts.mcp.callFixed
        if (!call) throw new Error('Nothing can be read here.')
        answer = await call.call(this.opts.mcp, CONNECTORS[id].server, BRANCHES_TOOL, { owner, repo, page: read.page, perPage: BRANCHES_PER_PAGE }, when.signal)
      } catch {
        answer = null
      }
      const judged = branchPage(args, read, answer, when.again)
      if ('refusal' in judged) return judged
      if ('found' in judged) return {}
      read = judged.read
    }
  }

  /**
   * The server behind one connection of a connector, for one token: the one address of that
   * connection, and the fetch that alone has the token. The one that writes offers the tools that
   * are named for it and no others, the one that merges among them only where `merging` says so,
   * and goes with the one that reads.
   */
  private server(id: ConnectorId, which: 'read' | 'write', token: string, sealed: string, merging = false): FixedServer {
    const place = CONNECTORS[id]
    const { label } = place
    const address = which === 'write' ? (this.opts.writeAddresses?.[id] ?? place.write.address) : (this.opts.addresses?.[id] ?? place.address)
    const seen: Seen = { refused: false }
    this.hidden.add(token)
    this.hidden.add(sealed)
    const server: FixedServer = {
      url: address,
      fetch: guarded(address, token, seen),
      said: (err) => saidOf(failureOf(err, seen), label),
      saidToModel: (err) => toModelOf(failureOf(err, seen), label, which),
      over: () => seen.refused,
      // The tokens of both connections, whichever of them a server says back.
      clean: (text) => [...this.hidden].reduce((cleaned, secret) => cleaned.split(secret).join(HIDDEN), text)
    }
    if (which === 'read') return server
    const names = writeToolsOffered(merging)
    return {
      ...server,
      needs: place.server,
      // A call that the person stopped while it was under way may have arrived.
      stopped: resultNotKnown(label),
      offers: {
        names,
        tool: (name, schema) => {
          if (!isWriteTool(name) || !names.includes(name)) return null
          const parameters = offeredSchema(name, schema)
          return (
            parameters && {
              parameters,
              note: writeNote(name, merging),
              gate: {
                writes: { connector: id, tool: name },
                refusal: (args) => writeRefusal(name, args),
                // What a call would merge is read before anyone is asked, and once more before it is
                // sent. So are the branches of the repository a call would write files to.
                ...(looksFirst(name)
                  ? {
                      look: (args: Record<string, unknown>, when: { again: boolean; signal: AbortSignal }): Promise<{ refusal: string } | { seen?: MergeLook }> =>
                        showsLook(name) ? this.lookAtPull(id, args, when) : this.lookAtBranches(id, args, when)
                    }
                  : {})
              }
            }
          )
        },
        missing: (names) => () => ui('{0} 没有提供这些写入工具，或者它们和这一版认识的不一样，所以用不了：{1}', label, names.join(', '))
      }
    }
  }

  /** Whether a token that is kept sealed is this one. Where it cannot be opened, it is taken not to be. */
  private async isToken(sealed: string, given: string): Promise<boolean> {
    try {
      return (await this.opts.secrets.open(sealed)) === given
    } catch {
      return false
    }
  }

  /**
   * What is wrong with whose token the one for writing is (`account`): it has to be the account the
   * token for reading is of (`reading`, `readingAccount`), and both have to be known. No account's
   * name is in what is said, and none is logged.
   */
  private accountProblem(account: string | undefined, reading: string | undefined): (() => string) | null {
    if (account === undefined) return () => ui('没能确认这个写入令牌属于哪个账号，所以没有用它连接。')
    if (reading === undefined) return () => ui('读取令牌属于哪个账号现在查不到，所以没有用这个写入令牌连接。请稍后再试。')
    if (reading.toLowerCase() !== account.toLowerCase()) return () => ui('这个令牌和读取用的令牌不是同一个账号，所以没有用它连接。')
    return null
  }

  /**
   * Whose the token for reading is, for the one for writing to be held against: as kept, or,
   * where nobody could say that yet, as the connection that reads says it now, which is then kept
   * as the row's account. Undefined where it still cannot be said: then no token for writing is
   * taken. Never whose the token for writing is: that is no answer to whose the other one is.
   */
  private async readingAccount(id: ConnectorId): Promise<string | undefined> {
    const kept = this.kept[id]?.account
    if (kept !== undefined) return kept
    const call = this.opts.mcp.callFixed
    if (!call) return undefined
    const account = await accountOf((tool, args) => call.call(this.opts.mcp, CONNECTORS[id].server, tool, args))
    const now = this.kept[id]
    if (account !== undefined && now && now.account === undefined) {
      this.kept[id] = { ...now, account }
      await this.write().catch(() => {})
    }
    return account
  }

  /**
   * Where the account kept for the token for reading is not the one the token for writing is of:
   * whose the token for reading is as the connection that reads says it now, asked once, where that
   * is the account of the token for writing (an account renamed since it was kept, say). Undefined
   * otherwise: where the two were the same anyway (nothing is asked then), where either of them is
   * not known, where the connection that reads names another account still, or cannot be asked.
   * What was kept then stands, and a token for writing of another account is not taken.
   */
  private async renamedReading(id: ConnectorId, account: string | undefined, reading: string | undefined): Promise<string | undefined> {
    if (account === undefined || reading === undefined || reading.toLowerCase() === account.toLowerCase()) return undefined
    const call = this.opts.mcp.callFixed
    if (!call) return undefined
    const now = await accountOf((tool, args) => call.call(this.opts.mcp, CONNECTORS[id].server, tool, args))
    return now !== undefined && now.toLowerCase() === account.toLowerCase() ? now : undefined
  }

  /**
   * Connects the connection that writes with the token kept for it, where the connector is on and
   * its connection for reading is there; otherwise that connection is closed. Whose token it is is
   * asked every time, before any tool is offered.
   */
  private async startWrite(id: ConnectorId): Promise<void> {
    const kept = this.kept[id]
    const place = CONNECTORS[id]
    if (!kept?.write || kept.disabled || this.writeClosed.has(id) || this.opts.mcp.fixedStatus(place.server)?.state !== 'connected') {
      await this.opts.mcp.setFixed(place.write.server, undefined)
      return
    }
    this.tryingWrite.add(id)
    try {
      let token: string
      try {
        token = await this.opts.secrets.open(kept.write.token)
        if (tokenRefusal(token) !== null) throw new Error('What was opened is no token.')
      } catch {
        this.whyWrite.set(id, () => ui('这里保存的写入令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换写入令牌。'))
        await this.opts.mcp.setFixed(place.write.server, undefined)
        return
      }
      // Each token goes to its own address alone, however the file came to hold them: the one kept
      // for writing is not sent where it is the one for reading as well. They were compared when
      // one was pasted; here they are compared as they were opened. Where the one for reading
      // cannot be opened to compare, writing is not connected either.
      let reading: string | undefined
      try {
        reading = await this.opts.secrets.open(kept.token)
      } catch {
        reading = undefined
      }
      if (reading === undefined || reading === token) {
        this.whyWrite.set(
          id,
          reading === undefined
            ? () => ui('这里保存的令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换令牌。')
            : () => ui('这个令牌已经用在读取上了。写入要用另一个令牌，请在 GitHub 上另外创建一个。')
        )
        await this.opts.mcp.setFixed(place.write.server, undefined)
        return
      }
      this.whyWrite.delete(id)
      const server = this.server(id, 'write', token, kept.write.token, kept.write.merge === true && !this.mergeClosed.has(id))
      server.ready = async (call) => {
        const account = await accountOf(call)
        if (server.over()) throw new Unsent('refused')
        const reading = account === undefined ? undefined : await this.readingAccount(id)
        const renamed = await this.renamedReading(id, account, reading)
        const problem = this.accountProblem(account, renamed ?? reading)
        if (problem) throw new InterfaceError(problem)
        // Renamed since it was kept: the row shows the account by the name it has now.
        const now = this.kept[id]
        if (renamed !== undefined && now) {
          this.kept[id] = { ...now, account: renamed }
          await this.write().catch(() => {})
        }
      }
      await this.opts.mcp.setFixed(place.write.server, server)
    } finally {
      this.tryingWrite.delete(id)
    }
  }

  /** Connects those that have a token and are switched on, as far as they are not connected or on their way. */
  private startAll(): Promise<unknown> {
    return Promise.allSettled(CONNECTOR_IDS.map((id) => this.queue(() => this.start(id, false))))
  }

  /**
   * Connects one that has a token and is switched on, with the token that is kept. Its tools are
   * offered once their list is whole: whose token it is was asked when the token was given.
   * `again`: also where it is connected, or on its way, which the person asks for.
   */
  private async start(id: ConnectorId, again: boolean): Promise<void> {
    const kept = this.kept[id]
    if (!kept || kept.disabled) return
    const { server } = CONNECTORS[id]
    if (!again) {
      const now = this.opts.mcp.fixedStatus(server)?.state
      if (now === 'connected' || now === 'connecting') {
        // The one that writes is connected with it, where it is not there yet.
        const writing = this.opts.mcp.fixedStatus(CONNECTORS[id].write.server)?.state
        if (now === 'connected' && writing !== 'connected' && writing !== 'connecting') await this.startWrite(id)
        return
      }
    }
    this.trying.add(id)
    try {
      let token: string
      try {
        token = await this.opts.secrets.open(kept.token)
        if (tokenRefusal(token) !== null) throw new Error('What was opened is no token.')
      } catch {
        this.why.set(id, () => ui('这里保存的令牌读不出来：它是在另一台电脑或另一个 Windows 账户上保存的，或者文件被改过。请更换令牌。'))
        await this.opts.mcp.setFixed(server, undefined)
        return
      }
      this.why.delete(id)
      await this.opts.mcp.setFixed(server, this.server(id, 'read', token, kept.token))
    } finally {
      this.trying.delete(id)
    }
    // The connection that writes ended with the old one for reading, and is there again only with the new one.
    await this.startWrite(id)
  }

  /**
   * Connects with a token the person pasted: for the first time, or in place of the one that is
   * kept. The token is checked before anything is sent. It is kept only once the service took it,
   * and no tool is offered to a model before it is written down. Rejects with what to tell the
   * person where it did not connect: what was kept before is still kept then.
   */
  async connect(id: unknown, token: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    if (typeof token !== 'string') throw new Error('The token of a connector is a string.')
    const given = token.trim()
    const refusal = tokenRefusal(given)
    if (refusal) throw new InterfaceError(REFUSED[refusal])
    await this.queue(async () => {
      await this.known()
      const place = CONNECTORS[id]
      // Before anything is sent: where it cannot be sealed, it could not be kept either.
      const before = this.kept[id]
      // Each token is sent to one address only: the one that is kept for writing is not taken for reading as well.
      if (before?.write && (await this.isToken(before.write.token, given))) {
        throw new InterfaceError(() => ui('这个令牌已经用在写入上了。读取要用另一个只能读的令牌。'))
      }
      const sealed = await this.opts.secrets.seal(given)
      const server = this.server(id, 'read', given, sealed)
      let written = false
      server.ready = async (call) => {
        const account = await accountOf(call)
        // Refused while it was asked whose it is: such a token is not kept.
        if (server.over()) throw new Unsent('refused')
        // The token for writing stays: whose it is is asked again when it is connected (`startWrite`).
        this.kept[id] = { token: sealed, ...(account !== undefined ? { account } : {}), ...(before?.write ? { write: before.write } : {}) }
        try {
          await this.write()
          written = true
        } catch (err) {
          if (before) this.kept[id] = before
          else delete this.kept[id]
          throw err
        }
      }
      this.trying.add(id)
      try {
        await this.opts.mcp.setFixed(place.server, server)
      } finally {
        this.trying.delete(id)
      }
      if (written) {
        // Written down: where it is not connected after all, the row says why (the names of its tools are taken, say).
        this.why.delete(id)
        await this.startWrite(id)
        return
      }
      const said = this.opts.mcp.fixedStatus(place.server)?.error ?? (() => ui('还没有连上。'))
      await this.opts.mcp.setFixed(place.server, undefined)
      // The one that was kept is still kept, and is not connected any more: the person tries it again, or gives another.
      if (before && !before.disabled) this.why.set(id, () => ui('新的令牌没有连上，保存的还是原来的令牌，点“重试”可以用它再连。原因：{0}', said()))
      throw new InterfaceError(said)
    })
  }

  /** Connects one again with the token that is kept: the person asked for it. */
  async retry(id: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    await this.queue(async () => {
      await this.known()
      await this.start(id, true)
    })
  }

  /** Switches one off, which closes it and takes its tools back but keeps its token, or on again. */
  async setEnabled(id: unknown, enabled: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    if (typeof enabled !== 'boolean') throw new Error('Whether a connector is on is true or false.')
    await this.queue(async () => {
      await this.known()
      const before = this.kept[id]
      if (!before) throw new InterfaceError(() => ui('这个连接器还没有连接。'))
      if ((before.disabled !== true) === enabled) return
      const { disabled: _was, ...rest } = before
      this.kept[id] = { ...rest, ...(enabled ? {} : { disabled: true as const }) }
      try {
        await this.write()
      } catch (err) {
        this.kept[id] = before
        throw err
      }
      if (enabled) return this.start(id, true)
      this.why.delete(id)
      this.whyWrite.delete(id)
      // The one that writes first: it is not there for a moment without the other.
      await this.opts.mcp.setFixed(CONNECTORS[id].write.server, undefined)
      await this.opts.mcp.setFixed(CONNECTORS[id].server, undefined)
    })
  }

  /**
   * Switches writing on with a token the person pasted, or puts that token in place of the one
   * kept for writing. It is another token than the one for reading, of the same account, and the
   * connection for reading has to be there. It is kept only once the service took it and said
   * whose it is, and no tool that writes is offered before it is written down. Rejects with what
   * to tell the person where it did not connect: what was kept before is still kept then.
   */
  async enableWrite(id: unknown, token: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    if (typeof token !== 'string') throw new Error('The token of a connector is a string.')
    const given = token.trim()
    const refusal = tokenRefusal(given)
    if (refusal) throw new InterfaceError(REFUSED[refusal])
    await this.queue(async () => {
      await this.known()
      const place = CONNECTORS[id]
      const before = this.kept[id]
      if (!before) throw new InterfaceError(() => ui('请先连接这个连接器，再开启写入。'))
      if (before.disabled) throw new InterfaceError(() => ui('这个连接器现在是关着的。请先把它打开，再开启写入。'))
      if (this.opts.mcp.fixedStatus(place.server)?.state !== 'connected') throw new InterfaceError(() => ui('读取的连接没有连上。请先让它连上，再开启写入。'))
      // Each token is sent to one address only: the one for reading is not taken for writing as well.
      if (await this.isToken(before.token, given)) throw new InterfaceError(() => ui('这个令牌已经用在读取上了。写入要用另一个令牌，请在 GitHub 上另外创建一个。'))
      const sealed = await this.opts.secrets.seal(given)
      // A token for writing comes without merging, another one in place of the one kept too: what
      // it reaches at the service can be more than what merging was allowed with, so that is asked anew.
      const server = this.server(id, 'write', given, sealed)
      let written = false
      server.ready = async (call) => {
        const account = await accountOf(call)
        // Refused while it was asked whose it is: such a token is not kept.
        if (server.over()) throw new Unsent('refused')
        const reading = account === undefined ? undefined : await this.readingAccount(id)
        // Kept from before and not the same: asked once more, now (`renamedReading`).
        const renamed = await this.renamedReading(id, account, reading)
        const problem = this.accountProblem(account, renamed ?? reading)
        if (problem) throw new InterfaceError(problem)
        this.kept[id] = { ...before, ...(before.account === undefined && reading !== undefined ? { account: reading } : {}), ...(renamed !== undefined ? { account: renamed } : {}), write: { token: sealed } }
        try {
          await this.write()
          written = true
        } catch (err) {
          this.kept[id] = before
          throw err
        }
      }
      this.writeClosed.delete(id)
      this.tryingWrite.add(id)
      try {
        await this.opts.mcp.setFixed(place.write.server, server)
      } finally {
        this.tryingWrite.delete(id)
      }
      if (written) {
        this.whyWrite.delete(id)
        this.mergeClosed.delete(id)
        return
      }
      const said = this.opts.mcp.fixedStatus(place.write.server)?.error ?? (() => ui('还没有连上。'))
      await this.opts.mcp.setFixed(place.write.server, undefined)
      // The one that was kept is still kept, and is not connected any more: the person tries it again, or gives another.
      if (before.write) this.whyWrite.set(id, () => ui('新的写入令牌没有连上，保存的还是原来的写入令牌，点“重试”可以用它再连。原因：{0}', said()))
      throw new InterfaceError(said)
    })
  }

  /**
   * Connects the connection that writes again with the token kept for it: the person asked for it.
   * Not where they switched writing off and the token could not be deleted: trying again never
   * takes the place of that, and writing stays off until it is switched off for good, or switched
   * on anew with a token.
   */
  async retryWrite(id: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    await this.queue(async () => {
      await this.known()
      if (this.writeClosed.has(id)) throw new InterfaceError(WRITE_NOT_DELETED)
      await this.startWrite(id)
    })
  }

  /**
   * Allows merging, or takes that back: the tool that merges a pull request is offered only where
   * the person allowed it, which they are asked by itself, with writing switched on. Allowed: it
   * is written down first, and the tool is offered after. Taken back: the tool is taken back
   * first, and what was asked about it until then is not run (the connection is made anew, so
   * every tool of it is registered anew); then it is written down. Where that fails, the tool is
   * still not offered again while the app runs, and the row says what is left to do.
   */
  async setMerge(id: unknown, allowed: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    if (typeof allowed !== 'boolean') throw new Error('Whether merging is allowed is true or false.')
    await this.queue(async () => {
      await this.known()
      const before = this.kept[id]
      if (!before?.write) throw new InterfaceError(() => ui('请先开启写入，再允许合并。'))
      const kept = before.write.merge === true
      if (allowed) {
        if (kept && !this.mergeClosed.has(id)) return
        this.kept[id] = { ...before, write: { token: before.write.token, merge: true } }
        try {
          await this.write()
        } catch (err) {
          this.kept[id] = before
          throw err
        }
        this.mergeClosed.delete(id)
        await this.startWrite(id)
        return
      }
      if (!kept) return
      // Taken back first: from here on the tool is not offered, whatever comes of writing it down.
      this.mergeClosed.add(id)
      await this.startWrite(id)
      this.kept[id] = { ...before, write: { token: before.write.token } }
      try {
        await this.write()
        this.mergeClosed.delete(id)
      } catch {
        // Still on disk, and not offered again while the app runs (`mergeClosed`).
        this.kept[id] = before
        throw new InterfaceError(MERGE_NOT_SAVED)
      }
    })
  }

  /**
   * Switches writing off. First the connection that writes is closed and its tools are taken back:
   * nothing more is sent through it from then on. Then the token kept for it is deleted. At the
   * service that token lives on until the person revokes it there. Reading goes on as it was.
   */
  async disableWrite(id: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    await this.queue(async () => {
      this.writeClosed.add(id)
      await this.opts.mcp.setFixed(CONNECTORS[id].write.server, undefined)
      this.whyWrite.delete(id)
      await this.known()
      const before = this.kept[id]
      if (!before?.write) return void this.writeClosed.delete(id)
      const { write: _gone, ...rest } = before
      this.kept[id] = rest
      try {
        await this.write()
        this.writeClosed.delete(id)
        this.mergeClosed.delete(id)
      } catch {
        // Still on disk, and not connected again while the app runs (`writeClosed`).
        this.kept[id] = before
        this.whyWrite.set(id, WRITE_NOT_DELETED)
        throw new InterfaceError(WRITE_NOT_DELETED)
      }
    })
  }

  /**
   * Ends a connector. First its connection is closed and its tools are taken back, and with them
   * what was allowed of them in any conversation: nothing more is sent from then on. Then the token
   * that is kept here is deleted. At the service the token lives on until the person revokes it there.
   */
  async disconnect(id: unknown): Promise<void> {
    if (!isConnectorId(id)) throw new Error('There is no such connector.')
    await this.queue(async () => {
      // The one that writes first: it is not there for a moment without the other.
      await this.opts.mcp.setFixed(CONNECTORS[id].write.server, undefined)
      await this.opts.mcp.setFixed(CONNECTORS[id].server, undefined)
      this.why.delete(id)
      this.whyWrite.delete(id)
      await this.known()
      const before = this.kept[id]
      if (!before) return
      delete this.kept[id]
      try {
        await this.write()
        this.mergeClosed.delete(id)
      } catch {
        // Still on disk. Here it counts as switched off, so that nothing connects again while the app runs.
        this.kept[id] = { ...before, disabled: true }
        throw new InterfaceError(() => ui('连接已经关掉，但这里保存的令牌没能删掉，下次启动应用时还会连上。请再点一次“断开连接”。'))
      }
    })
  }
}
