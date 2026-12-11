import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { listPlanModels } from '../src/main/models.ts'
import { adapterFor } from '../src/main/providers/index.ts'
import type { Connection } from '../src/main/providers/index.ts'

test('model requests and model lists leave redirects with the configured service', async (t) => {
  const seen: { method: string; redirect: Request['redirect'] }[] = []
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init)
    seen.push({ method: request.method, redirect: request.redirect })
    return new Response(null, { status: 307, headers: { location: '/moved' } })
  })
  for (const kind of ['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const) {
    const connection: Connection = { provider: kind, kind, baseURL: 'https://model.invalid/v1', apiKey: 'test', model: 'test', reasoningEffort: 'default' }
    const adapter = adapterFor(kind)
    seen.length = 0
    await assert.rejects(adapter.complete({ connection, system: '', messages: [{ role: 'user', content: 'hello' }], tools: [],
      signal: new AbortController().signal, once: true, onText() {}, onReasoning() {} }))
    assert.ok(seen.some(({ method }) => method === 'POST'), kind)
    await assert.rejects(adapter.listModels(connection))
    assert.ok(seen.some(({ method }) => method === 'GET'), kind)
    assert.ok(seen.every(({ redirect }) => redirect === 'manual'), kind)
  }
  seen.length = 0
  await assert.rejects(listPlanModels({ apiKey: 'test', baseURL: 'https://plan.invalid/v1' }))
  assert.deepEqual(seen, [{ method: 'GET', redirect: 'manual' }])
})

async function listen(t: TestContext, handle: http.RequestListener): Promise<string> {
  const server = http.createServer(handle)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close(err => err ? reject(err) : resolve())
    server.closeAllConnections()
  }))
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port
}

for (const status of [307, 308]) {
  test('conversation POST stops at the original local service on HTTP ' + status, async t => {
    let secondRequests = 0
    const second = await listen(t, (_request, response) => {
      secondRequests++
      response.writeHead(400).end()
    })
    const posts: string[] = []
    const first = await listen(t, (request, response) => {
      const chunks: Buffer[] = []
      request.on('data', chunk => chunks.push(chunk))
      request.on('end', () => {
        if (request.method === 'POST') posts.push(Buffer.concat(chunks).toString())
        response.writeHead(status, { location: second + '/elsewhere?private=fixture-path' }).end()
      })
    })
    for (const format of ['openai-chat', 'openai-responses', 'anthropic', 'gemini', 'plan'] as const) {
      const kind = format === 'plan' ? 'openai-responses' : format
      const connection: Connection = { provider: format, kind, baseURL: first + '/v1', apiKey: 'fixture', model: 'fixture',
        reasoningEffort: 'default', ...(format === 'plan' ? { plan: { token: async () => 'fixture' } } : {}) }
      await assert.rejects(adapterFor(kind).complete({ connection, system: '', messages: [{ role: 'user', content: 'fixture-message' }],
        tools: [], signal: new AbortController().signal, once: true, onText() {}, onReasoning() {} }), (err: Error) => {
        assert.ok(err.message.includes(second), format + ': ' + err.message)
        assert.doesNotMatch(err.message, /fixture-path/)
        return true
      })
      assert.match(posts.at(-1) ?? '', /fixture-message/)
      assert.equal(secondRequests, 0, format)
    }
    assert.equal(posts.length, 5)
  })
}
