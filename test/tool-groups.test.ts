import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { GROUP_FROM, groupSummary, grouped, opensByItself, runKind, toolRuns } from '../src/renderer/src/tool-groups.ts'

test('calls next to each other make a run, and a run of three or more is drawn as a group', () => {
  assert.equal(GROUP_FROM, 3)
  assert.deepEqual([1, 2, 3, 4].map(grouped), [false, false, true, true])
  assert.deepEqual(toolRuns(['user', 'tool', 'tool', 'tool', 'assistant']), [{ start: 1, end: 4, calls: 3 }])
  // Shorter runs are runs too: drawn by the same component, so that an opened call stays open when the run grows.
  assert.deepEqual(toolRuns(['user', 'tool', 'tool', 'assistant', 'tool']), [
    { start: 1, end: 3, calls: 2 },
    { start: 4, end: 5, calls: 1 }
  ])
  // A web search ends a run and is no part of one: what Google shows with it stays in sight.
  assert.deepEqual(toolRuns(['tool', 'tool', 'web', 'tool', 'tool', 'tool']), [
    { start: 0, end: 2, calls: 2 },
    { start: 3, end: 6, calls: 3 }
  ])
  // A run at the very end, while its turn is still under way, and several in one conversation.
  assert.deepEqual(toolRuns(['user', 'tool', 'tool', 'tool', 'tool', 'assistant', 'tool', 'tool', 'tool']), [
    { start: 1, end: 5, calls: 4 },
    { start: 6, end: 9, calls: 3 }
  ])
  assert.deepEqual(toolRuns([]), [])
  assert.deepEqual(toolRuns(['user', 'assistant', 'web']), [])
})

test('thinking between two calls stays in the run, in its place; thinking before the first or after the last does not', () => {
  // A model that thinks before each step: the run the tester saw with DeepSeek, made one.
  assert.deepEqual(toolRuns(['user', 'thinking', 'tool', 'thinking', 'tool', 'tool', 'tool', 'thinking', 'assistant']), [{ start: 2, end: 7, calls: 4 }])
  // Five calls with thinking before each are one group of five, not five lines.
  assert.deepEqual(toolRuns(['user', 'thinking', 'tool', 'thinking', 'tool', 'thinking', 'tool', 'thinking', 'tool', 'thinking', 'tool']), [{ start: 2, end: 11, calls: 5 }])
  // Thinking being written after the last call stays outside, until another call comes.
  assert.deepEqual(toolRuns(['user', 'tool', 'thinking']), [{ start: 1, end: 2, calls: 1 }])
  assert.deepEqual(toolRuns(['user', 'tool', 'thinking', 'tool']), [{ start: 1, end: 4, calls: 2 }])
  // Thinking alone makes no run, and words, a search or anything else still end one.
  assert.deepEqual(toolRuns(['user', 'thinking', 'thinking']), [])
  for (const kind of ['assistant', 'web', 'error', 'notice', 'mark', 'merge', 'plugin', 'user']) {
    assert.deepEqual(toolRuns(['tool', 'thinking', kind, 'thinking', 'tool']), [
      { start: 0, end: 1, calls: 1 },
      { start: 4, end: 5, calls: 1 }
    ])
  }
})

test('a reply is thinking to a run only while it has no words', () => {
  assert.equal(runKind({ kind: 'assistant', reasoning: 'Read b next.', text: '' }), 'thinking')
  assert.equal(runKind({ kind: 'assistant', reasoning: 'Read b next.', text: 'Reading b.' }), 'assistant')
  assert.equal(runKind({ kind: 'assistant', reasoning: '', text: 'Done.' }), 'assistant')
  assert.equal(runKind({ kind: 'assistant', reasoning: '', text: '' }), 'assistant')
  assert.equal(runKind({ kind: 'tool' }), 'tool')
  assert.equal(runKind({ kind: 'web' }), 'web')
  // The person's words are never thinking, though they have text and no reasoning.
  assert.equal(runKind({ kind: 'user', text: '' }), 'user')
})

test('a group says how many calls of each kind, in the order they came, and how many ended badly', () => {
  const summary = groupSummary([
    { label: '编辑文件', how: 'fine' },
    { label: '执行命令', how: 'failed' },
    { label: '编辑文件', how: 'fine' },
    { label: '执行命令', how: 'held' },
    { label: '读取文件', how: 'held', cancelled: true }
  ])
  assert.deepEqual(summary.kinds, [
    ['编辑文件', 2],
    ['执行命令', 2],
    ['读取文件', 1]
  ])
  assert.equal(summary.failed, 1)
  assert.equal(summary.denied, 1)
  assert.equal(summary.cancelled, 1)
  assert.equal(summary.running, false)
  assert.equal(groupSummary([{ label: '执行命令', how: 'fine', running: true }]).running, true)
})

test('a group is open by itself while its turn runs and where something failed or was held, else closed', () => {
  const fine = groupSummary([{ label: '编辑文件', how: 'fine' }, { label: '编辑文件', how: 'fine' }, { label: '写入文件', how: 'fine' }])
  assert.equal(opensByItself(fine, false), false)
  assert.equal(opensByItself(fine, true), true)
  for (const call of [{ how: 'failed' as const }, { how: 'held' as const }, { how: 'held' as const, cancelled: true }]) {
    assert.equal(opensByItself(groupSummary([{ label: '执行命令', how: 'fine' }, { label: '执行命令', ...call }, { label: '执行命令', how: 'fine' }]), false), true)
  }
  assert.equal(opensByItself(groupSummary([{ label: '执行命令', how: 'fine', running: true }]), false), true)
})

test('the conversation draws each run once, by its turn and place, and its time after the whole run', async () => {
  const app = (await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8')).replace(/\r\n/g, '\n')
  assert.match(app, /const runs = toolRuns\(items\.map\(runKind\)\)/)
  // Not by its place among all the items: a summary put in above, or a cut below, does not draw it anew.
  assert.match(app, /runKey\.set\(run\.start, `tools-\$\{turn\}-\$\{place\}-\$\{first\.kind === 'tool' \? first\.call\.id : ''\}`\)/)
  assert.match(app, /<Fragment key=\{runKey\.get\(run\.start\)\}>\s*<ToolGroup items=\{members\} faded=\{faded\} live=\{running && turnOf\[index\] === turns\} \/>/)
  // The time of a turn that ends in the run, wherever in it the end is.
  assert.match(app, /for \(let at = run\.start; at < run\.end && ended === undefined; at\+\+\) ended = ends\.get\(at\)/)
  // The head's place is held while there is none, so the items keep theirs when the run becomes a group.
  assert.match(app, /\{isGroup && \(\s*<button type="button" className="tool-group-head"/)
  assert.match(
    app,
    /\{\(!isGroup \|\| open\) && \(\s*<div className=\{`tool-group-calls\$\{isGroup \? ' tool-group-inside' : ''\}`\}>\s*\{items\.map\(\(item, i\) =>\s*item\.kind === 'tool' \? \(\s*<ToolCard key=\{i\} item=\{item\} faded=\{false\} \/>\s*\) : \(\s*<div key=\{i\} className="msg msg-assistant">\s*<Reasoning item=\{item\} \/>/
  )
  // Only the calls are counted, and thinking in a run looks as it does anywhere else.
  assert.match(app, /const isGroup = grouped\(calls\.length\)/)
  assert.match(app, /ui\('\{0\} 个操作', calls\.length\)/)
  assert.match(app, /\{item\.reasoning && <Reasoning item=\{item\} \/>\}/)
  assert.match(app, /const open = chosen \?\? opensByItself\(summary, live\)/)
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  assert.match(css, /\.tool-group-head\[aria-expanded='true'\] svg \{\s*transform: rotate\(90deg\);\s*\}/)
  assert.match(css, /\.transcript > \.tool-group\.faded:has\(details\[open\]\) \{\s*opacity: 1;\s*\}/)
})
