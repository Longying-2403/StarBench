import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import * as agent from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { modelContext, remoteProviderIds } from '../src/main/memory-history.ts'
import { titleRecord } from '../src/main/title.ts'
import { MemoryService } from '../src/main/memory.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import type { StoredMessage } from '../src/shared/types.ts'

const local = 'http://127.0.0.1/v1'
const cloud = 'https://cloud.invalid/v1'
const { compactConversation, runTurn } = agent
const user = (content: string): Extract<StoredMessage, { role: 'user' }> => ({ role: 'user', content, memoryContext: 'none' })

for (const mode of ['rw', 'off'] as const) {
  test(`a cloud turn with memory ${mode} starts after the private turn, even after a reload`, async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sb-context-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const service = new MemoryService({ dir, windows: false, emit() {} })
    const tools = new ToolRegistry()
    const first = user('local question')
    const turn = { session: 'same-chat', workspace: dir, model: 'fake', provider: { id: 'local', local: true } }
    const source = { ...turn, onMemoryRead: (visibility: 'shared' | 'local') => { first.memoryContext = visibility } }
    const note = { text: 'local-line-marker', details: 'local-detail-marker', kind: 'project', scope: 'workspace', workspace: dir, localOnly: true }
    if (mode === 'rw') await service.save(note)
    const memory = await service.forTurn(source, tools)
    const beforeRecall = first.memoryContext
    if (mode === 'off') await service.save(note) // Only recall can see it during this turn.
    const received: { url: string; body: string }[] = []
    t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const request = new Request(input, init)
      received.push({ url: request.url, body: await request.text() })
      const delta = received.length === 1
        ? { tool_calls: [{ index: 0, id: 'r', type: 'function', function: { name: 'recall', arguments: JSON.stringify({ query: 'local-line-marker' }) } }] }
        : { content: request.url.startsWith(local) ? 'local-answer-marker' : 'cloud answer' }
      const chunk = { id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] }
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    })
    const run: TurnOptions = {
      connection: { provider: 'local', kind: 'openai-chat', apiKey: 'test', baseURL: local, model: 'fake', reasoningEffort: 'default' },
      workspace: dir, messages: [first], signal: new AbortController().signal, alwaysAllowed: new Set(),
      tools: memory.tools, memory: memory.prompt, checkpoint() {}, emit() {}, requestPermission: async () => 'deny'
    }
    await runTurn(run)
    assert.match(received[1].body, /local-detail-marker/)
    run.messages.push({ role: 'compaction', at: 1, before: 100, after: 10, summary: { text: 'private summary', sent: 'local-summary-marker', covers: 2, said: 1, files: 0 } })
    run.messages = JSON.parse(JSON.stringify(run.messages))
    run.connection = { ...run.connection, provider: 'cloud', baseURL: cloud }
    await service.setProviderMode('cloud', mode)
    const remote = await service.forRequest({ ...turn, provider: { id: 'cloud', local: false } }, tools)
    Object.assign(run, { tools: remote.tools, memory: remote.prompt, memoryHistory: remote.memoryHistory })
    assert.deepEqual(await compactConversation({ ...run, room: { settings: COMPACTION_DEFAULTS, window: 4096 } }), { done: false, withheldFor: 'fake' })
    assert.equal(received.length, 2)
    run.messages.push(user('first cloud question'))
    await runTurn(run)
    run.messages.push(user('follow-up cloud question'))
    await runTurn({ ...run, plain: true })
    assert.equal(received.length, 4)
    for (const request of received.slice(2)) {
      assert.match(request.body, /first cloud question/)
      assert.doesNotMatch(request.body, /local-(line|detail|answer|summary)-marker|local question/)
    }
    assert.match(received[3].body, /cloud answer/)
    assert.match(JSON.stringify(run.messages), /local-detail-marker/)
    assert.equal(beforeRecall, mode === 'rw' ? 'local' : 'none')
    assert.equal(first.memoryContext, 'local')
  })
}

for (const destination of [local, cloud]) {
  test(`a service with memory off also excludes ordinary notes, replies and summaries at ${destination}`, async (t) => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sb-context-'))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const service = new MemoryService({ dir, windows: false, emit() {} })
    await service.save({ text: 'ordinary-note-marker', kind: 'project', scope: 'workspace', workspace: dir, localOnly: false })
    const tools = new ToolRegistry()
    const current = user('allow memory')
    // A new cloud context can itself read an ordinary note. Keep both properties across a reload.
    const messages: StoredMessage[] = [{ role: 'user', content: 'private turn', memoryContext: 'local' }, current]
    const turn = { session: 'same', workspace: dir, model: 'fake', provider: { id: 'enabled', local: false } }
    const enabled = await service.forRequest({ ...turn, onMemoryRead: (v) => { current.memoryContext = v } }, tools)
    const bodies: string[] = []
    t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      bodies.push(await new Request(input, init).text())
      const chunk = { id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: bodies.length === 1 ? 'ordinary-answer-marker' : 'new answer' } }] }
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
    })
    const run: TurnOptions = {
      connection: { provider: 'enabled', kind: 'openai-chat', apiKey: 'test', baseURL: cloud, model: 'fake', reasoningEffort: 'default' },
      workspace: dir, messages, signal: new AbortController().signal, alwaysAllowed: new Set(),
      tools: enabled.tools, memory: enabled.prompt, memoryHistory: enabled.memoryHistory, checkpoint() {}, emit() {}, requestPermission: async () => 'deny'
    }
    await runTurn(run)
    assert.match(bodies[0], /ordinary-note-marker/)
    messages.push({ role: 'compaction', at: 1, before: 100, after: 10, summary: { text: 'a note', sent: 'ordinary-summary-marker', covers: 2, said: 1, files: 0 } })
    await service.setProviderMode('disabled', 'off')
    const disabled = await service.forRequest({ ...turn, provider: { id: 'disabled', local: destination === local } }, tools)
    run.messages = JSON.parse(JSON.stringify(messages))
    run.connection = { ...run.connection, provider: 'disabled', baseURL: destination }
    Object.assign(run, { memory: disabled.prompt, memoryHistory: disabled.memoryHistory, tools: disabled.tools })
    assert.deepEqual(await compactConversation({ ...run, room: { settings: COMPACTION_DEFAULTS, window: 4096 } }), { done: false, withheldFor: 'fake' })
    run.messages.push(user('new question'))
    await runTurn({ ...run, plain: true })
    run.messages.push(user('follow-up'))
    await runTurn(run)
    assert.equal(bodies.length, 3)
    for (const body of bodies.slice(1)) {
      assert.match(body, /new question/)
      assert.doesNotMatch(body, /ordinary-(note|answer|summary)-marker|private turn|allow memory/)
    }
    assert.match(bodies[2], /new answer/)
    assert.deepEqual(current.memoryContextStart, { model: 'fake', reason: 'local' })
    assert.equal(current.memoryContext, 'shared')
    assert.equal(disabled.memoryHistory, 'off')
    assert.deepEqual(modelContext(messages, destination, disabled.memoryHistory), [])
  })
}

test('legacy history is isolated for cloud and memory-off recipients while eligible history is retained', async (t) => {
  const old: StoredMessage[] = [{ role: 'user', content: 'old question' }, { role: 'assistant', content: 'old answer' }]
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    requests.push(await new Request(input, init).text())
    return new Response('data: {"choices":[{"index":0,"delta":{"content":"answer"}}]}\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  })
  await runTurn({
    connection: { provider: 'mock', kind: 'openai-chat', apiKey: 'test', baseURL: cloud, model: 'fake', reasoningEffort: 'default' },
    workspace: '', messages: [...old, user('new question')], signal: new AbortController().signal, alwaysAllowed: new Set(),
    tools: new ToolRegistry(), checkpoint() {}, emit() {}, requestPermission: async () => 'deny'
  })
  assert.equal(requests.length, 1)
  assert.match(requests[0], /new question/)
  assert.doesNotMatch(requests[0], /old question|old answer/)
  assert.deepEqual(modelContext(old, cloud), [])
  assert.deepEqual(modelContext(old, local), old)
  assert.deepEqual(modelContext(old, local, 'off'), [])
  const clean: StoredMessage[] = [{ role: 'user', content: 'safe', memoryContext: 'shared' }, { role: 'assistant', content: 'safe reply' }]
  assert.equal(modelContext(clean, cloud), clean)
  assert.deepEqual(modelContext(clean, cloud, 'off'), [])
  const withoutNotes: StoredMessage[] = [user('no notes'), { role: 'assistant', content: 'safe reply' }]
  assert.equal(modelContext(withoutNotes, local, 'off'), withoutNotes)
})

test('the title uses the last boundary even when an ordinary local turn can reopen older messages', () => {
  const providers = remoteProviderIds([{ id: 'remote', baseURL: cloud }, { id: 'home', baseURL: local }])
  assert.deepEqual([...providers], ['remote'])
  const old: StoredMessage[] = [{ role: 'user', content: 'unanswered' }, { role: 'plugin', plugin: 'notes', name: 'note', content: 'hello', at: 1 }]
  assert.equal(modelContext(old, cloud, 'allowed', providers), old)
  assert.deepEqual(modelContext(old, cloud, 'off', providers), [])
  assert.deepEqual(modelContext(old, local, 'off', providers), [])
  assert.equal(modelContext(old, local, 'allowed', providers), old)

  const boundary = user('first-cloud')
  boundary.memoryContextStart = { model: 'remote', reason: 'local' }
  const messages: StoredMessage[] = [
    { role: 'user', content: 'private-original', memoryContext: 'local' }, { role: 'assistant', content: 'private answer' },
    boundary, { role: 'assistant', content: 'cloud answer' }, { role: 'user', content: 'back home', memoryContext: 'local' }
  ]
  const record = titleRecord(modelContext(messages, local, 'allowed', providers))!
  assert.match(record, /first-cloud/)
  assert.match(record, /cloud answer/)
  assert.doesNotMatch(record, /private-original|private answer/)
  assert.equal(titleRecord(modelContext(messages, cloud, 'allowed', providers)), undefined)
})
