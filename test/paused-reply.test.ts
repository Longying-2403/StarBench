// A reply that its service pauses. Claude's searches run within the request, and after some rounds
// of them the service stops in the middle of the reply, hands over what there is (`pause_turn`) and
// goes on once it has it back. What is sent for that, what is kept, counted and shown of such a
// reply, and what becomes of a search that never got its results: the service refuses every
// conversation that has one, or that has results without their search. The shapes and the rules are
// those of the documentation of the Messages API, as read on 2026-12-24.
// The requests are caught on their way out and answered here, so that nothing leaves this computer.
// Run with: node --test test/paused-reply.test.ts
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { sendable } from '../src/main/compaction.ts'
import { anthropicParams } from '../src/main/providers/anthropic.ts'
import type { Connection, ModelRequest } from '../src/main/providers/index.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import type { ExchangeDraft } from '../src/main/trace.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { addStep, emptyStats, roundsOf } from '../src/shared/stats.ts'
import type { StepMeasure } from '../src/shared/stats.ts'
import type { AgentEvent, ChatMessage, StoredMessage, WebActivity } from '../src/shared/types.ts'
import { tempFolder } from './temp-folders.ts'

type Piece = Record<string, any>
type Reply = Extract<ChatMessage, { role: 'assistant' }>

/** How the stand-in answers one request. */
interface Answer {
  /** What it writes, as the blocks of the whole message. */
  blocks?: Piece[]
  /** Why the message ends. */
  stop?: string
  usage?: Piece
  /** What it tells of the cost when it begins, where that is not the whole. */
  began?: Piece
  /** All of it arrives in one piece, and not event by event. */
  atOnce?: boolean
  /** No whole message: after these blocks, the last of them without its end, the connection drops, or nothing more comes. */
  then?: 'drops' | 'waits'
  /** It turns the request down with this status, and says why, or where to go instead. */
  status?: number
  says?: string
  to?: string
}

/** The events that make up a message, as the Messages API streams them. */
function eventsOf({ blocks = [], stop = 'end_turn', usage = {}, began = usage, then }: Answer): Piece[] {
  const events: Piece[] = [
    {
      type: 'message_start',
      message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-test-1', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1, ...began } }
    }
  ]
  blocks.forEach((block, index) => {
    const start = (content_block: Piece) => events.push({ type: 'content_block_start', index, content_block })
    const more = (delta: Piece) => events.push({ type: 'content_block_delta', index, delta })
    if (block.type === 'text') {
      start({ ...block, text: '', ...(block.citations ? { citations: [] } : {}) })
      for (const citation of block.citations ?? []) more({ type: 'citations_delta', citation })
      more({ type: 'text_delta', text: block.text })
    } else if (block.type === 'thinking') {
      start({ ...block, thinking: '', signature: '' })
      if (block.thinking) more({ type: 'thinking_delta', thinking: block.thinking })
      if (block.signature) more({ type: 'signature_delta', signature: block.signature })
    } else if (block.type === 'tool_use' || block.type === 'server_tool_use') {
      start({ ...block, input: {} })
      const input = JSON.stringify(block.input)
      more({ type: 'input_json_delta', partial_json: input.slice(0, 4) })
      more({ type: 'input_json_delta', partial_json: input.slice(4) })
    } else {
      start(block)
    }
    if (!then || index < blocks.length - 1) events.push({ type: 'content_block_stop', index })
  })
  if (!then) events.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9, ...usage } }, { type: 'message_stop' })
  return events
}

const supported = { supported: true }
const MODEL = {
  type: 'model',
  id: 'claude-test-1',
  display_name: 'Claude Test 1',
  created_at: '2026-01-01T00:00:00Z',
  max_input_tokens: 1_000_000,
  max_tokens: 32_000,
  capabilities: {
    thinking: { supported: true, types: { adaptive: supported, enabled: { supported: false }, disabled: supported, between_tools: supported } },
    effort: { supported: true, low: supported, medium: supported, high: supported, xhigh: null, max: supported }
  }
}

const realFetch = globalThis.fetch
after(() => void (globalThis.fetch = realFetch))

/** A stand-in for Claude at its own address. It answers one request after another with `answers`, and keeps what it was asked. */
function claude(answers: (Answer | (() => Answer))[]): Piece[] {
  const asked: Piece[] = []
  const encoder = new TextEncoder()
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.pathname.startsWith('/v1/models/')) return Response.json(MODEL)
    asked.push(JSON.parse(String(init?.body)))
    const next = answers[asked.length - 1] ?? { status: 400, says: 'one request more than was to come' }
    const answer = typeof next === 'function' ? next() : next
    if (answer.status) {
      // The client is told not to ask again by itself, as it otherwise would for some of these, after a while.
      const headers = { 'content-type': 'application/json', 'x-should-retry': 'false', ...(answer.to ? { location: answer.to } : {}) }
      return new Response(JSON.stringify({ type: 'error', error: { type: 'an_error', message: answer.says ?? 'no' } }), { status: answer.status, headers })
    }
    const events = eventsOf(answer)
    const signal = init?.signal
    const body = new ReadableStream({
      async pull(stream) {
        const next = events.splice(0, answer.atOnce ? events.length : 1)
        if (next.length) return stream.enqueue(encoder.encode(next.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')))
        if (!answer.then) return stream.close()
        if (answer.then === 'drops') return stream.error(new TypeError('terminated'))
        if (signal && !signal.aborted) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
        stream.error(new DOMException('This operation was aborted', 'AbortError'))
      }
    })
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
  }) as typeof fetch
  return asked
}

const connection = (more: Partial<Connection> = {}): Connection => ({
  provider: 'anthropic',
  kind: 'anthropic',
  apiKey: 'test-key',
  baseURL: 'https://api.anthropic.com',
  model: 'claude-test-1',
  reasoningEffort: 'default',
  webSearch: true,
  ...more
})

/** Says something in the conversation and runs the turn that answers it, with one tool of the app's. */
async function say(messages: StoredMessage[], words: string, more: Partial<TurnOptions> = {}, conn = connection()) {
  // What the memory told a model is noted with a message, and what went before goes along only where that is known.
  messages.push({ role: 'user', content: words, memoryContext: 'none' })
  const tools = new ToolRegistry()
  tools.register({ name: 'look', description: 'looks at something', needsPermission: false, run: () => 'seen' }, 'builtin')
  const events: AgentEvent[] = []
  const measured: StepMeasure[] = []
  const { emit, ...rest } = more
  await runTurn({
    connection: conn,
    workspace: await tempFolder('starbench-paused-'),
    messages,
    signal: new AbortController().signal,
    tools,
    alwaysAllowed: new Set(),
    emit: (event) => {
      events.push(event)
      emit?.(event)
    },
    checkpoint: () => {},
    requestPermission: async () => 'allow',
    stats: { step: (measure: StepMeasure) => void measured.push(measure), tool: () => {} },
    ...rest
  })
  const of = <T extends AgentEvent['type']>(type: T) => events.filter((e): e is Extract<AgentEvent, { type: T }> => e.type === type)
  return {
    events,
    measured,
    text: of('text_delta').map((e) => e.text).join(''),
    reasoning: of('reasoning_delta').map((e) => e.text).join(''),
    activity: of('web_activity').map((e) => e.activity),
    errors: of('error').map((e) => e.message)
  }
}

/** The replies in a conversation, in order. */
const replies = (messages: readonly StoredMessage[]): Reply[] => messages.filter((m): m is Reply => m.role === 'assistant')

const thinks = (thinking: string): Piece => ({ type: 'thinking', thinking, signature: `SIG of ${thinking}` })
const searches = (n: number, query = `question ${n}`): Piece => ({ type: 'server_tool_use', id: `srvtoolu_${n}`, name: 'web_search', input: { query } })
const found = (n: number): Piece => ({ type: 'web_search_tool_result', tool_use_id: `srvtoolu_${n}`, content: [{ type: 'web_search_result', url: `https://site${n}.example/`, title: `Site ${n}`, encrypted_content: `ENC${n}`, page_age: null }] })
/** Words of the reply, with the pages they rest on. */
const says = (text: string, ...pages: number[]): Piece => ({
  type: 'text',
  text,
  ...(pages.length ? { citations: pages.map((n) => ({ type: 'web_search_result_location', url: `https://site${n}.example/`, title: `Site ${n}`, encrypted_index: `IDX${n}`, cited_text: '…' })) } : {})
})
const looks = { type: 'tool_use', id: 'toolu_1', name: 'look', input: {} }
/** What a reply is told to have searched for where nothing came of it. */
const noted = (n: number): Piece => ({ type: 'text', text: `[Earlier you searched the web for "question ${n}"; no results had come when this message ended.]` })

const user = (content: string): Piece => ({ role: 'user', content })
const own = (...content: Piece[]): Piece => ({ role: 'assistant', content })
const activity = (n: number): WebActivity => ({ id: `srvtoolu_${n}`, kind: 'search', status: 'done', queries: [`question ${n}`], sources: [{ url: `https://site${n}.example/`, title: `Site ${n}` }] })

// What a reply is made of that is paused after two searches, the second still without its results.
const FIRST = [thinks('Look it up.'), searches(1), found(1), says('It rains. ', 1), searches(2)]
const SECOND = [found(2), says('The wind is strong', 2), searches(3), found(3)]

/** Whether every search in a request has its results and every result its search. */
function paired(request: Piece): boolean {
  const blocks: Piece[] = request.messages.flatMap((m: Piece) => (Array.isArray(m.content) ? m.content : []))
  const begun = blocks.filter((b) => b.type === 'server_tool_use').map((b) => b.id)
  const ended = blocks.filter((b) => b.type === 'web_search_tool_result').map((b) => b.tool_use_id)
  return JSON.stringify(begun) === JSON.stringify(ended)
}

test('a reply that the service pauses is gone on with until it is whole, and is one reply', async () => {
  const third = [says(' and it is cold.', 3, 1)]
  const asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { blocks: SECOND, stop: 'pause_turn' }, { blocks: third }, { blocks: [says('Tomorrow too.')] }])
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'How is the weather?')

  // What was handed over goes back as it came, piece by piece, as the last of the conversation: nobody says anything after it.
  assert.equal(asked.length, 3)
  const [{ messages: said, ...first }, ...later] = asked
  assert.deepEqual(said, [user('How is the weather?')])
  assert.deepEqual(later[0].messages, [...said, own(...FIRST)])
  assert.deepEqual(later[1].messages, [...said, own(...FIRST), own(...SECOND)])
  // All else is as it was in the first request, the tools with the search among them.
  for (const { messages: _said, ...rest } of later) assert.deepEqual(rest, first)
  assert.deepEqual(first.tools.map((tool: Piece) => tool.name), ['web_search', 'web_fetch', 'look'])

  // The person sees one reply being written, with its searches.
  const text = 'It rains. The wind is strong and it is cold.'
  assert.deepEqual([turn.text, turn.reasoning, turn.errors], [text, 'Look it up.', []])
  assert.equal(turn.events.filter((e) => e.type === 'assistant_done').length, 1)

  // One reply is kept, with all its searches and the pages it names, and with all the service wrote.
  const [reply, ...others] = replies(messages)
  assert.equal(others.length, 0)
  assert.equal(reply.content, text)
  assert.deepEqual(reply.web, [activity(1), activity(2), activity(3)])
  // The numbers go on from piece to piece, and stand where their words end in the whole of the text.
  assert.deepEqual(reply.cited?.pages.map((page) => page.title), ['Site 1', 'Site 2', 'Site 3'])
  assert.deepEqual(reply.cited?.marks, [
    { at: 'It rains.'.length, page: 0 },
    { at: 'It rains. The wind is strong'.length, page: 1 },
    { at: text.length, page: 2 },
    { at: text.length, page: 0 }
  ])
  assert.deepEqual(reply.origin?.replay, [...FIRST, ...SECOND, ...third])

  // It is one step of the conversation, however many requests it took.
  assert.equal(turn.measured.length, 1)

  // From then on it goes back as one message.
  await say(messages, 'And tomorrow?')
  assert.deepEqual(asked[3].messages, [user('How is the weather?'), own(...FIRST, ...SECOND, ...third), user('And tomorrow?')])
  assert.ok(paired(asked[3]))
})

test('a reply is gone on with only so often: then it says so, and goes on once the person asks for that', async () => {
  // A service that never comes to an end: every request searches once more, and pauses.
  const part = (n: number): Piece[] => [...(n > 1 ? [found(n - 1)] : []), says(`${n}. `), searches(n)]
  const asked = claude([...[1, 2, 3, 4, 5, 6].map((n) => ({ blocks: part(n), stop: 'pause_turn' })), { blocks: [says('Here it is.')] }])
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'Find it')

  assert.equal(asked.length, 6)
  assert.deepEqual(turn.errors, ['模型搜索网页太久，回答还没有写完，先停在这里。发送“继续”，它会接着写。'])
  assert.equal(turn.events.at(-1)?.type, 'turn_end')
  assert.equal(replies(messages)[0].content, '1. 2. 3. 4. 5. 6. ')

  // Asked to go on, the model has all that it had found. The search nobody ran is told of in words: a request with it would be refused.
  const { errors } = await say(messages, '继续')
  assert.deepEqual(errors, [])
  assert.deepEqual(asked[6].messages, [user('Find it'), own(...[1, 2, 3, 4, 5, 6].flatMap(part).slice(0, -1), noted(6)), user('继续')])
  assert.ok(paired(asked[6]))
})

test('a gateway that pauses is gone on with as well, and no more often', async () => {
  const gateway = connection({ baseURL: 'https://gateway.example.com', webSearch: false })
  const asked = claude(Array.from({ length: 9 }, () => ({ blocks: [says('More. ')], stop: 'pause_turn' })))
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'Go', {}, gateway)
  assert.equal(asked.length, 6)
  assert.equal(turn.errors.length, 1)
  assert.equal(replies(messages)[0].content, 'More. '.repeat(6))
})

test('the stop button ends a reply that is gone on with, and what the model had found is kept as long as nothing was written behind it', async () => {
  // Pressed as the second request goes out.
  const early = new AbortController()
  let asked = claude([
    { blocks: FIRST, stop: 'pause_turn' },
    () => {
      early.abort()
      return { then: 'waits' }
    },
    { blocks: [says('Yes.')] }
  ])
  let messages: StoredMessage[] = []
  let turn = await say(messages, 'How is the weather?', { signal: early.signal })
  assert.deepEqual([asked.length, turn.errors, replies(messages)[0].content], [2, [], 'It rains. '])
  assert.deepEqual(replies(messages)[0].origin?.replay, FIRST)
  await say(messages, 'Is that all?')
  assert.deepEqual(asked[2].messages, [user('How is the weather?'), own(...FIRST.slice(0, -1), noted(2)), user('Is that all?')])

  // Pressed once more of the reply stands there: that part is known in words alone, and so the whole reply goes back in words.
  const late = new AbortController()
  asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { blocks: [found(2), says('The wind', 2)], then: 'waits' }, { blocks: [says('Yes.')] }])
  messages = []
  turn = await say(messages, 'How is the weather?', { signal: late.signal, emit: (event) => void (event.type === 'text_delta' && event.text === 'The wind' && late.abort()) })
  assert.deepEqual([asked.length, turn.errors, replies(messages)[0].content], [2, [], 'It rains. The wind'])
  assert.equal(replies(messages)[0].origin?.replay, undefined)
  // The pages it named stay with its words.
  assert.deepEqual(replies(messages)[0].cited?.marks, [{ at: 9, page: 0 }, { at: 18, page: 1 }])
  await say(messages, 'Is that all?')
  assert.equal(asked[2].messages.length, 3)
  assert.match(asked[2].messages[1].content[0].text, /^\[Earlier you searched the web for "question 1" and read the results; [^]*\n\nIt rains\. The wind$/)
  assert.equal(asked[2].messages[1].content.length, 1)
})

test('a reply that cannot be gone on with is kept, with the reason; what the service will not take back is not sent again', async () => {
  const whole = [...FIRST.slice(0, -1), noted(2)]
  /** What is told where the request behind the pause fails so, and what of the reply goes out with the next message. */
  const failing = async (answer: Answer) => {
    const asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, answer, { blocks: [says('Yes.')] }])
    const messages: StoredMessage[] = []
    const turn = await say(messages, 'How is the weather?')
    assert.equal(asked.length, 2, 'the request was made once')
    assert.equal(replies(messages)[0].content, 'It rains. ')
    assert.equal(turn.errors.length, 1)
    assert.deepEqual((await say(messages, 'Go on')).errors, [])
    assert.ok(paired(asked[2]))
    const [, reply, next] = asked[2].messages
    assert.deepEqual(next, user('Go on'))
    return { error: turn.errors[0], sent: reply.content as Piece[] }
  }

  // The service is busy, or does not take the key any more: nothing is wrong with what it handed over.
  const busy = await failing({ status: 529, says: 'Overloaded' })
  assert.match(busy.error, /^529 .*Overloaded/)
  assert.deepEqual(busy.sent, whole)
  const refused = await failing({ status: 401, says: 'invalid x-api-key: test-key' })
  assert.match(refused.error, /^401 .*invalid x-api-key: \[API Key\]/, 'the key it says back is not told')
  assert.deepEqual(refused.sent, whole)
  // It sends the request elsewhere, which is not followed, and is told of as for any request.
  const elsewhere = await failing({ status: 307, to: 'https://elsewhere.example/v1/messages?key=1' })
  assert.match(elsewhere.error, /sent the request on to https:\/\/elsewhere\.example \(HTTP 307\)\. StarBench does not follow it/)
  assert.deepEqual(elsewhere.sent, whole)

  // It took the conversation before, so what it does not take now is what it handed over itself. The reply goes back as its words.
  const words = /^\[Earlier you searched the web for "question 1" and read the results; [^]*\n\[Earlier you searched the web for "question 2"; no results had come when this message ended\.\]\n\nIt rains\. $/
  for (const [status, message, error] of [
    [400, 'messages.1.content.4: something is wrong with it', /^400 .*something is wrong with it/],
    [413, 'Request exceeds the maximum size', /^413 .*maximum size/],
    [422, 'content: not a block I know', /^422 .*not a block I know/],
    [400, 'prompt is too long: 1000123 tokens > 1000000 maximum', /^The conversation no longer fits in the model's context window\.$/]
  ] as const) {
    const turned = await failing({ status, says: message })
    assert.match(turned.error, error)
    assert.equal(turned.sent.length, 1)
    assert.match(turned.sent[0].text, words)
  }
})

test('a reply that is gone on with ends as any other: declined, cut off, too long, or with a tool of the app to run', async () => {
  for (const [stop, error] of [
    ['refusal', 'The model declined this request.'],
    ['max_tokens', 'The model ran out of output space before it finished.'],
    ['model_context_window_exceeded', "The conversation no longer fits in the model's context window."]
  ]) {
    const asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { blocks: [found(2), says('The wi', 2)], stop }, { blocks: [says('Yes.')] }])
    const messages: StoredMessage[] = []
    const turn = await say(messages, 'How is the weather?')
    assert.deepEqual([asked.length, turn.errors, replies(messages)[0].content], [2, [error], 'It rains. The wi'], stop)
    // As ever with such an end, the reply goes back as its words.
    await say(messages, 'Go on')
    assert.deepEqual(asked[2].messages[1].content.map((block: Piece) => block.type), ['text'], stop)
    assert.match(asked[2].messages[1].content[0].text, /"question 2" and read the results; [^]*\n\nIt rains\. The wi$/)
  }

  // A tool of the app's is run before anything goes on, also where the service says that it has paused.
  const results = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'seen' }] }
  for (const stop of ['tool_use', 'pause_turn']) {
    const asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { blocks: [found(2), looks], stop }, { blocks: [says('Done.')] }])
    const messages: StoredMessage[] = []
    const turn = await say(messages, 'How is the weather?')
    assert.deepEqual([turn.errors, replies(messages).map((reply) => reply.content)], [[], ['It rains. ', 'Done.']], stop)
    assert.deepEqual(asked[2].messages, [user('How is the weather?'), own(...FIRST, found(2), looks), results], stop)
  }
})

test('a reply that is stopped or cut short with nothing written yet still keeps what was found', async () => {
  const silent = [searches(1), found(1), searches(2)]
  const stop = new AbortController()
  let asked = claude([
    { blocks: silent, stop: 'pause_turn' },
    () => {
      stop.abort()
      return { then: 'waits' }
    },
    { blocks: [says('Yes.')] }
  ])
  let messages: StoredMessage[] = []
  await say(messages, 'Weather?', { signal: stop.signal })
  assert.deepEqual(replies(messages).map((reply) => [reply.content, reply.web?.map((a) => a.status)]), [['', ['done', 'running']]])
  await say(messages, 'Go on')
  assert.deepEqual(asked[2].messages, [user('Weather?'), own(searches(1), found(1), noted(2)), user('Go on')])

  // 立即发送: the person has something to say at once, and the reply ends for it. The turn goes on.
  let cut: (() => void) | undefined
  asked = claude([
    { blocks: FIRST, stop: 'pause_turn' },
    () => {
      cut?.()
      return { then: 'waits' }
    },
    { blocks: [says('Dry.')] }
  ])
  messages = []
  const turn = await say(messages, 'Weather?', {
    asking: (how) => void (cut = how),
    interjected: async () => {
      const said = { role: 'user', content: 'Only today', memoryContext: 'none' } as const
      messages.push(said)
      return said
    }
  })
  assert.deepEqual([asked.length, turn.errors, replies(messages).map((reply) => reply.content)], [3, [], ['It rains. ', 'Dry.']])
  assert.deepEqual(asked[2].messages, [user('Weather?'), own(...FIRST.slice(0, -1), noted(2)), user('Only today')])
})

test('a connection that drops behind the pause is asked for again, as long as nothing of that request was shown', async () => {
  // Twice: once in a search, once as the model begins to think.
  const drops: Answer[] = [{ blocks: [found(2), searches(7)], then: 'drops' }, { blocks: [thinks('')], then: 'drops' }]
  let asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, ...drops, { blocks: [thinks('Now the wind.'), ...SECOND], stop: 'pause_turn' }, ...drops, { blocks: [says('.')] }])
  let messages: StoredMessage[] = []
  let turn = await say(messages, 'How is the weather?')
  assert.deepEqual([asked.length, turn.errors], [7, []])
  assert.deepEqual(asked[2], asked[1])
  assert.deepEqual(asked[3], asked[1])
  assert.deepEqual(asked[6].messages.length, 3)
  const [reply] = replies(messages)
  assert.equal(reply.content, 'It rains. The wind is strong.')
  // Of the requests that broke off nothing is left in the reply: no search, and no blank lines among the thinking.
  assert.deepEqual(reply.web?.map((a) => a.id), ['srvtoolu_1', 'srvtoolu_2', 'srvtoolu_3'])
  assert.equal(reply.reasoning_content, 'Look it up.\n\nNow the wind.')
  assert.equal(turn.reasoning, 'Look it up.\n\nNow the wind.')
  assert.deepEqual(reply.cited?.pages.length, 2)

  // It drops each time: after the third the reply ends there, with all the model had found.
  asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, ...Array.from({ length: 5 }, (): Answer => ({ blocks: [], then: 'drops' }))])
  messages = []
  turn = await say(messages, 'How is the weather?')
  assert.deepEqual([asked.length, turn.errors], [4, ['terminated']])
  assert.deepEqual(replies(messages)[0].origin?.replay, FIRST)

  // Words that were shown are not written a second time.
  asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { blocks: [found(2), says('The wi', 2)], then: 'drops' }])
  messages = []
  turn = await say(messages, 'How is the weather?')
  assert.deepEqual([asked.length, turn.errors, replies(messages)[0].content], [2, ['terminated'], 'It rains. The wi'])
  assert.equal(replies(messages)[0].origin?.replay, undefined)
})

test('without room for faster answers behind the pause, the reply is gone on with at the usual speed', async () => {
  const asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, { status: 429, says: 'fast mode is full' }, { blocks: SECOND, stop: 'pause_turn' }, { blocks: [says('.')] }])
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'How is the weather?', {}, connection({ fast: true }))
  assert.deepEqual([turn.errors, turn.text], [[], 'It rains. The wind is strong.'])
  assert.deepEqual(asked.map((request) => request.speed), ['fast', 'fast', undefined, undefined])
  assert.deepEqual(asked[2].messages, asked[1].messages)
})

test('a search that waits for a tool of the app is run with the next request, and its card keeps what was asked', async () => {
  const mixed = [thinks('Both.'), searches(1), looks]
  const after = [found(1), says('It rains.', 1)]
  const asked = claude([{ blocks: mixed, stop: 'tool_use' }, { blocks: after }, { blocks: [says('Yes.')] }])
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'Weather?')
  // Nothing but the result of the tool goes behind it, or the service would refuse the request.
  const results = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'seen' }] }
  assert.deepEqual(asked[1].messages, [user('Weather?'), own(...mixed), results])
  assert.deepEqual(turn.errors, [])
  assert.deepEqual(turn.activity.at(-1), activity(1), 'the results alone say nothing of what was searched for')
  const [first, second] = replies(messages)
  assert.deepEqual(first.web?.map((a) => a.status), ['running'])
  assert.deepEqual(second.web, [activity(1)])

  // Later both sides go back, each in its place.
  await say(messages, 'Sure?')
  assert.deepEqual(asked[2].messages, [user('Weather?'), own(...mixed), results, own(...after), user('Sure?')])
})

test('a search that waits is told of in words once the person says something behind it', async () => {
  const mixed = [thinks('Both.'), searches(1), looks]
  const results = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'seen' }] }
  // 插话, while the tool was at work.
  let asked = claude([{ blocks: mixed, stop: 'tool_use' }, { blocks: [says('Dry.')] }])
  let messages: StoredMessage[] = []
  let waiting: StoredMessage | undefined = { role: 'user', content: 'Only today', memoryContext: 'none' }
  let turn = await say(messages, 'Weather?', {
    interjected: async () => {
      const said = waiting as Extract<StoredMessage, { role: 'user' }> | undefined
      waiting = undefined
      if (said) messages.push(said)
      return said
    }
  })
  assert.deepEqual(turn.errors, [])
  assert.deepEqual(asked[1].messages, [user('Weather?'), own(thinks('Both.'), noted(1), looks), results, user('Only today')])

  // Stopped while the tool was at work, and asked something new. A conversation of r.18 that got stuck like this goes on as well.
  const stop = new AbortController()
  asked = claude([{ blocks: mixed, stop: 'tool_use' }, { blocks: [says('Dry.')] }])
  messages = []
  turn = await say(messages, 'Weather?', { signal: stop.signal, emit: (event) => void (event.type === 'tool_result' && stop.abort()) })
  assert.equal(asked.length, 1)
  await say(messages, 'Only today')
  assert.deepEqual(asked[1].messages, [user('Weather?'), own(thinks('Both.'), noted(1), looks), results, user('Only today')])
})

/** What goes to Claude of a conversation as it is kept. */
const sentOf = (messages: StoredMessage[], more: Partial<Connection> = {}): Piece[] =>
  anthropicParams({ connection: connection(more), system: '', messages: sendable(messages), tools: [], signal: new AbortController().signal, onText() {}, onReasoning() {} } as unknown as ModelRequest, null).messages as unknown as Piece[]

test('results go back only with their search: not where a summary took its place, and not to a request without the search', () => {
  const origin = (replay: Piece[]): Reply['origin'] => ({ provider: 'anthropic', kind: 'anthropic', model: 'claude-test-1', replay })
  const before: Reply = { role: 'assistant', content: '', web: [{ id: 'srvtoolu_1', kind: 'search', status: 'running', queries: ['question 1'] }], tool_calls: [{ id: 'toolu_1', name: 'look', arguments: '{}' }], origin: origin([searches(1), looks]) }
  const later: Reply = { role: 'assistant', content: 'It rains. And more.', web: [activity(1), activity(2)], origin: origin([found(1), says('It rains.', 1), searches(2), found(2), says(' And more.', 2)]) }
  const read = (n: number): Piece => ({ type: 'text', text: `[Earlier you searched the web for "question ${n}" and read the results; they are not repeated here. Pages found: Site ${n} <https://site${n}.example/>]` })
  const inWords = own(read(1), says('It rains.'), read(2), says(' And more.'))
  const results = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'seen' }] }
  const talk: StoredMessage[] = [{ role: 'user', content: 'Weather?' }, before, { role: 'tool', tool_call_id: 'toolu_1', content: 'seen' }, later, { role: 'user', content: 'Sure?' }]
  assert.deepEqual(sentOf(talk).slice(1, -1), [own(searches(1), looks), results, own(found(1), says('It rains.', 1), searches(2), found(2), says(' And more.', 2))])

  // The conversation was compacted between the two: the reply that began the search is in the summary.
  const cut: StoredMessage[] = [{ role: 'user', content: 'Summary.' }, later, { role: 'user', content: 'Sure?' }]
  assert.deepEqual(sentOf(cut)[1], inWords)
  // The search was switched off: of the first reply it is told that it waited, and of the second what came of it.
  assert.deepEqual(sentOf(talk, { webSearch: false }).slice(1, -1), [own(noted(1), looks), results, inWords])
  // It was off only for the request that would have run it, and is on again: nothing came of it, and nothing will.
  const without: Reply = { role: 'assistant', content: 'Dry.', origin: origin([says('Dry.')]) }
  assert.deepEqual(sentOf([...talk.slice(0, 3), without, { role: 'user', content: 'Sure?' }]).slice(1, -1), [own(noted(1), looks), results, own(says('Dry.'))])
})

test('a search that the model before a hand-over had begun is run by nobody, and is not sent back', async () => {
  const over = { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } }
  let asked = claude([{ blocks: [searches(1), found(1), says('It '), searches(2), over, searches(3)], stop: 'pause_turn' }, { blocks: [found(3), says('rains.', 3)] }])
  let messages: StoredMessage[] = []
  let turn = await say(messages, 'Weather?', {}, connection({ model: 'claude-opus-5-5' }))
  assert.deepEqual(turn.errors, [])
  assert.deepEqual(asked[1].messages[1], own(searches(1), found(1), says('It '), over, searches(3)))
  assert.deepEqual(replies(messages)[0].origin?.replay, [searches(1), found(1), says('It '), over, searches(3), found(3), says('rains.', 3)])

  // It was begun before the pause, and the other model took over behind it.
  asked = claude([{ blocks: [searches(1)], stop: 'pause_turn' }, { blocks: [over, looks], stop: 'tool_use' }, { blocks: [says('Dry.')] }])
  messages = []
  turn = await say(messages, 'Weather?', {}, connection({ model: 'claude-opus-5-5' }))
  assert.deepEqual(turn.errors, [])
  assert.deepEqual(asked[1].messages[1], own(searches(1)))
  assert.deepEqual(asked[2].messages[1], own(over, looks))
})

/** Another model took over where the one before had declined to go on. */
const OVER = { type: 'fallback', from: { model: 'claude-opus-5-6' }, to: { model: 'claude-opus-5-5' }, trigger: { type: 'refusal', category: 'cyber' } }
const opus = connection({ model: 'claude-opus-5-6' })
const calls = (n: number): Piece => ({ ...looks, id: `toolu_${n}` })
const seen = (...ns: number[]): Piece => ({ role: 'user', content: ns.map((n) => ({ type: 'tool_result', tool_use_id: `toolu_${n}`, content: 'seen' })) })
/** The tools that were run in a turn, by the ids of their calls. */
const ran = (events: AgentEvent[]): string[] => events.flatMap((e) => (e.type === 'tool_result' ? [e.id] : []))

test('what a model had thought and called before another took over stays behind: it is not run, and not sent back', async () => {
  const asked = claude([
    { blocks: [thinks('Hm.'), says('Let me look. '), calls(1), OVER, thinks('I see.'), calls(2)], stop: 'tool_use' },
    { blocks: [thinks('So.'), says('Done.')] },
    { blocks: [says('Yes.')] }
  ])
  const messages: StoredMessage[] = []
  const turn = await say(messages, 'Go', {}, opus)
  assert.deepEqual([turn.errors, ran(turn.events), turn.text], [[], ['toolu_2'], 'Let me look. Done.'])
  const reply = own(says('Let me look. '), OVER, thinks('I see.'), calls(2))
  assert.deepEqual(asked[1].messages, [user('Go'), reply, seen(2)])
  assert.deepEqual(replies(messages)[0].tool_calls?.map((call) => call.id), ['toolu_2'])
  // The person is still shown all that was thought.
  assert.equal(replies(messages)[0].reasoning_content, 'Hm.\n\nI see.')
  // Behind the last hand-over everything goes back as it came, in every request after it.
  await say(messages, 'Sure?', {}, opus)
  assert.deepEqual(asked[2].messages, [user('Go'), reply, seen(2), own(thinks('So.'), says('Done.')), user('Sure?')])

  // The later model calls nothing: nothing is run, and the turn is over.
  const other = claude([{ blocks: [{ type: 'redacted_thinking', data: 'R' }, { type: 'connector_text', text: 'Now I look.' }, calls(1), OVER, says('No need.')] }, { blocks: [says('Yes.')] }])
  const short: StoredMessage[] = []
  const first = await say(short, 'Go', {}, opus)
  assert.deepEqual([first.errors, ran(first.events), other.length, replies(short)[0].tool_calls], [[], [], 1, undefined])
  await say(short, 'Sure?', {}, opus)
  assert.deepEqual(other[1].messages, [user('Go'), own(OVER, says('No need.')), user('Sure?')])

  // Two took over, one after the other: it is the last of them that counts.
  const third = { ...OVER, from: OVER.to, to: { model: 'claude-opus-5' } }
  const twice = claude([{ blocks: [thinks('A'), OVER, thinks('B'), says('Well. '), calls(1), third, thinks('C'), calls(2)], stop: 'tool_use' }, { blocks: [says('Done.')] }])
  const last = await say([], 'Go', {}, opus)
  assert.deepEqual([last.errors, ran(last.events)], [[], ['toolu_2']])
  assert.deepEqual(twice[1].messages, [user('Go'), own(OVER, says('Well. '), third, thinks('C'), calls(2)), seen(2)])
})

test('a text with nothing in it, of a model that was stopped as it began to speak, is not sent back', async () => {
  for (const nothing of ['', '\n\n', ' ']) {
    let asked = claude([
      { blocks: [thinks('Hm.'), says('Well. '), says(nothing), calls(1), OVER, says(nothing), thinks('I see.'), calls(2)], stop: 'tool_use' },
      { blocks: [says('Done.')] }
    ])
    let turn = await say([], 'Go', {}, opus)
    assert.deepEqual([turn.errors, ran(turn.events)], [[], ['toolu_2']])
    // Behind the hand-over everything goes back as it came.
    assert.deepEqual(asked[1].messages, [user('Go'), own(says('Well. '), OVER, says(nothing), thinks('I see.'), calls(2)), seen(2)])

    // In a reply that is paused before it. Nothing is left of the first part, and no message is sent for that.
    asked = claude([{ blocks: [says(nothing), searches(1)], stop: 'pause_turn' }, { blocks: [OVER, searches(2)], stop: 'pause_turn' }, { blocks: [found(2), says('Dry.', 2)] }, { blocks: [says('Yes.')] }])
    const messages: StoredMessage[] = []
    turn = await say(messages, 'Weather?', {}, opus)
    assert.deepEqual([turn.errors, asked[2].messages], [[], [user('Weather?'), own(OVER, searches(2))]])
    await say(messages, 'Sure?', {}, opus)
    assert.deepEqual(asked[3].messages.slice(1), [own(OVER, searches(2), found(2), says('Dry.', 2)), user('Sure?')])

    // In a conversation of an earlier version, which would be refused at every message otherwise.
    const old: StoredMessage[] = [
      { role: 'user', content: 'Go' },
      { role: 'assistant', content: `${nothing}No need.`, origin: { provider: 'anthropic', kind: 'anthropic', model: 'claude-opus-5-5', replay: [thinks('Hm.'), says(nothing), OVER, says('No need.')] } },
      { role: 'user', content: 'Sure?' }
    ]
    assert.deepEqual(sentOf(old, { model: 'claude-opus-5-6' }), [user('Go'), own(OVER, says('No need.')), user('Sure?')])
    assert.deepEqual(sentOf(old, { model: 'claude-haiku-5-5' }), [user('Go'), own(says('No need.')), user('Sure?')])
  }
})

test('a reply that is paused before another model takes over, and after it, goes back without what stays behind', async () => {
  let asked = claude([
    { blocks: [thinks('A'), searches(1), found(1), says('It rains. ', 1), searches(2)], stop: 'pause_turn' },
    { blocks: [OVER, thinks('B'), searches(3)], stop: 'pause_turn' },
    { blocks: [found(3), says('And it is windy.', 3)] },
    { blocks: [says('Yes.')] }
  ])
  let messages: StoredMessage[] = []
  let turn = await say(messages, 'Weather?', {}, opus)
  assert.deepEqual([turn.errors, turn.text], [[], 'It rains. And it is windy.'])
  // As long as nobody has taken over, all of it goes back as it came: the search that waits is run then.
  assert.deepEqual(asked[1].messages.slice(1), [own(thinks('A'), searches(1), found(1), says('It rains. ', 1), searches(2))])
  assert.deepEqual(asked[2].messages.slice(1), [own(searches(1), found(1), says('It rains. ', 1)), own(OVER, thinks('B'), searches(3))])
  await say(messages, 'Sure?', {}, opus)
  assert.deepEqual(asked[3].messages[1], own(searches(1), found(1), says('It rains. ', 1), OVER, thinks('B'), searches(3), found(3), says('And it is windy.', 3)))
  assert.ok(asked.slice(2).every((request) => request.messages.flatMap((m: Piece) => m.content).every((b: Piece) => b.id !== 'srvtoolu_2')))

  // Nothing is left of what came before the hand-over: then no message is sent for it, as an empty one would be refused.
  asked = claude([{ blocks: [thinks('A'), searches(1)], stop: 'pause_turn' }, { blocks: [OVER, searches(2)], stop: 'pause_turn' }, { blocks: [found(2), says('Dry.', 2)] }])
  turn = await say([], 'Weather?', {}, opus)
  assert.deepEqual([turn.errors, asked[2].messages], [[], [user('Weather?'), own(OVER, searches(2))]])

  // The model before had called a tool of the app's, and the one after it is paused: that call does not end the reply.
  asked = claude([{ blocks: [calls(1), OVER, searches(1)], stop: 'pause_turn' }, { blocks: [found(1), says('Dry.', 1)] }])
  turn = await say([], 'Weather?', {}, opus)
  assert.deepEqual([turn.errors, ran(turn.events), turn.text], [[], [], 'Dry.'])
  assert.deepEqual(asked.slice(1).map((request) => request.messages), [[user('Weather?'), own(OVER, searches(1))]])

  // The service fails behind it, or pauses once too often: what is kept of the reply is what may go back.
  for (const more of [[{ status: 500, says: 'overloaded' }], Array.from({ length: 4 }, (_, i): Answer => ({ blocks: [searches(4 + i), found(4 + i)], stop: 'pause_turn' }))]) {
    asked = claude([{ blocks: [thinks('A'), searches(1)], stop: 'pause_turn' }, { blocks: [OVER, thinks('B'), searches(2), found(2)], stop: 'pause_turn' }, ...more, { blocks: [says('Dry.')] }])
    messages = []
    turn = await say(messages, 'Weather?', {}, opus)
    assert.equal(turn.errors.length, 1)
    const later = more.flatMap((answer) => ('blocks' in answer ? (answer.blocks ?? []) : []))
    assert.deepEqual(replies(messages)[0].origin?.replay, [OVER, thinks('B'), searches(2), found(2), ...later])
  }
})

test('a conversation that still holds what is to stay behind, from an earlier version, goes on without it', () => {
  const origin = (replay: Piece[]): Reply['origin'] => ({ provider: 'anthropic', kind: 'anthropic', model: 'claude-opus-5-5', replay })
  const called = (...ns: number[]): Reply['tool_calls'] => ns.map((n) => ({ id: `toolu_${n}`, name: 'look', arguments: '{}' }))
  const back = (n: number): StoredMessage => ({ role: 'tool', tool_call_id: `toolu_${n}`, content: 'seen' })
  // Both calls were run then, that of the model before the hand-over too.
  const both: StoredMessage[] = [
    { role: 'user', content: 'Go' },
    { role: 'assistant', content: 'Let me look. ', tool_calls: called(1, 2), origin: origin([thinks('Hm.'), says('Let me look. '), calls(1), OVER, thinks('I see.'), calls(2)]) },
    back(1),
    back(2),
    { role: 'user', content: 'Sure?' }
  ]
  const kept = [says('Let me look. '), OVER, thinks('I see.'), calls(2)]
  assert.deepEqual(sentOf(both, { model: 'claude-opus-5-6' }), [user('Go'), own(...kept), seen(2), user('Sure?')])
  // A model that no other takes over from is not sent the mark of it. Without the mark the thinking of the two would run together.
  assert.deepEqual(sentOf(both, { model: 'claude-haiku-5-5' }), [user('Go'), own(...kept.filter((b) => b !== OVER)), seen(2), user('Sure?')])

  // Nothing was called but by the model before: its result stays behind as well, and no empty message is sent in its place.
  const one: StoredMessage[] = [
    { role: 'user', content: 'Go' },
    { role: 'assistant', content: 'No need.', tool_calls: called(1), origin: origin([calls(1), OVER, says('No need.')]) },
    back(1),
    { role: 'assistant', content: 'Done.', origin: origin([says('Done.')]) },
    { role: 'user', content: 'Sure?' }
  ]
  assert.deepEqual(sentOf(one, { model: 'claude-opus-5-6' }), [user('Go'), own(OVER, says('No need.')), own(says('Done.')), user('Sure?')])
  // Nothing at all is left of a reply for a model that is not sent the mark: then no message is sent for it either.
  const none: StoredMessage[] = [{ role: 'user', content: 'Go' }, { role: 'assistant', content: '', tool_calls: called(1), origin: origin([thinks('Hm.'), calls(1), OVER]) }, back(1), { role: 'user', content: 'Sure?' }]
  assert.deepEqual(sentOf(none, { model: 'claude-haiku-5-5' }), [user('Go'), user('Sure?')])
  // What another service called later on goes with its results, as ever.
  const elsewhere: Reply = { role: 'assistant', content: '', tool_calls: called(3), origin: { provider: 'p2', kind: 'openai-chat', model: 'm' } }
  assert.deepEqual(sentOf([...one, elsewhere, back(3)], { model: 'claude-opus-5-6' }).slice(-3), [user('Sure?'), own(calls(3)), seen(3)])

  // To another service both go, as words and calls of the app's: there is no hand-over in them.
  const { origin: _own, ...plain } = both[1] as Reply
  assert.deepEqual(sentOf([both[0], plain, ...both.slice(2)]).slice(1, 3), [own(says('Let me look. '), calls(1), calls(2)), seen(1, 2)])
})

test('behind a pause, a refusal of pictures or PDFs is no reason to ask again without them: the service took them when the reply began', async () => {
  const picture = { kind: 'image', name: 'a.png', type: 'image/png', data: 'AAAA' } as const
  const pdf = { kind: 'pdf', name: 'a.pdf', type: 'application/pdf', data: 'AAAA', size: 3, pages: 1, path: 'C:\\a.pdf' } as const
  for (const [attachments, says, more] of [[[picture], 'the image could not be processed', {}], [[pdf], 'the PDF has too many pages', { pdfs: true }]] as const) {
    const refused = { status: 400, says }
    const messages: StoredMessage[] = [{ role: 'user', content: 'What is it?', attachments: [...attachments], memoryContext: 'none' }]
    // Turned down at once, the message goes again with them told of in words.
    let asked = claude([refused, { blocks: [{ type: 'text', text: 'A cat.' }] }])
    let turn = await say(messages.slice(), 'Well?', {}, connection(more))
    assert.deepEqual([asked.length, turn.events.filter((e) => e.type === 'notice').length, turn.errors], [2, 1, []], says)
    // Behind a pause that is told as it is, and what there is of the reply is kept.
    asked = claude([{ blocks: FIRST, stop: 'pause_turn' }, refused, { blocks: [{ type: 'text', text: 'A cat.' }] }])
    const talk = messages.slice()
    turn = await say(talk, 'Well?', {}, connection(more))
    assert.deepEqual([asked.length, turn.events.filter((e) => e.type === 'notice').length, turn.errors.length], [2, 0, 1], says)
    assert.ok(turn.errors[0].includes(says), turn.errors[0])
    assert.equal(replies(talk)[0].content, 'It rains. ')
  }
})

/** One round of the model within a request, as the service counts it: what it read anew, from the cache and into the cache, and what it wrote. */
const round = (input_tokens: number, cache_read_input_tokens: number, cache_creation_input_tokens: number, output_tokens: number): Piece => ({
  type: 'message',
  model: null,
  input_tokens,
  cache_read_input_tokens,
  cache_creation_input_tokens,
  cache_creation: null,
  output_tokens
})
/** What a request cost over its rounds: the sum of them, with the rounds beside it. */
const counted = (searched: number, ...iterations: Piece[]): Piece => ({
  ...Object.fromEntries(['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens'].map((key) => [key, iterations.reduce((sum, one) => sum + one[key], 0)])),
  output_tokens_details: { thinking_tokens: 10 },
  server_tool_use: { web_search_requests: searched, web_fetch_requests: 0 },
  iterations
})

test('what the requests of one reply cost is added up, and the context is taken at what the last of them read', async () => {
  const one = counted(2, round(10, 0, 1000, 50), round(5, 1000, 400, 60))
  const two = counted(1, round(5, 1400, 300, 70))
  const watched: ExchangeDraft[] = []
  claude([{ blocks: FIRST, stop: 'pause_turn', usage: one }, { blocks: SECOND, stop: 'pause_turn', usage: { ...two, iterations: null } }, { blocks: [says('.')], usage: two }])
  const turn = await say([], 'Weather?', { trace: { active: true, record: (exchange) => void watched.push(exchange) } })

  const [step, ...others] = turn.measured
  assert.equal(others.length, 0)
  assert.deepEqual(step.usage, { input: 25, cacheRead: 3800, cacheWrite: 2000, output: 250, reasoning: 30 })
  // The first round read 1010 tokens. The last one read 1705 and wrote 70, and that is what the context holds then.
  assert.deepEqual([step.sent, step.carried], [1010, 765])
  assert.equal(addStep(emptyStats(), step).context?.tokens, 1775)

  // Whoever watches the requests sees one, with the whole cost, the way it ended, and nothing of the sources.
  assert.equal(watched.length, 1)
  const usage = watched[0].usage as Piece
  assert.deepEqual([usage.input_tokens, usage.output_tokens, usage.output_tokens_details, usage.server_tool_use], [25, 250, { thinking_tokens: 30 }, { web_search_requests: 4, web_fetch_requests: 0 }])
  assert.deepEqual(usage.iterations.map((r: Piece) => [r.type, r.input_tokens, r.output_tokens]), [['message', 10, 50], ['message', 5, 60], ['message', 5, 70], ['message', 5, 70]])
  assert.equal(watched[0].finish, 'end_turn')
  assert.equal(JSON.stringify(watched).includes('cited'), false)
})

test('the rounds of a request: the first says what was sent, the last what is held, and other work beside them counts for neither', () => {
  const rounds = (...iterations: Piece[]) => roundsOf('anthropic', { iterations })
  assert.deepEqual(rounds(round(10, 0, 1000, 50), round(5, 1000, 400, 60)), { sent: 1010, held: 1465 })
  assert.deepEqual(rounds(round(10, 0, 1000, 50), { ...round(9, 9, 9, 9), type: 'advisor_message' }, { ...round(5, 1000, 400, 60), type: 'fallback_message' }), { sent: 1010, held: 1465 })
  // One round, none told, or something else in their place: the sum is all there is.
  assert.equal(rounds(round(10, 0, 1000, 50)), undefined)
  for (const iterations of [null, undefined, [], 'x', [1, null, {}]]) assert.equal(roundsOf('anthropic', { iterations }), undefined)
  assert.equal(roundsOf('anthropic', null), undefined)
  assert.equal(roundsOf('openai-chat', { iterations: [round(1, 1, 1, 1), round(1, 1, 1, 1)] }), undefined)
})

test('a long search does not count as a full context', async () => {
  // Ten rounds of about 3000 tokens each: 30,000 were read, and the context holds little more than 3000 of the 10,000 it takes.
  const many = counted(9, ...Array.from({ length: 10 }, (_, i) => round(5, 2900 + 10 * i, 10, 5)))
  const room = { window: 10_000, settings: COMPACTION_DEFAULTS }
  let asked = claude([{ blocks: [searches(1), found(1), looks], stop: 'tool_use', usage: many }, { blocks: [says('Done.')] }])
  const messages: StoredMessage[] = []
  let turn = await say(messages, 'Weather?', { room })
  assert.equal(asked.length, 2, 'nothing was summed up in between')
  assert.equal(turn.events.some((e) => e.type === 'compacting'), false)
  assert.deepEqual(turn.errors, [])
  assert.equal(replies(messages)[0].origin?.tokens, 3010 - 2915)

  // Where the last round did fill it, room is made before the next request.
  const full = counted(1, round(5, 2900, 10, 5), round(5, 8500, 10, 5))
  asked = claude([{ blocks: [says('x'.repeat(4000)), searches(1), found(1), looks], stop: 'tool_use', usage: full }, { blocks: [says('A summary.')] }, { blocks: [says('Done.')] }])
  turn = await say([], 'Weather?', { room })
  assert.ok(turn.events.some((e) => e.type === 'compacting'))
})

/** What a request cost over its rounds where the service tells the sum alone, and when the reply begins what the first of them read. */
function untold(...rounds: Piece[]): Pick<Answer, 'usage' | 'began'> {
  const { iterations: _rounds, ...usage } = counted(rounds.length - 1, ...rounds)
  const { type: _type, model: _model, ...first } = rounds[0]
  return { usage, began: { ...first, output_tokens: 1 } }
}
/** What was measured of the one reply these answers make, and the cost as whoever watches is told it. */
async function weighed(answers: Answer[], conn = connection()) {
  claude(answers)
  const watched: ExchangeDraft[] = []
  const { measured, errors } = await say([], 'Weather?', { trace: { active: true, record: (exchange) => void watched.push(exchange) } }, conn)
  assert.deepEqual([measured.length, watched.length, errors], [1, 1, []])
  return { sent: measured[0].sent, held: addStep(emptyStats(), measured[0]).context?.tokens, usage: measured[0].usage, told: watched[0].usage as Piece }
}

test('where the service tells no rounds, the context is taken at what the first of them read and all that was written', async () => {
  // Claude keeps what a search found in its cache and then reads on: each round reads what the ones before it wrote.
  const rounds = [round(5, 0, 9000, 60), round(5, 9000, 8000, 70), round(5, 17_000, 5613, 900)]
  const blocks = [searches(1), found(1), searches(2), found(2), says('It rains.', 1)]
  const exact = await weighed([{ blocks, usage: counted(2, ...rounds) }])
  assert.deepEqual([exact.sent, exact.held], [9005, 23_518])

  for (const atOnce of [false, true]) {
    const told = untold(...rounds)
    const sum = await weighed([{ blocks, ...told, atOnce }])
    assert.equal(sum.sent, 9005)
    // Read again were 26,000 tokens, and they count for nothing. What was written between the searches (130) counts
    // twice, and so does what the second round read beside the cache (5): what each round took is not told.
    assert.equal(sum.held, 23_518 + 130 + 5)
    // The cost is what it was, and nobody is told of rounds the service said nothing of.
    assert.deepEqual(sum.usage, exact.usage)
    assert.deepEqual(sum.told, { ...sum.told, ...told.usage })
    assert.equal('iterations' in sum.told, false)
  }
})

test('a paused reply whose rounds are not told weighs what its last request does', async () => {
  // As counted by Claude Haiku 5.5 on 2026-12-24: the two requests of a reply wrote 22,613 and 14,361 tokens, and the next request read 36,974.
  const one = untold(round(5, 0, 9000, 60), round(5, 9000, 13_613, 70))
  const two = untold(round(5, 22_613, 6000, 80), round(5, 28_613, 8361, 90))
  const first = { blocks: [searches(1), found(1), searches(2)], stop: 'pause_turn', ...one }
  const reply = await weighed([first, { blocks: [found(2), searches(3), found(3), says('It rains.', 3)], ...two }])
  assert.deepEqual([reply.sent, reply.held], [9005, 36_974 + 5 + 170])
  assert.deepEqual(reply.usage, { input: 20, cacheRead: 60_226, cacheWrite: 36_974, output: 300, reasoning: 20 })

  // A last request that read everything once is known to the token.
  const once = await weighed([first, { blocks: [found(2), says('It rains.', 2)], ...untold(round(5, 22_613, 14_361, 90)) }])
  assert.deepEqual([once.sent, once.held], [9005, 36_974 + 5 + 90])
})

test('a reply that read the conversation once is counted as the service counts it, and so is one that says nothing usable when it begins', async () => {
  const searched = [searches(1), found(1), says('It rains.', 1)]
  const rounds = [round(5, 4000, 1000, 50), round(5, 5000, 2000, 60)]
  const { usage, began } = untold(...rounds)
  const sum = 10 + 9000 + 3000 + 110
  // One round, with a search in it that had waited for a tool of the app's, or with none.
  assert.deepEqual(await weighed([{ blocks: [says('It rains.')], ...untold(rounds[1]) }]).then((r) => [r.sent, r.held]), [undefined, 7065])
  assert.deepEqual(await weighed([{ blocks: searched, ...untold(rounds[1]) }]).then((r) => [r.sent, r.held]), [undefined, 7065])
  // Nothing told at the beginning, or nothing but noughts: there is only the sum to go by.
  for (const nothing of [{ input_tokens: 0, output_tokens: 0 }, { input_tokens: null }, { input_tokens: 'x', cache_read_input_tokens: null }]) {
    assert.deepEqual(await weighed([{ blocks: searched, usage, began: nothing }]).then((r) => [r.sent, r.held]), [undefined, sum], JSON.stringify(nothing))
  }
  // A gateway may begin with a guess. It is not asked to search, so what it tells at the end is what there is.
  assert.deepEqual(await weighed([{ blocks: searched, usage, began }], connection({ baseURL: 'https://gateway.example' })).then((r) => [r.sent, r.held]), [undefined, sum])
  assert.deepEqual(await weighed([{ blocks: searched, usage, began }]).then((r) => [r.sent, r.held]), [5005, 7115])
  assert.deepEqual(await weighed([{ blocks: [says('It rains.')], usage, began: { input_tokens: 7 } }]).then((r) => [r.sent, r.held]), [undefined, sum], 'no search, so no more than one round')
})

test('a search in a long conversation does not have it summed up too early where no rounds are told', async () => {
  // 70,000 tokens of the 200,000 there is room for, read three times for two searches: 213,000 in all.
  const rounds = [round(5, 69_000, 1000, 50), round(5, 70_000, 1000, 50), round(5, 71_000, 1000, 50)]
  const room = { window: 200_000, settings: COMPACTION_DEFAULTS }
  const asked = claude([{ blocks: [searches(1), found(1), searches(2), found(2), looks], stop: 'tool_use', ...untold(...rounds) }, { blocks: [says('Done.')] }])
  const turn = await say([], 'Weather?', { room })
  assert.equal(asked.length, 2, 'nothing was summed up in between')
  assert.equal(turn.events.some((e) => e.type === 'compacting'), false)
  assert.equal(addStep(emptyStats(), turn.measured[0]).context?.tokens, 72_160)
})

test('what was found counts for the context only with a reply that goes back as it came', async () => {
  const usage = counted(1, round(10, 0, 1000, 50), round(5, 1000, 4000, 60))
  const blocks = [searches(1), found(1), says('It rains.', 1)]
  const carried = async (answer: Answer, more: Partial<TurnOptions> = {}): Promise<unknown[]> => {
    claude([{ blocks, usage, ...answer }])
    const { measured } = await say([], 'Weather?', more)
    // The first round tells what the request weighed, so that was seen.
    assert.equal(measured[0].unseen, undefined)
    return [measured[0].sent, measured[0].carried, measured[0].usage?.output, measured[0].found]
  }
  assert.deepEqual(await carried({}), [1010, 4055, 110, true])
  // Cut off at the most a reply may be long, it goes back as its words. A plain chat sends every reply so.
  assert.deepEqual(await carried({ stop: 'max_tokens' }), [1010, undefined, 110, undefined])
  assert.deepEqual(await carried({}, { plain: true }), [1010, undefined, 110, undefined])
  // Several rounds without a search, as where another model takes over, found nothing.
  assert.deepEqual(await carried({ blocks: [says('It rains.')] }), [1010, 4055, 110, undefined])
})

test('a search that never came to its end says so once its turn is over', () => {
  const app = readFileSync(new URL('../src/renderer/src/App.tsx', import.meta.url), 'utf8')
  assert.match(app, /<WebCard item=\{item\} live=\{running && turnOf\[index\] === turns\}/)
  assert.match(app, /activity\.status === 'running' \? \(live \? underWay : ui\('已中断'\)\)/)
})
