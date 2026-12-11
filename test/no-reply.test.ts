// What becomes of a conversation where an address for chat completions answers with something that
// is no reply, or puts pieces between those of a reply that are no part of it. Whole turns
// (`runTurn`) and what the page makes of them, with a service that is made up.
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { after, test } from 'node:test'
import { askAside, compactConversation, runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { NoReply } from '../src/main/providers/types.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import type { ExchangeDraft } from '../src/main/trace.ts'
import { tryProvider } from '../src/main/try-provider.ts'
import { itemsReducer } from '../src/renderer/src/items.ts'
import type { Item } from '../src/renderer/src/items.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import type { StepMeasure } from '../src/shared/stats.ts'
import type { AgentEvent, StoredMessage } from '../src/shared/types.ts'

interface Asked {
  stream?: boolean
  tools?: unknown[]
  messages: { role: string; content: unknown }[]
}
type Answer = (res: http.ServerResponse, asked: Asked, count: number) => void

/** What an address on the internet is called here. It leads to the service all the same, and only its name counts. */
const away = (port: number): string => `https://p${port}.service.example/v1`
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => realFetch(typeof input === 'string' ? input.replace(/^https:\/\/p(\d+)\.service\.example/, 'http://127.0.0.1:$1') : input, init)

/** A service that answers as it is told. Closed when the run ends, also where a test failed. */
async function service(answer: Answer) {
  const asked: Asked[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (part) => (body += part))
    req.on('end', () => {
      asked.push(JSON.parse(body) as Asked)
      answer(res, asked.at(-1)!, asked.length)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  after(() => void server.close())
  after(() => void server.closeAllConnections())
  const { port } = server.address() as AddressInfo
  return { asked, here: `http://127.0.0.1:${port}/v1`, away: away(port) }
}

const connectionTo = (baseURL: string): Connection => ({ provider: 'p', kind: 'openai-chat', apiKey: 'made-up', baseURL, model: 'm', reasoningEffort: 'default' })

/** One turn of a conversation that begins with "hi", with a tool that can be used, and all that came of it. */
async function turn(baseURL: string, more: Partial<TurnOptions> = {}) {
  const tools = new ToolRegistry()
  let looked = 0
  tools.register({ name: 'look', description: 'Looks.', needsPermission: false, run: () => (looked++, 'seen') }, 'builtin')
  const messages: StoredMessage[] = [{ role: 'user', content: 'hi' }]
  const events: AgentEvent[] = []
  const measured: StepMeasure[] = []
  let remembered = 0
  let items: Item[] = itemsReducer([], { type: 'user', text: 'hi' })
  await runTurn({
    connection: connectionTo(baseURL),
    workspace: os.tmpdir(),
    messages,
    signal: new AbortController().signal,
    tools,
    alwaysAllowed: new Set(),
    emit: (event) => {
      events.push(event)
      items = itemsReducer(items, { type: 'event', event })
    },
    checkpoint: () => {},
    requestPermission: async () => 'allow',
    onStreamRefused: () => remembered++,
    stats: { step: (measure) => void measured.push(measure), tool: () => {} },
    ...more
  })
  const of = <T extends AgentEvent['type']>(type: T) => events.filter((event): event is Extract<AgentEvent, { type: T }> => event.type === type)
  return {
    messages,
    items,
    looked,
    measured,
    /** How often it was to be remembered that the service does not stream its replies. */
    remembered,
    errors: of('error').map((event) => event.message),
    notices: of('notice').map((event) => event.code),
    text: of('text_delta').map((event) => event.text).join(''),
    /** What is kept of the conversation, but for when, and from whom. */
    kept: messages.map((message) => {
      const { at: _at, origin: _origin, ...rest } = message as unknown as Record<string, unknown>
      return rest
    })
  }
}

const events = (res: http.ServerResponse, pieces: readonly unknown[], done = true): void =>
  void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(pieces.map((piece) => `data: ${JSON.stringify(piece)}\n\n`).join('') + (done ? 'data: [DONE]\n\n' : ''))
const body = (res: http.ServerResponse, type: string, text: string): void => void res.writeHead(200, type ? { 'content-type': type } : {}).end(text)
const json = (res: http.ServerResponse, value: unknown): void => body(res, 'application/json', JSON.stringify(value))

const piece = (delta: object, finish: string | null = null): object => ({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] })
const USAGE = { prompt_tokens: 30, completion_tokens: 4, total_tokens: 34 }
/** A whole reply, in one piece. */
const whole = (message: object, finish = 'stop', usage: object | undefined = USAGE): object => ({
  id: 'r',
  object: 'chat.completion',
  created: 1,
  model: 'm',
  choices: [{ index: 0, message: { role: 'assistant', content: null, ...message }, finish_reason: finish }],
  ...(usage ? { usage } : {})
})
const CALL = { id: 'call_1', type: 'function', function: { name: 'look', arguments: '{}' } }

const NOT_A_REPLY = '模型服务返回的不是回答，接口地址或接口类型可能不对。'

/** What an address can answer with that is no reply. */
const NO_REPLIES: Record<string, (res: http.ServerResponse) => void> = {
  'a web page': (res) => body(res, 'text/html; charset=utf-8', '<!doctype html><title>Welcome</title>'),
  'nothing, as a stream': (res) => events(res, [], false),
  'nothing but the end of a stream': (res) => events(res, []),
  'nothing at all': (res) => body(res, '', ''),
  'that there is nothing (204)': (res) => void res.writeHead(204).end(),
  'white space': (res) => body(res, 'application/json', `${' \n'.repeat(200_000)}`),
  'a text': (res) => body(res, 'text/plain', 'It works!'),
  'some JSON': (res) => json(res, { status: 'up', version: [1, 2] }),
  'a list': (res) => json(res, [{ id: 1 }]),
  'null': (res) => body(res, 'application/json', 'null'),
  'half an object': (res) => body(res, 'application/json', '{"choices": [{"message": {"content": "Hel'),
  'what cannot be read': (res) => body(res, 'text/event-stream', 'data: {this is no JSON\n\ndata: [DONE]\n\n'),
  'signs of life': (res) => events(res, [{ type: 'ping' }, { type: 'ping' }]),
  'choices with nothing in them': (res) => events(res, [{ choices: [null] }, { choices: ['x'] }, { choices: 'none' }, { choices: [7] }, { choices: {} }, null, 'text', 7]),
  'what it cost': (res) => events(res, [{ id: 'r', object: 'chat.completion.chunk', choices: [], usage: USAGE }]),
  'no choices, in one piece': (res) => json(res, { id: 'r', object: 'chat.completion', model: 'm', choices: null, usage: USAGE }),
  "Anthropic's format": (res) =>
    void res
      .writeHead(200, { 'content-type': 'text/event-stream' })
      .end(
        [
          { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 1, output_tokens: 1 } } },
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hello' } },
          { type: 'message_stop' }
        ]
          .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
          .join('')
      ),
  "the Responses format": (res) => events(res, [{ type: 'response.output_text.delta', delta: 'Hello' }, { type: 'response.completed', response: { status: 'completed', output: [] } }], false),
  "Gemini's format": (res) => events(res, [{ candidates: [{ content: { role: 'model', parts: [{ text: 'Hello' }] }, finishReason: 'STOP' }], usageMetadata: { totalTokenCount: 3 } }], false),
  "Ollama's own format": (res) => body(res, 'application/x-ndjson', '{"model":"m","message":{"role":"assistant","content":"Hello"},"done":false}\n{"model":"m","done":true}\n')
}

test('an answer that is no reply is an error, wherever the service is, with tools and without', async () => {
  for (const [name, answer] of Object.entries(NO_REPLIES)) {
    const model = await service(answer)
    for (const baseURL of [model.here, model.away]) {
      for (const plain of [false, true]) {
        const where = `${name}, ${baseURL === model.here ? 'on this computer' : 'on the internet'}, ${plain ? 'a plain chat' : 'with tools'}`
        model.asked.length = 0
        const done = await turn(baseURL, { plain })
        assert.deepEqual(done.errors, [NOT_A_REPLY], where)
        // Nothing is said of how the service sends its replies, nor remembered for the next message.
        assert.deepEqual([done.notices, done.remembered], [[], 0], where)
        // The message stays, and can be answered later.
        assert.deepEqual(done.messages, [{ role: 'user', content: 'hi' }], where)
        assert.deepEqual(done.items.map((item) => item.kind), ['user', 'error'], where)
        // A server of one's own is asked once more, for a reply in one piece: some do not stream with tools (`cannotStream`).
        const again = baseURL === model.here && !plain
        assert.deepEqual(model.asked.map((request) => request.stream), again ? [true, false] : [true], where)
      }
    }
  }
})

test('what the service says in the place of a reply is shown', async () => {
  const said: [string, unknown, string][] = [
    ['an error', { error: { message: 'You exceeded your current quota.', type: 'insufficient_quota' } }, 'You exceeded your current quota.'],
    ['an error that is a text', { error: 'no such user' }, 'no such user'],
    ['a code and a message', { code: 1001, msg: '余额不足', data: null }, '余额不足'],
    ['details', { detail: 'Not authenticated' }, 'Not authenticated'],
    ['a message beside choices that are null', { id: 'r', choices: null, base_resp: { status_code: 1008, status_msg: 'insufficient balance' } }, 'insufficient balance'],
    ['a welcome', { message: '  Welcome to the API.\n' }, 'Welcome to the API.']
  ]
  for (const [name, value, words] of said) {
    const model = await service((res) => json(res, value))
    for (const baseURL of [model.here, model.away]) {
      for (const plain of [false, true]) {
        assert.deepEqual((await turn(baseURL, { plain })).errors, [`模型服务返回的不是回答，而是：${words}`], `${name}, ${baseURL}, ${plain ? 'plain' : 'with tools'}`)
      }
    }
  }
  // Not more of it than can be read, and without the key, also where that stands where it is cut.
  const key = `sk-${'made-up'}-0123456789`
  for (const before of [990, 985, 5000]) {
    const long = await service((res) => json(res, { error: { message: `${'x'.repeat(before)}${key}${'y'.repeat(3_000_000)}` } }))
    const whole = `${'x'.repeat(before)}[API Key]${'y'.repeat(1000)}`
    for (const plain of [false, true]) {
      assert.deepEqual((await turn(long.here, { plain, connection: { ...connectionTo(long.here), apiKey: key } })).errors, [`模型服务返回的不是回答，而是：${whole.slice(0, 1000)}`])
    }
  }
  // The same in a piece of a stream. What has a name of its own there is an error to the client, and shown as it is.
  for (const [name, value, words] of said.filter(([, value]) => !('error' in (value as object)))) {
    const model = await service((res) => events(res, [{ type: 'ping' }, value]))
    assert.deepEqual((await turn(model.away)).errors, [`模型服务返回的不是回答，而是：${words}`], name)
  }
  const failed = await service((res) => events(res, [{ type: 'ping' }, { error: { message: 'The engine fell over.' } }]))
  for (const baseURL of [failed.here, failed.away]) assert.deepEqual((await turn(baseURL)).errors, ['The engine fell over.'], baseURL)
})

test('a server that cannot stream with tools is still found out, with a notice, and remembered', async () => {
  const streams: Record<string, (res: http.ServerResponse) => void> = {
    'says so': (res) => void res.writeHead(400, { 'content-type': 'application/json' }).end('{"detail":"Cannot stream function calls."}'),
    'sends an empty stream': (res) => events(res, [], false),
    'sends nothing but signs of life': (res) => events(res, [{ type: 'ping' }, null, { choices: [], usage: null }]),
    'answers in one piece all the same': (res) => json(res, whole({ content: 'Not this one.' })),
    'breaks off': (res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' }).flushHeaders()
      setImmediate(() => res.destroy())
    },
    'breaks off after a sign of life': (res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: {"type":"ping"}\n\n', () => res.destroy())
  }
  for (const [name, stream] of Object.entries(streams)) {
    const model = await service((res, asked) => (asked.stream ? stream(res) : json(res, whole({ content: 'Hello' }))))
    const done = await turn(model.here)
    assert.deepEqual([done.text, done.errors, done.notices, done.remembered], ['Hello', [], ['stream-refused'], 1], name)
    assert.deepEqual(model.asked.map((request) => request.stream), [true, false], name)
    assert.equal(done.items.findIndex((item) => item.kind === 'notice') < done.items.findIndex((item) => item.kind === 'assistant'), true, `${name}: the notice comes first`)

    // Remembered, it is asked for one piece at once. What is no reply is an error then as well.
    model.asked.length = 0
    const later = await turn(model.here, { connection: { ...connectionTo(model.here), wholeReplies: true } })
    assert.deepEqual([later.text, later.errors, later.notices, later.remembered, model.asked.length], ['Hello', [], [], 0, 1], name)
  }
  for (const value of [{}, { choices: null }, { choices: [] }, { choices: [null] }, { choices: 'none' }, '<html>', undefined]) {
    const model = await service((res) => (value === undefined ? void res.writeHead(204).end() : typeof value === 'string' ? body(res, 'text/html', value) : json(res, value)))
    const done = await turn(model.here, { connection: { ...connectionTo(model.here), wholeReplies: true } })
    assert.deepEqual([done.errors, done.notices, done.kept], [[NOT_A_REPLY], [], [{ role: 'user', content: 'hi' }]], JSON.stringify(value))
  }
  // It says that it cannot stream, and then answers with a page: only the page has to do with it.
  const odd = await service((res, asked) => (asked.stream ? streams['says so'](res) : body(res, 'text/html', '<html>')))
  assert.deepEqual((await turn(odd.here)).errors, [NOT_A_REPLY])
})

test('once the address is right, replies are streamed again, with nothing left of the error', async () => {
  let right = false
  const model = await service((res) => (right ? events(res, [piece({ content: 'Hel' }), piece({ content: 'lo' }), piece({}, 'stop')]) : NO_REPLIES['a web page'](res)))
  const wrong = await turn(model.here)
  assert.deepEqual([wrong.errors, wrong.remembered], [[NOT_A_REPLY], 0])
  right = true
  model.asked.length = 0
  // The message that was not answered is sent along with the next.
  const messages: StoredMessage[] = [...wrong.messages, { role: 'user', content: 'again' }]
  const done = await turn(model.here, { messages })
  assert.deepEqual([done.text, done.errors, model.asked.map((request) => request.stream)], ['Hello', [], [true]])
  assert.deepEqual(model.asked[0].messages.at(-1), { role: 'user', content: 'hi\n\nagain' })
})

test('a service on the internet that answers in one piece, although it was asked for a stream, has answered', async () => {
  /** What becomes of a reply in one piece, and of the same one as a stream: the same. */
  const alike = async (message: object, finish: string, name: string): Promise<Awaited<ReturnType<typeof turn>>> => {
    const { tool_calls: calls, ...said } = message as { tool_calls?: object[] }
    const streamed = [piece({ role: 'assistant', ...said, ...(calls ? { tool_calls: calls.map((call, index) => ({ index, ...call })) } : {}) }), piece({}, finish), { id: 'r', choices: [], usage: USAGE }]
    const done = await service((res, _asked, count) => (count > 1 ? json(res, whole({ content: 'Done.' })) : json(res, whole(message, finish))))
    const model = await service((res, _asked, count) => (count > 1 ? events(res, [piece({ content: 'Done.' }), piece({}, 'stop'), { choices: [], usage: USAGE }]) : events(res, streamed)))
    const [one, other] = [await turn(done.away), await turn(model.away)]
    for (const key of ['kept', 'errors', 'notices', 'remembered', 'text', 'looked'] as const) assert.deepEqual(one[key], other[key], `${name}: ${key}`)
    assert.deepEqual(one.measured.map((measure) => measure.usage), other.measured.map((measure) => measure.usage), `${name}: what it cost`)
    // It was asked once for each reply, and for a stream.
    assert.deepEqual(done.asked.map((request) => request.stream), model.asked.map(() => true), name)
    return one
  }
  const words = await alike({ content: 'Hello' }, 'stop', 'words')
  assert.deepEqual(words.kept, [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello' }])
  assert.deepEqual([words.measured.length, words.measured[0].usage?.output], [1, USAGE.completion_tokens])
  assert.deepEqual((await alike({ reasoning_content: 'Hm.', content: 'Hello' }, 'stop', 'thinking and words')).kept[1], { role: 'assistant', content: 'Hello', reasoning_content: 'Hm.' })
  assert.equal((await alike({ content: 'Let me see.', tool_calls: [CALL, { ...CALL, id: 'call_2' }] }, 'tool_calls', 'two calls')).looked, 2)
  assert.deepEqual((await alike({ content: '' }, 'stop', 'no words')).errors, [])
  assert.deepEqual((await alike({ content: 'Hel' }, 'length', 'cut short')).errors, [])
  assert.match((await alike({ tool_calls: [CALL] }, 'length', 'cut short in a call')).errors[0], /in the middle of a tool call/)

  // Whatever the answer says it is, but for a stream. One that says that, and is none, is an error.
  const reply = JSON.stringify(whole({ content: 'Hello' }))
  for (const [type, text] of [['text/plain', reply], ['', reply], ['application/json', `${String.fromCharCode(0xfeff)}\r\n\n ${reply}\n`]]) {
    const model = await service((res) => body(res, type, text))
    // A plain chat on this computer offers no tools, and so is not asked anew either.
    for (const [baseURL, plain] of [[model.away, false], [model.away, true], [model.here, true]] as const) {
      model.asked.length = 0
      const done = await turn(baseURL, { plain })
      assert.deepEqual([done.text, done.errors, done.notices, model.asked.length], ['Hello', [], [], 1], `${type}, ${baseURL}`)
    }
  }
  // The button that tries a service out finds that it answers.
  const tried = await service((res) => body(res, 'application/json', reply))
  const result = await tryProvider(connectionTo(tried.away), 'model')
  assert.deepEqual([result.problem, result.silent, result.stopped, typeof result.ms, tried.asked.length], [undefined, undefined, undefined, 'number', 1])
  const mislabelled = await service((res) => body(res, 'text/event-stream', reply))
  assert.deepEqual((await turn(mislabelled.away)).errors, [NOT_A_REPLY])
  // And a stream that does not say it is one is read as it comes.
  const unlabelled = await service((res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.write(`data: ${JSON.stringify(piece({ content: 'Hel' }))}\n\n`)
    setTimeout(() => res.end(`data: ${JSON.stringify(piece({ content: 'lo' }))}\n\ndata: ${JSON.stringify(piece({}, 'stop'))}\n\ndata: [DONE]\n\n`), 20)
  })
  const read = await turn(unlabelled.away)
  assert.deepEqual([read.text, read.errors], ['Hello', []])
})

test('a piece that is none of the reply is passed over, wherever it stands', async () => {
  const parts = [
    piece({ role: 'assistant', reasoning_content: 'Hm' }),
    piece({ reasoning_content: '.' }),
    piece({ content: 'Let me ' }),
    piece({ content: 'see.' }),
    piece({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'look', arguments: '{' } }] }),
    piece({ tool_calls: [{ index: 0, function: { arguments: '}' } }] }),
    piece({}, 'tool_calls')
  ]
  const cost = { id: 'r', object: 'chat.completion.chunk', choices: [] as unknown, usage: USAGE }
  const run = async (first: readonly unknown[]) => {
    const model = await service((res, _asked, count) => events(res, count === 1 ? first : [piece({ content: 'Done.' }), piece({}, 'stop'), cost]))
    const done = await turn(model.away)
    return { done, asked: model.asked.length }
  }
  const { done: clean } = await run([...parts, cost])
  assert.deepEqual(clean.kept.map((message) => message.role), ['user', 'assistant', 'tool', 'assistant'])
  assert.deepEqual([clean.looked, clean.errors, clean.measured.length], [1, [], 2])

  const strange: unknown[] = [
    { type: 'ping' },
    { id: 'r', choices: null },
    { id: 'r', choices: 'none' },
    { id: 'r', choices: {} },
    { id: 'r', choices: 7 },
    { id: 'r', choices: [] },
    { id: 'r', choices: [null] },
    { id: 'r', choices: ['x'] },
    { id: 'r', choices: [{ index: 0 }] },
    { id: 'r', choices: [{ index: 0, delta: null, finish_reason: null }] },
    { id: 'r', choices: [{ index: 0, delta: { content: null, tool_calls: null } }] },
    null,
    'a text',
    7,
    []
  ]
  for (const odd of strange) {
    const places: [string, unknown[]][] = [
      ['first', [odd, ...parts, cost]],
      ['between', parts.flatMap((part) => [part, odd]).concat(cost)],
      ['last', [...parts, cost, odd]]
    ]
    for (const [place, list] of places) {
      const { done, asked } = await run(list)
      const name = `${JSON.stringify(odd)}, ${place}`
      assert.deepEqual([done.kept, done.errors, done.notices, done.looked, asked], [clean.kept, [], [], 1, 2], name)
      assert.deepEqual(done.measured.map((measure) => measure.usage), clean.measured.map((measure) => measure.usage), name)
    }
  }
  // What it cost, with no list of choices beside it. It counts, and once.
  for (const choices of [undefined, null, [], [null]]) {
    const { done } = await run([...parts, { ...cost, choices }])
    assert.deepEqual([done.kept, done.errors], [clean.kept, []], JSON.stringify(choices))
    assert.deepEqual(done.measured.map((measure) => measure.usage), clean.measured.map((measure) => measure.usage), JSON.stringify(choices))
  }
})

test('a reply with nothing in it, or not all in it, is no error', async () => {
  for (const [name, pieces] of [
    ['no words', [piece({ role: 'assistant', content: '' }), piece({}, 'stop')]],
    ['nothing but its end', [piece({}, 'stop')]],
    ['a choice with nothing beside it', [{ choices: [{ index: 0, finish_reason: 'stop' }] }]],
    ['nothing but thinking', [piece({ reasoning_content: 'Hm.' }), piece({}, 'stop')]],
    ['cut short', [piece({ content: 'Hel' }), piece({}, 'length')]],
    ['held back', [piece({}, 'content_filter')]]
  ] as const) {
    const model = await service((res) => events(res, pieces))
    for (const baseURL of [model.here, model.away]) {
      for (const plain of [false, true]) {
        model.asked.length = 0
        const done = await turn(baseURL, { plain })
        assert.deepEqual([done.errors, done.notices, done.remembered, model.asked.length], [[], [], 0, 1], `${name}, ${baseURL}`)
      }
    }
  }
  // Nothing but a call, which is run.
  const calling = await service((res, _asked, count) => events(res, count === 1 ? [piece({ tool_calls: [{ index: 0, ...CALL }] }), piece({}, 'tool_calls')] : [piece({ content: 'Done.' }), piece({}, 'stop')]))
  const called = await turn(calling.away)
  assert.deepEqual([called.looked, called.errors, called.text], [1, [], 'Done.'])
})

test('a turn that is stopped before a reply has come ends without an error', async () => {
  const waits: Record<string, (res: http.ServerResponse) => void> = {
    'before anything came': () => {},
    'after a stream began': (res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).flushHeaders(),
    'after a sign of life': (res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: {"type":"ping"}\n\n'),
    'in the middle of JSON': (res) => void res.writeHead(200, { 'content-type': 'application/json' }).write('{"choices": [{"message": {"content": "Hel')
  }
  for (const [name, wait] of Object.entries(waits)) {
    const stop = new AbortController()
    const model = await service((res) => {
      wait(res)
      setTimeout(() => stop.abort(), 60)
    })
    for (const plain of [false, true]) {
      const done = await turn(plain ? model.here : model.away, { signal: stop.signal, plain })
      assert.deepEqual([done.errors, done.notices, done.remembered, done.kept], [[], [], 0, [{ role: 'user', content: 'hi' }]], name)
    }
  }
})

test('neither the name of a conversation nor a summary is made of an answer that is no reply', async () => {
  const model = await service((res) => NO_REPLIES['a web page'](res))
  const signal = new AbortController().signal
  await assert.rejects(askAside({ connection: connectionTo(model.away), system: 's', text: 't', signal }), (err) => err instanceof NoReply && err.message === 'The service did not answer with a reply.')

  // The summary is told of, and the conversation goes on as it is.
  const talk = (): StoredMessage[] =>
    Array.from({ length: 6 }, (_, i) => [{ role: 'user', memoryContext: 'none', content: `u${i} ${'x'.repeat(200)}` }, { role: 'assistant', content: `a${i} ${'x'.repeat(2000)}` }] as StoredMessage[]).flat()
  const room = { window: 4000, settings: COMPACTION_DEFAULTS }
  let summaries = 0
  const mixed = await service((res, asked) => {
    if (asked.tools) return events(res, [piece({ content: 'Hello' }), piece({}, 'stop')])
    summaries++
    json(res, { error: { message: 'No quota left.' } })
  })
  const messages: StoredMessage[] = [...talk(), { role: 'user', content: 'and now?' }]
  const kept = structuredClone(messages)
  const traced: ExchangeDraft[] = []
  const done = await turn(mixed.away, { messages, room, trace: { active: true, record: (exchange) => traced.push(exchange) } })
  assert.deepEqual([summaries, done.text, done.errors, done.notices], [1, 'Hello', [], ['compaction-failed']])
  assert.deepEqual(messages.slice(0, -1), kept, 'nothing of it was changed')
  assert.match(done.items.flatMap((item) => (item.kind === 'notice' ? [item.text] : [])).join(), /（服务返回：The service did not answer with a reply: No quota left\.）$/)
  assert.deepEqual(traced.map((exchange) => exchange.error), ['The service did not answer with a reply: No quota left.', undefined])

  const asked = talk()
  const report = await compactConversation({
    connection: connectionTo(mixed.away),
    workspace: os.tmpdir(),
    messages: asked,
    signal,
    tools: new ToolRegistry(),
    alwaysAllowed: new Set(),
    emit: () => {},
    checkpoint: () => {},
    requestPermission: async () => 'deny',
    room
  })
  assert.deepEqual(report, { done: false, problem: 'The service did not answer with a reply: No quota left.' })
  assert.deepEqual(asked, talk())
})
