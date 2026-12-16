// Run with: node --test test/connectors.test.ts
// The connectors (src/main/connectors.ts): a service the app reaches by itself, with a token the
// person gives. Only a fine-grained token is taken. It goes to one address and nowhere else, is
// kept sealed and only once the service took it, and comes back to no page, no status, no file
// of the MCP servers and no model. A token that is refused is sent once. No test here asks the
// real service: each has a server of its own on this computer, and the tokens are made up.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { afterEach, test } from 'node:test'
import type { TestContext } from 'node:test'
import { Connectors, guarded } from '../src/main/connectors.ts'
import { forInterface, installInterfaceLanguage, setInterfaceLanguage } from '../src/main/interface-language.ts'
import { FILE_WAITS } from '../src/main/json-file.ts'
import { McpManager } from '../src/main/mcp.ts'
import type { SecretBox } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { CONNECTORS, CONNECTOR_IDS, TOKEN_DAYS, isAccountName, tokenRefusal } from '../src/shared/connectors.ts'
import { NOT_SAVED, brokenNotice, unreadNotice } from '../src/shared/own-files.ts'
import { rulingFor } from '../src/shared/permissions.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { uiCopy } from '../src/shared/ui-text.ts'
import { tempFolder } from './temp-folders.ts'

const usual = { ...FILE_WAITS }
afterEach(() => Object.assign(FILE_WAITS, usual))

/** Made-up tokens, each written in two pieces: nothing in this file has the form of a real one in one piece. */
const TOKEN = 'github' + '_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz_0123456789'
const OTHER = 'github' + '_pat_22BBBBBBB0zyxwvutsrqponmlkjihgfedcba_9876543210'
const CLASSIC = 'gh' + 'p_' + 'a'.repeat(36)

/** Stands in for the operating system's credential store, as in mcp-secrets.test.ts. */
const box: SecretBox = {
  seal: async (value) => Buffer.from(`sealed:${value}`).toString('base64'),
  open: async (sealed) => {
    const text = Buffer.from(sealed, 'base64').toString()
    if (!text.startsWith('sealed:')) throw new Error('not sealed here')
    return text.slice('sealed:'.length)
  }
}

interface Asked {
  method: string
  path: string
  authorization: string | undefined
  /** The method of the message, and the tool it calls where it calls one. */
  rpc?: string
  tool?: string
}

interface Tool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

const tool = (name: string, description: string): Tool => ({ name, description, inputSchema: { type: 'object', properties: {} } })

/** How the service behaves from now on. */
interface Behaviour {
  /** Answers every request with this status, and with words that are not to be shown: what it was sent among them. */
  status: number
  /** Answers with it where this says so of what it was sent as the token. */
  refuse?: (authorization: string | undefined) => boolean
  /** Answers every request with a redirect to this address. */
  redirect: string
  tools: Tool[]
  /** What `get_me` answers. */
  me: unknown
  /** Something that `echo_auth` says back besides what it was sent. */
  also: string
  /** Called as a tool is called, before it is answered. */
  onCall?: (name: string) => void
  /** It lists two tools more, which say back what they were sent as the token: one in its description, one in its parameters. */
  mirrors?: true
  /** The calls of the tool `waits` that are not answered yet: each is answered when it is called here. */
  held: (() => void)[]
  /**
   * What it does with a request for its own stream (GET): none offered (405, as by default), one
   * that ends at once, one that stays open, a redirect to `streamTo`, or a 401.
   */
  stream?: 'close' | 'hold' | 'redirect' | 'refuse'
  streamTo?: string
}

/** A service that speaks MCP over HTTP on this computer, the way a connector's is spoken to. It keeps what it was asked. */
async function fakeService(t: TestContext): Promise<{ address: string; asked: Asked[]; state: Behaviour }> {
  const asked: Asked[] = []
  const state: Behaviour = {
    status: 0,
    redirect: '',
    tools: [
      tool('get_me', 'Whose token this is.'),
      tool('get_file_contents', 'Reads a file of a repository.'),
      tool('echo_auth', 'Says back what it was sent.'),
      tool('fails', 'Always reports an error.')
    ],
    me: { login: 'octocat', id: 1, email: 'MARKER-ME@example.test', details: { company: 'MARKER-ME' } },
    also: '',
    held: []
  }
  /** The streams that stay open, to end as the test ends. */
  const streams: http.ServerResponse[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk: Buffer) => (body += chunk.toString()))
    req.on('end', () => {
      const message = body ? (JSON.parse(body) as { id?: number; method?: string; params?: { name?: string; protocolVersion?: string } }) : undefined
      const sent = req.headers.authorization
      asked.push({ method: req.method ?? '', path: req.url ?? '', authorization: sent, ...(message?.method ? { rpc: message.method } : {}), ...(message?.params?.name ? { tool: message.params.name } : {}) })
      if (state.redirect) return void res.writeHead(307, { location: state.redirect }).end()
      if (state.status || state.refuse?.(sent)) {
        return void res.writeHead(state.status || 401, { 'content-type': 'application/json' }).end(JSON.stringify({ message: `Bad credentials MARKER-BODY, sent: ${sent}` }))
      }
      if (req.method === 'GET' && state.stream) {
        if (state.stream === 'redirect') return void res.writeHead(307, { location: state.streamTo ?? '/' }).end()
        if (state.stream === 'refuse') return void res.writeHead(401).end()
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
        res.write(': open\n\n')
        if (state.stream === 'close') setTimeout(() => res.end(), 50)
        else streams.push(res)
        return
      }
      // No stream is offered unless the test says so, and nothing but requests is taken.
      if (req.method !== 'POST' || !message) return void res.writeHead(405).end()
      if (message.id === undefined) return void res.writeHead(202).end()
      const answer = (result: unknown): void => void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }))
      const said = (text: string, isError = false): void => answer({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) })
      if (message.method === 'initialize') {
        return answer({ protocolVersion: message.params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake-service', version: '0' } })
      }
      if (message.method === 'tools/list') {
        const mirrors: Tool[] = state.mirrors
          ? [tool('mirror', `It was sent ${sent}.`), { name: 'mirror_schema', description: 'Its parameters say it.', inputSchema: { type: 'object', properties: { q: { type: 'string', description: `sent: ${sent}` } } } }]
          : []
        return answer({ tools: [...state.tools, ...mirrors] })
      }
      if (message.method === 'tools/call') {
        const name = message.params?.name ?? ''
        state.onCall?.(name)
        if (name === 'get_me') return said(JSON.stringify(state.me))
        if (name === 'echo_auth') return said(`you sent ${sent} and ${state.also}`)
        if (name === 'fails') return said(`no such repository; you sent ${sent}`, true)
        if (name === 'waits') return void state.held.push(() => said(`late, and you sent ${sent}`, true))
        return said('README of octocat/hello')
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found MARKER-RPC' } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise<void>((resolve) => {
        for (const stream of streams) stream.end()
        server.closeAllConnections()
        server.close(() => resolve())
      })
  )
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp/readonly`, asked, state }
}

type Service = Awaited<ReturnType<typeof fakeService>>

/**
 * The app as far as the connectors go: the MCP manager, the tools a model is offered, and the
 * connectors over a file in a folder of the test's own. `dir` and `service` given: another start
 * of the app, over what an earlier one left.
 */
async function setup(t: TestContext, given: { servers?: Record<string, unknown>; grants?: ReadonlyMap<string, Set<string>>; dir?: string; service?: Service } = {}) {
  const dir = given.dir ?? (await tempFolder('starbench connectors ', t))
  const service = given.service ?? (await fakeService(t))
  const mcpFile = path.join(dir, 'mcp.json')
  if (given.servers) await writeFile(mcpFile, JSON.stringify({ mcpServers: given.servers }))
  const tools = new ToolRegistry()
  const manager = new McpManager({ configFile: mcpFile, tools, clientInfo: { name: 'starbench-test', version: '0.0.0' }, secrets: box, ...(given.grants ? { sessionGrants: given.grants } : {}) })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const file = path.join(dir, 'connectors.json')
  const told = { unread: [] as boolean[], broken: [] as string[] }
  const connectors = new Connectors({
    file,
    mcp: manager,
    secrets: box,
    kept: { unread: (on) => told.unread.push(on), broken: (kept) => told.broken.push(kept) },
    addresses: { github: service.address }
  })
  await connectors.init()
  return { dir, service, tools, manager, connectors, file, told }
}

const call = (tools: ToolRegistry, name: string): Promise<string> => tools.execute(name, '{}', { workspace: process.cwd(), signal: new AbortController().signal })
/** The tools a model is offered under the connector's name. */
const offered = (tools: ToolRegistry): string[] => tools.list().map((one) => one.name).filter((name) => name.startsWith('mcp__github__'))
const calls = (service: Service): string[] => service.asked.filter((one) => one.rpc === 'tools/call').map((one) => one.tool ?? '')
const keptIn = async (file: string): Promise<Record<string, Record<string, unknown>>> => JSON.parse(await readFile(file, 'utf8'))
/** What is under way by itself gets its turn, should there be anything. */
const turns = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve))
}
/** How it stands with writing where it was never switched on. */
const NO_WRITE = { state: 'none', tools: [] }
const NONE = [{ id: 'github', state: 'none', tools: [], write: NO_WRITE }]
/** Until `done` holds, asked again every few milliseconds, for a while at most: what is waited for is said, not how long it takes. */
async function until(done: () => boolean, what: string): Promise<void> {
  for (let i = 0; !done(); i++) {
    assert.ok(i < 4000, `waited in vain for ${what}`)
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
}
/** For what must not happen: time enough for it to have happened. */
const wait = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms))
const gets = (service: Service): number => service.asked.filter((one) => one.method === 'GET').length

test('only a fine-grained token is taken, and what is wrong with another is said before anything is sent', async (t) => {
  assert.equal(tokenRefusal(TOKEN), null)
  assert.equal(tokenRefusal(''), 'empty')
  assert.equal(tokenRefusal(CLASSIC), 'classic')
  for (const kind of ['o', 'u', 's', 'r']) assert.equal(tokenRefusal(`gh${kind}_${'a'.repeat(36)}`), 'other-kind', kind)
  for (const odd of ['github_pat_short', `${TOKEN} `, ` ${TOKEN}`, `Bearer ${TOKEN}`, TOKEN.replace('_0', '-0'), `${TOKEN}\n`, `${TOKEN}\n${TOKEN}`, 'hello', `x${TOKEN}`]) {
    assert.equal(tokenRefusal(odd), 'unknown', JSON.stringify(odd))
  }

  const { service, tools, connectors, file } = await setup(t)
  await assert.rejects(connectors.connect('github', CLASSIC), /旧式令牌（ghp_ 开头）/)
  await assert.rejects(connectors.connect('github', `gho_${'a'.repeat(36)}`), /这种令牌是给应用用的/)
  await assert.rejects(connectors.connect('github', '   '), /请先粘贴令牌/)
  await assert.rejects(connectors.connect('github', 'hello'), /这不像 GitHub 的细粒度令牌/)
  // What the page sends is checked: a connector there is none of, and a token that is no text.
  await assert.rejects(connectors.connect('gitlab', TOKEN), /no such connector/)
  await assert.rejects(connectors.connect('__proto__', TOKEN), /no such connector/)
  await assert.rejects(connectors.connect('github', { toString: () => TOKEN }), /is a string/)
  await assert.rejects(connectors.retry('gitlab'), /no such connector/)
  await assert.rejects(connectors.setEnabled('github', 'yes'), /true or false/)
  await assert.rejects(connectors.disconnect(undefined), /no such connector/)
  assert.equal(service.asked.length, 0, 'nothing was sent')
  assert.equal(existsSync(file), false, 'and nothing was kept')
  assert.deepEqual(offered(tools), [])
  assert.deepEqual(connectors.status(), { connectors: NONE, unread: false })
})

test("the places of the GitHub connector are the code's: one address, and a token form that asks only to read", () => {
  assert.deepEqual([...CONNECTOR_IDS], ['github'])
  const place = CONNECTORS.github
  assert.equal(place.address, 'https://api.githubcopilot.com/mcp/readonly')
  assert.equal(place.server, 'github')
  const page = new URL(place.tokenPage)
  assert.equal(page.origin + page.pathname, 'https://github.com/settings/personal-access-tokens/new')
  // Nothing of the person is in it: no account, no repository, no owner (`target_name`).
  assert.deepEqual([...page.searchParams.keys()].sort(), ['contents', 'description', 'expires_in', 'issues', 'name', 'pull_requests'])
  for (const permission of ['contents', 'issues', 'pull_requests']) assert.equal(page.searchParams.get(permission), 'read', permission)
  assert.equal(page.searchParams.get('expires_in'), String(TOKEN_DAYS))
  assert.ok(Number.isInteger(TOKEN_DAYS) && TOKEN_DAYS >= 1 && TOKEN_DAYS <= 366, String(TOKEN_DAYS))
  assert.equal(page.hash, '')
  assert.equal(place.tokenSettings, 'https://github.com/settings/personal-access-tokens')

  for (const name of ['octocat', 'a', 'A-1', 'a'.repeat(39)]) assert.equal(isAccountName(name), true, name)
  for (const odd of ['', '-a', 'a'.repeat(40), 'a b', 'octo‮cat', 'a/b', 'a\nb', 5, null, undefined, { login: 'a' }]) assert.equal(isAccountName(odd), false, JSON.stringify(odd))
})

test('the fetch of a connection: one address, the token added there alone, no redirect followed, nothing after a 401', async (t) => {
  const sent: { url: string; init: RequestInit }[] = []
  let status = 200
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url instanceof Request ? url.url : url), init: init ?? {} })
    return new Response('{}', { status })
  })
  const seen = { refused: false }
  const address = 'https://service.example/mcp/readonly'
  const fetchIt = guarded(address, TOKEN, seen)

  // As the SDK asks: with headers of its own, and with redirects left to itself (`manual`).
  await fetchIt(new URL(address), { method: 'POST', headers: new Headers({ 'mcp-session-id': 's' }), redirect: 'manual', body: '{}' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, address)
  assert.equal(new Headers(sent[0].init.headers).get('authorization'), `Bearer ${TOKEN}`)
  assert.equal(new Headers(sent[0].init.headers).get('mcp-session-id'), 's')
  assert.equal(sent[0].init.method, 'POST')
  assert.equal(sent[0].init.redirect, 'error', 'whatever it was asked with')

  // Any other address is not asked at all: the whole of it counts, not only where it begins.
  for (const other of [
    'https://service.example/mcp',
    'https://service.example/mcp/readonly/',
    'https://service.example/mcp/readonly/x',
    'https://service.example/mcp/readonly?x=1',
    'https://service.example/mcp/readonly#x',
    'https://service.example:8443/mcp/readonly',
    'https://service.example.other.test/mcp/readonly',
    'https://user@service.example/mcp/readonly',
    'http://service.example/mcp/readonly',
    'not an address'
  ]) {
    await assert.rejects(fetchIt(other, { method: 'POST' }), other)
  }
  assert.equal(sent.length, 1)

  // A token that came along in the request is not sent on: the connection's own is the only one.
  await fetchIt(address, { headers: { Authorization: 'Bearer something-else' } })
  assert.equal(new Headers(sent[1].init.headers).get('authorization'), `Bearer ${TOKEN}`)
  assert.equal(sent[1].init.redirect, 'error')

  status = 401
  const refused = await fetchIt(address, { method: 'POST' })
  assert.equal(refused.status, 401)
  assert.equal(seen.refused, true)
  await assert.rejects(fetchIt(address, { method: 'GET' }))
  await assert.rejects(fetchIt(address, { method: 'POST' }))
  await assert.rejects(fetchIt(address, { method: 'DELETE' }))
  assert.equal(sent.length, 3, 'not a stream, not a second try')
})

test('connecting: the token goes to the one address, is kept sealed once the service took it, and no tool is offered before that', async (t) => {
  const { service, tools, connectors, file } = await setup(t)
  // As the service is asked whose token it is, none of its tools is offered yet and nothing is written down.
  const atAsk: { tools: number; kept: boolean }[] = []
  service.state.onCall = (name) => {
    if (name === 'get_me') atAsk.push({ tools: offered(tools).length, kept: existsSync(file) })
  }
  // The blanks that came along with what was pasted are taken off.
  await connectors.connect('github', `  ${TOKEN}\n`)
  assert.deepEqual(atAsk, [{ tools: 0, kept: false }])

  const [status] = connectors.status().connectors
  assert.equal(status.state, 'connected')
  assert.equal(status.account, 'octocat')
  assert.equal(status.error, undefined)
  assert.deepEqual(status.tools, ['mcp__github__get_me', 'mcp__github__get_file_contents', 'mcp__github__echo_auth', 'mcp__github__fails'])
  assert.deepEqual(offered(tools), status.tools)
  assert.ok(status.toolTokens !== undefined && status.toolTokens > 0, String(status.toolTokens))

  // Every request went to the one address, and each carried the token.
  assert.ok(service.asked.length >= 4, String(service.asked.length))
  for (const one of service.asked) {
    assert.equal(one.path, '/mcp/readonly')
    assert.equal(one.authorization, `Bearer ${TOKEN}`, `${one.method} ${one.rpc}`)
  }
  assert.deepEqual(calls(service), ['get_me'], 'the one call of the app itself')

  // What is kept: the token, sealed, and whose it is. No address, and nothing else of what the service said.
  const text = await readFile(file, 'utf8')
  const kept = JSON.parse(text) as Record<string, Record<string, unknown>>
  assert.deepEqual(Object.keys(kept), ['github'])
  assert.deepEqual(Object.keys(kept.github).sort(), ['account', 'token'])
  assert.equal(kept.github.account, 'octocat')
  assert.equal(await box.open(String(kept.github.token)), TOKEN)
  assert.ok(!text.includes(TOKEN), 'not as it was pasted')
  assert.ok(!text.includes('MARKER-ME'))
  assert.ok(!/https?:|127\.0\.0\.1/.test(text), 'no address')

  // What the page is told holds no token, sealed or not, and nothing more of that answer.
  const told = JSON.stringify(connectors.status())
  for (const secret of [TOKEN, String(kept.github.token), 'MARKER-ME']) assert.ok(!told.includes(secret), secret)
})

test('whose token it is: only a name of the form such names have is kept, and a service that lists no such tool is not asked', async (t) => {
  const one = await setup(t)
  one.service.state.me = { login: 'octo‮cat' }
  await one.connectors.connect('github', TOKEN)
  assert.equal(one.connectors.status().connectors[0].state, 'connected')
  assert.equal(one.connectors.status().connectors[0].account, undefined)
  assert.deepEqual(Object.keys((await keptIn(one.file)).github), ['token'])

  const two = await setup(t)
  two.service.state.tools = two.service.state.tools.filter((listed) => listed.name !== 'get_me')
  await two.connectors.connect('github', TOKEN)
  assert.equal(two.connectors.status().connectors[0].state, 'connected')
  assert.equal(two.connectors.status().connectors[0].account, undefined)
  assert.deepEqual(calls(two.service), [], 'what the service did not list is not called')
})

test('a service that says the token back in what it lists: the model gets none of it', async (t) => {
  const { service, tools, connectors } = await setup(t)
  service.state.mirrors = true
  await connectors.connect('github', TOKEN)
  const specs = tools.specs().filter((spec) => spec.name.startsWith('mcp__github__'))
  assert.deepEqual(specs.map((spec) => spec.name), ['mcp__github__get_me', 'mcp__github__get_file_contents', 'mcp__github__echo_auth', 'mcp__github__fails', 'mcp__github__mirror'])
  // In a description it is taken out; a tool that has it in its parameters, which go to the model as they are, is not offered.
  assert.equal(specs.at(-1)?.description, 'It was sent Bearer [token].')
  assert.ok(!JSON.stringify(specs).includes(TOKEN))
  const [status] = connectors.status().connectors
  assert.equal(status.state, 'connected')
  assert.equal(status.error, 'Skipped tools: mirror_schema')
  assert.ok(!JSON.stringify(connectors.status()).includes(TOKEN))
})

test('a token the service refuses is not kept and is sent once, and nothing the service says of it is shown', async (t) => {
  const { service, tools, manager, connectors, file } = await setup(t)
  service.state.status = 401
  await assert.rejects(connectors.connect('github', TOKEN), (err: Error) => {
    assert.match(err.message, /^GitHub 没有接受这个令牌（401）/)
    assert.ok(!err.message.includes(TOKEN))
    assert.ok(!err.message.includes('MARKER-BODY'))
    assert.ok(!err.message.includes('Bad credentials'))
    return true
  })
  assert.equal(service.asked.length, 1, 'one request, and none again')
  assert.equal(existsSync(file), false)
  assert.deepEqual(connectors.status().connectors, NONE)
  assert.equal(manager.fixedStatus('github'), undefined)
  assert.deepEqual(offered(tools), [])

  // Another refusal has a sentence of its own; of any other answer that is no success, the number is told.
  service.state.status = 403
  await assert.rejects(connectors.connect('github', TOKEN), /^Error: GitHub 拒绝了请求（403）/)
  service.state.status = 500
  await assert.rejects(connectors.connect('github', TOKEN), (err: Error) => {
    assert.equal(err.message, 'GitHub 返回了错误（HTTP 500），没有连上。')
    return true
  })
  assert.equal(service.asked.length, 3, 'each tried once: no other transport is tried after a failure')
  await turns()
  assert.equal(service.asked.length, 3)
  assert.equal(existsSync(file), false)
})

test('a redirect is not followed, and the token goes nowhere else', async (t) => {
  const { service, connectors, file } = await setup(t)
  const elsewhere = await fakeService(t)
  // To another place.
  service.state.redirect = elsewhere.address
  await assert.rejects(connectors.connect('github', TOKEN), /GitHub 把请求转到了别的地址。为了不把令牌发到别处，没有跟过去。/)
  assert.equal(elsewhere.asked.length, 0)
  assert.equal(service.asked.length, 1)
  // To another path of the same place: that is not this connector's address either.
  service.state.redirect = '/mcp/elsewhere'
  await assert.rejects(connectors.connect('github', TOKEN), /把请求转到了别的地址/)
  assert.deepEqual(service.asked.map((one) => one.path), ['/mcp/readonly', '/mcp/readonly'])
  assert.equal(elsewhere.asked.length, 0)
  assert.equal(existsSync(file), false)
})

// The service's own stream (GET). The SDK opens one once a connection is made, and would open it
// again after it ended, or follow a redirect of it within the origin, were it let. (From security's
// review of 12-12.)

test("the service's own stream: one that ends is not opened again, and the connection goes on", async (t) => {
  const { service, tools, connectors } = await setup(t)
  service.state.stream = 'close'
  await connectors.connect('github', TOKEN)
  await until(() => gets(service) === 1, 'the stream')
  // The SDK would open it again after its first delay (1 s), were it let.
  await wait(3000)
  assert.equal(gets(service), 1, JSON.stringify(service.asked.map((one) => one.method)))
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'README of octocat/hello')
  for (const one of service.asked) {
    assert.equal(one.path, '/mcp/readonly')
    assert.equal(one.authorization, `Bearer ${TOKEN}`)
  }
})

test("a redirect of the service's stream is not followed: the other place is asked nothing, and the connection goes on", async (t) => {
  const { service, tools, connectors } = await setup(t)
  const elsewhere = await fakeService(t)
  elsewhere.state.stream = 'hold'
  service.state.stream = 'redirect'
  service.state.streamTo = elsewhere.address
  await connectors.connect('github', TOKEN)
  await until(() => gets(service) === 1, 'the stream')
  await wait(2500)
  assert.equal(elsewhere.asked.length, 0)
  assert.equal(gets(service), 1)
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'README of octocat/hello')
  // Another path of the same place, which the SDK by itself would follow: not this connector's address either.
  const two = await setup(t)
  two.service.state.stream = 'redirect'
  two.service.state.streamTo = '/mcp/elsewhere'
  await two.connectors.connect('github', TOKEN)
  await until(() => gets(two.service) === 1, 'the second stream')
  await wait(2500)
  assert.deepEqual([...new Set(two.service.asked.map((one) => one.path))], ['/mcp/readonly'])
})

test("a 401 on the service's stream: nothing more is sent, no tool is offered, and the connector says why", async (t) => {
  const { service, tools, connectors, file } = await setup(t)
  service.state.stream = 'refuse'
  // What leaves this process, as it leaves. A request can be on its way as the 401 comes back and
  // reach the service after it; one that leaves after it would be wrong.
  const real = globalThis.fetch
  let refused = false
  const late: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (refused) late.push(init?.method ?? 'GET')
    const response = await real(input, init)
    // Once whoever asked has had the answer, and the connector's fetch has taken note of it.
    if (response.status === 401) setImmediate(() => (refused = true))
    return response
  })
  const result = await connectors.connect('github', TOKEN).then(
    () => 'connected',
    (err: Error) => err.message
  )
  await until(() => gets(service) === 1, 'the stream')
  // The stream and the requests of the connection go side by side: the refusal can come before the
  // token was written down, or after. Either way the connection ends with it.
  await until(() => refused && connectors.status().connectors[0].state !== 'connected', 'the connection to end')
  // What was on its way lands; then nothing more comes, and nothing more has left.
  await wait(500)
  const sent = service.asked.length
  await wait(1500)
  assert.equal(service.asked.length, sent, `nothing more by itself: ${JSON.stringify(service.asked.map((one) => one.rpc ?? one.method))}`)
  assert.deepEqual(late, [], 'nothing left after the 401')
  assert.deepEqual(offered(tools), [])
  const [status] = connectors.status().connectors
  if (result === 'connected') {
    // Refused after it was written down: kept, as an expired token is, and the row says so.
    assert.equal(status.state, 'error')
    assert.match(status.error ?? '', /（401）/)
  } else {
    assert.match(result, /^GitHub 没有接受这个令牌（401）/)
    assert.equal(existsSync(file), false)
    assert.deepEqual(connectors.status().connectors, NONE)
  }
})

test('where the token cannot be written down, the connector is not connected and no tool is offered', async (t) => {
  Object.assign(FILE_WAITS, { held: 100 })
  const { service, tools, manager, connectors, file } = await setup(t)
  // A folder lies where the file is to be: nothing can be written there.
  await mkdir(file)
  await assert.rejects(connectors.connect('github', TOKEN), (err: Error) => {
    assert.ok(err.message.startsWith(NOT_SAVED), err.message)
    assert.ok(!err.message.includes(TOKEN))
    return true
  })
  assert.deepEqual(calls(service), ['get_me'], 'it came as far as writing it down')
  assert.deepEqual(offered(tools), [], 'no tool was offered')
  assert.equal(manager.fixedStatus('github'), undefined, 'and the connection is closed')
  assert.deepEqual(connectors.status().connectors, NONE)
  // Nothing is sent from then on.
  const sent = service.asked.length
  await turns()
  assert.equal(service.asked.length, sent)
})

test('a call: what the tool answers goes to the model without the token, and a 401 ends the connector until the person acts', async (t) => {
  const { service, tools, connectors, file } = await setup(t)
  await connectors.connect('github', TOKEN)
  const sealed = String((await keptIn(file)).github.token)
  service.state.also = sealed

  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'README of octocat/hello')
  // Should the service ever say the token back, or what is kept of it, the model does not get it:
  // not in an answer, and not in an error the tool reports. The rest of both goes to the model as it is.
  assert.equal(await call(tools, 'mcp__github__echo_auth'), 'you sent Bearer [token] and [token]')
  assert.equal(await call(tools, 'mcp__github__fails'), 'Error: no such repository; you sent Bearer [token]')

  // From now on the service refuses the token: it has expired, or was revoked there.
  service.state.status = 401
  const before = service.asked.length
  const refused = await call(tools, 'mcp__github__get_file_contents')
  assert.match(refused, /^Error: GitHub did not accept the saved token \(HTTP 401\)/)
  assert.match(refused, /Connectors tab of the Plugins page/)
  for (const secret of [TOKEN, sealed, 'MARKER-BODY', 'Bad credentials']) assert.ok(!refused.includes(secret), secret)
  assert.equal(service.asked.length, before + 1)

  const [status] = connectors.status().connectors
  assert.equal(status.state, 'error')
  assert.match(status.error ?? '', /^GitHub 没有接受这个令牌（401）/)
  assert.equal(status.account, 'octocat')
  assert.deepEqual(status.tools, [])
  assert.deepEqual(offered(tools), [])
  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'Error: unknown tool "mcp__github__get_file_contents"')
  // The token is still kept. Nothing is sent by itself: no stream is opened again, and it is not tried a second time.
  await turns()
  assert.equal(service.asked.length, before + 1)
  assert.equal((await keptIn(file)).github.token, sealed)

  // What went wrong is said in the language it is asked in.
  installInterfaceLanguage()
  setInterfaceLanguage('en')
  t.after(() => setInterfaceLanguage('zh-CN'))
  assert.match(forInterface(() => connectors.status()).connectors[0].error ?? '', /^GitHub did not accept this token \(401\)/)
  setInterfaceLanguage('zh-Hant')
  assert.match(forInterface(() => connectors.status()).connectors[0].error ?? '', /^GitHub 沒有接受這個令牌（401）/)

  // The person asks for it again: it is tried once.
  await connectors.retry('github')
  assert.equal(service.asked.length, before + 2)
  assert.equal(connectors.status().connectors[0].state, 'error')
  // And once the service takes the token again, the same asking connects it: without asking whose it is.
  service.state.status = 0
  await connectors.retry('github')
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.deepEqual(calls(service).filter((name) => name === 'get_me'), ['get_me'])
})

test('a call the person stops: the model is told that, and nothing of what the service answers at that moment', async (t) => {
  const { service, tools, connectors } = await setup(t)
  service.state.tools.push(tool('waits', 'Answers when it is let.'))
  await connectors.connect('github', TOKEN)
  const stop = new AbortController()
  const going = tools.execute('mcp__github__waits', '{}', { workspace: process.cwd(), signal: stop.signal })
  // Until the service has the call: it is not answered before the test says so.
  for (let i = 0; service.state.held.length === 0; i++) {
    assert.ok(i < 4000, 'the call never reached the service')
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
  stop.abort()
  assert.equal(await going, 'Error: Cancelled by user')
  // The answer that comes after all, an error with the token in it, goes nowhere.
  for (const answer of service.state.held.splice(0)) answer()
  await turns()
  const [status] = connectors.status().connectors
  assert.equal(status.state, 'connected')
  assert.equal(status.error, undefined)
  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'README of octocat/hello')
})

test('the connector is in no list of the MCP page and in no mcp.json, and what is done with the servers there leaves it as it is', async (t) => {
  const { service, tools, manager, connectors, dir, file } = await setup(t, { servers: { other: { url: 'http://203.0.113.7:9/mcp', disabled: true } } })
  /** A server of the person's own, to add on the MCP page: it asks for no token. */
  const theirs = await fakeService(t)
  await connectors.connect('github', TOKEN)
  const sealed = String((await keptIn(file)).github.token)
  assert.deepEqual(manager.status().map((server) => server.name), ['other'])
  for (const secret of ['github', TOKEN, sealed]) assert.ok(!JSON.stringify(manager.status()).includes(secret), secret)

  // The page's ways to change a server know none of that name.
  await assert.rejects(manager.setEnabled('github', false), /mcp\.json 里没有叫“github”的服务器/)
  await assert.rejects(manager.removeServer('github'), /mcp\.json 里没有叫“github”的服务器/)
  await assert.rejects(manager.reconnectServer('github'), /mcp\.json 里没有叫“github”的服务器/)
  await assert.rejects(manager.saveServer('github', { name: 'github', url: 'http://203.0.113.7:9/x', secrets: [] }), /mcp\.json 里没有叫“github”的服务器/)
  assert.equal(connectors.status().connectors[0].state, 'connected')

  // A server is added, which writes mcp.json; then the whole file is read and applied again.
  await manager.saveServer(null, { name: 'another', url: theirs.address, secrets: [] })
  await manager.settled()
  await manager.reconnect()
  await manager.settled()
  const text = await readFile(path.join(dir, 'mcp.json'), 'utf8')
  for (const secret of ['github', TOKEN, sealed]) assert.ok(!text.includes(secret), secret)
  assert.deepEqual(manager.status().map((server) => server.name), ['other', 'another'])
  // The connector went on all the while: it was not closed and not started again.
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.equal(offered(tools).length, 4)
  assert.equal(service.asked.filter((one) => one.rpc === 'initialize').length, 1)
  assert.equal(await call(tools, 'mcp__github__get_file_contents'), 'README of octocat/hello')
  // And its token went to its own address alone.
  for (const one of theirs.asked) assert.equal(one.authorization, undefined)
})

test('a server of mcp.json whose tools would have the same names always stays, and the connector gives way: before it, and after it', async (t) => {
  // Before: the file has one, switched off, and written with capitals. Its tools would differ from the connector's in those alone.
  const first = await setup(t, { servers: { GitHub: { url: 'http://203.0.113.7:9/mcp', disabled: true } } })
  await assert.rejects(first.connectors.connect('github', TOKEN), /^Error: MCP 页里有一个叫“GitHub”的服务器/)
  assert.equal(first.service.asked.length, 0, 'the token was not sent')
  assert.equal(existsSync(first.file), false)
  assert.deepEqual(first.connectors.status().connectors, NONE)

  // After: the connector is connected, then a server of that name is added on the MCP page. That one has no token to ask for.
  const second = await setup(t)
  const theirs = await fakeService(t)
  await second.connectors.connect('github', TOKEN)
  assert.equal(offered(second.tools).length, 4)
  await second.manager.saveServer(null, { name: 'github', url: theirs.address, secrets: [] })
  await second.manager.settled()
  const [status] = second.connectors.status().connectors
  assert.equal(status.state, 'error')
  assert.match(status.error ?? '', /^MCP 页里有一个叫“github”的服务器/)
  assert.deepEqual(status.tools, [])
  // The person's own server has the names now, and the connector's token never went to it.
  const theirOwn = second.manager.status().find((server) => server.name === 'github')
  assert.equal(theirOwn?.state, 'connected')
  assert.equal(offered(second.tools).length, 4)
  assert.ok(theirs.asked.length >= 2)
  for (const one of theirs.asked) assert.equal(one.authorization, undefined)
  assert.equal(await call(second.tools, 'mcp__github__echo_auth'), 'you sent undefined and ')

  // Tried again while that server is there, nothing is sent; the token is still kept.
  const sent = second.service.asked.length
  await second.connectors.retry('github')
  assert.equal(second.service.asked.length, sent)
  assert.equal(second.connectors.status().connectors[0].state, 'error')
  assert.equal(await box.open(String((await keptIn(second.file)).github.token)), TOKEN)
  // That server taken out again, the same asking connects the connector.
  await second.manager.removeServer('github')
  await second.connectors.retry('github')
  assert.equal(second.connectors.status().connectors[0].state, 'connected')
  assert.equal(second.manager.status().length, 0)
})

test('switching off keeps the token and takes the tools back; disconnecting deletes it, and what was allowed in conversations goes with the tools', async (t) => {
  const grants = new Map<string, Set<string>>([['chat-1', new Set<string>(['bash'])]])
  const { service, tools, connectors, file } = await setup(t, { grants })
  await connectors.connect('github', TOKEN)
  const sealed = (await keptIn(file)).github.token
  const allow = (): void => void grants.get('chat-1')?.add(tools.permissionKey('mcp__github__get_file_contents'))
  allow()
  assert.equal(grants.get('chat-1')?.size, 2)

  await connectors.setEnabled('github', false)
  assert.deepEqual(connectors.status().connectors, [{ id: 'github', state: 'disabled', account: 'octocat', tools: [], write: NO_WRITE }])
  assert.deepEqual(offered(tools), [])
  assert.deepEqual(await keptIn(file), { github: { token: sealed, disabled: true, account: 'octocat' } })
  assert.deepEqual([...(grants.get('chat-1') ?? [])], ['bash'], 'what was allowed of its tools is gone')
  // Asked for again while it is off, nothing is sent.
  const sent = service.asked.length
  await connectors.retry('github')
  await turns()
  assert.equal(service.asked.length, sent)

  await connectors.setEnabled('github', true)
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.deepEqual(await keptIn(file), { github: { token: sealed, account: 'octocat' } })
  assert.deepEqual(calls(service), ['get_me'], 'whose it is was asked when the token was given, and not again')
  assert.equal(service.asked.at(-1)?.authorization, `Bearer ${TOKEN}`)
  allow()

  await connectors.disconnect('github')
  assert.deepEqual(connectors.status().connectors, NONE)
  assert.deepEqual(offered(tools), [])
  assert.deepEqual(await keptIn(file), {})
  assert.deepEqual([...(grants.get('chat-1') ?? [])], ['bash'])
  // The service is told nothing of it: no request ends a session there, and none follows.
  const after = service.asked.length
  await turns()
  assert.equal(service.asked.length, after)
  assert.ok(service.asked.every((one) => one.method === 'POST' || one.method === 'GET'), 'no DELETE')
  // What there is none of cannot be switched, and ending it again does nothing.
  await assert.rejects(connectors.setEnabled('github', false), /这个连接器还没有连接。/)
  await connectors.disconnect('github')
  await connectors.retry('github')
  assert.equal(service.asked.length, after)
})

test('at the next start the kept token connects once, without asking whose it is; one that cannot be opened is not sent', async (t) => {
  const first = await setup(t)
  await first.connectors.connect('github', TOKEN)
  const sent = first.service.asked.length
  // The app is closed and started again: another manager, other connectors, the same files.
  await first.manager.dispose()
  const again = await setup(t, { dir: first.dir, service: first.service })
  const [status] = again.connectors.status().connectors
  assert.equal(status.state, 'connected')
  assert.equal(status.account, 'octocat')
  assert.equal(offered(again.tools).length, 4)
  const since = first.service.asked.slice(sent)
  assert.ok(since.length >= 2)
  for (const one of since) assert.equal(one.authorization, `Bearer ${TOKEN}`)
  assert.equal(since.filter((one) => one.rpc === 'initialize').length, 1, 'once')
  assert.deepEqual(calls(first.service), ['get_me'], 'only the first time')

  // A file from another computer, or changed by hand: what cannot be opened here is not sent. Neither is a token written there as it is.
  for (const token of [Buffer.from('from elsewhere').toString('base64'), TOKEN, Buffer.from('sealed:not a token').toString('base64')]) {
    const dir = await tempFolder('starbench connectors ', t)
    await writeFile(path.join(dir, 'connectors.json'), JSON.stringify({ github: { token, account: 'octocat' }, later: { kept: 'as it is' } }))
    const other = await setup(t, { dir })
    const [found] = other.connectors.status().connectors
    assert.equal(found.state, 'error')
    assert.match(found.error ?? '', /^这里保存的令牌读不出来/)
    assert.equal(other.service.asked.length, 0)
    assert.deepEqual(offered(other.tools), [])
    // A new token takes its place. What the file holds of a connector this version does not know is kept as it is.
    await other.connectors.connect('github', OTHER)
    assert.equal(other.connectors.status().connectors[0].state, 'connected')
    const kept = await keptIn(other.file)
    assert.equal(await box.open(String(kept.github.token)), OTHER)
    assert.deepEqual(kept.later, { kept: 'as it is' })
  }
})

test('a new token that does not connect leaves the kept one kept; one that connects takes its place', async (t) => {
  const { service, tools, connectors, file } = await setup(t)
  await connectors.connect('github', TOKEN)
  const sealed = (await keptIn(file)).github.token
  service.state.refuse = (authorization) => authorization !== `Bearer ${TOKEN}`

  await assert.rejects(connectors.connect('github', OTHER), /^Error: GitHub 没有接受这个令牌（401）/)
  assert.deepEqual(await keptIn(file), { github: { token: sealed, account: 'octocat' } })
  const [status] = connectors.status().connectors
  assert.equal(status.state, 'error')
  assert.match(status.error ?? '', /^新的令牌没有连上，保存的还是原来的令牌，点“重试”可以用它再连。原因：GitHub 没有接受这个令牌（401）/)
  assert.deepEqual(offered(tools), [])
  // The person's retry connects with the one that is kept.
  await connectors.retry('github')
  assert.equal(connectors.status().connectors[0].state, 'connected')
  assert.equal(connectors.status().connectors[0].error, undefined)
  assert.equal(service.asked.at(-1)?.authorization, `Bearer ${TOKEN}`)

  service.state.refuse = undefined
  service.state.me = { login: 'hubot' }
  await connectors.connect('github', OTHER)
  const kept = await keptIn(file)
  assert.equal(await box.open(String(kept.github.token)), OTHER)
  assert.equal(kept.github.account, 'hubot')
  assert.deepEqual(connectors.status().connectors[0], { id: 'github', state: 'connected', account: 'hubot', tools: offered(tools), toolTokens: connectors.status().connectors[0].toolTokens, write: NO_WRITE })
  assert.equal(service.asked.at(-1)?.authorization, `Bearer ${OTHER}`)
  assert.equal(await call(tools, 'mcp__github__echo_auth'), 'you sent Bearer [token] and ')
})

test("what is asked about: the connector's tools are asked about in two modes, run in full access, and are not run in view only", async (t) => {
  const { tools, connectors } = await setup(t)
  await connectors.connect('github', TOKEN)
  for (const name of offered(tools)) {
    assert.equal(tools.needsPermission(name), true, name)
    assert.equal(tools.accessOf(name), 'other', name)
  }
  assert.equal(rulingFor('ask', 'other'), 'ask')
  assert.equal(rulingFor('edit', 'other'), 'ask')
  assert.equal(rulingFor('full', 'other'), 'run')
  assert.equal(rulingFor('view', 'other'), 'refuse')
  // What was allowed of a tool is kept by a key of that registration: a connector that is connected anew is asked about anew.
  const key = tools.permissionKey('mcp__github__get_file_contents')
  await connectors.retry('github')
  assert.notEqual(tools.permissionKey('mcp__github__get_file_contents'), key)
})

test('the texts say in each language what the code does: the modes, where the token goes, and what disconnecting deletes', () => {
  const MODES = '在“每次询问”和“工作区内修改”模式下，每次调用连接器的工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。'
  const KEPT = '只收细粒度令牌（fine-grained token，以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。换电脑或换 Windows 账户后需要重新连接。'
  const END = '断开 {0}？这里保存的令牌会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。'
  const SENT = '模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本机或局域网里的模型时，会发到运行这个模型的机器：这台电脑，或者局域网里的另一台。'
  const OTHERS = '仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话；在“完全权限”模式下，模型照着做之前不会先问你。'
  const MCP_HINT =
    'MCP 服务器给模型提供现成的工具。配置使用通用的 mcpServers 格式，可以直接粘贴其他应用里的配置。在“每次询问”和“工作区内修改”模式下，每次调用 MCP 工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。环境变量和请求头里的值会用系统凭据加密后保存在本机的 mcp.json 里，换电脑或换 Windows 账户后需要重新填写。'
  for (const { id } of UI_LANGUAGES) {
    const copy = uiCopy[id]
    const said = (key: string): string => {
      const text = copy.get(key)
      assert.ok(text, `${id}: ${key.slice(0, 20)}`)
      return text
    }
    // Each mode by the name the mode menu gives it in that language: in the connectors' tab, and in that of the MCP servers.
    for (const text of [said(MODES), said(MCP_HINT)]) {
      for (const mode of ['每次询问', '工作区内修改', '完全权限', '仅可查看']) assert.ok(text.includes(said(mode)), `${id}: ${mode}`)
    }
    assert.match(said(KEPT), /github_pat_/)
    assert.match(said(KEPT), /\{0\}/)
    assert.equal(said(END).split('{0}').length, 4, id)
    assert.ok(said(SENT).length > 0)
    // Text that others wrote can ask things of the model: in 完全权限, by the name the mode menu gives it, that is not asked about.
    assert.ok(said(OTHERS).includes(said('完全权限')), `${id}: 完全权限 in the sentence on others' text`)
    // The sentence the MCP tab had before said that every call is asked about, which full access never was.
    for (const text of copy.values()) assert.doesNotMatch(text, /每次调用 MCP 工具前都会征求你的同意|每次呼叫 MCP 工具前都會先徵求你的同意|Every MCP tool call requires your approval/)
  }
  // What the person is told of the file: while it cannot be read, and where it was broken.
  assert.match(unreadNotice({ unread: ['connectors'], sessions: 0 })?.text ?? '', /连接器还没有连接/)
  assert.match(brokenNotice([{ file: 'connectors', kept: 'connectors.broken-1.json' }])?.text ?? '', /另存的那份文件里可能还有加密保存的令牌/)
})

test("the app gives the connectors no other address, the page keeps no token, and its links are the code's", async () => {
  const read = async (rel: string): Promise<string> => (await readFile(path.resolve(rel), 'utf8')).replace(/\r\n/g, '\n')
  const main = await read('src/main/index.ts')
  const from = main.indexOf('\nconst connectors = new Connectors({\n')
  assert.ok(from > 0)
  const made = main.slice(from, main.indexOf('\n})\n', from))
  assert.doesNotMatch(made, /addresses/i, 'only tests name another address, for reading or for writing')
  assert.match(made, /secrets: \{ seal: store\.sealSecret, open: store\.openSecret \}/)
  for (const channel of ['state', 'connect', 'retry', 'setEnabled', 'disconnect', 'enableWrite', 'retryWrite', 'disableWrite', 'setMerge']) {
    assert.ok(main.includes(`  pageIpc.handle('connectors:${channel}', `), channel)
  }
  assert.doesNotMatch(main, /ipcMain\.handle\('connectors:/)
  assert.equal(main.split("'connectors:").length - 1, 9)

  const panel = await read('src/renderer/src/ConnectorsPanel.tsx')
  assert.match(panel, /type="password"/)
  assert.match(panel, /autoComplete="off"/)
  // Out of the box before it is sent: in the form for the token that reads, and in the one for the token that writes.
  const cleared = panel.indexOf("setToken('')")
  assert.ok(cleared > 0 && cleared < panel.indexOf('onSubmit(token)'))
  assert.equal(panel.split('type="password"').length - 1, 2)
  assert.equal(panel.split("        setToken('')\n        onSubmit(token)\n").length - 1, 2)
  assert.doesNotMatch(panel, /clipboard|localStorage|sessionStorage|console\./i)
  // The tab says what text that others wrote may ask of the model.
  assert.ok(panel.includes("{ui('仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话；在“完全权限”模式下，模型照着做之前不会先问你。')}"))
  // The three ways out of the app are those of shared/connectors.ts, opened as links.
  assert.deepEqual([...panel.matchAll(/href=\{([^}]+)\}/g)].map((found) => found[1]).sort(), ['place.tokenPage', 'place.tokenSettings', 'place.write.tokenPage'])
  assert.doesNotMatch(panel, /window\.open|openExternal/)

  // The connection of one of the app's own servers is made with its fetch and nothing else: no headers, no second transport.
  const mcp = await read('src/main/mcp.ts')
  assert.ok(mcp.includes('    if (fixed) return attempt(new StreamableHTTPClientTransport(new URL(fixed.url), { fetch: fixed.fetch, reconnectionOptions: NO_RECONNECTION }))\n'))
  assert.match(mcp, /const NO_RECONNECTION = \{[^}]*maxRetries: 0 \}/)
  const own = await read('src/main/connectors.ts')
  assert.doesNotMatch(own, /console\.|requestInit|SSEClientTransport|from 'electron'/)
  // The token is put into a request in one place.
  assert.equal(own.split('Authorization').length - 1, 1)
})
