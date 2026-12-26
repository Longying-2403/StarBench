// The services' own web search: which services have one, the switch for it, how each format asks
// for it and tells of it, what goes back to the service, and what the page shows. The shapes of
// the replies are those the real services sent on 2026-11-23 (DeepSeek, xAI, Claude).
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, test } from 'node:test'
import { itemsFromMessages, itemsReducer } from '../src/renderer/src/items.ts'
import type { Item, ItemsAction } from '../src/renderer/src/items.ts'
import { runTurn, systemPrompt } from '../src/main/agent.ts'
import { sendable } from '../src/main/compaction.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { anthropicParams } from '../src/main/providers/anthropic.ts'
import { SEARCH_TOOLS_OF_DEEPSEEK, addsSearchTools, chatMessages, wireNames } from '../src/main/providers/chat.ts'
import type { Connection, ModelRequest } from '../src/main/providers/index.ts'
import { geminiContents } from '../src/main/providers/gemini.ts'
import { responsesInput, responsesTools } from '../src/main/providers/responses.ts'
import { WebLog, claudeCall, claudeCitation, claudeResult, deepSeekActivities, responsesActivity } from '../src/main/providers/web-search.ts'
import * as model from '../src/main/settings-model.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { addCompaction, addStep, contextView, emptyStats } from '../src/shared/stats.ts'
import type { CompactionDone, StepMeasure } from '../src/shared/stats.ts'
import { PROVIDER_PRESETS, isGemini, searchWorksAt, usualEfforts, webSearchService } from '../src/shared/types.ts'
import type { AgentEvent, ChatMessage, ProviderKind, WebActivity } from '../src/shared/types.ts'
import { tempFolder } from './temp-folders.ts'

interface Seen {
  method: string
  url: string
  body: any
}

/** A server that records what it is asked and answers with whatever `reply` returns. */
async function fakeService(reply: (seen: Seen, count: number) => { status?: number; type?: string; body: string }) {
  const requests: Seen[] = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      const seen: Seen = { method: req.method ?? '', url: req.url ?? '', body: raw ? JSON.parse(raw) : null }
      requests.push(seen)
      const { status = 200, type = 'text/event-stream', body } = reply(seen, requests.filter((r) => r.method === 'POST').length)
      res.writeHead(status, { 'content-type': type }).end(body)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  after(() => void server.closeAllConnections?.(), { timeout: 2000 })
  after(() => void server.close())
  return { posts: () => requests.filter((r) => r.method === 'POST'), baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

const sse = (events: { type: string }[]): string => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
const chatSse = (deltas: Record<string, unknown>[]): string =>
  deltas.map((delta, i) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', created: 0, model: 'model-x', choices: [{ index: 0, delta, finish_reason: i === deltas.length - 1 ? 'stop' : null }] })}\n\n`).join('') +
  'data: [DONE]\n\n'

const connection = (kind: ProviderKind, baseURL: string, extra: Partial<Connection> = {}): Connection => ({
  provider: 'p1',
  kind,
  apiKey: 'test-key',
  baseURL,
  model: 'model-x',
  reasoningEffort: 'default',
  ...extra
})

/** One turn with the built-in tools in a folder of its own; what it told, and the conversation as it was left. */
async function turn(conn: Connection, messages: ChatMessage[], more: Partial<TurnOptions> = {}) {
  const workspace = await tempFolder('starbench-web-')
  await writeFile(path.join(workspace, 'a.txt'), 'hello')
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const events: AgentEvent[] = []
  await runTurn({
    connection: conn,
    workspace,
    messages,
    signal: new AbortController().signal,
    tools,
    alwaysAllowed: new Set(),
    emit: (e) => events.push(e),
    checkpoint: () => {},
    requestPermission: async () => 'allow',
    ...more
  })
  return {
    events,
    activity: events.filter((e): e is Extract<AgentEvent, { type: 'web_activity' }> => e.type === 'web_activity').map((e) => e.activity),
    errors: events.filter((e): e is Extract<AgentEvent, { type: 'error' }> => e.type === 'error').map((e) => e.message)
  }
}

test('the services whose own search can be switched on, and no others', () => {
  const of = (kind: ProviderKind, baseURL: string, extra: { auth?: 'chatgpt'; model?: string } = {}) => webSearchService({ kind, baseURL, model: 'm', ...extra })
  assert.equal(of('openai-responses', 'https://api.openai.com/v1'), 'openai')
  assert.equal(of('openai-responses', 'https://api.openai.com/v1', { auth: 'chatgpt' }), 'openai')
  assert.equal(of('openai-responses', 'https://api.x.ai/v1'), 'xai')
  assert.equal(of('openai-responses', 'https://us.api.x.ai/v1'), 'xai')
  assert.equal(of('anthropic', 'https://api.anthropic.com'), 'anthropic')
  assert.equal(of('openai-chat', 'https://api.deepseek.com'), 'deepseek')
  // xAI's search is in the Responses format only; a gateway may not know the tools; Gemini's endpoint has none for chat.
  assert.equal(of('openai-chat', 'https://api.x.ai/v1'), undefined)
  assert.equal(of('anthropic', 'https://gateway.example.com'), undefined)
  assert.equal(of('openai-responses', 'https://api.deepseek.com'), undefined)
  assert.equal(of('openai-chat', 'https://generativelanguage.googleapis.com/v1beta/openai'), undefined)
  assert.equal(of('openai-chat', 'http://localhost:11434/v1'), undefined)
  assert.equal(of('openai-chat', 'https://api.deepseek.com', { model: '' }), undefined)
  // Gemini's own API has Google's search, for the models that can have it with the app's tools (Gemini 3 and later).
  assert.equal(of('gemini', 'https://generativelanguage.googleapis.com/v1beta', { model: 'gemini-4-hydrogen' }), 'google')
  assert.equal(of('gemini', 'https://generativelanguage.googleapis.com/v1beta', { model: 'gemini-2.5-flash' }), undefined)
})

test('the switch belongs to a model, is kept with it, and only reaches a service that has a search', () => {
  let settings = model.readSettings({
    providers: [{ id: 'ds', name: 'DeepSeek', kind: 'openai-chat', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash', search: ['deepseek-flash', 'deepseek-flash', 7, ''] }],
    activeProviderId: 'ds'
  })
  assert.deepEqual(settings.providers[0].search, ['deepseek-flash'])
  assert.equal(model.toPublic(settings).webSearch, true)
  settings = model.setSearch(settings, false)
  assert.equal(settings.providers[0].search, undefined)
  assert.equal(model.toPublic(settings).webSearch, false)
  // Another model of the same provider has a switch of its own.
  settings = model.setSearchFor(settings, 'ds', 'deepseek-v4-pro', true)
  assert.equal(model.searchOf(settings.providers[0]), false)
  settings = model.selectModel(settings, 'ds', 'deepseek-v4-pro')
  assert.equal(model.toPublic(settings).webSearch, true)
  // Changing the provider's address or key keeps the choices made for its models.
  settings = model.saveProvider(settings, { id: 'ds', name: 'DeepSeek', kind: 'openai-chat', baseURL: 'https://api.deepseek.com', model: 'deepseek-v4-pro' })
  assert.deepEqual(settings.providers[0].search, ['deepseek-v4-pro'])
})

test('Gemini can be added from a preset, on its own API, with the thinking levels it takes', () => {
  const gemini = PROVIDER_PRESETS.find((p) => p.id === 'gemini')
  assert.ok(gemini && gemini.kind === 'gemini' && isGemini(gemini.baseURL))
  // Offered before the service has said what the model takes (gemini.ts knows the levels of the models it lists).
  assert.deepEqual(usualEfforts(gemini.baseURL, gemini.kind), ['minimal', 'low', 'medium', 'high'])
  // Its OpenAI-compatible endpoint, which a provider can still be set up with, takes the same.
  assert.deepEqual(usualEfforts('https://generativelanguage.googleapis.com/v1beta/openai', 'openai-chat'), ['minimal', 'low', 'medium', 'high'])
  assert.equal(isGemini('https://generativelanguage.googleapis.com.example.com/v1'), false)
})

test('xAI is added from a preset in the Responses format, the one its search is in', () => {
  const xai = PROVIDER_PRESETS.find((p) => p.id === 'xai')
  assert.ok(xai && xai.kind === 'openai-responses' && xai.baseURL === 'https://api.x.ai/v1')
  assert.equal(webSearchService({ ...xai, model: 'grok-4.7' }), 'xai')
  // Offered before the service has said what the model takes: its scale ends at xHigh, in either format.
  assert.deepEqual(usualEfforts(xai.baseURL, xai.kind), ['low', 'medium', 'high', 'xhigh'])
  // A provider set up for chat completions keeps its format when the settings are read.
  const kept = model.readSettings({ providers: [{ id: 'x', name: 'xAI', kind: 'openai-chat', baseURL: 'https://api.x.ai/v1', model: 'grok-4.7' }], activeProviderId: 'x' })
  assert.equal(kept.providers[0].kind, 'openai-chat')
})

test("DeepSeek's account of its searches is read as it came: searches and opened pages, all done", () => {
  const raw = [
    {
      index: 0,
      reasoning_content: 'I need to search.',
      calls: [
        {
          index: 0,
          id: 'srvtoolu_ds_00_a',
          type: 'deepseek_web_search',
          kind: 'deep_search',
          action: { type: 'search', queries: ['Electron latest stable release', 'Electron releases GitHub'] },
          status: 'completed',
          sources: [
            { type: 'url', url: 'https://releases.electronjs.org/release/v45.4.1', title: 'Electron Releases', snippet: '…' },
            { type: 'url', url: 'https://releases.electronjs.org/release/v45.4.1', title: 'again' },
            { type: 'url', url: 'https://electronjs.org/blog' }
          ]
        }
      ]
    },
    { index: 1, calls: [{ index: 0, id: 'srvtoolu_ds_01_b', action: { type: 'open_page', url: 'https://releases.electronjs.org/' }, status: 'completed', page: { url: 'https://releases.electronjs.org/', title: 'Electron Releases' } }] },
    { index: 2, calls: [{ index: 0, id: 'srvtoolu_ds_02_c', action: { type: 'search', queries: ['x'] }, status: 'failed', error: 'rate limited' }] }
  ]
  assert.deepEqual(deepSeekActivities(raw), [
    {
      id: 'srvtoolu_ds_00_a',
      kind: 'search',
      queries: ['Electron latest stable release', 'Electron releases GitHub'],
      status: 'done',
      sources: [{ url: 'https://releases.electronjs.org/release/v45.4.1', title: 'Electron Releases' }, { url: 'https://electronjs.org/blog' }]
    },
    { id: 'srvtoolu_ds_01_b', kind: 'open', url: 'https://releases.electronjs.org/', status: 'done', sources: [{ url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] },
    { id: 'srvtoolu_ds_02_c', kind: 'search', queries: ['x'], status: 'failed', error: 'rate limited' }
  ])
  assert.deepEqual(deepSeekActivities(null), [])
})

test('a search of the Responses API, from announced to done, and its other actions', () => {
  assert.deepEqual(responsesActivity({ id: 'ws_1', type: 'web_search_call', status: 'in_progress', action: { type: 'search', query: '', sources: [] } }), {
    id: 'ws_1',
    kind: 'search',
    status: 'running'
  })
  assert.deepEqual(
    responsesActivity({
      id: 'ws_1',
      type: 'web_search_call',
      status: 'completed',
      action: { type: 'search', query: 'Electron latest stable version', sources: [{ type: 'url', url: 'https://a.example/x', title: 'https://a.example/x' }, { type: 'url', url: 'https://b.example', title: 'B' }] }
    }),
    { id: 'ws_1', kind: 'search', queries: ['Electron latest stable version'], status: 'done', sources: [{ url: 'https://a.example/x' }, { url: 'https://b.example', title: 'B' }] }
  )
  assert.deepEqual(responsesActivity({ id: 'ws_2', type: 'web_search_call', status: 'completed', action: { type: 'open_page', url: 'https://c.example' } }), {
    id: 'ws_2',
    kind: 'open',
    url: 'https://c.example',
    status: 'done'
  })
  assert.deepEqual(responsesActivity({ id: 'ws_3', type: 'web_search_call', status: 'failed', action: { type: 'search', queries: ['q1', 'q2'] } }), {
    id: 'ws_3',
    kind: 'search',
    queries: ['q1', 'q2'],
    status: 'failed'
  })
  assert.equal(responsesActivity({ id: 'fc_1', type: 'function_call' }), null)
})

test("Claude's search and page reading: the call, then its results or its error", () => {
  assert.deepEqual(claudeCall({ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: {} }), { id: 'srvtoolu_1', kind: 'search', status: 'running' })
  assert.deepEqual(claudeCall({ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: {} }, { query: 'Electron latest stable release' }), {
    id: 'srvtoolu_1',
    kind: 'search',
    queries: ['Electron latest stable release'],
    status: 'running'
  })
  assert.deepEqual(claudeCall({ type: 'server_tool_use', id: 'srvtoolu_2', name: 'web_fetch', input: { url: 'https://releases.electronjs.org/' } }), {
    id: 'srvtoolu_2',
    kind: 'open',
    url: 'https://releases.electronjs.org/',
    status: 'running'
  })
  assert.equal(claudeCall({ type: 'server_tool_use', id: 'srvtoolu_3', name: 'code_execution', input: {} }), null)
  assert.deepEqual(
    claudeResult({
      type: 'web_search_tool_result',
      tool_use_id: 'srvtoolu_1',
      content: [{ type: 'web_search_result', title: 'Electron Releases', url: 'https://releases.electronjs.org/', encrypted_content: 'E…', page_age: '3 days ago' }]
    }),
    { id: 'srvtoolu_1', kind: 'search', status: 'done', sources: [{ url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] }
  )
  assert.deepEqual(claudeResult({ type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } }), {
    id: 'srvtoolu_1',
    kind: 'search',
    status: 'failed',
    error: 'max_uses_exceeded'
  })
  assert.deepEqual(
    claudeResult({ type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_2', content: { type: 'web_fetch_result', url: 'https://releases.electronjs.org/', content: { type: 'document', title: 'Electron Releases', source: {} } } }),
    { id: 'srvtoolu_2', kind: 'open', url: 'https://releases.electronjs.org/', status: 'done', sources: [{ url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] }
  )
  assert.deepEqual(claudeResult({ type: 'web_fetch_tool_result', tool_use_id: 'srvtoolu_2', content: { type: 'web_fetch_tool_error', error_code: 'url_not_accessible' } }), {
    id: 'srvtoolu_2',
    kind: 'open',
    status: 'failed',
    error: 'url_not_accessible'
  })
})

test('what is known of a search is merged as it comes, and a search that ended stays ended', () => {
  const message: Extract<ChatMessage, { role: 'assistant' }> = { role: 'assistant', content: '' }
  const told: WebActivity[] = []
  const log = new WebLog(message, (a) => told.push(a))
  log.put({ id: 's1', kind: 'search', status: 'running' })
  log.put({ id: 's1', kind: 'search', queries: ['q'], status: 'running' })
  log.put({ id: 's1', kind: 'search', status: 'done', sources: [{ url: 'https://a.example' }] })
  log.put({ id: 's1', kind: 'search', queries: ['q'], status: 'running' })
  assert.deepEqual(message.web, [{ id: 's1', kind: 'search', queries: ['q'], status: 'done', sources: [{ url: 'https://a.example' }] }])
  assert.deepEqual(told.map((a) => a.status), ['running', 'running', 'done', 'done'])
})

test('the Responses API: the search goes out as a tool, is told as it goes, and goes back with the reply', async () => {
  const added = { id: 'ws_1', type: 'web_search_call', status: 'in_progress', action: { type: 'search', query: '', sources: [] } }
  const done = { id: 'ws_1', type: 'web_search_call', status: 'completed', action: { type: 'search', query: 'electron latest', sources: [{ type: 'url', url: 'https://releases.electronjs.org/' }] } }
  const reasoning = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'ENC' }
  const answer = { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'v45.4.1', annotations: [] }] }
  const service = await fakeService(() => ({
    body: sse([
      { type: 'response.created' },
      { type: 'response.output_item.done', item: reasoning } as never,
      { type: 'response.output_item.added', item: added } as never,
      { type: 'response.web_search_call.in_progress', item_id: 'ws_1' } as never,
      { type: 'response.web_search_call.completed', item_id: 'ws_1' } as never,
      { type: 'response.output_item.done', item: done } as never,
      { type: 'response.output_text.delta', delta: 'v45.4.1' } as never,
      { type: 'response.output_item.done', item: answer } as never,
      { type: 'response.completed', response: { status: 'completed' } } as never
    ])
  }))
  const conn = connection('openai-responses', service.baseURL, { webSearch: true })
  const messages: ChatMessage[] = [{ role: 'user', content: 'latest electron?' }]
  const result = await turn(conn, messages)
  assert.deepEqual(result.errors, [])
  const [first] = service.posts()
  assert.deepEqual(first.body.tools.at(-1), { type: 'web_search' })
  // The pages found are asked for from OpenAI's own API only; this address is not that.
  assert.deepEqual(first.body.include, ['reasoning.encrypted_content'])
  assert.match(first.body.instructions, /search the web/)
  assert.deepEqual(
    result.activity.map((a) => [a.status, a.queries]),
    [
      ['running', undefined],
      ['done', ['electron latest']]
    ]
  )
  const reply = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  assert.deepEqual(reply.web, [{ id: 'ws_1', kind: 'search', queries: ['electron latest'], status: 'done', sources: [{ url: 'https://releases.electronjs.org/' }] }])
  assert.deepEqual(reply.origin?.replay, [reasoning, done, answer])

  // Sent on with the search still on, the reply goes back as it came; with it off, as another
  // model's reply would, with the search told in words.
  const next: ChatMessage[] = [...messages, { role: 'user', content: 'and 44?' }]
  assert.deepEqual(responsesInput({ messages: next, connection: conn }).slice(1, 4), [reasoning, done, answer])
  assert.deepEqual(responsesInput({ messages: next, connection: { ...conn, webSearch: false } }).slice(1, 2), [
    {
      role: 'assistant',
      content: '[Earlier you searched the web for "electron latest" and read the results; they are not repeated here. Pages found: <https://releases.electronjs.org/>]\n\nv45.4.1'
    }
  ])
})

/** One reply of the stand-in for xAI: how often it searched on the way, what it wrote, and what it says that this cost. */
interface Grok {
  usage?: unknown
  searched?: number
  text?: string
  /** It ends with a call of one of the app's tools. */
  call?: boolean
  /** It is cut off at the most a reply may be long. */
  cut?: boolean
}

/** What a request to grok-4.7 cost that searched three times, as xAI told it on 2026-12-24: the sum over the rounds that took, and beside it the last of them. */
const SEARCHED = {
  input_tokens: 34_287,
  input_tokens_details: { cached_tokens: 25_728 },
  output_tokens: 1021,
  output_tokens_details: { reasoning_tokens: 640 },
  total_tokens: 35_308,
  num_server_side_tools_used: 3,
  server_side_tool_usage_details: { web_search_calls: 3 },
  context_details: { input_tokens: 12_698, output_tokens: 725 }
}
/** What one costs that searched for nothing: the last round is the whole of it, and its reply is counted a little higher there. */
const plainly = (input_tokens: number, cached_tokens: number, output_tokens: number, reasoning_tokens: number) => ({
  input_tokens,
  input_tokens_details: { cached_tokens },
  output_tokens,
  output_tokens_details: { reasoning_tokens },
  total_tokens: input_tokens + output_tokens,
  num_server_side_tools_used: 0,
  context_details: { input_tokens, output_tokens: output_tokens + 7 }
})

/** A conversation with that stand-in, counted and kept from one message to the next the way the app does it, from the numbers `stats` on. */
async function withGrok(answers: Grok[], window = 500_000, stats = emptyStats()) {
  const service = await fakeService((_seen, count) => {
    const { usage, searched = 0, text = 'It rains.', call, cut } = answers[count - 1]
    const items = [
      ...Array.from({ length: searched }, (_, i) => ({ type: 'web_search_call', id: `ws_${count}_${i}`, status: 'completed', action: { type: 'search', query: `question ${i}`, sources: [] } })),
      { type: 'message', id: `msg_${count}`, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] },
      ...(call ? [{ type: 'function_call', id: `fc_${count}`, call_id: `call_${count}`, name: 'read_file', arguments: '{"path":"a.txt"}', status: 'completed' }] : [])
    ]
    const response = cut ? { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, usage } : { status: 'completed', usage }
    return { body: sse([{ type: 'response.output_text.delta', delta: text } as never, ...items.map((item) => ({ type: 'response.output_item.done', item }) as never), { type: cut ? 'response.incomplete' : 'response.completed', response } as never]) }
  })
  const messages: ChatMessage[] = []
  const measured: StepMeasure[] = []
  const compactions: CompactionDone[] = []
  return {
    messages,
    measured,
    compactions,
    requests: () => service.posts().length,
    stats: () => stats,
    replies: () => messages.filter((m) => m.role === 'assistant'),
    ask: (words: string, more: Partial<Connection> = {}) => {
      messages.push({ role: 'user', content: words })
      const fit = stats.context?.fit
      return turn(connection('openai-responses', service.baseURL, { webSearch: true, ...more }), messages, {
        room: { window, settings: COMPACTION_DEFAULTS, ...(fit ? { fit } : {}) },
        stats: {
          step: (measure) => {
            measured.push(measure)
            stats = addStep(stats, measure)
          },
          tool: () => {},
          compacted: (done) => {
            compactions.push(done)
            stats = addCompaction(stats, done)
          }
        }
      })
    }
  }
}

test('a long search of Grok does not count as a full context: it holds what the last round read and wrote, and the cost stays the whole of it', async () => {
  const talk = await withGrok([{ usage: plainly(4465, 1152, 87, 86) }, { usage: SEARCHED, searched: 3 }, { usage: plainly(13_412, 1152, 106, 90) }])
  assert.deepEqual((await talk.ask('Hello')).errors, [])
  const first = talk.stats().context
  assert.equal(first?.tokens, 4552)
  assert.deepEqual((await talk.ask('How is the weather?')).errors, [])
  const second = talk.stats().context
  assert.equal(second?.tokens, 13_423)

  // What it weighed when it was made is not told. It is taken to be the request before, its reply and
  // the new words; the rest came with the reply, and is what that weighs from then on.
  const { sent = 0, carried = 0, expected, usage } = talk.measured[1]
  assert.ok(sent >= 4552 && sent < 4572, `${sent}`)
  assert.deepEqual([sent + carried, expected, talk.replies()[1].origin?.tokens], [13_423, true, carried])
  assert.deepEqual(usage, { input: 8559, cacheRead: 25_728, output: 1021, reasoning: 640 })
  // Nothing is learned from that of how far the guesses are off.
  assert.deepEqual({ ...second?.fit, last: null }, { ...first?.fit, last: null })

  // The next request was counted at 13,412 with the new words in it: eleven less than was held.
  await talk.ask('And tomorrow?')
  assert.equal(talk.stats().context?.tokens, 13_518)
  assert.deepEqual([talk.measured.map((m) => m.expected), talk.requests()], [[undefined, true, undefined], 3])
  assert.deepEqual(talk.stats().usage, { input: 24_132, cacheRead: 28_032, output: 1214, reasoning: 816 })
})

test('what is added behind a search of Grok is weighed against what the context held', async () => {
  // A thousand guessed tokens are added, and the count grows by 900.
  const talk = await withGrok([{ usage: plainly(4465, 0, 87, 0) }, { usage: SEARCHED, searched: 3 }, { usage: plainly(14_323, 0, 50, 0) }])
  for (const words of ['Hello', 'How is the weather?', 'x'.repeat(4000)]) await talk.ask(words)
  assert.deepEqual([talk.stats().context?.fit?.said, talk.stats().context?.fit?.learned], [0.9, true])

  // More was expected of a first message than the context held in the end: then that is all it can have weighed.
  const long = await withGrok([{ usage: SEARCHED, searched: 3 }])
  await long.ask('x'.repeat(80_000))
  assert.deepEqual([long.measured[0].sent, long.measured[0].carried, long.stats().context?.tokens, long.stats().context?.fit?.last?.tokens], [13_423, 0, 13_423, 13_423])
})

test('what Grok found is shown as that from the first message on, for as long as it goes back', async () => {
  const later = plainly(13_412, 1152, 106, 90)
  const talk = await withGrok([{ usage: SEARCHED, searched: 3 }, { usage: later }, { usage: plainly(4600, 0, 50, 0) }, { usage: plainly(4700, 0, 50, 0) }, { usage: later }])
  /** What is shown of the instructions and tools, what they are guessed at, and what is shown with the thinking. */
  const shown = () => {
    const context = talk.stats().context!
    const parts = new Map(contextView(context, 500_000, true).parts.map((p) => [p.part, p.tokens]))
    const own = (['tools', 'system'] as const).map((part) => [parts.get(part), context.parts[part]])
    return { own, rest: parts.get('thinking'), all: [...parts.values()].reduce((sum, n) => sum + n, 0) }
  }
  await talk.ask('How is the weather?')
  const first = shown()
  for (const [weight, guess] of first.own) assert.equal(weight, guess)
  assert.deepEqual([talk.measured[0].found, first.all], [true, 13_423])
  assert.ok(first.rest! > 13_423 - 1.05 * first.own.reduce((sum, [weight]) => sum + weight!, 0), `${first.rest}`)
  // The next request brings it again, and says no more of the tools than that one did.
  await talk.ask('And tomorrow?')
  assert.deepEqual([talk.measured[1].found, shown().own, shown().all], [true, first.own, 13_518])

  // It stays behind where the next request may not search, or goes to another model. Back with this one, it is there again.
  await talk.ask('Thanks', { webSearch: false })
  await talk.ask('Thanks', { model: 'grok-other' })
  await talk.ask('And on Sunday?')
  assert.deepEqual(talk.measured.map((m) => m.found), [true, true, undefined, undefined, true])
  // What the tools weigh by themselves was never seen in all of it. It was where the first reply did not search.
  assert.deepEqual(talk.measured.map((m) => m.unseen), [true, true, true, true, true])
  const seen = await withGrok([{ usage: plainly(4465, 0, 87, 0) }, { usage: SEARCHED, searched: 3 }, { usage: later }])
  for (const words of ['Hello', 'How is the weather?', 'And tomorrow?']) await seen.ask(words)
  assert.deepEqual(seen.measured.map((m) => [m.found, m.unseen]), [[undefined, undefined], [true, undefined], [true, undefined]])
  assert.ok(seen.stats().context?.fit?.pinned)

  // Of a service that does not tell the last round apart, nobody knows what its count holds: it is shown as before.
  const silent = await withGrok([SEARCHED, later].map((usage, i) => ({ usage: { ...usage, context_details: undefined }, searched: i ? 0 : 3 })))
  await silent.ask('How is the weather?')
  await silent.ask('And tomorrow?')
  assert.deepEqual(silent.measured.map((m) => [m.found, m.unseen]), [[undefined, undefined], [undefined, undefined]])
})

test('a conversation with Grok that an earlier version counted wrong is right again from the next reply on', async () => {
  const before = await withGrok([{ usage: SEARCHED, searched: 3 }])
  await before.ask('How is the weather?')
  // As 0.1.0-r.18 kept it: the sum of all that was read, for the size of the context as well as for the weight of the tools.
  const { sent: _sent, expected: _expected, carried: _carried, found: _found, ...old } = before.measured[0]
  for (const searched of [0, 3]) {
    const talk = await withGrok([{ usage: searched ? { ...SEARCHED, context_details: { input_tokens: 14_000, output_tokens: 300 } } : plainly(13_412, 1152, 106, 90), searched }], 500_000, addStep(emptyStats(), old))
    talk.messages.push(...structuredClone(before.messages))
    const wrong = talk.stats().context!
    assert.deepEqual([wrong.tokens, wrong.fit?.base, wrong.fit?.pinned !== undefined], [35_308, 8, true])
    assert.deepEqual((await talk.ask('And tomorrow?')).errors, [])
    const { tokens, fit, found, parts } = talk.stats().context!
    assert.deepEqual([tokens, fit?.pinned, found, talk.requests()], [searched ? 14_300 : 13_518, undefined, true, 1])
    const view = contextView(talk.stats().context!, 500_000, true).parts
    assert.equal(view.find((p) => p.part === 'tools')?.tokens, parts.tools)
  }

  // Within the turn as well: where its next request needs room, what that is to weigh does not go by the old numbers.
  const talk = await withGrok([{ usage: plainly(13_412, 0, 36_000, 0), call: true, text: 'x'.repeat(144_000) }, { text: 'A summary.' }, { usage: plainly(9000, 0, 50, 0) }], 60_000, addStep(emptyStats(), old))
  talk.messages.push(...structuredClone(before.messages))
  assert.deepEqual((await talk.ask('And tomorrow?')).errors, [])
  assert.deepEqual([talk.requests(), talk.compactions.length, talk.compactions[0]?.fit?.pinned], [3, 1, undefined])
})

test('a conversation with Grok is summed up once the last round has filled the context, and not for what a search read on the way', async () => {
  // Room is made from 32,000 on: under what the search read in all, and over what the context holds.
  let talk = await withGrok([{ usage: SEARCHED, searched: 3, call: true }, { usage: plainly(13_600, 0, 50, 0) }], 40_000)
  let told = await talk.ask('How is the weather?')
  assert.deepEqual([told.errors, talk.requests(), told.events.some((e) => e.type === 'compacting')], [[], 2, false])

  const full = { ...SEARCHED, input_tokens: 90_000, context_details: { input_tokens: 33_000, output_tokens: 725 } }
  talk = await withGrok([{ usage: full, searched: 3, call: true, text: 'x'.repeat(40_000) }, { text: 'A summary.' }, { usage: plainly(9000, 0, 50, 0) }], 40_000)
  told = await talk.ask('How is the weather?')
  assert.ok(told.events.some((e) => e.type === 'compacting'))

  // Within the turn, too, nothing is learned from it: what the instructions weigh is seen from the next request that is counted.
  talk = await withGrok([{ usage: SEARCHED, searched: 3, call: true, text: 'x'.repeat(40_000) }, { usage: plainly(33_000, 0, 50, 0), call: true }, { text: 'A summary.' }, { usage: plainly(9000, 0, 50, 0) }], 40_000)
  told = await talk.ask('How is the weather?')
  assert.deepEqual([told.errors, talk.requests(), talk.compactions.length, talk.compactions[0]?.fit?.pinned], [[], 4, 1, undefined])
  assert.ok((talk.compactions[0].fit?.base ?? 0) > 1.5, JSON.stringify(talk.compactions[0].fit))
})

test('a reply of Grok that is cut off goes back as its words, without what it had found', async () => {
  const talk = await withGrok([{ usage: plainly(4465, 0, 87, 0) }, { usage: SEARCHED, searched: 3, cut: true }])
  await talk.ask('Hello')
  assert.deepEqual((await talk.ask('How is the weather?')).errors, ['The model ran out of output space before it finished.'])
  const { sent = 0, carried, expected, found } = talk.measured[1]
  assert.deepEqual([sent >= 4552 && sent < 4572, carried, expected, found, talk.replies()[1].origin?.replay], [true, undefined, true, undefined, undefined])
  assert.equal(talk.stats().context?.tokens, sent + 1021)
})

test('after a summary, a reply of Grok that searched does not say what the conversation weighs now', async () => {
  for (const [searched, usage] of [[0, plainly(9000, 0, 50, 0)], [3, SEARCHED]] as const) {
    const talk = await withGrok([{ usage: plainly(4465, 0, 10_000, 0), text: 'x'.repeat(40_000) }, { usage: plainly(33_000, 0, 50, 0) }, { text: 'A summary.' }, { usage, searched }], 40_000)
    await talk.ask('Hello')
    await talk.ask('Go on')
    const told = await talk.ask('How is the weather?')
    assert.deepEqual([told.errors, told.events.some((e) => e.type === 'compacted')], [[], true])
    assert.deepEqual(told.events.flatMap((e) => (e.type === 'compaction_counted' ? [e.after] : [])), searched ? [] : [9000])
    const mark = talk.messages.find((m) => (m as { role: string }).role === 'compaction') as { rough?: boolean } | undefined
    assert.equal(Boolean(mark?.rough), searched > 0, 'a guess stays marked as one')
  }

  // What the first request of all said of the tools still holds, also where no reply is kept beside the summary and the next one searches.
  const talk = await withGrok([{ usage: plainly(4465, 0, 10_000, 0), text: 'x'.repeat(40_000) }, { usage: plainly(20_000, 0, 16_000, 0), text: 'x'.repeat(64_000) }, { text: 'A summary.' }, { usage: SEARCHED, searched: 3 }], 40_000)
  await talk.ask('Hello')
  await talk.ask('Go on')
  const before = talk.stats().context?.fit
  await talk.ask('How is the weather?')
  const [last, after] = [talk.measured.at(-1), talk.stats().context?.fit]
  assert.deepEqual([talk.compactions.length, last?.fresh, last?.found, last?.unseen], [1, true, true, undefined])
  assert.ok(before?.pinned)
  assert.deepEqual([after?.base, after?.pinned], [before.base, before.pinned])
})

test("OpenAI's API is asked for the pages found; a ChatGPT plan keeps its tools grouped, with the search beside them", () => {
  const tools = [{ name: 'read_file', description: 'Reads a file.', parameters: { type: 'object', properties: {} } }]
  const plan = connection('openai-responses', 'https://chatgpt.com/backend-api/codex', { webSearch: true, plan: { token: async () => 't' } })
  const grouped = responsesTools({ tools, connection: plan })
  assert.deepEqual(
    grouped.map((t) => t.type),
    ['namespace', 'web_search']
  )
  assert.deepEqual(responsesTools({ tools, connection: { ...plan, webSearch: false } }).map((t) => t.type), ['namespace'])
})

test("OpenAI's own API is asked for the pages a search found", async () => {
  // The client's address is changed for the request only: what is checked is the field it sends.
  const service = await fakeService(() => ({ body: sse([{ type: 'response.completed', response: { status: 'completed' } } as never]) }))
  const conn = connection('openai-responses', service.baseURL, { webSearch: true })
  const original = conn.baseURL
  // The rule goes by the address; an address of OpenAI's own is pointed at the fake server through fetch.
  const realFetch = globalThis.fetch
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    realFetch(String(input instanceof Request ? input.url : input).replace('https://api.openai.com/v1', original), init)) as typeof fetch
  try {
    await turn({ ...conn, baseURL: 'https://api.openai.com/v1' }, [{ role: 'user', content: 'hi' }])
  } finally {
    globalThis.fetch = realFetch
  }
  assert.deepEqual(service.posts()[0].body.include, ['reasoning.encrypted_content', 'web_search_call.action.sources'])
})

test('a ChatGPT plan is asked for the pages a search found too, and only with the search on', async () => {
  // Tried on the plan route with gpt-6.2-sol on 2026-11-24: the field is taken, and each search came back with its pages.
  const service = await fakeService(() => ({ body: sse([{ type: 'response.completed', response: { status: 'completed' } } as never]) }))
  const plan = connection('openai-responses', service.baseURL, { webSearch: true, plan: { token: async () => 't' } })
  await turn(plan, [{ role: 'user', content: 'hi' }])
  await turn({ ...plan, webSearch: false }, [{ role: 'user', content: 'hi' }])
  assert.deepEqual(
    service.posts().map((p) => p.body.include),
    [['reasoning.encrypted_content', 'web_search_call.action.sources'], ['reasoning.encrypted_content']]
  )
})

/** A stream of Claude's, with server tools among its blocks, and texts that cite what was found: named before the words (`first`) or after them (`then`). */
function claudeStream(blocks: Record<string, any>[]): string {
  const events: { type: string }[] = [
    {
      type: 'message_start',
      message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'model-x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } }
    } as never
  ]
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      const cite = (citation: unknown) => events.push({ type: 'content_block_delta', index, delta: { type: 'citations_delta', citation } } as never)
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '', ...(block.first || block.then ? { citations: [] } : {}) } } as never)
      block.first?.forEach(cite)
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } } as never)
      block.then?.forEach(cite)
    } else if (block.type === 'server_tool_use') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'server_tool_use', id: block.id, name: block.name, input: {} } } as never)
      events.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: block.json.slice(0, 5) } } as never)
      events.push({ type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: block.json.slice(5) } } as never)
    } else {
      events.push({ type: 'content_block_start', index, content_block: block } as never)
    }
    events.push({ type: 'content_block_stop', index } as never)
  })
  events.push({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9, server_tool_use: { web_search_requests: 1 } } } as never)
  events.push({ type: 'message_stop' })
  return sse(events)
}

test("the Messages API: Claude's search is told as it goes, from the call to its results, and kept with the reply", async () => {
  const result = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', title: 'Electron Releases', url: 'https://releases.electronjs.org/', encrypted_content: 'E', page_age: null }] }
  const service = await fakeService((seen) =>
    seen.method === 'GET'
      ? { status: 404, type: 'application/json', body: '{"type":"error","error":{"type":"not_found_error","message":"no"}}' }
      : { body: claudeStream([{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', json: '{"query": "electron latest"}' }, result, { type: 'text', text: 'v45.4.1' }]) }
  )
  const messages: ChatMessage[] = [{ role: 'user', content: 'latest electron?' }]
  const out = await turn(connection('anthropic', service.baseURL, { webSearch: true }), messages)
  assert.deepEqual(out.errors, [])
  assert.deepEqual(
    out.activity.map((a) => [a.status, a.queries, a.sources?.length]),
    [
      ['running', undefined, undefined],
      ['running', ['electron latest'], undefined],
      ['done', ['electron latest'], 1],
      ['done', ['electron latest'], 1],
      ['done', ['electron latest'], 1]
    ]
  )
  const reply = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  assert.equal(reply.content, 'v45.4.1')
  assert.deepEqual(reply.web, [{ id: 'srvtoolu_1', kind: 'search', queries: ['electron latest'], status: 'done', sources: [{ url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] }])
  // A gateway is not sent the server tools: this address is not Anthropic's own.
  assert.equal(service.posts()[0].body.tools.some((t: { type?: string }) => t.type?.startsWith('web_')), false)
})

/** A passage of a page of Claude's search, as a block of its reply names it. */
const passage = (url: string, title: string | null, n = 1) => ({ type: 'web_search_result_location', url, title, encrypted_index: `E${n}`, cited_text: 'As the page says.' })

test("the pages Claude's answer rests on are told as it names them, and kept beside its words", async () => {
  const a = passage('https://a.example/1', 'Page\nA')
  const b = passage('https://b.example/', null, 2)
  const blocks = [
    { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', json: '{"query": "electron latest"}' },
    { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', title: 'A', url: 'https://a.example/1', encrypted_content: 'E', page_age: null }] },
    { type: 'text', text: 'Here is what I found [1]: ' },
    { type: 'text', text: 'Electron 45 is the latest', first: [a, b, passage('https://a.example/1', 'Page A', 3)] },
    { type: 'text', text: '. ' },
    // A passage of a document says nothing of where that came from; an address that is no page on the web is not kept.
    { type: 'text', text: 'It is from May', then: [{ type: 'page_location', cited_text: 'x', document_index: 0, document_title: 'Doc', start_page_number: 1, end_page_number: 2 }, passage('javascript:alert(1)', 'Odd', 4), b] },
    { type: 'text', text: '.' }
  ]
  const service = await fakeService((seen) =>
    seen.method === 'GET'
      ? { status: 404, type: 'application/json', body: '{"type":"error","error":{"type":"not_found_error","message":"no"}}' }
      : { body: claudeStream(blocks) }
  )
  const messages: ChatMessage[] = [{ role: 'user', content: 'latest electron?' }]
  const out = await turn(connection('anthropic', service.baseURL, { webSearch: true }), messages)
  assert.deepEqual(out.errors, [])
  const reply = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  // Its words are what the model wrote, with nothing put into them; what it wrote there itself is no source.
  const said = 'Here is what I found [1]: Electron 45 is the latest. It is from May.'
  assert.equal(reply.content, said)
  const pages = [{ url: 'https://a.example/1', title: 'Page A' }, { url: 'https://b.example/' }, { title: 'Odd' }]
  const [first, second] = [said.indexOf('. It'), said.length - 1]
  assert.deepEqual(reply.cited, { pages, marks: [{ at: first, page: 0 }, { at: first, page: 1 }, { at: second, page: 2 }, { at: second, page: 1 }] })
  const told = out.events.filter((e) => e.type === 'cited' || e.type === 'text_delta').map((e) => (e.type === 'cited' ? e.cited : e.type === 'text_delta' ? e.text : ''))
  assert.deepEqual(told, [
    blocks[2].text,
    blocks[3].text,
    { pages: pages.slice(0, 2), marks: [{ at: first, page: 0 }, { at: first, page: 1 }] },
    '. ',
    blocks[5].text,
    reply.cited,
    '.'
  ])
  // The service gets its own blocks back as they came.
  const replayed = reply.origin?.replay as { type: string; citations?: unknown[] }[]
  assert.deepEqual(replayed.filter((block) => block.citations?.length).map((block) => block.citations), [blocks[3].first, blocks[5].then])
})

test('an answer that was stopped keeps the sources of the words it had come to', async () => {
  const server = http.createServer((req, res) => {
    if (req.method === 'GET') return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"not_found_error","message":"no"}}')
    // The stream stays open in the middle of a block, until the person stops it.
    const whole = claudeStream([{ type: 'text', text: 'It rains', first: [passage('https://a.example/', 'A')] }, { type: 'text', text: ' and the wind', first: [passage('https://b.example/', 'B')] }])
    res.writeHead(200, { 'content-type': 'text/event-stream' }).write(whole.slice(0, whole.lastIndexOf('event: content_block_stop')))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  after(() => void server.closeAllConnections(), { timeout: 2000 })
  after(() => void server.close())
  const stop = new AbortController()
  const messages: ChatMessage[] = [{ role: 'user', content: 'weather?' }]
  const events: AgentEvent[] = []
  await turn(connection('anthropic', `http://127.0.0.1:${(server.address() as AddressInfo).port}`), messages, {
    signal: stop.signal,
    emit: (e) => {
      events.push(e)
      if (e.type === 'text_delta' && e.text === ' and the wind') stop.abort()
    }
  })
  const reply = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  assert.equal(reply.content, 'It rains and the wind')
  assert.deepEqual(reply.cited, { pages: [{ url: 'https://a.example/', title: 'A' }, { url: 'https://b.example/', title: 'B' }], marks: [{ at: 8, page: 0 }, { at: 21, page: 1 }] })
  assert.deepEqual(events.filter((e) => e.type === 'cited').at(-1), { type: 'cited', cited: reply.cited })
})

test('what a reply cites is for the person: no service is sent it', () => {
  const reply: ChatMessage = { role: 'assistant', content: 'It rains.', cited: { pages: [{ url: 'https://cited.example/', title: 'CITED' }], marks: [{ at: 8, page: 0 }] }, origin: { provider: 'other', kind: 'anthropic', model: 'm' } }
  const messages: ChatMessage[] = [{ role: 'user', content: 'weather?' }, reply, { role: 'user', content: 'and now?' }]
  const request = (kind: ProviderKind, baseURL: string): ModelRequest => ({ connection: connection(kind, baseURL), system: 's', messages, tools: [], signal: new AbortController().signal, onText: () => {}, onReasoning: () => {} })
  const sent = [
    anthropicParams(request('anthropic', 'https://api.anthropic.com'), null),
    chatMessages(request('openai-chat', 'https://api.deepseek.com')),
    responsesInput(request('openai-responses', 'https://api.openai.com/v1')),
    geminiContents(request('gemini', 'https://generativelanguage.googleapis.com/v1beta'))
  ].map((body) => JSON.stringify(body))
  for (const body of sent) {
    assert.ok(body.includes('It rains.'), body)
    assert.ok(!/cited/i.test(body), body)
  }
  // It is gone before any of them, or a plugin that watches, is handed the conversation; what is kept has it still.
  const { cited, ...said } = reply as Extract<ChatMessage, { role: 'assistant' }>
  assert.deepEqual(sendable(messages), [messages[0], said, messages[2]])
  assert.ok(cited && 'cited' in messages[1])
  // Only a page of the search is a source, whatever else a service names.
  for (const other of [null, 'x', [], {}, { type: 'char_location', url: 'https://a.example/', title: 'A' }, { type: 'web_search_result_location' }]) assert.equal(claudeCitation(other), null)
})

test("Claude's own API gets the search tools, and a reply goes back without its search when they are off", () => {
  const reply: ChatMessage = {
    role: 'assistant',
    content: 'v45.4.1',
    web: [{ id: 'srvtoolu_1', kind: 'search', queries: ['electron'], status: 'done', sources: [{ url: 'https://x', title: 'X' }] }],
    origin: {
      provider: 'p1',
      kind: 'anthropic',
      model: 'model-x',
      replay: [
        { type: 'thinking', thinking: 'Search.', signature: 'SIG' },
        { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'electron' } },
        { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [] },
        { type: 'text', text: 'v45.4.1', citations: [{ type: 'web_search_result_location', url: 'https://x', title: 'x', cited_text: 'c', encrypted_index: 'E' }] }
      ]
    }
  }
  const request = (webSearch: boolean): ModelRequest => ({
    connection: connection('anthropic', 'https://api.anthropic.com', { webSearch }),
    system: 's',
    messages: [{ role: 'user', content: 'q' }, reply, { role: 'user', content: 'and 44?' }],
    tools: [{ name: 'read_file', description: 'Reads a file.', parameters: { type: 'object', properties: {} } }],
    signal: new AbortController().signal,
    onText: () => {},
    onReasoning: () => {}
  })
  const on = anthropicParams(request(true), null) as any
  assert.deepEqual(
    on.tools.map((t: { type?: string; name: string }) => t.type ?? t.name),
    ['web_search_20250305', 'web_fetch_20250910', 'read_file']
  )
  assert.equal(on.messages[1].content.length, 4)
  const off = anthropicParams(request(false), null) as any
  assert.deepEqual(
    off.tools.map((t: { name: string }) => t.name),
    ['read_file']
  )
  // The search is told in words where it stood, its results and the citations into them go.
  assert.deepEqual(off.messages[1].content, [
    { type: 'thinking', thinking: 'Search.', signature: 'SIG' },
    { type: 'text', text: '[Earlier you searched the web for "electron" and read the results; they are not repeated here. Pages found: X <https://x>]' },
    { type: 'text', text: 'v45.4.1' }
  ])
  // A thinking block whose conversation changed since (as it does when search is switched off) is left out, not refused.
  assert.deepEqual(off.thinking.block_binding, { prefix_mismatch_behavior: 'drop_block' })
  assert.ok(off.betas.includes('thinking-binding-controls-2026-08-01'))
})

test("DeepSeek's reserved tool names: the app's search goes by another name while DeepSeek's own search is on", async () => {
  const service = await fakeService((_seen, count) => ({
    body:
      count === 1
        ? chatSse([{ role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'search_files', arguments: '{"pattern":"hello"}' } }] }, {}])
        : chatSse([{ role: 'assistant', content: 'Found it in a.txt.' }, {}])
  }))
  const messages: ChatMessage[] = [{ role: 'user', content: 'where is hello?' }]
  const out = await turn(connection('openai-chat', service.baseURL, { webSearch: true }), messages)
  assert.deepEqual(out.errors, [])
  const [first, second] = service.posts()
  const names = first.body.tools.map((t: { type: string; function?: { name: string } }) => t.function?.name ?? t.type)
  assert.ok(names.includes('search_files') && !names.includes('search'))
  // The call is the app's search tool, run as such, and goes back under the name the service knows.
  assert.equal((messages[1] as Extract<ChatMessage, { role: 'assistant' }>).tool_calls?.[0].name, 'search')
  assert.match(messages[2].role === 'tool' ? messages[2].content : '', /a\.txt/)
  assert.equal(second.body.messages.find((m: { role: string }) => m.role === 'assistant').tool_calls[0].function.name, 'search_files')
  // Without DeepSeek's search the names are what they are.
  const plain = chatMessages({ messages, system: 's', connection: connection('openai-chat', service.baseURL) })
  assert.equal((plain.find((m) => m.role === 'assistant') as any).tool_calls[0].function.name, 'search')
})

test("chat completions: DeepSeek's search goes out as a tool, and what it found is kept with the reply", async () => {
  const calls = [{ index: 0, calls: [{ index: 0, id: 'srvtoolu_ds_00_a', action: { type: 'search', queries: ['electron latest'] }, status: 'completed', sources: [{ type: 'url', url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] }] }]
  const service = await fakeService(() => ({
    body: chatSse([
      { role: 'assistant', reasoning_content: 'Search first.' },
      { content: 'v45.4.1' },
      { annotations: [{ type: 'url_citation', url_citation: { url: 'https://releases.electronjs.org/', title: 'Electron Releases', start_index: 0, end_index: 7 } }], server_tool_calls: calls },
      {}
    ])
  }))
  const messages: ChatMessage[] = [{ role: 'user', content: 'latest electron?' }]
  const out = await turn(connection('openai-chat', service.baseURL, { webSearch: true }), messages)
  assert.deepEqual(out.errors, [])
  const [first] = service.posts()
  assert.deepEqual(first.body.tools.at(-1), { type: 'deepseek_web_search' })
  assert.ok(first.body.tools.some((t: { type: string; function?: { name: string } }) => t.function?.name === 'read_file'))
  const reply = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  assert.equal(reply.content, 'v45.4.1')
  assert.deepEqual(reply.web, [{ id: 'srvtoolu_ds_00_a', kind: 'search', queries: ['electron latest'], status: 'done', sources: [{ url: 'https://releases.electronjs.org/', title: 'Electron Releases' }] }])
  assert.deepEqual(out.activity.map((a) => a.status), ['done'])
})

test('a summary of the conversation is never asked for with a search', async () => {
  const service = await fakeService(() => ({ body: chatSse([{ role: 'assistant', content: 'ok' }, {}]) }))
  await turn(connection('openai-chat', service.baseURL, { webSearch: false }), [{ role: 'user', content: 'hi' }])
  assert.equal(service.posts()[0].body.tools.some((t: { type: string }) => t.type === 'deepseek_web_search'), false)
  assert.doesNotMatch(systemPrompt({ workspace: 'w' }), /search the web/)
  assert.match(systemPrompt({ workspace: 'w', webSearch: true }), /search the web and read pages/)
  // Said outright: told only that it could search, DeepSeek at times answered that it had no web access.
  assert.match(systemPrompt({ workspace: 'w', webSearch: true }), /you do have internet access/)
})

// The line on the search as it stood before DeepSeek got one of its own (D42): for every other
// service it stays so, byte for byte.
const SEARCH_LINE =
  "- Web search is on in this conversation. Besides this app's tools for files and commands, the service you run on gives you its own tools to search the web and read pages, so you do have internet access. Use them whenever the answer may have changed since your training or you are not sure, and name the pages you relied on."
// DeepSeek's, with no tools of a connected service in the request, and with some.
const TWO_GROUPS =
  "- Web search is on in this conversation. You have two groups of tools here, and you can call both directly: every function defined in this request (this app's tools for files and commands), and the tools that the service you run on adds by itself to search the web and read pages (search, image_search, open, find), so you do have internet access. That second group does not replace the first: a function defined in this request is there and works. Use the web tools whenever the answer may have changed since your training or you are not sure, and name the pages you relied on."
const TWO_GROUPS_AND_SERVICES =
  "- Web search is on in this conversation. You have two groups of tools here, and you can call both directly: every function defined in this request (this app's tools for files and commands, and the tools of connected services, whose names begin with mcp__), and the tools that the service you run on adds by itself to search the web and read pages (search, image_search, open, find), so you do have internet access. That second group does not replace the first: a function defined in this request is there and works. Use the web tools whenever the answer may have changed since your training or you are not sure, and name the pages you relied on. For what a connected service holds, such as the user's own repositories, call that service's tools instead of searching the web."
/** The line on the search in a system prompt, if it has one. */
const searchLineOf = (prompt: string): string | undefined => prompt.split('\n').find((line) => line.startsWith('- Web search is on'))

test("the line on the search: the one for DeepSeek's tells of two groups of tools, the others' is as it was", () => {
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w' })), undefined, 'no search, no line')
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', searchAddsTools: true, serviceTools: true })), undefined, 'nor without the search, whatever else is so')
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', webSearch: true })), SEARCH_LINE)
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', webSearch: true, serviceTools: true })), SEARCH_LINE, 'tools of a connected service change nothing in it')
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', webSearch: true, searchAddsTools: true })), TWO_GROUPS)
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', webSearch: true, searchAddsTools: true, serviceTools: true })), TWO_GROUPS_AND_SERVICES)
  // What the line was first written for holds in each: that there is access is said outright.
  for (const line of [SEARCH_LINE, TWO_GROUPS, TWO_GROUPS_AND_SERVICES]) assert.match(line, /so you do have internet access\./)
  // Each is one line of the guidelines and nothing more.
  for (const parts of [{}, { searchAddsTools: true }, { searchAddsTools: true, serviceTools: true }]) {
    const withLine = systemPrompt({ workspace: 'w', webSearch: true, ...parts }).split('\n')
    assert.deepEqual(withLine.filter((line) => !line.startsWith('- Web search is on')), systemPrompt({ workspace: 'w' }).split('\n'))
  }
  // A prompt of the person's own in place of the app's has no such line, as before.
  assert.equal(searchLineOf(systemPrompt({ workspace: 'w', webSearch: true, searchAddsTools: true, serviceTools: true, custom: { text: 'Mine.', replace: true } })), undefined)
})

test("only DeepSeek's search adds tools under names of its own, and they are the names kept free for it", () => {
  assert.deepEqual([...SEARCH_TOOLS_OF_DEEPSEEK], ['search', 'image_search', 'open', 'find'])
  assert.ok(Object.isFrozen(SEARCH_TOOLS_OF_DEEPSEEK))
  // Each is a name the app gives up on the wire while that search is on, and takes back from it.
  const names = wireNames({ webSearch: true })
  for (const name of SEARCH_TOOLS_OF_DEEPSEEK) {
    assert.notEqual(names.out(name), name, name)
    assert.equal(names.back(names.out(name)), name, name)
  }
  assert.equal(addsSearchTools({ kind: 'openai-chat', webSearch: true }), true)
  assert.equal(addsSearchTools({ kind: 'openai-chat', webSearch: false }), false)
  assert.equal(addsSearchTools({ kind: 'openai-chat' }), false)
  for (const kind of ['openai-responses', 'anthropic', 'gemini'] as const) assert.equal(addsSearchTools({ kind, webSearch: true }), false, kind)
})

test('a request tells of two groups of tools to DeepSeek alone, and of a connected service only where its tools are in the request', async () => {
  const chat = await fakeService(() => ({ body: chatSse([{ role: 'assistant', content: 'ok' }, {}]) }))
  const hi = (): ChatMessage[] => [{ role: 'user', content: 'hi' }]
  const withService = new ToolRegistry()
  registerBuiltinTools(withService)
  withService.register({ name: 'mcp__demo__list_things', description: 'WORDS A SERVER GAVE', run: () => 'none' }, 'demo')
  assert.deepEqual((await turn(connection('openai-chat', chat.baseURL, { webSearch: true }), hi())).errors, [])
  assert.deepEqual((await turn(connection('openai-chat', chat.baseURL, { webSearch: true }), hi(), { tools: withService })).errors, [])
  assert.deepEqual((await turn(connection('openai-chat', chat.baseURL), hi(), { tools: withService })).errors, [])
  const [alone, both, off] = chat.posts().map((post) => String(post.body.messages[0].content))
  assert.equal(searchLineOf(alone), TWO_GROUPS)
  assert.equal(searchLineOf(both), TWO_GROUPS_AND_SERVICES)
  assert.equal(searchLineOf(off), undefined)
  // The tool is in the request. Of what a server gave, nothing is in the instructions: not its name, not its words.
  const functions = (post: { body: { tools: { function?: { name: string; description: string } }[] } }) => post.body.tools.flatMap((tool) => (tool.function ? [tool.function] : []))
  assert.deepEqual(
    functions(chat.posts()[1]).filter((f) => f.name.startsWith('mcp__')),
    [{ name: 'mcp__demo__list_things', description: 'WORDS A SERVER GAVE', parameters: { type: 'object', properties: {} } }]
  )
  assert.doesNotMatch(both, /list_things|WORDS A SERVER GAVE/)
  // The functions of the request are the same with the line and without it.
  assert.deepEqual(functions(chat.posts()[1]).map((f) => f.name).sort(), functions(chat.posts()[2]).map((f) => (f.name === 'search' ? 'search_files' : f.name)).sort())
  // Another service's own search, with the same tools in the request: the line as it was.
  const answer = { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }
  const responses = await fakeService(() => ({
    body: sse([
      { type: 'response.created' },
      { type: 'response.output_text.delta', delta: 'ok' } as never,
      { type: 'response.output_item.done', item: answer } as never,
      { type: 'response.completed', response: { status: 'completed' } } as never
    ])
  }))
  assert.deepEqual((await turn(connection('openai-responses', responses.baseURL, { webSearch: true }), hi(), { tools: withService })).errors, [])
  assert.equal(searchLineOf(String(responses.posts()[0].body.instructions)), SEARCH_LINE)
})

test("DeepSeek's search waits while thinking is off, and the switch stays as it was", () => {
  // DeepSeek refuses its search beside the app's tools without thinking: 400 "client tools can
  // only be used together with `deepseek_web_search` in thinking mode" (2026-11-24).
  assert.equal(searchWorksAt('deepseek', 'none'), false)
  for (const effort of ['default', 'low', 'high', 'max'] as const) assert.equal(searchWorksAt('deepseek', effort), true)
  assert.equal(searchWorksAt('anthropic', 'none'), true)
  assert.equal(searchWorksAt('openai', 'none'), true)
  assert.equal(searchWorksAt(undefined, 'high'), false)
  // What the connection is made from (store.ts): the switch is kept, and the search goes out again once thinking is on.
  let settings = model.readSettings({
    providers: [{ id: 'ds', name: 'DeepSeek', kind: 'openai-chat', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash', search: ['deepseek-flash'] }],
    activeProviderId: 'ds'
  })
  const goes = (): boolean => {
    const provider = settings.providers[0]
    return model.searchOf(provider) && searchWorksAt(webSearchService(provider), model.effortOf(provider))
  }
  settings = model.setEffort(settings, 'none')
  assert.equal(model.toPublic(settings).webSearch, true)
  assert.equal(goes(), false)
  settings = model.setEffort(settings, 'high')
  assert.equal(goes(), true)
})

test("Gemini's signatures on its tool calls are kept and go back with them; a call it did not write gets the stand-in", async () => {
  const service = await fakeService((_seen, count) => ({
    body:
      count === 1
        ? chatSse([
            { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '' }, extra_content: { google: { thought_signature: 'SIG1' } } }] },
            { tool_calls: [{ index: 0, function: { arguments: '{"path":"a.txt"}' } }] },
            {}
          ])
        : chatSse([{ role: 'assistant', content: 'It says hello.' }, {}])
  }))
  const messages: ChatMessage[] = [{ role: 'user', content: 'read a.txt' }]
  const out = await turn(connection('openai-chat', service.baseURL), messages)
  assert.deepEqual(out.errors, [])
  const call = messages[1] as Extract<ChatMessage, { role: 'assistant' }>
  assert.deepEqual(call.origin?.replay, { signatures: { call_1: 'SIG1' } })
  const second = service.posts()[1].body.messages.find((m: { role: string }) => m.role === 'assistant')
  assert.deepEqual(second.tool_calls[0].extra_content, { google: { thought_signature: 'SIG1' } })

  // A conversation another model began: Gemini is given the stand-in on the first call of each reply, and no one else is given anything.
  const other: ChatMessage[] = [
    { role: 'user', content: 'q' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [
        { id: 'call_a', name: 'read_file', arguments: '{}' },
        { id: 'call_b', name: 'list_dir', arguments: '{}' }
      ],
      origin: { provider: 'other', kind: 'openai-chat', model: 'm' }
    },
    { role: 'tool', tool_call_id: 'call_a', content: 'x' },
    { role: 'tool', tool_call_id: 'call_b', content: 'y' }
  ]
  const toGemini = chatMessages({ messages: other, system: 's', connection: connection('openai-chat', 'https://generativelanguage.googleapis.com/v1beta/openai') })
  const sent = toGemini.find((m) => m.role === 'assistant') as any
  assert.deepEqual(
    sent.tool_calls.map((c: { extra_content?: unknown }) => c.extra_content),
    [{ google: { thought_signature: 'skip_thought_signature_validator' } }, undefined]
  )
  const toOthers = chatMessages({ messages: other, system: 's', connection: connection('openai-chat', 'https://api.deepseek.com') })
  assert.ok((toOthers.find((m) => m.role === 'assistant') as any).tool_calls.every((c: object) => !('extra_content' in c)))
})

test('the page shows searches above the reply they belong to, while it is written and once it is kept', () => {
  const running: WebActivity = { id: 's1', kind: 'search', status: 'running' }
  const finished: WebActivity = { id: 's1', kind: 'search', queries: ['q'], status: 'done', sources: [{ url: 'https://a.example' }] }
  let items: Item[] = [{ kind: 'user', text: 'q' }]
  items = itemsReducer(items, { type: 'event', event: { type: 'reasoning_delta', text: 'Let me look.' } })
  items = itemsReducer(items, { type: 'event', event: { type: 'web_activity', activity: running } })
  items = itemsReducer(items, { type: 'event', event: { type: 'web_activity', activity: finished } })
  items = itemsReducer(items, { type: 'event', event: { type: 'text_delta', text: 'Found it.' } })
  items = itemsReducer(items, { type: 'event', event: { type: 'assistant_done' } })
  assert.deepEqual(items, [
    { kind: 'user', text: 'q' },
    { kind: 'web', activity: finished },
    { kind: 'assistant', reasoning: 'Let me look.', text: 'Found it.', open: false }
  ])
  // The same conversation loaded again looks the same.
  const loaded = itemsFromMessages([
    { role: 'user', content: 'q' },
    { role: 'assistant', content: 'Found it.', reasoning_content: 'Let me look.', web: [finished] }
  ])
  assert.deepEqual(loaded.slice(1), items.slice(1))
})

test('the page keeps what a reply cites with its words, while it is written and once it is kept', () => {
  const pages = [{ url: 'https://a.example/', title: 'A' }, { url: 'https://b.example/' }]
  const [some, all] = [{ pages: pages.slice(0, 1), marks: [{ at: 4, page: 0 }] }, { pages, marks: [{ at: 4, page: 0 }, { at: 9, page: 1 }] }]
  let items: Item[] = [{ kind: 'user', text: 'q' }]
  for (const event of [{ type: 'text_delta', text: 'One.' }, { type: 'cited', cited: some }, { type: 'text_delta', text: ' Two.' }, { type: 'cited', cited: all }, { type: 'assistant_done' }] as AgentEvent[]) items = itemsReducer(items, { type: 'event', event })
  assert.deepEqual(items[1], { kind: 'assistant', reasoning: '', text: 'One. Two.', open: false, cited: all })
  // The same conversation loaded again looks the same.
  assert.deepEqual(itemsFromMessages([{ role: 'assistant', content: 'One. Two.', cited: all }]), items.slice(1))
  // Where the file says something else of them, the answer is shown without.
  for (const cited of ['x', { pages }, { pages, marks: [{ at: 99, page: 0 }] }, { pages: 'x', marks: all.marks }] as never[]) {
    assert.deepEqual(itemsFromMessages([{ role: 'assistant', content: 'One. Two.', cited }]), [{ kind: 'assistant', reasoning: '', text: 'One. Two.', open: false }])
  }
  // Told of a reply that is no longer there, it changes nothing.
  assert.equal(itemsReducer(items, { type: 'event', event: { type: 'cited', cited: some } }), items)
})

test('a search told again in a later step of the turn keeps its one row, where it stood first; the same id in another turn has a row of its own', () => {
  const searched: WebActivity = { id: 's1', kind: 'search', queries: ['q', 'r'], status: 'done', suggestions: '<div/>' }
  // Gemini names a search's pages with the answer that follows the step that searched (gemini.ts).
  const withPages: WebActivity = { ...searched, sources: [{ url: 'https://a.example' }] }
  const later: WebActivity = { id: 's1', kind: 'search', queries: ['next'], status: 'done' }
  const call = { id: 'c1', name: 'read_file', arguments: '{}' }
  const shown = (items: Item[]) => items.map((item) => (item.kind === 'web' ? item.activity : item.kind))
  const expected = ['user', withPages, 'tool', 'assistant', 'user', later, 'assistant']

  const loaded = itemsFromMessages([
    { role: 'user', content: 'q' },
    { role: 'assistant', content: '', tool_calls: [call], web: [searched] },
    { role: 'tool', tool_call_id: 'c1', content: 'x' },
    { role: 'assistant', content: 'Found it.', web: [withPages] },
    { role: 'user', content: 'and next?' },
    { role: 'assistant', content: 'Next.', web: [later] }
  ])
  assert.deepEqual(shown(loaded), expected)

  // As the page is told it while the turns go by, it looks the same.
  const told = (activity: WebActivity): ItemsAction => ({ type: 'event', event: { type: 'web_activity', activity } })
  const steps: ItemsAction[] = [
    { type: 'user', text: 'q' },
    told({ id: 's1', kind: 'search', queries: ['q', 'r'], status: 'running' }),
    told(searched),
    { type: 'event', event: { type: 'assistant_done' } },
    { type: 'event', event: { type: 'tool_start', call } },
    { type: 'event', event: { type: 'tool_result', id: 'c1', output: 'x' } },
    { type: 'event', event: { type: 'text_delta', text: 'Found it.' } },
    told(withPages),
    { type: 'event', event: { type: 'turn_end' } },
    { type: 'user', text: 'and next?' },
    told(later),
    { type: 'event', event: { type: 'text_delta', text: 'Next.' } },
    { type: 'event', event: { type: 'turn_end' } }
  ]
  let live: Item[] = []
  for (const step of steps) live = itemsReducer(live, step)
  assert.deepEqual(shown(live), expected)
})
