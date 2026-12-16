import assert from 'node:assert/strict'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { compactConversation, runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { forInterface, forModel, installInterfaceLanguage, setInterfaceLanguage } from '../src/main/interface-language.ts'
import { FILE_WAITS } from '../src/main/json-file.ts'
import { MemoryService } from '../src/main/memory.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { itemsFromMessages, itemsReducer } from '../src/renderer/src/items.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import type { AgentEvent, CompactionMark, StoredMessage } from '../src/shared/types.ts'
import { tempFolder } from './temp-folders.ts'

const cloud = 'https://cloud.invalid/v1'
const local = 'http://127.0.0.1/v1'
const providers = new Set(['remote'])
const user = (content: string, memoryContext: 'none' | 'shared' | 'local' = 'none'): Extract<StoredMessage, { role: 'user' }> =>
  ({ role: 'user', content, memoryContext })
const reply = (content: string, provider?: string): Extract<StoredMessage, { role: 'assistant' }> =>
  ({ role: 'assistant', content, ...(provider ? { origin: { provider, kind: 'openai-chat', model: 'earlier' } } : {}) })
const summary = (sent: string): CompactionMark =>
  ({ role: 'compaction', at: 1, before: 100, after: 10, summary: { text: sent, sent, covers: 2, said: 1, files: 0 } })
const room = { window: 4000, settings: COMPACTION_DEFAULTS }

function turn(messages: StoredMessage[], events: AgentEvent[] = [], baseURL = cloud): TurnOptions {
  return {
    connection: { kind: 'openai-chat', provider: baseURL === local ? 'home' : 'remote', model: 'test-model', baseURL, apiKey: 'test', reasoningEffort: 'default' },
    workspace: '', messages, signal: new AbortController().signal, tools: new ToolRegistry(), alwaysAllowed: new Set(),
    remoteProviders: providers, checkpoint() {}, emit: (event) => events.push(event), requestPermission: async () => 'deny'
  }
}

interface RequestBody { messages: { role: string; content: string }[] }

function requestsOf(t: TestContext): RequestBody[] {
  const requests: RequestBody[] = []
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const body = await new Request(input, init).json() as RequestBody
    requests.push(body)
    const content = body.messages[0].content.startsWith('You write the summary') ? 'tested summary' : 'answered'
    return new Response('data: ' + JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) + '\n\ndata: [DONE]\n\n',
      { headers: { 'content-type': 'text/event-stream' } })
  })
  return requests
}

for (const origin of ['remote', 'home', 'removed', undefined]) {
  test('the complete legacy history behind a summary is judged together: ' + String(origin), async (t) => {
    const requests = requestsOf(t)
    const latest = user('new question')
    const messages: StoredMessage[] = [
      { role: 'user', content: 'historical text' }, reply('first reply', origin),
      { role: 'tool', tool_call_id: 'old', content: 'archived result', cleared: 'result was cleared' },
      { role: 'plugin', plugin: 'notes', name: 'note', content: 'plugin message', at: 1 },
      { role: 'user', content: 'later old question' }, reply('a remote paraphrase', 'remote'),
      summary('legacy summary'), { role: 'user', content: 'still unanswered' }, latest
    ]
    await runTurn(turn(messages))
    assert.equal(requests.length, 1)
    const firstUser = requests[0].messages.find((m) => m.role === 'user')!
    assert.match(JSON.stringify(requests[0]), /new question/)
    if (origin === 'remote') {
      assert.equal(latest.memoryContextStart, undefined)
      assert.ok(firstUser.content.startsWith('legacy summary'))
      assert.match(JSON.stringify(requests[0]), /still unanswered/)
      assert.doesNotMatch(JSON.stringify(requests[0]), /historical text/)
    } else {
      assert.deepEqual(latest.memoryContextStart, { model: 'test-model', reason: 'local' })
      assert.equal(firstUser.content, 'new question')
      assert.doesNotMatch(JSON.stringify(requests[0]), /legacy summary|historical text|remote paraphrase|still unanswered/)
    }
  })
}

test('a permitted local model can reopen history and manual compaction stays behind the last boundary', async (t) => {
  const requests = requestsOf(t)
  const messages: StoredMessage[] = [user('private-original', 'local')]
  const events: AgentEvent[] = []
  await runTurn(turn(messages, events, local))
  const firstCloud = user('first-cloud')
  messages.push(firstCloud)
  await runTurn(turn(messages, events))
  assert.doesNotMatch(JSON.stringify(requests[1]), /private-original/)
  const notice = events.find((e) => e.type === 'notice' && e.code === 'memory-context-restarted')
  assert.ok(notice?.type === 'notice')
  assert.equal(notice.message, '前面的对话可能用过只给本机或局域网里的模型用的记忆，不能发给云端模型。所以「test-model」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。')
  const storedNotice = itemsFromMessages(structuredClone(messages)).find((item) => item.kind === 'notice')
  assert.deepEqual(itemsReducer([], { type: 'event', event: notice }), [storedNotice])

  const restored = user('local-resumed')
  messages.push(restored)
  await runTurn(turn(messages, events, local))
  assert.match(JSON.stringify(requests[2]), /private-original/)
  assert.match(JSON.stringify(requests[2]), /first-cloud/)
  assert.equal(restored.memoryContext, 'local')
  assert.ok(firstCloud.memoryContextStart)
  assert.equal(restored.memoryContextStart, undefined)
  assert.deepEqual(await compactConversation({ ...turn(messages, events, local), room }), { done: false, withheldFor: 'test-model' })
  assert.equal(requests.length, 3)

  const current = user('newest-cloud')
  const reloaded = structuredClone(messages)
  reloaded.push(current)
  await runTurn(turn(reloaded, events))
  assert.deepEqual(current.memoryContextStart, { model: 'test-model', reason: 'local' })
  assert.equal(requests[3].messages.find((m) => m.role === 'user')?.content, 'newest-cloud')
  assert.doesNotMatch(JSON.stringify(requests[3]), /private-original|first-cloud|local-resumed/)
})

test('unknown settings stop a send before any request and a healthy retry can use the shared history', async (t) => {
  const requests = requestsOf(t)
  const current: Extract<StoredMessage, { role: 'user' }> = { role: 'user', content: 'try-send' }
  const previous = [user('shared-earlier', 'shared'), reply('earlier answer', 'remote')]
  const messages: StoredMessage[] = [...previous, current]
  const events: AgentEvent[] = []
  let saved: StoredMessage[] = []
  await runTurn({ ...turn(messages, events), memoryHistory: 'unknown', checkpoint: () => { saved = structuredClone(messages) } })
  assert.equal(requests.length, 0)
  assert.deepEqual(events.map((e) => e.type), ['error', 'turn_end'])
  assert.deepEqual(events[0], { type: 'error', message: '记忆的设置暂时读不到，看不出前面的对话能不能发给「test-model」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。' })
  assert.deepEqual(current, user('try-send'))
  assert.deepEqual(saved, [...previous, user('try-send')])
  messages.push(user('retry'))
  await runTurn(turn(messages))
  assert.match(JSON.stringify(requests[0]), /shared-earlier/)
  // As the notice says (D26): kept in the conversation, the message is one of the earlier ones of the next turn, once.
  assert.equal(JSON.stringify(requests[0]).split('try-send').length - 1, 1)

  const clean = user('no memory here')
  await runTurn({ ...turn([user('safe earlier'), reply('ordinary'), clean]), memoryHistory: 'unknown' })
  assert.match(JSON.stringify(requests[1]), /safe earlier/)
  assert.equal(clean.memoryContextStart, undefined)
  const definite = user('safe cloud turn')
  await runTurn({ ...turn([user('private-before', 'local'), definite]), memoryHistory: 'unknown' })
  assert.deepEqual(definite.memoryContextStart, { model: 'test-model', reason: 'local' })
  assert.doesNotMatch(JSON.stringify(requests[2]), /private-before/)
})

test('global disable, a failed preparation and a temporary or broken settings file have distinct outcomes', async (t) => {
  const dir = await tempFolder('starbench-history-settings-', t)
  const file = path.join(dir, 'settings.json')
  await mkdir(file)
  const kept = { waits: { first: 0, again: 0 } }
  const make = () => new MemoryService({ dir, windows: false, kept, emit() {} })
  const service = make()
  const tools = new ToolRegistry()
  const source = { session: 'history', workspace: dir, model: 'test-model', provider: { id: 'remote', local: false } }
  const prepare = (plain = false) => service.forRequest(source, tools, plain)
  // No note was kept to this computer after it could be shared (memory-tightened.ts): told with every answer.
  const memoryTightened = { notes: new Map(), before: null }
  assert.equal((await prepare()).memoryHistory, 'unknown')
  assert.equal((await prepare(true)).memoryHistory, 'unknown')
  await rm(file, { recursive: true })
  await service.setProviderMode('disabled', 'off')
  await service.setEnabled(false)
  assert.deepEqual(await prepare(), { tools, memoryHistory: 'allowed', memoryTightened })
  assert.deepEqual(await service.forRequest({ ...source, provider: { id: 'disabled', local: false } }, tools), { tools, memoryHistory: 'off', memoryTightened })
  const requests = requestsOf(t)
  const current = user('global switch off')
  await runTurn({ ...turn([user('shared-before', 'shared'), current]), ...await prepare() })
  assert.match(JSON.stringify(requests[0]), /shared-before/)
  assert.equal(current.memoryContext, 'none')
  assert.equal(current.memoryContextStart, undefined)
  t.mock.method(service, 'forTurn', async () => { throw new Error('notes unavailable') })
  assert.deepEqual(await prepare(), { tools, memoryHistory: 'allowed', memoryTightened })
  assert.equal((await service.forRequest({ ...source, provider: { id: 'disabled', local: true } }, tools)).memoryHistory, 'off')
  t.mock.method(service, 'init', async () => { throw new Error('settings unavailable') })
  assert.deepEqual(await prepare(true), { tools, memoryHistory: 'unknown', memoryTightened })

  const originalWait = FILE_WAITS.broken
  t.after(() => { FILE_WAITS.broken = originalWait })
  FILE_WAITS.broken = 0
  await writeFile(file, '{')
  const broken = make()
  const recovered = await broken.forRequest(source, tools)
  assert.deepEqual(recovered, { tools, memoryHistory: 'allowed', memoryTightened })
  assert.equal((await broken.state()).enabled, false)
  assert.equal(broken.historySetting('disabled'), 'allowed')
})

for (const method of ['manual-local', 'automatic-cloud']) {
  test(method + ' compaction puts the summary in the stored transcript at its bounded position', async (t) => {
    const requests = requestsOf(t)
    const events: AgentEvent[] = []
    const hidden = [user('private-before-boundary', 'local'), reply('private-answer', 'home')]
    const messages: StoredMessage[] = [...hidden]
    const visible = Array.from({ length: 6 }, (_, i) => user('visible-' + i + ' ' + 'x'.repeat(195)))
    visible[0].memoryContextStart = { model: 'test-model', reason: 'local' }
    for (const message of visible) messages.push(message, reply('a'.repeat(2000), 'remote'))
    const next = user('continue after summary')
    if (method === 'manual-local') {
      assert.ok((await compactConversation({ ...turn(messages, events, local), room })).done)
      messages.push(next)
      await runTurn(turn(messages, events))
    } else {
      messages.push(next)
      await runTurn({ ...turn(messages, events), room })
    }
    assert.equal(requests.length, 2)
    const [summaryRequest, nextRequest] = requests
    assert.match(summaryRequest.messages[1].content, /<record>[\s\S]*visible-0/)
    assert.doesNotMatch(JSON.stringify(requests), /private-before-boundary|private-answer/)
    const index = messages.findIndex((m) => m.role === 'compaction')
    const mark = messages[index]
    assert.ok(mark?.role === 'compaction' && mark.summary)
    assert.equal(mark.summary.text, 'tested summary')
    assert.equal(index, hidden.length + mark.summary.covers)
    assert.ok(messages[index + 1]?.role === 'user')
    assert.deepEqual(messages.slice(0, hidden.length), hidden)
    assert.equal(messages[hidden.length], visible[0])
    assert.ok(nextRequest.messages.find((m) => m.role === 'user')?.content.startsWith(mark.summary.sent))
    assert.match(JSON.stringify(nextRequest), /continue after summary/)
    const reported = events.find((e) => e.type === 'compacted')
    assert.ok(reported?.type === 'compacted' && reported.messages[index] === mark)
    const back = user('restored after summary')
    messages.push(back)
    await runTurn(turn(messages, events, local))
    assert.equal(back.memoryContext, 'local')
    assert.ok(requests[2].messages.find((m) => m.role === 'user')?.content.startsWith(mark.summary.sent))
    assert.doesNotMatch(JSON.stringify(requests[2]), /private-before-boundary|private-answer/)
  })
}

test('clearing tool results after a boundary appends the mark and preserves the summary for the next request', async (t) => {
  const requests = requestsOf(t)
  const boundary = user('bounded user')
  boundary.memoryContextStart = { model: 'test-model', reason: 'local' }
  const tool = (id: string): Extract<StoredMessage, { role: 'tool' }> => ({ role: 'tool', tool_call_id: id, content: id + 'x'.repeat(7200) })
  const hidden = tool('hidden-result')
  const visible = tool('visible-result')
  const previousSummary = summary('safe-summary-in-force')
  const messages: StoredMessage[] = [
    user('private-in-original', 'local'), hidden, boundary, reply('permitted', 'remote'), previousSummary,
    user('check'), { ...reply('', 'remote'), tool_calls: [{ id: 'visible-result', name: 'read_file', arguments: '{}' }] }, visible,
    reply('seen', 'remote'), user('last question'), reply('y'.repeat(1500), 'remote')
  ]
  const before = messages.length
  assert.deepEqual(await compactConversation({ ...turn(messages, [], local), room }), { done: true })
  const mark = messages[before]
  assert.equal(messages.length, before + 1)
  assert.ok(mark.role === 'compaction' && mark.cleared === 1 && !mark.summary)
  assert.equal(messages[4], previousSummary)
  assert.match(visible.cleared ?? '', /cleared/)
  assert.equal(hidden.cleared, undefined)
  assert.equal(requests.length, 0)
  messages.push(user('continue after clearing'))
  await runTurn(turn(messages))
  const next = requests[0]
  assert.ok(next.messages.find((m) => m.role === 'user')?.content.startsWith('safe-summary-in-force'))
  assert.equal(next.messages.find((m) => m.role === 'tool')?.content, visible.cleared)
  assert.doesNotMatch(JSON.stringify(next), /hidden-result|private-in-original|visible-resultx/)
})

test('the same model request is sent in each interface language and live and reopened boundary notices agree', async (t) => {
  const requests = requestsOf(t)
  installInterfaceLanguage()
  t.after(() => setInterfaceLanguage('zh-CN'))
  for (const reason of ['local', 'off'] as const) {
    const bodies: string[] = []
    for (const { id } of UI_LANGUAGES) {
      setInterfaceLanguage(id)
      const latest = user('current question')
      latest.skill = { name: 'example', prompt: 'Unchanged Skill prompt' }
      const messages: StoredMessage[] = [user('earlier', reason === 'local' ? 'local' : 'shared'), reply('answer', 'home'), latest]
      const events: AgentEvent[] = []
      const opts = turn(messages, events)
      registerBuiltinTools(opts.tools as ToolRegistry)
      await forModel(() => runTurn({ ...opts, memoryHistory: reason === 'off' ? 'off' : 'allowed' }))
      const event = events.find((item) => item.type === 'notice' && item.code === 'memory-context-restarted')
      assert.ok(event?.type === 'notice')
      const [live] = itemsReducer([], { type: 'event', event })
      const reopened = itemsFromMessages(structuredClone(messages)).find((item) => item.kind === 'notice')
      assert.ok(live.kind === 'notice' && reopened?.kind === 'notice')
      assert.equal(forInterface(() => live.text), event.message)
      assert.equal(forInterface(() => reopened.text), event.message)
      bodies.push(JSON.stringify(requests.at(-1)))
    }
    assert.equal(new Set(bodies).size, 1)
    assert.match(bodies[0], /Unchanged Skill prompt/)
    assert.match(bodies[0], /read_file/)
  }
})
