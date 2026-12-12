// Connectors: the app's own entries to services (shared/connectors.ts). Each is an MCP server
// whose address the code gives. Here its token is checked, kept and sent; the connection, the
// tools and their limits are the MCP manager's (`setFixed`, mcp.ts).
//
// The token: only a fine-grained one is taken. It is sealed the way API keys are and written to
// connectors.json, which holds no address. Opened again, it is in one place only: the fetch that
// every request of the connection is made through (`guarded`), where it is added once the address
// was looked at. It is in no configuration, in nothing a transport is made with, and in nothing
// the page is told.
// Nothing in this file depends on Electron.

import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js'
import { CONNECTORS, CONNECTOR_IDS, isAccountName, isConnectorId, tokenRefusal } from '../shared/connectors.ts'
import type { ConnectorId, ConnectorStatus, ConnectorsState, TokenRefusal } from '../shared/connectors.ts'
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

/** The same for the model, where a call failed on the way: what happened, and what the person can do. */
function toModelOf(failure: Failure, label: string): string {
  switch (failure.kind) {
    case 'refused':
      return `${label} did not accept the saved token (HTTP 401): the call was not completed, and the tools of this connector are gone until the user replaces the token on the Connectors tab of the Plugins page.`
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

/** What is kept of one connector. The token is sealed; there is no address. */
interface Kept {
  token: string
  disabled?: true
  account?: string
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
    const { token, disabled, account } = entry as { token?: unknown; disabled?: unknown; account?: unknown }
    if (typeof token !== 'string' || token === '') continue
    ours[key] = { token, ...(disabled === true ? { disabled: true as const } : {}), ...(isAccountName(account) ? { account } : {}) }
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

  /** The server behind a connector, for one token: the one address, and the fetch that alone has the token. */
  private server(id: ConnectorId, token: string, sealed: string): FixedServer {
    const { label } = CONNECTORS[id]
    const address = this.opts.addresses?.[id] ?? CONNECTORS[id].address
    const seen: Seen = { refused: false }
    return {
      url: address,
      fetch: guarded(address, token, seen),
      said: (err) => saidOf(failureOf(err, seen), label),
      saidToModel: (err) => toModelOf(failureOf(err, seen), label),
      over: () => seen.refused,
      clean: (text) => text.split(token).join(HIDDEN).split(sealed).join(HIDDEN)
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
      if (now === 'connected' || now === 'connecting') return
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
      await this.opts.mcp.setFixed(server, this.server(id, token, kept.token))
    } finally {
      this.trying.delete(id)
    }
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
      const sealed = await this.opts.secrets.seal(given)
      const before = this.kept[id]
      const server = this.server(id, given, sealed)
      let written = false
      server.ready = async (call) => {
        const account = await accountOf(call)
        // Refused while it was asked whose it is: such a token is not kept.
        if (server.over()) throw new Unsent('refused')
        this.kept[id] = { token: sealed, ...(account !== undefined ? { account } : {}) }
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
      this.kept[id] = { token: before.token, ...(enabled ? {} : { disabled: true as const }), ...(before.account !== undefined ? { account: before.account } : {}) }
      try {
        await this.write()
      } catch (err) {
        this.kept[id] = before
        throw err
      }
      if (enabled) return this.start(id, true)
      this.why.delete(id)
      await this.opts.mcp.setFixed(CONNECTORS[id].server, undefined)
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
      await this.opts.mcp.setFixed(CONNECTORS[id].server, undefined)
      this.why.delete(id)
      await this.known()
      const before = this.kept[id]
      if (!before) return
      delete this.kept[id]
      try {
        await this.write()
      } catch {
        // Still on disk. Here it counts as switched off, so that nothing connects again while the app runs.
        this.kept[id] = { ...before, disabled: true }
        throw new InterfaceError(() => ui('连接已经关掉，但这里保存的令牌没能删掉，下次启动应用时还会连上。请再点一次“断开连接”。'))
      }
    })
  }
}
