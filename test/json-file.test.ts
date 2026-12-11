// The app's own JSON files: read and replaced while the app and other programs use them too, never
// taken for missing when they cannot be read, and never begun anew while nobody knows what they
// hold (main/json-file.ts).
// Run with: node --test test/json-file.test.ts
import assert from 'node:assert/strict'
import { promises } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, afterEach, test } from 'node:test'
import { FILE_WAITS, KeptFile, isHeld, keepBroken, look, lookAtJson, peekJson, removeFile, writeJson, writeJsonText } from '../src/main/json-file.ts'
import type { KeptFileOptions } from '../src/main/json-file.ts'
import { hold, onlyWindows } from './kept-hold.ts'

const dirs: string[] = []
after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true })
})
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'starbench-json-'))
  dirs.push(dir)
  return dir
}
const usual = { ...FILE_WAITS }
afterEach(() => Object.assign(FILE_WAITS, usual))
/** For what is held, or broken, until the app has given up: it does so sooner. What it does then is the same. */
const giveUpSoon = (): void => void Object.assign(FILE_WAITS, { held: 300, broken: 50 })

/** What a file holds that is there and can be read. */
const held = async (file: string): Promise<unknown> => {
  const found = await lookAtJson(file)
  assert.equal(found.kind, 'read')
  return found.kind === 'read' ? found.value : undefined
}

test('a JSON save skips a stale temporary file left by an earlier process with the same PID', async (t) => {
  const dir = await tempDir()
  const file = path.join(dir, 'settings.json')
  const open = promises.open.bind(promises)
  let stale = ''
  t.mock.method(promises, 'open', async (...args: Parameters<typeof open>) => {
    const name = String(args[0])
    if (!stale && name.startsWith(`${file}.${process.pid}.`) && name.endsWith('.tmp')) {
      stale = name
      await writeFile(stale, 'from the earlier process', { flag: 'wx' })
    }
    return open(...args)
  })
  await writeJsonText(file, '{"saved":true}')
  assert.deepEqual(await held(file), { saved: true })
  assert.equal(await readFile(stale, 'utf8'), 'from the earlier process')
  assert.deepEqual((await readdir(dir)).sort(), ['settings.json', path.basename(stale)].sort())
})

test('writes succeed while the file is being read', async () => {
  // On Windows, replacing a file that another handle has open fails with EPERM.
  // The session list is read while a turn is saving, so this happens in normal use.
  const dir = await tempDir()
  const file = path.join(dir, 'session.json')
  await writeJson(file, { n: -1, padding: 'x'.repeat(200_000) })

  let reading = true
  const readers = Array.from({ length: 4 }, async () => {
    while (reading) await lookAtJson(file)
  })
  try {
    for (let n = 0; n < 150; n++) await writeJson(file, { n, padding: 'x'.repeat(200_000) })
  } finally {
    // Without this a failed write would leave the readers spinning and hang the test run.
    reading = false
    await Promise.all(readers)
  }

  assert.equal(((await held(file)) as { n: number }).n, 149)
  assert.deepEqual(await readdir(dir), ['session.json'], 'no temp files are left behind')
})

test('concurrent writers of one file do not trip over each other, and the last one asked for is the one that stays', async (t) => {
  const dir = await tempDir()
  const file = path.join(dir, 'state.json')
  await Promise.all(Array.from({ length: 20 }, (_, n) => writeJson(file, { n, padding: 'x'.repeat((20 - n) * 50_000) })))
  assert.equal(((await held(file)) as { n: number }).n, 19)

  // The first is slow, as on a disk that is busy. The other would be done by then, if it did not wait for it.
  const { open } = promises
  let other: Promise<void> | undefined
  const slow = t.mock.method(promises, 'open', async (...given: Parameters<typeof open>) => {
    if (slow.mock.callCount() === 0) await Promise.race([other, new Promise((resolve) => setTimeout(resolve, 500))])
    return open(...given)
  })
  const first = writeJson(file, { n: 20 })
  other = writeJson(file, { n: 21 })
  await Promise.all([first, other])
  assert.deepEqual([await held(file), slow.mock.callCount()], [{ n: 21 }, 2])
  assert.deepEqual(await readdir(dir), ['state.json'])
})

test('a file that is missing is told from one that is broken, whatever is wrong with it', async () => {
  const dir = await tempDir()
  const file = path.join(dir, 'a.json')
  assert.deepEqual(await lookAtJson(file), { kind: 'missing' })
  assert.deepEqual(await lookAtJson(path.join(dir, 'no', 'such', 'folder', 'a.json')), { kind: 'missing' })
  assert.deepEqual(await look(file), { kind: 'missing' })
  for (const text of ['', ' ', '{"a": 1', '{ not json', String.fromCharCode(0).repeat(64), '[]', '[{"a":1}]', 'null', '5', '"text"', 'true']) {
    await writeFile(file, text)
    const found = await lookAtJson(file, 0)
    assert.equal(found.kind, 'broken', JSON.stringify(text))
    assert.ok(found.kind === 'broken' && found.bytes.equals(Buffer.from(text)), 'with all it holds')
    assert.equal(await peekJson(file), null)
  }
  await writeFile(file, '{"a":1}')
  assert.deepEqual(await lookAtJson(file), { kind: 'read', value: { a: 1 } })
  assert.deepEqual(await peekJson(file), { a: 1 })
  // Some editors put a mark in front of the text.
  await writeFile(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"b":"字"}')]))
  assert.deepEqual(await lookAtJson(file), { kind: 'read', value: { b: '字' } })
  // A folder in its place is not nothing.
  await mkdir(path.join(dir, 'folder.json'))
  assert.equal((await lookAtJson(path.join(dir, 'folder.json'), 0)).kind, 'unread')
})

test('a file that another program is still writing is not taken for broken', async () => {
  const file = path.join(await tempDir(), 'a.json')
  await writeFile(file, '{"half":')
  const found = lookAtJson(file)
  setTimeout(() => void writeFile(file, '{"half":"whole"}'), 150)
  assert.deepEqual(await found, { kind: 'read', value: { half: 'whole' } })
})

test('a file that another program holds is waited for, and is never missing', onlyWindows, async () => {
  const dir = await tempDir()
  const file = path.join(dir, 'a.json')
  await writeFile(file, '{"a":1}')
  for (const ms of [300, 700, 3000]) {
    const free = hold(file)
    setTimeout(free, ms)
    assert.deepEqual(await lookAtJson(file), { kind: 'read', value: { a: 1 } }, `held for ${ms} ms`)
  }
  const free = hold(file)
  try {
    const found = await lookAtJson(file, 100)
    assert.equal(found.kind, 'unread')
    assert.ok(found.kind === 'unread' && isHeld(found.error), 'with what the system says')
    assert.equal((await look(file, 0)).kind, 'unread')
    assert.equal(await peekJson(file), null)
    // Nothing that is done with another file waits for it.
    await writeJson(path.join(dir, 'b.json'), { b: 1 })
    assert.deepEqual(await held(path.join(dir, 'b.json')), { b: 1 })
  } finally {
    free()
  }
  assert.deepEqual(await lookAtJson(file), { kind: 'read', value: { a: 1 } })
})

test('a write and a deletion wait for another program too, writes keep their order, and one that fails leaves the file as it was', onlyWindows, async () => {
  const dir = await tempDir()
  const file = path.join(dir, 'a.json')
  await writeJson(file, { n: 0 })
  let free = hold(file)
  const writes = [1, 2, 3].map((n) => writeJson(file, { n }))
  setTimeout(free, 1500)
  await Promise.all(writes)
  assert.deepEqual(await held(file), { n: 3 })

  giveUpSoon()
  free = hold(file)
  try {
    await assert.rejects(writeJsonText(file, '{"n":4}'), (err) => isHeld(err))
    await assert.rejects(removeFile(file, 100), (err) => isHeld(err))
  } finally {
    free()
  }
  assert.deepEqual(await held(file), { n: 3 })
  assert.deepEqual(await readdir(dir), ['a.json'], 'no temp file is left behind')

  free = hold(file)
  setTimeout(free, 500)
  await removeFile(file, usual.held)
  assert.deepEqual(await readdir(dir), [])
  await removeFile(file)
})

test('what a broken file holds is kept beside it, once, and nothing kept before is written over', async () => {
  const dir = await tempDir()
  const file = path.join(dir, 'settings.json')
  const bytes = Buffer.from([0x7b, 0xff, 0x00, 0x0a])
  // Asked for twice at once, as two parts of the app may find the file broken.
  const [first, second] = await Promise.all([keepBroken(file, bytes), keepBroken(file, bytes)])
  assert.equal(first, second)
  assert.equal(path.dirname(first), dir)
  assert.match(path.basename(first), /^settings\.broken-\d{4}-\d\d-\d\d-\d{6}\.json$/)
  assert.ok((await readFile(first)).equals(bytes))

  // Others in the same second, and one of those names taken by something else.
  const kept = [first]
  for (let n = 0; n < 5; n++) kept.push(await keepBroken(file, Buffer.from(`other ${n}`)))
  assert.equal(new Set(kept).size, 6)
  assert.equal((await readdir(dir)).length, 6)
  assert.ok((await readFile(first)).equals(bytes))
  for (let n = 0; n < 5; n++) assert.equal(await readFile(kept[n + 1], 'utf8'), `other ${n}`)
  // Each of them is known again later.
  assert.equal(await keepBroken(file, Buffer.from('other 2')), kept[3])
  assert.equal(await keepBroken(file, bytes), first)
  assert.equal((await readdir(dir)).length, 6)
  // One of another file, or of another kind, is not mistaken for it.
  await writeFile(path.join(dir, 'other.broken-2026-12-01-000000.json'), 'x')
  await writeFile(path.join(dir, 'settings.broken-2026-12-01-000000.txt'), 'x')
  assert.match(path.basename(await keepBroken(file, Buffer.from('x'))), /^settings\.broken-.*\.json$/)
})

/** A kept file with a list in it, and what it was told. */
function keptList(file: string, waits: KeptFileOptions['waits'] = {}) {
  const told: string[] = []
  const list: string[] = []
  const kept = new KeptFile(file, {
    take: (value, broken) => {
      told.push(value ? 'read' : broken ? 'broken' : 'missing')
      if (Array.isArray(value?.list)) list.unshift(...(value.list as string[]))
    },
    text: () => JSON.stringify({ list }),
    unread: (on) => told.push(on ? 'unread' : 'read after all'),
    broken: (beside) => told.push(path.basename(beside).replace(/\d/g, '0')),
    waits
  })
  return { kept, told, list }
}

test('a kept file is read once, and is not written to before that', async () => {
  const file = path.join(await tempDir(), 'kept.json')
  await writeFile(file, '{"list":["before"]}')
  const { kept, told, list } = keptList(file)
  list.push('since')
  await assert.rejects(kept.write(), /kept\.json has not been read/)
  assert.equal(await readFile(file, 'utf8'), '{"list":["before"]}')
  assert.deepEqual(await Promise.all([kept.read(), kept.read()]), [true, true])
  assert.equal(await kept.read(), true)
  assert.deepEqual([told, list], [['read'], ['before', 'since']])
  await kept.write()
  assert.equal(await readFile(file, 'utf8'), '{"list":["before","since"]}')
  await kept.write('{"list":[]}')
  assert.equal(await readFile(file, 'utf8'), '{"list":[]}')

  const none = keptList(path.join(await tempDir(), 'none.json'))
  assert.equal(await none.kept.read(), true)
  assert.deepEqual(none.told, ['missing'])
})

test('a kept file that is held is tried again by itself, and what it holds is never lost', onlyWindows, async () => {
  const file = path.join(await tempDir(), 'kept.json')
  await writeFile(file, '{"list":["before"]}')
  const free = hold(file)
  const { kept, told, list } = keptList(file, { first: 50, again: 10, pause: 50 })
  assert.deepEqual(await Promise.all([kept.read(), kept.read()]), [false, false])
  assert.equal(await kept.read(), false)
  assert.deepEqual(told, ['unread'], 'told once')
  list.push('since')
  await assert.rejects(kept.write(), /has not been read/)
  free()
  // Nobody asks for it any more.
  while (!told.includes('read after all')) await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual([told, list], [['unread', 'read', 'read after all'], ['before', 'since']])
  await kept.write()
  assert.equal(await readFile(file, 'utf8'), '{"list":["before","since"]}')
})

test('what a broken kept file holds is kept also where nobody is told of it', async () => {
  giveUpSoon()
  const dir = await tempDir()
  const file = path.join(dir, 'kept.json')
  await writeFile(file, '{"list":["bef')
  const kept = new KeptFile(file, { take: () => {}, text: () => '{}' })
  assert.equal(await kept.read(), true)
  const [beside, ...more] = (await readdir(dir)).filter((name) => name !== 'kept.json')
  assert.deepEqual(more, [])
  assert.equal(await readFile(path.join(dir, beside), 'utf8'), '{"list":["bef')
})

test('what is broken and cannot be kept is left as it is, also where half of it was written beside it', async (t) => {
  giveUpSoon()
  const dir = await tempDir()
  const file = path.join(dir, 'kept.json')
  await writeFile(file, '{"list":["bef')
  const { open } = promises
  const full = t.mock.method(promises, 'open', async (...given: Parameters<typeof open>) => {
    const handle = await open(...given)
    if (String(given[0]).includes('.broken-')) handle.writeFile = () => Promise.reject(Object.assign(new Error('the disk is full'), { code: 'ENOSPC' }))
    return handle
  })
  const { kept, told } = keptList(file, { again: 10, pause: 50 })
  assert.equal(await kept.read(), false)
  assert.deepEqual([told, await readdir(dir), await readFile(file, 'utf8')], [['unread'], ['kept.json'], '{"list":["bef'])
  await assert.rejects(kept.write(), /has not been read/)
  full.mock.restore()
  while (!told.includes('read after all')) await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual([(await readdir(dir)).length, await readFile(file, 'utf8')], [2, '{"list":[]}'])
})

test('a kept file that is broken is kept beside the one that is begun anew, and is found broken once', async () => {
  giveUpSoon()
  for (const text of ['{"list":["bef', '', String.fromCharCode(0).repeat(20), '[{"list":["before"]}]']) {
    const dir = await tempDir()
    const file = path.join(dir, 'kept.json')
    await writeFile(file, text)
    const { kept, told } = keptList(file)
    assert.equal(await kept.read(), true)
    assert.deepEqual(told, ['kept.broken-0000-00-00-000000.json', 'broken'])
    assert.equal(await readFile(file, 'utf8'), '{"list":[]}')
    const beside = (await readdir(dir)).filter((name) => name !== 'kept.json')
    assert.equal(beside.length, 1)
    assert.equal(await readFile(path.join(dir, beside[0]), 'utf8'), text)

    const next = keptList(file)
    assert.equal(await next.kept.read(), true)
    assert.deepEqual(next.told, ['read'])
  }
})

test('a broken kept file that cannot be replaced yet is kept once, and nothing is begun anew before it can be', onlyWindows, async () => {
  // As where another program has it open too, and lets others read it.
  giveUpSoon()
  const dir = await tempDir()
  const file = path.join(dir, 'kept.json')
  await writeFile(file, '{"list":["bef')
  const free = hold(file, 'shared')
  const { kept, told } = keptList(file, { again: 10, pause: 50 })
  assert.equal(await kept.read(), false)
  assert.deepEqual(told, ['kept.broken-0000-00-00-000000.json', 'broken', 'unread'])
  assert.equal(await readFile(file, 'utf8'), '{"list":["bef')
  await assert.rejects(kept.write(), /has not been read/)
  free()
  while (!told.includes('read after all')) await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(await readFile(file, 'utf8'), '{"list":[]}')
  assert.equal((await readdir(dir)).length, 2, 'it was kept once, however often it was tried')
})
