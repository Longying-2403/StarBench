// What a deleted conversation left behind (main/left-behind.ts): a file of its own that could not
// be deleted as it was, because another program held it. The conversation is deleted all the same,
// its id is written down, and what is left is tried again, at the next deletion and at the next
// start. Nothing is deleted of a conversation that is there, and nothing the file names becomes a
// path unless it is the id of a conversation.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { LeftBehind, MAX_LEFT_BEHIND } from '../src/main/left-behind.ts'
import type { LeftBehindOptions } from '../src/main/left-behind.ts'
import { hold } from './hold.ts'
import { tempFolder } from './temp-folders.ts'

async function fixture(t: TestContext) {
  const dir = await tempFolder('starbench-left-', t)
  const file = path.join(dir, 'left-behind.json')
  /** The conversations whose files were deleted, in the order they were. */
  const dropped: string[] = []
  /** Those of which a file is held, and cannot be deleted. */
  const stuck = new Set<string>()
  /** The conversations that are there. */
  const there = new Set<string>()
  /** The app as it is started: what it has in mind is what the file holds. */
  const start = (over: Partial<LeftBehindOptions> = {}): LeftBehind =>
    new LeftBehind({
      file,
      exists: async (id) => there.has(id),
      drop: [
        async (id) => {
          if (stuck.has(id)) throw Object.assign(new Error('held'), { code: 'EBUSY' })
          dropped.push(id)
        }
      ],
      ...over
    })
  const written = async (): Promise<unknown> => JSON.parse(await fs.readFile(file, 'utf8'))
  return { file, dropped, stuck, there, start, written }
}

test('what could not be deleted is written down, and tried again until it can be', async (t) => {
  const { dropped, stuck, start, written } = await fixture(t)
  stuck.add('a1')
  const first = start()
  await first.add('a1')
  assert.deepEqual(await written(), { sessions: ['a1'] })
  // At the next deletion it is still held.
  assert.deepEqual(await first.again(), ['a1'])
  // Started again, the app knows of it by the file, and the program has let go by then.
  const second = start()
  assert.deepEqual(await second.again(), ['a1'])
  stuck.clear()
  assert.deepEqual(await second.again(), [])
  assert.deepEqual(dropped, ['a1'])
  assert.deepEqual(await written(), { sessions: [] })
  // And nothing is tried a second time.
  assert.deepEqual(await start().again(), [])
  assert.deepEqual(dropped, ['a1'])
})

test('one that was only just written down is not tried in the same breath, the others are', async (t) => {
  const { dropped, start } = await fixture(t)
  const left = start()
  await left.add('old')
  await left.add('new')
  assert.deepEqual(await left.again('new'), ['new'])
  assert.deepEqual(dropped, ['old'])
})

test('every kind of thing a conversation kept is tried, and it stays written down while one of them is left', async (t) => {
  const { start, written } = await fixture(t)
  const tried: string[] = []
  let snapshotHeld = true
  const left = start({
    drop: [
      async (id) => void tried.push(`pictures of ${id}`),
      // Not a promise that rejects but a throw at once: as much a failure as any.
      (id) => {
        tried.push(`snapshot of ${id}`)
        if (snapshotHeld) throw new Error('held')
        return Promise.resolve()
      }
    ]
  })
  await left.add('a1')
  assert.deepEqual(await left.again(), ['a1'])
  assert.deepEqual(tried, ['pictures of a1', 'snapshot of a1'])
  snapshotHeld = false
  assert.deepEqual(await left.again(), [])
  assert.deepEqual(await written(), { sessions: [] })
})

test('nothing is deleted of a conversation that is there, however its id came to be written down', async (t) => {
  const { file, dropped, there, start, written } = await fixture(t)
  // Deleted, something of it left, and then put back from a copy of the data folder.
  await fs.writeFile(file, JSON.stringify({ sessions: ['back-again', 'gone'] }))
  there.add('back-again')
  assert.deepEqual(await start().again(), [])
  assert.deepEqual(dropped, ['gone'])
  assert.deepEqual(await written(), { sessions: [] })
})

test('where it cannot be told whether the conversation is there, nothing is deleted and it is tried another time', async (t) => {
  const { file, dropped, start, written } = await fixture(t)
  await fs.writeFile(file, JSON.stringify({ sessions: ['a1'] }))
  let told = false
  const left = start({
    exists: async () => {
      if (!told) throw new Error('the folder of the conversations cannot be read')
      return false
    }
  })
  assert.deepEqual(await left.again(), ['a1'])
  assert.deepEqual(dropped, [])
  assert.deepEqual(await written(), { sessions: ['a1'] })
  told = true
  assert.deepEqual(await left.again(), [])
  assert.deepEqual(dropped, ['a1'])
})

test('what the file names that is no id of a conversation is never made a path of', async (t) => {
  const { file, dropped, start, written } = await fixture(t)
  const asked: string[] = []
  const none = ['..', '..\\..\\Documents', '../x', 'a/b', 'C:\\Users', 'a b', 'a.json', '', 'x'.repeat(101), 'con:', 'ünïcode']
  await fs.writeFile(file, JSON.stringify({ sessions: [...none, 42, null, ['in-a-list'], { id: 'in-an-object' }, 'ok-1', 'OK-2'] }))
  const left = start({ exists: async (id) => (asked.push(id), false) })
  assert.deepEqual(await left.again(), [])
  assert.deepEqual(asked, ['ok-1', 'OK-2'], 'only these were looked for')
  assert.deepEqual(dropped, ['ok-1', 'OK-2'], 'and only these were deleted')
  assert.deepEqual(await written(), { sessions: [] })
  // Nor is one written down that is none.
  for (const id of none) await left.add(id)
  assert.deepEqual(await left.again(), [])
  // A file that holds something else altogether names nothing.
  for (const held of ['{"sessions":"a1"}', '{"sessions":{"0":"a1"}}', '["a1"]', '{}']) {
    await fs.writeFile(file, held)
    assert.deepEqual(await start().again(), [], held)
  }
  assert.deepEqual(dropped, ['ok-1', 'OK-2'])
})

test('no more are written down than the list holds', async (t) => {
  const { stuck, start, written } = await fixture(t)
  const left = start()
  const ids = Array.from({ length: MAX_LEFT_BEHIND + 5 }, (_, n) => `s-${n}`)
  for (const id of ids) stuck.add(id)
  for (const id of ids) await left.add(id)
  assert.equal(((await written()) as { sessions: string[] }).sessions.length, MAX_LEFT_BEHIND)
  // Nor are more taken from a file than that.
  assert.equal((await start().again()).length, MAX_LEFT_BEHIND)
})

test('in main/index.ts a conversation is deleted to the end whatever is left of it, and what is left is written down and tried again', async () => {
  // Read from main/index.ts, which needs Electron to run.
  const main = (await fs.readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  const deleting = main.slice(main.indexOf('const dropInTurn = async'), main.indexOf("pageIpc.handle('sessions:delete'"))
  assert.ok(deleting.length > 200, 'the deletion was found')
  // In this order: the file of the conversation first, which is all that can fail the deletion, and then the rest whatever came of its other files.
  let at = 0
  for (const step of [
    'const tidy = await store.deleteSession(id)',
    'own.clearCheckpoint(id)',
    'const forgotten = await memory.dropSession(id).then(',
    'if (!tidy || !forgotten) await leftBehind.add(id)',
    'void leftBehind.again(id)',
    'return left'
  ]) {
    const found = deleting.indexOf(step, at)
    assert.ok(found >= at, step)
    at = found + step.length
  }
  // Tried again when the app is started.
  assert.match(main, /memory\.init\(\)[^\n]*\n[^\n]*\n\s*void leftBehind\.again\(\)\n/)
  // What is tried again is what the deletion does, and the store is asked whether the conversation is there.
  assert.match(main, /exists: \(id\) => store\.hasSessionFile\(id\),\n\s*drop: \[\(id\) => store\.dropSessionPictures\(id\), \(id\) => memory\.dropSession\(id\)\]\n/)
})

test('a list that cannot be read for now loses nothing: what it held and what was written down meanwhile are both kept', { skip: process.platform !== 'win32' }, async (t) => {
  const { file, stuck, start, written } = await fixture(t)
  await fs.writeFile(file, JSON.stringify({ sessions: ['before'] }))
  for (const id of ['before', 'meanwhile']) stuck.add(id)
  const letGo = hold(file)
  t.after(letGo)
  const left = start({ kept: { waits: { first: 50, again: 20, pause: 60_000 } } })
  await left.add('meanwhile')
  assert.equal(await fs.readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => err.code), 'EBUSY', 'held all the while')
  letGo()
  assert.deepEqual(await fs.readFile(file, 'utf8'), JSON.stringify({ sessions: ['before'] }), 'and not written over unread')
  // Read at the next thing that is done with the list.
  assert.deepEqual((await left.again()).sort(), ['before', 'meanwhile'])
  // What follows it in the list's turn is written by then.
  await left.again()
  assert.deepEqual(((await written()) as { sessions: string[] }).sessions.sort(), ['before', 'meanwhile'])
})
