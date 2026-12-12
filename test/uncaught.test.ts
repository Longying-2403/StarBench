// Run with: node --test test/uncaught.test.ts
// What nobody caught (src/main/uncaught.ts): which plugin a failure is traced to, what is kept of
// it, and when the person is told. That the process goes on is tried with a real plugin in a
// process of its own (fixtures/uncaught-host.ts).
import type { Context } from 'cordis'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { inspect } from 'node:util'
import { createKernel } from '../src/main/kernel.ts'
import { ChatRegistry } from '../src/main/plugin-chat.ts'
import { PluginChannel } from '../src/main/plugin-channel.ts'
import { PluginManager } from '../src/main/plugins.ts'
import { SamplingRegistry } from '../src/main/sampling.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import type { ToolSpec } from '../src/main/tools.ts'
import { TraceRegistry } from '../src/main/trace.ts'
import type { ExchangeDraft } from '../src/main/trace.ts'
import { CLOSING_MS, QUIET_MS, TELL_EVERY_MS, TOLD_APART_MS, Uncaught, asPlugin, askedBy, inFull, ofPlugin, onUncaught, writeDown } from '../src/main/uncaught.ts'
import type { PluginFailure, UncaughtNotice } from '../src/shared/types.ts'
import { isWhole } from '../src/shared/well-formed.ts'
import { GOES_ON_MS } from './waiting.ts'
import { tempFolder, tempFolderSync } from './temp-folders.ts'

/** This run's own: one test puts a file there, and these tests may be running somewhere else too. */
const base = tempFolderSync('starbench-uncaught-names-')
const APP = path.join(base, 'app')
/** The folder of a plugin with this id. */
const folder = (id: string): string => path.join(base, 'data', 'plugins', id)
/** A file as a module's place in a stack is written: its address, with the query the app imports an entry with. */
const address = (file: string, query = ''): string => `${pathToFileURL(file).href}${query}`
/** A place in Node's own code, which says nothing of whose failure it is. */
const NODE = 'node:internal/timers:581:17'

/** What keeps failures, with plugins of these ids started, each under the name "Plugin <id>". */
function keeping(...ids: string[]): Uncaught {
  const uncaught = new Uncaught({ appDir: APP, emit: () => {} })
  for (const id of ids) uncaught.started(id, `Plugin ${id}`, folder(id))
  return uncaught
}

/** An error thrown at these places, the innermost first. */
function failed(message: string, ...places: string[]): Error {
  const err = new Error(message)
  err.stack = [`Error: ${message}`, ...places.map((place) => `    at run (${place})`)].join('\n')
  return err
}

test('a failure is traced to the plugin whose file comes first in its stack, with that file and line', () => {
  const uncaught = keeping('bot', 'bot-2', '小美 的插件')
  const where = (id: string): string | undefined => uncaught.failureOf(id)?.where

  // A module is named by its address: the entry with its query, and what is not plain in a path written otherwise.
  assert.equal(uncaught.record(failed('a', NODE, `${address(path.join(folder('bot'), 'index.js'), '?v=1795906539982')}:20:13`)), 'bot')
  assert.equal(where('bot'), 'index.js:20')
  assert.equal(uncaught.record(failed('b', `${address(path.join(folder('小美 的插件'), 'lib', '转发 消息.js'))}:7:1`)), '小美 的插件')
  assert.equal(where('小美 的插件'), 'lib/转发 消息.js:7')
  // A plugin whose id begins like another's is not taken for it.
  assert.equal(uncaught.record(failed('c', `${address(path.join(folder('bot-2'), 'index.js'))}:1:1`)), 'bot-2')
  // A CommonJS file, such as one of its dependencies, is named by its path.
  assert.equal(uncaught.record(failed('d', `${path.join(folder('bot'), 'node_modules', 'dep', 'index.js')}:3:9`)), 'bot')
  assert.equal(where('bot'), 'node_modules/dep/index.js:3')

  // The innermost file says whose it is, whatever called it.
  assert.equal(uncaught.record(failed('e', NODE, `${address(path.join(folder('bot-2'), 'a.js'))}:4:5`, `${address(path.join(folder('bot'), 'b.js'))}:6:7`, `${address(path.join(APP, 'out', 'index.js'))}:1:1`)), 'bot-2')
  assert.equal(where('bot-2'), 'a.js:4')

  // Other lines a stack can have: with no name before the place, after an await, and within `eval`.
  const line = `${address(path.join(folder('bot'), 'index.js'), '?v=1')}:31:2`
  for (const written of [`    at ${line}`, `    at async Promise.all (index 0)\n    at async ${line}`, `    at eval (eval at run (${line}), <anonymous>:1:1)`]) {
    const err = new Error('f')
    err.stack = `Error: f\n${written}`
    assert.equal(uncaught.record(err), 'bot', written)
    assert.equal(where('bot'), 'index.js:31', written)
  }
})

test('on Windows, a folder is found in a stack whatever case it is written in', { skip: process.platform !== 'win32' }, () => {
  const uncaught = keeping('Bot')
  const file = path.join(folder('Bot'), 'Index.js')
  const other = file.startsWith('C') ? `c${file.slice(1)}` : `${file[0]!.toUpperCase()}${file.slice(1)}`
  assert.equal(uncaught.record(failed('a', `${other}:3:1`)), 'Bot')
  assert.equal(uncaught.record(failed('b', `${file.toUpperCase()}:4:1`)), 'Bot')
  assert.equal(uncaught.failureOf('Bot')?.where, 'INDEX.JS:4', 'the file as the stack has it')
})

test("a plugin's file that a failure only speaks of is no sign of whose it is", () => {
  const uncaught = keeping('bot')
  const file = path.join(folder('bot'), 'package.json')
  // As when the app could not read a file of the plugin's.
  assert.equal(uncaught.record(failed(`ENOENT: no such file or directory, open '${file}'`, `${address(path.join(APP, 'main.js'))}:9:9`)), null)
  // Nor is what stands in a message of several lines, as of an error that quotes another with its stack.
  const quoted = `the request failed:\nError: inner\n    at run (${address(path.join(folder('bot'), 'index.js'))}:1:2)\n    at more (${address(file)}:1:1)`
  assert.equal(uncaught.record(failed(quoted, `${address(path.join(APP, 'main.js'))}:9:9`)), null)
  assert.equal(uncaught.record(failed(quoted, NODE)), null)
  assert.equal(uncaught.failureOf('bot'), undefined)
})

test("without a plugin's file in the stack, a failure is the plugin's whose code was running, and with none running the app's", async () => {
  const uncaught = keeping('bot', 'other')
  const app = `${address(path.join(APP, 'out', 'main', 'index.js'))}:1:1`
  // The app's code where it called a plugin's, whose file the stack has; and where a plugin had it
  // called without more, as a function of a service handed to a timer. On its own it is the app's.
  assert.equal(asPlugin('other', () => uncaught.record(failed('a', app, `${address(path.join(folder('bot'), 'x.js'))}:2:2`))), 'bot')
  assert.equal(asPlugin('other', () => uncaught.record(failed('b', app, NODE))), 'other')
  assert.equal(uncaught.record(failed('b', app, NODE)), null)

  // Where only Node's code is named, or nothing: a connection nobody listens to, or a text that was thrown.
  for (const thrown of [failed('connect ECONNREFUSED 127.0.0.1:1', NODE), new Error('no frames at all', { cause: 1 }), 'a text', null, undefined, 42, Symbol('s'), { code: 'E' }, Object.create(null)]) {
    if (thrown instanceof Error && thrown.message === 'no frames at all') thrown.stack = 'Error: no frames at all'
    assert.equal(asPlugin('bot', () => uncaught.record(thrown)), 'bot')
    assert.equal(uncaught.failureOf('bot')?.where, undefined)
    assert.equal(uncaught.record(thrown), null, 'with no plugin running, it is the app’s')
    assert.equal(asPlugin('not started', () => uncaught.record(thrown)), null, 'a plugin nobody knows of is none')
  }
  // Carried along into what its code sets going, and gone again once that is over.
  const later = await asPlugin('other', () => new Promise((resolve) => setTimeout(() => resolve(uncaught.record('late')), 1)))
  assert.equal(later, 'other')
  assert.equal(uncaught.record('outside'), null)
})

test('what the app does for a plugin is no code of the plugin’s, and what it refuses a plugin that does not deal with it is the plugin’s failure', async () => {
  // The plugin asks from a file of its own.
  const asks = path.join(folder('bot'), 'asks.mjs')
  await mkdir(folder('bot'), { recursive: true })
  await writeFile(asks, "export const ask = (askedBy, work) =>\n  askedBy('bot', work)\n")
  const { ask } = (await import(address(asks))) as { ask(how: typeof askedBy, work: () => Promise<unknown>): Promise<unknown> }
  const uncaught = keeping('bot', 'other')
  const app = `${address(path.join(APP, 'out', 'main', 'index.js'))}:1:1`
  // In the work, at once and later, and in what it sets going by itself: nobody's code but the app's.
  const inTheWork: (string | null)[] = []
  const note = (): void => void inTheWork.push(uncaught.record('a text'), uncaught.record(failed('of its own', app)))
  const done = await asPlugin('bot', async () => {
    const answer = await askedBy('bot', async () => {
      note()
      await Promise.resolve()
      note()
      setTimeout(note, 1)
      return 'done'
    })
    // The plugin goes on as itself once it has the answer.
    return [answer, uncaught.record('a text')]
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(done, ['done', 'bot'])
  assert.deepEqual(inTheWork, Array.from({ length: 6 }, () => null))

  // Refused, the plugin gets that very error. Where nobody deals with it, it is the failure of the
  // plugin that asked, whatever runs by then, and only its: the app's files are all its stack has.
  const refusal = failed('no such conversation', app)
  const handed = asPlugin('bot', () =>
    ask(askedBy, async () => {
      await Promise.resolve()
      throw refusal
    })
  )
  await assert.rejects(handed, (err) => err === refusal)
  assert.deepEqual([uncaught.record(refusal), asPlugin('other', () => uncaught.record(refusal))], ['bot', 'bot'])
  const { message, where } = uncaught.failureOf('bot') ?? {}
  assert.deepEqual([message, where], ['no such conversation', 'asks.mjs:2'], 'with where it asked')
  assert.equal(uncaught.record(failed('no such conversation', app)), null, 'another error that says the same is the app’s')
  // Asked with no file of a plugin's in that stack either, as from a timer, it is still the one that asked, whatever runs by then.
  const nowhere = failed('nor this one', app)
  await assert.rejects(askedBy('bot', () => Promise.reject(nowhere)), (err) => err === nowhere)
  assert.deepEqual([uncaught.record(nowhere), asPlugin('other', () => uncaught.record(nowhere))], ['bot', 'bot'])
  assert.deepEqual([uncaught.failureOf('bot')?.message, uncaught.failureOf('bot')?.where], ['nor this one', undefined])
  // A file of a plugin's in the stack says more: it dealt with the refusal, and failed with it.
  const passedOn = failed('no such conversation', `${address(path.join(folder('other'), 'bot.js'))}:8:3`, app)
  await assert.rejects(ask(askedBy, () => Promise.reject(passedOn)), (err) => err === passedOn)
  assert.deepEqual([uncaught.record(passedOn), uncaught.failureOf('other')?.where], ['other', 'bot.js:8'])
  // What is no object has no memory of who was refused: it is left as it is.
  await assert.rejects(
    askedBy('bot', () => Promise.reject('a text')),
    (err) => err === 'a text'
  )
})

test('a function a plugin handed over runs as its code whenever the app calls it, and is otherwise the same', async () => {
  const uncaught = keeping('bot', 'other')
  const owner = {
    base: 2,
    add: ofPlugin('bot', function (this: { base: number }, a: number, b: number): string {
      uncaught.record('in it')
      setTimeout(() => uncaught.record('in what it set going'), 1)
      return `${this.base + a + b}`
    })
  }
  // Called from another plugin's code as well: it is the one whose function it is.
  assert.equal(
    asPlugin('other', () => owner.add(3, 4)),
    '9'
  )
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual([uncaught.failureOf('bot')?.count, uncaught.failureOf('other')], [2, undefined])
  assert.throws(
    ofPlugin('bot', () => {
      throw new TypeError('as it was')
    }),
    /as it was/
  )
  // What is no function is left for whoever takes it to refuse.
  for (const other of [undefined, null, 'text', { run: 1 }]) assert.equal(ofPlugin('bot', other), other)
})

test('what a failure says is told on one line, with its cause, within a length, whatever was thrown', () => {
  const uncaught = keeping('bot')
  const says = (thrown: unknown): string => {
    assert.equal(
      asPlugin('bot', () => uncaught.record(thrown)),
      'bot'
    )
    return uncaught.failureOf('bot')!.message
  }
  const bare = (err: Error): Error => Object.assign(err, { stack: undefined })

  assert.equal(says(bare(new Error('two\n  lines\tof it'))), 'two lines of it')
  // A request that failed says why only in its cause.
  assert.equal(says(bare(new TypeError('fetch failed', { cause: bare(new Error('connect ECONNREFUSED 127.0.0.1:1')) }))), 'fetch failed: connect ECONNREFUSED 127.0.0.1:1')
  assert.equal(says(bare(new Error('it said: gone', { cause: 'gone' }))), 'it said: gone', 'a cause it names already is not named twice')
  // As Node reports a host of which no address could be reached: with no words of its own.
  assert.equal(says(bare(Object.assign(new AggregateError([new Error('::1 refused'), new Error('127.0.0.1 refused')]), { code: 'ECONNREFUSED' }))), '::1 refused; 127.0.0.1 refused')
  assert.equal(says(bare(Object.assign(new Error(''), { code: 'ETIMEDOUT' }))), 'ETIMEDOUT')
  assert.equal(says(bare(new RangeError(''))), 'RangeError')

  assert.deepEqual([says('a text'), says(''), says(null), says(undefined), says(404)], ['a text', 'Error', 'null', 'undefined', '404'])
  assert.equal(says({ status: 500, body: { error: 'x' } }), "{ status: 500, body: { error: 'x' } }")
  // Nothing that is thrown makes trouble of its own.
  const hostile = {
    get message(): string {
      throw new Error('no')
    },
    get stack(): string {
      throw new Error('no')
    }
  }
  assert.equal(says(hostile), 'Error')
  const round: { message: string; cause?: unknown } = { message: 'round' }
  round.cause = round
  assert.equal(says(round), 'round')

  // Cut between characters, and made whole where it was not.
  const long = says(`${'长'.repeat(298)}😀${'长'.repeat(500)}`)
  assert.ok(long.length <= 300 && long.endsWith('…') && isWhole(long), long.slice(-5))
  assert.ok(isWhole(says(`half ${'😀'.slice(0, 1)} of one`)))
})

test('a failure nothing says the source of is told as one a plugin may be behind, where any has run', () => {
  const uncaught = keeping()
  const told = (err: unknown, now: number): UncaughtNotice[] => (uncaught.recordOwn(err, now), uncaught.take())
  // As from Electron's own network request that nobody listens to for errors.
  const electron = failed('net::ERR_CONNECTION_REFUSED', 'node:electron/js2c/browser_init:2:126373')
  assert.deepEqual(told(electron, 0), [{ message: 'net::ERR_CONNECTION_REFUSED' }], 'with no plugin, it can only be the app')
  uncaught.started('bot', 'Bot', folder('bot'))
  uncaught.stopped('bot', 0)
  assert.deepEqual(told(electron, QUIET_MS), [{ message: 'net::ERR_CONNECTION_REFUSED', unsure: true }], 'also one that was stopped')
  assert.deepEqual(told(failed('in the app', 'node:internal/timers:581:17', `${address(path.join(APP, 'out', 'main', 'index.js'))}:1:1`), 2 * QUIET_MS), [{ message: 'in the app' }], 'the app’s code in the stack says it is the app’s')
})

test("a plugin's failures are counted from its start, and from its stop those of what it left running", () => {
  const uncaught = keeping('bot')
  const place = `${address(path.join(folder('bot'), 'index.js'))}:20:1`
  uncaught.record(failed('first', place), 1000)
  uncaught.record(failed('second', place.replace('20:1', '30:1')), 2000)
  const failure = uncaught.failureOf('bot')
  assert.deepEqual(failure, { message: 'second', where: 'index.js:30', at: 2000, count: 2 } satisfies PluginFailure)
  failure!.count = 99
  assert.equal(uncaught.failureOf('bot')?.count, 2, 'a copy')

  // Started again: nothing of before counts, and nothing of before is still told.
  uncaught.started('bot', 'New name', folder('bot'))
  assert.equal(uncaught.failureOf('bot'), undefined)
  assert.deepEqual(uncaught.take(), [])
  uncaught.record(failed('again', place), 3000)
  assert.deepEqual(uncaught.take(), [{ message: 'again', plugin: { id: 'bot', name: 'New name', running: true, where: 'index.js:20' } }] satisfies UncaughtNotice[])

  // Stopped: the same once more.
  const end = 3000 + TOLD_APART_MS
  uncaught.record(failed('and again', place.replace('20:1', '40:1')), end)
  uncaught.stopped('bot', end)
  assert.equal(uncaught.failureOf('bot'), undefined)
  assert.deepEqual(uncaught.take(), [])
  // What fails while it is stopped and right after comes of that: it is the plugin's, and no news.
  assert.equal(uncaught.record(failed('called off', place), end + 1), 'bot')
  uncaught.stopped('bot', end + 100)
  assert.equal(uncaught.record(failed('closed', place), end + 99 + CLOSING_MS), 'bot')
  assert.deepEqual([uncaught.failureOf('bot'), uncaught.take()], [undefined, []])
  // Later, it is what the plugin left running, and told at once, as of one that does not run.
  uncaught.record(failed('left running', place), end + 100 + CLOSING_MS)
  assert.deepEqual(uncaught.take(), [{ message: 'left running', plugin: { id: 'bot', name: 'New name', running: false, where: 'index.js:20' } }])
  assert.deepEqual([uncaught.failureOf('bot')?.count, uncaught.failureOf('never started')], [1, undefined])
  uncaught.stopped('never started')
  // Started again, it is a plugin that runs like any other from the first moment.
  uncaught.started('bot', 'Bot', folder('bot'))
  uncaught.record(failed('at once', place), end + 101 + CLOSING_MS)
  assert.deepEqual(uncaught.take().map(({ plugin }) => plugin?.running), [true])
})

test('the person is told of each kind of failure once, of another a minute later at the earliest, and of all again after a while of quiet', () => {
  const uncaught = keeping('bot', 'other')
  const at = (line: number, id = 'bot'): string => `${address(path.join(folder(id), 'index.js'))}:${line}:1`
  const told = (): string[] => uncaught.take().map(({ message, plugin }) => `${plugin?.id ?? 'app'}: ${message}`)
  const start = 1_000_000

  uncaught.record(failed('the first of several', at(1)), start)
  uncaught.record(failed('what came of it', at(2)), start + 5)
  // Every source is told of by itself.
  uncaught.record(failed('of another plugin', at(1, 'other')), start + 10)
  uncaught.recordOwn(new Error('of the app'), start + 15)
  assert.deepEqual(told(), ['bot: the first of several', 'other: of another plugin', 'app: of the app'])
  assert.deepEqual(told(), [], 'each is handed out once')

  // The same place again is nothing new, whatever it says, however much later.
  uncaught.record(failed('something else from the same line', at(1)), start + 2 * TOLD_APART_MS)
  assert.deepEqual(told(), [])
  // Another place is, once a minute has gone by; until then it is not, and is not forgotten either.
  uncaught.record(failed('what came of it, again', at(2)), start + 2 * TOLD_APART_MS + 1)
  assert.deepEqual(told(), ['bot: what came of it, again'])
  uncaught.record(failed('a third place', at(3)), start + 2 * TOLD_APART_MS + 2)
  assert.deepEqual(told(), [])
  uncaught.record(failed('a third place', at(3)), start + 3 * TOLD_APART_MS + 1)
  assert.deepEqual(told(), ['bot: a third place'])

  // Where no place is known, the same words are the same failure, whatever numbers are in them.
  const loose = (message: string, when: number): string | null => asPlugin('other', () => uncaught.record(failed(message, NODE), when))
  loose('request 17 to 127.0.0.1:8080 failed', start + 4 * TOLD_APART_MS)
  assert.deepEqual(told(), ['other: request 17 to 127.0.0.1:8080 failed'])
  loose('request 18 to 127.0.0.1:8081 failed', start + 6 * TOLD_APART_MS)
  assert.deepEqual(told(), [])
  uncaught.recordOwn(new Error('of the app'), start + 6 * TOLD_APART_MS)
  assert.deepEqual(told(), [])

  // It goes on failing and is never quiet for long: it stays with that.
  let when = start + 3 * TOLD_APART_MS + 1
  for (let i = 0; i < 4; i++) uncaught.record(failed('on and on', at(1)), (when += QUIET_MS - 1))
  assert.deepEqual(told(), [])
  // After a while of quiet, the same failure is told anew.
  uncaught.record(failed('after a while', at(1)), when + QUIET_MS)
  assert.deepEqual(told(), ['bot: after a while'])
  assert.equal(uncaught.failureOf('bot')?.count, 11, 'all are counted, told or not')
})

test('the page is told at once that there is something new, and then once a second while more comes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let emitted = 0
  const uncaught = new Uncaught({
    appDir: APP,
    emit: () => {
      emitted++
      // As when the window goes away that very moment: nothing comes of it here.
      throw new Error('Object has been destroyed')
    }
  })
  uncaught.started('bot', 'Bot', folder('bot'))
  const fail = (): string | null => asPlugin('bot', () => uncaught.record('x'))
  fail()
  assert.equal(emitted, 1)
  for (let i = 0; i < 50; i++) fail()
  assert.equal(emitted, 1, 'a flood is one piece of news')
  t.mock.timers.tick(TELL_EVERY_MS)
  assert.equal(emitted, 2, 'that there was more is told once the second is over')
  t.mock.timers.tick(TELL_EVERY_MS)
  assert.equal(emitted, 2, 'and nothing after it when there was no more')
  fail()
  assert.equal(emitted, 3, 'the next is told at once again')
  // A failure of the app's own is news too.
  t.mock.timers.tick(TELL_EVERY_MS)
  uncaught.recordOwn(new Error('y'))
  assert.equal(emitted, 4)
})

test('errors and promises nobody handled are both heard of, and whatever hears them cannot make it worse', (t) => {
  const target = new EventEmitter()
  const heard: string[] = []
  onUncaught(target as unknown as NodeJS.Process, (err, kind) => {
    heard.push(`${kind}: ${String(err)}`)
    if (err === 'bad') throw new Error('in the handling')
  })
  const written = t.mock.method(console, 'error', () => {})
  target.emit('uncaughtException', 'one', 'uncaughtException')
  target.emit('unhandledRejection', 'two', Promise.resolve())
  target.emit('uncaughtException', 'bad')
  target.emit('unhandledRejection', 'bad')
  assert.deepEqual(heard, ['error: one', 'rejection: two', 'error: bad', 'rejection: bad'])
  assert.equal(written.mock.callCount(), 2, 'a failure in the handling is written down')
})

test('a failure is written down whatever it is, and nothing that goes wrong with that comes out', (t) => {
  // Throws itself when it is printed. Printed once more by whoever handles that, it throws again.
  const hostile = {
    message: 'throws itself',
    [inspect.custom](): never {
      throw this
    }
  }
  const worse = {
    get message(): string {
      throw new Error('no')
    },
    [inspect.custom](): never {
      throw new Error('no')
    }
  }
  assert.match(inFull(new TypeError('with its stack')), /^TypeError: with its stack\n {4}at /)
  assert.deepEqual([inFull('a text'), inFull(hostile), inFull(worse)], ["'a text'", 'throws itself', 'Error'])

  const target = new EventEmitter()
  // Handling it fails with what was thrown, whatever that is.
  onUncaught(target as unknown as NodeJS.Process, (err) => {
    throw err
  })
  const lines: unknown[][] = []
  const printed = t.mock.method(console, 'error', (...args: unknown[]) => void lines.push(args))
  target.emit('uncaughtException', hostile)
  target.emit('unhandledRejection', worse)
  writeDown('here:', hostile)
  const what = '[main] what nobody caught could not be dealt with:'
  assert.deepEqual(lines, [
    [what, 'throws itself'],
    [what, 'Error'],
    ['here:', 'throws itself']
  ])
  // With a console that fails, there is nowhere to write it, and that is all.
  printed.mock.mockImplementation(() => {
    throw new Error('a console that fails')
  })
  target.emit('uncaughtException', new Error('x'))
  target.emit('unhandledRejection', hostile)
  writeDown('here:', 'x')
  assert.equal(printed.mock.callCount(), 6, 'it was tried each time')
})

/** A plugin that hands a function to every service of the app, each telling the test that it runs. */
const HANDS_OVER = `export const inject = ['tools', 'sampling', 'ui', 'trace', 'chat', 'config']

// A tool that is more than its own fields: its name is computed, and its run needs the rest of it.
class Tool {
  description = 'A tool made as a class'
  needsPermission = false
  get name() {
    return 'probe_tool'
  }
  words() {
    return 'the rest of it'
  }
  run(args, context) {
    globalThis.__runs('tool')
    return this.words() + ' ' + args.said + ' ' + context.workspace
  }
}

export function apply(ctx) {
  ctx.tools.register(new Tool())
  ctx.sampling.provide(() => (globalThis.__runs('sampling'), { temperature: 0.5 }))
  ctx.sampling.plain(() => globalThis.__runs('plain') === 'yes')
  ctx.ui.handle('ask', (payload) => (globalThis.__runs('ui'), payload + '!'))
  ctx.ui.handle('work', async () => [
    (await ctx.chat.append({ conversation: 'c1', name: 'Probe', text: 'hello' })).queued,
    await ctx.config.set({ a: 1 }),
    globalThis.__runs('after both')
  ])
  // More at once than may be written within a minute, each on its way before the one before it is kept.
  ctx.ui.handle('burst', async () => {
    const asked = Array.from({ length: 25 }, (_, i) => ctx.chat.append({ conversation: 'burst', name: 'Probe', text: String(i) }))
    return (await Promise.allSettled(asked)).map(({ status }) => status)
  })
  ctx.trace.observe(() => void globalThis.__runs('trace'))
  ctx.chat.observe(() => void globalThis.__runs('chat'))
  ctx.effect(() => () => void globalThis.__runs('cleanup'))
  // What is none of it is refused as it always was.
  const refused = (attempt) => {
    try {
      attempt()
      return 'taken'
    } catch (err) {
      return err.message
    }
  }
  globalThis.__refused = [
    refused(() => ctx.tools.register(null)),
    refused(() => ctx.tools.register({ name: 'no_run', description: 'd' })),
    refused(() => ctx.sampling.provide('text')),
    refused(() => ctx.sampling.plain({})),
    refused(() => ctx.ui.handle('other', undefined)),
    refused(() => ctx.trace.observe(1)),
    refused(() => ctx.chat.observe(null))
  ]
}
`

test("whatever a plugin hands to the app runs as its code when the app calls it, and is otherwise what it handed over", async () => {
  const dir = await tempFolder('starbench-uncaught-')
  await mkdir(path.join(dir, 'plugins', 'probe'), { recursive: true })
  await writeFile(path.join(dir, 'plugins', 'probe', 'package.json'), JSON.stringify({ name: 'Probe', version: '1.0.0', type: 'module' }))
  await writeFile(path.join(dir, 'plugins', 'probe', 'index.js'), HANDS_OVER)

  const uncaught = new Uncaught({ appDir: APP, emit: () => {} })
  /** What the plugin does, and what the manager says of it. */
  const runs: string[] = []
  const watched: Pick<Uncaught, 'started' | 'stopped' | 'failureOf'> = {
    started: (id, name, dir) => {
      runs.push(`started ${id} (${name})`)
      uncaught.started(id, name, dir)
    },
    stopped: (id) => {
      runs.push(`stopped ${id}`)
      uncaught.stopped(id)
    },
    failureOf: (id) => uncaught.failureOf(id)
  }
  const shared = globalThis as { __runs?: (what: string) => string; __refused?: string[] }
  // A text says nothing of where it was thrown: only whose code runs says whose it is.
  shared.__runs = (what) => {
    runs.push(`${what}: ${uncaught.record('a text') ?? 'nobody'}`)
    return 'yes'
  }
  const [tools, sampling, channel, trace, chat] = [new ToolRegistry(), new SamplingRegistry(), new PluginChannel(), new TraceRegistry(), new ChatRegistry()]
  // What the app does where a plugin asks for a message or for its settings to be kept.
  const kept: string[] = []
  chat.connect({
    current: () => null,
    write: async (conversation, message) => {
      await Promise.resolve()
      if (conversation === 'burst') {
        kept.push(message.content)
        return 'written'
      }
      shared.__runs?.('the app writes')
      return 'queued'
    }
  })
  const configs = {
    get: () => ({}),
    set: async () => {
      await Promise.resolve()
      shared.__runs?.('the app saves')
    }
  }
  const kernel = await createKernel({ tools, sampling, channel, trace, chat, configs })
  const manager = new PluginManager({ root: kernel.root, tools, dir: path.join(dir, 'plugins'), stateFile: path.join(dir, 'plugins.json'), uncaught: watched })
  await manager.init()
  try {
    await manager.setEnabled('probe', true)
    assert.deepEqual(runs.splice(0), ['started probe (Probe)'])
    assert.deepEqual(shared.__refused, [
      'Tool spec must be an object',
      'Tool "no_run" needs a run function',
      'A sampling source must be a function',
      'A source for plain chats must be a function',
      'The handler "other" must be a function',
      'An observer must be a function',
      'A listener must be a function'
    ])

    const target = { provider: 'p', kind: 'openai-chat' as const, baseURL: 'http://localhost', local: true, model: 'm' }
    assert.equal(await tools.execute('probe_tool', '{"said":"words"}', { workspace: 'W', signal: new AbortController().signal }), 'the rest of it words W')
    assert.deepEqual(tools.list(), [{ name: 'probe_tool', description: 'A tool made as a class', source: 'probe', needsPermission: false }])
    assert.deepEqual(sampling.paramsFor(target), { temperature: 0.5 })
    assert.equal(sampling.plainFor(target), true)
    assert.equal(await channel.call('probe', 'ask', 'hello'), 'hello!')
    trace.emit({} as ExchangeDraft, 'c1')
    chat.emit({ type: 'turn-end', conversation: 'c1', reason: 'done' })
    assert.deepEqual(runs.splice(0), ['tool', 'sampling', 'plain', 'ui', 'trace', 'chat'].map((what) => `${what}: probe`))
    // What it asks of the app is the app's work, and it goes on as itself after that.
    assert.deepEqual(await channel.call('probe', 'work', null), [true, undefined, 'yes'])
    assert.deepEqual(runs.splice(0), ['the app writes: nobody', 'the app saves: nobody', 'after both: probe'])
    // Several at once are counted as they are asked for, and kept in that order.
    assert.deepEqual(await channel.call('probe', 'burst', null), [...Array<string>(20).fill('fulfilled'), ...Array<string>(5).fill('rejected')])
    assert.deepEqual(kept, Array.from({ length: 20 }, (_, i) => String(i)))
    assert.equal(uncaught.record('a text'), null, 'the app’s own code is none of the plugin’s')

    await manager.setEnabled('probe', false)
    assert.deepEqual([tools.list(), sampling.paramsFor(target), sampling.plainFor(target)], [[], {}, false], 'and all of it is gone when the plugin is')
    chat.emit({ type: 'turn-end', conversation: 'c1', reason: 'done' })
    // Its cleanup runs as its code too, and it is said to be stopped before and after that.
    assert.deepEqual(runs, ['stopped probe', 'cleanup: probe', 'stopped probe'])
  } finally {
    delete shared.__runs
    delete shared.__refused
    await kernel.dispose()
  }
})

test('a tool is kept as the plugin handed it over, whatever kind of object it is, and runs as its code', async () => {
  const uncaught = keeping('probe')
  /** Whose code runs. A text says nothing of where it was thrown. */
  const whose = (): string => uncaught.record('a text') ?? 'nobody'
  // All that is told of it comes from fields that only an object of the class itself has.
  class Private {
    #words = 'kept in a private field'
    #parameters = { type: 'object', properties: { said: { type: 'string' } } }
    #asks = false
    get name(): string {
      return 'private_tool'
    }
    get description(): string {
      return this.#words
    }
    get parameters(): Record<string, unknown> {
      return this.#parameters
    }
    get needsPermission(): boolean {
      return this.#asks
    }
    run(args: Record<string, unknown>): string {
      return `${this.#words}, ${String(args.said)}, ${whose()}`
    }
  }
  const frozen: ToolSpec = Object.freeze({ name: 'frozen_tool', description: 'frozen', run: whose })
  const bare: ToolSpec = Object.assign(Object.create(null) as ToolSpec, { name: 'bare_tool', description: 'bare', run: whose })
  const changing: ToolSpec = { name: 'changing_tool', description: 'first', run: () => 'first' }

  const tools = new ToolRegistry()
  const kernel = await createKernel({ tools })
  const run = (name: string, args: object = {}): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace: '.', signal: new AbortController().signal })
  try {
    await kernel.root.plugin({
      name: 'probe',
      inject: ['tools'],
      apply: (ctx: Context) => {
        for (const tool of [new Private(), frozen, bare, changing]) ctx.tools.register(tool)
      }
    })
    assert.deepEqual(
      tools.list().find((tool) => tool.name === 'private_tool'),
      { name: 'private_tool', description: 'kept in a private field', source: 'probe', needsPermission: false }
    )
    assert.deepEqual(tools.specs().find((tool) => tool.name === 'private_tool')?.parameters, { type: 'object', properties: { said: { type: 'string' } } })
    assert.equal(await run('private_tool', { said: 'words' }), 'kept in a private field, words, probe')
    assert.deepEqual([await run('frozen_tool'), await run('bare_tool'), await run('changing_tool')], ['probe', 'probe', 'first'])
    // What a plugin changes of its tool later counts.
    changing.description = 'second'
    changing.run = () => `second, ${whose()}`
    assert.deepEqual([tools.list().find((tool) => tool.name === 'changing_tool')?.description, await run('changing_tool')], ['second', 'second, probe'])
    // What it throws is told to the model as before, at once or later.
    changing.run = () => {
      throw new Error('at once')
    }
    assert.equal(await run('changing_tool'), 'Error: at once')
    changing.run = async () => Promise.reject(new Error('later'))
    assert.equal(await run('changing_tool'), 'Error: later')
  } finally {
    await kernel.dispose()
  }
  // A tool that is no plugin's runs as nobody's code.
  tools.register({ name: 'own_tool', description: 'the app’s own', run: whose }, 'builtin')
  assert.equal(await run('own_tool'), 'nobody')
})

/** A plugin that fails in code nobody calls for it: as it is read, by what `apply` and its tool set going, and by what it leaves running. */
const FAILS = `import { spawn } from 'node:child_process'
import http from 'node:http'
import net from 'node:net'

// As the module is read.
spawn('no-such-program-for-starbench')

export const inject = ['tools', 'chat', 'config']

export function apply(ctx) {
  ctx.effect(() => {
    const beat = setInterval(() => {
      if (!globalThis.__beat) return
      globalThis.__beat = false
      throw 'a text from a timer of apply'
    }, 5)
    return () => clearInterval(beat)
  })
  const server = http.createServer(async (req, res) => {
    if (req.url === '/async') throw new Error('an async handler') // async handler
    res.end()
  })
  server.on('request', (req) => {
    if (req.url === '/sync') throw new TypeError('a handler') // handler
  })
  const gone = { conversation: 'gone', name: 'A', text: 'b' }
  const asked = (url) => new Promise((resolve) => server.listening ? resolve() : server.listen(0, '127.0.0.1', resolve)).then(() => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: url, agent: false }).on('error', () => {})
  })
  ctx.effect(() => () => {
    server.closeAllConnections()
    server.close()
  })
  ctx.effect(() => {
    const off = new AbortController()
    void new Promise((resolve, reject) => off.signal.addEventListener('abort', () => reject(off.signal.reason)))
    // What it calls off fails while this is not over yet.
    return () => {
      off.abort()
      return new Promise((resolve) => setTimeout(resolve, 150))
    }
  })
  const ways = {
    timer: () => void setTimeout(() => { throw new Error('a timer') }, 1), // timer
    microtask: () => void queueMicrotask(() => { throw new Error('a microtask') }), // microtask
    sync: () => asked('/sync'),
    async: () => asked('/async'),
    text: () => void setTimeout(() => { throw 'a text' }, 1),
    program: () => void spawn('no-such-program-for-starbench'),
    port: () => asked('/').then(() => void net.createServer().listen(server.address().port, '127.0.0.1')),
    promise: () => void Promise.reject(new Error('a promise')), // promise
    // Asked of the app, refused later, and not dealt with: waited for or not, from a timer, and with nothing of its own around it.
    refused: () => void ctx.chat.append(gone), // refused
    refusedLater: () => void setTimeout(() => void ctx.chat.append(gone), 1), // from a timer
    refusedBound: () => void setTimeout(ctx.chat.append.bind(ctx.chat), 1, gone),
    refusedWaiting: () => void (async () => { await ctx.chat.append(gone) })(), // waited for
    refusedAtOnce: () => void ctx.chat.append({}), // at once
    unsaved: () => void ctx.config.set({ a: 1 }), // unsaved
    // A function of a service without the service.
    lost: () => void setTimeout(ctx.chat.append, 1, gone),
    // Dealt with by the plugin.
    caught: () => void ctx.chat.append(gone).catch(() => {}),
    // What throws itself when it is printed, and an error while the console the plugin put in place fails.
    hostile: () => void setTimeout(() => { throw { message: 'throws itself', [Symbol.for('nodejs.util.inspect.custom')]() { throw this } } }, 1),
    badConsole: () => {
      const real = console.error
      console.error = () => { throw new Error('a console that fails') }
      setTimeout(() => { console.error = real }, 20)
      setTimeout(() => { throw new Error('while the console fails') }, 1) // bad console
    }
  }
  ctx.tools.register({ name: 'fail', description: 'd', needsPermission: false, run: ({ way }) => ways[way]() })
  // Not under ctx.effect: left running when the plugin is switched off. Called by the test, as a timer would.
  globalThis.__left = () => setTimeout(() => { throw new Error('left running') }, 1) // left
}
`

test('whatever a plugin fails at where nobody catches it, the process goes on and knows which plugin it was', async () => {
  const dir = await tempFolder('starbench-uncaught-')
  await mkdir(path.join(dir, 'plugins', 'fails'), { recursive: true })
  await writeFile(path.join(dir, 'plugins', 'fails', 'package.json'), JSON.stringify({ name: '出错的插件', version: '1.0.0', type: 'module' }))
  await writeFile(path.join(dir, 'plugins', 'fails', 'index.js'), FAILS)
  /** The line of the plugin that is marked so. */
  const lineOf = (mark: string): string => `index.js:${FAILS.split('\n').findIndex((line) => line.endsWith(`// ${mark}`)) + 1}`

  const ways = ['timer', 'microtask', 'sync', 'async', 'text', 'program', 'port', 'promise', 'refused', 'refusedLater', 'refusedBound', 'refusedWaiting', 'refusedAtOnce', 'unsaved', 'lost', 'hostile', 'badConsole']
  const child = spawn(process.execPath, [path.resolve('test/fixtures/uncaught-host.ts'), dir, ...ways], { stdio: ['ignore', 'pipe', 'pipe'] })
  let [out, err] = ['', '']
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk))
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (err += chunk))
  const late = setTimeout(() => child.kill(), GOES_ON_MS)
  const code = await new Promise((resolve) => child.on('close', resolve))
  clearTimeout(late)
  assert.equal(code, 0, `it ended with ${code}: ${err}`)

  interface Line {
    way: string
    kind?: string
    plugin?: string | null
    failure?: PluginFailure
    notices?: UncaughtNotice[]
  }
  const lines = out.trim().split('\n').map((line) => JSON.parse(line) as Line)
  const by = (way: string): Line => lines.find((line) => line.way === way) ?? assert.fail(`nothing of ${way}: ${out}`)
  assert.equal(lines.at(-1)?.way, 'end', 'it ran to its end')

  const expected: Record<string, { kind: string; message: RegExp; where?: string }> = {
    start: { kind: 'error', message: /ENOENT/ },
    apply: { kind: 'error', message: /^a text from a timer of apply$/ },
    timer: { kind: 'error', message: /^a timer$/, where: lineOf('timer') },
    microtask: { kind: 'error', message: /^a microtask$/, where: lineOf('microtask') },
    sync: { kind: 'error', message: /^a handler$/, where: lineOf('handler') },
    async: { kind: 'rejection', message: /^an async handler$/, where: lineOf('async handler') },
    text: { kind: 'error', message: /^a text$/ },
    program: { kind: 'error', message: /ENOENT/ },
    port: { kind: 'error', message: /EADDRINUSE/ },
    promise: { kind: 'rejection', message: /^a promise$/, where: lineOf('promise') },
    refused: { kind: 'rejection', message: /^no such conversation$/, where: lineOf('refused') },
    refusedLater: { kind: 'rejection', message: /^no such conversation$/, where: lineOf('from a timer') },
    refusedBound: { kind: 'rejection', message: /^no such conversation$/ },
    refusedWaiting: { kind: 'rejection', message: /^no such conversation$/, where: lineOf('waited for') },
    refusedAtOnce: { kind: 'rejection', message: /name/, where: lineOf('at once') },
    unsaved: { kind: 'rejection', message: /^the disk is full$/, where: lineOf('unsaved') },
    lost: { kind: 'error', message: /undefined/ },
    hostile: { kind: 'error', message: /^throws itself$/ },
    badConsole: { kind: 'error', message: /^while the console fails$/, where: lineOf('bad console') }
  }
  let count = 0
  for (const [way, { kind, message, where }] of Object.entries(expected)) {
    const { failure, ...heard } = by(way)
    assert.deepEqual(heard, { way, kind, plugin: 'fails' })
    assert.match(failure?.message ?? '', message, way)
    assert.deepEqual([failure?.where, failure?.count], [where, ++count], `${way}: what the plugins page is told`)
  }
  assert.equal(by('caught').failure?.count, count, 'a refusal it dealt with is no failure')
  assert.match(err, /^fails failed: throws itself\r?$/m, 'written down as much as can be said of it')
  assert.deepEqual(by('told').notices, [{ message: by('start').failure!.message, plugin: { id: 'fails', name: '出错的插件', running: true } }], 'the first of them is told, under the name of the plugin')

  assert.deepEqual(by('closing'), { way: 'closing', kind: 'rejection', plugin: 'fails', notices: [] }, 'what it called off as it stopped is no news, and it starts from nothing')
  assert.deepEqual(by('just stopped'), { way: 'just stopped', kind: 'error', plugin: 'fails', notices: [] })
  const left = by('left')
  assert.deepEqual([left.kind, left.plugin, left.failure?.where, left.failure?.count], ['error', 'fails', lineOf('left'), 1])
  assert.deepEqual(left.notices, [{ message: 'left running', plugin: { id: 'fails', name: '出错的插件', running: false, where: lineOf('left') } }])
  assert.deepEqual(by('own'), { way: 'own', kind: 'error', plugin: null }, 'what is no plugin’s is laid on none')
})

test("what a plugin listens with fails as the app calls it: the app caught that, and it is the plugin's failure all the same", () => {
  const uncaught = keeping('bot', 'other')
  // As the main process hands on what the two registries caught (index.ts).
  const failedFor = (owner: string, err: unknown): void => void asPlugin(owner, () => uncaught.record(err))
  const chat = new ChatRegistry(failedFor)
  const trace = new TraceRegistry(failedFor)
  // The stack of the first names files of this test only, and the second has none at all.
  chat.observe(() => {
    throw new Error('the listener broke')
  }, 'bot')
  trace.observe(() => {
    throw 'the watcher broke'
  }, 'other')

  chat.emit({ type: 'turn-end', conversation: 'c', reason: 'done' })
  assert.equal(uncaught.failureOf('bot')?.message, 'the listener broke')
  // What the plugin words is kept as text: nothing of it that steers a terminal or turns the direction of text around.
  const steering = `red${String.fromCharCode(27)}[31m and ${String.fromCodePoint(0x202e)}turned${String.fromCodePoint(0x2066)}${String.fromCharCode(7)}`
  assert.equal(asPlugin('bot', () => uncaught.record(new Error(steering))), 'bot')
  assert.equal(uncaught.failureOf('bot')?.message, 'red [31m and turned')
  assert.equal(uncaught.failureOf('other'), undefined)
  trace.emit({} as ExchangeDraft, 'c')
  assert.equal(uncaught.failureOf('other')?.count, 1)
  assert.deepEqual(uncaught.take().map((notice) => notice.plugin?.id), ['bot', 'other'], 'the person is told of both, as of any other failure of a plugin')
})
