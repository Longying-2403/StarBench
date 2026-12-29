import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tempFolder } from './temp-folders.ts'
import { saveResult, readResult, pruneResults, pageResult } from '../src/main/result-store.ts'
import { policy, makeView, commandSummary, continueResult, visibleResults } from '../src/main/active-context.ts'
import type { Result } from '../src/main/active-context.ts'
import { paired, priorities } from '../src/main/context-priority.ts'
import { registerBuiltinTools, ToolRegistry } from '../src/main/tools.ts'
import { readFilePage } from '../src/main/read-file.ts'
import { compact, sendable, storedWeight } from '../src/main/compaction.ts'
import { contextBudget, COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import { addAttemptCost, emptyStats, estimateTokens } from '../src/shared/stats.ts'
import type { StoredMessage } from '../src/shared/types.ts'

const result = (id: string, content: string): Result => ({ role: 'tool', tool_call_id: id, content })
const call = (id: string, name = 'read_file'): StoredMessage => ({
  role: 'assistant',
  content: '',
  tool_calls: [{ id, name, arguments: '{"path":"a"}' }]
})
const job = (messages: StoredMessage[], cards = false) => ({
  messages,
  active: { priority: true, cards },
  scale: 1,
  base: 100,
  limit: 2400,
  window: 12000,
  signal: new AbortController().signal,
  summarize: async () => 'ok'
})
const sample = Array.from({ length: 180 }, (_, i) => 'row ' + i + ' ' + 'a'.repeat(40)).join('\n') + '\n'

test('A02 a failed summary charges its measured usage without a successful mark', () => {
  const usage = { input: 600, cacheRead: 300, cacheWrite: 100, output: 80, reasoning: 30 }
  const stats = addAttemptCost(emptyStats(), { ms: 3, provider: 'a', model: 'b', pieces: 1, parts: {}, usage })
  assert.deepEqual(stats.usage, usage)
  assert.equal(stats.compactions ?? 0, 0)
  assert.equal(stats.modelMs, 3)
})
test('A03/A04 archive pages, corruption, quotas, scopes, crash and deletion', async (t) => {
  const root = await tempFolder('starbench-raw-', t)
  const raw = 'begin' + '字'.repeat(40000) + 'middle' + '🚀'.repeat(40000) + 'end'
  const v = await saveResult(root, 'session', 'local', raw)
  const messages = [{ ...result('a', 'short'), viewV1: v }]
  const read = (id: string, offset = 1, scope = 'local') => readResult(root, 'session', messages, id, offset, 200, 0, scope)
  assert.ok(v.complete)
  let page = await read(v.resultId)
  let all = page.text
  while (page.next) {
    page = await readResult(root, 'session', JSON.parse(JSON.stringify(messages)), v.resultId, page.next.offset, 200, page.next.charOffset)
    all += page.text
  }
  assert.equal(all, raw)
  await assert.rejects(read('../path'))
  await assert.rejects(read(v.resultId, 2))
  await assert.rejects(read(v.resultId, 1, 'remote'))
  await assert.rejects(readResult(root, 'other', messages, v.resultId, 1, 1))
  await assert.rejects(readResult(root, 'session', [], v.resultId, 1, 1))
  const part = await saveResult(root, 'other', 'local', 'a🚀b', undefined, 3)
  assert.equal(part.bytes, 1)
  assert.equal(part.complete, false)
  assert.equal((await saveResult(root, 'session', 'local', 'b', 'cancelled')).complete, false)
  const dir = join(root, 'results-session')
  const file = join(dir, v.resultId + '.txt')
  await writeFile(file + '.part', 'crash')
  await pruneResults(root, 'session', messages)
  assert.deepEqual(await readdir(dir), [v.resultId + '.txt'])
  await writeFile(file, 'corrupt')
  await assert.rejects(read(v.resultId))
  assert.equal((await saveResult(file, 'bad', 'local', 'x')).reason, 'write')
  await pruneResults(root, 'session', [])
  await assert.rejects(readdir(dir))
})

test('A05/A07 large output stays local, summary retains evidence, continuation is scoped', async (t) => {
  const root = await tempFolder('starbench-log-', t)
  const env = policy('all', root, 'session', 'local')!
  const raw = [
    'warning 1',
    'warning 2',
    'warning 3',
    'start',
    'x'.repeat(40000),
    'PRIVATE-TAIL',
    'x'.repeat(100),
    '# tests 20',
    '# pass 8',
    '# fail 0',
    '# skipped 12',
    '# todo 0',
    '# cancelled 0',
    '# duration_ms 18',
    ''
  ].join('\n')
  const log = { kind: 'log' as const, raw, ms: 18, command: 'node --test', exitCode: 0 }
  const args = { id: 'a', name: 'run_command', arguments: '{}' }
  const view = await makeView(env, log, args, raw.slice(0, 30000), [])
  assert.equal(view.kind, 'summary')
  assert.match(view.text, /skipped 12/)
  assert.match(view.text, /warning lines 3/)
  const messages: StoredMessage[] = [call('a', 'run_command'), { ...result('a', raw.slice(0, 30000)), viewV1: view }]
  const wire = sendable(messages)
  assert.doesNotMatch(JSON.stringify(wire), /PRIVATE-TAIL|viewV1|digest/)
  assert.equal(storedWeight(messages[1]), estimateTokens(view.text))
  const request = { ...args, arguments: JSON.stringify({ resultId: view.resultId, offset: 6, limit: 1 }) }
  assert.match(await continueResult(env, messages, request), /PRIVATE-TAIL/)
  assert.match(await continueResult({ ...env, scope: 'remote' }, messages, request), /unavailable/)
  assert.equal(commandSummary({ ...log, command: 'node --test && echo done' }), undefined)
  assert.equal(commandSummary({ ...log, exitCode: 1 }), undefined)
  assert.match(commandSummary({ ...log, raw: '# tests 0\n# pass 0\n# fail 0\n# skipped 0' })!, /NO TESTS RUN/)
  assert.match(commandSummary({ ...log, command: 'tsc', exitCode: 2, raw: 'src/a.ts: error TS1000\n' + 'extra\n'.repeat(500) })!, /TS1000/)
})

test('A08 preserve exact CRLF range and page through code points', async (t) => {
  const workspace = await tempFolder('starbench-range-', t)
  await writeFile(join(workspace, 'a'), 'one\r\ntwo🚀\nthree\r\nfour')
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  let raw = ''
  await tools.execute('read_file', JSON.stringify({ path: 'a', offset: 2, limit: 2 }), {
    workspace,
    signal: new AbortController().signal,
    capture: (r) => {
      raw = r.raw
    }
  })
  assert.equal(raw, 'two🚀\nthree\r\n')
  const first = pageResult(raw, 1, 2, 0, 4)
  assert.equal(first.text, 'two🚀')
  assert.equal(first.text + pageResult(raw, first.next!.offset, 2, first.next!.charOffset, 100).text, raw)
})
test('A09–A11 references always have visible bases, force, repeat and invalidation recover text', async (t) => {
  const env = policy('all', await tempFolder('starbench-view-', t), 'session', 'target')!
  const history: Result[] = []
  async function read(text: string, force = false, start = 1, end = 180) {
    const content = readFilePage(text, true, start, end - start + 1, 30000)
    const capture = {
      kind: 'page' as const,
      path: 'a',
      raw: text,
      source: text,
      whole: start === 1 && end === 180,
      force,
      encoding: 'utf8',
      range: [start, end] as [number, number]
    }
    const id = 'r' + history.length
    const viewV1 = await makeView(env, capture, { id, name: 'read_file', arguments: '{"path":"a"}' }, content, history)
    const item = { ...result(id, content), viewV1 }
    history.push(item)
    return item
  }
  const base = await read(sample)
  const same = await read(sample)
  assert.equal(same.viewV1.kind, 'unchanged')
  assert.equal((await read(sample)).viewV1.kind, 'page')
  assert.equal((await read(sample, true)).viewV1.kind, 'page')
  const changed = await read(sample.replace('row 17 ', 'CHANGED '))
  assert.equal(changed.viewV1.kind, 'diff')
  assert.match(changed.viewV1.text, /\+CHANGED/)
  assert.equal(visibleResults([changed]).get(changed), changed.content)
  base.cleared = 'removed'
  assert.equal(visibleResults([base, same]).get(same), same.content)
  assert.equal((await read('b'.repeat(10000))).viewV1.kind, 'page')
  history.length = 0
  await read(sample, false, 1, 100)
  assert.equal((await read(sample, false, 1, 100)).viewV1.kind, 'unchanged')
  assert.equal((await read(sample, false, 101, 180)).viewV1.kind, 'page')
  assert.equal((await read(sample, true, 1, 100)).viewV1.kind, 'page')
})

test('A06/A12 preserve original provider replay and protect incomplete pairs and failures', async () => {
  const original = [
    { type: 'thinking', signature: 'sig' },
    { type: 'text', text: 'hi' }
  ]
  const messages: StoredMessage[] = [
    { role: 'user', content: 'go' },
    call('a'),
    result('a', 'x'.repeat(12000)),
    call('b'),
    result('b', 'x'.repeat(12000)),
    { role: 'assistant', content: 'hi', origin: { kind: 'anthropic', provider: 'a', model: 'm', replay: original } }
  ]
  const done = await compact(job(messages))
  assert.ok(done.mark?.cleared)
  const sent = sendable(JSON.parse(JSON.stringify(messages)))
  const kept = messages[5],
    assistant = sent.at(-1)
  assert.ok(kept.role === 'assistant' && assistant?.role === 'assistant')
  assert.deepEqual(kept.origin?.replay, original)
  assert.deepEqual(assistant.origin?.replay, [original[1]])
  assert.ok(paired(sent))
  const partial = [call('a')]
  assert.deepEqual(await compact(job(partial)), {})
  const protectedLog = [call('a', 'run_command'), result('a', 'Error: test failed'), call('b', 'load_skill'), result('b', 'rules')]
  assert.deepEqual([...priorities(protectedLog, 0).protectedAt].sort(), [1, 3])
})
test('A13/A14 state cards reject invalid sources, invalid JSON, empty output, errors and stops', async () => {
  const seed = (): StoredMessage[] =>
    Array.from({ length: 8 }, () => [
      { role: 'user' as const, content: 'goal' },
      { role: 'assistant' as const, content: 'reply '.repeat(400) }
    ]).flat()
  const card = (source: number) => JSON.stringify({ v: 1, goal: [{ source, text: 'corrected' }], decisions: [], unresolved: [], next: [] })
  for (const bad of ['', 'null', '{}', card(1000), card(1).slice(0, -1)]) {
    const messages = seed(),
      copy = structuredClone(messages)
    const result = await compact({ ...job(messages, true), summarize: async () => bad })
    assert.ok(result.problem)
    assert.deepEqual(messages, copy)
  }
  const messages = seed()
  const first = await compact({ ...job(messages, true), summarize: async () => card(1) })
  assert.equal(first.mark?.summary?.card?.goal[0].source, 1)
  messages.push(...seed())
  const second = await compact({
    ...job(messages, true),
    summarize: async (_, record) => {
      assert.match(record, /Previous state/)
      return card(1)
    }
  })
  assert.equal(second.mark?.summary?.card?.goal[0].text, 'corrected')
})
test('A15 threshold, hard limit, tier validation and disabled setting', () => {
  const b = contextBudget
  assert.equal(b(COMPACTION_DEFAULTS, 8000).threshold, 6400)
  assert.equal(b({ ...COMPACTION_DEFAULTS, cap: 200000 }, 128000).threshold, 102400)
  assert.equal(b(COMPACTION_DEFAULTS, 1000000, { tier: 200000 }).threshold, 190000)
  assert.equal(b(COMPACTION_DEFAULTS, 8000, { tier: 10000 }).invalidTier, true)
  assert.equal(b(COMPACTION_DEFAULTS, 8000, { reserve: 2500 }).threshold, 5500)
  assert.equal(b({ ...COMPACTION_DEFAULTS, auto: false }, 8000).threshold, undefined)
})

test('A17 reopen an upgraded conversation with trial off, no disk reads or private metadata on wire', async (t) => {
  const root = await tempFolder('starbench-reopen-', t)
  const active = policy('filter,dedupe', root, 'session', 'local')!
  assert.equal(policy('baseline', root, 'session', 'local'), undefined)
  assert.equal(policy(undefined, root, 'session', 'local'), undefined)
  assert.equal(policy('budget', root, 'session', 'local')?.capture, false)
  const page = readFilePage(sample, true, 1, 180, 30000)
  const args = { name: 'read_file', arguments: '{"path":"a"}', id: 'a' }
  const capture = {
    kind: 'page' as const,
    path: 'a',
    raw: sample,
    source: sample,
    whole: true,
    force: false,
    range: [1, 180] as [number, number],
    encoding: 'utf8'
  }
  const messages: StoredMessage[] = [
    { role: 'user', content: 'read' },
    call('a'),
    { ...result('a', page), viewV1: await makeView(active, capture, args, page, []) }
  ]
  const repeated = await makeView(active, capture, { ...args, id: 'b' }, page, messages)
  messages.push(call('b'), { ...result('b', page), viewV1: repeated })
  const copy = JSON.parse(JSON.stringify(messages))
  await pruneResults(root, 'session', [])
  const wire = sendable(copy)
  assert.match(wire.at(-1)!.content, /unchanged/)
  assert.doesNotMatch(JSON.stringify(wire), /viewV1|scope|digest/)
  assert.equal(sendable(copy.slice(3)).at(-1)?.content, page)
  const legacy = messages.map((m) => (m.role === 'tool' ? result(m.tool_call_id, m.content) : m))
  assert.equal(sendable(legacy).at(-1)?.content, page)
})
