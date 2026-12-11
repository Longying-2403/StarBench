// One plugin must not hold up the others. One that does not come to its start or to its stop, or
// whose files never finish loading, is waited for only so long, and what becomes of it later is
// told all the same (main/plugins.ts). Nothing of it is left in the app once it is switched off
// (main/kernel.ts).

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { createKernel } from '../src/main/kernel.ts'
import { PluginChannel } from '../src/main/plugin-channel.ts'
import { ChatRegistry } from '../src/main/plugin-chat.ts'
import { PluginManager } from '../src/main/plugins.ts'
import type { PluginManagerOptions } from '../src/main/plugins.ts'
import { SamplingRegistry } from '../src/main/sampling.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { TraceRegistry } from '../src/main/trace.ts'
import type { ExchangeDraft } from '../src/main/trace.ts'
import { Uncaught } from '../src/main/uncaught.ts'
import type { PluginInfo } from '../src/shared/types.ts'
import { WAITED_MS, until } from './waiting.ts'

/** What the plugins here reach by name: where they write down what they do, whose code is running, and gates they wait at until the test opens them. */
interface Shared {
  did: string[]
  who(): string
  wait(gate: string): Promise<void>
}
const global = globalThis as { __stop?: Shared }
/** What a plugin here handed to the test under a name. */
const handed = <T>(name: string): T => (global.__stop as unknown as Record<string, T>)[name]!

/** Code of a plugin: adds a tool of that name, which answers with what `answer` comes to. */
const tool = (name: string, answer = `'x'`): string => `ctx.tools.register({ name: '${name}', description: 'd', run: () => ${answer} })`
const target = { provider: 'p', kind: 'openai-chat' as const, baseURL: 'http://localhost', local: true, model: 'm' }

/** A manager with these plugins, as the app has it: the kernel's services, and the configs kept by the manager. */
async function setup(
  t: TestContext,
  plugins: Record<string, string>,
  { waits, enabled = [], tellFails = false }: { waits?: PluginManagerOptions['waits']; enabled?: string[]; /** Telling the page fails, as where it is gone. */ tellFails?: boolean } = {}
) {
  const base = await mkdtemp(path.join(os.tmpdir(), 'starbench-stop-'))
  for (const [id, code] of Object.entries(plugins)) {
    await mkdir(path.join(base, 'plugins', id), { recursive: true })
    await writeFile(path.join(base, 'plugins', id, 'package.json'), JSON.stringify({ name: id, version: '1.0.0', type: 'module' }))
    await writeFile(path.join(base, 'plugins', id, 'index.js'), code)
  }
  const stateFile = path.join(base, 'plugins.json')
  await writeFile(stateFile, JSON.stringify(Object.fromEntries(enabled.map((id) => [id, { enabled: true }]))))

  const gates = new Map<string, { opened: Promise<void>; open: () => void }>()
  const gate = (name: string): { opened: Promise<void>; open: () => void } => {
    const known = gates.get(name)
    if (known) return known
    let open = (): void => {}
    const opened = new Promise<void>((resolve) => {
      open = resolve
    })
    const made = { opened, open }
    gates.set(name, made)
    return made
  }
  let over = false
  /** What the plugins did and what the manager said, in order. */
  const did: string[] = []
  const uncaught = new Uncaught({ appDir: path.resolve(import.meta.dirname, '..', 'src'), emit: () => {} })
  // A text says nothing of where it was thrown: only whose code runs says whose it is.
  global.__stop = { did, who: () => uncaught.record('a text') ?? 'nobody', wait: (name) => (over ? Promise.resolve() : gate(name).opened) }

  const registries = { tools: new ToolRegistry(), sampling: new SamplingRegistry(), channel: new PluginChannel(), trace: new TraceRegistry(), chat: new ChatRegistry() }
  const kernel = await createKernel({ ...registries, configs: { get: (id) => manager.configOf(id), set: (id, value) => manager.setConfig(id, value) } })
  const manager: PluginManager = new PluginManager({
    root: kernel.root,
    tools: registries.tools,
    dir: path.join(base, 'plugins'),
    stateFile,
    uncaught: {
      started: (id, name, folder) => {
        did.push(`started ${id}`)
        uncaught.started(id, name, folder)
      },
      stopped: (id) => {
        did.push(`stopped ${id}`)
        uncaught.stopped(id)
      },
      failureOf: () => undefined
    },
    changed: () => {
      did.push('changed')
      if (tellFails) throw new Error('the page is gone')
    },
    waits
  })
  t.after(async () => {
    // The kernel's end waits for every plugin that uses a service, so none may wait for anything any more.
    over = true
    for (const { open } of gates.values()) open()
    await kernel.dispose()
    delete global.__stop
  })
  await manager.init()
  return {
    ...registries,
    manager,
    did,
    /** The plugin a failure is traced to. */
    traced: (err: unknown) => uncaught.record(err),
    open: (name: string) => gate(name).open(),
    info: async (id: string): Promise<PluginInfo> => {
      const info = (await manager.list()).find((plugin) => plugin.id === id)
      assert.ok(info, `plugin ${id} is listed`)
      return info
    },
    /** How a plugin is listed: its status, and what is wrong with it. */
    shown: async (id: string): Promise<unknown[]> => (await manager.list()).filter((plugin) => plugin.id === id).flatMap(({ status, error }) => [status, error]),
    saved: async (): Promise<Record<string, unknown>> => JSON.parse(await readFile(stateFile, 'utf8')) as Record<string, unknown>,
    answer: (name: string) => registries.tools.execute(name, '{}', { workspace: '.', signal: new AbortController().signal })
  }
}

test('a plugin that does not come to its stop is not waited for any longer, and the others are switched as ever', async (t) => {
  const { manager, tools, did, open, info } = await setup(
    t,
    {
      stuck: `export const inject = ['tools']
        export function apply(ctx) {
          ${tool('stuck_tool')}
          ctx.effect(() => () => {
            globalThis.__stop.did.push('cleaning up')
            return globalThis.__stop.wait('cleanup')
          })
        }`,
      other: `export const inject = ['tools']
        export function apply(ctx) { ${tool('other_tool')} }`
    },
    { waits: { stop: 300 } }
  )
  await manager.setEnabled('stuck', true)
  await manager.setEnabled('other', true)
  assert.deepEqual(did.splice(0), ['started stuck', 'started other'])

  // The other one is switched off right after, as with two clicks in a row.
  const begun = Date.now()
  const off = manager.setEnabled('stuck', false).then(() => void did.push('off'))
  const otherOff = manager.setEnabled('other', false).then(() => void did.push('other off'))
  await off
  const took = Date.now() - begun
  assert.ok(took >= 290, `it was waited for as long as it was to be, and not for ${took} ms`)
  await otherOff
  // It is not said to be stopped once more: it is not.
  assert.deepEqual(did.splice(0), ['stopped stuck', 'cleaning up', 'off', 'stopped other', 'stopped other', 'other off'])
  const { status, enabled, run, unstopped } = await info('stuck')
  assert.deepEqual([status, enabled, run], ['disabled', false, 0])
  assert.ok(unstopped !== undefined && unstopped >= begun && unstopped <= Date.now(), `listed as not having stopped, since ${unstopped}`)
  assert.deepEqual(tools.list(), [])
  assert.equal('unstopped' in (await info('other')), false)

  // It stops after all: that is said, and what fails from then on comes of that.
  open('cleanup')
  await until(() => did.includes('changed'))
  assert.deepEqual(did, ['stopped stuck', 'changed'])
  assert.equal('unstopped' in (await info('stuck')), false)
})

test('a plugin that takes its time to stop is waited for, and settings are saved in the meantime', async (t) => {
  const { manager, did, open, info, saved } = await setup(
    t,
    {
      slow: `export function apply(ctx) {
        ctx.effect(() => async () => {
          globalThis.__stop.did.push('cleaning up')
          await globalThis.__stop.wait('cleanup')
          globalThis.__stop.did.push('cleaned up')
        })
      }`,
      other: `export function apply() {}`
    },
    { waits: { stop: 60_000 }, enabled: ['slow', 'other'] }
  )
  did.length = 0
  const off = manager.setEnabled('slow', false).then(() => void did.push('off'))
  await until(() => did.includes('cleaning up'))
  // This comes to its end while the switch is still waiting.
  await manager.setConfig('other', { word: 'kept' })
  assert.deepEqual(await saved(), { slow: { enabled: false }, other: { enabled: true, config: { word: 'kept' } } })
  assert.equal(did.includes('off'), false)
  open('cleanup')
  await off
  assert.deepEqual(did, ['stopped slow', 'cleaning up', 'cleaned up', 'stopped slow', 'off'])
  assert.equal('unstopped' in (await info('slow')), false)
})

test('a plugin can wait for its settings to be saved while it starts and while it stops', async (t) => {
  const { manager, did, info, saved } = await setup(
    t,
    {
      saver: `export const inject = ['config']
        export async function apply(ctx, config) {
          const saving = ctx.config.set({ ...config, starts: (config.starts ?? 0) + 1 })
          globalThis.__stop.did.push('it has ' + ctx.config.get().starts)
          await saving
          ctx.effect(() => () => ctx.config.set({ ...ctx.config.get(), stops: (config.stops ?? 0) + 1 }))
        }`
    },
    { waits: { start: WAITED_MS, stop: WAITED_MS } }
  )
  const now = async (): Promise<unknown> => {
    const { status, unstopped } = await info('saver')
    return { status, unstopped, saved: await saved() }
  }
  await manager.setEnabled('saver', true)
  assert.deepEqual(await now(), { status: 'active', unstopped: undefined, saved: { saver: { enabled: true, config: { starts: 1 } } } })
  assert.deepEqual(did, ['started saver', 'it has 1'], 'what it saves holds at once, and not only once it is in the file')
  await manager.reload('saver')
  assert.deepEqual(await now(), { status: 'active', unstopped: undefined, saved: { saver: { enabled: true, config: { starts: 2, stops: 1 } } } })
  await manager.setEnabled('saver', false)
  assert.deepEqual(await now(), { status: 'disabled', unstopped: undefined, saved: { saver: { enabled: false, config: { starts: 2, stops: 2 } } } })
})

test('nothing of a plugin is left in the app once it is switched off, whatever holds up its stopping', async (t) => {
  const { manager, tools, sampling, channel, trace, chat, did, open, info, answer } = await setup(
    t,
    {
      // The steps of one effect are undone one after another, the last one first: the others wait for it.
      steps: `export const inject = ['tools', 'sampling', 'ui', 'trace', 'chat']
        export function apply(ctx) {
          const run = (globalThis.__stop.runs = (globalThis.__stop.runs ?? 0) + 1)
          ctx.effect(function* () {
            yield ${tool('steps_tool', `'run ' + run`)}
            yield ctx.sampling.provide(() => ({ temperature: run }))
            yield ctx.sampling.plain(() => true)
            yield ctx.ui.handle('ask', () => 'run ' + run)
            yield ctx.trace.observe(() => globalThis.__stop.did.push('saw an exchange in run ' + run))
            yield ctx.chat.observe(() => globalThis.__stop.did.push('heard a message in run ' + run))
            yield () => (run === 1 ? globalThis.__stop.wait('step') : undefined)
          })
        }`,
      // One made of several, whose `apply` never gets past a step of its own.
      parts: `export const inject = ['tools']
        export async function* apply(ctx) {
          ${tool('whole_tool')}
          ctx.plugin({
            name: 'one-part',
            inject: ['tools'],
            async apply(ctx) {
              ${tool('part_tool')}
              await globalThis.__stop.wait('part')
            }
          })
          yield () => void globalThis.__stop.did.push('undone')
          await globalThis.__stop.wait('part')
        }`
    },
    { waits: { start: 500, stop: 300 } }
  )
  const all = async (): Promise<unknown[]> => {
    did.length = 0
    trace.emit({} as ExchangeDraft, 'c')
    chat.emit({ type: 'turn-end', conversation: 'c', reason: 'done' })
    return [tools.list().map(({ name }) => name), sampling.paramsFor(target), sampling.plainFor(target), await channel.call('steps', 'ask', null).catch(() => 'nobody'), trace.active, [...did]]
  }
  const of = (run: number): unknown[] => [['steps_tool'], { temperature: run }, true, `run ${run}`, true, [`saw an exchange in run ${run}`, `heard a message in run ${run}`]]
  const nothing = [[], {}, false, 'nobody', false, []]

  await manager.setEnabled('steps', true)
  assert.deepEqual(await all(), of(1))
  await manager.setEnabled('steps', false)
  assert.deepEqual(await all(), nothing)
  // Started again, it has all of that once, under the same names, and keeps it when the earlier run comes to its stop.
  await manager.setEnabled('steps', true)
  assert.equal((await info('steps')).error, undefined)
  assert.deepEqual(await all(), of(2))
  did.length = 0
  open('step')
  await until(() => did.includes('changed'))
  assert.deepEqual(await all(), of(2))
  assert.equal(await answer('steps_tool'), 'run 2')
  await manager.setEnabled('steps', false)
  assert.deepEqual(await all(), nothing)
  assert.equal('unstopped' in (await info('steps')), false)

  await manager.setEnabled('parts', true)
  await until(() => tools.list().length === 2)
  assert.deepEqual(
    tools.list().map(({ name }) => name),
    ['whole_tool', 'part_tool']
  )
  did.length = 0
  await manager.setEnabled('parts', false)
  assert.deepEqual(tools.list(), [], 'what its parts have in the app goes with it')
  assert.notEqual((await info('parts')).unstopped, undefined)
  // What it set up is undone although its `apply` goes on, and once.
  await until(() => did.includes('undone'))
  open('part')
  await until(() => did.includes('changed'))
  assert.deepEqual(did, ['stopped parts', 'undone', 'stopped parts', 'changed'])
  assert.equal('unstopped' in (await info('parts')), false)
})

test('a plugin that another one uses is cleaned up after that one, where that takes no longer than it may', async (t) => {
  const { manager, tools, did, open, info } = await setup(
    t,
    {
      gives: `export function apply(ctx) {
        ctx.provide('thing', {})
        ctx.effect(() => () => void globalThis.__stop.did.push('the one that gives is cleaned up'))
        ctx.plugin({ name: 'part', inject: ['tools'], apply: (part) => void (globalThis.__stop.add = () => ${tool('late_tool').replace('ctx', 'part')}) })
      }`,
      uses: `export const inject = ['thing']
        export function apply(ctx) {
          ctx.effect(() => async () => {
            globalThis.__stop.did.push('cleaning up')
            await globalThis.__stop.wait('use')
            globalThis.__stop.did.push('the one that uses it is cleaned up')
          })
        }`
    },
    { waits: { stop: 60_000 }, enabled: ['gives', 'uses'] }
  )
  assert.equal((await info('uses')).status, 'active')
  did.length = 0
  const off = manager.setEnabled('gives', false)
  await until(() => did.includes('cleaning up'))
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(did, ['stopped gives', 'cleaning up'])
  // A part of it is not being stopped yet, and can add nothing to the app all the same.
  assert.throws(() => handed<() => void>('add')(), /The plugin is switched off/)
  assert.deepEqual(tools.list(), [])
  open('use')
  await off
  assert.deepEqual(did, ['stopped gives', 'cleaning up', 'the one that uses it is cleaned up', 'the one that gives is cleaned up', 'stopped gives'])
})

test('a plugin that another one uses is cleaned up, and can be started again, although that one does not come to its stop', async (t) => {
  // Cordis undoes nothing of a plugin as long as another that uses what it provides has not stopped.
  const { manager, tools, did, open, info } = await setup(
    t,
    {
      gives: `export const inject = ['tools']
        export function apply(ctx) {
          ${tool('gives_tool')}
          ctx.provide('thing', {})
          ctx.effect(() => () => {
            globalThis.__stop.did.push('cleaned up by ' + globalThis.__stop.who())
            throw new Error('not quite')
          })
        }`,
      uses: `export const inject = ['thing']
        export function apply(ctx) {
          globalThis.__stop.did.push('used by ' + globalThis.__stop.who())
          ctx.effect(() => () => globalThis.__stop.wait('use'))
        }`
    },
    { waits: { stop: 300 } }
  )
  const written = t.mock.method(console, 'error', () => {})
  await manager.setEnabled('gives', true)
  await manager.setEnabled('uses', true)
  assert.equal((await info('uses')).status, 'active')
  did.length = 0
  await manager.setEnabled('gives', false)
  assert.deepEqual(tools.list(), [])
  await until(() => did.includes('cleaned up by gives'))
  assert.match(written.mock.calls.map((call) => call.arguments.join(' ')).join('\n'), /gives failed while stopping: Error: not quite/)
  assert.notEqual((await info('gives')).unstopped, undefined)
  assert.equal((await info('uses')).error, 'Waiting for services: thing')

  await manager.setEnabled('gives', true)
  assert.deepEqual([(await info('gives')).status, tools.list().length], ['active', 1])
  // The earlier run is over with the stopping of the one that used it, which then goes on with the new run. The page is told of both.
  open('use')
  await until(() => did.filter((one) => one === 'changed').length >= 2)
  assert.deepEqual(did.toSorted(), ['changed', 'changed', 'cleaned up by gives', 'started gives', 'stopped gives', 'used by uses'])
  assert.equal('unstopped' in (await info('gives')), false)
  assert.equal((await info('uses')).status, 'active')
  assert.deepEqual([(await info('gives')).status, tools.list().length], ['active', 1])
})

test('a plugin whose apply has not finished can be stopped: what it has set up is undone at once, and what it still hands back as it does', async (t) => {
  const slow = `export const inject = ['tools']
    export async function apply(ctx) {
      ${tool('slow_tool')}
      ctx.effect(() => () => void globalThis.__stop.did.push('undone'))
      await globalThis.__stop.wait('apply')
      globalThis.__stop.did.push('applied')
      return async () => {
        globalThis.__stop.did.push('undoing the rest of ' + globalThis.__stop.who())
        await globalThis.__stop.wait('rest')
        globalThis.__stop.did.push('undone the rest')
      }
    }`
  await t.test('when it is not waited for any longer', async (t) => {
    const { manager, tools, did, open, info } = await setup(t, { slow }, { waits: { start: 50, stop: 300 } })
    await manager.setEnabled('slow', true)
    assert.equal((await info('slow')).status, 'waiting')
    await manager.setEnabled('slow', false)
    assert.deepEqual(did.splice(0), ['started slow', 'stopped slow', 'undone'])
    assert.deepEqual(tools.list(), [])
    assert.notEqual((await info('slow')).unstopped, undefined)
    // It has stopped once its apply has finished, and what that handed back is undone.
    open('apply')
    await until(() => did.includes('undoing the rest of slow'))
    assert.notEqual((await info('slow')).unstopped, undefined)
    open('rest')
    await until(() => did.includes('changed'))
    assert.deepEqual(did, ['applied', 'undoing the rest of slow', 'undone the rest', 'stopped slow', 'changed'])
    assert.equal('unstopped' in (await info('slow')), false)
  })
  await t.test('while it is waited for', async (t) => {
    const { manager, tools, did, open, info } = await setup(t, { slow }, { waits: { start: 50, stop: 60_000 } })
    await manager.setEnabled('slow', true)
    const off = manager.setEnabled('slow', false).then(() => void did.push('off'))
    await until(() => did.includes('undone'))
    assert.deepEqual(tools.list(), [], 'its tool is gone although its apply goes on')
    open('apply')
    await until(() => did.includes('undoing the rest of slow'))
    assert.equal(did.includes('off'), false)
    open('rest')
    await off
    assert.deepEqual(did, ['started slow', 'stopped slow', 'undone', 'applied', 'undoing the rest of slow', 'undone the rest', 'stopped slow', 'off'])
    assert.equal('unstopped' in (await info('slow')), false)
  })
  await t.test('and one that had finished is stopped as ever: what it handed back is undone once', async (t) => {
    const { manager, did, open, info } = await setup(t, { slow })
    open('apply')
    open('rest')
    await manager.setEnabled('slow', true)
    assert.equal((await info('slow')).status, 'active')
    await manager.setEnabled('slow', false)
    assert.deepEqual(did.slice(0, 3), ['started slow', 'applied', 'stopped slow'])
    assert.deepEqual(did.slice(3, -1).sort(), ['undoing the rest of slow', 'undone', 'undone the rest'])
    assert.equal(did.at(-1), 'stopped slow')
  })
  await t.test('and one whose apply fails after that stops once it has cleaned up', async (t) => {
    const { manager, tools, did, open, info } = await setup(
      t,
      {
        late: `export const inject = ['tools']
          export async function apply(ctx) {
            ctx.effect(() => () => globalThis.__stop.wait('cleanup'))
            await globalThis.__stop.wait('apply')
            globalThis.__stop.did.push('applied')
            ${tool('late_tool')}
          }`
      },
      { waits: { start: 50, stop: 300 } }
    )
    await manager.setEnabled('late', true)
    await manager.setEnabled('late', false)
    open('apply')
    await until(() => did.includes('applied'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    // It can add nothing to the app any more, and fails at that. Its cleanup goes on all the same.
    assert.deepEqual(tools.list(), [])
    assert.equal(did.includes('changed'), false)
    open('cleanup')
    await until(() => did.includes('changed'))
    assert.equal('unstopped' in (await info('late')), false)
  })
})

test('a plugin can be started again before an earlier run has come to its stop, and what is said of that run leaves the new one alone', async (t) => {
  const { manager, did, open, info, answer } = await setup(
    t,
    {
      again: `export const inject = ['tools']
        export function apply(ctx) {
          const run = (globalThis.__stop.runs = (globalThis.__stop.runs ?? 0) + 1)
          ${tool('again_tool', `'run ' + run`)}
          ctx.effect(() => () => (run < 3 ? globalThis.__stop.wait('run ' + run) : undefined))
        }`
    },
    { waits: { stop: 300 }, enabled: ['again'] }
  )
  const first = await info('again')
  await manager.reload('again')
  const second = await info('again')
  assert.deepEqual([second.status, second.run], ['active', first.run + 1])
  assert.equal(await answer('again_tool'), 'run 2')
  // A second run that does not come to its stop either: the later time is listed.
  await manager.setEnabled('again', false)
  await manager.setEnabled('again', true)
  const third = await info('again')
  assert.equal(await answer('again_tool'), 'run 3')
  assert.ok(second.unstopped !== undefined && third.unstopped !== undefined && third.unstopped > second.unstopped, `${second.unstopped}, then ${third.unstopped}`)
  assert.deepEqual(did.splice(0), ['started again', 'stopped again', 'started again', 'stopped again', 'started again'])

  // The later one comes to its stop, and the earlier one is still listed. The plugin is not said to have stopped: it runs.
  open('run 2')
  await until(() => did.includes('changed'))
  assert.deepEqual(did.splice(0), ['changed'])
  assert.equal((await info('again')).unstopped, second.unstopped)
  open('run 1')
  await until(() => did.includes('changed'))
  assert.deepEqual(did.splice(0), ['changed'])
  assert.deepEqual([(await info('again')).unstopped, await answer('again_tool')], [undefined, 'run 3'])
})

test('a run that has not come to its stop can save its settings until the plugin is started again, and not after that', async (t) => {
  const { manager, did, open, saved } = await setup(
    t,
    {
      saver: `export const inject = ['config']
        export async function apply(ctx) {
          const run = 'run ' + (globalThis.__stop.runs = (globalThis.__stop.runs ?? 0) + 1)
          const { config } = ctx
          await config.set({ by: run })
          ctx.effect(() => async () => {
            await globalThis.__stop.wait(run)
            const how = await config.set({ by: run + ', late' }).then(() => 'saved', (err) => err.message)
            globalThis.__stop.did.push(run + ': ' + how)
          })
        }`
    },
    { waits: { start: WAITED_MS, stop: 300 }, enabled: ['saver'] }
  )
  const config = async (): Promise<unknown[]> => [manager.configOf('saver'), ((await saved()).saver as { config: unknown }).config]
  await manager.setEnabled('saver', false)
  assert.deepEqual(await config(), [{ by: 'run 1' }, { by: 'run 1' }])
  open('run 1')
  await until(() => did.includes('changed'))
  assert.deepEqual(await config(), [{ by: 'run 1, late' }, { by: 'run 1, late' }])

  await manager.setEnabled('saver', true)
  await manager.reload('saver')
  did.length = 0
  open('run 2')
  await until(() => did.includes('changed'))
  assert.deepEqual(did, ['run 2: The plugin was started again: an earlier run cannot save its config any more', 'changed'])
  assert.deepEqual(await config(), [{ by: 'run 3' }, { by: 'run 3' }])
})

test('nothing new is said in the name of a plugin once it is being switched off, whatever of it goes on', async (t) => {
  const { manager, chat, channel, did, open } = await setup(
    t,
    {
      bot: `export const inject = ['chat', 'ui']
        export function apply(ctx) {
          const run = 'run ' + (globalThis.__stop.runs = (globalThis.__stop.runs ?? 0) + 1)
          // Taken while it is on, as by a timer that is left running.
          const { chat, ui } = ctx
          const say = (text) => chat.append({ conversation: 'c', name: 'Bot', text }).then(() => 'said', (err) => err.message)
          globalThis.__stop[run] = { say, send: () => ui.send('event', run) }
          ctx.effect(() => async () => {
            globalThis.__stop.did.push('goodbye: ' + (await say('goodbye')))
            await globalThis.__stop.wait(run)
          })
        }`
    },
    { waits: { stop: 300 } }
  )
  const written: string[] = []
  chat.connect({
    current: () => null,
    write: async (_conversation, message) => {
      written.push(`${message.plugin}: ${message.content}`)
      return 'written'
    }
  })
  const sent: unknown[] = []
  channel.carryWith((...told) => void sent.push(told))
  const run = (n: number) => handed<{ say(text: string): Promise<string>; send(): void }>(`run ${n}`)
  const refused = 'The plugin is switched off'

  await manager.setEnabled('bot', true)
  assert.equal(await run(1).say('hello'), 'said')
  await manager.setEnabled('bot', false)
  assert.ok(did.includes(`goodbye: ${refused}`), did.join(', '))
  assert.equal(await run(1).say('still here'), refused)
  // Started again before that run has stopped, the new one can, and the earlier one still cannot. It tells the new one's interface nothing either.
  await manager.setEnabled('bot', true)
  assert.deepEqual([await run(1).say('and now'), await run(2).say('hello again')], [refused, 'said'])
  run(1).send()
  run(2).send()
  assert.deepEqual(sent, [['bot', 'event', 'run 2']])
  // Nor can it once it has stopped.
  did.length = 0
  open('run 1')
  await until(() => did.includes('changed'))
  assert.equal(await run(1).say('after all'), refused)
  assert.deepEqual(written, ['bot: hello', 'bot: hello again'])
})

test('what a part of a plugin does is done by the plugin, whatever the part calls itself', async (t) => {
  const { manager, chat, channel, did, traced, info, answer } = await setup(t, {
    outer: `export const inject = ['tools', 'chat', 'config', 'ui']
      export function apply(ctx) {
        ctx.plugin({
          name: 'another',
          inject: ['tools', 'chat', 'config', 'ui'],
          async apply(part) {
            ${tool('part_tool', `'run by ' + globalThis.__stop.who()`).replace('ctx', 'part')}
            part.ui.handle('ask', () => 'answered')
            await part.config.set({ word: 'kept' })
            await part.chat.append({ conversation: 'c', name: 'Bot', text: 'hello' })
            part.ui.send('event', part.config.get())
            // Called by the test, with no file of the plugin's in the stack: who asked says whose it is.
            globalThis.__stop.refused = [part.chat.append.bind(part.chat, {}), part.config.set.bind(part.config, 1)]
            globalThis.__stop.did.push('the part is done')
          }
        })
      }`,
    // There is a plugin of that very name.
    another: `export function apply() {}`
  })
  const written: string[] = []
  chat.connect({
    current: () => null,
    write: async (_conversation, message) => {
      written.push(`${message.plugin}: ${message.content}`)
      return 'written'
    }
  })
  const sent: unknown[] = []
  channel.carryWith((...told) => void sent.push(told))
  await manager.setEnabled('another', true)
  await manager.setEnabled('outer', true)
  await until(() => did.includes('the part is done'))
  assert.deepEqual(written, ['outer: hello'])
  assert.deepEqual(sent, [['outer', 'event', { word: 'kept' }]])
  assert.deepEqual([manager.configOf('outer'), manager.configOf('another')], [{ word: 'kept' }, {}])
  assert.deepEqual([(await info('outer')).tools, (await info('another')).tools], [['part_tool'], []])
  assert.deepEqual([await answer('part_tool'), await channel.call('outer', 'ask', null)], ['run by outer', 'answered'])
  for (const ask of handed<(() => Promise<unknown>)[]>('refused')) {
    const err: unknown = await ask().then(
      () => assert.fail('it was not refused'),
      (why: unknown) => why
    )
    assert.equal(traced(err), 'outer', String(err))
  }
})

test('plugins whose files do not finish loading are given up on, all at the same time, and the others are started', async (t) => {
  /** Ends what each of them is waited for, once the test calls it. */
  const ends: (() => void)[] = []
  const { setTimeout: later } = globalThis
  t.mock.method(globalThis, 'setTimeout', ((act: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms !== 1500) return later(act, ms, ...(rest as []))
    ends.push(act)
    return later(() => {}, WAITED_MS)
  }) as unknown as typeof setTimeout)
  const starting = setup(
    t,
    {
      breaks: `await globalThis.__stop.wait('breaking')
        globalThis.__stop.did.push('breaks')
        throw new Error('it broke')`,
      never: `await globalThis.__stop.wait('loading')
        globalThis.__stop.did.push('loaded')
        export function apply() { globalThis.__stop.did.push('applied') }`,
      'never-too': `await globalThis.__stop.wait('never')`,
      'never-three': `await globalThis.__stop.wait('never')`,
      // This one fails at once, and nobody hears of that before the turn of the others is over.
      'other-broken': `throw new Error('it cannot be loaded')`,
      other: `export function apply() { globalThis.__stop.did.push('the other one runs') }`
    },
    { waits: { load: 1500 }, enabled: ['never', 'never-too', 'never-three', 'other-broken', 'other'] }
  )
  // All are loaded at the same time, so that they are waited for together, and applied in their order.
  await until(() => ends.length === 5)
  for (const end of ends.splice(0)) end()
  const { manager, did, open, info } = await starting
  const gone = (id: string): string[] => [`stopped ${id}`, `stopped ${id}`]
  const ids = ['never', 'never-three', 'never-too', 'other', 'other-broken']
  assert.deepEqual(did.splice(0), [...ids.map((id) => `started ${id}`), ...gone('never'), ...gone('never-three'), ...gone('never-too'), 'the other one runs', ...gone('other-broken')])
  const { status, error, run, enabled } = await info('never')
  assert.deepEqual({ status, error, run, enabled }, { status: 'error', error: 'The plugin did not finish loading within 1.5 seconds', run: 0, enabled: true })
  assert.deepEqual([(await info('other-broken')).error, (await info('other')).status], ['it cannot be loaded', 'active'])

  // It is listed as waiting while it is loaded, and is simply off once it is switched off.
  const on = manager.setEnabled('breaks', true)
  await until(() => did.includes('started breaks'))
  assert.equal((await info('breaks')).status, 'waiting')
  await until(() => ends.length === 1)
  for (const end of ends.splice(0)) end()
  await on
  assert.equal((await info('breaks')).error, 'The plugin did not finish loading within 1.5 seconds')
  await manager.setEnabled('never-too', false)
  const off = await info('never-too')
  assert.deepEqual([off.status, off.error], ['disabled', undefined])

  // What becomes of them later changes nothing: the one is not started, and the failure of the other is nobody's.
  did.length = 0
  open('loading')
  open('breaking')
  await until(() => did.includes('loaded') && did.includes('breaks'))
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(did.sort(), ['breaks', 'loaded'])
  assert.equal((await info('never')).status, 'error')

  // Started again, they are read anew.
  did.length = 0
  await manager.reload('never')
  assert.deepEqual([(await info('never')).status, did], ['active', ['started never', 'loaded', 'applied']])
  await manager.reload('breaks')
  assert.equal((await info('breaks')).error, 'it broke')
})

test('why a plugin could not be started is told however late that is, and the page is told as a start ends that nobody waits for any more', async (t) => {
  const { manager, did, open, shown } = await setup(
    t,
    {
      fails: `export async function apply() {
        await globalThis.__stop.wait('fails')
        throw new Error('no connection')
      }`,
      starts: `export async function apply() { await globalThis.__stop.wait('starts') }`,
      // What this one has set up is undone before Cordis counts it as failed, and that takes long.
      undoes: `export async function apply(ctx) {
        ctx.effect(() => () => globalThis.__stop.wait('cleanup'))
        await globalThis.__stop.wait('undoes')
        throw new Error('no connection either')
      }`,
      'fails-at-once': `export function apply() { throw new Error('at once') }`,
      'starts-at-once': `export function apply() {}`
    },
    { waits: { start: 50 } }
  )
  const ids = ['fails', 'starts', 'undoes', 'fails-at-once', 'starts-at-once']
  for (const id of ids) await manager.setEnabled(id, true)
  for (const id of ['fails', 'starts', 'undoes']) assert.deepEqual(await shown(id), ['waiting', undefined], id)
  // What becomes of one that is waited for is told with its switch, and not once more.
  assert.deepEqual([await shown('fails-at-once'), await shown('starts-at-once')], [['error', 'at once'], ['active', undefined]])
  assert.deepEqual(
    did.splice(0),
    ids.map((id) => `started ${id}`)
  )

  for (const [id, becomes] of Object.entries({ fails: ['error', 'no connection'], starts: ['active', undefined], undoes: ['error', 'no connection either'] })) {
    open(id)
    await until(() => did.includes('changed'))
    assert.deepEqual(await shown(id), becomes)
    assert.deepEqual(did.splice(0), ['changed'], id)
  }
  // There is nothing new to tell once that is undone.
  open('cleanup')
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.deepEqual(did, [])
  await manager.setEnabled('fails', false)
  assert.deepEqual(await shown('fails'), ['disabled', undefined])
})

test('why a plugin could not be started is told where it starts later, or again, as a service it needs comes', async (t) => {
  const { manager, did, open, shown } = await setup(t, {
    gives: `export function apply(ctx) { ctx.provide('thing', {}) }`,
    fails: `export const inject = ['thing']
      export function apply() { throw new Error('not with this one') }`,
    'fails-again': `export const inject = ['thing']
      let starts = 0
      export async function apply() {
        if (++starts === 1) return
        await globalThis.__stop.wait('second start')
        throw new Error('not again')
      }`
  })
  const needsIt = ['waiting', 'Waiting for services: thing']
  await manager.setEnabled('fails', true)
  await manager.setEnabled('fails-again', true)
  assert.deepEqual([await shown('fails'), await shown('fails-again')], [needsIt, needsIt])
  did.length = 0
  await manager.setEnabled('gives', true)
  await until(() => did.filter((one) => one === 'changed').length >= 2)
  assert.deepEqual([await shown('fails'), await shown('fails-again')], [['error', 'not with this one'], ['active', undefined]])
  assert.deepEqual(did.splice(0).sort(), ['changed', 'changed', 'started gives'])

  // That its service goes is told with the switch. It starts again as that comes back.
  await manager.setEnabled('gives', false)
  assert.deepEqual(await shown('fails-again'), needsIt)
  assert.deepEqual(did.splice(0), ['stopped gives', 'stopped gives'])
  await manager.setEnabled('gives', true)
  assert.deepEqual(await shown('fails-again'), ['waiting', undefined])
  open('second start')
  await until(() => did.includes('changed'))
  assert.deepEqual(await shown('fails-again'), ['error', 'not again'])
  assert.deepEqual(did, ['started gives', 'changed'])
})

test('a plugin that starts itself again after it failed is no longer listed with why it had failed', async (t) => {
  const { manager, did, open, shown } = await setup(t, {
    again: `let starts = 0
      export async function apply(ctx) {
        if (++starts === 2) return globalThis.__stop.wait('second start')
        void globalThis.__stop.wait('again').then(() => ctx.fiber.update({}))
        throw new Error('the first time')
      }`
  })
  await manager.setEnabled('again', true)
  assert.deepEqual(await shown('again'), ['error', 'the first time'])
  did.length = 0
  open('again')
  await until(() => did.includes('changed'))
  assert.deepEqual(await shown('again'), ['waiting', undefined])
  open('second start')
  await until(() => did.length >= 2)
  assert.deepEqual([await shown('again'), did], [['active', undefined], ['changed', 'changed']])
})

test('where the page cannot be told, what becomes of a plugin is kept all the same, and nothing fails besides', async (t) => {
  const written = t.mock.method(console, 'error', () => {})
  const { manager, did, open, shown, info } = await setup(
    t,
    {
      late: `export async function apply() {
        await globalThis.__stop.wait('late')
        throw new Error('no connection')
      }`,
      slow: `export function apply(ctx) {
        ctx.effect(() => () => globalThis.__stop.wait('cleanup'))
      }`
    },
    { waits: { start: 50, stop: 50 }, tellFails: true }
  )
  await manager.setEnabled('late', true)
  await manager.setEnabled('slow', true)
  await manager.setEnabled('slow', false)
  assert.notEqual((await info('slow')).unstopped, undefined)
  // A start that is over, and a stop that came late.
  open('late')
  await until(() => did.includes('changed'))
  assert.deepEqual(await shown('late'), ['error', 'no connection'])
  open('cleanup')
  await until(() => did.filter((one) => one === 'changed').length === 2)
  assert.equal('unstopped' in (await info('slow')), false)
  // Written down with its stack: the first line says what it was.
  const told = written.mock.calls.map((call) => call.arguments.map(String).join(' ').split('\n')[0]).filter((line) => line.includes('could not be told'))
  assert.deepEqual(told, ['[plugins] the page could not be told of a change: Error: the page is gone', '[plugins] the page could not be told of a change: Error: the page is gone'])
})

test('the app does not quit before a plugin that is being switched off has stopped, where that takes no longer than it may', async (t) => {
  const { manager, did, open } = await setup(
    t,
    {
      slow: `export function apply(ctx) {
        ctx.effect(() => async () => {
          globalThis.__stop.did.push('cleaning up')
          await globalThis.__stop.wait('cleanup')
          globalThis.__stop.did.push('cleaned up')
        })
      }`
    },
    { waits: { stop: 60_000 }, enabled: ['slow'] }
  )
  did.length = 0
  const off = manager.setEnabled('slow', false)
  await until(() => did.includes('cleaning up'))
  const over = manager.dispose().then(() => void did.push('over'))
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.equal(did.includes('over'), false)
  open('cleanup')
  await Promise.all([off, over])
  assert.deepEqual(did, ['stopped slow', 'cleaning up', 'cleaned up', 'stopped slow', 'over'])
})

test('as the app quits, all plugins are told to stop at the same time, and none is started any more', async (t) => {
  const starts = `export function apply() { globalThis.__stop.did.push('this one was started') }`
  const { manager, did, open, saved } = await setup(
    t,
    {
      'a-slow': `export const inject = ['config']
        export function apply(ctx) {
          ctx.effect(() => async () => {
            await globalThis.__stop.wait('cleanup')
            void ctx.config.set({ word: 'kept at the last moment' })
          })
        }`,
      'b-saves': `export const inject = ['config']
        export function apply(ctx) {
          ctx.effect(() => async () => {
            await ctx.config.set({ word: 'kept' })
            globalThis.__stop.did.push('saved')
          })
        }`,
      'c-loading': `globalThis.__stop.did.push('loading')
        await globalThis.__stop.wait('loading')
        ${starts}`,
      'd-next': starts
    },
    { waits: { load: 60_000, stop: 60_000 }, enabled: ['a-slow', 'b-saves'] }
  )
  // One is being switched on, and another is to be after that.
  const switched = [manager.setEnabled('c-loading', true), manager.setEnabled('d-next', true)]
  await until(() => did.includes('loading'))
  did.length = 0
  const over = manager.dispose().then(() => void did.push('over'))
  // Neither the slow one nor the switches keep this one from its cleanup.
  await until(() => did.includes('saved'))
  open('loading')
  await Promise.all(switched)
  assert.deepEqual([did.includes('over'), did.includes('this one was started')], [false, false])
  open('cleanup')
  await over
  // All of it is in the file by then, for the next start.
  assert.deepEqual(await saved(), {
    'a-slow': { enabled: true, config: { word: 'kept at the last moment' } },
    'b-saves': { enabled: true, config: { word: 'kept' } },
    'c-loading': { enabled: true },
    'd-next': { enabled: true }
  })
})
