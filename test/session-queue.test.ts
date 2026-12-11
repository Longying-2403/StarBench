// What is done with the file of one session: one thing after another, as it was asked for, with the
// saves of a turn among the rest (src/main/session-queue.ts).
//
// Nothing here waits a set time for something to be done: on a busy computer timers come late. What
// has to be waited for is waited for itself, or is held up by the test (`gate`).
// Run with: node --test test/session-queue.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oneByOne, saver } from '../src/main/session-queue.ts'

/** Something the test brings about itself: `opened` resolves once `open` is called. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

/**
 * A session's file and what the store does with it (store.ts). Every write says that it has begun,
 * and then waits until the disk is free.
 */
function fileOf(id: string, first: Record<string, unknown>) {
  const begun = gate()
  const free = gate()
  let text = JSON.stringify(first)
  const read = async (): Promise<Record<string, unknown>> => JSON.parse(text)
  const write = async (next: string): Promise<void> => {
    begun.open()
    await free.opened
    text = next
  }
  return {
    /** Resolves once the first write is under way. */
    writing: begun.opened,
    /** Lets the write that is under way be finished, and those after it. */
    freeDisk: free.open,
    now: (): unknown => JSON.parse(text),
    save: (next: string) => oneByOne(id, () => write(next)),
    load: () => oneByOne(id, read),
    change: (change: (session: Record<string, unknown>) => void) =>
      oneByOne(id, async () => {
        const session = await read()
        change(session)
        await write(JSON.stringify(session))
      })
  }
}

test('what is asked of one session is done in the order it was asked for, whatever became of what came before, and another session does not wait for it', async () => {
  const done: string[] = []
  const held = gate()
  const first = oneByOne('a', async () => {
    await held.opened
    done.push('a1')
    throw new Error('a1')
  })
  const second = oneByOne('a', async () => {
    done.push('a2')
    return 'a2'
  })
  // Of another session: done while the first of `a` is still under way.
  const other = await oneByOne('b', async () => {
    done.push('b1')
    return 'b1'
  })
  assert.equal(other, 'b1')
  assert.deepEqual(done, ['b1'])
  held.open()
  await assert.rejects(first, /a1/)
  assert.equal(await second, 'a2')
  assert.deepEqual(done, ['b1', 'a1', 'a2'])
})

test('the name the model writes for a conversation right after a turn is not undone by what the turn saved last', async () => {
  const file = fileOf('named', { title: 'hello', messages: 1 })
  const saves = saver(file.save)
  // The end of a turn saves twice at the same moment: with its last reply, and as it ends (agent.ts).
  saves.save(JSON.stringify({ title: 'hello', messages: 2 }))
  saves.save(JSON.stringify({ title: 'hello', messages: 3 }))
  // The name comes while the first of the two is still being written, as from a model on the same computer.
  await file.writing
  const named = file.change((kept) => {
    if (kept.title === 'hello') kept.title = 'A name'
  })
  file.freeDisk()
  await named
  await saves.saved()
  assert.deepEqual(file.now(), { title: 'A name', messages: 3 })
})

test('a turn begun right after another reads what that one saved last, and so does a message a plugin writes', async () => {
  const file = fileOf('next', { messages: ['a'] })
  const saves = saver(file.save)
  saves.save(JSON.stringify({ messages: ['a', 'b'] }))
  saves.save(JSON.stringify({ messages: ['a', 'b', 'c'] }))
  // Both are asked for while the first save is still being written.
  await file.writing
  const loaded = file.load()
  const written = file.change((kept) => (kept.messages as string[]).push('from a plugin'))
  file.freeDisk()
  assert.deepEqual(await loaded, { messages: ['a', 'b', 'c'] })
  await written
  await saves.saved()
  assert.deepEqual(file.now(), { messages: ['a', 'b', 'c', 'from a plugin'] })
})

test('a save that fails keeps none after it from being made, and whoever waits for the saves is told of it', async () => {
  const unhandled: unknown[] = []
  const note = (err: unknown): void => void unhandled.push(err)
  process.on('unhandledRejection', note)
  try {
    const written: string[] = []
    const saves = saver((text) =>
      oneByOne('failing', async () => {
        if (text === 'bad') throw new Error('the disk is full')
        written.push(text)
      })
    )
    saves.save('one')
    saves.save('bad')
    saves.save('two')
    // Nobody waits for the saves yet. What comes after them in the queue is waited for instead, and
    // then a turn of the event loop, in which an error that nobody handled would be reported.
    await oneByOne('failing', async () => {})
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(written, ['one', 'two'])
    assert.deepEqual(unhandled, [])
    await assert.rejects(saves.saved(), /the disk is full/)
  } finally {
    process.off('unhandledRejection', note)
  }
})
