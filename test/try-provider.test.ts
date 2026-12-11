// Trying a provider out as its form has it, against a fake service: what each of the two steps
// comes to, and the words for what went wrong. Where a key may be sent is in settings-model.test.ts.
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { adapterFor } from '../src/main/providers/index.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { GeminiError } from '../src/main/providers/gemini.ts'
import { ServiceError } from '../src/main/providers/types.ts'
import { addressProblem, offersNoList, problemOf, problemText } from '../src/main/service-problem.ts'
import * as model from '../src/main/settings-model.ts'
import { NO_KEY } from '../src/main/settings-model.ts'
import { tryProvider } from '../src/main/try-provider.ts'
import type { StepMeasure } from '../src/shared/stats.ts'

interface Asked {
  path: string
  key: string | undefined
  body: string
}

type Answer = (asked: Asked, res: http.ServerResponse) => void

/** Runs a service that answers as it is told, for as long as `use` takes, and hands `use` what it was asked. */
async function withService(answer: Answer, use: (connection: Connection, asked: Asked[]) => Promise<void>): Promise<void> {
  const asked: Asked[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => (body += chunk))
    req.on('end', () => {
      const request = { path: req.url ?? '', key: req.headers.authorization, body }
      asked.push(request)
      answer(request, res)
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  const connection: Connection = {
    provider: 'fake',
    kind: 'openai-chat',
    apiKey: 'typed-key',
    baseURL: `http://127.0.0.1:${port}/v1`,
    model: 'small',
    reasoningEffort: 'default'
  }
  try {
    await use(connection, asked)
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}

const json = (res: http.ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}
const stream = (res: http.ServerResponse, text: string, finished = 'stop'): void => {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const piece = (delta: object, finish: string | null): string =>
    `data: ${JSON.stringify({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'small', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
  res.end(
    piece({ role: 'assistant', content: text }, null) +
      piece({}, finished) +
      `data: ${JSON.stringify({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'small', choices: [], usage: { prompt_tokens: 20, completion_tokens: 1, total_tokens: 21 } })}\n\n` +
      'data: [DONE]\n\n'
  )
}

test('first the service is asked for its models, then the model of the form for a word', async () => {
  const answer: Answer = ({ path }, res) => (path === '/v1/models' ? json(res, 200, { data: [{ id: 'small' }, { id: 'large' }, { id: 'text-embedding' }] }) : stream(res, 'OK'))
  await withService(answer, async (connection, asked) => {
    assert.deepEqual(await tryProvider(connection, 'list'), { models: 2 }, 'the models that can hold a conversation')
    assert.deepEqual(
      asked.map((one) => [one.path, one.key]),
      [['/v1/models', 'Bearer typed-key']]
    )

    const measured: StepMeasure[] = []
    const result = await tryProvider({ ...connection, fast: true, webSearch: true, prompt: { text: 'Talk like a pirate.', replace: true } }, 'model', { measured: (measure) => measured.push(measure) })
    assert.equal(result.problem, undefined)
    assert.ok(typeof result.ms === 'number' && result.ms >= 0, String(result.ms))
    assert.equal(result.silent, undefined)
    // A few words, and nothing that belongs to a conversation: no tools, no search, none of the person's instructions.
    assert.equal(asked.length, 2)
    const sent = JSON.parse(asked[1].body) as { model: string; messages: { role: string; content: string }[]; tools?: unknown }
    assert.equal(sent.model, 'small')
    assert.deepEqual(
      sent.messages.map((message) => message.role),
      ['system', 'user']
    )
    assert.ok(asked[1].body.length < 600, asked[1].body)
    assert.doesNotMatch(asked[1].body, /pirate/)
    assert.equal(sent.tools, undefined)
    // What it cost is counted, for the provider it would be.
    assert.equal(measured.length, 1)
    assert.equal(measured[0].provider, 'fake')
    assert.equal(measured[0].usage?.output, 1)
  })
})

test('a key the service does not take is said to be the trouble, and is not tried again', async () => {
  const refuse: Answer = (_asked, res) => json(res, 401, { error: { message: 'Incorrect API key provided: typ***key.', code: 'invalid_api_key' } })
  await withService(refuse, async (connection, asked) => {
    assert.deepEqual(await tryProvider(connection, 'list'), {
      problem: { reason: 'API Key 无效（401）', said: '401 Incorrect API key provided: typ***key.' }
    })
    assert.equal((await tryProvider(connection, 'model')).problem?.reason, 'API Key 无效（401）')
    // Without a key, what is wrong is that there is none.
    assert.equal((await tryProvider({ ...connection, apiKey: NO_KEY }, 'list')).problem?.reason, '这个服务需要 API Key（401）')
    assert.equal(asked.length, 3)
  })
})

test('a limit that was reached is told at once, however long the service asks to wait', async () => {
  const limited: Answer = (_asked, res) => {
    res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '30' })
    res.end(JSON.stringify({ error: { message: 'You exceeded your current quota.', code: 'insufficient_quota' } }))
  }
  await withService(limited, async (connection, asked) => {
    for (const kind of ['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const) {
      asked.length = 0
      const began = Date.now()
      const { problem } = await tryProvider({ ...connection, kind }, 'model')
      assert.equal(problem?.reason, '额度用完了，或者请求太频繁（429）', kind)
      assert.match(problem?.said ?? '', /exceeded your current quota/, kind)
      assert.ok(Date.now() - began < 25_000, `${kind} took ${Date.now() - began} ms`)
      // Asked for once. (Anthropic is asked what it knows of the model first, which is another request.)
      const answers = asked.filter((one) => one.body !== '')
      assert.equal(answers.length, 1, `${kind}: ${answers.map((one) => one.path).join(', ')}`)
    }
  })
})

test('a service without a list of models can be tried all the same', async () => {
  // No such endpoint.
  await withService(({ path }, res) => (path === '/v1/models' ? json(res, 404, { error: { message: 'Not Found' } }) : stream(res, 'OK')), async (connection) => {
    const list = await tryProvider(connection, 'list')
    assert.equal(list.unlisted, true)
    assert.equal(list.problem?.reason, '这个地址没有模型列表（404）')
    assert.equal((await tryProvider(connection, 'model')).problem, undefined)
  })
  // A page of some kind, which reads as a list of nothing; and a list of nothing.
  await withService((_asked, res) => void res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Hello</title>'), async (connection) => {
    assert.deepEqual(await tryProvider(connection, 'list'), { models: 0, unlisted: true })
  })
  await withService((_asked, res) => json(res, 200, { data: [] }), async (connection) => {
    assert.deepEqual(await tryProvider(connection, 'list'), { models: 0, unlisted: true })
  })
  // A key that is refused says nothing of whether there is a list.
  await withService((_asked, res) => json(res, 403, { error: { message: 'Forbidden' } }), async (connection) => {
    const list = await tryProvider(connection, 'list')
    assert.equal(list.unlisted, undefined)
    assert.equal(list.problem?.reason, '没有权限（403）')
  })
})

test('a model that is not there, one that writes nothing, and one that takes too long', async () => {
  await withService((_asked, res) => json(res, 404, { error: { message: 'The model `small` does not exist or you do not have access to it.' } }), async (connection) => {
    assert.equal((await tryProvider(connection, 'model')).problem?.reason, '没有这个模型（404）')
  })
  await withService((_asked, res) => json(res, 404, { error: 'Not Found' }), async (connection) => {
    assert.equal((await tryProvider(connection, 'model')).problem?.reason, '没有这个接口，接口地址或接口类型可能不对（404）')
  })
  await withService((_asked, res) => stream(res, ''), async (connection) => {
    const result = await tryProvider(connection, 'model')
    assert.equal(result.problem, undefined)
    assert.equal(result.silent, true)
  })
  // One that never answers, and one that breaks off in the middle of its answer: the time given runs out on both.
  await withService(() => {}, async (connection) => {
    assert.match((await tryProvider(connection, 'model', { waitMs: 300 })).problem?.reason ?? '', /还没有回答/)
  })
  const half: Answer = (_asked, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ id: 'r', object: 'chat.completion.chunk', created: 1, model: 'small', choices: [{ index: 0, delta: { content: 'O' }, finish_reason: null }] })}\n\n`)
  }
  await withService(half, async (connection) => {
    assert.match((await tryProvider(connection, 'model', { waitMs: 600 })).problem?.reason ?? '', /还没有回答/, 'half an answer is none')
  })
})

test('an answer that was cut short is one: the model is there', async () => {
  await withService((_asked, res) => stream(res, 'O', 'length'), async (connection) => {
    const result = await tryProvider(connection, 'model')
    assert.equal(result.problem, undefined)
    assert.match(result.stopped ?? '', /ran out of output space/)
    assert.equal(typeof result.ms, 'number')
  })
})

test('a service that takes a request only without some field is used like that here as well', async () => {
  // As in a conversation: one that knows no `stream_options`, and one whose model takes no level of thinking.
  const strict: Answer = ({ body }, res) =>
    /stream_options/.test(body)
      ? json(res, 400, { error: { message: 'Unrecognized request argument supplied: stream_options' } })
      : /reasoning_effort/.test(body)
        ? json(res, 400, { error: { message: 'Unsupported parameter: reasoning_effort is not supported with this model.' } })
        : stream(res, 'OK')
  await withService(strict, async (connection, asked) => {
    // Counted, so that `stream_options` is asked for; and with a level, so that one is named.
    const result = await tryProvider({ ...connection, reasoningEffort: 'high' }, 'model', { measured: () => {} })
    assert.equal(result.problem, undefined, JSON.stringify(result))
    assert.equal(asked.length, 3)
    assert.doesNotMatch(asked[2].body, /stream_options|reasoning_effort/)
  })
})

test('a server that does not stream comes to what it would in a conversation', async () => {
  // On the person's own computer such a server is asked for the reply in one piece (`cannotStream`
  // in chat.ts). A conversation finds that out with its tools; the test, without any, has to as well.
  const whole = (res: http.ServerResponse): void =>
    json(res, 200, { id: 'r', object: 'chat.completion', created: 1, model: 'small', choices: [{ index: 0, message: { role: 'assistant', content: 'OK' }, finish_reason: 'stop' }] })
  const streams = ({ body }: Asked): boolean => (JSON.parse(body) as { stream?: boolean }).stream === true
  const servers: Record<string, Answer> = {
    'one that answers in one piece, whatever it is asked': (_asked, res) => whole(res),
    'one whose stream is empty': (asked, res) => (streams(asked) ? void res.writeHead(200, { 'content-type': 'text/event-stream' }).end() : whole(res)),
    'one whose stream breaks off before it begins': (asked, res) => {
      if (!streams(asked)) return whole(res)
      res.writeHead(200, { 'content-type': 'text/event-stream' }).flushHeaders()
      setImmediate(() => res.destroy())
    }
  }
  for (const [name, answer] of Object.entries(servers)) {
    await withService(answer, async (connection, asked) => {
      const tool = { name: 'look', description: 'Looks.', parameters: { type: 'object', properties: {} } }
      const request = { connection, system: 's', messages: [{ role: 'user' as const, content: 'hi' }], tools: [tool], signal: new AbortController().signal, onText: () => {}, onReasoning: () => {} }
      assert.equal((await adapterFor('openai-chat').complete(request)).message.content, 'OK', `${name}, in a conversation`)
      asked.length = 0
      const result = await tryProvider(connection, 'model')
      assert.deepEqual([result.problem, result.silent, result.stopped], [undefined, undefined, undefined], name)
      assert.equal(asked.length, 2, name)
    })
  }
})

test('an answer that is none, or not all of one, is a failure with its reason', async () => {
  const page: Answer = (_asked, res) => void res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Welcome</title>')
  const empty: Answer = (_asked, res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end()
  const garbled: Answer = (_asked, res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end('data: {"half\n\ndata: [DONE]\n\n')
  const hungUp: Answer = (_asked, res) => void res.destroy()
  const brokenOff: Answer = (_asked, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"id":"r","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"O"},"finish_reason":null}]}\n\n', () => res.destroy())
  }
  for (const [answer, reason, saysMore] of [
    [page, '返回的不是完整的回答，接口地址或接口类型可能不对', true],
    [empty, '返回的不是完整的回答，接口地址或接口类型可能不对', true],
    [garbled, '返回的不是完整的回答，接口地址或接口类型可能不对', true],
    // There is a server, so it was not a matter of starting one.
    [hungUp, '连接中途断了', false],
    [brokenOff, '连接中途断了', false]
  ] as const) {
    await withService(answer, async (connection) => {
      for (const kind of ['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const) {
        const { problem } = await tryProvider({ ...connection, kind }, 'model')
        assert.equal(problem?.reason, reason, kind)
        assert.equal(Boolean(problem?.said), saysMore, `${kind}: ${problem?.said}`)
      }
    })
  }
  // An answer in the format of another kind of interface, from the beginning of each.
  const begun = {
    anthropic: 'event: message_start\ndata: {"type":"message_start","message":{"id":"m","type":"message","role":"assistant","model":"m","content":[],"stop_reason":null,"usage":{"input_tokens":1,"output_tokens":1}}}\n\n',
    'openai-chat': 'data: {"id":"r","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"O"},"finish_reason":null}]}\n\n'
  }
  for (const [kind, format] of [['openai-chat', 'anthropic'], ['openai-responses', 'openai-chat'], ['anthropic', 'openai-chat'], ['gemini', 'openai-chat']] as const) {
    await withService((_asked, res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(begun[format]), async (connection) => {
      assert.equal((await tryProvider({ ...connection, kind }, 'model')).problem?.reason, '返回的不是完整的回答，接口地址或接口类型可能不对', `${kind} given ${format}`)
    })
  }
  // And one of its own that ends after its beginning.
  await withService((_asked, res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end(begun.anthropic), async (connection) => {
    assert.equal((await tryProvider({ ...connection, kind: 'anthropic' }, 'model')).problem?.reason, '返回的不是完整的回答，接口地址或接口类型可能不对')
  })
  // What it cost may come by itself, and is no reply.
  const costOnly: Answer = (_asked, res) =>
    void res.writeHead(200, { 'content-type': 'text/event-stream' }).end('data: {"id":"r","object":"chat.completion.chunk","choices":[],"usage":{"prompt_tokens":1,"completion_tokens":0,"total_tokens":1}}\n\ndata: [DONE]\n\n')
  await withService(costOnly, async (connection) => {
    assert.equal((await tryProvider(connection, 'model')).problem?.reason, '返回的不是完整的回答，接口地址或接口类型可能不对')
  })
  // What kept the reply from being streamed is the reason, where it does not come in one piece either.
  const fell: Answer = (_asked, res) => void res.writeHead(200, { 'content-type': 'text/event-stream' }).end('event: error\ndata: {"error":{"message":"The engine fell over"}}\n\n')
  await withService(fell, async (connection) => {
    assert.deepEqual((await tryProvider(connection, 'model')).problem, { reason: '请求没有成功', said: 'The engine fell over' })
  })
})

test('an address that cannot be asked is said to be wrong, and nothing of it is repeated', async () => {
  assert.equal(addressProblem('https://api.example.com/v1'), undefined)
  assert.equal(addressProblem(' http://127.0.0.1:11434/v1 '), undefined)
  for (const baseURL of ['http://127.0.0.1:99999/v1', 'https://api.example.com:99999/v1', 'http://my server/v1', 'http://[::1/v1', '']) {
    assert.equal(addressProblem(baseURL), '这个地址写得不对', baseURL)
  }
  for (const baseURL of ['http://user:pass-word@127.0.0.1:9/v1', 'https://user@api.example.com', 'https://:pass-word@api.example.com']) {
    assert.equal(addressProblem(baseURL), '地址里不能带用户名和密码', baseURL)
  }
  for (const kind of ['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const) {
    for (const step of ['list', 'model'] as const) {
      const at = (baseURL: string): Connection => ({ provider: 'p', kind, apiKey: 'typed-key', baseURL, model: 'small', reasoningEffort: 'default' })
      assert.deepEqual(await tryProvider(at('http://user:pass-word@127.0.0.1:9/v1'), step), { problem: { reason: '地址里不能带用户名和密码' } }, `${kind}, ${step}`)
      assert.deepEqual(await tryProvider(at('http://127.0.0.1:99999/v1'), step), { problem: { reason: '这个地址写得不对' } }, `${kind}, ${step}`)
    }
  }
})

test('a test ends with its form', async () => {
  let gone = false
  const slow: Answer = (_asked, res) => void res.on('close', () => (gone = true))
  await withService(slow, async (connection, asked) => {
    const form = new AbortController()
    const test = tryProvider(connection, 'model', { signal: form.signal })
    while (asked.length === 0) await new Promise((resolve) => setImmediate(resolve))
    form.abort()
    assert.deepEqual(await test, { problem: { reason: '测试中断了' } })
    while (!gone) await new Promise((resolve) => setImmediate(resolve))
    // One that was left before it began asks for nothing.
    assert.deepEqual(await tryProvider(connection, 'model', { signal: form.signal }), { problem: { reason: '测试中断了' } })
    assert.equal(asked.length, 1)
  })
})

test('an address nothing answers at', async () => {
  let connection!: Connection
  await withService(() => {}, async (there) => void (connection = there))
  // Closed by now. On this computer, the server was most likely not started.
  for (const kind of ['openai-chat', 'openai-responses', 'anthropic', 'gemini'] as const) {
    const gone = { ...connection, kind }
    assert.deepEqual(await tryProvider(gone, 'list'), { problem: { reason: '连不上，本地的模型服务启动了吗？' } }, kind)
  }
})

test('the words for what goes wrong, by what each service answers', () => {
  const away = { apiKey: 'k', baseURL: 'https://api.example.com/v1' }
  const refused = (status: number, message: string): Error => Object.assign(new Error(message), { status })
  const reason = (err: unknown, step: 'list' | 'model' = 'model'): string => problemOf(err, away, step).reason

  // As DeepSeek, Anthropic, Gemini and xAI word a key they do not take: the last two answer 400.
  assert.equal(reason(refused(401, '401 Authentication Fails, Your api key: ****1234 is invalid')), 'API Key 无效（401）')
  assert.equal(reason(refused(401, '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}')), 'API Key 无效（401）')
  assert.equal(reason(new GeminiError('API key not valid. Please pass a valid API key. (HTTP 400 INVALID_ARGUMENT)', 400), 'list'), 'API Key 无效（400）')
  assert.equal(reason(refused(400, '400 Incorrect API key provided: xa***ey. You can obtain an API key from https://console.x.ai.')), 'API Key 无效（400）')
  // No money: DeepSeek's 402, Anthropic's 400.
  assert.equal(reason(refused(402, '402 Insufficient Balance')), '余额不足（402）')
  assert.equal(reason(refused(400, '400 Your credit balance is too low to access the Anthropic API.')), '余额不足（400）')
  // No such model: most say 404, DeepSeek 400. Asked for a list, a 404 is about the list.
  assert.equal(reason(refused(400, '400 Model Not Exist')), '没有这个模型（400）')
  assert.equal(reason(refused(400, '400 The supported API model names are deepseek-flash, deepseek-v4-pro, but you passed deepseek-nope. (request_id: 1cdbd69c)')), '没有这个模型（400）')
  assert.equal(reason(refused(404, "404 model 'qwen' not found, try pulling it first")), '没有这个模型（404）')
  assert.equal(
    reason(new GeminiError('models/gemini-9.9 is not found for API version v1beta, or is not supported for generateContent. (HTTP 404 NOT_FOUND)', 404)),
    '没有这个模型（404）'
  )
  assert.equal(reason(refused(404, 'The model `gpt-5.5` does not exist or you do not have access to it.')), '没有这个模型（404）', 'names with a full stop in them')
  assert.equal(reason(refused(404, '404 {"type":"error","error":{"type":"not_found_error","message":"model: claude-nope"}}')), '没有这个模型（404）')
  // Where the address is wrong the word may be there as well, in the URL.
  assert.equal(reason(refused(404, '404 The requested URL /v9/models/gemini:streamGenerateContent was not found on this server.')), '没有这个接口，接口地址或接口类型可能不对（404）')
  assert.equal(reason(refused(404, '404 Invalid URL (POST /v1/v1/responses)')), '没有这个接口，接口地址或接口类型可能不对（404）')
  assert.equal(reason(refused(404, '404 This model is only supported in v1/responses and not in v1/chat/completions.')), '这个模型不能用这种接口类型（404）')
  assert.equal(reason(refused(404, '404 model list not found'), 'list'), '这个地址没有模型列表（404）')
  // What says nothing more than that.
  assert.equal(reason(refused(400, '400 Unsupported parameter')), '服务拒绝了请求（400）')
  assert.equal(reason(refused(500, '500 Internal Server Error')), '服务出了问题（500）')
  assert.equal(reason(refused(503, '503 Service Unavailable')), '服务太忙（503）')
  assert.equal(reason(refused(529, '529 Overloaded')), '服务太忙（529）')
  assert.equal(reason(new GeminiError('The service sent the request on to https://elsewhere.example (HTTP 302).', 302), 'list'), '这个地址转到了别处（302）')
  assert.equal(reason(new ServiceError('The ChatGPT sign-in is no longer valid.', 'chatgpt-sign-in', 401), 'list'), '登录已经失效，需要重新登录')

  // A connection that failed, from what lies under the error the client throws.
  const failed = (code: string): Error => new Error('Connection error.', { cause: new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code }) }) })
  assert.equal(reason(failed('ENOTFOUND')), '找不到这个地址')
  assert.equal(reason(failed('ECONNREFUSED')), '连不上这个地址')
  assert.equal(reason(failed('DEPTH_ZERO_SELF_SIGNED_CERT')), '这个地址的证书有问题，没有连接')
  assert.equal(reason(failed('UND_ERR_CONNECT_TIMEOUT')), '一直没有回应')
  assert.equal(reason(new Error('Request timed out.')), '一直没有回应')
  assert.equal(reason(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), '一直没有回应')
  const everyAddress = new AggregateError([Object.assign(new Error('no'), { code: 'ECONNREFUSED' })], 'all failed')
  assert.equal(problemOf(new TypeError('fetch failed', { cause: everyAddress }), { apiKey: NO_KEY, baseURL: 'http://localhost:11434/v1' }, 'list').reason, '连不上，本地的模型服务启动了吗？')
  assert.equal(problemOf(failed('ECONNREFUSED'), away, 'model').said, undefined, '"Connection error." adds nothing')

  // A connection that was there, and broke: told by the code of the error underneath, or by its words.
  for (const code of ['ECONNRESET', 'EPIPE', 'UND_ERR_SOCKET']) assert.equal(reason(failed(code)), '连接中途断了', code)
  for (const words of ['terminated', 'other side closed', 'socket hang up', 'Premature close']) assert.equal(reason(new TypeError(words)), '连接中途断了', words)
  // Also where the adapter has words of its own for it, with the error they came of underneath.
  const named = new Error('Could not reach the model server at http://127.0.0.1:9/v1. Is it running?', { cause: failed('ECONNREFUSED') })
  assert.deepEqual(problemOf(named, { apiKey: NO_KEY, baseURL: 'http://127.0.0.1:9/v1' }, 'model'), { reason: '连不上，本地的模型服务启动了吗？' })

  // Anything else is told by what is said of it, below; a service's page of text is cut.
  assert.deepEqual(problemOf(new Error('Something else.'), away, 'model'), { reason: '请求没有成功', said: 'Something else.' })
  assert.deepEqual(problemOf(new Error(''), away, 'model'), { reason: '请求没有成功' })
  assert.equal(problemOf(refused(500, 'x'.repeat(5000)), away, 'model').said?.length, 300)

  // What a service says is made fit to show: without the key it may send back, on one line, and
  // without what would not show, or would turn the line around.
  const leaky = { apiKey: 'sk-very-secret', baseURL: 'https://api.example.com/v1' }
  const said = (message: string, asked = leaky): string | undefined => problemOf(refused(500, message), asked, 'model').said
  assert.equal(said('no account for sk-very-secret, though sk-very-secret was sent'), 'no account for [API Key], though [API Key] was sent')
  assert.equal(problemOf(new Error('Invalid character in header: sk-very-secret'), leaky, 'list').said, 'Invalid character in header: [API Key]')
  // Not cut in the middle of a key, which would leave the beginning of it.
  assert.doesNotMatch(said(`${'x'.repeat(290)}sk-very-secret`) ?? '', /sk-/)
  assert.equal(said('one\n  two\tthree'), 'one two three')
  // The words of a JSON body, which Anthropic's client hands on whole, and none of the body around them.
  assert.equal(said('401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"},"request_id":"req_1"}'), '401 invalid x-api-key')
  assert.equal(said('{"message":"no \\"sk-very-secret\\" here"}'), 'no "[API Key]" here')
  for (const whole of ['{"error":{"type":"api_error"}}', '{"message":7}', 'half {"message":"of', 'a {name} in braces']) assert.equal(said(whole), whole)
  assert.equal(said(`a${String.fromCodePoint(0x202e)}b${String.fromCodePoint(0x200b)}c`), 'abc')
  // A key too short to tell from a word, and the stand-in for none, are not looked for.
  assert.equal(said('the key is bad', { ...leaky, apiKey: 'key' }), 'the key is bad')
  assert.equal(said('not a local address', { ...leaky, apiKey: NO_KEY }), 'not a local address')

  // No list to give, and an answer that is none.
  for (const status of [404, 405, 501]) assert.equal(offersNoList(refused(status, 'no')), true, String(status))
  for (const status of [400, 401, 403, 429, 500]) assert.equal(offersNoList(refused(status, 'no')), false, String(status))
  assert.equal(offersNoList(new SyntaxError('Unexpected token <')), true)
  assert.equal(offersNoList(failed('ENOTFOUND')), false)
  assert.equal(reason(new SyntaxError('Unexpected token <'), 'list'), '返回的不是模型列表')

  // All of it that reaches the page is the message of an error: the reason first, what was said below.
  assert.equal(problemText({ reason: 'API Key 无效（401）', said: '401 no' }), 'API Key 无效（401）\n401 no')
  assert.equal(problemText({ reason: '找不到这个地址' }), '找不到这个地址')
})

test('a form is tried out by the rules of saving it, and without saving it', () => {
  const stored = 'c3RvcmVk'
  const settings = model.readSettings({
    providers: [
      { id: 'one', name: 'One', kind: 'openai-chat', baseURL: 'https://api.one.example/v1', model: 'a', encryptedKey: stored, efforts: { b: 'high' } },
      { id: 'chatgpt', name: 'ChatGPT', kind: 'openai-responses', baseURL: 'https://chatgpt.example', model: 'gpt', auth: 'chatgpt', encryptedLogin: 'BLOB', signedIn: true }
    ]
  })
  const before = structuredClone(settings)
  const form = (more: object) => ({ id: 'one', name: 'One', kind: 'openai-chat' as const, baseURL: 'https://api.one.example/v1', model: 'b', ...more })

  // The same host: the stored key goes along, with what is kept for the model of the form. A key that was typed in takes its place.
  const same = model.asSaved(settings, form({ baseURL: 'https://api.one.example/v2' }))
  assert.equal(same.encryptedKey, stored)
  assert.equal(same.baseURL, 'https://api.one.example/v2')
  assert.equal(model.effortOf(same), 'high')
  assert.equal(model.asSaved(settings, form({}), 'typed').encryptedKey, 'typed')

  // Another host is not sent the stored key, however much of its name is the same.
  for (const baseURL of ['https://api.two.example/v1', 'https://api.one.example.two.example/v1', 'https://api.one.example:8443/v1', 'http://localhost:1234/v1']) {
    assert.equal(model.asSaved(settings, form({ baseURL })).encryptedKey, undefined, baseURL)
  }
  assert.equal(model.asSaved(settings, form({ baseURL: 'https://api.two.example/v1' }), 'typed').encryptedKey, 'typed', 'one that was typed in for it is')

  // Nor does any key cross the network as it is: neither the stored one nor one that was typed in.
  const refused = { message: model.KEY_NEEDS_HTTPS }
  assert.throws(() => model.asSaved(settings, form({ baseURL: 'http://api.one.example/v1' })), refused)
  assert.throws(() => model.asSaved(settings, form({ id: undefined, baseURL: 'http://api.two.example/v1' }), 'typed'), refused)
  assert.equal(model.asSaved(settings, form({ baseURL: 'http://192.168.1.20:8000/v1' }), 'typed').encryptedKey, 'typed', 'but to a number on the local network')

  // One that is being added is tried as it would be added, under the id it would get.
  const added = model.asSaved(settings, form({ id: undefined, name: 'Two', baseURL: 'https://api.two.example/v1' }), 'typed')
  assert.deepEqual([added.id, added.name, added.encryptedKey], ['two', 'Two', 'typed'])
  // A sign-in has neither a key nor an address to choose.
  const signIn = model.asSaved(settings, form({ id: 'chatgpt', baseURL: 'https://elsewhere.example' }), 'typed')
  assert.deepEqual([signIn.auth, signIn.baseURL, signIn.encryptedKey], ['chatgpt', 'https://chatgpt.example', undefined])
  assert.throws(() => model.asSaved(settings, form({ id: 'gone' })), /no longer exists/)
  assert.throws(() => model.asSaved(settings, form({ baseURL: 'api.one.example' })), /must start with http/)

  assert.deepEqual(settings, before, 'nothing of it was kept')
})
