import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tempFolder } from './temp-folders.ts'
import { makeView, policy, type Capture, type Result } from '../src/main/active-context.ts'
import { sendable, storedWeight } from '../src/main/compaction.ts'
import { registerBuiltinTools, ToolRegistry } from '../src/main/tools.ts'
import { estimateTokens } from '../src/shared/stats.ts'
import type { StoredMessage } from '../src/shared/types.ts'

const rows = Array.from({ length: 180 }, (_, i) => 'text ' + (i + 1) + ' 中文🚀 ' + 'x'.repeat(48))
const original = rows.join('\r\n') + '\r\n'

async function setup(t: TestContext) {
  const root = await tempFolder('starbench-pages-', t)
  const env = policy('adaptive', root, 'session', 'local')!
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const file = join(root, 'sample.txt')
  await writeFile(file, original)
  async function read(offset: number, limit: number, history: StoredMessage[] = [], resultTokens?: number, force = false) {
    let capture: Capture | undefined
    const call = { name: 'read_file', id: 'r' + history.length, arguments: JSON.stringify({ path: 'sample.txt', offset, limit, force }) }
    const content = await tools.execute(call.name, call.arguments, {
      workspace: root, signal: AbortSignal.timeout(5000), resultTokens, capture: data => { capture = data }
    })
    assert.ok(capture?.kind === 'page')
    const viewV1 = await makeView(env, capture, call, content, history, resultTokens)
    return { role: 'tool' as const, tool_call_id: call.id, content, viewV1 }
  }
  return { read, file, env }
}

// Reconstruct solely from what the model saw, including the original continuation.
function expand(base: string, text: string) {
  const lines = new Map(base.split('\n').map(row => [Number(row.split('\t')[0]), row]))
  return text.replace(/^\[Lines (\d+)-(\d+) identical to prior read .*\]$/m, (_, a, b) =>
    Array.from({ length: Number(b) - Number(a) + 1 }, (_, i) => lines.get(Number(a) + i)).join('\n'))
}

test('C77 only complete rows on the wire can become a base, regardless of the requested limit', async t => {
  const { read } = await setup(t)
  const first = await read(1, 2000, [], 650)
  const end = Number(/Lines 1-(\d+)/.exec(first.content)?.[1])
  assert.ok(end > 10 && end < 180)
  assert.deepEqual(first.viewV1.range, [1, end])
  assert.equal(first.viewV1.whole, false)
  const next = await read(end + 1, 15, [first])
  assert.equal(next.viewV1.kind, 'page')
  const same = await read(1, end, [first, next])
  assert.equal(same.viewV1.kind, 'unchanged')
  assert.equal(same.viewV1.text.split('\n').at(-1), first.content.split('\n').at(-1))
  assert.equal((await read(1, end, [first, next, same])).viewV1.kind, 'page')
  const partial = await read(1, 180, [first], 12)
  assert.match(partial.content, /partial/)
  assert.equal(partial.viewV1.range, undefined)
})

test('C77 malformed, over-budget and unsupported pages are never bases', async t => {
  const { env } = await setup(t)
  const capture = { kind: 'page' as const, raw: original, source: original, path: 'a', encoding: 'utf8',
    range: [1, 180] as [number, number], whole: true, force: false }
  const call = { name: 'read_file', id: 'c', arguments: '{"path":"a"}' }
  const note = '[Lines 1-1 of 180. Continue read_file with offset=2.]'
  const page = '1\t' + rows[0] + '\n' + note
  for (const text of [page.replace('offset=2', 'offset=3'), page.replace('1-1', '1-3'), page.replace('1\t', '2\t'),
    page.replace(note, '[EOF]'), page + '…']) {
    assert.equal((await makeView(env, capture, call, text, [])).range, undefined)
  }
  const nonUtf = await makeView(env, { ...capture, encoding: 'utf16' }, call, page, [])
  assert.equal(nonUtf.range, undefined)
  const missing = await makeView({ ...env, sessionId: 'invalid!' }, capture, call, page, [])
  assert.equal(missing.complete, false)
  assert.equal(missing.range, undefined)
})

test('C78 overlapping pages reconstruct exactly in either direction, with EOF or continuation', async t => {
  const { read } = await setup(t)
  const base = await read(41, 90)
  let raw = 0, sent = 0
  for (const [start, count] of [[1, 80], [81, 100], [31, 110], [76, 80]]) {
    const item = await read(start, count, [base])
    assert.equal(item.viewV1.kind, 'overlap')
    assert.equal(item.viewV1.baseId, base.viewV1.resultId)
    const wire = sendable([base, item])
    assert.equal(wire[1].content, item.viewV1.text)
    assert.equal(expand(base.content, item.viewV1.text), item.content)
    assert.ok(storedWeight(item) < estimateTokens(item.content))
    raw += estimateTokens(item.content)
    sent += storedWeight(item)
    assert.equal((await read(start, count, [base, item])).viewV1.kind, 'page')
  }
  t.diagnostic(`Four overlapping results, excluding shared base: ${raw} raw vs ${sent} sent (estimated tokens)`)
  assert.equal((await read(130, 20, [base])).viewV1.kind, 'page')
  assert.equal((await read(81, 100, [base], undefined, true)).viewV1.kind, 'page')
})

test('C78 edits and whitespace stay visible, whole-file changes use diff and undo cannot cite a stale base', async t => {
  const { file, read } = await setup(t)
  const base = await read(1, 120)
  const full = await read(1, 180)
  const changed = original.replace('text 50 ', 'new 50 ').replace('text 72 ', 'text 72  ')
  await writeFile(file, changed)
  const edit = await read(40, 96, [base])
  assert.equal(edit.viewV1.kind, 'overlap')
  assert.match(edit.viewV1.text, /50\tnew 50 /)
  assert.match(edit.viewV1.text, /72\ttext 72  /)
  assert.equal(expand(base.content, edit.viewV1.text), edit.content)
  const diff = await read(1, 180, [full])
  assert.equal(diff.viewV1.kind, 'diff')
  await writeFile(file, original)
  assert.equal((await read(1, 180, [full, diff])).viewV1.kind, 'page')
})

test('C79 absent, stale, cleared and out-of-scope bases restore the historical result', async t => {
  const { read, file } = await setup(t)
  const base = await read(1, 100)
  const item = await read(61, 80, [base])
  assert.equal(item.viewV1.kind, 'overlap')
  const mark: StoredMessage = { role: 'compaction', at: 1, before: 9000, after: 3000,
    summary: { text: 'gist', sent: 'gist', covers: 2, said: 1, files: 0 } }
  const foreign = { ...base, viewV1: { ...base.viewV1, scope: 'other' } }
  const other = { ...base, viewV1: { ...base.viewV1, sessionId: 'other' } }
  const stale = base.content.replace('text 75 ', 'stale ')
  const changed = { ...base, content: stale, viewV1: { ...base.viewV1, text: stale } }
  const cleared = { ...base, cleared: 'removed' }
  for (const history of [[base, mark], [foreign], [other], [cleared]]) {
    assert.equal((await read(61, 80, history)).viewV1.kind, 'page')
  }
  await writeFile(file, 'MUST NOT REREAD')
  for (const history of [[], [base, mark], [foreign], [other], [cleared], [changed]]) {
    const copy: Result = structuredClone(item)
    assert.equal(sendable([...history, copy]).at(-1)?.content, item.content)
  }
  assert.equal(sendable(JSON.parse(JSON.stringify([base, item]))).at(-1)?.content, item.viewV1.text)
})
