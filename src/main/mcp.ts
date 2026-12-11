// MCP client: connects to the Model Context Protocol servers listed in mcp.json
// and offers their tools to the model. Servers run as separate processes (or
// remote services), so unlike plugins they need no trust in this process.
// Nothing in this file depends on Electron.

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'
import type { Readable } from 'node:stream'
import type { McpPastedServer, McpServerInput, McpServerSetup, McpServerStatus } from '../shared/types.ts'
import { estimateTokens } from '../shared/stats.ts'
import { ui } from '../shared/ui-text.ts'
import { OutputTail } from './decode.ts'
import { withGitSetting } from './git.ts'
import { notRead, notSaved } from '../shared/own-files.ts'
import { InterfaceError } from './interface-language.ts'
import { FILE_WAITS, isHeld, look, writeJson } from './json-file.ts'
import { PATH_ONLY, inFull, onPath, searchPathOf } from './program-path.ts'
import { keyStaysWith, sendsKeySafely } from '../shared/key-address.ts'
import { cutAt } from '../shared/well-formed.ts'
import type { ToolRegistry } from './tools.ts'

/** Generous, because `npx` may download the server on first use. */
const CONNECT_TIMEOUT_MS = 60_000
const CALL_TIMEOUT_MS = 120_000
/** How long the whole list of a server's tools may take, however many pages it comes in. */
const LIST_TIMEOUT_MS = 120_000
/** As many pages as that list may have, and as many tools: far more than any model can be offered. */
export const MAX_TOOL_PAGES = 100
export const MAX_TOOLS = 1000
const MAX_DESCRIPTION_CHARS = 2000
const STDERR_TAIL_CHARS = 600
/** Why the headers of a remote server go only where plain http would not expose them (shared/key-address.ts). */
const HEADERS_NEED_HTTPS =
  "Headers are only sent over https://, or over http:// to this computer or to a local-network IP address: they usually carry a token, and a name could be answered for by another machine. Change the address to https://, or write the server's IP address."
/** Why a server is not started: PATH does not have its program, and one of that name in its working folder must not run in its place (program-path.ts). */
const notInPath = (command: string): string =>
  ui('"{0}" was not found in PATH. Install it, or write its full path as "command". If it was installed while StarBench was open, start StarBench again.', command)
/** After how long mcp.json is tried again, where it could not be read. */
const AGAIN_MS = 3000
/** How a value of `env` or `headers` starts in mcp.json once it is sealed; the sealed form follows. */
const SEALED = 'starbench-sealed:'
/**
 * How the text of mcp.json on the page writes every value of `env` and `headers`: never the value
 * itself. Saved back as it is, it keeps the value that was saved under that name.
 */
const kept = (): string => ui('<已加密>')
/** Every way that placeholder is written, whichever language the page was in when the text was read (a test holds it to the copy). */
export const KEPT_FORMS: ReadonlySet<string> = new Set(['<已加密>', '<encrypted>'])
/**
 * The one name no server can have: as a key of an object it changes what the object inherits
 * instead of naming an entry, and the server would be lost on its way to the file.
 */
const NOT_A_NAME = '__proto__'
const notAName = (): string => ui('服务器不能叫 __proto__。')
/** Why a header saved for a server is not sent where its address leads now. */
const movedHeader = (key: string): string => ui('网址换到了别的地方，已保存的请求头“{0}”不会发过去，请重新填写。', key)

export const EMPTY_MCP_CONFIG = '{\n  "mcpServers": {}\n}\n'

/** One entry of `mcpServers`, in the format other MCP clients use. */
export interface McpServerConfig {
  command?: string
  args?: string[]
  env?: Record<string, string>
  cwd?: string
  url?: string
  headers?: Record<string, string>
  /** For `url` servers: "sse" selects the older SSE transport. */
  type?: string
  disabled?: boolean
}

export interface McpConfig {
  mcpServers: Record<string, McpServerConfig>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringMap(value: unknown, where: string): Record<string, string> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value) || Object.values(value).some((v) => typeof v !== 'string')) {
    throw new InterfaceError(() => ui('{0} must be an object whose values are strings', where))
  }
  return value as Record<string, string>
}

/** Parses and validates the text of mcp.json. Throws an error fit to show to the user. */
export function parseMcpConfig(text: string): McpConfig {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    throw new InterfaceError(() => ui('Not valid JSON: {0}', (err as Error).message))
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    throw new InterfaceError(() => ui('The configuration must be an object with an "mcpServers" object'))
  }
  const mcpServers: Record<string, McpServerConfig> = {}
  for (const [name, raw] of Object.entries(parsed.mcpServers)) {
    const where = `Server "${name}"`
    if (!name.trim()) throw new InterfaceError(() => ui('Server names must not be empty'))
    if (name === NOT_A_NAME) throw new InterfaceError(notAName)
    if (!isRecord(raw)) throw new InterfaceError(() => ui('{0} must be an object', where))
    const hasCommand = typeof raw.command === 'string' && raw.command !== ''
    const hasUrl = typeof raw.url === 'string' && raw.url !== ''
    if (hasCommand === hasUrl) throw new InterfaceError(() => ui('{0} needs either "command" or "url"', where))
    if (hasUrl && !/^https?:\/\//i.test(raw.url as string)) throw new InterfaceError(() => ui('{0}: "url" must start with http:// or https://', where))
    if (raw.args !== undefined && (!Array.isArray(raw.args) || raw.args.some((a) => typeof a !== 'string'))) {
      throw new InterfaceError(() => ui('{0}: "args" must be an array of strings', where))
    }
    if (raw.cwd !== undefined && typeof raw.cwd !== 'string') throw new InterfaceError(() => ui('{0}: "cwd" must be a string', where))
    mcpServers[name] = {
      ...(hasCommand ? { command: raw.command as string } : { url: raw.url as string }),
      args: raw.args as string[] | undefined,
      env: stringMap(raw.env, `${where}: "env"`),
      headers: stringMap(raw.headers, `${where}: "headers"`),
      cwd: raw.cwd as string | undefined,
      type: typeof raw.type === 'string' ? raw.type : undefined,
      disabled: raw.disabled === true
    }
  }
  return { mcpServers }
}

/** Tool names must fit the model API's rules; server and tool names often do not. */
export function mcpToolName(server: string, tool: string): string {
  const clean = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '_')
  return `mcp__${clean(server)}__${clean(tool)}`.slice(0, 64)
}

interface ToolResult {
  content?: unknown
  structuredContent?: unknown
  /** What servers predating `content` return. */
  toolResult?: unknown
  isError?: unknown
}

/** Flattens an MCP tool result into the text handed to the model. Throws when the server flagged an error. */
export function formatMcpResult(result: ToolResult): string {
  const parts: string[] = []
  for (const item of Array.isArray(result.content) ? result.content : []) {
    if (!isRecord(item)) continue
    if (item.type === 'text' && typeof item.text === 'string') parts.push(item.text)
    else if (item.type === 'resource' && isRecord(item.resource) && typeof item.resource.text === 'string') parts.push(item.resource.text)
    else if (item.type === 'resource_link' && typeof item.uri === 'string') parts.push(`[resource: ${item.uri}]`)
    else parts.push(`[${String(item.type)} content omitted]`)
  }
  const fallback = result.structuredContent ?? result.toolResult
  if (parts.length === 0 && fallback !== undefined) {
    parts.push(typeof fallback === 'string' ? fallback : JSON.stringify(fallback, null, 2))
  }
  const text = parts.join('\n') || '(no output)'
  if (result.isError) throw new Error(text)
  return text
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Retain a rendering only for app-authored errors. An error originating in the server stays as reported. */
function statusError(err: unknown): () => string {
  if (err instanceof InterfaceError) return err.describe
  const said = describe(err)
  return () => said
}

/**
 * Every tool a server lists. The list comes in pages, and only the server says whether there is
 * another: one that always does, by mistake or on purpose, would keep the app asking, and filling
 * its memory, for as long as it runs. So the list is held to limits, and one that goes past them
 * is not used at all. Null where `wanted` says the answer is not needed any more.
 */
async function listTools(client: Client, wanted: () => boolean, timeoutMs: number): Promise<Tool[] | null> {
  const tools: Tool[] = []
  const asked = new Set<string>()
  const until = Date.now() + timeoutMs
  let cursor: string | undefined
  for (let page = 1; ; page++) {
    const left = until - Date.now()
    if (left <= 0) throw new InterfaceError(() => ui('The server did not finish its list of tools within {0} seconds.', Math.round(timeoutMs / 1000)))
    const found = await client.listTools(cursor ? { cursor } : undefined, { timeout: Math.min(CONNECT_TIMEOUT_MS, left) })
    if (!wanted()) return null
    if (tools.length + found.tools.length > MAX_TOOLS) throw new InterfaceError(() => ui('The server lists more than {0} tools.', MAX_TOOLS))
    tools.push(...found.tools)
    cursor = found.nextCursor
    if (!cursor) return tools
    if (asked.has(cursor)) throw new InterfaceError(() => ui("The server's list of tools does not end: it named the same next page twice."))
    if (page >= MAX_TOOL_PAGES) throw new InterfaceError(() => ui("The server's list of tools has more than {0} pages.", MAX_TOOL_PAGES))
    asked.add(cursor)
  }
}

/** Seals secrets and opens them again: the operating system's credential store, the way API keys are kept (store.ts). */
export interface SecretBox {
  seal(value: string): Promise<string>
  open(sealed: string): Promise<string>
}

/** Where a value of `env` or `headers` stands in mcp.json. */
interface SecretPlace {
  server: string
  field: 'env' | 'headers'
  key: string
}

/**
 * Applies `change` to every value of `env` and `headers` of every server of a parsed mcp.json; the
 * rest stays as it is. Every name stays a key, whatever it is (`Object.fromEntries`).
 */
async function mapSecrets(raw: unknown, change: (value: string, at: SecretPlace) => Promise<string>): Promise<unknown> {
  if (!isRecord(raw) || !isRecord(raw.mcpServers)) return raw
  const servers: [string, unknown][] = []
  for (const [name, server] of Object.entries(raw.mcpServers)) {
    if (!isRecord(server)) {
      servers.push([name, server])
      continue
    }
    const next: Record<string, unknown> = { ...server }
    for (const field of ['env', 'headers'] as const) {
      const values = server[field]
      if (!isRecord(values)) continue
      const changed: [string, unknown][] = []
      for (const [key, value] of Object.entries(values)) changed.push([key, typeof value === 'string' ? await change(value, { server: name, field, key }) : value])
      next[field] = Object.fromEntries(changed)
    }
    servers.push([name, next])
  }
  return { ...raw, mcpServers: Object.fromEntries(servers) }
}

/** Whether any server of a parsed mcp.json has a value in `env` or `headers`. */
function hasSecrets(raw: unknown): boolean {
  if (!isRecord(raw) || !isRecord(raw.mcpServers)) return false
  return Object.values(raw.mcpServers).some((server) => isRecord(server) && ['env', 'headers'].some((field) => isRecord(server[field]) && Object.values(server[field]).some((value) => typeof value === 'string')))
}

/** The value saved at a place of a parsed mcp.json, sealed as it is on disk, if there is one. */
function savedAt(raw: unknown, at: SecretPlace): string | undefined {
  if (!isRecord(raw) || !isRecord(raw.mcpServers)) return undefined
  const server = raw.mcpServers[at.server]
  const values = isRecord(server) && Object.hasOwn(raw.mcpServers, at.server) ? server[at.field] : undefined
  const value = isRecord(values) && Object.hasOwn(values, at.key) ? values[at.key] : undefined
  return typeof value === 'string' ? value : undefined
}

/** The `url` of a server of a parsed mcp.json, if it has one. */
function urlAt(raw: unknown, server: string): unknown {
  if (!isRecord(raw) || !isRecord(raw.mcpServers) || !Object.hasOwn(raw.mcpServers, server)) return undefined
  const entry = raw.mcpServers[server]
  return isRecord(entry) ? entry.url : undefined
}

/** What the page may see of a server's entry: all but the values of `env` and `headers`. */
function setupOf(config: McpServerConfig): McpServerSetup {
  const values = config.command ? config.env : config.headers
  return {
    ...(config.command
      ? { command: config.command, ...(config.args ? { args: [...config.args] } : {}), ...(config.cwd ? { cwd: config.cwd } : {}) }
      : { url: config.url }),
    secretKeys: Object.keys(values ?? {})
  }
}

/** A name from the page: a string that is not empty. Anything else is a fault of the page, not of the person. */
function named(name: unknown): string {
  if (typeof name !== 'string' || !name) throw new Error('An MCP server is named by a string that is not empty.')
  return name
}

/** The form's server, checked and with the blanks around what was typed taken off. */
function checkedInput(input: unknown): McpServerInput & { args: string[] } {
  if (!isRecord(input)) throw new Error('An MCP server from the form is an object.')
  const text = (value: unknown, what: string): string | undefined => {
    if (value === undefined) return undefined
    if (typeof value !== 'string') throw new Error(`"${what}" of an MCP server from the form is a string.`)
    return value.trim() || undefined
  }
  const name = text(input.name, 'name')
  if (!name) throw new InterfaceError(() => ui('请填写名称。'))
  if (name === NOT_A_NAME) throw new InterfaceError(notAName)
  const command = text(input.command, 'command')
  const url = text(input.url, 'url')
  if (!command === !url) throw new InterfaceError(() => ui('请填写命令或网址，两样只填一样。'))
  if (input.args !== undefined && (!Array.isArray(input.args) || input.args.some((arg) => typeof arg !== 'string'))) {
    throw new Error('"args" of an MCP server from the form is a list of strings.')
  }
  if (!Array.isArray(input.secrets)) throw new Error('"secrets" of an MCP server from the form is a list.')
  const secrets = input.secrets.map((entry) => {
    if (!isRecord(entry) || typeof entry.key !== 'string' || (entry.value !== undefined && typeof entry.value !== 'string')) {
      throw new Error('An entry of "secrets" from the form has a string "key", and a string "value" or none.')
    }
    const key = entry.key.trim()
    if (!key) throw new InterfaceError(() => ui('环境变量和请求头的名称不能是空的。'))
    return { key, ...(entry.value !== undefined ? { value: entry.value } : {}) }
  })
  const seen = new Set<string>()
  for (const { key } of secrets) {
    if (seen.has(key)) throw new InterfaceError(() => ui('“{0}”写了两次。', key))
    seen.add(key)
  }
  return {
    name,
    ...(command ? { command, cwd: text(input.cwd, 'cwd') } : { url }),
    args: command ? ((input.args as string[] | undefined) ?? []) : [],
    secrets
  }
}

/**
 * The servers of a configuration copied from another app, each as mcp.json writes it: `mcpServers`
 * (Claude Desktop, Cursor and most others) or `servers` (VS Code). VS Code names the transport in
 * `type` ("stdio", "http", "sse"); mcp.json only knows "sse" there. By name, whatever the name is.
 */
function pastedServers(text: string): Map<string, unknown> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    throw new InterfaceError(() => ui('Not valid JSON: {0}', (err as Error).message))
  }
  const list = isRecord(parsed) ? (isRecord(parsed.mcpServers) ? parsed.mcpServers : isRecord(parsed.servers) ? parsed.servers : undefined) : undefined
  if (!list) throw new InterfaceError(() => ui('粘贴的内容里没有 mcpServers（或 VS Code 用的 servers）。'))
  const servers = new Map<string, unknown>()
  for (const [name, entry] of Object.entries(list)) {
    if (!isRecord(entry) || entry.type === undefined || entry.type === 'sse') servers.set(name, entry)
    else {
      const rest: Record<string, unknown> = { ...entry }
      delete rest.type
      servers.set(name, rest)
    }
  }
  if (servers.size === 0) throw new InterfaceError(() => ui('粘贴的配置里一个服务器也没有。'))
  return servers
}

/** Throws the reason one server's entry cannot stand in mcp.json, if there is one. */
function checkEntry(name: string, entry: unknown): void {
  parseMcpConfig(JSON.stringify({ mcpServers: { [name]: entry } }))
}

/**
 * Why a pasted server cannot be added as it is, if it cannot: what mcp.json would not take, or a
 * value written as the placeholder of the page's mcp.json text, which is no value at all (text
 * copied from there, saved as it is, would put the placeholder itself in place of the token).
 */
function pastedProblem(name: string, entry: unknown): (() => string) | undefined {
  try {
    checkEntry(name, entry)
  } catch (err) {
    const problem = err
    return problem instanceof InterfaceError ? () => problem.describe() : () => describe(problem)
  }
  for (const field of ['env', 'headers']) {
    const values = isRecord(entry) ? entry[field] : undefined
    if (!isRecord(values)) continue
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'string' && KEPT_FORMS.has(value)) {
        return () => ui('“{0}”写着 {1}：这是“直接编辑 mcp.json”里代替值的占位符，不是真正的值。请换成真正的值。', key, value)
      }
    }
  }
  return undefined
}

interface Connection {
  name: string
  config: McpServerConfig
  state: McpServerStatus['state']
  error?: () => string
  client?: Client
  toolNames: string[]
  removeTools: (() => void)[]
  /** Once connected: how long starting it and getting its whole list of tools took, in milliseconds. */
  startedMs?: number
  /** Once connected: a guess at the tokens its tools take in every request. */
  toolTokens?: number
}

export interface McpManagerOptions {
  /** Path of mcp.json. */
  configFile: string
  tools: ToolRegistry
  /** The live permission sets held by all conversations. */
  sessionGrants?: ReadonlyMap<string, Set<string>>
  /** How this app introduces itself to servers. */
  clientInfo: { name: string; version: string }
  /**
   * How the values of `env` and `headers` are kept on disk: sealed, and opened again to be used
   * or edited. Without it they are kept as they are written.
   */
  secrets?: SecretBox
  /** How long the whole list of a server's tools may take. Two minutes, unless a test says otherwise. */
  listTimeoutMs?: number
  /** Told that mcp.json cannot be read for now (true), and that it could be after all (false). Until then it is tried again. */
  unread?(on: boolean): void
}

export class McpManager {
  private opts: McpManagerOptions
  private servers = new Map<string, Connection>()
  /** Bumped on every (re)load; a connection that finishes for an older generation is discarded. */
  private generation = 0
  private pending: Promise<void>[] = []
  private lastLoadError: (() => string) | undefined
  /** Set while mcp.json could not be read: it is tried again then. */
  private again: ReturnType<typeof setTimeout> | undefined
  private closed = false

  constructor(opts: McpManagerOptions) {
    this.opts = opts
  }

  /** Why mcp.json could not be loaded the last time it was read, if it could not. */
  get loadError(): string | undefined {
    return this.lastLoadError?.()
  }

  /**
   * Loads mcp.json and starts connecting. A broken file rejects and is remembered in
   * `loadError`; the servers that were connected before stay as they are. So does one that
   * cannot be read for now, which is tried again until it can be. In turn with every change of the
   * file (`queue`): what it reads, seals and writes back is never the file of before a change.
   */
  async init(): Promise<void> {
    // How long a file another program holds is waited for: as long as when the load was asked for,
    // though it starts in its turn.
    const wait = FILE_WAITS.held
    await this.queue(() => this.load(wait))
  }

  private async load(wait: number): Promise<void> {
    let config: McpConfig
    let text: string
    try {
      text = await this.readFileText(wait).catch((err: unknown) => {
        this.tryAgain()
        throw err
      })
      this.readAfterAll()
      config = parseMcpConfig(text)
    } catch (err) {
      this.lastLoadError = statusError(err)
      throw err
    }
    this.lastLoadError = undefined
    // A token written into the file by hand, or by a version that kept them as written, is sealed now.
    await this.sealOnDisk(text).catch((err) => console.error('[mcp] could not seal the secrets in mcp.json:', describe(err)))
    await this.apply(config)
  }

  /** Rejects where the file cannot be read for now: it is not empty, and must not be taken for that. */
  private async readFileText(wait?: number): Promise<string> {
    const found = await look(this.opts.configFile, wait)
    if (found.kind === 'unread') throw new InterfaceError(() => notRead('mcp', found.error.message))
    return found.kind === 'there' ? found.bytes.toString('utf8') : EMPTY_MCP_CONFIG
  }

  private tryAgain(): void {
    if (this.closed) return
    if (this.again === undefined) this.opts.unread?.(true)
    clearTimeout(this.again)
    this.again = setTimeout(() => void this.init().catch(() => {}), AGAIN_MS)
    this.again.unref()
  }

  private readAfterAll(): void {
    if (this.again === undefined) return
    clearTimeout(this.again)
    this.again = undefined
    this.opts.unread?.(false)
  }

  /**
   * The text of mcp.json as the page edits it. Every value of `env` and `headers` is written as a
   * placeholder (`kept`), sealed or not, readable here or not: the page never sees one. Saved back as
   * it is, the placeholder keeps the value; a server whose value cannot be read here says so itself.
   */
  async readConfigText(): Promise<string> {
    const text = await this.readFileText()
    // It can be read after all, so its servers do not wait until it is tried again.
    if (this.again !== undefined) await this.init().catch(() => {})
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      return text
    }
    if (!hasSecrets(raw)) return text
    const shown = kept()
    return `${JSON.stringify(await mapSecrets(raw, async () => shown), null, 2)}\n`
  }

  /**
   * Validates and saves new configuration text, its secrets sealed, then reconnects every server. A
   * value written as the placeholder takes the value saved at the same place (server, field, name)
   * before; where none was, nothing is saved. Nor where it is a header and the server's address
   * now leads elsewhere (`keyStaysWith`): the token was that place's.
   */
  async saveConfigText(text: string): Promise<void> {
    if (typeof text !== 'string') throw new Error('The text of mcp.json is a string.')
    parseMcpConfig(text)
    await this.queue(async () => {
      // What cannot be read may hold more than the person was shown.
      const before = await this.readFileText().catch(() => {
        throw new Error(notSaved('mcp'))
      })
      let old: unknown
      try {
        old = JSON.parse(before)
      } catch {
        old = undefined
      }
      const next: unknown = JSON.parse(text)
      const raw = await mapSecrets(next, async (value, at) => {
        if (!KEPT_FORMS.has(value)) return value
        const saved = savedAt(old, at)
        if (saved === undefined) throw new InterfaceError(() => ui('服务器“{0}”里的“{1}”写着 {2}，可之前没有保存过它的值。请直接填写这个值。', at.server, at.key, kept()))
        if (at.field === 'headers' && !keyStaysWith(urlAt(old, at.server), urlAt(next, at.server))) {
          throw new InterfaceError(() => ui('服务器“{0}”的网址换到了别的地方，请求头“{1}”写着 {2}，已保存的值不会发过去。请直接填写这个值。', at.server, at.key, kept()))
        }
        return saved
      })
      // Saved as the user wrote it would be nicer, but re-serialising guarantees the file parses next launch.
      await this.apply(await this.writeRaw(raw))
    })
  }

  /** One change of mcp.json after another: each reads the file as the one before it left it. */
  private editing: Promise<unknown> = Promise.resolve()

  private queue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.editing.then(work, work)
    this.editing = run.catch(() => {})
    return run
  }

  /** mcp.json as it is on disk, parsed, to change one server of it. Rejects where it cannot be read, or is not a configuration. */
  private async rawForEdit(): Promise<Record<string, unknown> & { mcpServers: Record<string, unknown> }> {
    const text = await this.readFileText().catch(() => {
      throw new Error(notSaved('mcp'))
    })
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      raw = undefined
    }
    if (!isRecord(raw) || !isRecord(raw.mcpServers)) throw new InterfaceError(() => ui('mcp.json 现在不是有效的配置，没有改动。请先用“直接编辑 mcp.json”改好。'))
    return raw as Record<string, unknown> & { mcpServers: Record<string, unknown> }
  }

  /** Writes a parsed mcp.json, its values sealed, once it is a valid configuration as a whole; resolves with that configuration. */
  private async writeRaw(raw: unknown): Promise<McpConfig> {
    const config = parseMcpConfig(JSON.stringify(raw))
    await writeJson(this.opts.configFile, await mapSecrets(raw, (value) => this.sealValue(value))).catch((err: unknown) => {
      throw isHeld(err) ? new Error(notSaved('mcp')) : err
    })
    this.readAfterAll()
    this.lastLoadError = undefined
    return config
  }

  /** Switches one server on or off in mcp.json, and connects or closes that one alone. */
  async setEnabled(name: string, enabled: boolean): Promise<void> {
    named(name)
    if (typeof enabled !== 'boolean') throw new Error('Whether an MCP server is on is true or false.')
    await this.queue(async () => {
      const raw = await this.rawForEdit()
      const entry = Object.hasOwn(raw.mcpServers, name) ? raw.mcpServers[name] : undefined
      if (!isRecord(entry)) throw new InterfaceError(() => ui('mcp.json 里没有叫“{0}”的服务器。', name))
      if (enabled) delete entry.disabled
      else entry.disabled = true
      const config = await this.writeRaw(raw)
      await this.applyOne(name, config.mcpServers[name])
    })
  }

  /**
   * Adds a server (`was` null), or changes the one that was called `was`, from the form. A value of
   * `env` or `headers` that the form leaves out keeps the one saved under that name, but a header
   * only while the address leads where it did (`keyStaysWith`); what the form does not cover (other
   * apps' own fields, whether it is on) stays as it was, for the other kind of server too. Then that
   * server alone is connected again.
   */
  async saveServer(was: string | null, input: McpServerInput): Promise<void> {
    if (was !== null) named(was)
    const form = checkedInput(input)
    await this.queue(async () => {
      const raw = await this.rawForEdit()
      const servers = raw.mcpServers
      const old = was !== null && Object.hasOwn(servers, was) ? servers[was] : undefined
      if (was !== null && !isRecord(old)) throw new InterfaceError(() => ui('mcp.json 里没有叫“{0}”的服务器。', was))
      if (form.name !== was && Object.hasOwn(servers, form.name)) throw new InterfaceError(() => ui('已经有叫“{0}”的服务器了。', form.name))
      const local = form.command !== undefined
      const field = local ? 'env' : 'headers'
      // The old values count only for the same kind of server: env is no header.
      const sameKind = isRecord(old) && (typeof old.command === 'string' && old.command !== '') === local
      const oldValues: Record<string, unknown> = sameKind && isRecord(old[field]) ? old[field] : {}
      // A token in the headers was for the place the address led to: it goes nowhere else unasked.
      const moved = sameKind && !local && !keyStaysWith(old.url, form.url)
      // By `Object.fromEntries`, so that every name is a key, whatever the name is.
      const given: [string, string][] = []
      for (const { key, value } of form.secrets) {
        if (value !== undefined) given.push([key, value])
        else if (Object.hasOwn(oldValues, key) && typeof oldValues[key] === 'string') {
          if (moved) throw new InterfaceError(() => movedHeader(key))
          given.push([key, oldValues[key]])
        } else throw new InterfaceError(() => ui('“{0}”还没有保存过值，请填写。', key))
      }
      const values: Record<string, string> = Object.fromEntries(given)
      const entry: Record<string, unknown> = isRecord(old) ? { ...old } : {}
      for (const covered of ['command', 'args', 'cwd', 'url', 'env', 'headers']) delete entry[covered]
      // "sse" is said of a remote server only, and one of the other kind may have said "stdio".
      if (local || !sameKind) delete entry.type
      if (local) {
        entry.command = form.command
        if (form.args.length) entry.args = form.args
        if (form.cwd) entry.cwd = form.cwd
      } else entry.url = form.url
      if (Object.keys(values).length) entry[field] = values
      // In its place in the file, under its new name where it was renamed; a new one at the end.
      const next = Object.entries(servers).map(([name, server]): [string, unknown] => (name === was ? [form.name, entry] : [name, server]))
      if (was === null) next.push([form.name, entry])
      raw.mcpServers = Object.fromEntries(next)
      const config = await this.writeRaw(raw)
      if (was !== null && was !== form.name) await this.applyOne(was, undefined)
      await this.applyOne(form.name, config.mcpServers[form.name])
      this.reorder(Object.keys(config.mcpServers))
    })
  }

  /** Takes a server out of mcp.json and closes it. */
  async removeServer(name: string): Promise<void> {
    named(name)
    await this.queue(async () => {
      const raw = await this.rawForEdit()
      if (!Object.hasOwn(raw.mcpServers, name)) throw new InterfaceError(() => ui('mcp.json 里没有叫“{0}”的服务器。', name))
      delete raw.mcpServers[name]
      await this.writeRaw(raw)
      await this.applyOne(name, undefined)
    })
  }

  /** Connects one server again, as it was last read from mcp.json. */
  async reconnectServer(name: string): Promise<void> {
    named(name)
    await this.queue(async () => {
      const conn = this.servers.get(name)
      if (!conn) throw new InterfaceError(() => ui('mcp.json 里没有叫“{0}”的服务器。', name))
      await this.applyOne(name, conn.config)
    })
  }

  /**
   * What a configuration copied from another app holds: each server, checked as mcp.json would check
   * it, with what it runs (command and arguments) or where it connects, to be read before it is
   * added. No value of `env` or `headers` leaves here.
   */
  readPasted(text: string): McpPastedServer[] {
    if (typeof text !== 'string') throw new Error('A pasted configuration is a string.')
    return [...pastedServers(text)].map(([name, entry]): McpPastedServer => {
      const problem = pastedProblem(name, entry)
      const server = isRecord(entry) ? entry : {}
      const command = typeof server.command === 'string' && server.command !== '' ? server.command : undefined
      const args = Array.isArray(server.args) && server.args.every((arg) => typeof arg === 'string') ? (server.args as string[]) : undefined
      const values = server[command !== undefined ? 'env' : 'headers']
      return {
        name,
        transport: command !== undefined ? 'stdio' : 'http',
        ...(command !== undefined ? { command, ...(args ? { args: [...args] } : {}) } : typeof server.url === 'string' ? { url: server.url } : {}),
        secretKeys: isRecord(values) ? Object.keys(values) : [],
        replaces: this.servers.has(name),
        ...(problem ? { problem: problem() } : {})
      }
    })
  }

  /** Adds the named servers of a pasted configuration, each in place of one of the same name, its values sealed, and connects them. */
  async addPasted(text: string, names: string[]): Promise<void> {
    if (typeof text !== 'string') throw new Error('A pasted configuration is a string.')
    if (!Array.isArray(names) || names.some((name) => typeof name !== 'string')) throw new Error('The servers to add are named by strings.')
    const servers = pastedServers(text)
    const chosen = [...new Set(names)].filter((name) => servers.has(name))
    if (chosen.length === 0) throw new InterfaceError(() => ui('没有选中要添加的服务器。'))
    for (const name of chosen) {
      const problem = pastedProblem(name, servers.get(name))
      if (problem) throw new InterfaceError(problem)
    }
    await this.queue(async () => {
      const raw = await this.rawForEdit()
      // One of a name that is there takes its place; the others come at the end.
      const replaced = Object.entries(raw.mcpServers).map(([name, server]): [string, unknown] => [name, chosen.includes(name) ? servers.get(name) : server])
      const added = chosen.filter((name) => !Object.hasOwn(raw.mcpServers, name)).map((name): [string, unknown] => [name, servers.get(name)])
      raw.mcpServers = Object.fromEntries([...replaced, ...added])
      const config = await this.writeRaw(raw)
      for (const name of chosen) await this.applyOne(name, config.mcpServers[name])
      this.reorder(Object.keys(config.mcpServers))
    })
  }

  /** Seals what mcp.json holds unsealed. The file is written again only where there was something to seal. */
  private async sealOnDisk(text: string): Promise<void> {
    if (!this.opts.secrets) return
    let plain = false
    const sealed = await mapSecrets(JSON.parse(text), async (value) => {
      if (value.startsWith(SEALED)) return value
      plain = true
      return this.sealValue(value)
    })
    if (plain) await writeJson(this.opts.configFile, sealed)
  }

  /** A value as it is kept on disk: sealed, unless it already is or there is nothing to seal with. */
  private async sealValue(value: string): Promise<string> {
    return !this.opts.secrets || value.startsWith(SEALED) ? value : SEALED + (await this.opts.secrets.seal(value))
  }

  /** A value as it is used. Throws for a sealed one that cannot be opened here. */
  private async openValue(value: string): Promise<string> {
    if (!value.startsWith(SEALED)) return value
    if (!this.opts.secrets) throw new InterfaceError(() => ui('Nothing was given to open sealed values with'))
    return this.opts.secrets.open(value.slice(SEALED.length))
  }

  /**
   * The values of `env` or `headers` as they are used; one that cannot be read here fails the server,
   * saying what to do. Every name stays a key, whatever it is (`Object.fromEntries`).
   */
  private async openAll(values: Record<string, string>): Promise<Record<string, string>> {
    const opened: [string, string][] = []
    for (const [key, value] of Object.entries(values)) {
      try {
        opened.push([key, await this.openValue(value)])
      } catch {
        throw new InterfaceError(() => ui('The value of "{0}" was saved on another computer or by another Windows user and cannot be read here. Enter it again on the MCP tab of the Plugins page.', key))
      }
    }
    return Object.fromEntries(opened)
  }

  /** Drops every connection and connects again from the saved file. */
  async reconnect(): Promise<void> {
    await this.init()
  }

  status(): McpServerStatus[] {
    return [...this.servers.values()].map((c) => ({
      name: c.name,
      transport: c.config.command ? 'stdio' : 'http',
      state: c.state,
      ...(c.error ? { error: c.error() } : {}),
      tools: [...c.toolNames],
      ...(c.state === 'connected' && c.startedMs !== undefined ? { startedMs: c.startedMs } : {}),
      ...(c.state === 'connected' && c.toolTokens !== undefined ? { toolTokens: c.toolTokens } : {}),
      setup: setupOf(c.config)
    }))
  }

  /** Resolves when every connection attempt of the current load has finished. */
  async settled(): Promise<void> {
    await Promise.allSettled(this.pending)
  }

  async dispose(): Promise<void> {
    this.closed = true
    clearTimeout(this.again)
    this.generation++
    await this.closeAll()
  }

  private async apply(config: McpConfig): Promise<void> {
    // The file can have been waited for until after the app was done with its servers.
    if (this.closed) return
    const generation = ++this.generation
    // Even a removed server can have an old grant. Revoke it in the set held by any running turn.
    for (const grants of this.opts.sessionGrants?.values() ?? []) {
      for (const grant of grants) if (grant.startsWith('mcp__')) grants.delete(grant)
    }
    await this.closeAll()
    this.pending = []
    for (const [name, serverConfig] of Object.entries(config.mcpServers)) {
      const conn: Connection = {
        name,
        config: serverConfig,
        state: serverConfig.disabled ? 'disabled' : 'connecting',
        toolNames: [],
        removeTools: []
      }
      this.servers.set(name, conn)
      if (!serverConfig.disabled) this.pending.push(this.connect(conn, generation))
    }
  }

  /**
   * Closes one server, if it is there, and starts it again from `config`, or leaves it out where
   * there is none. The other servers are not touched: their connections and their tools stay. The
   * new connection takes the old one's place in the list.
   */
  private async applyOne(name: string, config: McpServerConfig | undefined): Promise<void> {
    if (this.closed) return
    this.revokeGrants(name)
    const old = this.servers.get(name)
    if (!config) {
      this.servers.delete(name)
      if (old) await this.close(old).catch(() => {})
      return
    }
    const conn: Connection = {
      name,
      config,
      state: config.disabled ? 'disabled' : 'connecting',
      toolNames: [],
      removeTools: []
    }
    // In place first, so that the old connection is no longer the server's while it is closed.
    this.servers.set(name, conn)
    if (old) await this.close(old).catch(() => {})
    if (!config.disabled) this.pending.push(this.connect(conn, this.generation))
  }

  /**
   * Takes back what the person allowed for good of one server's tools, in every conversation, as
   * applying the whole file does for all of them. By the prefix of the names: where two servers'
   * names come out alike, the other one's are taken back too, which only means asking again.
   */
  private revokeGrants(name: string): void {
    const prefix = mcpToolName(name, '')
    for (const grants of this.opts.sessionGrants?.values() ?? []) {
      for (const grant of grants) if (grant.startsWith(prefix)) grants.delete(grant)
    }
  }

  /** Puts the servers in the order of the file again. */
  private reorder(names: string[]): void {
    const ordered = new Map<string, Connection>()
    for (const name of names) {
      const conn = this.servers.get(name)
      if (conn) ordered.set(name, conn)
    }
    for (const [name, conn] of this.servers) if (!ordered.has(name)) ordered.set(name, conn)
    this.servers = ordered
  }

  private async closeAll(): Promise<void> {
    const old = [...this.servers.values()]
    this.servers = new Map()
    await Promise.allSettled(old.map((conn) => this.close(conn)))
  }

  private async close(conn: Connection): Promise<void> {
    for (const remove of conn.removeTools.splice(0)) remove()
    conn.toolNames = []
    const client = conn.client
    conn.client = undefined
    await client?.close()
  }

  /** Connects one server and registers its tools. Never rejects: failures land in the status. */
  private async connect(conn: Connection, generation: number): Promise<void> {
    // Given up on when the whole file is applied again, and when this one server is started again or taken out.
    const live = (): boolean => generation === this.generation && this.servers.get(conn.name) === conn
    const began = Date.now()
    const stderr = new OutputTail(STDERR_TAIL_CHARS)
    const withStderr = (message: () => string): (() => string) => {
      const tail = stderr.text()
      return tail ? () => `${message()}\n${tail}` : message
    }
    let client: Client | undefined
    try {
      client = await this.open(conn.config, stderr)
      if (!live()) return void (await client.close())
      conn.client = client
      const connected = client
      client.onclose = () => {
        // Fired when the server exits or the network drops, not when we close it ourselves.
        if (conn.client !== connected) return
        conn.state = 'error'
        conn.error = withStderr(() => ui('Connection closed'))
        void this.close(conn).catch(() => {})
      }

      // None is offered to a model before the list is whole: one that is given up on leaves none behind.
      const listed = await listTools(client, live, this.opts.listTimeoutMs ?? LIST_TIMEOUT_MS)
      if (!listed) return void (await this.close(conn))
      const skipped: string[] = []
      let tokens = 0
      for (const tool of listed) {
        const name = mcpToolName(conn.name, tool.name)
        const description = cutAt(tool.description || `Tool "${tool.name}" of the MCP server "${conn.name}".`, MAX_DESCRIPTION_CHARS)
        try {
          conn.removeTools.push(
            this.opts.tools.register(
              {
                name,
                description,
                parameters: tool.inputSchema as Record<string, unknown>,
                // Servers describe their own tools, so none of them is trusted to skip the prompt.
                needsPermission: true,
                run: async (args, ctx) =>
                  formatMcpResult(
                    await connected.callTool({ name: tool.name, arguments: args }, undefined, {
                      signal: ctx.signal,
                      timeout: CALL_TIMEOUT_MS,
                      resetTimeoutOnProgress: true
                    })
                  )
              },
              `mcp:${conn.name}`
            )
          )
          conn.toolNames.push(name)
          // What goes with every request: the name, the description and the parameters, as registered.
          tokens += estimateTokens(name) + estimateTokens(description) + estimateTokens(JSON.stringify(tool.inputSchema ?? {}))
        } catch (err) {
          skipped.push(`${tool.name} (${describe(err)})`)
        }
      }

      conn.state = 'connected'
      conn.startedMs = Date.now() - began
      conn.toolTokens = tokens
      conn.error = skipped.length ? () => ui('Skipped tools: {0}', skipped.join('; ')) : undefined
    } catch (err) {
      if (!live()) return
      conn.state = 'error'
      conn.error = withStderr(statusError(err))
      await this.close(conn).catch(() => {})
      if (client && conn.client !== client) await client.close().catch(() => {})
    }
  }

  private async open(config: McpServerConfig, stderr: OutputTail): Promise<Client> {
    const attempt = async (transport: Transport): Promise<Client> => {
      const client = new Client(this.opts.clientInfo)
      try {
        await client.connect(transport, { timeout: CONNECT_TIMEOUT_MS })
        return client
      } catch (err) {
        await client.close().catch(() => {})
        throw err
      }
    }

    if (config.command) {
      // An explicit env replaces the default one in the SDK, which would drop PATH. A git that the
      // server starts is given one of the settings of the app's own git (`withGitSetting`).
      const env = withGitSetting({ ...PATH_ONLY, ...getDefaultEnvironment(), ...(config.env ? await this.openAll(config.env) : {}) })
      // Looked up in PATH here: by name alone, a program of that name in `cwd` would be started
      // instead. For the same reason one that PATH does not have is not started (program-path.ts).
      // One that names a folder is the person's own choice of a program, and is read from `cwd`.
      const command = onPath(inFull(config.command, config.cwd), searchPathOf(env), process.env.PATHEXT)
      if (command === null) {
        const program = config.command
        throw new InterfaceError(() => notInPath(program))
      }
      const transport = new StdioClientTransport({
        command,
        args: config.args,
        env,
        cwd: config.cwd,
        stderr: 'pipe'
      })
      // What the server prints before dying is usually the only clue to why it failed.
      ;(transport.stderr as Readable | null)?.on('data', (chunk: Buffer) => stderr.push(chunk))
      return attempt(transport)
    }

    // Headers mostly carry a token, which plain http would hand to every network on the way.
    if (config.headers && Object.keys(config.headers).length > 0 && !sendsKeySafely(config.url as string)) throw new InterfaceError(() => ui(HEADERS_NEED_HTTPS))
    const url = new URL(config.url as string)
    const requestInit = config.headers ? { headers: await this.openAll(config.headers) } : undefined
    if (config.type === 'sse') return attempt(new SSEClientTransport(url, { requestInit }))
    try {
      return await attempt(new StreamableHTTPClientTransport(url, { requestInit }))
    } catch (err) {
      // Older servers only speak the SSE transport; report the first error if that fails too.
      return attempt(new SSEClientTransport(url, { requestInit })).catch(() => {
        throw err
      })
    }
  }
}
