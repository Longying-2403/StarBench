// Run with: node --test test/mcp-manage.test.ts
// One MCP server at a time, as the plugins page manages them: its form and what it costs, switching
// it off and on, changing, adding, removing and reconnecting it while the others go on, a
// configuration pasted from another app, and the text of mcp.json, which never shows a value. A
// saved header stays with the place it was for; the first load and a change take turns; no name
// is lost on the way to the file.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { HIDDEN_FORMS, KEPT_FORMS, McpManager, parseMcpConfig } from '../src/main/mcp.ts'
import type { SecretBox } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { keyStaysWith } from '../src/shared/key-address.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { ui, uiCopy } from '../src/shared/ui-text.ts'
import type { UiKey } from '../src/shared/ui-text.ts'
import { tempFolder } from './temp-folders.ts'

const fixture = path.resolve('test/fixtures/mcp-server.mjs')

/** Stands in for the operating system's credential store, as in mcp-secrets.test.ts. */
const box: SecretBox = {
  seal: async (value) => Buffer.from(`sealed:${value}`).toString('base64'),
  open: async (sealed) => {
    const text = Buffer.from(sealed, 'base64').toString()
    if (!text.startsWith('sealed:')) throw new Error('not sealed here')
    return text.slice('sealed:'.length)
  }
}

/** The fixture server, started from this computer, with FIXTURE_VALUE set where a value is given. */
const local = (value?: string): Record<string, unknown> => ({ command: process.execPath, args: [fixture], ...(value !== undefined ? { env: { FIXTURE_VALUE: value } } : {}) })

async function managerWith(t: TestContext, servers: Record<string, unknown>, sessionGrants?: ReadonlyMap<string, Set<string>>) {
  const dir = await tempFolder('starbench mcp manage ', t)
  const configFile = path.join(dir, 'mcp.json')
  await writeFile(configFile, JSON.stringify({ mcpServers: servers }))
  const tools = new ToolRegistry()
  // Every registration's owner, in order: a server started again registers its tools again.
  const registered: string[] = []
  const register = tools.register.bind(tools)
  tools.register = ((spec, owner) => {
    registered.push(String(owner))
    return register(spec, owner)
  }) as typeof tools.register
  const manager = new McpManager({ configFile, tools, clientInfo: { name: 'starbench-test', version: '0.0.0' }, secrets: box, ...(sessionGrants ? { sessionGrants } : {}) })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const onDisk = async (): Promise<{ mcpServers: Record<string, Record<string, unknown>> }> => JSON.parse(await readFile(configFile, 'utf8'))
  const starts = (server: string): number => registered.filter((owner) => owner === `mcp:${server}`).length
  return { tools, manager, onDisk, starts }
}

const byName = (manager: McpManager) => Object.fromEntries(manager.status().map((s) => [s.name, s]))
const call = (tools: ToolRegistry, name: string): Promise<string> => tools.execute(name, '{}', { workspace: process.cwd(), signal: new AbortController().signal })
const toolsOf = (tools: ToolRegistry, server: string): string[] => tools.list().map((tool) => tool.name).filter((name) => name.startsWith(`mcp__${server}__`))

test("the page sees each server's form and what its tools cost, and never a value", async (t) => {
  const { manager } = await managerWith(t, {
    a: local('secret-a'),
    b: { url: 'http://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer token-b' }, disabled: true }
  })
  const status = byName(manager)
  assert.equal(status.a.state, 'connected')
  assert.deepEqual(status.a.setup, { command: process.execPath, args: [fixture], secretKeys: ['FIXTURE_VALUE'] })
  assert.ok(status.a.startedMs !== undefined && status.a.startedMs >= 0, String(status.a.startedMs))
  assert.ok(status.a.toolTokens !== undefined && status.a.toolTokens > 0, String(status.a.toolTokens))
  assert.deepEqual(status.b.setup, { url: 'http://127.0.0.1:9/mcp', secretKeys: ['Authorization'] })
  assert.deepEqual([status.b.startedMs, status.b.toolTokens], [undefined, undefined], 'nothing is measured of a server that is off')
  const said = JSON.stringify(manager.status())
  for (const secret of ['secret-a', 'token-b', 'starbench-sealed']) assert.ok(!said.includes(secret), secret)
})

test('one server is switched off and on again alone, and the others keep their connection', async (t) => {
  const { manager, tools, onDisk, starts } = await managerWith(t, { a: local('one'), b: local('two') })
  const aStarts = starts('a')
  await manager.setEnabled('b', false)
  assert.equal(byName(manager).b.state, 'disabled')
  assert.deepEqual(byName(manager).b.tools, [])
  assert.deepEqual(toolsOf(tools, 'b'), [])
  assert.equal((await onDisk()).mcpServers.b.disabled, true)
  await manager.setEnabled('b', true)
  await manager.settled()
  assert.equal(byName(manager).b.state, 'connected')
  assert.equal(await call(tools, 'mcp__b__env'), 'two')
  assert.equal((await onDisk()).mcpServers.b.disabled, undefined)
  assert.equal(starts('a'), aStarts, 'the other server was not started again')
  assert.equal(await call(tools, 'mcp__a__env'), 'one')
  assert.deepEqual(manager.status().map((s) => s.name), ['a', 'b'], 'the rows keep the order of the file')
})

test('the form changes a server: a value left out is kept, a typed one replaces it, a rename keeps them', async (t) => {
  const { manager, tools, onDisk } = await managerWith(t, { a: local('kept-value') })
  await manager.saveServer('a', { name: 'a', command: process.execPath, args: [fixture, 'extra'], secrets: [{ key: 'FIXTURE_VALUE' }] })
  await manager.settled()
  assert.equal(await call(tools, 'mcp__a__env'), 'kept-value')
  assert.equal(await call(tools, 'mcp__a__argv'), JSON.stringify(['extra']))

  await manager.saveServer('a', { name: 'renamed', command: process.execPath, args: [fixture], secrets: [{ key: 'FIXTURE_VALUE' }] })
  await manager.settled()
  assert.deepEqual(manager.status().map((s) => s.name), ['renamed'])
  assert.deepEqual(toolsOf(tools, 'a'), [], 'the old name has no tools left')
  assert.equal(await call(tools, 'mcp__renamed__env'), 'kept-value')

  await manager.saveServer('renamed', { name: 'renamed', command: process.execPath, args: [fixture], secrets: [{ key: 'FIXTURE_VALUE', value: 'new-value' }] })
  await manager.settled()
  assert.equal(await call(tools, 'mcp__renamed__env'), 'new-value')
  const disk = JSON.stringify(await onDisk())
  assert.ok(!disk.includes('new-value') && !disk.includes('kept-value'), 'sealed on disk')

  await manager.saveServer('renamed', { name: 'renamed', command: process.execPath, args: [fixture], secrets: [] })
  await manager.settled()
  assert.equal(await call(tools, 'mcp__renamed__env'), '(unset)', 'a name taken out of the form takes its value with it')
})

test('the form refuses what cannot stand, and then nothing is changed', async (t) => {
  const { manager, onDisk } = await managerWith(t, { a: local('v'), b: local() })
  const before = await onDisk()
  const server = (name: string, more: Record<string, unknown> = {}) => ({ name, command: process.execPath, args: [fixture], secrets: [], ...more })
  await assert.rejects(manager.saveServer('a', server('b', { secrets: [{ key: 'FIXTURE_VALUE' }] })), /已经有叫“b”的服务器了/)
  await assert.rejects(manager.saveServer('b', server('b', { secrets: [{ key: 'NEVER_SAVED' }] })), /“NEVER_SAVED”还没有保存过值/)
  await assert.rejects(manager.saveServer(null, server(' ')), /请填写名称/)
  await assert.rejects(manager.saveServer(null, { name: 'c', secrets: [] }), /请填写命令或网址/)
  await assert.rejects(manager.saveServer(null, { name: 'c', command: 'x', url: 'https://x', secrets: [] }), /请填写命令或网址/)
  await assert.rejects(manager.saveServer(null, { name: 'c', url: 'ftp://x', secrets: [] }), /"url" must start with/)
  await assert.rejects(manager.saveServer(null, server('c', { secrets: [{ key: 'K', value: '1' }, { key: 'K', value: '2' }] })), /“K”写了两次/)
  await assert.rejects(manager.saveServer(null, server('c', { secrets: [{ key: ' ', value: '1' }] })), /名称不能是空的/)
  // A remote service does not take over the values a local process had: env is no header.
  await assert.rejects(manager.saveServer('a', { name: 'a', url: 'http://127.0.0.1:9/mcp', secrets: [{ key: 'FIXTURE_VALUE' }] }), /还没有保存过值/)
  await assert.rejects(manager.saveServer('gone', server('gone')), /没有叫“gone”的服务器/)
  await assert.rejects(manager.setEnabled('gone', false), /没有叫“gone”的服务器/)
  await assert.rejects(manager.removeServer('gone'), /没有叫“gone”的服务器/)
  // What the page sends is checked as well.
  await assert.rejects(manager.saveServer(null, 5 as never), /is an object/)
  await assert.rejects(manager.saveServer(null, { name: 'c', command: 'x', args: [1], secrets: [] } as never), /list of strings/)
  await assert.rejects(manager.setEnabled('a', 'yes' as never), /true or false/)
  assert.deepEqual(await onDisk(), before)
})

test('adding, removing and reconnecting one server touch that one alone', async (t) => {
  const { manager, tools, onDisk, starts } = await managerWith(t, { a: local('a') })
  await manager.saveServer(null, { name: 'b', command: process.execPath, args: [fixture], secrets: [{ key: 'FIXTURE_VALUE', value: 'b' }] })
  await manager.settled()
  assert.deepEqual(Object.keys((await onDisk()).mcpServers), ['a', 'b'], 'a new one goes at the end')
  assert.equal(await call(tools, 'mcp__b__env'), 'b')
  const [aStarts, bStarts] = [starts('a'), starts('b')]
  await manager.reconnectServer('b')
  await manager.settled()
  assert.equal(starts('b'), bStarts * 2, 'b registered its tools again')
  assert.equal(starts('a'), aStarts)
  await manager.removeServer('b')
  assert.deepEqual(Object.keys((await onDisk()).mcpServers), ['a'])
  assert.deepEqual(manager.status().map((s) => s.name), ['a'])
  assert.deepEqual(toolsOf(tools, 'b'), [])
  assert.equal(await call(tools, 'mcp__a__env'), 'a')
})

test('quick changes of one server leave one connection and one set of its tools', async (t) => {
  const { manager, tools } = await managerWith(t, { a: local('x') })
  await Promise.all([manager.setEnabled('a', false), manager.setEnabled('a', true), manager.reconnectServer('a'), manager.reconnectServer('a')])
  await manager.settled()
  assert.equal(byName(manager).a.state, 'connected')
  assert.equal(toolsOf(tools, 'a').length, 5)
  assert.deepEqual(byName(manager).a.tools, toolsOf(tools, 'a'))
  assert.equal(await call(tools, 'mcp__a__env'), 'x')
})

test("what was allowed for good of one server's tools is taken back, and the others' stays", async (t) => {
  const grants = new Set<string>()
  const { manager, tools } = await managerWith(t, { a: local(), b: local() }, new Map([['conversation', grants]]))
  const [keyA, keyB] = [tools.permissionKey('mcp__a__add'), tools.permissionKey('mcp__b__add')]
  grants.add(keyA)
  grants.add(keyB)
  await manager.setEnabled('a', false)
  assert.deepEqual([...grants], [keyB])
})

test('a configuration copied from another app is read first, then added as chosen', async (t) => {
  const { manager, tools, onDisk } = await managerWith(t, { a: local('old') })
  // As VS Code writes it: "servers", and the transport in "type".
  const pasted = JSON.stringify({
    servers: {
      a: { type: 'stdio', command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: 'from-paste' } },
      web: { type: 'http', url: 'http://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer paste-token' }, disabled: true },
      old: { type: 'sse', url: 'http://127.0.0.1:9/sse', disabled: true },
      broken: { type: 'stdio' }
    }
  })
  const found = manager.readPasted(pasted)
  assert.deepEqual(
    found.map(({ name, transport, secretKeys, replaces }) => ({ name, transport, secretKeys, replaces })),
    [
      { name: 'a', transport: 'stdio', secretKeys: ['FIXTURE_VALUE'], replaces: true },
      { name: 'web', transport: 'http', secretKeys: ['Authorization'], replaces: false },
      { name: 'old', transport: 'http', secretKeys: [], replaces: false },
      { name: 'broken', transport: 'http', secretKeys: [], replaces: false }
    ]
  )
  // What each one runs, or where it connects, is shown before it is added.
  assert.deepEqual(
    found.map(({ command, args, url }) => ({ command, args, url })),
    [
      { command: process.execPath, args: [fixture], url: undefined },
      { command: undefined, args: undefined, url: 'http://127.0.0.1:9/mcp' },
      { command: undefined, args: undefined, url: 'http://127.0.0.1:9/sse' },
      { command: undefined, args: undefined, url: undefined }
    ]
  )
  assert.deepEqual(found.slice(0, 3).map((server) => server.problem), [undefined, undefined, undefined])
  assert.match(found[3].problem ?? '', /needs either "command" or "url"/)
  assert.ok(!JSON.stringify(found).includes('from-paste') && !JSON.stringify(found).includes('paste-token'), 'no value comes back')
  await assert.rejects(manager.addPasted(pasted, ['broken']), /needs either "command" or "url"/)
  await assert.rejects(manager.addPasted(pasted, ['nobody']), /没有选中要添加的服务器/)

  await manager.addPasted(pasted, ['a', 'web', 'old'])
  await manager.settled()
  assert.equal(await call(tools, 'mcp__a__env'), 'from-paste', 'the server of that name is replaced')
  const disk = await onDisk()
  assert.deepEqual(Object.keys(disk.mcpServers), ['a', 'web', 'old'], 'in its place, the new ones at the end')
  assert.deepEqual([disk.mcpServers.a.type, disk.mcpServers.web.type, disk.mcpServers.old.type], [undefined, undefined, 'sse'], 'only "sse" means something to mcp.json')
  assert.ok(!JSON.stringify(disk).includes('from-paste') && !JSON.stringify(disk).includes('paste-token'), 'sealed on disk')

  assert.throws(() => manager.readPasted('{'), /^Error: JSON 格式无效：第 1 行第 2 列附近有错。$/)
  // What was pasted is the page's own, and still nothing of it is said back: the place is enough.
  assert.throws(
    () => manager.readPasted('{"mcpServers": {"a": {"command": "node", "env": {"TOKEN": sk-live-0123456789}}}}'),
    (err: Error) => err.message === 'JSON 格式无效：第 1 行第 59 列附近有错。'
  )
  assert.throws(() => manager.readPasted('{"other": {}}'), /没有 mcpServers/)
  assert.throws(() => manager.readPasted('{"mcpServers": {}}'), /一个服务器也没有/)
})

test('the text of mcp.json shows a placeholder for every value, and keeps the values when saved back', async (t) => {
  const { manager, tools, onDisk } = await managerWith(t, {
    a: local('hidden-value'),
    web: { url: 'http://127.0.0.1:9/mcp', headers: { 'X-Key': 'hidden-header' }, disabled: true }
  })
  const shown = (await manager.readConfigText()) ?? ''
  for (const hidden of ['hidden-value', 'hidden-header', 'starbench-sealed']) assert.ok(!shown.includes(hidden), hidden)
  const edited = JSON.parse(shown)
  assert.equal(edited.mcpServers.a.env.FIXTURE_VALUE, ui('<已加密>'))
  assert.equal(edited.mcpServers.web.headers['X-Key'], ui('<已加密>'))

  // Saved back with a change elsewhere, the values stay; so they do with the English placeholder.
  edited.mcpServers.a.args.push('more')
  await manager.saveConfigText(JSON.stringify(edited))
  await manager.settled()
  assert.equal(await call(tools, 'mcp__a__env'), 'hidden-value')
  edited.mcpServers.a.env.FIXTURE_VALUE = '<encrypted>'
  await manager.saveConfigText(JSON.stringify(edited))
  await manager.settled()
  assert.equal(await call(tools, 'mcp__a__env'), 'hidden-value')

  // A placeholder where nothing was saved keeps nothing: refused, and nothing is written.
  const before = await onDisk()
  await assert.rejects(manager.saveConfigText(JSON.stringify({ mcpServers: { ...edited.mcpServers, a: { ...edited.mcpServers.a, env: { OTHER: '<已加密>' } } } })), /“OTHER”/)
  const renamed = { mcpServers: { b: edited.mcpServers.a } }
  await assert.rejects(manager.saveConfigText(JSON.stringify(renamed)), /服务器“b”/)
  assert.deepEqual(await onDisk(), before)
})

test('every language writes the placeholder in a way mcp.json takes back', () => {
  for (const { id } of UI_LANGUAGES) {
    assert.ok(KEPT_FORMS.has(uiCopy[id].get('<已加密>' as UiKey) ?? ''), id)
    assert.ok(HIDDEN_FORMS.has(uiCopy[id].get('<已隐藏>' as UiKey) ?? ''), id)
  }
  assert.ok([...HIDDEN_FORMS].every((form) => !KEPT_FORMS.has(form)))
})

test('a header saved for one address may go to another only where the same place answers it', () => {
  const stays: [unknown, unknown][] = [
    ['https://example.com/mcp', 'https://example.com/v2/mcp'],
    ['https://example.com/mcp', 'https://EXAMPLE.com:443/other?x=1'],
    ['http://127.0.0.1:9/mcp', 'http://127.0.0.1:9/sse'],
    ['not an address', 'not an address']
  ]
  const moves: [unknown, unknown][] = [
    ['https://example.com/mcp', 'https://example.org/mcp'],
    ['https://example.com/mcp', 'http://example.com/mcp'],
    ['https://example.com/mcp', 'https://example.com:8443/mcp'],
    ['https://example.com/mcp', 'https://api.example.com/mcp'],
    ['https://example.com/mcp', 'not an address'],
    ['not an address', 'https://example.com/mcp'],
    ['file:///c:/a', 'file:///c:/b'],
    [undefined, 'https://example.com/mcp']
  ]
  for (const [before, after] of stays) assert.equal(keyStaysWith(before, after), true, `${String(before)} → ${String(after)}`)
  for (const [before, after] of moves) assert.equal(keyStaysWith(before, after), false, `${String(before)} → ${String(after)}`)
})

test('a saved header goes nowhere else once the address leads elsewhere, by the form or by the text', async (t) => {
  const { manager, onDisk } = await managerWith(t, { web: { url: 'https://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer old-token' }, disabled: true } })
  const sealed = (await onDisk()).mcpServers.web.headers
  const form = (url: string, value?: string) => ({ name: 'web', url, secrets: [{ key: 'Authorization', ...(value !== undefined ? { value } : {}) }] })
  // Another path of the same place keeps it.
  await manager.saveServer('web', form('https://127.0.0.1:9/v2/mcp'))
  assert.deepEqual((await onDisk()).mcpServers.web.headers, sealed)
  // Another host, port or scheme does not, and nothing is written.
  const before = await onDisk()
  for (const url of ['https://127.0.0.2:9/mcp', 'https://127.0.0.1:10/mcp', 'http://127.0.0.1:9/mcp', 'https://localhost:9/mcp']) {
    await assert.rejects(manager.saveServer('web', form(url)), /网址换到了别的地方，已保存的请求头“Authorization”不会发过去/, url)
  }
  assert.deepEqual(await onDisk(), before)
  // Typed again, it is saved for the new place.
  await manager.saveServer('web', form('https://127.0.0.2:9/mcp', 'Bearer new-token'))
  const after = await onDisk()
  assert.equal(after.mcpServers.web.url, 'https://127.0.0.2:9/mcp')
  assert.notDeepEqual(after.mcpServers.web.headers, sealed)
  assert.ok(!JSON.stringify(after).includes('new-token'), 'sealed on disk')
  assert.equal(after.mcpServers.web.disabled, true)

  // In the text of mcp.json the placeholder keeps the value for the same place only.
  const text = JSON.parse((await manager.readConfigText()) ?? '')
  text.mcpServers.web.url = 'https://127.0.0.3:9/mcp'
  await assert.rejects(manager.saveConfigText(JSON.stringify(text)), /服务器“web”的网址换到了别的地方，请求头“Authorization”/)
  assert.deepEqual(await onDisk(), after)
  text.mcpServers.web.url = 'https://127.0.0.2:9/other'
  await manager.saveConfigText(JSON.stringify(text))
  assert.deepEqual((await onDisk()).mcpServers.web.headers, after.mcpServers.web.headers)
})

test('a change asked for while the file is first loaded waits for the load, and is kept', async (t) => {
  const dir = await tempFolder('starbench mcp manage ', t)
  const configFile = path.join(dir, 'mcp.json')
  // A token written by hand: the load seals it, and writes the file again.
  await writeFile(configFile, JSON.stringify({ mcpServers: { web: { url: 'http://127.0.0.1:9/mcp', headers: { 'X-Key': 'by-hand' }, disabled: true } } }))
  let release = (): void => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let seals = 0
  // The load's sealing goes on only once the change has been asked for.
  const slow: SecretBox = {
    seal: async (value) => {
      if (seals++ === 0) await held
      return box.seal(value)
    },
    open: box.open
  }
  const manager = new McpManager({ configFile, tools: new ToolRegistry(), clientInfo: { name: 'starbench-test', version: '0.0.0' }, secrets: slow })
  t.after(() => manager.dispose())
  const loading = manager.init()
  const adding = manager.saveServer(null, { name: 'b', command: process.execPath, args: [fixture], secrets: [] })
  release()
  await Promise.all([loading, adding])
  await manager.settled()
  const disk = JSON.parse(await readFile(configFile, 'utf8'))
  assert.deepEqual(Object.keys(disk.mcpServers), ['web', 'b'])
  assert.ok(String(disk.mcpServers.web.headers['X-Key']).startsWith('starbench-sealed:'))
  assert.deepEqual(manager.status().map((s) => s.name), ['web', 'b'])
  assert.equal(manager.status()[1].state, 'connected')
})

test('a server that is off stays off, with what other apps wrote, when the form changes its kind', async (t) => {
  const { manager, onDisk } = await managerWith(t, { a: { ...local(), type: 'stdio', disabled: true, autoApprove: ['add'] } })
  await manager.saveServer('a', { name: 'a', url: 'http://127.0.0.1:9/mcp', secrets: [] })
  assert.equal(byName(manager).a.state, 'disabled')
  let disk = await onDisk()
  assert.deepEqual(disk.mcpServers.a, { url: 'http://127.0.0.1:9/mcp', disabled: true, autoApprove: ['add'] })
  await manager.saveServer('a', { name: 'a', command: process.execPath, args: [fixture], secrets: [] })
  assert.equal(byName(manager).a.state, 'disabled')
  disk = await onDisk()
  assert.deepEqual(disk.mcpServers.a, { command: process.execPath, args: [fixture], disabled: true, autoApprove: ['add'] })
})

test('no server can be named __proto__: not by the form, by pasting, or in the text', async (t) => {
  const { manager, onDisk } = await managerWith(t, { a: local() })
  const before = await onDisk()
  const server = (name: string) => ({ name, command: process.execPath, args: [fixture], secrets: [] })
  await assert.rejects(manager.saveServer(null, server('__proto__')), /服务器不能叫 __proto__/)
  await assert.rejects(manager.saveServer('a', server(' __proto__ ')), /服务器不能叫 __proto__/)
  const pasted = '{"mcpServers": {"__proto__": {"command": "node"}, "fine": {"command": "node"}}}'
  const found = manager.readPasted(pasted)
  assert.deepEqual(found.map((s) => s.name), ['__proto__', 'fine'], 'it is listed, as a name like any other')
  assert.match(found[0].problem ?? '', /服务器不能叫 __proto__/)
  assert.equal(found[1].problem, undefined)
  await assert.rejects(manager.addPasted(pasted, ['__proto__']), /服务器不能叫 __proto__/)
  await assert.rejects(manager.saveConfigText('{"mcpServers": {"__proto__": {"command": "node"}}}'), /服务器不能叫 __proto__/)
  assert.throws(() => parseMcpConfig('{"mcpServers": {"__proto__": {"command": "node"}}}'), /服务器不能叫 __proto__/)
  assert.deepEqual(await onDisk(), before)
  assert.deepEqual(manager.status().map((s) => s.name), ['a'])
})

test('a variable named __proto__ is saved, kept and written back like any other name', async (t) => {
  const { manager, tools, onDisk } = await managerWith(t, { a: local() })
  const env = async (): Promise<Record<string, unknown>> => ((await onDisk()).mcpServers.a.env ?? {}) as Record<string, unknown>
  await manager.saveServer('a', { name: 'a', command: process.execPath, args: [fixture], secrets: [{ key: '__proto__', value: 'proto-value' }, { key: 'FIXTURE_VALUE', value: 'plain' }] })
  await manager.settled()
  const saved = await env()
  assert.deepEqual(Object.keys(saved), ['__proto__', 'FIXTURE_VALUE'], 'both names are in the file')
  const sealed = saved['__proto__']
  assert.ok(String(sealed).startsWith('starbench-sealed:'))
  assert.equal(await call(tools, 'mcp__a__env'), 'plain', 'the server starts with its values')
  // Kept by the form, and by the text of mcp.json saved back as it is.
  await manager.saveServer('a', { name: 'a', command: process.execPath, args: [fixture], secrets: [{ key: '__proto__' }, { key: 'FIXTURE_VALUE' }] })
  assert.equal((await env())['__proto__'], sealed)
  await manager.saveConfigText((await manager.readConfigText()) ?? '')
  await manager.settled()
  const after = await env()
  assert.deepEqual(Object.keys(after), ['__proto__', 'FIXTURE_VALUE'])
  assert.equal(after['__proto__'], sealed)
  assert.equal(await call(tools, 'mcp__a__env'), 'plain')
})

test("the page's text of mcp.json pasted as a configuration does not save its placeholders as values", async (t) => {
  const { manager, tools, onDisk } = await managerWith(t, { a: local('real-value') })
  const copied = (await manager.readConfigText()) ?? ''
  const found = manager.readPasted(copied)
  assert.match(found[0].problem ?? '', /“FIXTURE_VALUE”写着 <已加密>：这是“直接编辑 mcp.json”里代替值的占位符/)
  const before = await onDisk()
  await assert.rejects(manager.addPasted(copied, ['a']), /占位符/)
  assert.deepEqual(await onDisk(), before)
  assert.equal(await call(tools, 'mcp__a__env'), 'real-value')
  assert.match(manager.readPasted(copied.replace('<已加密>', '<encrypted>'))[0].problem ?? '', /写着 <encrypted>/)
})
