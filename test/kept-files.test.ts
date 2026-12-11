// What the app keeps beside its settings and its conversations, while another program holds the
// file it is in, and where that file is broken: which plugins are on and their configs, the
// record of the usage, the settings and the notes of the memory, what is known of updates, and the
// MCP servers. Nothing that was kept before is lost, and nothing is taken for not having been
// chosen: what was switched off stays off. And how the person is told (shared/own-files.ts).
// Run with: node --test test/kept-files.test.ts
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, afterEach, test } from 'node:test'
import { FILE_WAITS } from '../src/main/json-file.ts'
import type { KeptFileTold } from '../src/main/json-file.ts'
import { createKernel } from '../src/main/kernel.ts'
import { EMPTY_MCP_CONFIG, McpManager } from '../src/main/mcp.ts'
import { MemoryService } from '../src/main/memory.ts'
import type { MemoryTurn } from '../src/main/memory.ts'
import { OwnFiles, registerOwnFilesIpc } from '../src/main/own-files.ts'
import { PluginManager } from '../src/main/plugins.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { UpdateChecker } from '../src/main/update-check.ts'
import { UsageService } from '../src/main/usage.ts'
import { refreshSnapshot } from '../src/shared/memory.ts'
import type { MemoryEntry, MemoryEvent, MemorySnapshot } from '../src/shared/memory.ts'
import { brokenNotice, notRead, notSaved, unreadNotice } from '../src/shared/own-files.ts'
import type { OwnFile, OwnFilesState } from '../src/shared/own-files.ts'
import type { UpdateEvent } from '../src/shared/update.ts'
import { releasesIn } from '../src/shared/update.ts'
import { mergeLogs } from '../src/shared/usage.ts'
import type { UsageEvent, UsageLog } from '../src/shared/usage.ts'
import { hold, onlyWindows, watchWrites } from './kept-hold.ts'

const base = mkdtempSync(path.join(os.tmpdir(), 'starbench-kept-files-'))
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
const place = (): string => mkdtempSync(path.join(base, 'p'))

const NOTE_HELD = '这条记忆还在，只是它的文件暂时打不开，可能正被别的程序占用，比如杀毒、备份或同步软件。文件没有改动，请稍后再试。'
const usual = { ...FILE_WAITS }
afterEach(() => Object.assign(FILE_WAITS, usual))
/** For what is held until the app has given up: it does so sooner. What it does then is the same. */
const giveUpSoon = (): void => void Object.assign(FILE_WAITS, { held: 200, broken: 50 })
const SOON = { first: 50, again: 10, pause: 50 }

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits until something holds, which is up to the app. */
async function until(holds: () => boolean): Promise<void> {
  while (!holds()) await sleep(20)
}
const said = (message: string) => (err: unknown) => err instanceof Error && err.message === message
const json = (file: string): any => JSON.parse(readFileSync(file, 'utf8'))

/** What is told of a file, and what of it was kept beside it. */
function listener(waits?: KeptFileTold['waits']): { told: string[]; kept: KeptFileTold } {
  const told: string[] = []
  return { told, kept: { unread: (on) => told.push(on ? 'unread' : 'read after all'), broken: (beside) => told.push(`broken: ${readFileSync(beside, 'utf8')}`), ...(waits ? { waits } : {}) } }
}

/** The ways in which a file is broken, made of what it held. */
const broken = (text: string): Record<string, string> => ({
  'half of it': text.slice(0, Math.floor(text.length * 0.75)),
  'nothing in it': '',
  'nothing but zeros': String.fromCharCode(0).repeat(text.length),
  'a list': `[${text}]`
})
/** What is kept beside a file that was broken. */
const beside = (file: string): string[] => {
  const { dir, name } = path.parse(file)
  return readdirSync(dir)
    .filter((other) => other.startsWith(`${name}.broken-`))
    .map((other) => readFileSync(path.join(dir, other), 'utf8'))
}

// ───────────────────────── The usage ─────────────────────────

const DAY = new Date(2026, 11, 1, 12).getTime()
const BEFORE = { days: { '2026-11-30': { old: { model: { requests: 3, output: 5 } } } }, names: { old: 'Old' }, alerts: { old: 12 }, warned: [], balance: true }

function usageAt(file: string, kept?: KeptFileTold) {
  const events: UsageEvent[] = []
  const service = new UsageService({ file, now: () => DAY, providers: async () => [], keyOf: async () => null, emit: (event) => events.push(event), ...(kept ? { kept } : {}) })
  return { service, events, count: (model: string) => service.record({ provider: 'new', model, usage: { output: 1 } }, 'New') }
}

test('two records are put together, with what both count added up, and neither of them changed', () => {
  const one = { days: { '2026-11-30': { a: { m: { requests: 1, input: 2, untold: 1 }, n: { requests: 1 } } } }, names: { a: 'A', b: 'B' } }
  const two = { days: { '2026-11-30': { a: { m: { requests: 2, output: 3, untold: 1 } }, c: { m: { requests: 1 } } }, '2026-12-01': { a: { m: { requests: 4 } } } }, names: { a: 'A now' } }
  const before = JSON.stringify([one, two])
  assert.deepEqual(mergeLogs(one, two), {
    days: {
      '2026-11-30': { a: { m: { requests: 3, input: 2, output: 3, untold: 2 }, n: { requests: 1 } }, c: { m: { requests: 1 } } },
      '2026-12-01': { a: { m: { requests: 4 } } }
    },
    names: { a: 'A now', b: 'B' }
  })
  assert.equal(JSON.stringify([one, two]), before)
  // A name is a key like any other, whatever it is.
  const odd = JSON.parse('{"days":{"2026-12-01":{"__proto__":{"__proto__":{"requests":1}}}},"names":{"__proto__":"odd"}}') as UsageLog
  assert.equal(JSON.stringify(mergeLogs(odd, odd)), '{"days":{"2026-12-01":{"__proto__":{"__proto__":{"requests":2}}}},"names":{"__proto__":"odd"}}')
})

test('the usage that was counted before is never lost, for however long its file is held', onlyWindows, async () => {
  for (const ms of [300, 700, 3000]) {
    const file = path.join(place(), 'usage.json')
    writeFileSync(file, JSON.stringify(BEFORE))
    setTimeout(hold(file), ms)
    const { service, count } = usageAt(file)
    count('m')
    await service.setAlert('new', 3)
    count('m')
    await service.settled()
    assert.deepEqual(json(file), {
      days: { ...BEFORE.days, '2026-12-01': { new: { m: { requests: 2, output: 2 } } } },
      names: { old: 'Old', new: 'New' },
      alerts: { old: 12, new: 3 },
      warned: [],
      balance: true
    })
  }

  // Held until the app has given up: it counts on, changes nothing the person chose, and takes up what is there once it can.
  const file = path.join(place(), 'usage.json')
  writeFileSync(file, JSON.stringify(BEFORE))
  const free = hold(file)
  const { told, kept } = listener(SOON)
  const { service, count, events } = usageAt(file, kept)
  count('m')
  assert.deepEqual((await service.summary('days30')).rows.map((row) => [row.provider, row.requests]), [['new', 1]])
  assert.deepEqual(await service.settings(), { balance: false }, 'and nothing is asked of DeepSeek meanwhile')
  for (const change of [() => service.setBalance(false), () => service.setAlert('old', 1), () => service.setAlert('old', null), () => service.clear()]) await assert.rejects(change(), said(notSaved('usage')))
  count('m')
  await service.settled()
  assert.deepEqual(told, ['unread'])
  events.length = 0
  free()
  // Nothing is counted any more, and what was is written all the same.
  await until(() => told.includes('read after all'))
  await service.settled()
  assert.deepEqual(json(file), {
    days: { ...BEFORE.days, '2026-12-01': { new: { m: { requests: 2, output: 2 } } } },
    names: { old: 'Old', new: 'New' },
    alerts: { old: 12 },
    warned: [],
    balance: true
  })
  assert.deepEqual(events, [{ type: 'settings', settings: { balance: true } }, { type: 'changed' }])
  assert.deepEqual((await service.summary('days30')).rows.map((row) => [row.name, row.requests]), [['Old', 3], ['New', 2]])
})

test('a change on the usage page that cannot be written down does not count, and is said', onlyWindows, async () => {
  const file = path.join(place(), 'usage.json')
  writeFileSync(file, JSON.stringify(BEFORE))
  const { service, count } = usageAt(file)
  await service.init()
  giveUpSoon()
  const free = hold(file, 'shared')
  try {
    for (const change of [() => service.setBalance(false), () => service.setAlert('old', 1), () => service.setAlert('old', null), () => service.setAlert('new', 2), () => service.clear()]) {
      await assert.rejects(change(), said(notSaved('usage')))
    }
    assert.deepEqual(await service.settings(), { balance: true })
    assert.equal((await service.balance('old')).alert, 12)
    assert.equal((await service.balance('new')).alert, undefined)
    assert.deepEqual((await service.summary('days30')).rows.map((row) => row.requests), [3])
  } finally {
    free()
  }
  assert.deepEqual(json(file), BEFORE)
  count('m')
  await service.settled()
  assert.deepEqual([json(file).alerts, json(file).balance, json(file).days['2026-11-30']], [BEFORE.alerts, true, BEFORE.days['2026-11-30']])
})

test('a broken record of the usage is kept, and one is begun anew', async () => {
  giveUpSoon()
  for (const [what, text] of Object.entries(broken(JSON.stringify(BEFORE)))) {
    const file = path.join(place(), 'usage.json')
    writeFileSync(file, text)
    const { told, kept } = listener()
    const { service, count } = usageAt(file, kept)
    count('m')
    await service.settled()
    assert.deepEqual([told, beside(file)], [[`broken: ${text}`], [text]], what)
    assert.deepEqual(json(file), { days: { '2026-12-01': { new: { m: { requests: 1, output: 1 } } } }, names: { new: 'New' }, alerts: {}, warned: [], balance: false })
  }
})

// ───────────────────────── The memory ─────────────────────────

const OFF = { enabled: false, budget: 5000, providers: { 'not-this-one': 'off' } }
const ON = { ...OFF, enabled: true }
const WORKSPACE = 'D:\\Projects\\Demo'

function memoryAt(dir: string, kept?: KeptFileTold) {
  const events: MemoryEvent[] = []
  const commands: string[] = []
  const skills = {
    addRoot(root: string) {
      commands.push(root)
      return () => commands.splice(commands.indexOf(root), 1)
    }
  }
  const memory = new MemoryService({ dir, commandsDir: path.join(dir, 'commands'), skills, windows: true, emit: (event) => events.push(event), ...(kept ? { kept } : {}) })
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const turn = async (session = 'one', provider = 'cloud') => {
    const given: MemoryTurn = { session, workspace: WORKSPACE, provider: { id: provider, name: 'Cloud', local: false }, model: 'm' }
    const got = await memory.forTurn(given, tools)
    const call = (name: string, args: object): Promise<string> => got.tools.execute(name, JSON.stringify(args), { workspace: WORKSPACE, signal: new AbortController().signal })
    return { prompt: got.prompt, has: (name: string) => got.tools.specs().some((tool) => tool.name === name), call }
  }
  return { memory, events, commands, turn }
}

test('a memory that is off stays off, and a service without it goes without, for however long the settings are held', onlyWindows, async () => {
  for (const ms of [300, 700, 3000]) {
    const dir = place()
    const file = path.join(dir, 'settings.json')
    writeFileSync(file, JSON.stringify(OFF))
    setTimeout(hold(file), ms)
    const { memory, turn, commands } = memoryAt(dir)
    const { prompt, has } = await turn()
    assert.deepEqual([prompt, has('remember'), has('recall'), commands], [undefined, false, false, []])
    await memory.setBudget(8000)
    assert.deepEqual(json(file), { ...OFF, budget: 8000 })
  }

  // Held until the app has given up: off, whatever it is, and nothing is written.
  for (const settings of [OFF, ON]) {
    const dir = place()
    const file = path.join(dir, 'settings.json')
    writeFileSync(file, JSON.stringify(settings))
    const free = hold(file)
    const { told, kept } = listener(SOON)
    const { memory, turn, events, commands } = memoryAt(dir, kept)
    assert.equal(memory.modeOf('cloud'), 'off', 'before anything was read')
    assert.equal((await memory.state()).unread, true)
    const { prompt, has } = await turn()
    assert.deepEqual([(await memory.state()).enabled, memory.modeOf('cloud'), prompt, has('remember'), has('recall'), commands], [false, 'off', undefined, false, false, []])
    for (const change of [() => memory.setEnabled(true), () => memory.setEnabled(false), () => memory.setBudget(1000), () => memory.setProviderMode('cloud', 'ro')]) {
      await assert.rejects(change(), said(notSaved('memory')))
    }
    assert.deepEqual([told, readdirSync(dir)], [['unread'], ['settings.json']])
    events.length = 0
    free()
    await until(() => told.includes('read after all'))
    assert.deepEqual([events, json(file), (await memory.state()).unread], [[{ type: 'changed' }], settings, undefined])
    assert.deepEqual([(await memory.state()).enabled, commands.length, memory.modeOf('cloud'), memory.modeOf('not-this-one')], settings.enabled ? [true, 1, 'rw', 'off'] : [false, 0, 'off', 'off'])
  }
})

test('a memory whose settings are broken is off, now and at the next start, and what they held is kept', async () => {
  giveUpSoon()
  for (const [what, text] of Object.entries(broken(JSON.stringify(ON)))) {
    const dir = place()
    const file = path.join(dir, 'settings.json')
    writeFileSync(file, text)
    const { told, kept } = listener()
    const { memory, commands, turn } = memoryAt(dir, kept)
    await memory.init()
    assert.deepEqual([(await memory.state()).enabled, memory.modeOf('cloud'), commands, (await turn()).prompt], [false, 'off', [], undefined], what)
    assert.deepEqual([told, beside(file), json(file).enabled], [[`broken: ${text}`], [text], false])
    const next = memoryAt(dir)
    assert.equal((await next.memory.state()).enabled, false)
    // The person can switch it on again, as ever.
    assert.equal((await next.memory.setEnabled(true)).enabled, true)
    assert.equal((await memoryAt(dir).memory.state()).enabled, true)
  }
  // None at all is how it comes.
  assert.equal((await memoryAt(place()).memory.state()).enabled, true)
})

test('a change of the memory’s settings counts once it is written down, and two at once are both kept', onlyWindows, async () => {
  const dir = place()
  const file = path.join(dir, 'settings.json')
  writeFileSync(file, JSON.stringify(ON))
  const { memory, events, commands } = memoryAt(dir)
  await memory.init()
  giveUpSoon()
  const free = hold(file, 'shared')
  try {
    await assert.rejects(memory.setEnabled(false), said(notSaved('memory')))
    assert.deepEqual([(await memory.state()).enabled, commands.length, events], [true, 1, []])
  } finally {
    free()
  }
  assert.deepEqual(json(file), ON)
  await Promise.all([memory.setEnabled(false), memory.setBudget(1000), memory.setProviderMode('cloud', 'ro')])
  assert.deepEqual(json(file), { enabled: false, budget: 1000, providers: { 'not-this-one': 'off', cloud: 'ro' } })
})

test('a note that is held is not shown, and not gone: it stays with its conversation, and nothing is written over it', onlyWindows, async (t) => {
  const dir = place()
  const { memory, turn } = memoryAt(dir)
  const held = await memory.save({ scope: 'global', kind: 'user', text: 'The held note' })
  const other = await memory.save({ scope: 'workspace', workspace: WORKSPACE, kind: 'project', text: 'The other note' })
  const file = path.join(dir, 'global', `${held.id}.md`)
  const before = readFileSync(file)
  assert.match((await turn()).prompt ?? '', /The held note/)
  const snapshot = path.join(dir, 'snapshots', 'one.json')
  const seen = json(snapshot) as MemorySnapshot

  // Nobody can tell what it says by now, nor whether this service may still see it.
  const shows = (prompt: string | undefined): boolean[] => ['The held note', 'The other note'].map((text) => prompt?.includes(text) ?? false)
  const free = hold(file)
  let resumed: (name: string, args: object) => Promise<string>
  try {
    const { prompt, call } = await turn()
    resumed = call
    assert.deepEqual(shows(prompt), [false, true])
    assert.deepEqual(json(snapshot), seen, 'and it stays with the conversation')
    assert.deepEqual(shows((await turn('two')).prompt), [false, true])

    // The model is told that it is there, and cannot change it.
    for (const [name, args] of [
      ['recall', { name: held.id }],
      ['forget', { name: held.id }],
      ['remember', { text: 'x', kind: 'user', replaces: held.id }]
    ] as const) {
      assert.match(await call(name, args), /is there, but its file cannot be read right now/, name)
    }
    // Nor can the person, who is told so.
    await assert.rejects(memory.save({ id: held.id, scope: 'global', kind: 'user', text: 'x' }), said(NOTE_HELD))
    await assert.rejects(memory.remove({ id: held.id, scope: 'global' }), said(NOTE_HELD))
    await assert.rejects(memory.confirm(held.id), said(NOTE_HELD))
    const listing = await memory.list(WORKSPACE, null)
    assert.deepEqual([listing.global, listing.workspaces.map((w) => w.entries.map((entry) => entry.id)), listing.unread], [[], [[other.id]], true])

    // A new note gets another name, even where the one drawn first is that of the held note.
    const letters = 'abcdefghijkmnpqrstuvwxyz23456789'
    let draws = 0
    const random = t.mock.method(globalThis.crypto, 'getRandomValues', (bytes: Uint8Array) => {
      const drawn = draws++ < 1 ? held.id : 'zzzz'
      bytes.forEach((_byte, i) => (bytes[i] = letters.indexOf(drawn[i])))
      return bytes
    })
    assert.equal((await memory.save({ scope: 'global', kind: 'user', text: 'A new note' })).id, 'zzzz')
    random.mock.restore()
    assert.equal(draws, 2)
  } finally {
    free()
  }
  assert.ok(readFileSync(file).equals(before))
  assert.equal('unread' in (await memory.list(WORKSPACE, null)), false)
  // In a turn that began while it was held, the model asks before it changes the note: it may be the person's.
  assert.match(await resumed('forget', { name: held.id }), /denied/)
  assert.match(await resumed('remember', { text: 'x', kind: 'user', replaces: held.id }), /denied/)
  assert.match(await resumed('forget', { name: 'abcd' }), /There is no note/)
  assert.deepEqual(shows((await turn()).prompt), [true, true], 'the conversation goes on with it')
})

test('a note that was made local while its conversation goes on is never shown to another service, also while it is held', onlyWindows, async () => {
  const dir = place()
  const { memory, turn } = memoryAt(dir)
  const note = await memory.save({ scope: 'global', kind: 'user', text: 'The private note' })
  assert.match((await turn()).prompt ?? '', /The private note/)
  await memory.save({ id: note.id, scope: 'global', kind: 'user', text: 'The private note', localOnly: true })
  const free = hold(path.join(dir, 'global', `${note.id}.md`))
  try {
    assert.doesNotMatch((await turn()).prompt ?? '', /The private note/)
  } finally {
    free()
  }
  assert.doesNotMatch((await turn()).prompt ?? '', /The private note/)
})

test('what was deleted can be brought back once nothing is held, and a note that came in its place is never written over', onlyWindows, async () => {
  const dir = place()
  const { memory } = memoryAt(dir)
  const note = await memory.save({ scope: 'global', kind: 'user', text: 'Deleted' })
  const change = await memory.remove({ id: note.id, scope: 'global' })
  const file = path.join(dir, 'global', `${note.id}.md`)
  // Another note of the same name, as another program may put one there.
  writeFileSync(file, 'in its place')
  const free = hold(file)
  try {
    await assert.rejects(memory.undo(change), said(NOTE_HELD))
  } finally {
    free()
  }
  assert.equal(readFileSync(file, 'utf8'), 'in its place')
  rmSync(file)
  assert.equal(await memory.undo(change), true)
  assert.match(readFileSync(file, 'utf8'), /Deleted/)
})

test('the list of a conversation that is held is not begun anew, nor is the file that says which workspace notes are of', onlyWindows, async () => {
  const dir = place()
  const { memory, turn } = memoryAt(dir)
  await memory.save({ scope: 'workspace', workspace: WORKSPACE, kind: 'project', text: 'The first note' })
  await turn()
  const snapshot = path.join(dir, 'snapshots', 'one.json')
  const seen = readFileSync(snapshot)
  const [folder] = readdirSync(path.join(dir, 'workspaces'))
  const workspace = path.join(dir, 'workspaces', folder, 'workspace.json')
  // As no other version of the app writes it: so it can be told whether it was written.
  writeFileSync(workspace, JSON.stringify({ folder: WORKSPACE, more: true }))

  const frees = [hold(snapshot), hold(workspace)]
  try {
    // This turn sees the notes as they are.
    const { prompt, call } = await turn()
    assert.match(prompt ?? '', /The first note/)
    assert.match(await call('remember', { text: 'The second note', kind: 'project' }), /^Saved as note/)
    const listing = await memory.list(WORKSPACE, null)
    assert.deepEqual([listing.workspaces, listing.unread], [[], true])
  } finally {
    for (const free of frees) free()
  }
  assert.ok(readFileSync(snapshot).equals(seen))
  assert.deepEqual(json(workspace), { folder: WORKSPACE, more: true })
  assert.equal((await memory.list(WORKSPACE, null)).workspaces[0].entries.length, 2)
  const { prompt } = await turn()
  assert.ok(prompt?.includes('The first note') && !prompt.includes('The second note'), 'the conversation goes on with what it saw')

  // Broken, it is made again: it held nothing else.
  giveUpSoon()
  writeFileSync(workspace, '{')
  await memory.save({ scope: 'workspace', workspace: WORKSPACE, kind: 'project', text: 'The third note' })
  assert.deepEqual(json(workspace), { folder: WORKSPACE })
})

test('of the notes a conversation saw, those that are gone go and those that cannot be read stay', () => {
  const entry = (id: string, more: Partial<MemoryEntry> = {}): MemoryEntry => ({ id, scope: 'global', kind: 'user', text: id, created: 1, updated: 1, ...more })
  const first = refreshSnapshot(null, ['a', 'b', 'c'].map((id) => entry(id)), 10).snapshot
  const ids = (snapshot: MemorySnapshot): string[] => snapshot.entries.map((seen) => seen.id)
  const now = refreshSnapshot(first, [entry('a')], 20, ['b', 'other'])
  assert.deepEqual([ids(now.snapshot), now.changed], [['a', 'b'], true])
  const same = refreshSnapshot(first, [entry('a'), entry('c')], 20, ['b'])
  assert.deepEqual([same.snapshot, same.changed], [first, false])
})

// ───────────────────────── The plugins ─────────────────────────

const PLUGINS = { one: { enabled: true, config: { token: 'old' } }, two: { enabled: true } }

async function pluginsAt(dir: string, kept?: KeptFileTold, tell = (): void => {}) {
  const file = path.join(dir, 'plugins.json')
  for (const id of ['one', 'two', 'three']) {
    mkdirSync(path.join(dir, 'plugins', id), { recursive: true })
    writeFileSync(path.join(dir, 'plugins', id, 'package.json'), JSON.stringify({ name: id, version: '1.0.0', type: 'module' }))
    writeFileSync(path.join(dir, 'plugins', id, 'index.js'), `export function apply() { globalThis.keptFilesTest.push('${id}') }\n`)
  }
  const starts: string[] = []
  Object.assign(globalThis, { keptFilesTest: starts })
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const kernel = await createKernel({ tools })
  let changed = 0
  const manager = new PluginManager({ root: kernel.root, tools, dir: path.join(dir, 'plugins'), stateFile: file, changed: () => (changed++, tell()), ...(kept ? { kept } : {}) })
  const on = async (): Promise<string[]> => (await manager.list()).filter((plugin) => plugin.enabled && plugin.status === 'active').map((plugin) => plugin.id)
  return { manager, starts, on, changed: () => changed, stop: () => manager.dispose() }
}

test('the plugins that are on, and their configs, are never lost, for however long their file is held', onlyWindows, async () => {
  for (const ms of [300, 700, 3000]) {
    const dir = place()
    const file = path.join(dir, 'plugins.json')
    writeFileSync(file, JSON.stringify(PLUGINS))
    setTimeout(hold(file), ms)
    const { manager, on, stop } = await pluginsAt(dir)
    await manager.init()
    assert.deepEqual(await on(), ['one', 'two'], `held for ${ms} ms`)
    await manager.setEnabled('three', true)
    assert.deepEqual(json(file), { ...PLUGINS, three: { enabled: true } })
    await stop()
  }

  // Held until the app has given up: none is started, nothing is changed, and they start by themselves once it can be read.
  for (const press of [false, true]) {
    const dir = place()
    const file = path.join(dir, 'plugins.json')
    writeFileSync(file, JSON.stringify(PLUGINS))
    const free = hold(file)
    // Pressed at once, the switch is what reads the file.
    const { told, kept } = listener({ ...SOON, pause: press ? 60_000 : SOON.pause })
    const { manager, on, starts, changed, stop } = await pluginsAt(dir, kept)
    await manager.init()
    assert.deepEqual([starts, await on(), told, manager.configOf('one')], [[], [], ['unread'], {}])
    await assert.rejects(manager.setEnabled('three', true), said(notSaved('plugins')))
    await assert.rejects(manager.setConfig('one', { token: 'new' }))
    free()
    assert.deepEqual(json(file), PLUGINS)
    if (press) await manager.setEnabled('three', true)
    await until(() => changed() > 0)
    assert.deepEqual(told, ['unread', 'read after all'])
    assert.deepEqual([await on(), [...starts].sort(), manager.configOf('one')], press ? [['one', 'three', 'two'], ['one', 'three', 'two'], { token: 'old' }] : [['one', 'two'], ['one', 'two'], { token: 'old' }])
    assert.deepEqual(json(file), press ? { ...PLUGINS, three: { enabled: true } } : PLUGINS)
    await stop()
  }
})

test('plugins that start late can be switched, also where the page cannot be told of them', onlyWindows, async () => {
  giveUpSoon()
  const dir = place()
  const file = path.join(dir, 'plugins.json')
  writeFileSync(file, JSON.stringify(PLUGINS))
  const { told, kept } = listener(SOON)
  const { manager, on, changed, stop } = await pluginsAt(dir, kept, () => {
    throw new Error('the window is gone')
  })
  const free = hold(file)
  await manager.init()
  free()
  await until(() => changed() > 0)
  assert.deepEqual([told, await on()], [['unread', 'read after all'], ['one', 'two']])
  await manager.setEnabled('two', false)
  assert.deepEqual([await on(), json(file).two], [['one'], { enabled: false }])
  await stop()
})

test('where the file of the plugins is broken, all of them are off, what it held is kept, and switches are saved again', async () => {
  giveUpSoon()
  for (const [what, text] of Object.entries(broken(JSON.stringify(PLUGINS)))) {
    const dir = place()
    const file = path.join(dir, 'plugins.json')
    writeFileSync(file, text)
    const { told, kept } = listener()
    const { manager, on, starts, stop } = await pluginsAt(dir, kept)
    await manager.init()
    assert.deepEqual([starts, await on(), told, beside(file), json(file)], [[], [], [`broken: ${text}`], [text], {}], what)
    await manager.setEnabled('two', true)
    assert.deepEqual([json(file), starts], [{ two: { enabled: true } }, ['two']])
    await stop()
  }
})

test('a switch that cannot be written down does not count: the plugin stays as it is', onlyWindows, async () => {
  const dir = place()
  const file = path.join(dir, 'plugins.json')
  writeFileSync(file, JSON.stringify(PLUGINS))
  const { manager, on, starts, stop } = await pluginsAt(dir)
  await manager.init()
  giveUpSoon()
  const free = hold(file, 'shared')
  try {
    await assert.rejects(manager.setEnabled('three', true), said(notSaved('plugins')))
    await assert.rejects(manager.setEnabled('one', false), said(notSaved('plugins')))
    await assert.rejects(manager.setConfig('two', { since: true }), said(notSaved('plugins')))
    assert.deepEqual([await on(), starts], [['one', 'two'], ['one', 'two']])
  } finally {
    free()
  }
  assert.deepEqual(json(file), PLUGINS)
  // The next thing that is saved does not bring those switches along.
  await manager.setConfig('one', { token: 'new' })
  assert.deepEqual(json(file), { one: { enabled: true, config: { token: 'new' } }, two: { enabled: true, config: { since: true } }, three: {} })
  await stop()
})

// ───────────────────────── Updates, and MCP ─────────────────────────

test('while it cannot be read whether the app may look for updates, it does not, and what a look finds is kept later', onlyWindows, async () => {
  const file = path.join(place(), 'updates.json')
  const before = { auto: true, checked: 1_000 }
  writeFileSync(file, JSON.stringify(before))
  const { told, kept } = listener(SOON)
  const events: UpdateEvent[] = []
  let asks = 0
  const updates = new UpdateChecker({
    file,
    kept,
    version: '0.1.0',
    revision: 11,
    now: () => DAY,
    emit: (event) => events.push(event),
    ask: async () => {
      asks++
      return releasesIn([{ tag_name: 'v0.1.0-r.12' }])
    }
  })
  let free = hold(file)
  assert.equal((await updates.check('app')).auto, false)
  assert.equal(asks, 0)
  await assert.rejects(updates.setAuto(false), said(notSaved('updates')))
  assert.equal((await updates.check('person')).finding?.state, 'newer')
  events.length = 0
  free()
  await until(() => told.includes('read after all'))
  assert.equal((await updates.state()).auto, true)
  await until(() => json(file).told !== undefined)
  assert.deepEqual(json(file), { auto: true, checked: DAY, seen: { tag: 'v0.1.0-r.12' }, told: 'v0.1.0-r.12' })
  assert.deepEqual(events.map((event) => event.type === 'state' && event.state.auto), [true])

  // A switch that cannot be written down does not count.
  giveUpSoon()
  free = hold(file, 'shared')
  try {
    await assert.rejects(updates.setAuto(false), said(notSaved('updates')))
    assert.equal((await updates.state()).auto, true)
  } finally {
    free()
  }
  assert.equal((await updates.setAuto(false)).auto, false)
  assert.equal(json(file).auto, false)
})

test('an mcp.json that is held is neither shown as empty nor written over, and its servers connect once it can be read', onlyWindows, async (t) => {
  giveUpSoon()
  const file = path.join(place(), 'mcp.json')
  const config = { mcpServers: { off: { command: 'x', disabled: true } } }
  writeFileSync(file, JSON.stringify(config))
  const told: boolean[] = []
  const make = (): McpManager => new McpManager({ configFile: file, tools: new ToolRegistry(), clientInfo: { name: 'test', version: '0' }, unread: (on) => told.push(on) })
  const manager = make()
  const given = make()
  const free = hold(file)
  // Still waiting for the file as the app is done with it, it connects nothing once it has it.
  const late = make()
  let connecting: Promise<void>
  try {
    for (const one of [manager, given]) await assert.rejects(one.init(), (err) => (err as Error).message.startsWith(notRead('mcp')))
    FILE_WAITS.held = 20_000
    connecting = late.init()
    giveUpSoon()
    assert.ok(manager.loadError?.startsWith(notRead('mcp')))
    await assert.rejects(manager.readConfigText(), (err) => (err as Error).message.startsWith(notRead('mcp')))
    await assert.rejects(manager.saveConfigText(EMPTY_MCP_CONFIG), said(notSaved('mcp')))
    assert.deepEqual([manager.status(), told], [[], [true, true]])
    // One that the app is done with does not go on trying.
    await given.dispose()
    await late.dispose()
  } finally {
    free()
  }
  await connecting
  assert.deepEqual([late.status(), json(file)], [[], config])
  await until(() => told.length === 3)
  assert.deepEqual([told, manager.loadError, JSON.parse(await manager.readConfigText())], [[true, true, false], undefined, config])
  await until(() => manager.status().length === 1)
  assert.deepEqual(given.status(), [])

  // Shown to the person before it is tried again, it is loaded at once.
  const asked = make()
  const again = hold(file)
  await assert.rejects(asked.init())
  again()
  assert.deepEqual(JSON.parse(await asked.readConfigText()), config)
  assert.deepEqual([asked.loadError, asked.status().length, told.slice(3)], [undefined, 1, [true, false]])
  await asked.dispose()

  // Nor is it written over where it is let go only as it would be.
  let writes = 0
  const held = hold(file)
  watchWrites(t, 'mcp.json', () => {
    writes++
    held()
  })
  await assert.rejects(manager.saveConfigText(EMPTY_MCP_CONFIG), said(notSaved('mcp')))
  held()
  assert.deepEqual([writes, json(file)], [0, config])

  // Nor is it written over where it can be read and not be replaced, and that is said in the same words.
  const shared = hold(file, 'shared')
  try {
    await assert.rejects(manager.saveConfigText(EMPTY_MCP_CONFIG), said(notSaved('mcp')))
  } finally {
    shared()
  }
  assert.deepEqual(json(file), config)
  await manager.saveConfigText(EMPTY_MCP_CONFIG)
  assert.deepEqual(json(file), { mcpServers: {} })
  await manager.dispose()
})

// ───────────────────────── What the person is told ─────────────────────────

test('the page is told of each change once, and can have pointed out only what is kept of a broken file', async () => {
  const states: OwnFilesState[] = []
  const own = new OwnFiles((state) => states.push(state))
  assert.deepEqual(own.state(), { unread: [], sessions: 0, broken: [] })
  own.of('memory').unread(false)
  own.missing(0)
  assert.equal(states.length, 0)
  own.of('memory').unread(true)
  own.of('memory').unread(true)
  own.of('plugins').unread(true)
  own.missing('all')
  own.missing('all')
  own.missing(2)
  own.missing(2)
  own.of('memory').unread(false)
  own.of('usage').broken('C:\\kept.json')
  own.of('usage').broken('C:\\kept.json')
  own.of('settings').broken('C:\\other.json', true)
  assert.deepEqual(states.map((state) => [state.unread.join(), state.sessions, state.broken.length]), [
    ['memory', 0, 0],
    ['memory,plugins', 0, 0],
    ['memory,plugins', 'all', 0],
    ['memory,plugins', 2, 0],
    ['plugins', 2, 0],
    ['plugins', 2, 1],
    ['plugins', 2, 2]
  ])
  assert.deepEqual(own.state().broken, [{ file: 'usage', kept: 'C:\\kept.json' }, { file: 'settings', kept: 'C:\\other.json', restored: true }])

  const handled = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const shown: string[] = []
  registerOwnFilesIpc({ handle: (channel, handler) => handled.set(channel, handler) }, own, { show: (file) => shown.push(file), openFolder: async () => void shown.push('the folder') })
  const preload = readFileSync(path.resolve('src/preload/index.ts'), 'utf8')
  assert.deepEqual([...preload.matchAll(/invoke\('(own:[A-Za-z]+)'/g)].map((m) => m[1]).sort(), [...handled.keys()].sort())
  for (const asked of ['C:\\kept.json', 'C:\\Windows\\System32\\cmd.exe', '', null, { kept: 'C:\\kept.json' }, 'C:\\other.json']) handled.get('own:show')!(null, asked)
  await handled.get('own:folder')!(null)
  assert.deepEqual(shown, ['C:\\kept.json', 'C:\\other.json', 'the folder'])
})

test('the notices say what it means for the person, and nothing where it means nothing', () => {
  const all: OwnFile[] = ['settings', 'plugins', 'memory', 'usage', 'updates', 'mcp']
  assert.equal(unreadNotice({ unread: [], sessions: 0 }), null)
  // The settings have the window to themselves, and nobody misses the last look for updates.
  assert.equal(unreadNotice({ unread: ['settings', 'updates'], sessions: 0 }), null)
  const lines = (unread: OwnFile[], sessions: number | 'all' = 0): string[] => unreadNotice({ unread, sessions })?.text.split('\n').slice(1) ?? []
  assert.equal(lines(all).length, 4)
  assert.deepEqual(lines([...all].reverse(), 3), [...lines(all), '· 列表里少了 3 个对话'], 'in the same order, whichever was told of first')
  assert.deepEqual(lines([], 1), ['· 列表里少了 1 个对话'])
  assert.deepEqual(lines([], 'all'), ['· 对话还没有列出来'])
  assert.equal(brokenNotice([]), null)
  for (const file of all.filter((one) => one !== 'mcp')) {
    const text = brokenNotice([{ file: file as Exclude<OwnFile, 'mcp'>, kept: 'x' }])?.text
    assert.ok(text?.includes('坏了'), file)
  }
  const [lost, restored] = [brokenNotice([{ file: 'settings', kept: 'x' }]), brokenNotice([{ file: 'settings', kept: 'x', restored: true }])]
  assert.notEqual(lost?.text, restored?.text)
  // Twice the same is said once.
  assert.equal(brokenNotice([{ file: 'usage', kept: 'x' }, { file: 'usage', kept: 'y' }])?.text, brokenNotice([{ file: 'usage', kept: 'x' }])?.text)
})
