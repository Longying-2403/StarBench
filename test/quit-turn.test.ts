// What a turn does once the app is about to quit (`TurnOptions.quitting`, main/git-work.ts): the
// app waits for its own git work then, for as long as half a minute, and nobody sees what a model
// does meanwhile. The agent loop is run against a fake streaming server.
//
// Nothing here waits for a set time: a call is held until the test lets it end.

import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { GitWork } from '../src/main/git-work.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import type { PermissionMode } from '../src/shared/permissions.ts'
import type { AgentEvent, ChatMessage, PermissionDecision } from '../src/shared/types.ts'
import { GOES_ON_MS, over } from './waiting.ts'

const chunk = (delta: object): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] })}\n\n`
const call = (index: number, id: string, name: string, args: object): string =>
  chunk({ tool_calls: [{ index, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })

/** Serves one scripted stream per request and counts the requests. */
async function fakeModel(t: TestContext, scripts: string[][]) {
  const requests: unknown[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      requests.push(JSON.parse(body))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const part of scripts[requests.length - 1] ?? []) res.write(part)
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return { requests, baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

/** One step with a call that is held, a write and a command; then the answer, which would be asked for after them. */
const STEPS = [
  [call(0, 'c1', 'held', {}), call(1, 'c2', 'write_file', { path: 'a.txt', content: 'one' }), call(2, 'c3', 'run_command', { command: 'echo hi' })],
  [chunk({ content: 'done' })]
]

interface Told {
  /** What came of each call, by its id. */
  results: Record<string, string>
  /** The calls the person was asked about. */
  asked: string[]
  /** The calls that were run, of those that tell. */
  ran: string[]
  /** How often the model was asked. */
  requests: number
  /** The files in the workspace. */
  files: string[]
  events: AgentEvent[]
  /** Whether a stop was heard by the call that was held. */
  stopped: boolean
}

/**
 * Runs that turn. The first call is held until `during` is over, which is given the time while
 * it runs. Every question is answered by `answer`, which is given the time while it is open.
 */
async function turn(
  t: TestContext,
  opts: { mode?: PermissionMode; quitting?: TurnOptions['quitting']; during?: () => unknown; answer?: () => PermissionDecision | Promise<PermissionDecision> }
): Promise<Told> {
  const model = await fakeModel(t, STEPS)
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'starbench-quit-'))
  t.after(() => rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  const told: Told = { results: {}, asked: [], ran: [], requests: 0, files: [], events: [], stopped: false }
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  tools.register(
    {
      name: 'held',
      description: 'runs until the test lets it end',
      needsPermission: false,
      run: async (_args, ctx) => {
        told.ran.push('held')
        await opts.during?.()
        told.stopped = ctx.signal.aborted
        return 'ran to its end'
      }
    },
    'demo'
  )
  const messages: ChatMessage[] = [{ role: 'user', content: 'go' }]
  const connection: Connection = { provider: 'test', kind: 'openai-chat', apiKey: 'test', baseURL: model.baseURL, model: 'fake', reasoningEffort: 'default' }
  const controller = new AbortController()
  const running = runTurn({
    connection,
    workspace,
    messages,
    signal: controller.signal,
    tools,
    alwaysAllowed: new Set(),
    ...(opts.mode ? { permissionMode: () => opts.mode! } : {}),
    ...(opts.quitting ? { quitting: opts.quitting } : {}),
    emit: (event) => void told.events.push(event),
    checkpoint: () => {},
    requestPermission: async (asking) => {
      told.asked.push(asking.name)
      return (await opts.answer?.()) ?? 'allow'
    }
  })
  try {
    await over(running)
  } catch (err) {
    controller.abort()
    throw err
  }
  told.results = Object.fromEntries(messages.flatMap((m) => (m.role === 'tool' ? [[m.tool_call_id, m.content]] : [])))
  told.requests = model.requests.length
  told.files = await readdir(workspace)
  return told
}

const CANCELLED = 'Cancelled by user'

test('once the app is about to quit, a turn begins no call of a tool and asks the model nothing more, and what runs by then is not broken off', async (t) => {
  // In a conversation that lets everything run without asking: nothing of it is run all the same.
  const work = new GitWork()
  const told = await turn(t, { mode: 'full', quitting: () => work.quitting, during: () => void work.finish(GOES_ON_MS) })
  // The call that ran when the app was told to quit was made to its end, and no stop was heard by it.
  assert.deepEqual([told.results.c1, told.ran, told.stopped], ['ran to its end', ['held'], false])
  // Those after it in the same step were not run. Each has its answer, as every call must.
  assert.deepEqual([told.results.c2, told.results.c3, told.files, told.asked], [CANCELLED, CANCELLED, [], []])
  // The model was not asked again, and the turn ended as one does, with no error.
  assert.equal(told.requests, 1)
  assert.deepEqual([told.events.at(-1)?.type, told.events.some((event) => event.type === 'error')], ['turn_end', false])
})

test('a call the person is asked about is not asked about once the app is about to quit, and their yes while it is told to quit does not run it', async (t) => {
  // Told to quit while a call runs: the person is asked about none of those after it.
  const before = new GitWork()
  const unasked = await turn(t, { quitting: () => before.quitting, during: () => void before.finish(GOES_ON_MS) })
  assert.deepEqual([unasked.results, unasked.asked, unasked.files, unasked.requests], [{ c1: 'ran to its end', c2: CANCELLED, c3: CANCELLED }, [], [], 1])

  // Told to quit while the question is open: they say yes, and the call is not run. The one after it is not asked about.
  const meanwhile = new GitWork()
  const allowed = await turn(t, {
    quitting: () => meanwhile.quitting,
    answer: () => {
      void meanwhile.finish(GOES_ON_MS)
      return 'allow'
    }
  })
  assert.deepEqual([allowed.results, allowed.asked, allowed.files, allowed.requests], [{ c1: 'ran to its end', c2: CANCELLED, c3: CANCELLED }, ['write_file'], [], 1])
  assert.equal(allowed.events.some((event) => event.type === 'error'), false)
})

test('a turn that begins while the app is about to quit is answered, and none of the calls in the answer is run', async (t) => {
  const told = await turn(t, { mode: 'full', quitting: () => true })
  assert.deepEqual([told.results, told.ran, told.files, told.requests], [{ c1: CANCELLED, c2: CANCELLED, c3: CANCELLED }, [], [], 1])
  assert.equal(told.events.at(-1)?.type, 'turn_end')
})

test('while the app is not about to quit, a turn goes on as it did, whether it can be told of that or not', async (t) => {
  const work = new GitWork()
  for (const quitting of [() => work.quitting, undefined]) {
    const told = await turn(t, { mode: 'full', quitting })
    assert.equal(told.results.c1, 'ran to its end')
    assert.match(told.results.c2, /a\.txt/)
    assert.match(told.results.c3, /hi/)
    assert.deepEqual([told.files, told.requests, told.events.at(-1)?.type], [['a.txt'], 2, 'turn_end'])
  }
  // What only waits for git work does not tell a turn anything: it has to be told to quit.
  await over(work.run(async () => 'some work'))
  assert.equal(work.quitting, false)
})
