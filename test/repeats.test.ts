// A model that asks for the same thing again and again within one turn (GitHub issue #8): it is told
// so with the third answer, and at the sixth the turn ends. And what is no going round: reading a
// file again after a change, running the tests again, waiting for a server. No real model is asked
// here: a stand-in on this computer plays one.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { after, test } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { Repeats, STOPPED_AT, TOLD_FROM, repeatedNote, stuckText as told, withNote } from '../src/main/repeats.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { VIEW_ONLY_RESULT } from '../src/shared/permissions.ts'
import { estimateTokens } from '../src/shared/stats.ts'
import type { AgentEvent, StoredMessage, ToolCall } from '../src/shared/types.ts'
import { selectUiLanguage } from '../src/shared/ui-text.ts'
import { tempFolder } from './temp-folders.ts'

const asks = (name: string, args: object | string): ToolCall => ({ id: 'c', name, arguments: typeof args === 'string' ? args : JSON.stringify(args) })
const read = (file: string, more: object = {}): ToolCall => asks('read_file', { path: file, ...more })
const edit = (oldString: string, file = 'a.rs'): ToolCall => asks('edit_file', { path: file, old_string: oldString, new_string: 'new' })
const NOT_FOUND = 'Error: old_string was not found in the file'
const REPLACED = 'Replaced 1 occurrence in a.rs'

/** A call with its answer, and what the file says that it wrote. */
type Step = [ToolCall, string, string?]

/** Goes through one call a step, and says how often each had been asked by then, and at which step the turn would have ended. */
function play(steps: Step[], repeats = new Repeats()): { times: number[]; stops?: number } {
  const times: number[] = []
  for (const [step, [call, answer, now]] of steps.entries()) {
    times.push(repeats.add(step, call, answer, {}, now).times)
    if (repeats.stuck()) return { times, stops: step }
  }
  return { times }
}
const round = <T extends Step>(steps: T[], times: number): T[] => Array.from({ length: times }, () => steps).flat()

test('the same call with the same answer is counted, however its arguments were written down', () => {
  const one = asks('read_file', '{"path":"a.rs","offset":1,"limit":1}')
  const other = asks('read_file', '{ "limit": 1, "offset": 1,  "path": "a.rs" }')
  const same: [ToolCall, string][] = [[one, '1\tx'], [other, '1\tx'], [one, '1\tx'], [other, '1\tx'], [one, '1\tx'], [other, '1\tx'], [one, '1\tx']]
  assert.deepEqual(play(same), { times: [1, 2, 3, 4, 5, 6], stops: STOPPED_AT - 1 })
  // Arguments that are no JSON are the same where they are the same text.
  assert.deepEqual(play(round([[asks('read_file', '{"path":'), 'Error: bad arguments']], 7)).stops, 5)
  assert.deepEqual(play([[asks('read_file', '{"path":'), 'Error'], [asks('read_file', '{"path": '), 'Error']]).times, [1, 1])
})

test('another part of a file, another file or another answer is no repeat', () => {
  assert.deepEqual(play(Array.from({ length: 20 }, (_, i): [ToolCall, string] => [read('a.rs', { offset: i + 1, limit: 1 }), `${i + 1}\tx`])), { times: Array(20).fill(1) })
  // A log that grows: the same call, and more to read each time.
  assert.deepEqual(play(Array.from({ length: 20 }, (_, i): [ToolCall, string] => [read('log.txt'), `${'1\tx\n'.repeat(i + 1)}[EOF]`])), { times: Array(20).fill(1) })
  // Longer by a few lines each time, and read as far as before.
  assert.deepEqual(play(Array.from({ length: 20 }, (_, i): [ToolCall, string] => [read('log.txt'), `1\tx\n[Lines 1-1 of ${i + 5}. Continue read_file with offset=2.]`])), { times: Array(20).fill(1) })
})

test('two reads that take turns are each counted, and something new in between gives them a new start', () => {
  const turns: [ToolCall, string][] = [[read('a.rs'), 'A'], [read('b.rs'), 'B']]
  assert.deepEqual(play(round(turns, 9)), { times: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6], stops: 10 })
  // Five files read, and read once more before they are changed, is how work is done.
  const five = ['a', 'b', 'c', 'd', 'e'].map((name): [ToolCall, string] => [read(name), name])
  assert.equal(play(round(five, 2)).stops, undefined)
  // Something new every few steps: the model is told, and goes on.
  const withNews = Array.from({ length: 30 }, (_, i): [ToolCall, string] => (i % 4 === 3 ? [read(`new-${i}.rs`), 'N'] : [read('a.rs'), 'A']))
  const played = play(withNews)
  assert.equal(played.stops, undefined)
  assert.ok(Math.max(...played.times) > TOLD_FROM)
})

test('a part of a long file that was cut elsewhere, for the room there was, is the same answer', () => {
  const lines = Array.from({ length: 40 }, (_, i) => `${i + 1}\tline ${i + 1}`)
  const part = (to: number, of = 400): string => `${lines.slice(0, to).join('\n')}\n[Lines 1-${to} of ${of}. Continue read_file with offset=${to + 1}.]`
  assert.deepEqual(play([30, 28, 29, 27, 31, 26].map((to): [ToolCall, string] => [read('a.rs'), part(to)])), { times: [1, 2, 3, 4, 5, 6], stops: 5 })
  assert.deepEqual(play([[read('a.rs'), part(30)], [read('a.rs'), part(28, 401)]]).times, [1, 1], 'the file has another line since')
  assert.deepEqual(play([[read('a.rs'), part(30)], [read('a.rs'), part(28).replace('line 3', 'LINE 3')]]).times, [1, 1], 'a line of it reads otherwise')
  const long = (shown: number): string => `1\t${'y'.repeat(shown)}\n[Line 1 of 1 is partial: ${shown} of 90000 characters shown. Use another tool for the rest of this line.]`
  assert.deepEqual(play([[read('min.js'), long(3000)], [read('min.js'), long(2900)]]).times, [1, 2])
})

test('once a file was written, what was read or run before may be asked for again', () => {
  // The same tests after each of eight changes, failing the same way each time, and the same file read again.
  const work = Array.from({ length: 8 }, (_, i): [ToolCall, string][] => [
    [edit(`part ${i}`), REPLACED],
    [read('a.rs'), 'A'],
    [asks('run_command', { command: 'cargo test' }), '1 failed\n[exit code 101]']
  ]).flat()
  assert.deepEqual(play(work), { times: Array(24).fill(1) })
  // A new file counts as well.
  assert.deepEqual(play([[read('a.rs'), 'A'], [read('a.rs'), 'A'], [asks('write_file', { path: 'n.rs', content: '' }), 'Wrote 0 characters to n.rs'], [read('a.rs'), 'A']]).times, [1, 2, 1, 1])
  // A write that did not happen changes nothing.
  assert.deepEqual(play([[read('a.rs'), 'A'], [read('a.rs'), 'A'], [edit('x'), NOT_FOUND], [read('a.rs'), 'A']]).times, [1, 2, 1, 3])
})

test('an edit that fails the same way is counted through whatever is read or run, until a file was written', () => {
  assert.deepEqual(play(round([[edit('gone'), NOT_FOUND]], 9)), { times: [1, 2, 3, 4, 5, 6], stops: 5 })
  // Between them other parts of the file are read, or a check is run that says something else each time.
  const between = Array.from({ length: 9 }, (_, i): [ToolCall, string][] => [
    [edit('gone'), NOT_FOUND],
    i % 2 ? [read('a.rs', { offset: i }), String(i)] : [asks('run_command', { command: 'cargo check' }), `finished in 0.${i}s\n[exit code 0]`]
  ]).flat()
  assert.equal(play(between).stops, 10)
  // An edit that went well: the one that failed may fit now, and has a new start. It is still told how often it failed.
  const other = Array.from({ length: 9 }, (_, i): [ToolCall, string][] => [[edit('gone'), NOT_FOUND], [edit(`part ${i}`), REPLACED]]).flat()
  const played = play(other)
  assert.equal(played.stops, undefined)
  assert.deepEqual(played.times.filter((_, i) => i % 2 === 0), [1, 2, 3, 4, 5, 6, 7, 8, 9])
})

/** A change, and the one that takes it back. */
const THERE_AND_BACK: Step[] = [
  [asks('edit_file', { path: 'a.rs', old_string: 'a', new_string: 'b' }), REPLACED, 'b'],
  [asks('edit_file', { path: 'a.rs', old_string: 'b', new_string: 'a' }), REPLACED, 'a']
]
/** A change that adds a line above a mark, for the nth time. */
const ADDS = asks('edit_file', { path: 'b.rs', old_string: '// next', new_string: 'x\n// next' })
const added = (n: number): Step => [ADDS, 'Replaced 1 occurrence in b.rs', `${'x\n'.repeat(n)}// next`]

test('a change made and taken back over and over is going round as well', () => {
  assert.deepEqual(play(round(THERE_AND_BACK, 9)), { times: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6], stops: 10 })
  // The same text written to a file over and over.
  assert.deepEqual(play(round<Step>([[asks('write_file', { path: 'a.rs', content: 'x' }), 'Wrote 1 characters to a.rs', 'x']], 9)), { times: [1, 2, 3, 4, 5, 6], stops: 5 })
  // And over a longer way: three lines added, the file put back, and all of it once more.
  const back: Step = [asks('write_file', { path: 'b.rs', content: '// next' }), 'Wrote 7 characters to b.rs', '// next']
  assert.deepEqual(play(round([added(1), added(2), added(3), back], 9)), { times: [1, 2, 3, 1, 4, 5, 6, 2, 7, 8], stops: 9 })
})

test('the same change that leaves something new in the file each time is counted, and ends no turn', () => {
  const often = Array.from({ length: 49 }, (_, i) => i + 1)
  assert.deepEqual(play(often.map(added)), { times: often })
  // It is something new for the rest as well: a change made and taken back beside it is no going round.
  assert.equal(play(often.flatMap((n) => [...THERE_AND_BACK, added(n)])).stops, undefined)
  // But not for an edit that fails: that has a new start as after any other change, and is told how often it failed.
  const failing = play(often.slice(0, 9).flatMap((n): Step[] => [[edit('gone'), NOT_FOUND], added(n)]))
  assert.deepEqual([failing.stops, failing.times.at(-2)], [undefined, 9])
  // Each one went in, also where one reply made several of them. The same text written twice in one reply was written once.
  const repeats = new Repeats()
  const [, answer] = added(1)
  assert.deepEqual([1, 2, 3].map((n) => repeats.add(0, ADDS, answer, {}, added(n)[2])), [{ times: 1, anew: false }, { times: 2, anew: true }, { times: 3, anew: true }])
  assert.deepEqual(repeats.add(0, ADDS, answer, {}, added(3)[2]), { times: 3, anew: false })
  assert.deepEqual(repeats.add(1, ADDS, answer, {}, added(4)[2]), { times: 4, anew: true })
})

test('commands and the tools of others are counted, end no turn, and give the reads between them a new start', () => {
  for (const name of ['run_command', 'mcp__server__state', 'some_plugin', 'recall', 'worktree_status']) {
    const played = play(round([[asks(name, { command: 'curl localhost:3000' }), 'not yet\n[exit code 7]']], 49))
    assert.equal(played.stops, undefined, name)
    assert.equal(played.times.at(-1), 49, name)
  }
  // Waiting for a file that another program is to write.
  const waiting = round([[asks('run_command', { command: 'Start-Sleep 5' }), '[exit code 0]'], [read('result.txt'), 'Error: ENOENT']], 20)
  assert.equal(play(waiting).stops, undefined)
})

test('an answer longer than any of the app itself is not kept, and counts as something new', () => {
  const long = (length: number): [ToolCall, string] => [asks('mcp__server__state', {}), `Error: ${'x'.repeat(length - 7)}`]
  assert.deepEqual(play(round([long(100_000)], 4)).times, [1, 2, 3, 4])
  assert.deepEqual(play(round([long(100_001)], 4)).times, [1, 1, 1, 1])
  assert.equal(play(round([[read('a.rs'), 'A'], long(100_001)], 9)).stops, undefined)
})

test('what is asked for twice in one reply was asked for once', () => {
  const repeats = new Repeats()
  for (let i = 0; i < 9; i++) assert.equal(repeats.add(0, read('a.rs'), 'A', {}).times, 1)
  assert.equal(repeats.stuck(), undefined)
  assert.equal(repeats.add(1, read('a.rs'), 'A', {}).times, 2)
  assert.equal(repeats.add(1, read('a.rs'), 'A', {}).times, 2)
})

test('what the model is no longer sent, and what stood before the person said something, is not held against it', () => {
  const repeats = new Repeats()
  const [first, second, other] = [{}, {}, {}]
  repeats.add(0, read('a.rs'), 'A', first)
  repeats.add(1, read('a.rs'), 'A', second)
  repeats.add(2, read('b.rs'), 'B', other)
  // The first answer is gone, the second is the one the model still sees.
  repeats.keepSent(new Set([second]))
  assert.equal(repeats.add(3, read('a.rs'), 'A', {}).times, 3)
  assert.equal(repeats.add(4, read('b.rs'), 'B', {}).times, 1)
  repeats.clear()
  assert.equal(repeats.add(5, read('a.rs'), 'A', {}).times, 1)
})

test('the note goes under an answer, and above the line by which the model and the page know how it ended', () => {
  const note = '[Repeated: …]'
  assert.equal(withNote('hi\n[exit code 0]', note), `hi\n${note}\n[exit code 0]`)
  assert.equal(withNote('[exit code 0]', note), `${note}\n[exit code 0]`)
  assert.equal(withNote('hi\r\n[Timed out after 120s]', note), `hi\r\n${note}\n[Timed out after 120s]`)
  assert.equal(withNote('hi\n[Cancelled by user]', note), `hi\n${note}\n[Cancelled by user]`)
  assert.equal(withNote('1\tx\n[EOF]', note), `1\tx\n${note}\n[EOF]`)
  assert.equal(withNote(NOT_FOUND, note), `${NOT_FOUND}\n${note}`)
  assert.equal(withNote('', note), `\n${note}`)
  // Cut to fit: that line does not begin with a bracket, and the note stands under it.
  assert.equal(withNote('x\n… [cut here to fit]', note), `x\n… [cut here to fit]\n${note}`)
})

test('the note says what to do instead: read the part again for an edit, something else for the rest', () => {
  assert.match(repeatedNote(edit('x'), NOT_FOUND, 3), /^\[Repeated: this same change to the file has now failed 3 times in this turn, .*copy old_string from it exactly.*the turn is stopped\.\]$/)
  // Another reason has another way out, and the tool has said which.
  for (const [call, answer] of [[asks('write_file', { path: 'a', content: '' }), 'Error: EBUSY'], [edit('x'), 'Error: old_string matches 3 places; add more context or set replace_all']] as const) {
    assert.match(repeatedNote(call, answer, 4), /failed 4 times .*Go by the reason given above/)
    assert.doesNotMatch(repeatedNote(call, answer, 4), /copy old_string/)
  }
  assert.match(repeatedNote(edit('x'), REPLACED, 3), /^\[Repeated: this same call has now given this same answer 3 times in this turn\. .*the turn is stopped\.\]$/)
  assert.match(repeatedNote(read('a.rs'), 'A', 5), /5 times .*Making it again brings nothing new.*the turn is stopped\.\]$/)
  // A command never ends the turn, and is not said to.
  const command = repeatedNote(asks('run_command', { command: 'curl localhost' }), 'x\n[exit code 7]', 3)
  assert.match(command, /3 times .*Unless you are waiting for something to change/)
  assert.doesNotMatch(command, /stopped/)
  // Neither does a change that leaves something new each time. That it brings nothing new would not be true of it.
  const adds = repeatedNote(ADDS, REPLACED, 3, true)
  assert.match(adds, /^\[Repeated: this same change has now been made 3 times in this turn, and went into the file each time\. .*take out what is too much\.\]$/)
  assert.doesNotMatch(adds, /stopped|nothing new/)
  for (const note of [repeatedNote(edit('x'), NOT_FOUND, 3), command, adds]) assert.doesNotMatch(note, /\n/)
})

test('the person is told what it was, by the name it has on the page, with the file where that reads as it is', (t) => {
  t.after(() => selectUiLanguage('zh-CN'))
  const stuckText = (stuck: { call: ToolCall; times: number; answer?: string }): string => told({ answer: 'A', ...stuck })
  assert.equal(stuckText({ call: edit('x', 'src/a.rs'), times: 6 }), '“编辑文件”（src/a.rs）重复了 6 次，每次结果都一样，已停止。可以告诉模型换个做法，或者让它继续。')
  // What a failed call failed with is said as well, its first line, where that reads as it is.
  assert.match(stuckText({ call: edit('x'), times: 6, answer: NOT_FOUND }), /或者让它继续。\n最后的错误：old_string was not found in the file$/)
  assert.match(stuckText({ call: read('x'), times: 6, answer: "Error: ENOENT: no such file\nsecond line" }), /\n最后的错误：ENOENT: no such file$/)
  assert.match(stuckText({ call: read('x'), times: 6, answer: `Error: ${'x'.repeat(300)}` }), /\n最后的错误：x{300}$/)
  assert.match(stuckText({ call: read('x'), times: 6, answer: `Error: ${'x'.repeat(301)}` }), /\n最后的错误：x{299}…$/, 'a long one is cut')
  assert.match(stuckText({ call: read('x'), times: 6, answer: `Error: ${'x'.repeat(298)}${'😀'.repeat(9)}` }), /\n最后的错误：x{298}…$/, 'and not in the middle of a character')
  for (const answer of ['no Error: here', `Error: a${String.fromCharCode(0x202e)}b`, 'Error: ', '']) assert.doesNotMatch(stuckText({ call: read('x'), times: 6, answer }), /最后的错误/, answer.slice(0, 20))
  assert.match(stuckText({ call: asks('search', { path: 'src', pattern: 'fn main' }), times: 6 }), /^“搜索”（fn main）重复了 6 次/)
  assert.match(stuckText({ call: asks('list_dir', {}), times: 7 }), /^“列出目录”重复了 7 次/)
  for (const hidden of [`a${String.fromCharCode(0x202e)}sr.txt`, 'a\nb', 'x'.repeat(201), ' ']) assert.match(stuckText({ call: read(hidden), times: 6 }), /^“读取文件”重复了 6 次/)
  assert.match(stuckText({ call: asks('write_file', 'no json'), times: 6 }), /^“写入文件”重复了 6 次/)
  selectUiLanguage('zh-Hant')
  assert.equal(stuckText({ call: edit('x', 'a.rs'), times: 6, answer: 'Error: EBUSY' }), '「編輯檔案」（a.rs）重複了 6 次，每次結果都一樣，已停止。可以告訴模型換個做法，或者讓它繼續。\n最後的錯誤：EBUSY')
  selectUiLanguage('en')
  assert.equal(stuckText({ call: edit('x', 'a.rs'), times: 6, answer: 'Error: EBUSY' }), 'Stopped: “Edit file” (a.rs) was repeated 6 times with the same result each time. You can tell the model to try something else, or let it go on.\nLast error: EBUSY')
})

// From here on whole turns, with the app's own tools and a stand-in for the model.

type Said = { name: string; args: object }[] | string
interface Sent {
  messages: { role: string; content: string }[]
}
const chunk = (delta: object): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] })}\n\n`

const servers: http.Server[] = []
after(() => {
  for (const server of servers) {
    server.closeAllConnections()
    server.close()
  }
})

/** A model that says what `says` gives for its nth request, counted from 1: calls, or words. */
async function standIn(says: (nth: number) => Said): Promise<{ connection: Connection; sent: Sent[] }> {
  const sent: Sent[] = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (data) => (body += data))
    req.on('end', () => {
      sent.push(JSON.parse(body) as Sent)
      const said = says(sent.length)
      const delta =
        typeof said === 'string'
          ? { content: said }
          : { tool_calls: said.map(({ name, args }, index) => ({ index, id: `c${sent.length}-${index}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(`${chunk(delta)}data: [DONE]\n\n`)
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { connection: { provider: 'test', kind: 'openai-chat', apiKey: 'test', baseURL, model: 'fake', reasoningEffort: 'default' }, sent }
}

/** Runs one turn in a folder with a file of 400 lines, `a.rs`, and one of 2,000, `long.rs`. */
async function turn(says: (nth: number) => Said, over: Partial<TurnOptions> | ((messages: StoredMessage[], tools: ToolRegistry) => Partial<TurnOptions>) = {}): Promise<{ sent: Sent[]; messages: StoredMessage[]; events: AgentEvent[]; workspace: string; connection: Connection }> {
  const { connection, sent } = await standIn(says)
  const workspace = await tempFolder('starbench-repeats-')
  for (const [name, length] of [['a.rs', 400], ['long.rs', 2000]] as const) await writeFile(path.join(workspace, name), Array.from({ length }, (_, i) => `fn line_${i + 1}() {}`).join('\n'))
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  tools.register({ name: 'state', description: 'the state of a server', needsPermission: false, run: () => 'not yet' }, 'demo')
  tools.register({ name: 'big', description: 'returns a lot', needsPermission: false, run: () => 'word '.repeat(5000) }, 'demo')
  const messages: StoredMessage[] = [{ role: 'user', content: 'go' }]
  const events: AgentEvent[] = []
  await runTurn({
    connection,
    workspace,
    messages,
    signal: new AbortController().signal,
    tools,
    alwaysAllowed: new Set(['write_file', 'edit_file']),
    emit: (event) => events.push(event),
    checkpoint: () => {},
    requestPermission: async () => 'allow',
    ...(typeof over === 'function' ? over(messages, tools) : over)
  })
  return { sent, messages, events, workspace, connection }
}
const errorsOf = (events: AgentEvent[]): string[] => events.flatMap((event) => (event.type === 'error' ? [event.message] : []))
const answersOf = (messages: StoredMessage[]): string[] => messages.flatMap((message) => (message.role === 'tool' ? [message.content] : []))

test('identical full reads are short on the wire only, and never hide the loop warning or a later edit', async () => {
  const read = { name: 'read_file', args: { path: 'a.rs' } }
  const edit = { name: 'edit_file', args: { path: 'a.rs', old_string: 'fn line_1() {}', new_string: 'fn changed() {}' } }
  const { sent, events, messages } = await turn((n) => n === 4 ? [edit] : n <= 5 ? [read] : 'done')
  assert.deepEqual(errorsOf(events), [])
  const answers = answersOf(messages)
  assert.equal(answers[1], answers[0])
  assert.deepEqual(events.flatMap((e) => e.type === 'tool_result' ? [e.output] : []), answers)
  const replies = sent.at(-1)!.messages.filter((m) => m.role === 'tool').map((m) => m.content)
  assert.equal(replies[0], answers[0])
  assert.equal(replies[1], '[Same text as the previous full read of this path. Line endings and a final newline are not compared.]')
  assert.match(replies[2], /\[Repeated: .* 3 times /)
  assert.match(replies[4], /^1\tfn changed\(\) \{\}/)

  const moved = await turn((n) => n <= 2 ? [read] : 'done', { moves: [{ from: 'A', to: 'B', at: 1 }] })
  assert.equal(moved.sent.at(-1)!.messages.at(-1)!.content, answers[0])
})

test('a model that reads the same line for ever is told so, and is stopped after six requests and not fifty', async () => {
  const { sent, messages, events, connection, workspace } = await turn(() => [{ name: 'read_file', args: { path: 'a.rs', offset: 1, limit: 1 } }])
  assert.equal(sent.length, STOPPED_AT)
  assert.deepEqual(errorsOf(events), ['“读取文件”（a.rs）重复了 6 次，每次结果都一样，已停止。可以告诉模型换个做法，或者让它继续。'])
  assert.equal(events.at(-1)?.type, 'turn_end')

  const answers = answersOf(messages)
  assert.deepEqual(answers.slice(0, 2), Array(2).fill('1\tfn line_1() {}\n[Lines 1-1 of 400. Continue read_file with offset=2.]'))
  assert.match(answers[2], /^1\tfn line_1\(\) \{\}\n\[Repeated: .* 3 times .*\]\n\[Lines 1-1 of 400\. Continue read_file with offset=2\.\]$/)
  // The model hears of it with its next request, and the page shows what the model was sent.
  assert.equal(sent[3].messages.at(-1)?.content, answers[2])
  assert.deepEqual(events.flatMap((event) => (event.type === 'tool_result' ? [event.output] : [])), answers)

  // Every call has its answer, so the person can say how to go on, and the count begins anew.
  messages.push({ role: 'user', content: 'go on' })
  const more: AgentEvent[] = []
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  await runTurn({ connection, workspace, messages, signal: new AbortController().signal, tools, alwaysAllowed: new Set(), emit: (event) => more.push(event), checkpoint: () => {}, requestPermission: async () => 'allow' })
  assert.equal(sent.length, 2 * STOPPED_AT)
  assert.equal(errorsOf(more).length, 1)
  assert.equal(answersOf(messages)[6].includes('Repeated'), false)
})

test('an edit whose old text is not there is stopped as well; a model that takes the hint goes on', async () => {
  const wrong = { name: 'edit_file', args: { path: 'a.rs', old_string: 'fn gone() {}', new_string: 'fn here() {}' } }
  const stubborn = await turn(() => [wrong])
  assert.equal(stubborn.sent.length, STOPPED_AT)
  assert.match(errorsOf(stubborn.events)[0], /^“编辑文件”（a\.rs）重复了 6 次.*\n最后的错误：old_string was not found in the file$/)
  assert.match(answersOf(stubborn.messages)[5], /^Error: old_string was not found in the file\n\[Repeated: .* failed 6 times .*copy old_string from it exactly.*\]$/, 'it still reads as a failure from its first word on')

  const right = { name: 'edit_file', args: { path: 'a.rs', old_string: 'fn line_7() {}', new_string: 'fn here() {}' } }
  const learns = await turn((nth) => (nth <= 3 ? [wrong] : nth === 4 ? [{ name: 'read_file', args: { path: 'a.rs', offset: 7, limit: 1 } }] : nth === 5 ? [right] : 'done'))
  assert.equal(learns.sent.length, 6)
  assert.deepEqual(errorsOf(learns.events), [])
  assert.match(await readFile(path.join(learns.workspace, 'a.rs'), 'utf8'), /\nfn here\(\) \{\}\n/)
  assert.equal(learns.messages.at(-1)?.role, 'assistant')
})

test('a line added above the same mark again and again goes in each time: the model is told how often, and goes on', async () => {
  const adds = { name: 'edit_file', args: { path: 'a.rs', old_string: 'fn line_400() {}', new_string: 'fn more() {}\nfn line_400() {}' } }
  // Whether the lines that a turn changes are counted (统计用量和上下文) makes no difference.
  for (const counted of [false, true]) {
    let writes = 0
    const { sent, messages, events, workspace } = await turn((nth) => (nth <= 12 ? [adds] : 'done'), counted ? { stats: { step: () => {}, tool: () => {}, wrote: () => void writes++ } } : {})
    assert.equal(sent.length, 13)
    assert.deepEqual(errorsOf(events), [])
    const answers = answersOf(messages)
    assert.deepEqual(answers.slice(0, 2), Array(2).fill(REPLACED))
    assert.match(answers[2], /^Replaced 1 occurrence in a\.rs\n\[Repeated: this same change has now been made 3 times .*went into the file each time.*\]$/)
    assert.match(answers[11], /made 12 times/)
    assert.equal((await readFile(path.join(workspace, 'a.rs'), 'utf8')).split('fn more() {}').length - 1, 12)
    assert.equal(writes, counted ? 12 : 0)
  }
})

test('only the two tools that write a file are handed what tells what it says now', async () => {
  const handed: string[] = []
  await turn((nth) => (nth === 1 ? ['read_file', 'list_dir', 'search', 'run_command', 'state', 'write_file', 'edit_file'].map((name) => ({ name, args: {} })) : 'done'), (_, tools) => ({
    tools: Object.assign(tools, { execute: async (name: string, _args: string, ctx: object) => ('nowSays' in ctx && handed.push(name), 'ran') })
  }))
  assert.deepEqual(handed, ['write_file', 'edit_file'])
})

test('a change made and taken back over and over ends the turn, and so does the same file written over and over', async () => {
  const flip = (old_string: string, new_string: string) => ({ name: 'edit_file', args: { path: 'a.rs', old_string, new_string } })
  const flips = await turn((nth) => [nth % 2 ? flip('fn line_1() {}', 'fn first() {}') : flip('fn first() {}', 'fn line_1() {}')])
  assert.equal(flips.sent.length, 11)
  assert.match(errorsOf(flips.events)[0], /^“编辑文件”（a\.rs）重复了 6 次/)
  assert.match(answersOf(flips.messages)[4], /^Replaced 1 occurrence in a\.rs\n\[Repeated: this same call has now given this same answer 3 times .*the turn is stopped\.\]$/)
  const same = await turn(() => [{ name: 'write_file', args: { path: 'b.rs', content: 'x' } }])
  assert.equal(same.sent.length, STOPPED_AT)
})

test('two reads that take turns end before the steps are used up', async () => {
  const { sent, events } = await turn((nth) => [{ name: 'read_file', args: { path: 'a.rs', offset: nth % 2 ? 1 : 100, limit: 50 } }])
  assert.equal(sent.length, 11)
  assert.equal(errorsOf(events).length, 1)
})

test('asking a server again and again is not stopped, only told', async () => {
  const { sent, messages, events } = await turn((nth) => (nth <= 12 ? [{ name: 'state', args: {} }] : 'it is up'))
  assert.equal(sent.length, 13)
  assert.deepEqual(errorsOf(events), [])
  const answers = answersOf(messages)
  assert.deepEqual(answers.slice(0, 2), ['not yet', 'not yet'])
  assert.match(answers[11], /^not yet\n\[Repeated: .* 12 times .*Unless you are waiting/)
})

test('a call that was not run keeps the answer the page knows it by, and is counted all the same', async () => {
  const denied = await turn(() => [{ name: 'edit_file', args: { path: 'a.rs', old_string: 'fn line_1() {}', new_string: 'x' } }], { alwaysAllowed: new Set(), requestPermission: async () => 'deny' })
  assert.equal(denied.sent.length, STOPPED_AT)
  assert.deepEqual(answersOf(denied.messages), Array(6).fill('The user denied this tool call.'))
  const viewed = await turn(() => [{ name: 'write_file', args: { path: 'b.rs', content: 'x' } }], { permissionMode: () => 'view' })
  assert.equal(viewed.sent.length, STOPPED_AT)
  assert.deepEqual(answersOf(viewed.messages), Array(6).fill(VIEW_ONLY_RESULT))
})

test('reading the same lines again after each change that was made is neither told nor stopped', async () => {
  // Read, changed with the one tool or the other, and read again, twelve times over.
  const { sent, messages, events } = await turn((nth) =>
    nth > 24
      ? 'done'
      : nth % 2
        ? [{ name: 'read_file', args: { path: 'a.rs', offset: 1, limit: 1 } }]
        : [nth % 4 ? { name: 'write_file', args: { path: 'b.rs', content: `${nth}` } } : { name: 'edit_file', args: { path: 'a.rs', old_string: `fn line_${nth + 1}() {}\n`, new_string: '' } }]
  )
  assert.equal(sent.length, 25)
  assert.deepEqual(errorsOf(events), [])
  assert.equal(answersOf(messages).filter((answer) => answer.startsWith('1\tfn line_1() {}')).length, 12)
  assert.equal(answersOf(messages).some((answer) => answer.includes('[Repeated')), false)
})

test('the answers to writes through a connector stay word for word as they are', async () => {
  // The card that asks about the next such write goes by them (`unknownBefore` in connector-writes.ts).
  const { messages } = await turn((nth) => (nth <= 4 ? [{ name: 'state', args: {} }] : 'done'), (_, tools) => ({ tools: Object.assign(tools, { writesOf: (name: string) => (name === 'state' ? {} : undefined) }) }) as Partial<TurnOptions>)
  assert.deepEqual(answersOf(messages), Array(4).fill('not yet'))
})

test('what the person says meanwhile gives the model a new start, whether it waits for the step to end or cuts it short', async () => {
  for (const atOnce of [false, true]) {
    let waiting: Extract<StoredMessage, { role: 'user' }> | undefined
    let cut: (() => void) | undefined
    const { sent, events } = await turn(
      (nth) => {
        if (nth === 5) {
          waiting = { role: 'user', content: 'read it once more', interjected: true }
          if (atOnce) cut?.()
        }
        return [{ name: 'read_file', args: { path: 'a.rs' } }]
      },
      (messages) => ({
        asking: (now) => (cut = now),
        interjected: async () => {
          const said = waiting
          waiting = undefined
          if (said) messages.push(said)
          return said
        }
      })
    )
    assert.equal(sent.length, 5 + STOPPED_AT, atOnce ? 'at once' : 'after the step')
    assert.equal(errorsOf(events).length, 1)
  }
})

test('what was cleared to make room may be read again, and is not said to have been given before', async () => {
  // Sixteen parts of a long file, more than the model has room for, read one after the other and
  // that three times over: whenever one comes up again, its answer is gone.
  const { sent, messages, events } = await turn((nth) => (nth <= 48 ? [{ name: 'read_file', args: { path: 'long.rs', offset: ((nth - 1) % 16) * 100 + 1, limit: 100 } }] : 'done'), {
    room: { window: 8000, settings: COMPACTION_DEFAULTS }
  })
  assert.equal(sent.length, 49)
  assert.deepEqual(errorsOf(events), [])
  assert.ok(messages.filter((message) => message.role === 'tool' && message.cleared !== undefined).length >= 32)
  assert.equal(answersOf(messages).some((answer) => answer.includes('[Repeated')), false)
})

test('an answer too long for the model is the same one wherever it was cut', async () => {
  // Alone in its step an answer may be twice as long as next to another one.
  const { messages } = await turn((nth) => (nth === 2 ? [{ name: 'big', args: {} }, { name: 'state', args: {} }] : nth <= 3 ? [{ name: 'big', args: {} }] : 'done'), {
    room: { window: 8000, settings: COMPACTION_DEFAULTS }
  })
  const [first, second, , third] = answersOf(messages)
  assert.ok(first.length > second.length + 1000, `${first.length} and ${second.length}`)
  assert.match(third, /cut here to fit the model's context.*\n\[Repeated: .* 3 times /)
  // The note takes no more room than there was for the answer: a quarter of what makes the conversation full.
  assert.ok(estimateTokens(first) <= 1600 && estimateTokens(third) <= 1600 && estimateTokens(third) > 1500, `${estimateTokens(first)} and ${estimateTokens(third)}`)
})

test('a small model whose room is made again and again is stopped all the same', async () => {
  // A window of 8,000 tokens: each answer takes a good part of it, the older ones are cleared on the way, and how much of the file fits changes.
  const { sent, messages, events } = await turn(() => [{ name: 'read_file', args: { path: 'a.rs' } }], { room: { window: 8000, settings: COMPACTION_DEFAULTS } })
  assert.equal(sent.length, STOPPED_AT)
  assert.equal(errorsOf(events).length, 1)
  assert.ok(messages.some((message) => message.role === 'tool' && message.cleared !== undefined), 'some of the answers were cleared')
})
