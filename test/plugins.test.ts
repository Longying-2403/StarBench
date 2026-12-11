import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { forInterface, installInterfaceLanguage, setInterfaceLanguage } from '../src/main/interface-language.ts'
import { createKernel } from '../src/main/kernel.ts'
import { ChatRegistry } from '../src/main/plugin-chat.ts'
import { PluginManager } from '../src/main/plugins.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { noteHeldText } from '../src/shared/own-files.ts'

const signal = new AbortController().signal

async function setup(plugins: Record<string, Record<string, string>> = {}, chat?: ChatRegistry) {
  const base = await mkdtemp(path.join(os.tmpdir(), 'starbench-plugins-'))
  const dir = path.join(base, 'plugins')
  for (const [id, files] of Object.entries(plugins)) {
    await mkdir(path.join(dir, id), { recursive: true })
    for (const [name, content] of Object.entries(files)) await writeFile(path.join(dir, id, name), content)
  }
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const kernel = await createKernel({ tools, chat })
  const stateFile = path.join(base, 'plugins.json')
  const manager = new PluginManager({ root: kernel.root, tools, dir, stateFile })
  await manager.init()
  return { base, dir, tools, kernel, manager, stateFile }
}

const manifest = (extra: object = {}): string => JSON.stringify({ name: 'p', version: '1.0.0', type: 'module', ...extra })
const only = async (manager: PluginManager, id: string) => {
  const info = (await manager.list()).find((p) => p.id === id)
  assert.ok(info, `plugin ${id} is listed`)
  return info
}

test('registry rejects invalid and duplicate tools', () => {
  const tools = new ToolRegistry()
  const spec = { name: 'ok', description: 'd', run: () => 'x' }
  assert.throws(() => tools.register({ ...spec, name: 'has space' }, 't'), /Invalid tool name/)
  assert.throws(() => tools.register({ ...spec, description: '' }, 't'), /description/)
  assert.throws(() => tools.register({ ...spec, run: undefined as never }, 't'), /run function/)
  const remove = tools.register(spec, 'first')
  assert.throws(() => tools.register(spec, 'second'), /already registered by first/)
  remove()
  assert.deepEqual(tools.list(), [])
})

test('registry coerces results and defaults to asking permission', async () => {
  const tools = new ToolRegistry()
  tools.register({ name: 'obj', description: 'd', run: () => ({ a: 1 }) }, 't')
  tools.register({ name: 'nothing', description: 'd', needsPermission: false, run: () => undefined }, 't')
  tools.register({ name: 'boom', description: 'd', run: () => Promise.reject(new Error('nope')) }, 't')
  assert.equal(await tools.execute('obj', '{}', { workspace: '.', signal }), '{\n  "a": 1\n}')
  assert.equal(await tools.execute('nothing', '', { workspace: '.', signal }), '(no output)')
  assert.equal(await tools.execute('boom', '{}', { workspace: '.', signal }), 'Error: nope')
  assert.equal(await tools.execute('missing', '{}', { workspace: '.', signal }), 'Error: unknown tool "missing"')
  assert.equal(tools.needsPermission('obj'), true)
  assert.equal(tools.needsPermission('nothing'), false)
  assert.deepEqual(tools.specs()[0].parameters, { type: 'object', properties: {} })
})

test('the example plugin can be enabled, used, disabled and re-enabled', async () => {
  const { dir, tools, manager, stateFile, kernel } = await setup()
  await cp(path.resolve('examples/plugins/hello-tool'), path.join(dir, 'hello-tool'), { recursive: true })

  let info = await only(manager, 'hello-tool')
  assert.equal(info.status, 'disabled', 'new plugins start disabled')
  assert.equal(tools.list().some((t) => t.name === 'current_time'), false)

  await manager.setEnabled('hello-tool', true)
  info = await only(manager, 'hello-tool')
  assert.equal(info.status, 'active')
  assert.deepEqual(info.tools, ['current_time'])
  assert.equal(tools.needsPermission('current_time'), false)
  const output = await tools.execute('current_time', '{"timeZone":"Asia/Shanghai"}', { workspace: '.', signal })
  assert.match(output, /\d{4}年/)
  assert.match(await tools.execute('current_time', '{"timeZone":"Not/AZone"}', { workspace: '.', signal }), /^Error: /)
  assert.deepEqual(JSON.parse(await readFile(stateFile, 'utf8')), { 'hello-tool': { enabled: true } })

  await manager.setEnabled('hello-tool', false)
  assert.equal((await only(manager, 'hello-tool')).status, 'disabled')
  assert.equal(tools.list().some((t) => t.name === 'current_time'), false, 'tool removed on disable')

  await manager.setEnabled('hello-tool', true)
  assert.deepEqual((await only(manager, 'hello-tool')).tools, ['current_time'])
  await kernel.dispose()
  assert.equal(tools.list().some((t) => t.name === 'current_time'), false, 'tool removed on shutdown')
})

test('the host folder identifies a tool even when two plugins use the same manifest and tool name', async (t) => {
  const files = {
    'package.json': manifest({ name: 'shared-name' }),
    'index.js': "export const inject = ['tools']; export function apply(ctx) { ctx.tools.register({ name: 'note', description: 'note', run: () => 'ok' }) }"
  }
  const { base, tools, manager, kernel } = await setup({ first: files, second: files })
  t.after(async () => { await kernel.dispose(); await rm(base, { recursive: true, force: true }) })
  const keys: string[] = []
  for (const id of ['first', 'second', 'first']) {
    await manager.setEnabled(id, true)
    assert.equal((await only(manager, id)).status, 'active')
    keys.push(tools.permissionKey('note'))
    await manager.setEnabled(id, false)
  }
  assert.notEqual(keys[0], keys[1])
  assert.equal(keys[0], keys[2])
})

test('enabled plugins start again on the next launch and receive their config', async () => {
  const first = await setup({
    conf: {
      'package.json': manifest(),
      'index.js': `export const inject = ['tools']
        export function apply(ctx, config) {
          ctx.tools.register({ name: 'echo_config', description: 'd', run: () => config.word })
        }`
    }
  })
  await writeFile(first.stateFile, JSON.stringify({ conf: { enabled: true, config: { word: 'hi' } } }))
  const tools = new ToolRegistry()
  const kernel = await createKernel({ tools })
  const manager = new PluginManager({ root: kernel.root, tools, dir: first.dir, stateFile: first.stateFile })
  await manager.init()
  assert.equal((await only(manager, 'conf')).status, 'active')
  assert.equal(await tools.execute('echo_config', '{}', { workspace: '.', signal }), 'hi')
})

test('a plugin gets the same original app text at startup and when enabled or reloaded from the English settings page', async (t) => {
  installInterfaceLanguage()
  setInterfaceLanguage('en')
  t.after(() => setInterfaceLanguage('zh-CN'))
  const original = noteHeldText()
  assert.notEqual(forInterface(noteHeldText), original)
  const chat = new ChatRegistry()
  chat.connect({ current: () => 'one', write: async () => { throw new Error(noteHeldText()) } })
  const words = new URL('../src/shared/own-files.ts', import.meta.url).href
  const first = await setup({ reader: {
    'package.json': manifest(),
    'index.js': `import { noteHeldText } from ${JSON.stringify(words)}
      const loaded = noteHeldText()
      export const inject = ['tools', 'chat']
      export async function apply(ctx) {
        const seen = [loaded, noteHeldText()]
        await Promise.resolve().then(() => seen.push(noteHeldText()))
        await new Promise(resolve => setImmediate(() => { seen.push(noteHeldText()); resolve() }))
        try { await ctx.chat.append({ name: 'reader', text: 'test' }) }
        catch (error) { seen.push(error.message) }
        ctx.chat.observe(() => seen.push(noteHeldText()))
        ctx.tools.register({ name: 'received', description: 'Read what the plugin received', run: () => [...seen, noteHeldText()] })
      }`
  } }, chat)
  const tools = new ToolRegistry()
  const kernel = await createKernel({ tools, chat })
  const startup = new PluginManager({ root: kernel.root, tools, dir: first.dir, stateFile: first.stateFile })
  t.after(async () => {
    await startup.dispose()
    await kernel.dispose()
    await first.manager.dispose()
    await first.kernel.dispose()
    await rm(first.base, { recursive: true, force: true })
  })
  const received = (manager: PluginManager, registry: ToolRegistry) => forInterface(async () => {
    const info = await only(manager, 'reader')
    assert.equal(info.status, 'active', info.error ?? 'reader is active')
    assert.deepEqual(info.tools, ['received'])
    chat.emit({ type: 'turn-end', conversation: 'one', reason: 'done' })
    return JSON.parse(await registry.execute('received', '{}', { workspace: '.', signal }))
  })
  await forInterface(() => first.manager.setEnabled('reader', true))
  assert.deepEqual(await received(first.manager, first.tools), Array(7).fill(original))
  await forInterface(() => first.manager.reload('reader'))
  assert.deepEqual(await received(first.manager, first.tools), Array(7).fill(original))
  await first.manager.dispose()
  await startup.init()
  assert.deepEqual(await received(startup, tools), Array(7).fill(original))
})

test('a broken plugin reports its error without affecting others', async () => {
  const { manager, tools } = await setup({
    throws: { 'package.json': manifest(), 'index.js': `export function apply() { throw new Error('boom') }` },
    syntax: { 'package.json': manifest(), 'index.js': `export function apply( {` },
    noapply: { 'package.json': manifest(), 'index.js': `export const x = 1` },
    escape: { 'package.json': manifest({ main: '../throws/index.js' }), 'index.js': '' },
    clash: {
      'package.json': manifest(),
      'index.js': `export const inject = ['tools']
        export function apply(ctx) { ctx.tools.register({ name: 'read_file', description: 'd', run: () => '' }) }`
    },
    good: {
      'package.json': manifest({ name: 'Good One', description: 'works' }),
      'index.js': `export default { inject: ['tools'], apply(ctx) {
        ctx.effect(() => ctx.tools.register({ name: 'good_tool', description: 'd', run: () => 'ok' }))
      } }`
    }
  })
  for (const id of ['throws', 'syntax', 'noapply', 'escape', 'clash', 'good']) await manager.setEnabled(id, true)

  assert.match((await only(manager, 'throws')).error ?? '', /boom/)
  assert.equal((await only(manager, 'syntax')).status, 'error')
  assert.match((await only(manager, 'noapply')).error ?? '', /apply\(ctx, config\)/)
  assert.match((await only(manager, 'escape')).error ?? '', /outside the plugin folder/)
  assert.match((await only(manager, 'clash')).error ?? '', /already registered by builtin/)
  const good = await only(manager, 'good')
  assert.equal(good.status, 'active')
  assert.equal(good.name, 'Good One')
  assert.equal(await tools.execute('good_tool', '{}', { workspace: '.', signal }), 'ok')
  // The built-in tool the clashing plugin tried to replace is untouched.
  assert.equal(tools.list().find((t) => t.name === 'read_file')?.source, 'builtin')
  await assert.rejects(manager.setEnabled('ghost', true), /Unknown plugin/)
})

test('something is said of a plugin that fails without words, or with what cannot be read', async () => {
  const throws: Record<string, [thrown: string, said: RegExp]> = {
    // As Node reports a host of which no address could be reached.
    several: [`new AggregateError([new Error('::1 refused'), new Error('127.0.0.1 refused')])`, /^::1 refused; 127\.0\.0\.1 refused$/],
    empty: [`new TypeError('')`, /^TypeError$/],
    blank: [`new Error(' \\n')`, /^Error$/],
    odd: [`Object.assign(new Error('x'), { message: { not: 'a text' } })`, /^Error/],
    unreadable: [`Object.defineProperty(new Error('x'), 'message', { get() { throw new Error('not this') } })`, /./],
    // Its stack is written out already, so that it gets here as it is.
    'unreadable-too': [`((err) => err.stack && Object.defineProperty(err, 'message', { get() { throw new Error('not this') } }))(new Error('x'))`, /^Error$/],
    // Cordis fails at this one.
    circular: [`((err) => Object.assign(err, { cause: err }))(new Error('x'))`, /./],
    // What has words keeps them as they are.
    lines: [`new Error('one\\n  two')`, /^one\n {2}two$/]
  }
  const plugins: Record<string, Record<string, string>> = {}
  for (const [id, [thrown]] of Object.entries(throws)) plugins[id] = { 'package.json': manifest(), 'index.js': `export function apply() { throw ${thrown} }` }
  const { manager } = await setup({ ...plugins, loaded: { 'package.json': manifest(), 'index.js': 'throw Object.create(null)' } })
  for (const id of [...Object.keys(throws), 'loaded']) await manager.setEnabled(id, true)
  for (const [id, said] of [...Object.entries(throws).map(([id, [, said]]) => [id, said] as const), ['loaded', /./] as const]) {
    const { status, error } = await only(manager, id)
    assert.equal(status, 'error', id)
    assert.match(error ?? '', said, id)
  }
})

test('a plugin waiting for a missing service is reported as waiting', async () => {
  const { manager } = await setup({
    waits: {
      'package.json': manifest(),
      'index.js': `export const inject = ['tools', 'terminal']
        export function apply() {}`
    }
  })
  await manager.setEnabled('waits', true)
  const info = await only(manager, 'waits')
  assert.equal(info.status, 'waiting')
  assert.match(info.error ?? '', /terminal/)
  assert.doesNotMatch(info.error ?? '', /tools/)
  await manager.dispose()
})
