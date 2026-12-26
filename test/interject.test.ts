// 插话: what the person sends into a conversation at work. The messages that wait
// (src/main/interjections.ts), how a turn takes them up between two steps, or at once where the
// person cuts the request under way short for them (立即发送; agent.ts), what else
// goes by a turn and must not take such a message for the start of one (memory-history.ts,
// providers/web-search.ts, plain.ts), and what the page holds of it all (views.ts, items.ts).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { Interjections, LeftWhileDeleted, SaidEarly, WAITING_MAX, asOneMessage, sentAt } from '../src/main/interjections.ts'
import { historyRange } from '../src/main/memory-history.ts'
import { plainMessages } from '../src/main/plain.ts'
import { chatMessages } from '../src/main/providers/chat.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { geminiEarlierSearch } from '../src/main/providers/web-search.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { backWhy, draftWith, filesWith, pickedWith } from '../src/renderer/src/box-back.ts'
import { itemsFromMessages, itemsReducer } from '../src/renderer/src/items.ts'
import { EMPTY_VIEW, goingOf, viewsReducer } from '../src/renderer/src/views.ts'
import type { Views, ViewsAction } from '../src/renderer/src/views.ts'
import { MAX_ATTACHMENTS, readAttachments } from '../src/shared/attachments.ts'
import type { Attachment } from '../src/shared/attachments.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { filesIn, inParts, leftGoes, saidTogether, shownOf } from '../src/shared/interject.ts'
import { AT_WORK, NOT_SAVED, UNSENT, reasonAfter, unsentWith } from '../src/shared/own-files.ts'
import type { AgentEvent, ChatMessage, StoredMessage, WaitingMessage } from '../src/shared/types.ts'
import { uiCopy } from '../src/shared/ui-text.ts'
import { tempFolder } from './temp-folders.ts'

type PersonMessage = Extract<StoredMessage, { role: 'user' }>

const file = (name: string): Attachment => ({ kind: 'text', name, text: `the text of ${name}` }) as Attachment
/** A PDF as a message holds it, of so many pages: what is in it is not looked at here. */
const pdf = (name: string, pages: number): Attachment => ({ kind: 'pdf', name, type: 'application/pdf', data: 'JVBERi0=', size: 8, path: `D:\\in\\${name}`, pages }) as Attachment
const waits = (id: string, text: string, ...files: string[]): WaitingMessage => ({ id, text, ...(files.length ? { attachments: files.map(file) } : {}), at: 1 })

// ---- the messages that wait

test('what waits is handed over together, in the order it was sent, as one message of the person', () => {
  const said = new Interjections()
  const first = said.add('only the changelog', [], 10, 'a')
  const second = said.add('  and call it r.18  ', [file('notes.txt')], 11, 'b')
  assert.deepEqual(first, { id: 'a', text: 'only the changelog', at: 10 })
  assert.notEqual(second, 'full')
  assert.deepEqual(said.all().map((message) => message.id), ['a', 'b'])

  const message = said.take(99)
  assert.deepEqual(message, {
    role: 'user',
    content: 'only the changelog\n\nand call it r.18',
    attachments: [file('notes.txt')],
    at: 99,
    interjected: true
  })
  // Handed over, they wait no longer: nothing is handed over twice.
  assert.deepEqual(said.all(), [])
  assert.equal(said.take(100), undefined)
  assert.deepEqual(said.drain(), [])
})

test('a list of what waits is a list of its own: changing it changes nothing that waits', () => {
  const said = new Interjections()
  said.add('one', [], 1, 'a')
  said.all().pop()
  assert.equal(said.all().length, 1)
})

test('one that still waits can be taken back, and one that was handed over cannot', () => {
  const said = new Interjections()
  said.add('first', [], 1, 'a')
  said.add('second', [], 2, 'b')
  assert.deepEqual(said.withdraw('a'), { id: 'a', text: 'first', at: 1 })
  assert.equal(said.withdraw('a'), null, 'it is taken back once')
  assert.equal(said.withdraw('never there'), null)
  assert.equal(said.take(5)?.content, 'second', 'what was taken back is not handed to the model')
  assert.equal(said.withdraw('b'), null, 'the model has it by now')
})

test('no more wait than the limit, and together they hold no more files than one message may', () => {
  const said = new Interjections()
  for (let i = 0; i < WAITING_MAX; i++) assert.notEqual(said.add(`message ${i}`, [], i, `m${i}`), 'full')
  assert.equal(said.add('one too many', [], 99), 'full')
  assert.equal(said.all().length, WAITING_MAX)
  // One taken back makes room for one.
  said.withdraw('m0')
  assert.notEqual(said.add('fits again', [], 100), 'full')

  const files = new Interjections()
  const many = Array.from({ length: MAX_ATTACHMENTS }, (_, i) => file(`f${i}.txt`))
  assert.notEqual(files.add('with files', many.slice(0, MAX_ATTACHMENTS - 1), 1, 'x'), 'files')
  assert.equal(files.add('two more', many.slice(0, 2), 2), 'files', 'handed over they would be one message with too many files')
  assert.notEqual(files.add('one more', many.slice(0, 1), 3), 'files')
  assert.equal(files.take(4)?.attachments?.length, MAX_ATTACHMENTS)
})

test('what is left when the work is over comes out as it was sent, and is gone from there', () => {
  const said = new Interjections()
  said.add('never handed over', [], 7, 'a')
  assert.deepEqual(said.drain(), [{ id: 'a', text: 'never handed over', at: 7 }])
  assert.deepEqual(said.all(), [])
})

test('said together: words with an empty line between, files one after another, empty words left out', () => {
  assert.deepEqual(saidTogether([waits('a', 'one'), waits('b', '   ', 'only.txt'), waits('c', 'two\nlines', 'x.txt')]), {
    text: 'one\n\ntwo\nlines',
    attachments: [file('only.txt'), file('x.txt')]
  })
  assert.deepEqual(saidTogether([]), { text: '', attachments: [] })
  // No files, no list of them on the message.
  assert.equal('attachments' in asOneMessage([waits('a', 'words')], 1), false)
})

// ---- a turn takes it up between two steps

const connectionTo = (baseURL: string): Connection => ({ provider: 'test', kind: 'openai-chat', apiKey: 'test', baseURL, model: 'fake', reasoningEffort: 'default' })
const chunk = (delta: object): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] })}\n\n`
const call = (id: string, name: string, args: object): string[] => [
  chunk({ tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' } }] }),
  chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] })
]
const words = (text: string): string[] => [chunk({ role: 'assistant', content: text })]

/** Serves one scripted reply per request and keeps the requests; `next` makes the reply to a request that has no script. */
async function fakeModel(scripts: string[][], next?: (n: number) => string[]) {
  const requests: { messages: Record<string, any>[] }[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      requests.push(JSON.parse(body))
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const part of scripts[requests.length - 1] ?? next?.(requests.length - 1) ?? []) res.write(part)
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { requests, baseURL, close: () => new Promise((resolve) => server.close(resolve)) }
}

/** A registry with one tool that needs no files, and says what it was called with. */
function oneTool(ran: string[] = []): ToolRegistry {
  const tools = new ToolRegistry()
  tools.register({ name: 'look', description: 'looks at something', run: (args) => (ran.push(String(args.at)), `looked at ${String(args.at)}`) }, 'demo')
  return tools
}

interface Trial {
  messages: StoredMessage[]
  events: AgentEvent[]
  /** What happened, in order: each event by its type, each save, each time the turn asked for what waits. */
  log: string[]
  options: TurnOptions
}

async function trial(baseURL: string, said: Interjections | null, more: Partial<TurnOptions> = {}): Promise<Trial> {
  const messages: StoredMessage[] = [{ role: 'user', content: 'go', memoryContext: 'none' }]
  const events: AgentEvent[] = []
  const log: string[] = []
  const options: TurnOptions = {
    connection: connectionTo(baseURL),
    workspace: await tempFolder('starbench-interject-'),
    messages,
    signal: new AbortController().signal,
    tools: oneTool(),
    alwaysAllowed: new Set(),
    emit: (event) => {
      events.push(event)
      log.push(event.type)
    },
    checkpoint: () => log.push('save'),
    requestPermission: async () => 'allow',
    ...(said
      ? {
          // As the main process does it: what waits is put at the end of the conversation, and handed back.
          interjected: async () => {
            log.push('asked')
            const message = said.take(50)
            if (message) messages.push(message)
            return message
          }
        }
      : {}),
    ...more
  }
  return { messages, events, log, options }
}

test('a turn hands what waits to the model with the next request, after the answers of the calls', async () => {
  const model = await fakeModel([call('c1', 'look', { at: 'one' }), call('c2', 'look', { at: 'two' }), words('Done, changelog only.')])
  const said = new Interjections()
  said.add('only the changelog', [], 1, 'a')
  said.add('and call it r.18', [], 2, 'b')
  const { messages, events, log, options } = await trial(model.baseURL, said)
  await runTurn(options)
  await model.close()

  assert.equal(model.requests.length, 3)
  // The second request: what was asked, the call, its answer, and then what the person said meanwhile.
  assert.deepEqual(model.requests[1].messages.map((m) => m.role), ['system', 'user', 'assistant', 'tool', 'user'])
  assert.equal(model.requests[1].messages.at(-1)?.content, 'only the changelog\n\nand call it r.18')
  assert.equal(model.requests[1].messages.at(-2)?.content, 'looked at one', 'never between a call and its answer')
  // It stands in the conversation from there on, and goes with every later request, in its place.
  assert.deepEqual(model.requests[2].messages.map((m) => m.role), ['system', 'user', 'assistant', 'tool', 'user', 'assistant', 'tool'])
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'tool', 'user', 'assistant', 'tool', 'assistant'])
  const handed = messages[3] as PersonMessage
  assert.equal(handed.interjected, true)
  assert.equal(handed.content, 'only the changelog\n\nand call it r.18')

  // The page is told once, with the message, after the answer of the call and before the model writes again; and it is saved then.
  const told = events.filter((event) => event.type === 'interjected')
  assert.equal(told.length, 1)
  assert.deepEqual(told[0], { type: 'interjected', message: handed })
  const at = log.indexOf('interjected')
  assert.deepEqual(log.slice(at - 3, at + 2), ['tool_result', 'save', 'asked', 'interjected', 'save'])
  // Asked once after each step that made calls, and not once the model has answered without one: the turn is over then.
  assert.equal(log.filter((entry) => entry === 'asked').length, 2)
  assert.equal(log.at(-1), 'turn_end')
  assert.equal(events.some((event) => event.type === 'error'), false)
})

test('a turn with nothing waiting goes as it always did', async () => {
  const model = await fakeModel([call('c1', 'look', { at: 'one' }), words('Done.')])
  const { messages, events, options } = await trial(model.baseURL, new Interjections())
  await runTurn(options)
  await model.close()
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'tool', 'assistant'])
  assert.equal(events.some((event) => event.type === 'interjected'), false)
})

test('a reply without a call ends the turn: nothing is asked for, and what waits is left to the caller', async () => {
  const model = await fakeModel([words('Here is the answer.')])
  const said = new Interjections()
  said.add('too late for this turn', [], 1, 'a')
  const { messages, log, options } = await trial(model.baseURL, said)
  await runTurn(options)
  await model.close()
  assert.equal(model.requests.length, 1)
  assert.equal(log.includes('asked'), false)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant'])
  assert.deepEqual(said.drain().map((message) => message.text), ['too late for this turn'], 'it still waits, for whoever began the turn to give back or send')
})

test('after a stop the turn asks for nothing more, and takes nothing', async () => {
  const model = await fakeModel([call('c1', 'look', { at: 'one' }), words('never asked for')])
  const stop = new AbortController()
  const said = new Interjections()
  said.add('said just before the stop', [], 1, 'a')
  const { messages, log, options } = await trial(model.baseURL, said, { signal: stop.signal })
  // Stopped while the tool runs.
  options.tools = new ToolRegistry()
  ;(options.tools as ToolRegistry).register({ name: 'look', description: 'looks', run: () => (stop.abort(), 'looked') }, 'demo')
  await runTurn(options)
  await model.close()
  assert.equal(model.requests.length, 1)
  assert.equal(log.includes('asked'), false)
  assert.equal(messages.some((m) => m.role === 'user' && m.interjected), false)
  assert.equal(said.all().length, 1)
})

test('a plain chat is one request and takes nothing up', async () => {
  const model = await fakeModel([words('Just words.')])
  const said = new Interjections()
  said.add('waits', [], 1, 'a')
  const { log, options } = await trial(model.baseURL, said, { plain: true })
  await runTurn(options)
  await model.close()
  assert.equal(model.requests.length, 1)
  assert.equal(log.includes('asked'), false)
  assert.equal(said.all().length, 1)
})

test('before the last step a turn may take, nothing is taken up: no step would be left to answer it', async () => {
  // A model that calls a tool at every step, for as long as it is asked.
  const model = await fakeModel([], (n) => call(`c${n}`, 'look', { at: String(n) }))
  const { events, log, options } = await trial(model.baseURL, new Interjections())
  await runTurn(options)
  await model.close()
  const steps = model.requests.length
  assert.equal(steps, 50, 'the most steps a turn takes')
  assert.equal(log.filter((entry) => entry === 'asked').length, steps - 1, 'after every step but the last')
  assert.equal(events.filter((event) => event.type === 'error').length, 1, 'the turn ends as it did before: stopped after its steps')
})

// ---- what else goes by a turn

const cloud = 'https://cloud.invalid/v1'
const remote = new Set(['remote'])
const person = (content: string, more: Partial<PersonMessage> = {}): PersonMessage => ({ role: 'user', content, ...more })
const reply = (content: string, provider: string, calls = false): StoredMessage => ({
  role: 'assistant',
  content,
  origin: { provider, kind: 'openai-chat', model: 'm' },
  ...(calls ? { tool_calls: [{ id: 'c1', name: 'look', arguments: '{}' }] } : {})
})
const answer: ChatMessage = { role: 'tool', tool_call_id: 'c1', content: 'looked' }

test('the memory: a message sent into a turn begins no turn, and what the turn read counts for what follows it', () => {
  const interjected = person('said meanwhile', { interjected: true, at: 9 })
  const next = person('the next message')

  // The turn read a note that could be shared then and is kept to this computer since. What a
  // model on this computer answered after the message sent meanwhile has gone nowhere yet, as what
  // it answered before it: a service elsewhere is not to get either.
  const tightened = { notes: new Map([['note-1', 20]]), before: null }
  const turn = person('the question', { memoryContext: 'shared', memoryRead: ['note-1'], at: 5 })
  const kept = [turn, reply('', 'remote', true), answer, interjected, reply('It says so in your note.', 'home'), next]
  assert.deepEqual(historyRange(kept, cloud, 'allowed', remote, next, tightened), { start: kept.length, reason: 'local' })
  // Without the message in between it is the same: the message changes nothing.
  const plainTurn = [turn, reply('', 'remote', true), answer, reply('It says so in your note.', 'home'), next]
  assert.deepEqual(historyRange(plainTurn, cloud, 'allowed', remote, next, tightened), { start: plainTurn.length, reason: 'local' })

  // And a turn that read nothing of the memory is not taken for one of which nothing is known,
  // though the message sent into it says nothing of the memory itself.
  const none = [person('the question', { memoryContext: 'none' }), reply('', 'home', true), answer, interjected, reply('Done.', 'home'), next]
  assert.deepEqual(historyRange(none, cloud, 'allowed', remote, next), { start: 0 })
})

test('Gemini: the search of an earlier step of the turn is found across a message sent meanwhile', () => {
  const search = { id: 's1', kind: 'search' as const, queries: ['electron release'], status: 'done' as const }
  const searched: ChatMessage = { role: 'assistant', content: '', web: [search], tool_calls: [{ id: 'c1', name: 'look', arguments: '{}' }] }
  const found = { id: 's2', kind: 'search' as const, queries: ['electron release'], status: 'done' as const }
  const messages: ChatMessage[] = [person('what is the latest?'), searched, answer, person('and say which day', { interjected: true })]
  assert.equal(geminiEarlierSearch(messages, found)?.id, 's1')
  // A message that began a turn of its own ends the one before it, as it always did.
  assert.equal(geminiEarlierSearch([...messages.slice(0, 3), person('another question')], found), undefined)
})

test('a plain chat is sent the message as the person said it: how it came is the app\'s to know', () => {
  const sent = plainMessages([person('first'), { role: 'assistant', content: 'yes' }, person('said meanwhile', { interjected: true, at: 3 })])
  assert.deepEqual(sent.at(-1), { role: 'user', content: 'said meanwhile' })
})

// ---- the page

const run = (views: Views, ...actions: ViewsAction[]): Views => actions.reduce(viewsReducer, views)
const told = (key: string, event: AgentEvent, onPage: boolean): ViewsAction => ({ type: 'event', key, event, onPage })
const opened = (id: string, running = false): ViewsAction => ({ type: 'opened', id, items: [], stats: null, running })

test('the page shows what waits as the main process tells it, and nothing of a conversation it does not hold', () => {
  const a = waits('a', 'first')
  const b = waits('b', 'second')
  let views = run({}, opened('s', true), told('s', { type: 'waiting', messages: [a] }, true), told('s', { type: 'waiting', messages: [a, b] }, true))
  assert.deepEqual(views.s.waiting, [a, b])
  assert.equal(views.s.left, undefined)
  // Handed to the model: the list is told again, shorter, and the message stands in the conversation.
  views = run(views, told('s', { type: 'interjected', message: { role: 'user', content: 'first\n\nsecond', at: 4, interjected: true } }, true), told('s', { type: 'waiting', messages: [] }, true))
  assert.deepEqual(views.s.waiting, [])
  assert.deepEqual(views.s.items.at(-1), { kind: 'user', text: 'first\n\nsecond', at: 4, interjected: true })
  // A conversation the page holds nothing of: what waits there makes no view.
  assert.equal('other' in run(views, told('other', { type: 'waiting', messages: [a] }, false)), false)
  assert.deepEqual(EMPTY_VIEW.waiting, [])
})

test('what was handed to nobody goes by itself only where the work ended by itself with the conversation on show', () => {
  const a = waits('a', 'left over')
  const base = run({}, opened('s', true), told('s', { type: 'waiting', messages: [a] }, true), told('s', { type: 'turn_end' }, true))
  // Ended by itself, on show: the page sends it at once.
  let views = run(base, told('s', { type: 'waiting', messages: [a], over: 'done' }, true))
  assert.deepEqual(views.s.left, { messages: [a], how: 'send' })
  assert.deepEqual(views.s.waiting, [], 'it waits for no model any more')
  // A stop, or an error: the person says what becomes of it.
  for (const over of ['stopped', 'error'] as const) {
    views = run(base, told('s', { type: 'waiting', messages: [a], over }, true))
    assert.deepEqual(views.s.left, { messages: [a], how: 'held' }, over)
  }
  // Ended by itself while the person was elsewhere: the model in use is another conversation's by then. Held, and new there.
  views = run(base, told('s', { type: 'waiting', messages: [a], over: 'done' }, false))
  assert.deepEqual(views.s.left, { messages: [a], how: 'held' })
  assert.equal(views.s.unseen, true)
  // Nothing left: nothing kept.
  views = run(base, told('s', { type: 'waiting', messages: [], over: 'done' }, true))
  assert.equal(views.s.left, undefined)
  assert.deepEqual(views.s.waiting, [])
})

test('what was left stays with its conversation until it is sent or taken back', () => {
  const a = waits('a', 'left over')
  const b = waits('b', 'one more')
  let views = run({}, opened('s', true), told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: [a], over: 'stopped' }, true))
  // The conversation is read from its file again, which holds nothing of it: it is still there.
  views = run(views, opened('s'))
  assert.deepEqual(views.s.left, { messages: [a], how: 'held' })
  // More that would go by itself comes to something held: all of it is held.
  views = run(views, { type: 'left', key: 's', messages: [b], how: 'send' })
  assert.deepEqual(views.s.left, { messages: [a, b], how: 'held' })
  views = run(views, { type: 'left_gone', key: 's', ids: ['a', 'b'] })
  assert.equal(views.s.left, undefined)
  assert.equal(run(views, { type: 'left_gone', key: 's', ids: ['a'] }), views, 'nothing there, nothing changed')
  // Left in a conversation the page holds nothing of: kept all the same, for the person to find there.
  views = run({}, told('gone', { type: 'waiting', messages: [a], over: 'done' }, false))
  assert.deepEqual(views.gone.left, { messages: [a], how: 'held' })
  assert.equal(views.gone.partial, true)
  assert.equal(views.gone.running, false)
})

test('what was left stays when the person goes to another conversation, and no longer goes by itself', () => {
  const a = waits('a', 'left over')
  // On its way by itself, with the conversation on show: the person leaves before it has gone.
  let views = run({}, opened('s', true), told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: [a], over: 'done' }, true))
  assert.equal(views.s.left?.how, 'send')
  views = run(views, { type: 'dropped', key: 's', keep: 'left' })
  // Only it stays of the conversation, held; the rest is read from its file when it is gone back to.
  assert.deepEqual(views.s, { ...EMPTY_VIEW, partial: true, left: { messages: [a], how: 'held' } })
  views = run(views, opened('s'))
  assert.deepEqual(views.s.left, { messages: [a], how: 'held' })
  assert.equal(views.s.partial, false)
  // A conversation that is deleted takes it along, and one with nothing left is let go of whole.
  assert.deepEqual(run(views, { type: 'dropped', key: 's' }), {})
  assert.deepEqual(run(run({}, opened('t')), { type: 'dropped', key: 't', keep: 'left' }), {})
  const page = source('renderer/src/App.tsx')
  assert.match(page, /const leave = \(next: string\): void => \{\s+const from = pageKeyRef\.current\s+if \(from !== next && !viewsRef\.current\[from\]\?\.running\) dispatchViews\(\{ type: 'dropped', key: from, keep: 'left' \}\)/)
  assert.match(page, /if \(id === sessionId\) newChat\(\)\s+dispatchViews\(\{ type: 'dropped', key: id \}\)/)
})

test('what is left again in a conversation the page let go of meanwhile is kept, and the conversation is read from its file when it is opened (D43)', () => {
  const a = waits('a', 'left over')
  // Sent from it, and the person went elsewhere in the same moment: the page let go of it, the
  // message on its way and all (`leave` goes by the page as it was last drawn).
  let views = run({}, opened('s'), { type: 'left', key: 's', messages: [a], how: 'held' }, { type: 'left_gone', key: 's', ids: ['a'] }, { type: 'user', key: 's', text: 'left over', at: 2 }, { type: 'dropped', key: 's', keep: 'left' })
  assert.deepEqual(views, {})
  // Turned down, it is left there again: kept, in a view that says it holds nothing else of the conversation.
  views = run(views, { type: 'unsent', key: 's', at: 2 }, { type: 'left', key: 's', messages: [a], how: 'held' })
  assert.deepEqual(views.s, { ...EMPTY_VIEW, partial: true, left: { messages: [a], how: 'held' } })
  // What the main process says of it next makes it new there, which does not make it one the page followed.
  views = run(views, told('s', { type: 'waiting', messages: [waits('b', 'said early')], over: 'error' }, false))
  assert.equal(views.s.unseen, true)
  assert.equal(views.s.partial, true)
  // Opened, it is read from its file, and what was left stays with it.
  views = run(views, opened('s'))
  assert.equal(views.s.partial, false)
  assert.deepEqual(views.s.left, { messages: [a, waits('b', 'said early')], how: 'held' })
  const page = source('renderer/src/App.tsx')
  assert.match(page, /if \(held && !held\.partial && \(held\.running \|\| held\.unseen\)\) dispatchViews\(\{ type: 'seen', key: id \}\)/)
  // A message that failed in a conversation the page let go of: the same.
  assert.deepEqual(run({}, { type: 'failed', key: 't', message: 'why' }).t.partial, true)
})

test('a message handed to the model says that the conversation is at work, and is drawn as one sent meanwhile', () => {
  // A view the page made only to say that a plugin wrote there is at work once such a message comes.
  const views = run({}, told('s', { type: 'plugin_message', message: { role: 'plugin', plugin: 'p', name: 'P', content: 'hi', at: 1 } }, false), told('s', { type: 'interjected', message: { role: 'user', content: 'said meanwhile', interjected: true } }, false))
  assert.equal(views.s.running, true)
  // From the file it reads the same as it did while it was followed.
  const kept: StoredMessage[] = [person('go', { at: 1 }), { role: 'assistant', content: 'working' }, person('said meanwhile', { at: 2, interjected: true })]
  assert.deepEqual(itemsFromMessages(kept).at(-1), { kind: 'user', text: 'said meanwhile', skill: undefined, at: 2, interjected: true })
  assert.deepEqual(itemsReducer([], { type: 'event', event: { type: 'interjected', message: person('with a file', { attachments: [file('a.txt')], at: 3, interjected: true }) } }), [
    { kind: 'user', text: 'with a file', attachments: [file('a.txt')], at: 3, interjected: true }
  ])
  // What waits is no part of the conversation: it changes nothing that is drawn of it.
  const items = itemsFromMessages(kept)
  assert.equal(itemsReducer(items, { type: 'event', event: { type: 'waiting', messages: [waits('a', 'x')] } }), items)
})

// ---- how it is put together

const source = (path: string): string => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')

test('what was left in a conversation that is not on show is told of in the corner, by a notice that opens it and does no more', () => {
  const page = source('renderer/src/App.tsx')
  // Only what is held: what goes by itself is on its way, and the conversation on show has the strip above its box.
  assert.match(page, /\.filter\(\(\[, view\]\) => view\.left\?\.how === 'held'\)/)
  assert.match(page, /for \(const id of heldLeft \? heldLeft\.split\('\\n'\) : \[\]\) if \(id !== onShow\) kept\.set\(id, /)
  // It stays until the conversation is opened or nothing is left there, and its one press opens the conversation.
  const notice = page.slice(page.indexOf('key: `left:${id}`'), page.indexOf('for (const id of [...toldLeft.current.keys()])'))
  assert.match(notice, /^key: `left:\$\{id\}`,\s+title: ui\('有几句话还没有发出'\),/)
  assert.match(notice, /actions: \[\{ label: ui\('打开对话'\), run: \(\) => \(id === sessionRef\.current \? setPage\('chat'\) : void openSessionRef\.current\(id\)\) \}\]/)
  assert.equal(/sayNow|interject|takeLeft|backLeft|send\(/.test(notice), false, 'whether the words are sent or taken back is said in the conversation')
  assert.match(page, /toldLeft\.current\.delete\(id\)\s+toasts\.dismissKey\(`left:\$\{id\}`\)/)
  assert.match(page, /sticky: true,\s+key: `left:\$\{id\}`/)
})

test('what waits above the box takes room from the conversation, whose end is brought back into view', () => {
  const page = source('renderer/src/App.tsx')
  // With what waits and with what was left, as with the conversation itself; never against a person who moved up from the end.
  assert.match(page, /useEffect\(keepEndInView, \[items, permission, waiting, left, keepEndInView\]\)/)
  assert.match(page, /const keepEndInView = useCallback\(\(\): void => \{\s+const el = scrollRef\.current\s+if \(!el \|\| !stickToBottom\.current\) return\s+el\.scrollTop = el\.scrollHeight/)
  assert.match(page, /const \{ items, running, compacting, betweenTurns, stats, changes, waiting, canSayNow, saidLater, left \} = views\[pageKey\] \?\? EMPTY_VIEW/)
})

test('what stands in a conversation as the person\'s comes from the page of the app alone', () => {
  const main = source('main/index.ts')
  assert.match(main, /pageIpc\.handle\('agent:interject', fromPageAlone\(\(\) => mainWindow\?\.webContents,/)
  assert.match(main, /pageIpc\.handle\('agent:withdraw', fromPageAlone\(\(\) => mainWindow\?\.webContents,/)
  // What goes with it is checked as what goes with any message is.
  assert.match(main, /'agent:interject'[\s\S]{0,700}?const attachments = readAttachments\(/)
  // Not at work, and not on its way to it: nothing is taken, and no turn is begun from here.
  assert.match(main, /'agent:interject'[\s\S]{0,600}?if \(!activeRuns\.has\(id\) && !opening\.has\(id\)\) return \{ idle: true as const \}/)
  // What waits is read from the app's own page alone as well: it answers with the person's own words.
  for (const name of ['agent:interject', 'agent:withdraw', 'agent:now', 'agent:waiting']) {
    assert.equal(main.split(`pageIpc.handle('${name}', fromPageAlone(() => mainWindow?.webContents, `).length - 1, 1, name)
    assert.equal(main.split(`pageIpc.handle('${name}'`).length - 1, 1, name)
  }
})

test('the turn takes nothing up for a model the person has turned away from, and gives back what is left only once it counts as over', () => {
  const main = source('main/index.ts')
  // Another model was picked meanwhile: asked before anything is taken.
  assert.match(main, /interjected: async \(\) => \{[\s\S]{0,500}?if \(run\.fits\?\.\(\) === false\) return undefined\s+const taken = run\.said\.take\(/)
  assert.match(main, /run\.fits = \(\) => \{\s+const picked = current\.model\s+return !picked \|\| \(picked\.provider === connection\.provider && picked\.model === connection\.model\)\s+\}/)
  // And the page hears of the pick at once, where words wait: 立即发送 is offered only while it can be done.
  assert.match(main, /session\.model = chosen\s+\}\s+const live = liveSessions\.get\(id\)\s+if \(live\) \{\s+apply\(live\.session\)[\s\S]{0,400}?const run = activeRuns\.get\(id\)\s+if \(run\) tellWaiting\(id, run\)/)
  // The page sends what was left as any message: by then the session is at work no longer, or that message would be refused.
  assert.match(main, /activeRuns\.delete\(current\.id\)[\s\S]{0,900}?tellLeft\(current\.id, run, run\.controller\.signal\.aborted \? 'stopped' : failed \? 'error' : 'done'\)/)
  assert.match(main, /activeRuns\.delete\(id\)[\s\S]{0,1100}?tellLeft\(id, run, run\.controller\.signal\.aborted \? 'stopped' : over\)/)
  // Nothing in the main process begins a turn with it.
  const left = main.slice(main.indexOf('function tellLeft('), main.indexOf('function dropped(') + 300)
  assert.ok(left.includes('function tellOver(') && left.includes('function dropped('))
  assert.equal(/beginTurn|runTurn/.test(left), false)
  const early = main.slice(main.indexOf('function leftEarly('), main.indexOf('function leftEarly(') + 300)
  assert.equal(/beginTurn|runTurn/.test(early), false)
})

test('the box sends into a turn only what it can, and keeps what it cannot', () => {
  const box = source('renderer/src/Composer.tsx')
  // A message with a skill begins a turn: it stays in the box. So does one that was not taken.
  assert.match(box, /if \(running\) \{[\s\S]{0,300}?if \(picked \|\| !onInterject\(text, files\)\) return\s+\} else onSend\(text, picked \?\? undefined, files\)/)
  const page = source('renderer/src/App.tsx')
  // By itself only for the conversation on show with the chat in front, once its turn is heard to be over.
  assert.match(page, /if \(left\?\.how !== 'send' \|\| running\) return\s+if \(!sessionId \|\| !workspace \|\| page !== 'chat'\) \{/)
})

// ---- 立即发送: the request under way is cut short for what the person says

const thought = (text: string): string => chunk({ role: 'assistant', reasoning_content: text })
/** Ends the script of a reply that never ends by itself: it is written as far as it goes and left open, like a model still at it. */
const HOLD = '(hold)'

/**
 * A model like `fakeModel` whose reply can stay open (`HOLD`): such a request ends when the client
 * ends it. `cut` says which requests ended so, and `whenCut` waits for one to. `heard` is told of
 * each request once what there is of its reply is written. `done` is what ends a stream that ends.
 */
async function slowModel(scripts: string[][], heard?: (n: number) => void, done = 'data: [DONE]\n\n') {
  const requests: ({ messages: Record<string, any>[] } & Record<string, any>)[] = []
  const cut: number[] = []
  const waiting = new Map<number, () => void>()
  let closing = false
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      // What a client asks about its model (Claude, Gemini) is not known here: it goes on without.
      if (req.method !== 'POST') return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"code":404,"message":"Model not found.","status":"NOT_FOUND"}}')
      const n = requests.push(JSON.parse(body)) - 1
      const script = scripts[n] ?? []
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const part of script) if (part !== HOLD) res.write(part)
      if (script.at(-1) === HOLD) {
        res.on('close', () => {
          // Ended by the test itself as it tidies up is not ended by the turn.
          if (closing) return
          cut.push(n)
          waiting.get(n)?.()
        })
      } else res.end(done)
      heard?.(n)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    requests,
    cut,
    baseURL,
    whenCut: (n: number): Promise<void> => (cut.includes(n) ? Promise.resolve() : new Promise<void>((resolve) => waiting.set(n, resolve))),
    close: () =>
      new Promise((resolve) => {
        closing = true
        server.closeAllConnections()
        server.close(resolve)
      })
  }
}

/**
 * A turn as `trial` makes it, with 立即发送 wired the way the main process wires it (`sayNow` in
 * index.ts): `press` has what waits go at once where a request is under way that can be cut
 * short, and says whether it did. The log says when the turn offers that, and when no longer.
 */
async function nowTrial(baseURL: string, said: Interjections, more: Partial<TurnOptions> = {}) {
  const made = await trial(baseURL, said, more)
  let cut: (() => void) | undefined
  made.options.asking = (fn) => {
    cut = fn
    made.log.push(fn ? 'can be cut' : 'cannot be cut')
  }
  const press = (): boolean => {
    if (!cut || !said.go()) return false
    cut()
    return true
  }
  return { ...made, press }
}

/** Has `then` run once, in a turn of the event loop of its own, when the turn first tells the page of `type`: the way a press of the person arrives. */
function onFirst(options: TurnOptions, type: AgentEvent['type'], then: () => void): void {
  const emit = options.emit
  let done = false
  options.emit = (event) => {
    emit(event)
    if (event.type !== type || done) return
    done = true
    setImmediate(then)
  }
}

type ModelMessage = Extract<StoredMessage, { role: 'assistant' }>

test('on its way to the model, what waits is not taken back, and more can still join it', () => {
  const said = new Interjections()
  assert.equal(said.go(), false, 'nothing waits: no request is cut short for nothing')
  said.add('one', [], 1, 'a')
  assert.equal(said.go(), true)
  assert.equal(said.withdraw('a'), null)
  assert.equal(said.all().length, 1, 'it still waits, and is still shown')
  said.add('two', [], 2, 'b')
  assert.equal(said.take(9)?.content, 'one\n\ntwo')
  // Handed over, what is sent next waits as ever and can be taken back.
  said.add('three', [], 3, 'c')
  assert.equal(said.withdraw('c')?.text, 'three')
  // The same once the work has ended with it on its way: it is given back, and nothing stays shut.
  said.add('four', [], 4, 'd')
  said.go()
  assert.deepEqual(said.drain().map((message) => message.text), ['four'])
  said.add('five', [], 5, 'e')
  assert.equal(said.withdraw('e')?.text, 'five')
})

test('立即发送 while the model thinks: its request is cut short, what it thought stays, and it is asked again with the words at the end', async () => {
  const model = await slowModel([[thought('Let me plan all of it first.'), HOLD], words('Changelog only, then.')])
  const said = new Interjections()
  said.add('only the changelog', [], 1, 'a')
  const { messages, events, log, options, press } = await nowTrial(model.baseURL, said)
  const pressed: boolean[] = []
  onFirst(options, 'reasoning_delta', () => pressed.push(press()))
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.deepEqual(pressed, [true])
  assert.deepEqual(model.cut, [0], 'the first request was ended from here; the second ran to its end')
  assert.equal(model.requests.length, 2)
  // What had come of the reply is kept as after a stop: its thinking, and not a word of an answer.
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
  const begun = messages[1] as ModelMessage
  assert.equal(begun.content, '')
  assert.match(begun.reasoning_content ?? '', /Let me plan all of it first\./)
  assert.equal(begun.tool_calls, undefined)
  const handed = messages[2] as PersonMessage
  assert.equal(handed.interjected, true)
  assert.equal(handed.content, 'only the changelog')
  assert.equal((messages[3] as ModelMessage).content, 'Changelog only, then.')
  // The request made again: the conversation as it stands, its own thinking with it, and what the person said at the end.
  const again = model.requests[1].messages
  assert.deepEqual(again.map((m) => m.role), ['system', 'user', 'assistant', 'user'])
  assert.match(String(again[2].reasoning_content), /Let me plan all of it first\./)
  assert.equal(again.at(-1)?.content, 'only the changelog')
  // The page: the reply that was cut is finished off, the message is told once, and it is saved. Nothing can be cut short once the request is over.
  const at = log.indexOf('interjected')
  assert.deepEqual(log.slice(at - 4, at + 2), ['cannot be cut', 'assistant_done', 'save', 'asked', 'interjected', 'save'])
  assert.equal(events.filter((event) => event.type === 'interjected').length, 1)
  assert.equal(events.some((event) => event.type === 'error'), false)
  assert.equal(log.at(-1), 'turn_end')
  assert.equal(said.all().length, 0)
})

test('立即发送 while the model writes: what it had written stays as it is, and the words follow it', async () => {
  const model = await slowModel([[...words('Let me list all the files first,'), HOLD], words('Only the changelog, then.')])
  const said = new Interjections()
  said.add('only the changelog', [], 1, 'a')
  said.add('and call it r.18', [], 2, 'b')
  const { messages, events, options, press } = await nowTrial(model.baseURL, said)
  onFirst(options, 'text_delta', () => press())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
  assert.equal((messages[1] as ModelMessage).content, 'Let me list all the files first,')
  // All that waited, as one message, in the order it was sent: as at the end of a step.
  assert.equal((messages[2] as PersonMessage).content, 'only the changelog\n\nand call it r.18')
  const again = model.requests[1].messages
  assert.deepEqual(again.map((m) => m.role), ['system', 'user', 'assistant', 'user'])
  assert.equal(again[2].content, 'Let me list all the files first,')
  assert.equal(again.at(-1)?.content, 'only the changelog\n\nand call it r.18')
  assert.equal(events.some((event) => event.type === 'error'), false)
})

test('立即发送 before anything has come of the reply: nothing of it is kept, and the request is made again with the words', async () => {
  const first: { press?: () => boolean } = {}
  const model = await slowModel([[HOLD], words('Fine.')], (n) => {
    if (n === 0) setImmediate(() => first.press?.())
  })
  const said = new Interjections()
  said.add('only the changelog', [], 1, 'a')
  const { messages, events, options, press } = await nowTrial(model.baseURL, said)
  first.press = press
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.equal(model.requests.length, 2)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'user', 'assistant'])
  assert.equal((messages[1] as PersonMessage).interjected, true)
  // Two of the person's in a row go as one here, as they do after a stop.
  const again = model.requests[1].messages
  assert.deepEqual(again.map((m) => m.role), ['system', 'user'])
  assert.equal(again[1].content, 'go\n\nonly the changelog')
  assert.equal(events.some((event) => event.type === 'error'), false)
})

test('a call that was still coming when the person cut in is not run', async () => {
  const first: { press?: () => boolean } = {}
  const model = await slowModel([[call('c1', 'look', { at: 'one' })[0], HOLD], words('Not looking, then.')], (n) => {
    if (n === 0) setImmediate(() => first.press?.())
  })
  const ran: string[] = []
  const said = new Interjections()
  said.add('do not look', [], 1, 'a')
  const { messages, log, options, press } = await nowTrial(model.baseURL, said, { tools: oneTool(ran) })
  first.press = press
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.deepEqual(ran, [])
  assert.equal(log.includes('tool_start'), false)
  assert.equal(messages.some((m) => m.role === 'tool' || (m.role === 'assistant' && m.tool_calls)), false)
  assert.equal(model.requests[1].messages.some((m) => m.role === 'tool' || m.tool_calls), false)
  assert.equal(model.requests[1].messages.at(-1)?.role, 'user')
})

test('a reply that was whole by the time the cut reached it runs none of its calls, and goes back as its words alone', async () => {
  const model = await fakeModel([[thought('I should look first.'), ...words('I will look.'), ...call('c1', 'look', { at: 'one' })], words('Not looking, then.')])
  const ran: string[] = []
  const said = new Interjections()
  said.add('do not look', [], 1, 'a')
  const { messages, log, options } = await trial(model.baseURL, said, { tools: oneTool(ran) })
  // As late as a press can land: the reply has come whole, and the turn has not looked at it yet.
  let cut: (() => void) | undefined
  let over = 0
  options.asking = (fn) => {
    if (fn) return void (cut = fn)
    if (over++ === 0 && said.go()) cut?.()
  }
  await runTurn(options)
  await model.close()

  assert.deepEqual(ran, [])
  assert.equal(log.includes('tool_start'), false)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
  const kept = messages[1] as ModelMessage
  assert.equal(kept.content, 'I will look.')
  assert.equal(kept.reasoning_content, 'I should look first.')
  assert.equal('tool_calls' in kept, false)
  assert.equal(kept.origin !== undefined && 'replay' in kept.origin, false, 'nothing its service would want back with a call that is gone')
  assert.equal((messages[2] as PersonMessage).content, 'do not look')
  // Asked again with what it said and what the person said: no call, and so no answer of one.
  assert.equal(model.requests.length, 2)
  assert.deepEqual(model.requests[1].messages.map((m) => m.role), ['system', 'user', 'assistant', 'user'])
  assert.equal(model.requests[1].messages.some((m) => m.role === 'tool' || m.tool_calls), false)
  assert.equal(model.requests[1].messages[2].content, 'I will look.')
})

/** A model that takes PDFs, in a context so small that sixty pages are more than it holds (a page counts 1,000). */
const readsPdfs = (baseURL: string): Partial<TurnOptions> => ({ connection: { ...connectionTo(baseURL), pdfs: true }, room: { window: 50_000, settings: COMPACTION_DEFAULTS } })
const noticesOf = (events: AgentEvent[]): string[] => events.flatMap((event) => (event.type === 'notice' ? [event.code] : []))

test('a PDF too long for the model that comes with words sent into a turn is told of with those words, once', async () => {
  const model = await fakeModel([call('c1', 'look', { at: 'one' }), call('c2', 'look', { at: 'two' }), words('Read in parts.')])
  const said = new Interjections()
  said.add('and this report', [pdf('long.pdf', 60)], 1, 'a')
  const { events, log, options } = await trial(model.baseURL, said, readsPdfs(model.baseURL))
  await runTurn(options)
  await model.close()

  // The model is told where the file lies instead, and the person that it was: with the message, before the model is asked again.
  assert.equal(model.requests.length, 3)
  assert.match(String(model.requests[1].messages.at(-1)?.content), /It has 60 pages, more than this model's context holds/)
  assert.deepEqual(noticesOf(events), ['document-too-long'])
  assert.deepEqual(log.slice(log.indexOf('interjected'), log.indexOf('interjected') + 3), ['interjected', 'notice', 'save'])

  // One that fits goes as it is, and nothing is said.
  const other = await fakeModel([call('c1', 'look', { at: 'one' }), words('Read.')])
  const fits = new Interjections()
  fits.add('and this one', [pdf('short.pdf', 5)], 1, 'a')
  const second = await trial(other.baseURL, fits, readsPdfs(other.baseURL))
  await runTurn(second.options)
  await other.close()
  assert.equal(other.requests.length, 2)
  assert.equal(second.log.includes('interjected'), true)
  assert.deepEqual(noticesOf(second.events), [])
})

test('the same where the words went at once: the too-long PDF is told of before the request is made again', async () => {
  const model = await slowModel([[thought('Let me plan all of it first.'), HOLD], words('In parts, then.')])
  const said = new Interjections()
  said.add('and this report', [pdf('long.pdf', 60)], 1, 'a')
  const { events, log, options, press } = await nowTrial(model.baseURL, said, readsPdfs(model.baseURL))
  onFirst(options, 'reasoning_delta', () => press())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.equal(model.requests.length, 2)
  assert.match(String(model.requests[1].messages.at(-1)?.content), /It has 60 pages, more than this model's context holds/)
  assert.deepEqual(noticesOf(events), ['document-too-long'])
  assert.deepEqual(log.slice(log.indexOf('interjected'), log.indexOf('interjected') + 3), ['interjected', 'notice', 'save'])
})

test('立即发送 is not offered at the last step a turn may take, and the turn says so after every request', async () => {
  const model = await fakeModel([], (n) => call(`c${n}`, 'look', { at: String(n) }))
  const { log, options } = await nowTrial(model.baseURL, new Interjections())
  await runTurn(options)
  await model.close()
  assert.equal(model.requests.length, 50)
  assert.equal(log.filter((entry) => entry === 'can be cut').length, 49, 'at every step but the last')
  assert.equal(log.filter((entry) => entry === 'cannot be cut').length, 50, 'after every request, the last one too')
})

test('a stop of the turn goes before 立即发送: nothing is asked for, and what waits is left to the caller', async () => {
  const model = await slowModel([[thought('Thinking.'), HOLD]])
  const stop = new AbortController()
  const said = new Interjections()
  said.add('too late', [], 1, 'a')
  const { messages, log, options, press } = await nowTrial(model.baseURL, said, { signal: stop.signal })
  onFirst(options, 'reasoning_delta', () => {
    press()
    stop.abort()
  })
  await runTurn(options)
  await model.whenCut(0)
  await model.close()

  assert.equal(model.requests.length, 1)
  assert.equal(log.includes('asked'), false)
  assert.equal(messages.some((m) => m.role === 'user' && m.interjected), false)
  assert.deepEqual(said.drain().map((message) => message.text), ['too late'])
})

test('a stop of the turn ends the request of a step as it always did', async () => {
  const model = await slowModel([[...words('Writing along'), HOLD]])
  const stop = new AbortController()
  const { messages, log, options } = await nowTrial(model.baseURL, new Interjections(), { signal: stop.signal })
  onFirst(options, 'text_delta', () => stop.abort())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()
  assert.equal(model.requests.length, 1)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant'])
  assert.equal((messages[1] as ModelMessage).content, 'Writing along')
  assert.equal(log.includes('asked'), false)
})

test('a request cut short for words that are gone ends the turn there: the model is not asked to go on from a reply that was cut off', async () => {
  const model = await slowModel([[...words('Let me list'), HOLD], words('never asked for')])
  const said = new Interjections()
  said.add('for another model by now', [], 1, 'a')
  const asked: number[] = []
  // As where the person picked another model in that moment: the turn is handed nothing.
  const { events, log, options, press } = await nowTrial(model.baseURL, said, { interjected: async () => void asked.push(1) })
  onFirst(options, 'text_delta', () => press())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()
  assert.equal(asked.length, 1)
  assert.equal(model.requests.length, 1)
  assert.equal(events.some((event) => event.type === 'error'), false)
  assert.equal(log.at(-1), 'turn_end')
})

test('立即发送 in a plain chat: its one request is made again with the words at the end', async () => {
  const model = await slowModel([[...words('A long answer begins'), HOLD], words('In English, then.')])
  const said = new Interjections()
  said.add('in English please', [], 1, 'a')
  const { messages, options, press } = await nowTrial(model.baseURL, said, { plain: true })
  onFirst(options, 'text_delta', () => press())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()
  assert.equal(model.requests.length, 2)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
  const again = model.requests[1].messages.filter((m) => m.role !== 'system')
  assert.deepEqual(again.map((m) => m.role), ['user', 'assistant', 'user'])
  assert.equal(again.at(-1)?.content, 'in English please')
  // Still a plain chat: one more request, and no tools in it.
  assert.equal('tools' in model.requests[1], false)
})

test('whatever ends a request, the turn says that nothing can be cut short any more', async () => {
  const server = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: 'the model is on fire' } })))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { log, options } = await nowTrial(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, new Interjections())
  await runTurn(options)
  await new Promise((resolve) => server.close(resolve))
  const offered = log.indexOf('can be cut')
  const over = log.indexOf('cannot be cut')
  const failed = log.indexOf('error')
  assert.ok(offered >= 0 && over > offered && failed > over, log.join(' '))
  assert.equal(log.filter((entry) => entry === 'can be cut').length, log.filter((entry) => entry === 'cannot be cut').length)
})

test('the page offers 立即发送 only while the main process says it can be done, and only for words that wait', () => {
  let views: Views = { a: { ...EMPTY_VIEW, running: true } }
  const say = (event: AgentEvent): void => void (views = viewsReducer(views, told('a', event, true)))
  assert.equal(views.a.canSayNow, false)
  say({ type: 'waiting', messages: [waits('1', 'one')], now: true })
  assert.equal(views.a.canSayNow, true)
  // A tool runs, a question waits: told again, and the button is not there to press.
  say({ type: 'waiting', messages: [waits('1', 'one')], now: false })
  assert.equal(views.a.canSayNow, false)
  say({ type: 'waiting', messages: [waits('1', 'one')] })
  assert.equal(views.a.canSayNow, false, 'not said, not so')
  // Nothing waits: nothing to offer, whatever the model is at.
  say({ type: 'waiting', messages: [], now: true })
  assert.equal(views.a.canSayNow, false)
  // The work is over: what was left is the page's, and no model is at anything.
  say({ type: 'waiting', messages: [waits('1', 'one')], now: true })
  say({ type: 'waiting', messages: [waits('1', 'one')], over: 'stopped' })
  assert.equal(views.a.canSayNow, false)
  assert.equal(views.a.left?.messages.length, 1)
})

test('where another model was picked, the page says that what is sent into the turn goes once it is over', () => {
  const main = source('main/index.ts')
  // Said of the run: what is sent into it is for the model its turn talks to, and for no other.
  assert.match(main, /const saidLater = \(run: ActiveRun\): boolean => run\.fits\?\.\(\) === false/)
  // The page hears of a pick whether or not anything waits, and of one made while the message was on its way.
  assert.match(main, /const run = activeRuns\.get\(id\)\s+if \(run\) tellWaiting\(id, run\)\s+live\.checkpoint\(\)/)
  assert.match(main, /const named = takeTitle\(current\)\s+takeChanges\(current\)[\s\S]{0,300}?if \(saidLater\(run\)\) tellWaiting\(current\.id, run\)\s+checkpoint\(\)/)
  // A page that opens the conversation later is told as well, though nothing waits.
  assert.match(main, /return \{ messages: \(run\?\.said \?\? earlySaid\.peek\(id\)\)\?\.shown\(\) \?\? \[\], now: run \? canSayNow\(run\) : false, later: run \? saidLater\(run\) : false \}/)
  const page = source('renderer/src/App.tsx')
  assert.match(page, /\(\{ messages, now, later \}\) => \{\s+if \(\(messages\.length > 0 \|\| later\) && viewsRef\.current\[id\]\?\.running\) dispatchViews\(\{ type: 'event', key: id, event: \{ type: 'waiting', messages, now, later \}/)
  assert.match(page, /canSayNow=\{canSayNow\}\s+saidLater=\{saidLater\}/)

  let views: Views = { a: { ...EMPTY_VIEW, running: true } }
  const say = (event: AgentEvent): void => void (views = viewsReducer(views, told('a', event, true)))
  assert.equal(views.a.saidLater, false)
  // Nothing waits yet: the box says where a message sent now would go.
  say({ type: 'waiting', messages: [], now: false, later: true })
  assert.equal(views.a.saidLater, true)
  assert.deepEqual(views.a.waiting, [])
  say({ type: 'waiting', messages: [waits('1', 'one')], now: false, later: true })
  assert.equal(views.a.saidLater, true)
  assert.equal(views.a.canSayNow, false)
  // The model at work was picked again: as it was.
  say({ type: 'waiting', messages: [waits('1', 'one')], now: true, later: false })
  assert.equal(views.a.saidLater, false)
  assert.equal(views.a.canSayNow, true)
  say({ type: 'waiting', messages: [waits('1', 'one')], later: true })
  say({ type: 'waiting', messages: [waits('1', 'one')] })
  assert.equal(views.a.saidLater, false, 'not said, not so')
  // It goes with the work, however that ends: the next turn begins with the model picked.
  say({ type: 'waiting', messages: [], later: true })
  say({ type: 'turn_end' })
  assert.equal(views.a.saidLater, false)
  // Told late, of a conversation at work no longer: nothing is sent into anything there.
  say({ type: 'waiting', messages: [], later: true })
  assert.equal(views.a.saidLater, false)
  const later = (): Views => viewsReducer({ a: { ...EMPTY_VIEW, running: true } }, told('a', { type: 'waiting', messages: [waits('1', 'one')], later: true }, true))
  assert.equal(later().a.saidLater, true)
  assert.equal(viewsReducer(later(), told('a', { type: 'waiting', messages: [waits('1', 'one')], over: 'stopped' }, true)).a.saidLater, false)
  assert.equal(viewsReducer(later(), told('a', { type: 'waiting', messages: [], over: 'done' }, true)).a.saidLater, false)
  assert.equal(viewsReducer(later(), { type: 'failed', key: 'a', message: 'no' }).a.saidLater, false)
  assert.equal(viewsReducer(later(), { type: 'unsent', key: 'a', at: 1 }).a.saidLater, false)
  assert.equal(viewsReducer(later(), { type: 'work', key: 'a', on: false }).a.saidLater, false)
  assert.equal(viewsReducer(later(), { type: 'user', key: 'a', text: 'next', at: 2 }).a.saidLater, false)
  assert.equal(EMPTY_VIEW.saidLater, false)

  // The strip and the message box say it, each in its place; 立即发送 stays off, as the main process says.
  const strip = source('renderer/src/Waiting.tsx')
  assert.match(strip, /<div className="waiting-part" data-later=\{saidLater \? '' : undefined\}>/)
  assert.match(strip, /\{saidLater \? ui\('已换模型：这一轮结束后发给新选的模型'\) : ui\('等模型做完这一步就交给它'\)\}/)
  const box = source('renderer/src/Composer.tsx')
  assert.match(box, /<WaitingStrip\s+waiting=\{waiting\}\s+canSayNow=\{canSayNow\}\s+saidLater=\{saidLater\}\s+left=\{left\}/)
  assert.match(box, /\(running && conversation\s+\? saidLater\s+\? ui\('已换模型：现在插话，这一轮结束后发给新选的模型'\)\s+: ui\('正在工作，可以插话：模型做完这一步就会看到'\)/)
  assert.match(box, /const sayTip = saidLater \? ui\('插话（\{0\}）：已换模型，这一轮结束后发给新选的模型', sendKeys\) : ui\('插话（\{0\}）：模型做完这一步就会看到', sendKeys\)/)
  assert.match(box, /aria-label=\{running \? sayTip : ui\('发送'\)\}\s+data-tip=\{running \? \(picked \? ui\('带 Skill 的消息要等这一轮结束再发'\) : sayTip\) : ui\('发送（\{0\}）', sendKeys\)\}/)
  // In all three languages, and each says the same two things: another model, and after this turn.
  const said: [string, string, string][] = [
    ['已换模型：这一轮结束后发给新选的模型', '已換模型：這一輪結束後傳給新選的模型', 'Model changed: goes to the newly picked model after this turn'],
    ['已换模型：现在插话，这一轮结束后发给新选的模型', '已換模型：現在插話，這一輪結束後傳給新選的模型', 'Model changed: a message added now goes to the newly picked model after this turn'],
    ['插话（{0}）：已换模型，这一轮结束后发给新选的模型', '插話（{0}）：已換模型，這一輪結束後傳給新選的模型', 'Add a message ({0}): model changed, it goes to the newly picked model after this turn']
  ]
  for (const [simplified, traditional, english] of said) {
    assert.equal(uiCopy['zh-CN'].get(simplified), simplified)
    assert.equal(uiCopy['zh-Hant'].get(simplified), traditional)
    assert.equal(uiCopy.en.get(simplified), english)
    assert.match(simplified, /已换模型.*这一轮结束后发给新选的模型/)
    assert.match(traditional, /已換模型.*這一輪結束後傳給新選的模型/)
    assert.match(english, /[Mm]odel changed.*goes to the newly picked model after this turn/)
  }
})

test('立即发送 comes from the page of the app alone, cuts nothing where nothing can be cut, and touches nothing a run may do', () => {
  const main = source('main/index.ts').replace(/\r\n/g, '\n')
  assert.equal(main.split("pageIpc.handle('agent:now', fromPageAlone(() => mainWindow?.webContents, ").length - 1, 1)
  const handler = main.slice(main.indexOf("pageIpc.handle('agent:now'"), main.indexOf("pageIpc.handle('agent:waiting'"))
  assert.ok(handler.length > 0)
  assert.equal(/permissionResolvers|alwaysAllowed|\.mode\b|stopRun|controller|beginTurn|runTurn|\.execute\(/.test(handler), false)
  // Nothing waits, nothing is under way, or the words are for another model: nothing is cut short.
  assert.match(main, /const canSayNow = \(run: ActiveRun\): boolean => run\.cut !== undefined && run\.fits\?\.\(\) !== false/)
  assert.match(main, /function sayNow\(run: ActiveRun\): boolean \{\s+if \(!canSayNow\(run\) \|\| !run\.said\.go\(\)\) return false\s+run\.cut\?\.\(\)\s+return true\s+\}/)
  // The turn says when there is something to cut short, and the page is told as that changes for words that wait.
  assert.match(main, /asking: \(cut\) => \{\s+run\.cut = cut\s+if \(run\.said\.all\(\)\.length > 0\) tellWaiting\(current\.id, run\)\s+\}/)
  assert.match(main, /event: \{ type: 'waiting', messages: run\.said\.shown\(\), now: canSayNow\(run\), later: saidLater\(run\) \}/)
  // Only the turn of a conversation offers it: the run that compacts one has nothing to cut short.
  assert.equal(main.split('run.cut = ').length - 1, 1)
})

test('the strip has 立即发送 for all that waits and only where it can be done; a reply that was cut short runs none of its calls', () => {
  const strip = source('renderer/src/Waiting.tsx')
  assert.match(strip, /onClick=\{onSayNow\}\s+disabled=\{!canSayNow\}/)
  const agent = source('main/agent.ts')
  // The request of a step goes by a signal of its own, which a stop of the turn ends as well.
  assert.match(agent, /signal: talk\.asking \?\? opts\.signal,/)
  assert.match(agent, /opts\.signal\.addEventListener\('abort', stopToo, \{ once: true \}\)/)
  // Also a reply that was whole by the time the cut reached it: its calls came before what the person has to say.
  assert.match(agent, /if \(cut && assistant\.tool_calls\) \{\s+delete assistant\.tool_calls\s+if \(assistant\.origin\) delete assistant\.origin\.replay\s+\}/)
  assert.match(agent, /if \(cut\) \{\s+if \(opts\.signal\.aborted \|\| opts\.quitting\?\.\(\)\) return\s+const said = await opts\.interjected\?\.\(\)\s+if \(!said\) return/)
})

// ---- the other three ways of asking a model: what each is sent after a cut, and after a step

/** The events of a stream, each as one piece of it, the way the Messages API and the Responses API write them. */
const piecesOf = (events: Record<string, unknown>[]): string[] => events.map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
/** One response of a Gemini stream, with the parts it brings. */
const geminiPiece = (parts: unknown[], more: Record<string, unknown> = {}): string => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, index: 0, ...more }] })}\r\n\r\n`

const claudeStart = {
  type: 'message_start',
  message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'model-x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } }
}
const claudeThinks = (index: number, thinking: string): Record<string, unknown>[] => [
  { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking } }
]
const claudeSigns = (index: number, signature: string): Record<string, unknown>[] => [
  { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature } },
  { type: 'content_block_stop', index }
]
const claudeWrites = (index: number, text: string): Record<string, unknown>[] => [
  { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index, delta: { type: 'text_delta', text } }
]
const claudeEnds = (stop_reason: string): Record<string, unknown>[] => [{ type: 'message_delta', delta: { stop_sequence: null, stop_reason }, usage: { output_tokens: 9 } }, { type: 'message_stop' }]

const reasoned = { type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: 'Need a look.' }], encrypted_content: 'ENC1' }
const called = { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'look', arguments: '{"at":"one"}', status: 'completed' }

/**
 * One way of asking a model, as far as these tests go: replies that stay open while the model
 * thinks and while it writes, a whole reply, and one that thinks and calls `look`; and how the
 * conversation of a request reads in it.
 */
interface Way {
  name: string
  to: (baseURL: string) => Connection
  /** What ends a stream that ends. */
  done: string
  thinking: string[]
  writing: string[]
  whole: (text: string) => string[]
  calling: string[]
  /** The conversation of a request. */
  sent: (body: Record<string, any>) => any[]
  /** Messages of the person's that follow one another, and what the model wrote as its words alone. */
  person: (...texts: string[]) => unknown[]
  model: (text: string) => unknown
  /** Looks at the request after a step: the reply as it came, the answer of its call, the words. */
  afterStep: (sent: any[]) => void
}

const WAYS: Way[] = [
  {
    name: 'the Messages API',
    to: (baseURL) => ({ provider: 'test', kind: 'anthropic', apiKey: 'test', baseURL, model: 'model-x', reasoningEffort: 'default' }),
    done: '',
    thinking: piecesOf([claudeStart, ...claudeThinks(0, 'Let me plan all of it first.')]),
    writing: piecesOf([claudeStart, ...claudeThinks(0, 'A list will do.'), ...claudeSigns(0, 'SIG0'), ...claudeWrites(1, 'The plan has three')]),
    whole: (text) => piecesOf([claudeStart, ...claudeWrites(0, text), { type: 'content_block_stop', index: 0 }, ...claudeEnds('end_turn')]),
    calling: piecesOf([
      claudeStart,
      ...claudeThinks(0, 'Need a look.'),
      ...claudeSigns(0, 'SIG1'),
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'look', input: {} } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"at": "one"}' } },
      { type: 'content_block_stop', index: 1 },
      ...claudeEnds('tool_use')
    ]),
    sent: (body) => body.messages,
    person: (...texts) => texts.map((content) => ({ role: 'user', content })),
    model: (text) => ({ role: 'assistant', content: [{ type: 'text', text }] }),
    afterStep: (sent) => {
      assert.deepEqual(sent.map((m) => m.role), ['user', 'assistant', 'user', 'user'])
      // Claude's own reply goes back as it came, its thinking signed, with the call it made.
      assert.deepEqual(sent[1].content, [
        { type: 'thinking', thinking: 'Need a look.', signature: 'SIG1' },
        { type: 'tool_use', id: 'toolu_1', name: 'look', input: { at: 'one' } }
      ])
      assert.deepEqual(sent[2].content, [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'looked at one' }])
      assert.deepEqual(sent[3], { role: 'user', content: 'only the changelog' })
    }
  },
  {
    name: 'the Responses API',
    to: (baseURL) => ({ provider: 'test', kind: 'openai-responses', apiKey: 'test', baseURL, model: 'model-x', reasoningEffort: 'default' }),
    done: '',
    thinking: piecesOf([{ type: 'response.created' }, { type: 'response.reasoning_summary_part.added' }, { type: 'response.reasoning_summary_text.delta', delta: 'Let me plan all of it first.' }]),
    writing: piecesOf([
      { type: 'response.created' },
      { type: 'response.reasoning_summary_text.delta', delta: 'A list will do.' },
      { type: 'response.output_item.done', item: { type: 'reasoning', id: 'rs_0', summary: [{ type: 'summary_text', text: 'A list will do.' }], encrypted_content: 'ENC0' } },
      { type: 'response.output_text.delta', delta: 'The plan has three' }
    ]),
    whole: (text) =>
      piecesOf([
        { type: 'response.output_text.delta', delta: text },
        { type: 'response.output_item.done', item: { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] } },
        { type: 'response.completed', response: { status: 'completed' } }
      ]),
    calling: piecesOf([
      { type: 'response.created' },
      { type: 'response.reasoning_summary_text.delta', delta: 'Need a look.' },
      { type: 'response.output_item.done', item: reasoned },
      { type: 'response.output_item.done', item: called },
      { type: 'response.completed', response: { status: 'completed' } }
    ]),
    sent: (body) => body.input,
    person: (...texts) => texts.map((content) => ({ role: 'user', content })),
    model: (text) => ({ role: 'assistant', content: text }),
    afterStep: (sent) => {
      // Its own reply goes back item for item, the reasoning as the service sealed it.
      assert.deepEqual(sent, [
        { role: 'user', content: 'go' },
        reasoned,
        called,
        { type: 'function_call_output', call_id: 'call_1', output: 'looked at one' },
        { role: 'user', content: 'only the changelog' }
      ])
    }
  },
  {
    name: 'Gemini',
    to: (baseURL) => ({ provider: 'test', kind: 'gemini', apiKey: 'test', baseURL, model: 'model-x', reasoningEffort: 'default' }),
    done: '',
    thinking: [geminiPiece([{ text: 'Let me plan all of it first.', thought: true }])],
    writing: [geminiPiece([{ text: 'A list will do.', thought: true }]), geminiPiece([{ text: 'The plan has three', thoughtSignature: 'SIG0' }])],
    whole: (text) => [geminiPiece([{ text }], { finishReason: 'STOP' })],
    calling: [
      geminiPiece([{ text: 'Need a look.', thought: true }]),
      geminiPiece([{ functionCall: { name: 'look', args: { at: 'one' } }, thoughtSignature: 'SIG1' }], { finishReason: 'STOP' })
    ],
    sent: (body) => body.contents,
    // Messages of the person's in a row go to Gemini as one.
    person: (...texts) => [{ role: 'user', parts: texts.map((text) => ({ text })) }],
    model: (text) => ({ role: 'model', parts: [{ text }] }),
    afterStep: (sent) => {
      assert.deepEqual(sent.map((m) => m.role), ['user', 'model', 'user', 'user'])
      // Its own reply goes back part for part, the call with the signature it came with.
      assert.deepEqual(sent[1].parts.at(-1), { functionCall: { name: 'look', args: { at: 'one' } }, thoughtSignature: 'SIG1' })
      // The answer of the call is a message of its own: the words follow it, and are not put among the answers.
      assert.equal(sent[2].parts.length, 1)
      assert.equal(sent[2].parts[0].functionResponse.name, 'look')
      assert.deepEqual(sent[3], { role: 'user', parts: [{ text: 'only the changelog' }] })
    }
  }
]

for (const way of WAYS) {
  test(`${way.name}: 立即发送 while the model thinks: what it thought stays for the person, and the request is made again without it`, async () => {
    const model = await slowModel([[...way.thinking, HOLD], way.whole('Changelog only, then.')], undefined, way.done)
    const said = new Interjections()
    said.add('only the changelog', [], 1, 'a')
    const { messages, events, options, press } = await nowTrial(model.baseURL, said, { connection: way.to(model.baseURL) })
    const pressed: boolean[] = []
    onFirst(options, 'reasoning_delta', () => pressed.push(press()))
    await runTurn(options)
    await model.whenCut(0)
    await model.close()

    assert.deepEqual(pressed, [true])
    assert.deepEqual(model.cut, [0])
    assert.deepEqual(events.filter((event) => event.type === 'error'), [])
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
    const kept = messages[1] as ModelMessage
    assert.equal(kept.reasoning_content, 'Let me plan all of it first.')
    assert.equal(kept.content, '')
    assert.equal(kept.tool_calls, undefined)
    assert.equal(kept.origin?.replay, undefined, 'a reply that was cut short has nothing its service takes back')
    // Nothing of a reply that had no words yet goes back: what was asked, and what the person said meanwhile.
    assert.equal(model.requests.length, 2)
    assert.deepEqual(way.sent(model.requests[1]), way.person('go', 'only the changelog'))
    assert.equal((messages[3] as ModelMessage).content, 'Changelog only, then.')
  })

  test(`${way.name}: 立即发送 while the model writes: what it had written goes back as its words alone, and the words follow`, async () => {
    const model = await slowModel([[...way.writing, HOLD], way.whole('Changelog only, then.')], undefined, way.done)
    const said = new Interjections()
    said.add('only the changelog', [], 1, 'a')
    const { messages, events, options, press } = await nowTrial(model.baseURL, said, { connection: way.to(model.baseURL) })
    const pressed: boolean[] = []
    onFirst(options, 'text_delta', () => pressed.push(press()))
    await runTurn(options)
    await model.whenCut(0)
    await model.close()

    assert.deepEqual(pressed, [true])
    assert.deepEqual(events.filter((event) => event.type === 'error'), [])
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant'])
    const kept = messages[1] as ModelMessage
    assert.equal(kept.content, 'The plan has three')
    assert.equal(kept.reasoning_content, 'A list will do.')
    assert.equal(kept.origin?.replay, undefined)
    // Its thinking was the service's to seal, and came only in part: the words go back without it.
    assert.equal(model.requests.length, 2)
    assert.deepEqual(way.sent(model.requests[1]), [...way.person('go'), way.model('The plan has three'), ...way.person('only the changelog')])
  })

  test(`${way.name}: what waits goes after the answers of a step, and the reply of that step goes back as it came`, async () => {
    const model = await slowModel([way.calling, way.whole('Done, changelog only.')], undefined, way.done)
    const said = new Interjections()
    said.add('only the changelog', [], 1, 'a')
    const { messages, events, options } = await trial(model.baseURL, said, { connection: way.to(model.baseURL) })
    await runTurn(options)
    await model.close()

    assert.deepEqual(events.filter((event) => event.type === 'error'), [])
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'tool', 'user', 'assistant'])
    assert.equal(model.requests.length, 2)
    way.afterStep(way.sent(model.requests[1]))
  })
}

// ---- said while the turn is on its way: it waits for the turn, and nothing of it goes by itself

/** A file of the source with the line ends of the tests' own text. */
const lines = (path: string): string => source(path).replace(/\r\n/g, '\n')

test('what is said while the turn is on its way waits for that turn, and is left, whole, where none begins', () => {
  const early = new SaidEarly()
  assert.equal(early.peek('s'), undefined)
  early.of('s').add('one', [file('a.txt')], 1, 'a')
  early.of('s').add('two', [], 2, 'b')
  early.of('t').add('other', [file('b.txt')], 3, 'c')
  assert.deepEqual(early.peek('s')?.shown(), [
    { id: 'a', text: 'one', files: ['a.txt'], at: 1 },
    { id: 'b', text: 'two', at: 2 }
  ])
  // Taken back from there as from a turn.
  early.of('s').add('not this one', [], 3, 'x')
  assert.equal(early.peek('s')?.withdraw('x')?.text, 'not this one')
  // The run that begins takes them, and they wait with it like any others: handed over as one message.
  const run = early.take('s')
  assert.equal(early.peek('s'), undefined)
  assert.deepEqual(run.take(9), { role: 'user', content: 'one\n\ntwo', attachments: [file('a.txt')], at: 9, interjected: true })
  // A run nothing was said before begins with a list of its own.
  const fresh = early.take('s')
  assert.deepEqual(fresh.all(), [])
  assert.notEqual(fresh, run)
  // No work began: handed to nobody, whole, and nothing waits for the session any more.
  assert.deepEqual(early.left('t'), [{ id: 'c', text: 'other', attachments: [file('b.txt')], at: 3 }])
  assert.deepEqual(early.left('t'), [])
  assert.equal(early.peek('t'), undefined)
  assert.deepEqual(early.left('never heard of'), [])
})

test('the main process takes what is said into a session on its way, hands it to the run that begins, and tells it as left where none does', () => {
  const main = lines('main/index.ts')
  // Taken while the session is at work or on its way to it: by the run's own list, or by the one that waits for the run.
  assert.match(main, /const taken = \(activeRuns\.get\(id\)\?\.said \?\? earlySaid\.of\(id\)\)\.add\(text, attachments, sentAt\(extras, Date\.now\(\)\)\)/)
  // Both runs take what waited for them, a turn and the run that compacts; none begins with a list of its own.
  assert.equal(main.split('said: earlySaid.take(').length - 1, 2)
  assert.match(main, /mode, said: earlySaid\.take\(current\.id\) \}/)
  assert.match(main, /said: earlySaid\.take\(id\) \}\s+activeRuns\.set\(id, run\)/)
  assert.equal(main.includes('new Interjections()'), false)
  // The page is told of them as the run's, once it is there.
  assert.match(main, /takeStop\(current\.id, run\)\s+\/\/[^\n]*\s+if \(run\.said\.all\(\)\.length > 0\) tellWaiting\(current\.id, run\)/)
  // No run began: told as left after a stop or an error, never as after an end by itself.
  assert.match(main, /function leftEarly\(id: string, over: Exclude<WorkOver, 'done'>\): void \{\s+tellOver\(id, earlySaid\.left\(id\), over\)\s+\}/)
  assert.match(main, /const stopped = pendingStops\.delete\(sessionId\)[\s\S]{0,600}?leftEarly\(sessionId, stopped \? 'stopped' : 'error'\)/)
  assert.match(main, /const stopped = pendingStops\.delete\(id\)[\s\S]{0,500}?leftEarly\(id, stopped \? 'stopped' : 'error'\)/)
  assert.equal(main.split('leftEarly(').length - 1, 3)
  // Taken back, and read by a page that opens the conversation, from there as from a run.
  assert.match(main, /const said = activeRuns\.get\(id\)\?\.said \?\? earlySaid\.peek\(id\)\s+const back = said && typeof name === 'string' \? said\.withdraw\(name\) : null/)
  // Before a run is there nothing can go at once.
  assert.match(main, /const early = earlySaid\.peek\(id\)\s+if \(early\) send\(\{ sessionId: id, event: \{ type: 'waiting', messages: early\.shown\(\), now: false, later: false \} \}\)/)
})

test('what the main process found no work for is held by the page: nothing of it begins a turn by itself', () => {
  const page = lines('renderer/src/App.tsx')
  const at = page.indexOf("if ('idle' in taken) {")
  const kept = page.slice(at, at + 420)
  assert.ok(at > 0)
  assert.match(kept, /dispatchViews\(\{ type: 'left', key, messages: \[kept\], how: 'held' \}\)/)
  assert.equal(kept.includes("'send'"), false)
  // Names of its own for what the page keeps: two kept in the same millisecond are two.
  assert.match(kept, /const kept = \{ id: `page-\$\{Date\.now\(\)\}-\$\{\+\+keptCount\.current\}`, text,/)
  // In the view: what is held stays held whatever joins it, so a stop, an error or a message that did not go changes nothing of it.
  let views = run({}, opened('s', true), { type: 'left', key: 's', messages: [waits('p1', 'said too late')], how: 'held' })
  for (const then of [told('s', { type: 'turn_end' }, true), { type: 'failed', key: 's', message: 'no' } as ViewsAction, { type: 'unsent', key: 's', at: 1 } as ViewsAction]) {
    assert.deepEqual(run(views, then).s.left, { messages: [waits('p1', 'said too late')], how: 'held' })
  }
  views = run(views, told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: [waits('a', 'left over')], over: 'done' }, true))
  assert.equal(views.s.left?.how, 'held')
  assert.deepEqual(views.s.left?.messages.map((message) => message.id), ['p1', 'a'])
})

test('nothing goes by itself while another page of the app is in front, and what could not go at once is held from then on', () => {
  const a = waits('a', 'left over')
  const base = run({}, opened('s', true), told('s', { type: 'turn_end' }, true))
  // On show and looked at: it goes. On show behind the settings, the plugins or the memory: held, as in a conversation the person has left.
  assert.equal(run(base, told('s', { type: 'waiting', messages: [a], over: 'done' }, true)).s.left?.how, 'send')
  const behind: ViewsAction = { type: 'event', key: 's', event: { type: 'waiting', messages: [a], over: 'done' }, onPage: true, away: true }
  const views = run(base, behind)
  assert.deepEqual(views.s.left, { messages: [a], how: 'held' })
  assert.equal(views.s.unseen, false, 'it is the conversation on show: the list says nothing new of it')
  const page = lines('renderer/src/App.tsx')
  // The page says so with each event, by the page that is in front as the event comes.
  assert.match(page, /const pageRef = useRef\(page\)\s+pageRef\.current = page/)
  assert.match(page, /dispatchViews\(\{ type: 'event', key: id, event, at: Date\.now\(\), onPage, \.\.\.\(onPage && pageRef\.current !== 'chat' \? \{ away: true \} : \{\}\) \}\)/)
  // What cannot go at once (no folder, another page in front) is held from there on: it does not go later, when they have stopped expecting it.
  assert.match(
    page,
    /if \(left\?\.how !== 'send' \|\| running\) return\s+if \(!sessionId \|\| !workspace \|\| page !== 'chat'\) \{\s+dispatchViews\(\{ type: 'left', key: pageKey, messages: \[\], how: 'held' \}\)\s+return\s+\}\s+sendGoing\(\)\s+\}, \[left, running, sessionId, workspace, page\]\)/
  )
  const going = run(base, told('s', { type: 'waiting', messages: [a], over: 'done' }, true))
  assert.deepEqual(run(going, { type: 'left', key: 's', messages: [], how: 'held' }).s.left, { messages: [a], how: 'held' })
  // The notice in the corner covers it: with another page in front, the conversation on show is told of like any other.
  assert.match(page, /const onShow = page === 'chat' \? sessionId : null/)
})

test('nothing that was left goes by itself once something else has begun in the conversation, or once the person has pressed 停止 there', () => {
  const a = waits('a', 'said into the first turn')
  const waiting = told('s', { type: 'waiting', messages: [a] }, true)
  const ended = told('s', { type: 'turn_end' }, true)
  const over = told('s', { type: 'waiting', messages: [a], over: 'done' }, true)
  const next: ViewsAction = { type: 'user', key: 's', text: 'the next thing', at: 2 }
  const stop: ViewsAction = { type: 'stop', key: 's' }
  const compaction = (on: boolean): ViewsAction => ({ type: 'work', key: 's', on })
  const byItself = { messages: [a], how: 'send' }
  const held = { messages: [a], how: 'held' }
  const base = run({}, opened('s'), { type: 'user', key: 's', text: 'the first thing', at: 1 }, waiting)
  // As it is meant to go: the turn ended by itself, nothing else happened, and the page sends what was left.
  const going = run(base, ended, over)
  assert.deepEqual(going.s.left, byItself)
  assert.equal(going.s.running, false)

  // The person pressed Enter in the moment the turn ended. The end of a turn is told before what was
  // left in it, so their message began a turn first, and what was left came into that one: theirs to send.
  let views = run(base, ended, next, over)
  assert.equal(views.s.running, true)
  assert.deepEqual(views.s.left, held)
  // That turn is stopped. Nothing goes by itself after it: what was left would have gone here, marked to go as it was.
  views = run(views, stop, ended)
  assert.equal(views.s.running, false)
  assert.deepEqual(views.s.left, held)
  // The other way round: the page had heard what was left, and their Enter came before it had sent it.
  views = run(going, next)
  assert.deepEqual(views.s.left, held)
  assert.deepEqual(run(views, ended).s.left, held)
  // However the page comes to know that the conversation is at work again: read from its file as at work, a
  // message that did not go because it is at work, and what only a turn brings where the page did not follow it.
  assert.deepEqual(run(going, opened('s', true)).s.left, held)
  assert.deepEqual(run(going, { type: 'unsent', key: 's', at: 9, working: true }).s.left, held)
  const partly = run({}, opened('s', true), waiting, ended, over)
  assert.deepEqual(partly.s.left, byItself)
  assert.deepEqual(run(partly, told('s', { type: 'text_delta', text: 'more' }, true)).s.left, held)
  // Work that is no turn: what was left before it began is held, or it would go when that work is over, stopped or not.
  views = run(going, compaction(true))
  assert.deepEqual(views.s.left, held)
  assert.deepEqual(run(views, compaction(false)).s.left, held)
  // What is left of such work itself goes once it is over, as before: the page counts it as at work until after it was told.
  views = run({}, opened('s'), compaction(true), waiting, over)
  assert.equal(views.s.running, true)
  assert.deepEqual(views.s.left, byItself)
  assert.deepEqual(run(views, compaction(false)).s.left, byItself)

  // 停止 pressed as the work ended by itself: the stop reached the main process too late and stopped nothing
  // there, which tells of an end by itself. On the page nothing goes by itself all the same.
  assert.deepEqual(run(base, stop, ended, over).s.left, held)
  // Pressed once the page had heard what was left, before it had sent it.
  assert.deepEqual(run(going, stop).s.left, held)
  // The same of work that is no turn, pressed before its end was told or after.
  assert.deepEqual(run({}, opened('s'), compaction(true), waiting, stop, over, compaction(false)).s.left, held)
  assert.deepEqual(run(views, stop, compaction(false)).s.left, held)

  // The press counts until work begins in the conversation again: through the end of the turn, and through a
  // reading of the conversation from its file, which knows nothing of it.
  views = run(base, stop, ended)
  assert.equal(views.s.stopPressed, true)
  assert.equal(run(views, opened('s')).s.stopPressed, true)
  assert.deepEqual(run(views, opened('s'), over).s.left, held)
  // A turn they begin leaves it behind: what is left when that one ends by itself goes again. So does a compaction they ask for.
  views = run(views, next)
  assert.equal('stopPressed' in views.s, false)
  assert.deepEqual(run(views, waiting, ended, over).s.left, byItself)
  assert.equal('stopPressed' in run(base, stop, ended, compaction(true)).s, false)
  // Pressed while the conversation is at work, it changes nothing else of the view; and no view is made by a press.
  assert.deepEqual(run(base, stop).s, { ...base.s, stopPressed: true })
  assert.equal('stopPressed' in EMPTY_VIEW, false)
  assert.deepEqual(run({}, stop), {})

  const page = lines('renderer/src/App.tsx')
  // The page tells of the press as it is pressed and before the stop is asked for, whether or not the conversation has an id yet.
  assert.match(page, /onStop=\{\(\) => \{\n(?: +\/\/[^\n]*\n)+ +dispatchViews\(\{ type: 'stop', key: pageKey \}\)\n +if \(sessionId\) void api\.stop\(sessionId\)\n +\}\}/)
  assert.equal(page.split("api.stop(").length - 1, 1, 'one place asks for a stop')
  // And it sends by itself only what the view marks so, of a conversation that is not at work.
  assert.match(page, /if \(left\?\.how !== 'send' \|\| running\) return/)
  assert.equal(page.split("how: 'send'").length - 1, 0, 'the page itself marks nothing to go')
})

test('a compaction that failed is no end by itself: what was said meanwhile is held', () => {
  const main = lines('main/index.ts')
  const at = main.indexOf('const compactSession = async (id: string)')
  const compact = main.slice(at, main.indexOf("pageIpc.handle('sessions:compact'", at))
  assert.ok(at > 0 && compact.length > 0)
  // An error until it is through; by itself only where the summary that was called for was made, or none was called for.
  assert.match(compact, /let over: WorkOver = 'error'\s+try \{/)
  assert.match(compact, /await saves\.saved\(\)\s+if \(!report\.problem\) over = 'done'\s+return report/)
  assert.match(compact, /tellLeft\(id, run, run\.controller\.signal\.aborted \? 'stopped' : over\)/)
  assert.equal(compact.split("over = 'done'").length - 1, 1)
  assert.equal(/'stopped' : 'done'/.test(compact), false)
  // In the view such an end holds what was left, like the error of a turn.
  const views = run({}, opened('s', true), { type: 'work', key: 's', on: false }, told('s', { type: 'waiting', messages: [waits('a', 'x')], over: 'error' }, true))
  assert.equal(views.s.left?.how, 'held')
})

// ---- what the page is told while a message waits

test('while it waits the page is told of a message\'s files by name alone; taken back or left, it is whole', () => {
  const said = new Interjections()
  said.add('with files', [file('notes.txt'), pdf('long.pdf', 3)], 5, 'a')
  said.add('words alone', [], 6, 'b')
  const shown = said.shown()
  assert.deepEqual(shown, [
    { id: 'a', text: 'with files', files: ['notes.txt', 'long.pdf'], at: 5 },
    { id: 'b', text: 'words alone', at: 6 }
  ])
  // Nothing of what a file holds is told while it waits, however often the list is told again.
  assert.equal(JSON.stringify(shown).includes('the text of notes.txt'), false)
  assert.equal(JSON.stringify(shown).includes('JVBERi0='), false)
  assert.deepEqual(Object.keys(shown[0]).sort(), ['at', 'files', 'id', 'text'])
  assert.deepEqual(shownOf(waits('c', 'x', 'one.txt')), { id: 'c', text: 'x', files: ['one.txt'], at: 1 })
  assert.deepEqual(shownOf(waits('d', 'no files')), { id: 'd', text: 'no files', at: 1 })
  // Taken back, and left when the work ends, it is whole.
  assert.deepEqual(said.withdraw('a')?.attachments, [file('notes.txt'), pdf('long.pdf', 3)])
  said.add('left over', [file('kept.txt')], 7, 'd')
  assert.deepEqual(said.drain().map((message) => message.attachments), [undefined, [file('kept.txt')]])

  const main = lines('main/index.ts')
  // Every telling of what waits is the short one: with a run, before a run, and for a page that opens the conversation.
  assert.equal(/messages: [\w.?()]*\.all\(\)/.test(main), false)
  assert.equal(main.split('.shown()').length - 1, 3)
  assert.match(main, /event: \{ type: 'waiting', messages: run\.said\.shown\(\), now: canSayNow\(run\), later: saidLater\(run\) \}/)
  // Only what was left goes whole, by the one way out for it.
  assert.equal(main.split("event: { type: 'waiting', messages, over }").length - 1, 1)
  assert.match(main, /function tellOver\(id: string, messages: WaitingMessage\[\], over: WorkOver\): void \{/)
  // The strip draws the names, and of what was left the same.
  const strip = lines('renderer/src/Waiting.tsx')
  assert.match(strip, /const files = message\.files \?\? \[\]/)
  assert.match(strip, /<Row key=\{message\.id\} message=\{shownOf\(message\)\} onWithdraw=/)
  assert.equal(strip.includes('.attachments'), false)
})

// ---- what a server that takes strict turns reads before what was said meanwhile

test('a server that takes strict turns reads that the person wrote meanwhile, not that the turn was stopped', () => {
  const calls = [{ id: 'c1', name: 'look', arguments: '{"at":"one"}' }]
  const before: ChatMessage[] = [{ role: 'user', content: 'go' }, { role: 'assistant', content: '', tool_calls: calls }, { role: 'tool', tool_call_id: 'c1', content: 'looked at one' }]
  const shape = (last: PersonMessage, turns: boolean): [string, unknown][] =>
    chatMessages({ messages: [...before, last], system: 'S', connection: connectionTo('http://127.0.0.1:1') }, turns).map((m) => [m.role, m.content])
  // Said into the turn (插话): the answers of the calls, a line that says no reply was due yet, then the words.
  assert.deepEqual(shape(person('only the changelog', { interjected: true }), true).slice(3), [
    ['tool', 'looked at one'],
    ['assistant', '(No reply yet: the user wrote the next message while the turn went on.)'],
    ['user', 'only the changelog']
  ])
  // After a stop, as ever.
  assert.deepEqual(shape(person('never mind'), true).slice(4), [
    ['assistant', '(No reply: the turn was stopped here.)'],
    ['user', 'never mind']
  ])
  // A server that takes the conversation as it is gets no line at all.
  assert.deepEqual(shape(person('only the changelog', { interjected: true }), false).map(([role]) => role), ['system', 'user', 'assistant', 'tool', 'user'])
  // The same in a plain chat, which reads the calls and their answers as a record.
  const plain = (last: PersonMessage): ChatMessage[] => plainMessages([...before, last]).slice(-2)
  assert.deepEqual(plain(person('only the changelog', { interjected: true, at: 3 })), [
    { role: 'assistant', content: '(No reply yet: the user wrote the next message while the turn went on.)' },
    { role: 'user', content: 'only the changelog' }
  ])
  assert.deepEqual(plain(person('never mind')), [
    { role: 'assistant', content: '(No reply followed: the turn ended here.)' },
    { role: 'user', content: 'never mind' }
  ])
  // Neither says of words said meanwhile that anything was stopped or ended.
  for (const path of ['main/providers/chat.ts', 'main/plain.ts']) {
    const text = lines(path)
    assert.match(text, /content: message\.interjected \? SAID_MEANWHILE : NO_REPLY \}\)/)
    assert.match(text, /const SAID_MEANWHILE = '\(No reply yet: the user wrote the next message while the turn went on\.\)'/)
  }
})

// ---- a stop, or the app about to quit, while what waits is taken up

test('a stop or the app about to quit while what waits is taken up between two steps: the words stand, and the model is asked nothing more', async () => {
  for (const how of ['stop', 'quit'] as const) {
    const model = await fakeModel([call('c1', 'look', { at: 'one' }), words('never asked for')])
    const said = new Interjections()
    said.add('one more thing', [], 1, 'a')
    const stop = new AbortController()
    let quitting = false
    const made = await trial(model.baseURL, said, { signal: stop.signal, quitting: () => quitting })
    const take = made.options.interjected
    // As in the main process, where the pictures of the message are put into files meanwhile: the stop lands while that is done.
    made.options.interjected = async () => {
      const message = await take?.()
      if (how === 'stop') stop.abort()
      else quitting = true
      return message
    }
    await runTurn(made.options)
    await model.close()
    assert.equal(model.requests.length, 1, how)
    assert.deepEqual(made.messages.map((m) => m.role), ['user', 'assistant', 'tool', 'user'], how)
    assert.equal((made.messages.at(-1) as PersonMessage).interjected, true, how)
    // Told to the page and saved before the turn ends; nothing is told of a request that was not made.
    assert.deepEqual(made.log.slice(made.log.indexOf('asked')), ['asked', 'interjected', 'save', 'save', 'turn_end'], how)
    assert.equal(made.events.some((event) => event.type === 'error'), false, how)
  }
})

test('the app about to quit while what was sent at once is taken up: the words stand, and the request is not made again', async () => {
  const model = await slowModel([[thought('Let me plan all of it first.'), HOLD], words('never asked for')])
  const said = new Interjections()
  said.add('only the changelog', [], 1, 'a')
  let quitting = false
  const { messages, log, options, press } = await nowTrial(model.baseURL, said, { quitting: () => quitting })
  const take = options.interjected
  options.interjected = async () => {
    const message = await take?.()
    quitting = true
    return message
  }
  onFirst(options, 'reasoning_delta', () => void press())
  await runTurn(options)
  await model.whenCut(0)
  await model.close()
  assert.equal(model.requests.length, 1)
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user'])
  assert.equal((messages.at(-1) as PersonMessage).interjected, true)
  assert.deepEqual(log.slice(log.indexOf('asked')), ['asked', 'interjected', 'save', 'save', 'turn_end'])
})

// ---- a conversation that is deleted with words still waiting in it

test('what is left in a conversation that is being deleted is told to nobody, unless the conversation stays after all', () => {
  const a = waits('a', 'left as it was stopped', 'a.txt')
  const b = waits('b', 'and one more')
  const held = new LeftWhileDeleted()
  // Not being deleted: nothing is kept back, and it is told as ever.
  assert.equal(held.keep('s', [a], 'stopped'), false)
  assert.equal(held.end('s'), null)
  // Being deleted: what its work leaves as it ends is kept back, all of it, with how the work ended last.
  assert.equal(held.begin('s'), true)
  assert.equal(held.begin('s'), false, 'asked for twice, the first sees to its end')
  assert.equal(held.keep('s', [a], 'stopped'), true)
  assert.equal(held.keep('s', [b], 'error'), true)
  assert.equal(held.keep('other', [a], 'stopped'), false)
  // Through: handed out once, for a conversation that is still there, and nothing is kept back any more.
  assert.deepEqual(held.end('s'), { messages: [a, b], over: 'error' })
  assert.equal(held.end('s'), null)
  assert.equal(held.keep('s', [a], 'stopped'), false)
  // Deleted with nothing left in it: nothing to hand out.
  assert.equal(held.begin('t'), true)
  assert.equal(held.end('t'), null)

  const main = lines('main/index.ts')
  // The one way out for what was left: nothing of a deleted conversation, and of one being deleted only once that is through.
  assert.match(
    main,
    /function tellOver\(id: string, messages: WaitingMessage\[\], over: WorkOver\): void \{\s+if \(messages\.length === 0 \|\| store\.isDeleted\(id\) \|\| dropping\.keep\(id, messages, over\)\) return\s+send\(\{ sessionId: id, event: \{ type: 'waiting', messages, over \} \}\)\s+\}/
  )
  assert.match(main, /function tellLeft\(id: string, run: ActiveRun, over: WorkOver\): void \{\s+tellOver\(id, run\.said\.drain\(\), over\)\s+\}/)
  assert.match(main, /function dropped\(id: string\): void \{\s+const left = dropping\.end\(id\)\s+if \(left\) tellOver\(id, left\.messages, left\.over\)\s+\}/)
  // Marked before its work is stopped, and through whatever came of the deleting.
  assert.match(main, /const first = dropping\.begin\(id\)\s+try \{\s+stopSession\(id\)[\s\S]{0,500}?\} finally \{\s+if \(first\) dropped\(id\)\s+\}/)
  // The page makes no view, and so no notice, of a conversation it was told nothing of.
  assert.equal('gone' in run({}, told('gone', { type: 'waiting', messages: [], over: 'stopped' }, false)), false)
})

// ---- the page takes what was left by name, and sends one message at a time

test('the page takes what was left by name: what was left a moment later stays, and nothing is taken twice', () => {
  const a = waits('a', 'first left')
  const b = waits('b', 'left a moment later')
  let views = run({}, opened('s'), { type: 'left', key: 's', messages: [a], how: 'held' })
  // The page took what it saw when it was last drawn (a). Meanwhile b joined it; the taking is heard after that.
  views = run(views, { type: 'left', key: 's', messages: [b], how: 'held' }, { type: 'left_gone', key: 's', ids: ['a'] })
  assert.deepEqual(views.s.left, { messages: [b], how: 'held' })
  // A name that is not there changes nothing; with the last one gone nothing is kept.
  assert.equal(run(views, { type: 'left_gone', key: 's', ids: ['a', 'zz'] }), views)
  assert.equal(run(views, { type: 'left_gone', key: 's', ids: ['b'] }).s.left, undefined)
  const page = lines('renderer/src/App.tsx')
  const take = page.slice(page.indexOf('const leftNow = '), page.indexOf('const leaveAgain = '))
  // Each is taken once, also where it is asked for twice before the page is drawn again.
  assert.match(take, /const leftNow = \(\): WaitingMessage\[\] => \(viewsRef\.current\[pageKeyRef\.current\]\?\.left\?\.messages \?\? \[\]\)\.filter\(\(message\) => !takenLeft\.current\.has\(message\.id\)\)/)
  assert.match(take, /for \(const message of kept\) takenLeft\.current\.add\(message\.id\)/)
  assert.match(take, /dispatchViews\(\{ type: 'left_gone', key: pageKeyRef\.current, ids: kept\.map\(\(message\) => message\.id\) \}\)\s+return saidTogether\(kept\)/)
  // Whoever takes some asks for what is left just then, and for nothing else.
  assert.match(page, /const sendLeft = \(\): void => sendThese\(leftNow\(\)\)/)
  assert.match(page, /const goes = leftGoes\(left, running\)/)
  assert.match(page, /const kept = leftNow\(\)\.filter\(\(message\) => id === undefined \|\| message\.id === id\)\s+if \(kept\.length > 0\) setReturned\(takeLeft\(kept\)\)/)
  assert.equal(page.split('takeLeft(').length - 1, 3)
  assert.equal(page.split("type: 'left_gone'").length - 1, 1)
})

// Messages with ten files together at the most go as one. What several stops leave behind can hold
// more: sent as one all the same, the main process turned it down, and the words and their files
// were gone (found on 12-15, in a conversation stopped twice with six files each).

const withFiles = (id: string, count: number, text = id): WaitingMessage => waits(id, text, ...Array.from({ length: count }, (_, i) => `${id}-${i + 1}.txt`))
const fileNames = (messages: readonly WaitingMessage[]): string[] => messages.flatMap((message) => (message.attachments ?? []).map((one) => one.name))
const idsOf = (messages: readonly WaitingMessage[]): string[] => messages.map((message) => message.id)

test('what was left goes in as many messages as its files ask for, in its order, and what was sent as one message stays whole', () => {
  const sizes = (...counts: number[]): number[][] => inParts(counts.map((count, i) => withFiles(`m${i}`, count))).map((part) => part.map((message) => message.attachments?.length ?? 0))
  assert.deepEqual(sizes(), [])
  assert.deepEqual(sizes(0), [[0]])
  // As one message as long as one carries the files, however many messages they came with.
  assert.deepEqual(sizes(5, 5), [[5, 5]])
  assert.deepEqual(sizes(0, 3, 0, 7, 0), [[0, 3, 0, 7, 0]])
  assert.deepEqual(sizes(...Array.from({ length: 40 }, () => 0)), [Array.from({ length: 40 }, () => 0)])
  // One file more, and it is two. Never put in another order to fill one up.
  assert.deepEqual(sizes(5, 6), [[5], [6]])
  assert.deepEqual(sizes(10, 10, 1), [[10], [10], [1]])
  assert.deepEqual(sizes(6, 5, 4, 1, 10, 0), [[6], [5, 4, 1], [10, 0]])
  // Every message is in one part, once, in its place; and every part is one the main process takes.
  let at = 7
  const next = (below: number): number => (at = (at * 1103515245 + 12345) % 2147483648) % below
  for (let round = 0; round < 300; round++) {
    const left = Array.from({ length: next(9) }, (_, i) => withFiles(`r${i}`, next(MAX_ATTACHMENTS + 1)))
    const parts = inParts(left)
    assert.deepEqual(parts.flat(), left)
    for (const [i, part] of parts.entries()) {
      assert.ok(part.length > 0 && filesIn(part) <= MAX_ATTACHMENTS)
      assert.equal(readAttachments(saidTogether(part).attachments).length, filesIn(part))
      // No more parts than needed: the first message of the next one did not fit any more.
      if (i > 0) assert.ok(filesIn([...parts[i - 1], part[0]]) > MAX_ATTACHMENTS)
    }
    // At rest the first part begins a turn and the next is said into it; at work the first is said into the turn. The rest stays.
    assert.deepEqual(leftGoes(left, false), { send: parts[0], say: parts[1] })
    assert.deepEqual(leftGoes(left, true), { say: parts[0] })
  }
})

test('stopped twice with six files each: the twelve files and the words all go, in two messages, or are left whole', () => {
  // As the main process and the page have it: each turn takes six files, and each stop gives them back.
  let views: Views = run({}, opened('s'))
  for (const [i, turn] of ['one', 'two'].entries()) {
    const said = new Interjections()
    assert.notEqual(said.add(`Batch ${turn}`, withFiles(turn, 6).attachments ?? [], i + 1, turn), 'files')
    views = run(views, { type: 'user', key: 's', text: `turn ${turn}`, at: i + 1 }, { type: 'stop', key: 's' }, told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: said.drain(), over: 'stopped' }, true))
  }
  const left = views.s.left?.messages ?? []
  assert.equal(views.s.left?.how, 'held')
  assert.equal(filesIn(left), 12)
  // Sent as one, as it was done before, the main process turns it down.
  assert.throws(() => readAttachments(saidTogether(left).attachments), /10 files at most/)

  // 发送 with the conversation at rest: the first six go as a message, and the next six wait in the turn it begins.
  const { send, say } = leftGoes(left, false)
  assert.ok(send && say)
  assert.deepEqual([saidTogether(send).text, saidTogether(say).text], ['Batch one', 'Batch two'])
  assert.equal(readAttachments(saidTogether(send).attachments).length, 6)
  const taken = new Interjections().add(saidTogether(say).text, readAttachments(saidTogether(say).attachments), 2)
  assert.ok(typeof taken === 'object')
  assert.deepEqual([...fileNames(send), ...fileNames([taken])], fileNames(left), 'all twelve, each once, in the order they were put there')
  const went = run(views, { type: 'left_gone', key: 's', ids: idsOf(send) }, { type: 'user', key: 's', text: 'Batch one', at: 3 }, { type: 'left_gone', key: 's', ids: idsOf(say) })
  assert.equal(went.s.left, undefined)

  // 发送 with the conversation at work again: the first six wait, the others are left as they were.
  // Sent before the model has read the first, they are turned down, and left still.
  const working = run(views, { type: 'user', key: 's', text: 'a third thing', at: 3 })
  const first = leftGoes(working.s.left?.messages ?? [], true)
  assert.equal(first.send, undefined)
  const meanwhile = new Interjections()
  assert.ok(typeof meanwhile.add('Batch one', first.say?.[0].attachments ?? [], 4) === 'object')
  const after = run(working, { type: 'left_gone', key: 's', ids: idsOf(first.say ?? []) })
  assert.deepEqual(after.s.left, { messages: [left[1]], how: 'held' })
  const second = leftGoes(after.s.left?.messages ?? [], true).say ?? []
  assert.equal(meanwhile.add('Batch two', second[0].attachments ?? [], 5), 'files')
  const back = run(after, { type: 'left_gone', key: 's', ids: idsOf(second) }, { type: 'left', key: 's', messages: second, how: 'held' })
  assert.deepEqual(back.s.left, { messages: [left[1]], how: 'held' })
  // The turn ends without having read the first: it is left once more, under another name, and stands where it stood, before the second.
  const again = new Interjections()
  again.add('Batch one', left[0].attachments ?? [], left[0].at, 'one, said again')
  const over = run(after, told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: again.drain(), over: 'done' }, true))
  // As anything said into a turn that ends by itself, it goes by itself; the second, which never waited there, waits for a press.
  assert.deepEqual(over.s.left, { messages: [{ ...left[0], id: 'one, said again' }, left[1]], how: 'send', goes: ['one, said again'] }, 'the one that waited goes by itself, the other waits for a press')

  // And where the message that was to go did not (no model, no yes to the folder): both are left again, in their order.
  const unsent = run(views, { type: 'left_gone', key: 's', ids: idsOf(send) }, { type: 'user', key: 's', text: 'Batch one', at: 3 }, { type: 'unsent', key: 's', at: 3 }, { type: 'left', key: 's', messages: send, how: 'held' })
  assert.deepEqual(unsent.s.left, { messages: left, how: 'held' })
  assert.equal(unsent.s.running, false)
})

test('what was left and did not go after all is left again: never nowhere, and never in the box beside files it has no room for', () => {
  const page = lines('renderer/src/App.tsx')
  // A press sends what goes, by the way it goes; what is taken out of the view is handed along, to be put back.
  const press = page.slice(page.indexOf('const sendLeft = '), page.indexOf('// Where the work ended by itself while the person was looking'))
  assert.match(press, /const sendLeft = \(\): void => sendThese\(leftNow\(\)\)/)
  assert.match(press, /if \(!workspace\) return\s+const goes = leftGoes\(left, running\)\s+if \(goes\.send\) \{\s+const \{ text, attachments \} = takeLeft\(goes\.send\)\s+void send\(text, undefined, attachments, undefined, goes\.send\)\s+\}\s+if \(goes\.say\) \{\s+const \{ text, attachments \} = takeLeft\(goes\.say\)\s+if \(!interject\(text, attachments, goes\.say\)\) leaveAgain\(pageKey, goes\.say\)\s+\}/)
  // Put back it can be taken again, and is held.
  assert.match(page, /const leaveAgain = \(key: string, messages: WaitingMessage\[\]\): void => \{\s+for \(const message of messages\) takenLeft\.current\.delete\(message\.id\)\s+dispatchViews\(\{ type: 'left', key, messages, how: 'held' \}\)\s+\}/)
  // Every way out of sending that did not send it: turned down, at work, not readable, and whatever else the main process says.
  const send = page.slice(page.indexOf('const send = async ('), page.indexOf('const toggleTree = '))
  assert.match(send, /const onPage = takeBack\(key, sentAt, message, why, tell, working, wasLeft\)/)
  assert.match(page, /if \(wasLeft\) leaveAgain\(key, wasLeft\)\s+else setReturned\(message\)/)
  assert.match(send, /if \(wasLeft\) \{\s+back\(why, true\)\s+void api\.getSettings\(\)\.then\(setSettings\)\s+return\s+\}\s+(?:\/\/[^\n]*\s+)?dispatchViews\(\{ type: 'failed', key, message: why \}\)/)
  // And of saying it into a turn: none under way after all, or turned down.
  const say = page.slice(page.indexOf('const interject = ('), page.indexOf('const withdraw = '))
  assert.match(say, /if \('idle' in taken\) \{\s+if \(wasLeft\) return leaveAgain\(key, wasLeft\)/)
  assert.match(say, /if \(wasLeft\) leaveAgain\(key, wasLeft\)\s+else setReturned\(\{ text, attachments \}\)/)
  // Said into a turn it keeps the time it was first sent at, so that it finds its place should it be left once more.
  assert.match(say, /api\.interject\(key, text, \{ \.\.\.\(attachments\.length \? \{ attachments \} : \{\}\), \.\.\.\(wasLeft \? \{ at: wasLeft\[0\]\.at \} : \{\}\) \}\)/)
  assert.equal(sentAt({ at: 41 }, 99), 41)
  assert.equal(sentAt({ attachments: [] }, 99), 99)
  // The page's word for it: nothing but a time that was, and otherwise it is now.
  for (const extras of [undefined, null, 41, 'at', [], { at: undefined }, { at: 99 }, { at: 100 }, { at: 0 }, { at: -1 }, { at: 1.5 }, { at: Number.NaN }, { at: Number.POSITIVE_INFINITY }, { at: '41' }, { at: 2 ** 60 }]) {
    assert.equal(sentAt(extras, 99), 99, JSON.stringify(extras))
  }
  // The view: what is left stands in the order the person sent it, wherever it has been meanwhile, and is held.
  const [a, b, c] = ['a', 'b', 'c'].map((id, i) => ({ ...waits(id, id), at: 10 + i }))
  const base = run({}, opened('s'), { type: 'left', key: 's', messages: [a, b, c], how: 'held' })
  for (const gone of [[a], [b], [c], [a, b], [b, c], [a, c], [a, b, c]]) {
    const out = run(base, { type: 'left_gone', key: 's', ids: idsOf(gone) })
    assert.equal(out.s.left?.messages.length ?? 0, 3 - gone.length)
    assert.deepEqual(run(out, { type: 'left', key: 's', messages: gone, how: 'held' }).s.left, { messages: [a, b, c], how: 'held' }, idsOf(gone).join())
    // One at a time, in whatever order they come back.
    const each = [...gone].reverse().map((message): ViewsAction => ({ type: 'left', key: 's', messages: [message], how: 'held' }))
    assert.deepEqual(run(out, ...each).s.left, { messages: [a, b, c], how: 'held' }, idsOf(gone).join())
  }
  // Two sent in the same moment stay as they came.
  const twins = ['x', 'y', 'z'].map((id) => waits(id, id))
  assert.deepEqual(run({}, opened('s'), ...twins.map((message): ViewsAction => ({ type: 'left', key: 's', messages: [message], how: 'held' }))).s.left?.messages, twins)
})

test('what was sent with one press in three parts: the second goes by itself once the turn of the first ends by itself, and the third waits for a press', () => {
  const sent = (id: string, at: number, files: number): WaitingMessage => ({ ...waits(id, id, ...Array.from({ length: files }, (_, i) => `${id}${i}.txt`)), at })
  const [b, c, d] = [sent('b', 10, 6), sent('c', 20, 6), sent('d', 30, 6)]
  // Left by stops, held. The press: the first part begins a turn, the second is said into it, the third stays.
  let views = run({}, opened('s'), { type: 'left', key: 's', messages: [b, c, d], how: 'held' })
  assert.deepEqual(leftGoes(views.s.left?.messages ?? [], false), { send: [b], say: [c] })
  views = run(views, { type: 'left_gone', key: 's', ids: ['b'] }, { type: 'user', key: 's', text: 'b', at: 40 }, { type: 'left_gone', key: 's', ids: ['c'] })
  assert.deepEqual(views.s.left, { messages: [d], how: 'held' })
  // The turn ends by itself with the person looking, the second part never handed to the model: it goes by itself, and only it.
  const ended = run(views, told('s', { type: 'turn_end' }, true), told('s', { type: 'waiting', messages: [c], over: 'done' }, true))
  assert.deepEqual(ended.s.left, { messages: [c, d], how: 'send', goes: ['c'] })
  assert.deepEqual(goingOf(ended.s.left ?? { messages: [], how: 'held' }), [c])
  const parts = leftGoes(goingOf(ended.s.left ?? { messages: [], how: 'held' }), false)
  assert.deepEqual(parts.send, [c])
  assert.equal(parts.say, undefined)
  // Gone, it leaves the third held, for a press.
  assert.deepEqual(run(ended, { type: 'left_gone', key: 's', ids: ['c'] }).s.left, { messages: [d], how: 'held' })
  // The third taken back meanwhile: the second still goes.
  assert.deepEqual(run(ended, { type: 'left_gone', key: 's', ids: ['d'] }).s.left, { messages: [c], how: 'send', goes: ['c'] })
  // Whatever holds what is left holds all of it: a turn that begins, the person going elsewhere, no way for it to go just now.
  const holding: ViewsAction[] = [{ type: 'user', key: 's', text: 'x', at: 50 }, { type: 'dropped', key: 's', keep: 'left' }, { type: 'left', key: 's', messages: [], how: 'held' }]
  for (const holds of holding) {
    assert.deepEqual(run(ended, holds).s.left, { messages: [c, d], how: 'held' }, holds.type)
  }
  // More that ends the same way and was sent before what is held goes with it; what came after something held waits.
  const e = sent('e', 15, 1)
  assert.deepEqual(run(ended, told('s', { type: 'waiting', messages: [e], over: 'done' }, true)).s.left, { messages: [e, c, d], how: 'send', goes: ['c', 'e'] })
  assert.deepEqual(run(ended, told('s', { type: 'waiting', messages: [sent('f', 35, 1)], over: 'done' }, true)).s.left?.how, 'held')
  // Something held that was sent before what comes back keeps all of it held, as before; so does one sent in the same moment.
  for (const older of [sent('a', 5, 1), sent('a', 20, 1)]) {
    const kept = run({}, opened('s'), { type: 'left', key: 's', messages: [older], how: 'held' }, told('s', { type: 'waiting', messages: [c], over: 'done' }, true))
    assert.equal(kept.s.left?.how, 'held', String(older.at))
    assert.equal(kept.s.left?.goes, undefined)
  }
  // The page: by itself only what goes by itself; at a press all of it, as before.
  const page = lines('renderer/src/App.tsx')
  assert.match(page, /const sendLeft = \(\): void => sendThese\(leftNow\(\)\)/)
  assert.match(page, /const sendGoing = \(\): void => sendThese\(goingNow\(\)\)/)
  assert.match(page, /const goingNow = \(\): WaitingMessage\[\] => \{\s+const left = viewsRef\.current\[pageKeyRef\.current\]\?\.left\s+return left \? goingOf\(left\)\.filter\(\(message\) => !takenLeft\.current\.has\(message\.id\)\) : \[\]\s+\}/)
  assert.equal(page.split('sendGoing()').length - 1, 1)
  // Before the page is painted, so that what goes is never drawn among what is left for a frame.
  assert.match(page, /useLayoutEffect\(\(\) => \{\s+if \(left\?\.how !== 'send' \|\| running\) return/)
  assert.match(page, /onSendLeft=\{sendLeft\}/)
})

test('the strip offers each of several messages that were left by itself, and says beforehand where they go as more than one', () => {
  const strip = lines('renderer/src/Waiting.tsx')
  // Only what is held, and only where there is more than one: a single one has 全部收回.
  assert.match(strip, /const held = left\?\.how === 'held'/)
  assert.match(strip, /onWithdraw=\{held && kept\.length > 1 \? \(\) => onBackLeft\(message\) : undefined\}/)
  assert.match(strip, /\{held && \(\s+<span className="waiting-acts">/)
  assert.match(strip, /onClick=\{onSendLeft\}[\s\S]{0,200}?data-tip=\{\s+inParts\(kept\)\.length > 1\s+\? ui\(/)
  const box = lines('renderer/src/Composer.tsx')
  const page = lines('renderer/src/App.tsx')
  const said: [string, string, string][] = [
    [
      '这些话一共带着 {0} 个文件，输入框最多放 {1} 个，放不下。可以一条一条收回，或者点“发送”，会分成几条发。',
      '這些話一共帶著 {0} 個檔案，輸入框最多放 {1} 個，放不下。可以一則一則收回，或者點「傳送」，會分成幾則傳送。',
      'These messages carry {0} files together, and the message box holds up to {1}. Take them back one at a time, or press "Send": they then go as several messages.'
    ],
    [
      '文件一共 {0} 个，一条消息最多带 {1} 个。会分成几条，按顺序发；这次发不完的还留在这里。',
      '檔案一共 {0} 個，一則訊息最多帶 {1} 個。會分成幾則，按順序傳送；這次傳不完的還留在這裡。',
      '{0} files in all, and a message can include up to {1}. They go as several messages, in order; what does not go this time stays here.'
    ],
    ['这些话还留在输入框上面。{0}', '這些話還留在輸入框上面。{0}', 'Your messages are still here, above the message box. {0}'],
    ['这些话还留在那个对话里。{0}', '這些話還留在那個對話裡。{0}', 'Your messages are still in that conversation. {0}']
  ]
  for (const [simplified, traditional, english] of said) {
    assert.equal(uiCopy['zh-CN'].get(simplified), simplified)
    assert.equal(uiCopy['zh-Hant'].get(simplified), traditional)
    assert.equal(uiCopy.en.get(simplified), english)
    assert.ok([strip, box, page].some((one) => one.includes(`ui('${simplified}'`)), simplified)
  }
})

test('one message at a time is on its way to a conversation: a second in the same moment is said into the turn, and a refusal leaves the conversation at work', () => {
  // The view: a message that did not go because the conversation is at work leaves it at work, and shows no longer.
  let views = run({}, opened('s'), { type: 'user', key: 's', text: 'first', at: 1 }, { type: 'user', key: 's', text: 'second', at: 2 })
  views = run(views, { type: 'unsent', key: 's', at: 2, working: true })
  assert.equal(views.s.running, true)
  assert.deepEqual(views.s.items.map((item) => (item.kind === 'user' ? item.text : item.kind)), ['first'])
  // Not sent for another reason: not at work, as before.
  assert.equal(run(views, { type: 'unsent', key: 's', at: 1 }).s.running, false)

  const page = lines('renderer/src/App.tsx')
  const send = page.slice(page.indexOf('const send = async ('), page.indexOf('const toggleTree = '))
  // Known at once, where `running` is only what was last drawn: before anything is shown or sent.
  assert.match(send, /if \(sending\.current\.has\(pageKey\)\) \{\s+if \(again\) return\s+if \(skill \|\| !interject\(text, attachments, wasLeft\)\) setReturned\(message\)\s+return\s+\}/)
  assert.ok(send.indexOf('sending.current.has(pageKey)') < send.indexOf("dispatchViews({ type: 'user'"))
  assert.match(send, /sending\.current\.add\(key\)\s+dispatchViews\(\{ type: 'user', key, text, skill, attachments, at: sentAt \}\)/)
  // Over once the main process has answered, whatever the answer.
  assert.match(send, /\} finally \{\s+\/\/[^\n]*\s+sending\.current\.delete\(key\)\s+\}\s+\}/)
  assert.equal(page.split('sending.current.').length - 1, 3)
  // The refusal of the main process is known by its mark: the message is back in the box, and the conversation is at work here from then on.
  assert.match(send, /if \(reasonAfter\(why, AT_WORK\) !== undefined\) \{\s+back\(ui\('这个对话正在工作。'\), true, true\)\s+return\s+\}/)
  assert.match(page, /dispatchViews\(\{ type: 'unsent', key, at, \.\.\.\(working \? \{ working: true \} : \{\}\) \}\)/)
  const main = lines('main/index.ts')
  assert.equal(main.split("throw new Error(AT_WORK + ui('This session is already running.'))").length - 1, 2)
  assert.equal(main.split("ui('This session is already running.')").length - 1, 2, 'no such refusal goes without the mark')
  assert.equal(reasonAfter(AT_WORK + 'This session is already running.', AT_WORK), 'This session is already running.')
  assert.equal(reasonAfter('Something else.', AT_WORK), undefined)
  assert.equal(reasonAfter(UNSENT + 'why', AT_WORK), undefined)
  assert.notEqual(AT_WORK, UNSENT)
})

test('a message the main process turns down before anything of it is saved comes back into the box, and is not drawn as one that failed (A30)', () => {
  // The mark: put on what has none, and not on what has one of its own.
  assert.equal(unsentWith('No key.'), UNSENT + 'No key.')
  assert.equal(reasonAfter(unsentWith('Unknown skill "x". Available skills: a, b'), UNSENT), 'Unknown skill "x". Available skills: a, b')
  for (const marked of [UNSENT + 'Could not read it.', AT_WORK + 'This session is already running.', NOT_SAVED + 'Not written.']) assert.equal(unsentWith(marked), marked)
  const main = lines('main/index.ts')
  const begin = main.slice(main.indexOf('const beginTurnWith = ('), main.indexOf('const beginTurnSaving = async ('))
  // Whatever turns it down before its first save; not after it, and not a message sent again.
  assert.match(begin, /const saved = \{ now: false \}\s+return beginTurnSaving\(first, saved, sessionId, workspace, text, skill, extras\)\.catch\(\(err: unknown\) => \{\s+throw saved\.now \? err : turnedDown\(err, extras\)\s+\}\)/)
  assert.match(begin, /const turnedDown = \(err: unknown, extras: unknown\): unknown => \{\s+if \(typeof extras === 'object' && extras !== null && readAgain\(\(extras as \{ again\?: unknown \}\)\.again\)\) return err\s+const problem = errorForPage\(err\)\s+return new Error\(unsentWith\(problem instanceof Error \? problem\.message : String\(problem\)\)\)\s+\}/)
  assert.equal(main.split('beginTurnSaving(').length, 2)
  const turn = main.slice(main.indexOf('const beginTurnSaving = async ('), main.indexOf('const beginTurn = ('))
  assert.match(turn, /^const beginTurnSaving = async \(first: \{ begun: \(\) => void \}, saved: \{ now: boolean \}, /)
  // Right after the first save, which goes as it went (test/git-work.test.ts).
  assert.match(turn, /\n    checkpoint\(\)\s+\/\/[^\n]*\s+void saves\.saved\(\)\.finally\(first\.begun\)\s+first\.begun = \(\) => \{\}\s+(?:\/\/[^\n]*\s+)*saved\.now = true\s/)
  assert.equal(turn.split('saved.now = true').length - 1, 1)
  assert.ok(turn.indexOf('current.messages.push(userMessage)') < turn.indexOf('saved.now = true'))
  // The page gives it back by the mark, the first it looks for, and goes by the settings as they are by then.
  const page = lines('renderer/src/App.tsx')
  const send = page.slice(page.indexOf('const send = async ('), page.indexOf('const toggleTree = '))
  assert.match(send, /const unsent = reasonAfter\(why, UNSENT\)\s+if \(unsent !== undefined\) \{\s+back\(unsent, true\)\s+(?:\/\/[^\n]*\s+)?void api\.getSettings\(\)\.then\(setSettings\)\s+return\s+\}/)
  assert.ok(send.indexOf('reasonAfter(why, UNSENT)') < send.indexOf('reasonAfter(why, AT_WORK)'))
  assert.ok(send.indexOf('reasonAfter(why, UNSENT)') < send.indexOf("dispatchViews({ type: 'failed'"))
  // Gone from the conversation, back in the box, and why is said in the corner.
  assert.match(page, /const takeBack = [^\n]*\n(?:[^\n]*\n){0,3}\s+dispatchViews\(\{ type: 'unsent', key, at, /)
  assert.match(page, /text: wasLeft \? stillLeft\(why, onPage\) : backWhy\(why\)/)
  const views = run({}, opened('s'), { type: 'user', key: 's', text: 'mine', at: 5 }, { type: 'unsent', key: 's', at: 5 })
  assert.deepEqual(views.s.items, [])
  assert.equal(views.s.running, false)
  // Why, and that the words are back: a reason that is no whole sentence does not run into what follows.
  assert.equal(backWhy(''), '你写的内容放回输入框了。')
  assert.equal(backWhy('当前的模型服务还不能用。打开设置，检查它的 API Key 或登录。'), '当前的模型服务还不能用。打开设置，检查它的 API Key 或登录。你写的内容放回输入框了。')
  assert.equal(backWhy('请先在右下角选择模型'), '请先在右下角选择模型 你写的内容放回输入框了。')
  assert.equal(backWhy('Unknown skill "x". Available skills: a, b'), 'Unknown skill "x". Available skills: a, b 你写的内容放回输入框了。')
  assert.equal(backWhy('There is nothing to send.'), 'There is nothing to send.你写的内容放回输入框了。')
})

test('a message waits for the files that are still being put with it, and they are in the box at once when they come (A31)', () => {
  const box = lines('renderer/src/Composer.tsx')
  const attach = box.slice(box.indexOf('const attach = async ('), box.indexOf('const attachDropped = '))
  // Counted from the press itself, before anything is waited for, and until the files are in or turned out not to come.
  assert.match(attach, /=> \{\s+adding\.current\+\+\s+try \{/)
  assert.match(attach, /\} finally \{\s+adding\.current--\s+\}/)
  assert.equal(attach.split('adding.current').length - 1, 2)
  // Drawn at once: a press right after goes by what the box holds then. And no files that were read come into the box another way.
  assert.match(attach, /if \(more\.length\) flushSync\(\(\) => setFiles\(\(now\) => \[\.\.\.now, \.\.\.more\]\.slice\(0, MAX_ATTACHMENTS\)\)\)/)
  assert.equal(box.split('...more]').length - 1, 1)
  // Pasted, dropped and picked files all come by it.
  assert.match(box, /onAddFiles=\{\(\) => void attach\(api\.pickAttachments\(\)\)\}/)
  assert.equal(box.split('void attachDropped(droppedFiles(').length - 1, 2)
  // Sent meanwhile: not sent, and said why; the words and the files stay in the box.
  const submit = box.slice(box.indexOf('const submit = (): void => {'), box.indexOf('const onKeyDown = '))
  assert.match(submit, /if \(blocked\) return\s+(?:\/\/[^\n]*\s+)*if \(adding\.current > 0\) \{\s+notify\(\(\) => \(\{ kind: 'warning', key: ADDING, title: ui\('还没有发送'\), text: ui\('文件还没添加好，等它们出现在输入框里再发送。'\) \}\)\)\s+return\s+\}\s+if \(!text && files\.length === 0\) return/)
  for (const after of ['onSend(', 'onInterject(', "setDraft('')", 'setFiles([])']) assert.ok(submit.indexOf('adding.current > 0') < submit.indexOf(after), after)
  for (const [simplified, traditional, english] of [
    ['还没有发送', '還沒有傳送', 'Not sent yet'],
    ['文件还没添加好，等它们出现在输入框里再发送。', '檔案還沒新增好，等它們出現在輸入框裡再傳送。', 'Your files are still being added. Send once they appear in the message box.']
  ]) {
    assert.equal(uiCopy['zh-Hant'].get(simplified), traditional)
    assert.equal(uiCopy.en.get(simplified), english)
  }
})

// ---- the strip, and the files of what comes back

test('the strip above the box has a height of its own, less in a low window, and scrolls to what was sent last', () => {
  const css = lines('renderer/src/styles.css')
  const strip = css.slice(css.indexOf('\n.waiting {'), css.indexOf('\n.waiting-head {'))
  assert.match(strip, /max-height: clamp\(58px, calc\(45vh - 171px\), 176px\);/)
  assert.match(strip, /overflow-y: auto;/)
  assert.match(strip, /flex-shrink: 0;/)
  const head = css.slice(css.indexOf('\n.waiting-head {'), css.indexOf('\n.waiting-head {') + 520)
  assert.match(head, /position: sticky;\s+top: 0;\s+z-index: 1;\s+background: var\(--panel\);/)
  const view = lines('renderer/src/Waiting.tsx')
  assert.match(view, /const count = waiting\.length \+ kept\.length\s+useEffect\(\(\) => \{\s+if \(box\.current\) box\.current\.scrollTop = box\.current\.scrollHeight\s+\}, \[count\]\)\s+if \(count === 0\) return null/)
  assert.match(view, /<div className="waiting" role="group" aria-label=\{ui\('等着交给模型的话'\)\} ref=\{box\}>/)
})

test('a message is not taken back where its files do not fit the box, and files that do not fit are named', () => {
  const box = lines('renderer/src/Composer.tsx')
  assert.match(box, /const roomFor = \(more: number\): boolean => \{\s+if \(files\.length \+ more <= MAX_ATTACHMENTS\) return true\s+notify\(/)
  // One that waits, by the number of files the page was told of; all that was left, by the files it holds.
  assert.match(box, /onWithdraw=\{\(message\) => \{\s+if \(roomFor\(message\.files\?\.length \?\? 0\)\) onWithdraw\(message\.id\)\s+\}\}/)
  assert.match(box, /onBackLeft=\{\(message\) => \{\s+if \(roomFor\(filesIn\(message \? \[message\] : \(left\?\.messages \?\? \[\]\)\)\)\) onBackLeft\(message\?\.id\)\s+\}\}/)
  // Too many for an empty box: they are told what can be done, and not to empty the box first.
  assert.match(box, /more > MAX_ATTACHMENTS\s+\? ui\('这些话一共带着 \{0\} 个文件，[^']*', more, MAX_ATTACHMENTS\)\s+: ui\('一条消息最多带 \{0\} 个文件。输入框里已经有/)
  // What comes back by itself and does not fit is named, never dropped in silence.
  assert.match(box, /const next = filesWith\(now, back, MAX_ATTACHMENTS\)\s+lost = next\.lost\s+return next\.files/)
  assert.match(box, /if \(lost\.length\) \{\s+const names = lost\.map\(\(one\) => one\.name\)\.join\('、'\)\s+notify\(/)
  const page = lines('renderer/src/App.tsx')
  const said: [string, string, string][] = [
    ['没有收回', '沒有收回', 'Not taken back'],
    [
      '一条消息最多带 {0} 个文件。输入框里已经有 {1} 个，要收回的还带着 {2} 个，放不下。先把输入框里的发出去，或者去掉几个文件，再收回。',
      '一條訊息最多帶 {0} 個檔案。輸入框裡已經有 {1} 個，要收回的還帶著 {2} 個，放不下。先把輸入框裡的傳送出去，或者移除幾個檔案，再收回。',
      'A message can include up to {0} files. The message box already holds {1}, and what you are taking back brings {2} more. Send what is in the box, or remove some files, then take it back.'
    ],
    ['有 {0} 个文件放不下', '有 {0} 個檔案放不下', '{0} files did not fit'],
    ['有一个文件放不下', '有一個檔案放不下', 'One file did not fit'],
    ['一条消息最多带 {0} 个文件。没有留在输入框里的：{1}', '一條訊息最多帶 {0} 個檔案。沒有留在輸入框裡的：{1}', 'A message can include up to {0} files. Not kept in the message box: {1}'],
    ['这个对话正在工作。', '這個對話正在工作。', 'This conversation is at work.']
  ]
  for (const [simplified, traditional, english] of said) {
    assert.equal(uiCopy['zh-CN'].get(simplified), simplified)
    assert.equal(uiCopy['zh-Hant'].get(simplified), traditional)
    assert.equal(uiCopy.en.get(simplified), english)
    assert.ok(box.includes(`ui('${simplified}'`) || page.includes(`ui('${simplified}'`), simplified)
  }
})

test('the tip of what waits says when it goes by itself and when it stays, the same in the three languages', () => {
  const simplified =
    '模型正在工作。这些话排在这里，等它做完手上这一步（正在跑的工具调用结束）就一起交给它，它会接着往下做。这一轮自己正常结束、你正看着这个对话时还没交出去的，会在结束后当作新消息发出；按了停止或出错时就留在这里，由你决定发不发。中途换了模型的话，这些话不会交给正在工作的模型，而是等这一轮结束后发给新选的模型。想让它马上看到，点“立即发送”。'
  const traditional = uiCopy['zh-Hant'].get(simplified) ?? ''
  const english = uiCopy.en.get(simplified) ?? ''
  assert.equal(uiCopy['zh-CN'].get(simplified), simplified)
  // By itself: only after an end by itself, while the person is looking at the conversation.
  assert.match(simplified, /这一轮自己正常结束、你正看着这个对话时还没交出去的，会在结束后当作新消息发出；/)
  assert.match(traditional, /這一輪自己正常結束、你正看著這個對話時還沒交出去的，會在結束後當作新訊息傳送；/)
  assert.match(english, /What has not reached it when the turn ends by itself, while you are looking at this conversation, is sent as a new message right after;/)
  // After a stop or an error: it stays, and the person decides.
  assert.match(simplified, /按了停止或出错时就留在这里，由你决定发不发。/)
  assert.match(traditional, /按了停止或出錯時就留在這裡，由你決定要不要傳送。/)
  assert.match(english, /after a stop or an error it stays here, and you decide whether to send it\./)
  // The strip says it by this text, and the sentence it had before is gone from the three.
  assert.ok(lines('renderer/src/Waiting.tsx').includes(simplified))
  const copy = lines('shared/ui-copy/chat.ts')
  for (const old of ['这一轮结束时还没交出去的，会在结束后当作新消息发出。', '這一輪結束時還沒交出去的，會在結束後當作新訊息傳送。', 'What has not reached it when the turn ends is sent as a new message right after.']) {
    assert.equal(copy.includes(old), false, old)
  }
})

// What comes back into the box. A random walk of the tester's lost a word twice: the page kept one
// place for "the last message that came back", and the box put it in a moment later.

test('what comes back into the box goes in front of what is there, each in its turn, and files that find no room are named', () => {
  const file = (name: string): Attachment => ({ kind: 'text', name, text: name })
  const back = (text: string, files: string[] = [], skill?: string) => ({ text, attachments: files.map(file), ...(skill ? { skill } : {}) })
  // Each in front of what the box holds by then: the one that came back last stands first.
  assert.equal(draftWith('', [back('first')]), 'first')
  assert.equal(draftWith('typed since', [back('first')]), 'first\ntyped since')
  assert.equal(draftWith('typed since', [back('first'), back('second')]), 'second\nfirst\ntyped since')
  // The same as one after the other, whatever is typed in between: nothing depends on their coming together.
  assert.equal(draftWith(draftWith('typed', [back('first')]), [back('second')]), draftWith('typed', [back('first'), back('second')]))
  // One of files alone adds no empty line.
  assert.equal(draftWith('typed', [back('', ['a.txt'])]), 'typed')
  assert.equal(draftWith('', []), '')
  // The skill picked in the box stays; else the first that comes with one.
  assert.equal(pickedWith('mine', [back('x', [], 'theirs')]), 'mine')
  assert.equal(pickedWith(null, [back('x'), back('y', [], 'second'), back('z', [], 'third')]), 'second')
  assert.equal(pickedWith(null, [back('x')]), null)
  // Files: those of what comes back stand first, and what finds no room is told, each once.
  const names = (list: Attachment[]): string[] => list.map((one) => one.name)
  const fits = filesWith([file('old')], [back('x', ['a', 'b'])], 10)
  assert.deepEqual([names(fits.files), names(fits.lost)], [['a', 'b', 'old'], []])
  const over = filesWith([file('old1'), file('old2')], [back('x', ['a', 'b'])], 3)
  assert.deepEqual([names(over.files), names(over.lost)], [['a', 'b', 'old1'], ['old2']])
  const two = filesWith([file('old')], [back('x', ['a', 'b']), back('y', ['c', 'd'])], 3)
  assert.deepEqual([names(two.files), names(two.lost)], [['c', 'd', 'a'], ['b', 'old']])
  // Every file is in the box or told, none twice and none gone.
  for (const max of [0, 1, 2, 5, 10]) {
    const all = filesWith([file('o1'), file('o2')], [back('x', ['a', 'b', 'c']), back('y', []), back('z', ['d'])], max)
    assert.deepEqual([...names(all.files), ...names(all.lost)].sort(), ['a', 'b', 'c', 'd', 'o1', 'o2'], String(max))
    assert.equal(all.files.length, Math.min(max, 6), String(max))
  }
  // What it is given is not changed.
  const held = [file('old')]
  filesWith(held, [back('x', ['a'])], 1)
  assert.deepEqual(names(held), ['old'])
})

test('the page keeps a list of what goes back into the box: one that comes back takes the place of none', () => {
  const page = lines('renderer/src/App.tsx')
  assert.match(page, /const \[returned, setReturnedAll\] = useState<readonly Returned\[\]>\(\[\]\)/)
  // Added to what is on its way, from what the list holds just then: two in the same moment are both there.
  assert.match(page, /const setReturned = useCallback\(\(message: Returned\): void => setReturnedAll\(\(now\) => \[\.\.\.now, message\]\), \[\]\)/)
  // Taken from it by what the box took in, not by a number, and not by emptying it: others can have come back since.
  assert.match(page, /const returnedTaken = useCallback\(\(taken: readonly Returned\[\]\): void => setReturnedAll\(\(now\) => now\.filter\(\(one\) => !taken\.includes\(one\)\)\), \[\]\)/)
  assert.match(page, /returned=\{returned\}\s+onReturnedTaken=\{returnedTaken\}/)
  // Nothing else writes the list: no place sets it to one message or to none.
  assert.equal(page.split('setReturnedAll(').length - 1, 2)
  assert.doesNotMatch(page, /setReturned\(null\)/)
})

test('the box takes in what came back once each, in one step that is drawn at once, from what it holds just then', () => {
  const box = lines('renderer/src/Composer.tsx')
  assert.match(box, /import \{ flushSync \} from 'react-dom'/)
  const at = box.indexOf('const inBox = useRef(new WeakSet<Returned>())')
  assert.ok(at > 0)
  const taking = box.slice(at, box.indexOf('}, [returned])', at))
  // Each once: those the box has taken up are known by what they are, before anything is put in.
  assert.match(taking, /const back = returned\.filter\(\(one\) => !inBox\.current\.has\(one\)\)\s+if \(back\.length === 0\) return\s+for \(const one of back\) inBox\.current\.add\(one\)\s+queueMicrotask\(\(\) => \{/)
  // Drawn at once, and each state from what it is just then, never from what was last drawn: a
  // key pressed or a message sent a moment later finds the words in the box.
  assert.match(taking, /flushSync\(\(\) => \{\s+setDraft\(\(now\) => draftWith\(now, back\)\)\s+setPicked\(\(now\) => pickedWith\(now, back\)\)\s+setFiles\(\(now\) => \{/)
  assert.doesNotMatch(taking, /setDraft\((?!\(now\) => draftWith\(now, back\)\))/)
  assert.doesNotMatch(taking, /setFiles\((?!\(now\) => \{)/)
  // Told to the page only once they are in the box, by what they are.
  assert.ok(taking.indexOf('onReturnedTaken(back)') > taking.indexOf('flushSync('))
  // With no box they stay on their way, and are not counted as taken.
  assert.match(taking, /if \(!here\.current\) \{\s+for \(const one of back\) inBox\.current\.delete\(one\)\s+return\s+\}/)
  // The box sets its text from a key and empties itself on sending, in no other place from what came back.
  assert.equal(box.split('draftWith(').length - 1, 1)
  assert.equal(box.split('returned.').length - 1, 1, 'the list is read in one place')
})

test('a stop takes 立即发送 back at once, while the request is still under way: from that moment nothing can be cut short for what waits', async () => {
  const model = await slowModel([[thought('Thinking.'), HOLD]])
  const stop = new AbortController()
  const said = new Interjections()
  said.add('too late', [], 1, 'a')
  const { log, options, press } = await nowTrial(model.baseURL, said, { signal: stop.signal })
  let afterStop: { last: string | undefined; pressed: boolean } | undefined
  const offers = (): string[] => log.filter((one) => one === 'can be cut' || one === 'cannot be cut')
  onFirst(options, 'reasoning_delta', () => {
    assert.equal(offers().at(-1), 'can be cut')
    stop.abort()
    // Taken back in the same moment as the stop, before the turn has ended.
    afterStop = { last: offers().at(-1), pressed: press() }
  })
  await runTurn(options)
  await model.whenCut(0)
  await model.close()
  assert.deepEqual(afterStop, { last: 'cannot be cut', pressed: false })
  assert.equal(log.includes('asked'), false)
  assert.deepEqual(said.drain().map((message) => message.text), ['too late'])
})

test('a search told more of after a message sent meanwhile is the same search: one row, on the page as it goes and when the conversation is read again', () => {
  const searched = { id: 'g1', kind: 'search' as const, query: 'starbench', state: 'done' as const }
  const withPages = { ...searched, pages: [{ title: 'A page', url: 'https://example.com/a' }] }
  // On the page, as it goes: the search, the message sent meanwhile, then the same search with its pages.
  let items = itemsReducer([], { type: 'event', event: { type: 'web_activity', activity: searched } } as never)
  items = itemsReducer(items, { type: 'event', event: { type: 'interjected', message: { role: 'user', content: 'and in English', at: 2, interjected: true } } })
  items = itemsReducer(items, { type: 'event', event: { type: 'web_activity', activity: withPages } } as never)
  assert.deepEqual(items.filter((item) => item.kind === 'web').length, 1)
  assert.deepEqual(items.find((item) => item.kind === 'web'), { kind: 'web', activity: withPages })
  // Read again from its file: the same.
  const kept = [
    { role: 'user', content: 'look it up', at: 1 },
    { role: 'assistant', content: '', web: [searched] },
    { role: 'user', content: 'and in English', at: 2, interjected: true },
    { role: 'assistant', content: 'Done.', web: [withPages] }
  ] as unknown as StoredMessage[]
  const read = itemsFromMessages(kept)
  assert.equal(read.filter((item) => item.kind === 'web').length, 1)
  assert.deepEqual(read.find((item) => item.kind === 'web'), { kind: 'web', activity: withPages })
  // A message that begins a turn is still where a turn begins: a search of the same id after it is another row.
  const next = itemsFromMessages([...kept, { role: 'user', content: 'again', at: 3 }, { role: 'assistant', content: '', web: [searched] }] as unknown as StoredMessage[])
  assert.equal(next.filter((item) => item.kind === 'web').length, 2)
})

test('a message sent meanwhile into a plain chat is marked plain as well, on the page as it goes and when read again; the main process marks it so', () => {
  const plainSaid = { role: 'user' as const, content: 'in English please', at: 2, interjected: true as const, plain: true as const }
  const shown = itemsReducer([], { type: 'event', event: { type: 'interjected', message: plainSaid } })
  assert.deepEqual(shown, [{ kind: 'user', text: 'in English please', at: 2, plain: true, interjected: true }])
  assert.deepEqual(itemsFromMessages([plainSaid]), [{ kind: 'user', text: 'in English please', skill: undefined, at: 2, plain: true, interjected: true }])
  // Not a plain chat: no such mark.
  const notPlain = itemsReducer([], { type: 'event', event: { type: 'interjected', message: { role: 'user', content: 'x', at: 2, interjected: true } } })
  assert.deepEqual(notPlain, [{ kind: 'user', text: 'x', at: 2, interjected: true }])
  const main = readFileSync('src/main/index.ts', 'utf8').replace(/\r\n/g, '\n')
  assert.match(main, /const taken = run\.said\.take\(Date\.now\(\)\)\s+if \(!taken\) return undefined\s+\/\/ [^\n]*\n\s+const said = plain \? \{ \.\.\.taken, plain: true as const \} : taken\s+current\.messages\.push\(said\)/)
})

test('a whole workspace deleted: the page lets go of what it showed of the conversations deleted with it, and so of the notice of words left unsent in one', () => {
  const main = readFileSync('src/main/index.ts', 'utf8').replace(/\r\n/g, '\n')
  assert.ok(main.includes("const removed = { kind: 'removed' as const, left: [...left.values()], ids: going.map((s) => s.id) }"))
  const app = readFileSync('src/renderer/src/App.tsx', 'utf8').replace(/\r\n/g, '\n')
  const remove = app.slice(app.indexOf('const removeWorkspace = async'), app.indexOf('const pickWorkspace = async'))
  assert.match(remove, /for \(const id of done\.ids\) dispatchViews\(\{ type: 'dropped', key: id \}\)/)
  // Dropped so, a view that held words left unsent is gone (the reducer's tests above), and with it the notice that names it.
  const left = app.slice(app.indexOf('const toldLeft = useRef'), app.indexOf('const toldLeft = useRef') + 2400)
  assert.match(left, /toasts\.dismissKey\(`left:\$\{id\}`\)/)
})

test('the mark of a message sent meanwhile says it was added to the conversation and is read with the next request, not that the model saw it in that turn', () => {
  const key = '这条是在模型工作途中发的，已经加进对话：模型的下一次请求就会读到它。'
  const app = readFileSync('src/renderer/src/App.tsx', 'utf8')
  assert.ok(app.includes(`ui('${key}')`))
  for (const id of ['zh-CN', 'zh-Hant', 'en'] as const) {
    const said = uiCopy[id].get(key) ?? ''
    assert.match(said, /下一次请求|下一次請求|next request/, id)
    assert.doesNotMatch(said, /这一轮里就看到了|這一輪裡就看到了|within the same turn/, id)
  }
})
