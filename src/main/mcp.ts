// MCP client: connects to the Model Context Protocol servers listed in mcp.json
// and offers their tools to the model. Servers run as separate processes (or
// remote services), so unlike plugins they need no trust in this process.
// Nothing in this file depends on Electron.

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { FetchLike, Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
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
import { jsonPlace } from './json-place.ts'
import { PATH_ONLY, inFull, onPath, searchPathOf } from './program-path.ts'
import { keyStaysWith, sendsKeySafely } from '../shared/key-address.ts'
import { cutAt } from '../shared/well-formed.ts'
import { isReservedToolName } from '../shared/connectors.ts'
import type { ToolGate, ToolRegistry } from './tools.ts'

/** Generous, because `npx` may download the server on first use. */
const CONNECT_TIMEOUT_MS = 60_000
const CALL_TIMEOUT_MS = 120_000
/** For the one call the app makes of its own before the tools of one of its own servers are offered (`FixedServer.ready`): the person waits for it. */
const READY_TIMEOUT_MS = 30_000
/** How long the whole list of a server's tools may take, however many pages it comes in. */
const LIST_TIMEOUT_MS = 120_000
/** As many pages as that list may have, and as many tools: far more than any model can be offered. */
export const MAX_TOOL_PAGES = 100
export const MAX_TOOLS = 1000
const MAX_DESCRIPTION_CHARS = 2000
/**
 * How much of every request the tools of MCP servers may take, by the guess the page shows
 * (`estimateTokens`): one tool, the tools of one server, and those of all servers together. A
 * tool goes out with every request, with its name, its description and its parameters, and only
 * the server says how long the parameters are. One whose parameters are megabytes long, by
 * mistake or on purpose, would have every request fail at the service, or cost what that much
 * costs there, for as long as the server is listed. The limits are far above what tools need,
 * which is some hundreds of tokens each as a rule. What is past them is not offered to the model,
 * and the server's row says so.
 */
export const MAX_TOOL_TOKENS = 16_000
export const MAX_SERVER_TOOL_TOKENS = 128_000
export const MAX_ALL_TOOL_TOKENS = 256_000
/** As much as is said of the tools that are left out. Their names are the server's to choose, as long as it likes and as many. */
const MAX_NAME_CHARS = 80
const MAX_NAMES_CHARS = 600
/** Names in a row, up to that length. */
function inShort(names: readonly string[], between: string): string {
  const all = names.join(between)
  return all.length > MAX_NAMES_CHARS ? `${cutAt(all, MAX_NAMES_CHARS)}…` : all
}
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
 * How that text writes what is in such a field in another way than mcp.json takes it: a value that
 * is no string, or a field that is in another place than a server's entry, or misspelt. The app
 * cannot use it, and it is not sealed on disk. It keeps no value: nothing is saved while it is
 * still there.
 */
const hidden = (): string => ui('<已隐藏>')
/** Every way that is written, whichever language the page was in when the text was read (a test holds it to the copy). */
export const HIDDEN_FORMS: ReadonlySet<string> = new Set(['<已隐藏>', '<已隱藏>', '<hidden>'])
/**
 * The one name no server can have: as a key of an object it changes what the object inherits
 * instead of naming an entry, and the server would be lost on its way to the file.
 */
const NOT_A_NAME = '__proto__'
const notAName = (): string => ui('服务器不能叫 __proto__。')
/** Why a header saved for a server is not sent where its address leads now. */
const movedHeader = (key: string): string => ui('网址换到了别的地方，已保存的请求头“{0}”不会发过去，请重新填写。', key)

export const EMPTY_MCP_CONFIG = '{\n  "mcpServers": {}\n}\n'

/**
 * Why a text is no JSON, in the app's own words: where it goes wrong, and nothing of it. What
 * `JSON.parse` says quotes the text around that place (json-place.ts), which in a file written by
 * hand can be a token as it was typed. So nothing `JSON.parse` says is passed on, to the page or
 * to a log. No place is named where none is found, which is where this and `JSON.parse` disagree.
 */
function notJson(text: string): InterfaceError {
  const place = jsonPlace(text)
  return new InterfaceError(() => (place ? ui('JSON 格式无效：第 {0} 行第 {1} 列附近有错。', place.line, place.column) : ui('JSON 格式无效。')))
}

/**
 * Why nothing is changed in an mcp.json that is no JSON: none of it is shown (`readConfigText`),
 * so the person has not seen what a change would write over, and what cannot be parsed cannot
 * have one server of it changed either.
 */
const notJsonNow = (): string => ui('mcp.json 现在不是有效的 JSON，没有改动。请先用别的编辑器把它改好。')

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
  } catch {
    throw notJson(text)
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

/** A field that holds secrets: as a server has it, and as a hand may write it instead. */
const SECRET_FIELD = /^(?:env|environment|headers?)$/i
/** Whether the text of mcp.json names such a field anywhere, one written twice among them, of which only the last is parsed. `\u` can stand for any letter. */
const NAMES_SECRETS = /env|header|\\u/i
/** A value with nothing in it has nothing to hide. */
const isEmpty = (value: unknown): boolean => value === null || value === '' || (typeof value === 'object' && Object.keys(value as object).length === 0)

/**
 * The value of a field as the page may see it. The names in a field that holds secrets stay, so
 * that the person can tell what there is, and its values go: a string in its place (`inPlace`, in
 * `env` or `headers` of a server) is written as the placeholder that keeps it, and everything
 * else, which the app cannot use as it is, as `hidden`.
 */
function fieldForPage(key: string, value: unknown, inPlace = false): unknown {
  if (!SECRET_FIELD.test(key)) return restForPage(value)
  if (!isRecord(value)) return isEmpty(value) ? value : hidden()
  return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, typeof one === 'string' && inPlace ? kept() : isEmpty(one) ? one : hidden()]))
}

/** What is no server's entry, with nothing in it that is in its place. */
function restForPage(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(restForPage)
  return isRecord(node) ? Object.fromEntries(Object.entries(node).map(([key, value]) => [key, fieldForPage(key, value)])) : node
}

/** A parsed mcp.json as the page may see it: with no value of a field that holds secrets, wherever it is written and however. */
function forPage(raw: unknown): unknown {
  if (!isRecord(raw) || !isRecord(raw.mcpServers)) return restForPage(raw)
  const servers = Object.entries(raw.mcpServers).map(([name, entry]): [string, unknown] => [
    name,
    isRecord(entry) ? Object.fromEntries(Object.entries(entry).map(([key, value]) => [key, fieldForPage(key, value, key === 'env' || key === 'headers')])) : restForPage(entry)
  ])
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, key === 'mcpServers' ? Object.fromEntries(servers) : fieldForPage(key, value)]))
}

/** Where `hidden` still stands in a text from the page, as the names on the way there; null where it does not. */
function hiddenAt(node: unknown, at: readonly string[] = []): string | null {
  if (typeof node !== 'object' || node === null) return null
  const left = (value: unknown): boolean => typeof value === 'string' && HIDDEN_FORMS.has(value)
  // What servers are called says nothing of what is in them.
  const servers = at.length === 1 && at[0] === 'mcpServers'
  for (const [key, value] of Object.entries(node)) {
    const here = [...at, key]
    if (!servers && SECRET_FIELD.test(key)) {
      if (left(value)) return here.join('.')
      const name = isRecord(value) ? Object.keys(value).find((one) => left(value[one])) : undefined
      if (name !== undefined) return [...here, name].join('.')
      continue
    }
    const found = hiddenAt(value, here)
    if (found !== null) return found
  }
  return null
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
  } catch {
    throw notJson(text)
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
      if (typeof value === 'string' && (KEPT_FORMS.has(value) || HIDDEN_FORMS.has(value))) {
        return () => ui('“{0}”写着 {1}：这是“直接编辑 mcp.json”里代替值的占位符，不是真正的值。请换成真正的值。', key, value)
      }
    }
  }
  return undefined
}

/**
 * A server that is in no file: one of the app's own, behind a connector (connectors.ts). The code
 * gives its address, and every request to it is made through `fetch`, which is where its token is
 * added once the address was looked at. So no token of it is in a configuration here, nor in what
 * `status()` says, nor in anything a transport is made with.
 */
export interface FixedServer {
  /** The whole address. It is reached by the streamable HTTP transport only, and nothing is tried a second time. */
  url: string
  fetch: FetchLike
  /** What the person is told of a failure: the app's own words, none of the server's. */
  said(err: unknown): () => string
  /** The same for the model, where a call fails on the way to the server or back. */
  saidToModel(err: unknown): string
  /** Whether nothing more is sent to it. Looked at where something failed: the connection ends then. */
  over(): boolean
  /** Takes out of a text what must not leave this process, should the server ever say it back. */
  clean(text: string): string
  /**
   * Given with a server whose calls change something: what the model is told where the person
   * stopped a call that was under way. The request may have arrived by then, so it is not said to
   * be cancelled. Left out, a call that was stopped is told as that.
   */
  stopped?: string
  /**
   * Awaited once the list of tools is whole, and before any tool is offered to a model. It may call
   * the server's tools. Where it rejects, none is offered and the connection is closed.
   */
  ready?(call: (tool: string, args: Record<string, unknown>) => Promise<string>): Promise<void>
  /**
   * The name of another of the app's own servers that this one goes with: the connection a
   * connector writes through goes with the one it reads through. It is connected only while that
   * one is, and when that one ends, however it ends, this one ends with it and its tools are taken
   * back in the same step.
   */
  needs?: string
  /**
   * Which of the tools the server lists are offered, and how. A tool that is not among `names` is
   * not registered and takes no room. Left out, every tool is offered as the server lists it.
   */
  offers?: {
    names: readonly string[]
    /**
     * How one of them is offered: with which parameters, what the app says of it in front of the
     * server's own description, and what every call of it is held to. Null where it is not offered
     * because the server lists it otherwise than the app knows it.
     */
    tool(name: string, schema: unknown): { parameters: Record<string, unknown>; note: string; gate: ToolGate } | null
    /** What is said where some of `names` are not offered. */
    missing(names: string[]): () => string
  }
}

/**
 * How it stands with one of the app's own servers: what `status()` says of the others, but for
 * what is in mcp.json. What went wrong is given as it is said, in whichever language it is asked in.
 */
export type FixedStatus = Pick<McpServerStatus, 'state' | 'tools' | 'startedMs' | 'toolTokens'> & { error?: () => string }

/** For the app's own servers: a stream that ends is not opened again by itself. */
const NO_RECONNECTION = { maxReconnectionDelay: 30_000, initialReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1.5, maxRetries: 0 }

/** Whether the tools of a server of this name would go by names that are kept for the app's own (`isReservedToolName`). */
const takesKeptNames = (name: string): boolean => isReservedToolName(mcpToolName(name, ''))

const sameNames = (other: string): string =>
  ui('MCP 页里有一个叫“{0}”的服务器，它的工具会和这个连接器的工具同名，所以连接器没有连接。请在 MCP 页给那个服务器改名或把它删掉，然后再连一次。', other)

interface Connection {
  name: string
  config: McpServerConfig
  /** One of the app's own servers (`setFixed`): it is in no file, and it is opened and spoken of in its own way. */
  fixed?: FixedServer
  state: McpServerStatus['state']
  error?: () => string
  client?: Client
  toolNames: string[]
  removeTools: (() => void)[]
  /** Of one of the app's own, once its list is whole: the names of the tools the server lists, offered to a model or not (`callFixed`). */
  listed?: ReadonlySet<string>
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
  /** The app's own servers (`setFixed`), by name. Reading mcp.json again leaves them as they are, and `status()` does not list them. */
  private fixed = new Map<string, Connection>()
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
    if (found.kind !== 'there') return EMPTY_MCP_CONFIG
    const text = found.bytes.toString('utf8')
    // Some editors put a mark in front of the text, which is no JSON (the app's other files are read without it as well, json-file.ts).
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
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
   * Nor does the page see what stands in such a field in a way that mcp.json does not take, as a
   * hand wrote it: it is not sealed on disk, and is written as `hidden` (`forPage`).
   *
   * Null where the file is no JSON. What cannot be parsed cannot have its values taken out, and a
   * file that somebody wrote by hand holds tokens as they were typed: so nothing of it is given,
   * and it is put right in another program. The page asks again meanwhile, and each time the file
   * is read anew, so that it takes effect once it is right without the app being started again.
   */
  async readConfigText(): Promise<string | null> {
    const text = await this.readFileText()
    // It can be read after all, or was no configuration when it was last read: its servers do not wait until the app is started again.
    if (this.again !== undefined || this.lastLoadError) await this.init().catch(() => {})
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      // A file with nothing in it has nothing to keep from the page, and can be written over.
      if (!text.trim()) return text
      // Gone wrong since it was last read: that is said from now on (`loadError`), until it is found put right.
      if (!this.lastLoadError) await this.init().catch(() => {})
      return null
    }
    // As it was written where no such field is named in it, and as it is parsed otherwise.
    if (!NAMES_SECRETS.test(text)) return text
    return `${JSON.stringify(forPage(raw), null, 2)}\n`
  }

  /**
   * Validates and saves new configuration text, its secrets sealed, then reconnects every server. A
   * value written as the placeholder takes the value saved at the same place (server, field, name)
   * before; where none was, nothing is saved. Nor where it is a header and the server's address
   * now leads elsewhere (`keyStaysWith`): the token was that place's. Nor where something that was
   * hidden, as mcp.json does not take it that way (`hidden`), was not put right.
   */
  async saveConfigText(text: string): Promise<void> {
    if (typeof text !== 'string') throw new Error('The text of mcp.json is a string.')
    let left: string | null = null
    try {
      left = hiddenAt(JSON.parse(text))
    } catch {
      // No JSON: said by the check below, with its place.
    }
    if (left !== null) throw new InterfaceError(() => ui('“{0}”还写着 {1}，没有保存。请换成真正的值，要写成一段带引号的文字。', left, hidden()))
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
        // Whatever the page showed when it was opened, the file is no JSON now, and none of it is
        // shown as it is (`readConfigText`): this would write over what the person has not seen.
        // Only a file with nothing in it is written over.
        if (before.trim()) throw new InterfaceError(notJsonNow)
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
      // One with nothing in it can be written anew where the whole file is edited, which is what the other sentence says.
      if (text.trim()) throw new InterfaceError(notJsonNow)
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

  /**
   * Starts one of the app's own servers in place of the one of that name, or takes that one out
   * (`undefined`). Resolves when the attempt has ended: `fixedStatus` then says how it stands.
   * Never rejects for what the server does.
   */
  async setFixed(name: string, server: FixedServer | undefined): Promise<void> {
    named(name)
    if (this.closed) return
    this.revokeGrants(name)
    const old = this.fixed.get(name)
    if (!server) {
      this.fixed.delete(name)
      if (old) await this.close(old).catch(() => {})
      return
    }
    const conn: Connection = { name, config: {}, fixed: server, state: 'connecting', toolNames: [], removeTools: [] }
    // In place first, so that the old connection is no longer the server's while it is closed.
    this.fixed.set(name, conn)
    if (old) await this.close(old).catch(() => {})
    await this.connect(conn, this.generation)
  }

  /** How it stands with one of the app's own servers. Undefined where there is none of that name. */
  fixedStatus(name: string): FixedStatus | undefined {
    const c = this.fixed.get(name)
    if (!c) return undefined
    return {
      state: c.state,
      ...(c.error ? { error: c.error } : {}),
      tools: [...c.toolNames],
      ...(c.state === 'connected' && c.startedMs !== undefined ? { startedMs: c.startedMs } : {}),
      ...(c.state === 'connected' && c.toolTokens !== undefined ? { toolTokens: c.toolTokens } : {})
    }
  }

  /**
   * Calls a tool of one of the app's own servers for the app itself: what it answers goes to
   * whoever asked here, and to no model. Only while that server is connected, and only a tool the
   * server lists, as a model could only call that. What must not leave this process is taken out
   * of the answer. Rejects where the call was not made, failed on the way, or the tool reported an
   * error; where the server's token was refused, the connection ends with it.
   */
  async callFixed(name: string, tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const conn = this.fixed.get(name)
    const fixed = conn?.fixed
    const client = conn?.client
    if (!conn || !fixed || !client || conn.state !== 'connected') throw new Error('The server is not connected.')
    if (!conn.listed?.has(tool)) throw new Error('The server lists no such tool.')
    const result = await client.callTool({ name: tool, arguments: args }, undefined, { timeout: READY_TIMEOUT_MS, ...(signal ? { signal } : {}) }).catch((err: unknown) => {
      if (fixed.over()) this.endFixed(conn, fixed.said(err))
      throw err
    })
    return fixed.clean(formatMcpResult(result))
  }

  /**
   * The server of mcp.json whose tools would go by the same names as those of one of the app's own
   * (`mcp__name__`, compared without regard to capitals: two sets of tools that differ in those
   * alone are one too many). Whether that server is on or off, and whichever was there first: it
   * is the person's own and stays as it was, and the app's own gives way.
   */
  private sameNamesInFile(name: string): string | undefined {
    // Names that are kept for the app's own are the other way round: a server of mcp.json that
    // would take them is not connected (`connect`), so there is nothing here to give way to.
    if (takesKeptNames(name)) return undefined
    const prefix = mcpToolName(name, '').toLowerCase()
    for (const other of this.servers.keys()) if (mcpToolName(other, '').toLowerCase() === prefix) return other
    return undefined
  }

  /** Ends those of the app's own servers whose names a server of mcp.json has, as the file stands now. One that is still being connected looks for itself (`connect`). */
  private fixedGiveWay(): void {
    for (const conn of this.fixed.values()) {
      if (conn.state !== 'connected') continue
      const other = this.sameNamesInFile(conn.name)
      if (other !== undefined) this.endFixed(conn, () => sameNames(other))
    }
  }

  /** Ends one of the app's own servers, with what is said of it: its tools are taken back at once, then it is closed. */
  private endFixed(conn: Connection, why: () => string): void {
    if (this.fixed.get(conn.name) !== conn) return
    conn.state = 'error'
    conn.error = why
    void this.close(conn).catch(() => {})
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
    const fixed = [...this.fixed.values()]
    this.fixed = new Map()
    await Promise.allSettled(fixed.map((conn) => this.close(conn)))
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
    const begun: Connection[] = []
    for (const [name, serverConfig] of Object.entries(config.mcpServers)) {
      const conn: Connection = {
        name,
        config: serverConfig,
        state: serverConfig.disabled ? 'disabled' : 'connecting',
        toolNames: [],
        removeTools: []
      }
      this.servers.set(name, conn)
      if (!serverConfig.disabled) begun.push(conn)
    }
    // Before any server of the file begins: one of the app's own whose names the file has now gives way.
    this.fixedGiveWay()
    for (const conn of begun) this.pending.push(this.connect(conn, generation))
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
    this.fixedGiveWay()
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
    conn.listed = undefined
    // Those of the app's own that go with this one end with it, before anything is waited for.
    if (conn.fixed) this.endThoseThatNeed(conn.name)
    const client = conn.client
    conn.client = undefined
    await client?.close()
  }

  /** Whether the server that one of the app's own goes with (`FixedServer.needs`) is connected just now. */
  private neededIsThere(fixed: FixedServer): boolean {
    return fixed.needs === undefined || this.fixed.get(fixed.needs)?.state === 'connected'
  }

  /** Ends the app's own servers that go with the one of this name, which is ending or being put in place anew. */
  private endThoseThatNeed(name: string): void {
    for (const other of [...this.fixed.values()]) {
      if (other.fixed?.needs !== name || (other.state !== 'connected' && other.state !== 'connecting')) continue
      this.endFixed(other, () => ui('读取的连接断开了，写入的连接也一起关掉了。'))
    }
  }

  /** What the tools of the other servers take of every request, as far as they are offered just now. */
  private toolTokensBeside(conn: Connection): number {
    let tokens = 0
    for (const other of [...this.servers.values(), ...this.fixed.values()]) if (other !== conn && other.state === 'connected') tokens += other.toolTokens ?? 0
    return tokens
  }

  /** Connects one server and registers its tools. Never rejects: failures land in the status. */
  private async connect(conn: Connection, generation: number): Promise<void> {
    // Given up on when the whole file is applied again, and when this one server is started again or taken out.
    // One of the app's own is given up on only when it is started again or taken out, or the app is done: reading the file again leaves it.
    const live = (): boolean => (conn.fixed ? !this.closed && this.fixed.get(conn.name) === conn : generation === this.generation && this.servers.get(conn.name) === conn)
    const fixed = conn.fixed
    const began = Date.now()
    const stderr = new OutputTail(STDERR_TAIL_CHARS)
    const withStderr = (message: () => string): (() => string) => {
      const tail = stderr.text()
      return tail ? () => `${message()}\n${tail}` : message
    }
    let client: Client | undefined
    try {
      if (fixed) {
        const other = this.sameNamesInFile(conn.name)
        if (other !== undefined) throw new InterfaceError(() => sameNames(other))
        if (!this.neededIsThere(fixed)) throw new InterfaceError(() => ui('读取的连接没有连上，所以写入的连接也没有连。'))
      } else if (takesKeptNames(conn.name)) {
        // Nothing of it is started and nothing is sent: the names its tools would get are the app's own to give.
        throw new InterfaceError(() => ui('“{0}”这个名字留给了 GitHub 连接器的写入工具，所以这个服务器没有连接。请给它改个名字。', conn.name))
      }
      client = await this.open(conn.config, stderr, fixed)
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
      if (fixed) {
        // A stream that fails says so here. Where nothing more is sent after it (`over`), the connection ends with it.
        client.onerror = (err) => {
          if (conn.client === connected && fixed.over()) this.endFixed(conn, fixed.said(err))
        }
      }

      // None is offered to a model before the list is whole: one that is given up on leaves none behind.
      const listed = await listTools(client, live, this.opts.listTimeoutMs ?? LIST_TIMEOUT_MS)
      if (!listed) return void (await this.close(conn))
      if (fixed) {
        // What the connector does first (it asks whose token this is, and writes the token down) can
        // still end it: so no tool is offered before that is done. The call is the app's own; what
        // it answers goes to nobody but the connector.
        await fixed.ready?.(async (tool, args) => {
          // Only what the server listed is called, as a model could only call that.
          if (!listed.some((one) => one.name === tool)) throw new Error('The server lists no such tool.')
          return fixed.clean(formatMcpResult(await connected.callTool({ name: tool, arguments: args }, undefined, { timeout: READY_TIMEOUT_MS })))
        })
        if (!live() || conn.client !== connected) return void (await this.close(conn))
        // Looked at again: mcp.json may have been read, or changed, meanwhile.
        const other = this.sameNamesInFile(conn.name)
        if (other !== undefined) throw new InterfaceError(() => sameNames(other))
        // And the one it goes with may have ended meanwhile. Nothing is waited for from here to
        // where its tools are registered, so none is offered without that one.
        if (conn.state !== 'connecting' || !this.neededIsThere(fixed)) throw new InterfaceError(() => ui('读取的连接断开了，写入的连接也一起关掉了。'))
        conn.listed = new Set(listed.map((one) => one.name))
      }
      const offers = fixed?.offers
      const skipped: string[] = []
      /** The tools that are too large by themselves. */
      const tooLarge: string[] = []
      /** How many are left out because all of them together would be too much, and of what. */
      let left = 0
      let full: 'server' | 'all' | undefined
      // What the tools of the other servers take just now. Nothing is waited for from here to where this server's own are counted with them.
      const others = this.toolTokensBeside(conn)
      let tokens = 0
      for (const tool of listed) {
        // Of a server that offers only some of its tools, the others are passed over as if they were not listed.
        if (offers && !offers.names.includes(tool.name)) continue
        if (full) {
          left++
          continue
        }
        const offered = offers?.tool(tool.name, tool.inputSchema)
        // Listed otherwise than the app knows it: not offered, and said below with those that are missing.
        if (offered === null) continue
        const name = mcpToolName(conn.name, tool.name)
        const told = tool.description || `Tool "${tool.name}" of the MCP server "${conn.name}".`
        // Of one of the app's own, what must not leave this process is taken out of a description, should the server ever say it back there.
        // What the app says of a tool itself stands in front, where it is not cut off.
        const description = cutAt(fixed ? `${offered ? `${offered.note}\n\n` : ''}${fixed.clean(told)}` : told, MAX_DESCRIPTION_CHARS)
        const schema = offered ? offered.parameters : (tool.inputSchema as Record<string, unknown>)
        const parameters = JSON.stringify(schema ?? {})
        // And a tool that says it back in its name or in its parameters, which go to the model as they are, is not offered at all.
        if (fixed && fixed.clean(`${tool.name}\n${parameters}`) !== `${tool.name}\n${parameters}`) {
          skipped.push(cutAt(fixed.clean(tool.name), MAX_NAME_CHARS))
          continue
        }
        // What goes with every request: the name, the description and the parameters, as registered. The
        // guess is a quarter of the length at least, so what is longer than four times the limit is past it uncounted.
        const size = parameters.length > MAX_TOOL_TOKENS * 4 ? Infinity : estimateTokens(name) + estimateTokens(description) + estimateTokens(parameters)
        if (size > MAX_TOOL_TOKENS) {
          tooLarge.push(cutAt(tool.name, MAX_NAME_CHARS))
          continue
        }
        // From the first that does not fit, none is offered: which ones a model gets does not depend on how large the later ones happen to be.
        if (tokens + size > MAX_SERVER_TOOL_TOKENS) full = 'server'
        else if (others + tokens + size > MAX_ALL_TOOL_TOKENS) full = 'all'
        if (full) {
          left++
          continue
        }
        try {
          conn.removeTools.push(
            this.opts.tools.register(
              {
                name,
                description,
                parameters: schema,
                // Servers describe their own tools, so none of them is trusted to skip the prompt.
                needsPermission: true,
                run: async (args, ctx) => {
                  // Of one of the app's own, stopped before anything was sent: nothing is on its way, and that is what is said.
                  if (fixed && ctx.signal.aborted) throw new Error('Cancelled by user')
                  const call = connected.callTool({ name: tool.name, arguments: args }, undefined, {
                    signal: ctx.signal,
                    timeout: CALL_TIMEOUT_MS,
                    resetTimeoutOnProgress: true
                  })
                  if (!fixed) return formatMcpResult(await call)
                  // Of one of the app's own, a call that fails on the way is told in the app's words, and
                  // where its token was refused the connection ends with it.
                  const result = await call.catch((err: unknown) => {
                    // Stopped by the person: that is said, and nothing of what came back at that moment.
                    // Of a server whose calls change something it is said as what it is: the request
                    // was on its way, and may have arrived.
                    if (ctx.signal.aborted) throw new Error(fixed.stopped ?? 'Cancelled by user')
                    const told = fixed.saidToModel(err)
                    if (fixed.over()) this.endFixed(conn, fixed.said(err))
                    throw new Error(told)
                  })
                  // What the tool itself answers goes to the model as it is, an error it reports too: only
                  // what must not leave is taken out, should the server ever say it back.
                  try {
                    return fixed.clean(formatMcpResult(result))
                  } catch (err) {
                    throw new Error(fixed.clean(describe(err)))
                  }
                }
              },
              `mcp:${conn.name}`,
              undefined,
              offered?.gate
            )
          )
          conn.toolNames.push(name)
          tokens += size
        } catch (err) {
          skipped.push(`${cutAt(tool.name, MAX_NAME_CHARS)} (${describe(err)})`)
        }
      }

      conn.state = 'connected'
      conn.startedMs = Date.now() - began
      conn.toolTokens = tokens
      const notes: (() => string)[] = []
      if (skipped.length) notes.push(() => ui('Skipped tools: {0}', inShort(skipped, '; ')))
      if (offers) {
        const missing = offers.names.filter((tool) => !conn.toolNames.includes(mcpToolName(conn.name, tool)))
        if (missing.length) notes.push(offers.missing(missing))
      }
      if (tooLarge.length) notes.push(() => ui('这些工具太大，没有提供给模型（说明和参数超过 {0} Token）：{1}', MAX_TOOL_TOKENS, inShort(tooLarge, ', ')))
      if (full === 'server') notes.push(() => ui('有 {0} 个工具没有提供给模型：这个服务器的工具加起来超过了 {1} Token。', left, MAX_SERVER_TOOL_TOKENS))
      if (full === 'all') notes.push(() => ui('有 {0} 个工具没有提供给模型：所有 MCP 服务器的工具加起来超过了 {1} Token。', left, MAX_ALL_TOOL_TOKENS))
      conn.error = notes.length ? () => (fixed ? fixed.clean(notes.map((note) => note()).join('\n')) : notes.map((note) => note()).join('\n')) : undefined
    } catch (err) {
      if (!live()) return
      conn.state = 'error'
      // Of one of the app's own: the app's words for what happened, and its own sentence where it has one.
      conn.error = conn.fixed ? (err instanceof InterfaceError ? err.describe : conn.fixed.said(err)) : withStderr(statusError(err))
      await this.close(conn).catch(() => {})
      if (client && conn.client !== client) await client.close().catch(() => {})
    }
  }

  private async open(config: McpServerConfig, stderr: OutputTail, fixed?: FixedServer): Promise<Client> {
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

    // One of the app's own: its address is the code's, every request goes through its own fetch, and
    // the older transport is not tried after a failure, which would be the same request sent again.
    if (fixed) return attempt(new StreamableHTTPClientTransport(new URL(fixed.url), { fetch: fixed.fetch, reconnectionOptions: NO_RECONNECTION }))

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
