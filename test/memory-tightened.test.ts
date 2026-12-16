// A note of the memory that could be shared when a model on this computer read it, and is kept to
// this computer since: the turns that read it are not sent to another service any more. What tells
// which notes those are is a file of the app's own (main/memory-tightened.ts), written before the
// note is changed, and never taken for empty while it cannot be read.
// Run with: node --test test/memory-tightened.test.ts
import assert from 'node:assert/strict'
import { promises } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { after, afterEach, test } from 'node:test'
import type { TestContext } from 'node:test'
import { compactConversation, runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { FILE_WAITS } from '../src/main/json-file.ts'
import { MEMORY_READ_MAX, historyRange, modelContext } from '../src/main/memory-history.ts'
import { Tightenings } from '../src/main/memory-tightened.ts'
import type { TightenedNotes } from '../src/main/memory-tightened.ts'
import { MemoryService } from '../src/main/memory.ts'
import type { MemoryTurn } from '../src/main/memory.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { COMPACTION_DEFAULTS } from '../src/shared/compaction.ts'
import type { MemoryEvent } from '../src/shared/memory.ts'
import type { AgentEvent, StoredMessage } from '../src/shared/types.ts'
import { hold, onlyWindows } from './kept-hold.ts'
import { tempFolder } from './temp-folders.ts'

const tempDir = (): Promise<string> => tempFolder('starbench-tight-')
const usual = { ...FILE_WAITS }
afterEach(() => Object.assign(FILE_WAITS, usual))
/** For what is held, or broken, until the app has given up: it does so sooner. What it does then is the same. */
const giveUpSoon = (): void => void Object.assign(FILE_WAITS, { held: 300, broken: 50 })
/** A file of its own that gives up soon, and does not try again by itself while a test looks at it. */
const soon = { waits: { first: 100, again: 50, pause: 600_000 } }

const cloud = 'https://cloud.invalid/v1'
const home = 'http://127.0.0.1/v1'
/** The services that are known to be on other computers. */
const remote = new Set(['remote'])
const signal = new AbortController().signal
type User = Extract<StoredMessage, { role: 'user' }>

/** A message of the person's, with the time it was sent, what its turn was told of the memory, and the notes that reached its model. */
const asked = (content: string, at: number, read?: string[], memoryContext: User['memoryContext'] = 'shared'): User =>
  ({ role: 'user', content, memoryContext, at, ...(read ? { memoryRead: read } : {}) })
/** An answer, from the service of that name, or from one nobody knows. */
const said = (content: string, provider?: string): Extract<StoredMessage, { role: 'assistant' }> =>
  ({ role: 'assistant', content, ...(provider ? { origin: { provider, kind: 'openai-chat', model: 'earlier' } } : {}) })
const kept = (notes: Record<string, number>, before: number | null = null): TightenedNotes => ({ notes: new Map(Object.entries(notes)), before })
/** What is told of the notes that are kept back, as plain data. */
const plain = (told: TightenedNotes | 'unknown'): unknown => (told === 'unknown' ? told : { notes: Object.fromEntries(told.notes), before: told.before })
const onDisk = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, 'utf8'))
/**
 * The file as the app writes it: the notes by name with the last time each was kept back, which is
 * all an earlier version reads of it, and where each was, with the notes that hold everywhere
 * unless `where` says otherwise.
 */
const written = (notes: Record<string, number>, { before, where = {} }: { before?: number; where?: Record<string, Record<string, number>> } = {}): unknown => ({
  version: 1,
  ...(before === undefined ? {} : { before }),
  notes,
  ...(Object.keys(notes).length ? { where: Object.fromEntries(Object.entries(notes).map(([id, at]) => [id, where[id] ?? { global: at }])) } : {})
})

// ───────────────────────── The file ─────────────────────────

test('what is kept back is written down with its time, read again by the next run, and gone once the note is shared again', async () => {
  const file = path.join(await tempDir(), 'tightened.json')
  let clock = 1000
  const first = new Tightenings({ file, now: () => clock })
  assert.deepEqual(plain(await first.told()), { notes: {}, before: null })
  await first.lift('abcd', 'global')
  await assert.rejects(readFile(file), { code: 'ENOENT' }, 'nothing is written while nothing is kept back')
  await first.note('abcd', 'global')
  clock = 2000
  await first.note('efgh', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 1000, efgh: 2000 }))
  // What is told is a copy: whoever is told cannot change what is kept.
  const told = await first.told()
  assert.ok(told !== 'unknown')
  ;(told.notes as Map<string, number>).clear()
  assert.deepEqual(plain(await first.told()), { notes: { abcd: 1000, efgh: 2000 }, before: null })

  clock = 9000
  const second = new Tightenings({ file, now: () => clock })
  assert.deepEqual(plain(await second.told()), { notes: { abcd: 1000, efgh: 2000 }, before: null })
  // Kept back once more: from now on, as a turn may have read it in between.
  await second.note('abcd', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 9000, efgh: 2000 }))
  await second.lift('efgh', 'global')
  await second.lift('none', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 9000 }))
  assert.deepEqual(plain(await new Tightenings({ file, now: () => clock }).told()), { notes: { abcd: 9000 }, before: null })
})

test('a file that is broken, or not as the app writes it, names no note for sure: all that was read before counts, and that time stays', async () => {
  giveUpSoon()
  const cases: [name: string, text: string, notes: Record<string, number>][] = [
    ['no JSON', '{"version": 1, "notes": {"abcd": 10', {}],
    ['a list', '[]', {}],
    ['notes that are no names with times', '{"version":1,"notes":5}', {}],
    ['notes that are a list', '{"version":1,"notes":["abcd"]}', {}],
    ['no notes at all', '{"version":1}', {}],
    ['a time that is none', '{"version":1,"notes":{"abcd":10,"efgh":"soon","ijkl":null}}', { abcd: 10 }],
    ['a time before which all counts that is none', '{"version":1,"before":"x","notes":{"abcd":10}}', { abcd: 10 }],
    ['places that are no names with times', '{"version":1,"notes":{"abcd":10},"where":[]}', { abcd: 10 }],
    ['the places of a note that are none', '{"version":1,"notes":{"abcd":10},"where":{"abcd":"global"}}', { abcd: 10 }],
    ['a place with a time that is none', '{"version":1,"notes":{"abcd":10},"where":{"abcd":{"global":"x"}}}', { abcd: 10 }],
    ['the places of a note that is not named', '{"version":1,"notes":{"abcd":10},"where":{"abcd":{"?":10},"efgh":{"global":10}}}', { abcd: 10 }]
  ]
  for (const [name, text, notes] of cases) {
    const dir = await tempDir()
    const file = path.join(dir, 'tightened.json')
    await writeFile(file, text)
    let clock = 5000
    const first = new Tightenings({ file, now: () => clock })
    assert.deepEqual(plain(await first.told()), { notes, before: 5000 }, name)
    const where = { abcd: { '?': 10 } }
    assert.deepEqual(await onDisk(file), written(notes, { before: 5000, where }), `${name}: written anew`)
    // What it held is kept beside it, like that of every broken file of the app's own.
    const beside = (await readdir(dir)).filter((other) => other !== 'tightened.json')
    assert.equal(beside.length, 1, name)
    assert.match(beside[0], /^tightened\.broken-.*\.json$/, name)
    assert.equal(await readFile(path.join(dir, beside[0]), 'utf8'), text, name)
    clock = 8000
    const second = new Tightenings({ file, now: () => clock })
    assert.deepEqual(plain(await second.told()), { notes, before: 5000 }, `${name}: the next run`)
    // And a note that is kept back then is written down with the rest.
    await second.note('wxyz', 'global')
    assert.deepEqual(await onDisk(file), written({ ...notes, wxyz: 8000 }, { before: 5000, where }), name)
    assert.equal((await readdir(dir)).length, 2, `${name}: kept once`)
  }
  // One that is as the app writes it is left as it is.
  const file = path.join(await tempDir(), 'tightened.json')
  const whole = '{"version":1,"before":7,"notes":{"abcd":10}}'
  await writeFile(file, whole)
  assert.deepEqual(plain(await new Tightenings({ file, now: () => 5000 }).told()), { notes: { abcd: 10 }, before: 7 })
  assert.equal(await readFile(file, 'utf8'), whole)
  assert.deepEqual(await readdir(path.dirname(file)), ['tightened.json'])
})

test('a file that is not as the app writes it is not written to while what it held cannot be kept beside it', async (t) => {
  giveUpSoon()
  const dir = await tempDir()
  const file = path.join(dir, 'tightened.json')
  const text = '{"version":1,"notes":{"abcd":10,"efgh":"soon"}}'
  await writeFile(file, text)
  // What it held cannot be kept: the file that is to hold it cannot be made.
  const open = promises.open.bind(promises)
  let refused = 0
  const keeping = t.mock.method(promises, 'open', async (...given: Parameters<typeof open>) => {
    if (path.basename(String(given[0])).startsWith('tightened.broken-')) {
      refused++
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    }
    return open(...given)
  })
  let clock = 5000
  const kept = new Tightenings({ file, now: () => clock })
  // All that was read up to now counts: nobody can tell what the file would have said.
  assert.deepEqual(plain(await kept.told()), { notes: { abcd: 10 }, before: 5000 })
  await assert.rejects(kept.note('wxyz', 'global'), /could not be put in order/)
  await kept.lift('abcd', 'global')
  assert.ok(refused > 0)
  assert.equal(await readFile(file, 'utf8'), text, 'nothing was written over it')
  assert.deepEqual(await readdir(dir), ['tightened.json'])
  assert.deepEqual(plain(await kept.told()), { notes: { abcd: 10 }, before: 5000 })
  keeping.mock.restore()
  // Once it can be kept, the file is put in order, and a note is written down in it again.
  clock = 6000
  await kept.note('wxyz', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 10, wxyz: 6000 }, { before: 5000, where: { abcd: { '?': 10 } } }))
  const beside = (await readdir(dir)).filter((other) => other !== 'tightened.json')
  assert.equal(beside.length, 1)
  assert.equal(await readFile(path.join(dir, beside[0]), 'utf8'), text)
})

test('where there is no file, it is asked once whether notes were kept back all the same: where they may have been, all that was read up to then counts', async () => {
  // None: nothing counts. That is written down as well: from then on there is a file, and nothing is asked.
  let times = 0
  const none = path.join(await tempDir(), 'tightened.json')
  const without = new Tightenings({ file: none, now: () => 5000, unwritten: async () => (times++, false) })
  assert.deepEqual(plain(await without.told()), { notes: {}, before: null })
  assert.deepEqual(plain(await without.told()), { notes: {}, before: null })
  assert.equal(times, 1)
  assert.deepEqual(await onDisk(none), { version: 1, notes: {} })
  const refuse = async (): Promise<boolean> => assert.fail('asked although there is a file')
  assert.deepEqual(plain(await new Tightenings({ file: none, now: () => 8000, unwritten: refuse }).told()), { notes: {}, before: null })
  // One is kept back already, or nobody can tell: all that was read up to now counts.
  const cases: [name: string, unwritten: () => Promise<boolean>][] = [
    ['one is kept back', async () => true],
    ['that cannot be told', async () => Promise.reject(new Error('a note cannot be read'))]
  ]
  for (const [name, unwritten] of cases) {
    const dir = await tempDir()
    const file = path.join(dir, 'tightened.json')
    let clock = 5000
    const first = new Tightenings({ file, now: () => clock, unwritten })
    assert.deepEqual(plain(await first.told()), { notes: {}, before: 5000 }, name)
    assert.deepEqual(await onDisk(file), { version: 1, before: 5000, notes: {} }, name)
    assert.deepEqual(await readdir(dir), ['tightened.json'], `${name}: there was nothing to keep beside it`)
    // The next run reads that, and asks nothing.
    clock = 8000
    const second = new Tightenings({ file, now: () => clock, unwritten: refuse })
    assert.deepEqual(plain(await second.told()), { notes: {}, before: 5000 }, name)
    await second.note('abcd', 'global')
    assert.deepEqual(await onDisk(file), written({ abcd: 8000 }, { before: 5000 }), name)
  }
  // Who asks nothing writes nothing before a note is kept back.
  const quiet = path.join(await tempDir(), 'tightened.json')
  assert.deepEqual(plain(await new Tightenings({ file: quiet, now: () => 5000 }).told()), { notes: {}, before: null })
  assert.deepEqual(await readdir(path.dirname(quiet)), [])
})

test('what counts from the first look on is told although it cannot be written down yet, and no note is written down before it is', async (t) => {
  const dir = await tempDir()
  const file = path.join(dir, 'tightened.json')
  // The file cannot be made: it is written beside its place first, and that is refused.
  const open = promises.open.bind(promises)
  let refused = 0
  const writing = t.mock.method(promises, 'open', async (...given: Parameters<typeof open>) => {
    if (path.basename(String(given[0])).startsWith('tightened.json.')) {
      refused++
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    }
    return open(...given)
  })
  let clock = 5000
  let times = 0
  const record = new Tightenings({ file, now: () => clock, unwritten: async () => (times++, true) })
  assert.deepEqual(plain(await record.told()), { notes: {}, before: 5000 })
  clock = 6000
  await assert.rejects(record.note('abcd', 'global'), /could not be put in order/)
  assert.deepEqual(plain(await record.told()), { notes: {}, before: 5000 }, 'the time stays the first')
  assert.ok(refused > 0)
  assert.deepEqual(await readdir(dir), [])
  writing.mock.restore()
  await record.note('abcd', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 6000 }, { before: 5000 }))
  assert.equal(times, 1)
})

test('more notes than are kept by name: the oldest go, and all that was read before they were kept back counts', async () => {
  const file = path.join(await tempDir(), 'tightened.json')
  let clock = 0
  const two = new Tightenings({ file, now: () => clock, max: 2 })
  for (const [id, at] of [['aaaa', 100], ['bbbb', 200], ['cccc', 300]] as const) {
    clock = at
    await two.note(id, 'global')
  }
  assert.deepEqual(plain(await two.told()), { notes: { bbbb: 200, cccc: 300 }, before: 100 })
  clock = 400
  await two.note('dddd', 'global')
  assert.deepEqual(await onDisk(file), written({ cccc: 300, dddd: 400 }, { before: 200 }))
  // One that is kept back again is the newest, and stays.
  clock = 500
  await two.note('cccc', 'workspace-0123456789')
  clock = 600
  await two.note('eeee', 'global')
  assert.deepEqual(await onDisk(file), written({ cccc: 500, eeee: 600 }, { before: 400, where: { cccc: { global: 300, 'workspace-0123456789': 500 } } }))
  // A file that holds more than a run keeps.
  assert.deepEqual(plain(await new Tightenings({ file, now: () => clock, max: 1 }).told()), { notes: { eeee: 600 }, before: 500 })
})

test('while the file is held, nobody is told which notes are kept back, none is written down, and nothing is written over it', onlyWindows, async () => {
  giveUpSoon()
  const file = path.join(await tempDir(), 'tightened.json')
  await writeFile(file, JSON.stringify(written({ abcd: 10 })))
  const record = new Tightenings({ file, now: () => 50, kept: soon })
  const free = hold(file)
  try {
    assert.equal(await record.told(), 'unknown')
    await assert.rejects(record.note('efgh', 'global'), /cannot be read right now/)
    await record.lift('abcd', 'global')
    await record.move('abcd', 'global', 'workspace-0123456789')
    assert.equal(await record.told(), 'unknown')
  } finally {
    free()
  }
  assert.deepEqual(plain(await record.told()), { notes: { abcd: 10 }, before: null })
  await record.note('efgh', 'global')
  assert.deepEqual(await onDisk(file), written({ abcd: 10, efgh: 50 }))
})

test('where it cannot be written down, all is as it was: no note is taken for kept back, and one that is shared again stays written down', onlyWindows, async () => {
  giveUpSoon()
  const file = path.join(await tempDir(), 'tightened.json')
  await writeFile(file, JSON.stringify(written({ abcd: 10 })))
  const record = new Tightenings({ file, now: () => 50, kept: soon, max: 1 })
  assert.deepEqual(plain(await record.told()), { notes: { abcd: 10 }, before: null })
  // Open elsewhere: it can be read, and not replaced.
  const free = hold(file, 'shared')
  try {
    await assert.rejects(record.note('efgh', 'global'))
    assert.deepEqual(plain(await record.told()), { notes: { abcd: 10 }, before: null }, 'nor is the oldest gone, or the time before which all counts another')
    await record.lift('abcd', 'global')
    await record.move('abcd', 'global', 'workspace-0123456789')
    assert.deepEqual(plain(await record.told()), { notes: { abcd: 10 }, before: null })
  } finally {
    free()
  }
  assert.deepEqual(await onDisk(file), written({ abcd: 10 }))
  await record.lift('abcd', 'global')
  await record.note('efgh', 'global')
  assert.deepEqual(await onDisk(file), written({ efgh: 50 }))
})

test('a note that can be shared again takes away what was written down of itself, not of another of its name in another place', async () => {
  const file = path.join(await tempDir(), 'tightened.json')
  let clock = 1000
  const record = new Tightenings({ file, now: () => clock })
  await record.note('abcd', 'workspace-a')
  clock = 2000
  await record.note('abcd', 'workspace-b')
  assert.deepEqual(plain(await record.told()), { notes: { abcd: 2000 }, before: null }, 'told by the name, with the last time')
  assert.deepEqual(await onDisk(file), written({ abcd: 2000 }, { where: { abcd: { 'workspace-a': 1000, 'workspace-b': 2000 } } }))
  await record.lift('abcd', 'global')
  assert.deepEqual(plain(await record.told()), { notes: { abcd: 2000 }, before: null }, 'none of that name was kept back there')
  await record.lift('abcd', 'workspace-b')
  assert.deepEqual(plain(await record.told()), { notes: { abcd: 1000 }, before: null })
  // Moved to another place, kept to this computer as before.
  await record.move('abcd', 'workspace-a', 'global')
  await record.move('abcd', 'workspace-b', 'workspace-c')
  await record.lift('abcd', 'workspace-a')
  assert.deepEqual(await onDisk(file), written({ abcd: 1000 }), 'it is with the notes that hold everywhere now, and what was told of none is as it was')
  assert.deepEqual(plain(await new Tightenings({ file, now: () => clock }).told()), { notes: { abcd: 1000 }, before: null }, 'the next run')
  await record.lift('abcd', 'global')
  assert.deepEqual(await onDisk(file), { version: 1, notes: {} })
})

test('where an earlier version wrote notes down by their names alone, where they are is found out once every note can be read, and what is nowhere stays', async () => {
  const file = path.join(await tempDir(), 'tightened.json')
  const text = '{"version":1,"notes":{"abcd":10,"efgh":20,"ijkl":30}}'
  await writeFile(file, text)
  const here = new Map([['abcd', ['workspace-a', 'workspace-b']], ['efgh', ['global']], ['wxyz', ['global']]])
  let whole = false
  let times = 0
  const ask = async () => (times++, { places: here, whole })
  // Not while one cannot be read: it may be the one.
  const first = new Tightenings({ file, now: () => 50, places: ask })
  assert.deepEqual(plain(await first.told()), { notes: { abcd: 10, efgh: 20, ijkl: 30 }, before: null })
  await first.told()
  assert.equal(times, 1, 'asked once for what is told, not for each message')
  assert.equal(await readFile(file, 'utf8'), text, 'nothing is written while nothing is known')
  // Before a note is changed it is asked again: while it is still kept to this computer, where it is can be found.
  whole = true
  await first.settle()
  assert.equal(times, 2)
  const found = { abcd: { 'workspace-a': 10, 'workspace-b': 10 }, efgh: { global: 20 }, ijkl: { '': 30 } }
  assert.deepEqual(await onDisk(file), written({ abcd: 10, efgh: 20, ijkl: 30 }, { where: found }), 'only what was written down, with every place it may have been')
  await first.settle()
  assert.equal(times, 2, 'once that is known, nothing is asked')
  // Whose ijkl was, nobody can tell any more: no note of that name that can be shared again takes it away.
  for (const place of ['global', 'workspace-a', 'workspace-b']) for (const id of ['abcd', 'efgh', 'ijkl']) await first.lift(id, place)
  assert.deepEqual(await onDisk(file), written({ ijkl: 30 }, { where: { ijkl: { '': 30 } } }))
  const refuse = async () => assert.fail('asked although that is told')
  assert.deepEqual(plain(await new Tightenings({ file, now: () => 50, places: refuse }).told()), { notes: { ijkl: 30 }, before: null }, 'the next run')
  // One that cannot be told counts like one that cannot be read.
  await writeFile(file, text)
  const unable = new Tightenings({ file, now: () => 50, places: async () => Promise.reject(new Error('a folder cannot be looked into')) })
  await unable.settle()
  await unable.lift('abcd', 'workspace-a')
  assert.deepEqual(plain(await unable.told()), { notes: { abcd: 10, efgh: 20, ijkl: 30 }, before: null })
  assert.equal(await readFile(file, 'utf8'), text)
})

// ───────────────────────── Which turns count ─────────────────────────

test('a turn counts where it read a note that is kept to this computer since, and was answered on this computer', () => {
  const record = kept({ abcd: 100 })
  /** What is sent of a conversation with the next message, to a service elsewhere unless `to` says otherwise. */
  const sent = (messages: StoredMessage[], tightened: TightenedNotes | 'unknown' | undefined = record, to = cloud): ReturnType<typeof historyRange> => {
    const current = asked('now', 900, undefined, 'none')
    return historyRange([...messages, current], to, 'allowed', remote, current, tightened)
  }
  const all = { start: 0 }
  /** Nothing of a conversation of that many messages: the service sees the next message and what follows. */
  const none = (messages: number): ReturnType<typeof historyRange> => ({ start: messages + 1, reason: 'local' })
  const atHome = [asked('q', 50, ['abcd']), said('a', 'home')]

  assert.deepEqual(sent(atHome), none(2))
  assert.deepEqual(sent([asked('q', 50, ['abcd']), said('a')]), none(2), 'answered by nobody that is known')
  assert.deepEqual(sent([asked('q', 50, ['abcd']), said('a', 'removed')]), none(2), 'answered by a service that is not there any more')
  assert.deepEqual(sent([asked('q', 50, ['wxyz', 'abcd']), said('a', 'home')]), none(2))
  assert.deepEqual(sent([asked('q', 50, ['abcd']), said('a', 'remote'), said('b', 'home')]), none(3), 'one answer of the turn is enough')
  assert.deepEqual(sent([asked('p', 10, ['wxyz']), said('a', 'home'), asked('q', 50, ['abcd']), said('b', 'home')]), none(4), 'a later turn')
  // Not these.
  assert.deepEqual(sent([asked('q', 50, ['abcd']), said('a', 'remote')]), all, 'a service elsewhere answered: it has had it already')
  assert.deepEqual(sent([asked('q', 50, ['wxyz']), said('a', 'home')]), all, 'another note')
  assert.deepEqual(sent([asked('q', 50, ['abcd'])]), all, 'not answered: nothing of the note is in the conversation')
  assert.deepEqual(sent([asked('q', 50, ['abcd'], 'none'), said('a', 'home')]), all, 'nothing of the memory went out with it')
  assert.deepEqual(sent(atHome, kept({})), all, 'no note is kept back')
  const unasked = asked('now', 900, undefined, 'none')
  assert.deepEqual(historyRange([...atHome, unasked], cloud, 'allowed', remote, unasked), all, 'asked without what is kept back, as before')
  assert.deepEqual(sent(atHome, record, home), all, 'to a model on this computer')
  // The message that is being sent is not looked at: nothing was answered to it yet.
  const current = asked('now', 50, ['abcd'])
  assert.deepEqual(historyRange([current], cloud, 'allowed', remote, current, record), all)
  // Only from where the history of the services elsewhere begins.
  const boundary: User = { ...asked('the first to go elsewhere', 120, undefined, 'none'), memoryContextStart: { model: 'm', reason: 'local' } }
  assert.deepEqual(sent([...atHome, boundary, said('c', 'remote')]), { start: 2 })

  // A turn that did not write down what it read: any note that was kept back after it, or in that moment, may be one it read.
  assert.deepEqual(sent([asked('q', 99), said('a', 'home')]), none(2))
  assert.deepEqual(sent([asked('q', 100), said('a', 'home')]), none(2))
  assert.deepEqual(sent([asked('q', 101), said('a', 'home')]), all)
  assert.deepEqual(sent([asked('q', 99, []), said('a', 'home')]), none(2), 'no names')
  assert.deepEqual(sent([{ ...asked('q', 99), memoryRead: 'abcd' as unknown as string[] }, said('a', 'home')]), none(2), 'what is no list of names tells nothing')
  assert.deepEqual(sent([{ ...asked('q', 101), memoryRead: 'abcd' as unknown as string[] }, said('a', 'home')]), all)
  assert.deepEqual(sent([{ role: 'user', content: 'q', memoryContext: 'shared' }, said('a', 'home')]), none(2), 'no time: before all')
  assert.deepEqual(sent([{ ...asked('q', 0), at: Number.NaN }, said('a', 'home')]), none(2), 'a time that is none: before all')
  assert.deepEqual(sent([asked('q', 99), said('a', 'remote')]), all)
  assert.deepEqual(sent([asked('q', 250), said('a', 'home')], kept({ abcd: 100, efgh: 300 })), none(2), 'by the note that was kept back last')
  assert.deepEqual(sent([asked('q', 250, ['wxyz']), said('a', 'home')], kept({ abcd: 100, efgh: 300 })), all, 'one that wrote it down goes by the names')

  // Before the time that stands for the notes that are not known by name any more, every turn counts.
  const older = kept({ efgh: 300 }, 200)
  assert.deepEqual(sent([asked('q', 150, ['wxyz']), said('a', 'home')], older), none(2))
  assert.deepEqual(sent([asked('q', 200, ['wxyz']), said('a', 'home')], older), none(2))
  assert.deepEqual(sent([asked('q', 201, ['wxyz']), said('a', 'home')], older), all)
  assert.deepEqual(sent([asked('q', 201, ['efgh']), said('a', 'home')], older), none(2))
  assert.deepEqual(sent([asked('q', 150, ['wxyz']), said('a', 'remote')], older), all)
  assert.deepEqual(sent([asked('q', 150, ['wxyz']), said('a', 'home')], kept({}, 200)), none(2))

  // While nobody can tell, a message that would take such a turn along waits. What is certain is not waited for.
  const waits = (messages: number): ReturnType<typeof historyRange> => ({ start: messages + 1, reason: 'unread' })
  assert.deepEqual(sent(atHome, 'unknown'), waits(2))
  assert.deepEqual(sent([asked('q', 50), said('a', 'home')], 'unknown'), waits(2))
  assert.deepEqual(sent([asked('q', 50, ['abcd']), said('a', 'remote')], 'unknown'), all)
  assert.deepEqual(sent([asked('q', 50, ['abcd'], 'none'), said('a', 'home')], 'unknown'), all)
  assert.deepEqual(sent([asked('q', 50, ['abcd'])], 'unknown'), all)
  assert.deepEqual(sent(atHome, 'unknown', home), all)
  assert.deepEqual(sent([...atHome, asked('p', 60, undefined, 'local')], 'unknown'), none(3))
  // With a service that is not to see what the memory told: that is said first, as before.
  const next = asked('now', 900, undefined, 'none')
  assert.deepEqual(historyRange([...atHome, next], cloud, 'off', remote, next, 'unknown'), { start: 3, reason: 'off' })
  assert.deepEqual(historyRange([...atHome, next], cloud, 'unknown', remote, next, 'unknown'), { start: 3, reason: 'unknown' })
  assert.deepEqual(historyRange([...atHome, next], cloud, 'off', remote, next, record), { start: 3, reason: 'local' })
  // A model on this computer is not kept from such a turn by this: where its service is not to see the memory, that is what is said.
  assert.deepEqual(historyRange([...atHome, next], home, 'off', remote, next, record), { start: 3, reason: 'off' })
  assert.deepEqual(historyRange([...atHome, next], home, 'unknown', remote, next, 'unknown'), { start: 3, reason: 'unknown' })

  // Titles and summaries go by the same.
  assert.deepEqual(modelContext(atHome, cloud, 'allowed', remote, record), [])
  assert.deepEqual(modelContext(atHome, cloud, 'allowed', remote, 'unknown'), [])
  assert.equal(modelContext(atHome, cloud, 'allowed', remote, kept({})), atHome)
  assert.equal(modelContext(atHome, home, 'allowed', remote, record), atHome)
})

// ───────────────────────── The memory ─────────────────────────

const homeTurn = (dir: string): MemoryTurn => ({ session: 'session-1', workspace: dir, provider: { id: 'home', name: 'Home', local: true }, model: 'fake' })
const cloudTurn = (dir: string): MemoryTurn => ({ session: 'session-1', workspace: dir, provider: { id: 'remote', name: 'Remote', local: false }, model: 'fake' })
const noteFile = (dir: string, id: string): Promise<string> => readFile(path.join(dir, 'global', `${id}.md`), 'utf8')
const NOT_CHANGED = '这条记忆没有改动：要把它改成「仅本地」，应用得先在一个文件里记下来（memory 文件夹里的 tightened.json），这个文件现在用不了，可能正被别的程序占用，比如杀毒、备份或同步软件。请稍后再试。'

test('a note is written down before it is kept to this computer: by the page, by a model on this computer, and with a move', async () => {
  const dir = await tempDir()
  let clock = 1000
  const events: MemoryEvent[] = []
  const memory = new MemoryService({ dir, windows: false, emit: (event) => events.push(event), now: () => clock })
  const record = (): Promise<unknown> => onDisk(path.join(dir, 'tightened.json'))

  const first = await memory.save({ text: 'first-line', kind: 'project', scope: 'global' })
  // The first look: no note is kept to this computer, and from now on there is a file that says so.
  await assert.rejects(record(), { code: 'ENOENT' })
  assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
  assert.deepEqual(await record(), { version: 1, notes: {} })
  // One that is for this computer from the start was never shared, and one that stays as it is is no other than before.
  const born = await memory.save({ text: 'born at home', kind: 'user', scope: 'global', localOnly: true })
  await memory.save({ id: born.id, text: 'born at home, changed', kind: 'user', scope: 'global', localOnly: true })
  await memory.save({ id: first.id, text: 'first-line, changed', kind: 'project', scope: 'global' })
  assert.deepEqual(await record(), { version: 1, notes: {} })
  assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
  // Nor in the next run: there is a file, so nothing that is kept back is missing from it.
  assert.deepEqual(plain(await new MemoryService({ dir, windows: false, emit() {}, now: () => 99_000 }).tightened()), { notes: {}, before: null })

  // By the page.
  clock = 2000
  assert.equal((await memory.save({ id: first.id, text: 'first-line', kind: 'project', scope: 'global', localOnly: true })).localOnly, true)
  assert.deepEqual(await record(), written({ [first.id]: 2000 }))
  assert.match(await noteFile(dir, first.id), /^local-only: true\r?$/m)
  assert.deepEqual(plain((await memory.forRequest(cloudTurn(dir), new ToolRegistry())).memoryTightened), { notes: { [first.id]: 2000 }, before: null })
  // Shared again by the page: what was written down of it goes.
  clock = 3000
  await memory.save({ id: first.id, text: 'first-line', kind: 'project', scope: 'global', localOnly: false })
  assert.deepEqual(await record(), { version: 1, notes: {} })
  assert.doesNotMatch(await noteFile(dir, first.id), /local-only/)

  // By a model on this computer that changes it: what it wrote may be what the note is kept from the others for.
  clock = 4000
  const atHome = await memory.forTurn(homeTurn(dir), new ToolRegistry())
  const changed = await atHome.tools.execute('remember', JSON.stringify({ text: 'first-line, changed at home', kind: 'project', scope: 'global', replaces: first.id }), { workspace: dir, signal, confirmMemory: async () => true })
  assert.match(changed, new RegExp(`^Updated note #${first.id}`))
  assert.deepEqual(await record(), written({ [first.id]: 4000 }))
  assert.match(await noteFile(dir, first.id), /^local-only: true\r?$/m)
  // Undone: it can be shared again, and is not written down any more.
  const change = events.filter((event): event is Extract<MemoryEvent, { type: 'notice' }> => event.type === 'notice').at(-1)?.change
  assert.ok(change)
  assert.equal(await memory.undo(change.id), true)
  assert.doesNotMatch(await noteFile(dir, first.id), /local-only|changed at home/)
  assert.deepEqual(await record(), { version: 1, notes: {} })

  // With a move to a workspace, in one go.
  clock = 5000
  const moved = await memory.save({ id: first.id, from: { scope: 'global' }, text: 'first-line', kind: 'project', scope: 'workspace', workspace: dir, localOnly: true })
  assert.equal(moved.scope, 'workspace')
  const [own] = await readdir(path.join(dir, 'workspaces'))
  const inWorkspace = written({ [first.id]: 5000 }, { where: { [first.id]: { [`workspace-${own.slice(-10)}`]: 5000 } } })
  assert.match(own, /-[0-9a-f]{10}$/)
  assert.deepEqual(await record(), inWorkspace)
  await assert.rejects(noteFile(dir, first.id), { code: 'ENOENT' })
  // Deleted: what its turns have of it is still in their conversations, so it stays written down.
  await memory.remove({ id: first.id, scope: 'workspace', workspace: dir })
  assert.deepEqual(await record(), inWorkspace)
  assert.deepEqual(plain(await memory.tightened()), { notes: { [first.id]: 5000 }, before: null })
})

/** The folder a workspace's notes are in. */
const ownFolder = async (dir: string, workspace: string): Promise<string> => {
  const name = (await readdir(path.join(dir, 'workspaces'))).find((one) => one.startsWith(`${path.basename(workspace)}-`))
  assert.ok(name, workspace)
  return path.join(dir, 'workspaces', name)
}
/**
 * A note of another workspace that has the name of one there is already: a name is taken once
 * among the notes that hold everywhere and those of one workspace.
 */
async function sameName(dir: string, memory: MemoryService, workspace: string, id: string, text: string): Promise<void> {
  const made = await memory.save({ text, kind: 'project', scope: 'workspace', workspace })
  const folder = await ownFolder(dir, workspace)
  await rename(path.join(folder, `${made.id}.md`), path.join(folder, `${id}.md`))
}

test('a note of one workspace that can be shared again leaves one of its name in another workspace kept back, and so are the turns that read that one', async () => {
  const dir = await tempDir()
  const [alpha, beta] = [path.join(dir, 'alpha'), path.join(dir, 'beta')]
  let clock = 1000
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => clock })
  const { id } = await memory.save({ text: 'of alpha', kind: 'project', scope: 'workspace', workspace: alpha })
  await sameName(dir, memory, beta, id, 'of beta')
  assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
  const keep = (workspace: string, localOnly: boolean): Promise<unknown> =>
    memory.save({ id, text: `of ${path.basename(workspace)}`, kind: 'project', scope: 'workspace', workspace, localOnly })
  // A conversation in alpha: a model on this computer was told of alpha's note while it could be shared.
  const turn = [asked('what do you know?', 1500, [id]), said('what alpha knows', 'home')]
  const now = asked('now', 9000, undefined, 'none')
  const sent = async (): Promise<ReturnType<typeof historyRange>> => historyRange([...turn, now], cloud, 'allowed', remote, now, await memory.tightened())

  clock = 2000
  await keep(alpha, true)
  clock = 3000
  await keep(beta, true)
  clock = 4000
  await keep(beta, false)
  assert.deepEqual(plain(await memory.tightened()), { notes: { [id]: 2000 }, before: null })
  assert.deepEqual(await sent(), { start: 3, reason: 'local' }, 'alpha is kept to this computer as before')
  assert.match(await readFile(path.join(await ownFolder(dir, alpha), `${id}.md`), 'utf8'), /^local-only: true\r?$/m)
  // The next run knows it as well.
  assert.deepEqual(plain(await new MemoryService({ dir, windows: false, emit() {}, now: () => 9000 }).tightened()), { notes: { [id]: 2000 }, before: null })
  // Alpha's own can be shared again: nothing is kept back any more.
  clock = 5000
  await keep(alpha, false)
  assert.deepEqual(await sent(), { start: 0 })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, notes: {} })
})

test('what was written down of a note goes along where it is moved, kept to this computer as before', async () => {
  const dir = await tempDir()
  const alpha = path.join(dir, 'alpha')
  let clock = 1000
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => clock })
  const note = await memory.save({ text: 'a line', kind: 'project', scope: 'workspace', workspace: alpha })
  clock = 2000
  await memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'workspace', workspace: alpha, localOnly: true })
  clock = 3000
  await memory.save({ id: note.id, from: { scope: 'workspace', workspace: alpha }, text: 'a line', kind: 'project', scope: 'global', localOnly: true })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), written({ [note.id]: 2000 }))
  clock = 4000
  await memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global' })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, notes: {} })
})

test('what an earlier version wrote down of notes by their names alone counts for each note of that name, until each of them can be shared again', async () => {
  for (const deleted of [false, true]) {
    const dir = await tempDir()
    const [alpha, beta] = [path.join(dir, 'alpha'), path.join(dir, 'beta')]
    const earlier = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
    const { id } = await earlier.save({ text: 'of alpha', kind: 'project', scope: 'workspace', workspace: alpha, localOnly: true })
    await sameName(dir, earlier, beta, id, 'of beta')
    await earlier.save({ id, text: 'of beta', kind: 'project', scope: 'workspace', workspace: beta, localOnly: true })
    if (deleted) await earlier.remove({ id, scope: 'workspace', workspace: alpha })
    // As version 0.1.0-r.17 wrote it.
    await writeFile(path.join(dir, 'tightened.json'), JSON.stringify({ version: 1, notes: { [id]: 1500 } }, null, 2))

    const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 3000 })
    assert.deepEqual(plain(await memory.tightened()), { notes: { [id]: 1500 }, before: null })
    const share = (workspace: string): Promise<unknown> => memory.save({ id, text: `of ${path.basename(workspace)}`, kind: 'project', scope: 'workspace', workspace })
    if (deleted) {
      // Beta's is the only one of that name that is kept to this computer: it is taken for the one that was written down.
      await share(beta)
      assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
      continue
    }
    await share(beta)
    assert.deepEqual(plain(await memory.tightened()), { notes: { [id]: 1500 }, before: null }, 'alpha is still kept to this computer')
    await share(alpha)
    assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
  }
})

test('while a note cannot be read, what an earlier version wrote down stays for every note of that name, and is settled before one is changed', onlyWindows, async () => {
  giveUpSoon()
  const dir = await tempDir()
  const alpha = path.join(dir, 'alpha')
  const earlier = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
  const { id } = await earlier.save({ text: 'of alpha', kind: 'project', scope: 'workspace', workspace: alpha, localOnly: true })
  const other = await earlier.save({ text: 'another', kind: 'user', scope: 'global' })
  const file = path.join(dir, 'tightened.json')
  const text = JSON.stringify({ version: 1, notes: { [id]: 1500 } }, null, 2)
  await writeFile(file, text)
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 3000 })
  const free = hold(path.join(dir, 'global', `${other.id}.md`))
  try {
    assert.deepEqual(plain(await memory.tightened()), { notes: { [id]: 1500 }, before: null })
    assert.equal(await readFile(file, 'utf8'), text)
  } finally {
    free()
  }
  // Every note can be read again: the one that is shared again is found while it is kept to this computer still.
  await memory.save({ id, text: 'of alpha', kind: 'project', scope: 'workspace', workspace: alpha })
  assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: null })
  assert.deepEqual(await onDisk(file), { version: 1, notes: {} })
})

test('with nothing written down yet, a note that is kept to this computer already makes all that was read up to then count: one that holds everywhere, or one of any workspace', async () => {
  // As an earlier version left it: notes, one of them for this computer only, and no file of what was kept back.
  for (const scope of ['global', 'workspace'] as const) {
    const dir = await tempDir()
    const earlier = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
    await earlier.save({ text: 'a line', kind: 'project', scope: 'global' })
    // The workspace is another one than that of the turn below.
    await earlier.save({ text: 'at home', kind: 'user', scope, ...(scope === 'workspace' ? { workspace: path.join(dir, 'another folder') } : {}), localOnly: true })
    assert.equal((await readdir(dir)).includes('tightened.json'), false, scope)

    const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 3000 })
    assert.deepEqual(plain((await memory.forRequest(cloudTurn(dir), new ToolRegistry())).memoryTightened), { notes: {}, before: 3000 }, scope)
    assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, before: 3000, notes: {} }, scope)
    // The same from then on, in this run and the next.
    assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: 3000 }, scope)
    assert.deepEqual(plain(await new MemoryService({ dir, windows: false, emit() {}, now: () => 9000 }).tightened()), { notes: {}, before: 3000 }, scope)
    // A turn of before that, answered on this computer, is not sent elsewhere; one of after it is.
    const told = await memory.tightened()
    const now = asked('now', 9000, undefined, 'none')
    for (const [at, start] of [[2000, 3], [3000, 3], [3001, 0]] as const) {
      const earlierTurn = [asked('before', at), said('an answer at home', 'home')]
      assert.deepEqual(historyRange([...earlierTurn, now], cloud, 'allowed', remote, now, told).start, start, `${scope}: a turn sent at ${at}`)
    }
  }
  // No note is kept to this computer: nothing counts.
  const dir = await tempDir()
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
  await memory.save({ text: 'a line', kind: 'project', scope: 'global' })
  await memory.save({ text: 'of a folder', kind: 'project', scope: 'workspace', workspace: path.join(dir, 'another folder') })
  assert.deepEqual(plain((await memory.forRequest(cloudTurn(dir), new ToolRegistry())).memoryTightened), { notes: {}, before: null })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, notes: {} })
})

test('with nothing written down yet, a note that cannot be read may be one that is kept to this computer: all that was read up to then counts', onlyWindows, async () => {
  giveUpSoon()
  const dir = await tempDir()
  const earlier = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
  const note = await earlier.save({ text: 'a line', kind: 'project', scope: 'global' })
  const free = hold(path.join(dir, 'global', `${note.id}.md`))
  try {
    const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 3000 })
    assert.deepEqual(plain(await memory.tightened()), { notes: {}, before: 3000 })
  } finally {
    free()
  }
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, before: 3000, notes: {} })
})

test('where it cannot be written down that a note is kept back, the note stays as it is, and whoever asked is told which file it is', async () => {
  giveUpSoon()
  const dir = await tempDir()
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
  const note = await memory.save({ text: 'a line', kind: 'project', scope: 'global' })
  const local = await memory.save({ text: 'at home', kind: 'user', scope: 'global', localOnly: true })
  const before = await noteFile(dir, note.id)
  // Something that is no file lies where the file is to be: it cannot be read, and is not taken for missing.
  await mkdir(path.join(dir, 'tightened.json'))
  assert.equal(await memory.tightened(), 'unknown')
  assert.equal((await memory.forRequest(cloudTurn(dir), new ToolRegistry())).memoryTightened, 'unknown')
  assert.equal((await memory.forRequest(cloudTurn(dir), new ToolRegistry(), true)).memoryTightened, 'unknown', 'in a plain chat as well')

  await assert.rejects(memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global', localOnly: true }), { message: NOT_CHANGED })
  assert.equal(await noteFile(dir, note.id), before)
  const atHome = await memory.forTurn(homeTurn(dir), new ToolRegistry())
  const refused = await atHome.tools.execute('remember', JSON.stringify({ text: 'a line, changed at home', kind: 'project', scope: 'global', replaces: note.id }), { workspace: dir, signal, confirmMemory: async () => true })
  assert.match(refused, /^Error: The note was not changed: what the app keeps of the notes that were made private cannot be read right now/)
  assert.equal(await noteFile(dir, note.id), before)
  // What does not keep a note back goes on: a change of one that stays as it is, and one that is shared again.
  await memory.save({ id: note.id, text: 'a line, changed', kind: 'project', scope: 'global' })
  assert.match(await noteFile(dir, note.id), /a line, changed/)
  await memory.save({ id: local.id, text: 'at home', kind: 'user', scope: 'global', localOnly: false })
  assert.doesNotMatch(await noteFile(dir, local.id), /local-only/)

  await rm(path.join(dir, 'tightened.json'), { recursive: true })
  await memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global', localOnly: true })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), written({ [note.id]: 1000 }))
  assert.match(await noteFile(dir, note.id), /^local-only: true\r?$/m)
})

test('a note that could not be changed after it was written down stays written down', async (t) => {
  const dir = await tempDir()
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => 1000 })
  const note = await memory.save({ text: 'a line', kind: 'project', scope: 'global' })
  // The note itself cannot be written, which the app does beside it: nobody can tell how far such a change got.
  const open = promises.open.bind(promises)
  let refused = 0
  const writing = t.mock.method(promises, 'open', async (...given: Parameters<typeof open>) => {
    if (path.basename(String(given[0])).startsWith(`${note.id}.md.`)) {
      refused++
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
    }
    return open(...given)
  })
  await assert.rejects(memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global', localOnly: true }), { code: 'EACCES' })
  writing.mock.restore()
  assert.ok(refused > 0)
  assert.doesNotMatch(await noteFile(dir, note.id), /local-only/)
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), written({ [note.id]: 1000 }))
  // Until the note is let be shared again by the app.
  await memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global', localOnly: true })
  await memory.save({ id: note.id, text: 'a line', kind: 'project', scope: 'global', localOnly: false })
  assert.deepEqual(await onDisk(path.join(dir, 'tightened.json')), { version: 1, notes: {} })
})

test('a turn is told which notes reach its model: those listed for it, and those it reads', async () => {
  const dir = await tempDir()
  const memory = new MemoryService({ dir, windows: false, emit() {} })
  const shared = await memory.save({ text: 'for everyone', details: 'shared-details', kind: 'project', scope: 'global' })
  const local = await memory.save({ text: 'for this computer', details: 'local-details', kind: 'project', scope: 'global', localOnly: true })
  const read: [string, string[]][] = []
  const telling = { onMemoryRead: (visibility: 'shared' | 'local', ids: readonly string[]) => void read.push([visibility, [...ids].sort()]) }

  await memory.forTurn({ ...cloudTurn(dir), ...telling }, new ToolRegistry())
  assert.deepEqual(read, [['shared', [shared.id]]])
  read.length = 0
  const atHome = await memory.forTurn({ ...homeTurn(dir), ...telling }, new ToolRegistry())
  assert.deepEqual(read, [['local', [shared.id, local.id].sort()]])
  read.length = 0
  assert.match(await atHome.tools.execute('recall', JSON.stringify({ name: `#${shared.id}` }), { workspace: dir, signal }), /shared-details/)
  assert.match(await atHome.tools.execute('recall', JSON.stringify({ name: `#${local.id}` }), { workspace: dir, signal }), /local-details/)
  assert.deepEqual(read, [['shared', [shared.id]], ['local', [local.id]]])
})

// ───────────────────────── A conversation ─────────────────────────

/** Answers every request, and keeps what was asked. One to a model on this computer is answered with a mark of its own. */
function answers(t: TestContext): { url: string; body: string }[] {
  const requests: { url: string; body: string }[] = []
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push({ url: request.url, body: await request.text() })
    const chunk = { id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: request.url.startsWith(home) ? 'home-answer-marker' : 'cloud answer' } }] }
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })
  })
  return requests
}

/** What the app does with what a turn is told of the memory (main/index.ts): kept with the message. */
const keeping = (message: User): Pick<MemoryTurn, 'onMemoryRead'> => ({
  onMemoryRead: (visibility, ids) => {
    if (message.memoryContext !== 'local') message.memoryContext = visibility
    message.memoryRead = [...new Set([...(message.memoryRead ?? []), ...ids])]
  }
})

test('a conversation with a model on this computer that read a note is not sent elsewhere once the note is kept to this computer', async (t) => {
  const dir = await tempDir()
  let clock = 1000
  const memory = new MemoryService({ dir, windows: false, emit() {}, now: () => clock })
  const note = await memory.save({ text: 'shared-line-marker', details: 'shared-detail-marker', kind: 'project', scope: 'global' })
  const requests = answers(t)
  const events: AgentEvent[] = []
  const options = (connection: Pick<TurnOptions['connection'], 'provider' | 'baseURL'>, messages: StoredMessage[], prepared: Awaited<ReturnType<MemoryService['forRequest']>>): TurnOptions => ({
    connection: { kind: 'openai-chat', apiKey: 'test', model: 'fake', reasoningEffort: 'default', ...connection },
    workspace: dir, messages, signal, alwaysAllowed: new Set(), remoteProviders: remote,
    tools: prepared.tools, memory: prepared.prompt, memoryHistory: prepared.memoryHistory, memoryTightened: prepared.memoryTightened,
    checkpoint() {}, emit: (event) => events.push(event), requestPermission: async () => 'deny'
  })

  // At home: the note is listed for the model, and the turn writes down that it was.
  clock = 2000
  const first = asked('home question', clock, undefined, 'none')
  const conversation: StoredMessage[] = [first]
  await runTurn(options({ provider: 'home', baseURL: home }, conversation, await memory.forRequest({ ...homeTurn(dir), ...keeping(first) }, new ToolRegistry())))
  assert.match(requests[0].body, /shared-line-marker/)
  assert.equal(first.memoryContext, 'shared')
  assert.deepEqual(first.memoryRead, [note.id])
  assert.equal(conversation.length, 2)

  /** The next message of a copy of the conversation, to the service elsewhere. Resolves with it and with what was sent. */
  const elsewhere = async (content: string): Promise<{ message: User; sent: string | undefined; turn: TurnOptions }> => {
    const message = asked(content, clock, undefined, 'none')
    const prepared = await memory.forRequest({ ...cloudTurn(dir), ...keeping(message) }, new ToolRegistry())
    const turn = options({ provider: 'remote', baseURL: cloud }, [...structuredClone(conversation), message], prepared)
    const already = requests.length
    await runTurn(turn)
    return { message, sent: requests[already]?.body, turn }
  }

  // While the note can be shared, the service elsewhere gets all of it.
  clock = 3000
  const whole = await elsewhere('asked elsewhere, before')
  assert.match(whole.sent!, /home question/)
  assert.match(whole.sent!, /home-answer-marker/)
  assert.equal(whole.message.memoryContextStart, undefined)

  // Kept to this computer on the page: from then on the service elsewhere sees the next message and what follows.
  clock = 5000
  await memory.save({ id: note.id, text: note.text, details: note.details, kind: note.kind, scope: 'global', localOnly: true })
  const prepared = await memory.forRequest(cloudTurn(dir), new ToolRegistry())
  assert.deepEqual(plain(prepared.memoryTightened), { notes: { [note.id]: 5000 }, before: null })
  const summed = options({ provider: 'remote', baseURL: cloud }, structuredClone(conversation), prepared)
  assert.deepEqual(await compactConversation({ ...summed, room: { settings: COMPACTION_DEFAULTS, window: 4096 } }), { done: false, withheldFor: 'fake' })
  assert.deepEqual(modelContext(structuredClone(conversation), cloud, prepared.memoryHistory, remote, prepared.memoryTightened), [])
  events.length = 0
  const cut = await elsewhere('asked elsewhere, after')
  assert.match(cut.sent!, /asked elsewhere, after/)
  assert.doesNotMatch(cut.sent!, /home question|home-answer-marker|shared-(line|detail)-marker/)
  assert.deepEqual(cut.message.memoryContextStart, { model: 'fake', reason: 'local' })
  const notice = events.find((event) => event.type === 'notice' && event.code === 'memory-context-restarted')
  assert.ok(notice?.type === 'notice')
  assert.equal(notice.message, '前面的对话可能用过只给本机或局域网里的模型用的记忆，不能发给云端模型。所以「fake」只看得到这条消息和后面的内容，以后换别的云端模型也一样。前面的消息都还在。')
  // The model at home sees all of it, as before.
  const back = asked('home again', clock, undefined, 'none')
  const atHome = [...structuredClone(conversation), back]
  const already = requests.length
  await runTurn(options({ provider: 'home', baseURL: home }, atHome, await memory.forRequest({ ...homeTurn(dir), ...keeping(back) }, new ToolRegistry())))
  assert.match(requests[already].body, /home question/)
  assert.match(requests[already].body, /home-answer-marker/)

  // Shared again on the page: so is the conversation.
  clock = 6000
  await memory.save({ id: note.id, text: note.text, details: note.details, kind: note.kind, scope: 'global', localOnly: false })
  const again = await elsewhere('asked elsewhere, shared again')
  assert.match(again.sent!, /home-answer-marker/)
  assert.equal(again.message.memoryContextStart, undefined)
})

test('while nobody can tell which notes are kept to this computer, a message that would take such a turn along is not sent, and says so', async (t) => {
  const requests = answers(t)
  const events: AgentEvent[] = []
  const options = (messages: StoredMessage[], memoryTightened: TightenedNotes | 'unknown'): TurnOptions => ({
    connection: { kind: 'openai-chat', provider: 'remote', model: 'test-model', baseURL: cloud, apiKey: 'test', reasoningEffort: 'default' },
    workspace: '', messages, signal, tools: new ToolRegistry(), alwaysAllowed: new Set(), remoteProviders: remote, memoryTightened,
    checkpoint() {}, emit: (event) => events.push(event), requestPermission: async () => 'deny'
  })
  const earlier = [asked('home-earlier', 10, ['abcd']), said('home-answer', 'home')]
  // As the app prepared it: the memory was listed for it already.
  const current = asked('try-send', 30, ['wxyz'])
  const messages: StoredMessage[] = [...earlier, current]
  let saved: StoredMessage[] = []
  await runTurn({ ...options(messages, 'unknown'), checkpoint: () => { saved = structuredClone(messages) } })
  assert.equal(requests.length, 0)
  assert.deepEqual(events, [
    { type: 'error', message: '哪些记忆改成了「仅本地」，这份记录暂时读不到，看不出前面的对话能不能发给「test-model」，所以这条消息还没有发给它。消息已经留在对话里，再发一次会重复；之后发送时，它就算作前面的对话。' },
    { type: 'turn_end' }
  ])
  // Nothing was sent, so nothing of the memory went out with the message.
  assert.deepEqual(current, { role: 'user', content: 'try-send', memoryContext: 'none', at: 30 })
  assert.deepEqual(saved, [...earlier, { role: 'user', content: 'try-send', memoryContext: 'none', at: 30 }])
  assert.equal(current.memoryContextStart, undefined, 'and no part of the conversation is closed for good')
  assert.deepEqual(await compactConversation({ ...options([...earlier], 'unknown'), room: { settings: COMPACTION_DEFAULTS, window: 4096 } }), { done: false, withheldFor: 'test-model' })

  // Once it can be told: sent, with what went before, where no note of it is kept back.
  const retry = asked('retry', 40, undefined, 'none')
  messages.push(retry)
  await runTurn(options(messages, kept({ wxyz: 20 })))
  assert.equal(requests.length, 1)
  assert.match(requests[0].body, /home-earlier/)
  // A conversation without such a turn is sent meanwhile.
  const other = asked('other', 50, undefined, 'none')
  await runTurn(options([asked('cloud-earlier', 10, ['abcd']), said('cloud-answer', 'remote'), other], 'unknown'))
  assert.equal(requests.length, 2)
  assert.match(requests[1].body, /cloud-earlier/)
})

test('the app keeps with each message which notes reached its model, and every request goes by what is kept back', async () => {
  const source = (await readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  // What a turn is told of the notes is kept with its message, up to a number of them.
  assert.match(source, /onMemoryRead: \(visibility, ids\) => \{\n\s+if \(userMessage\.memoryContext !== 'local'\) userMessage\.memoryContext = visibility\n[^\n]*\n\s+for \(const id of ids\) readNotes\.add\(id\)\n\s+if \(readNotes\.size <= MEMORY_READ_MAX\) userMessage\.memoryRead = \[\.\.\.readNotes\]\n\s+else delete userMessage\.memoryRead\n\s+\}/)
  assert.ok(MEMORY_READ_MAX >= 100)
  // Nothing of it where nothing of the memory goes out with the message.
  assert.match(source, /if \(!remembered\.prompt\) \{\n[^\n]*\n\s+userMessage\.memoryContext = 'none'\n\s+readNotes\.clear\(\)\n\s+delete userMessage\.memoryRead\n\s+\}/)
  // A message, a summary and a title: each asks with what is kept back.
  assert.equal(source.split('memoryHistory: remembered.memoryHistory,\n').length - 1, 2)
  assert.equal(source.split(/memoryHistory: remembered\.memoryHistory,\n\s+memoryTightened: remembered\.memoryTightened,\n/).length - 1, 2)
  assert.match(source, /modelContext\(session\.messages, connection\.baseURL, memory\.historySetting\(connection\.provider\), await knownRemoteProviders\(\), await memory\.tightened\(\)\)/)
  assert.equal(source.split('modelContext(').length - 1, 1)
  // Looked at when the app starts: where nothing was written down yet, what counts is what was read up to then, and the first message is not among it.
  const started = source.indexOf('    memory.init().catch(')
  const looked = source.indexOf('\n    void memory.tightened().catch(() => {})\n', started)
  assert.ok(started > 0 && looked > started && looked - started < 600, 'with what else is done for the memory at the start')
  const agent = (await readFile(path.resolve('src/main/agent.ts'), 'utf8')).replace(/\r\n/g, '\n')
  assert.equal(agent.split('historyRange(').length - 1, 2)
  assert.equal(agent.split('opts.memoryTightened)').length - 1, 2)
})
