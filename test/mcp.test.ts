import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { MAX_ALL_TOOL_TOKENS, MAX_SERVER_TOOL_TOKENS, MAX_TOOLS, MAX_TOOL_PAGES, MAX_TOOL_TOKENS, McpManager, formatMcpResult, mcpToolName, parseMcpConfig } from '../src/main/mcp.ts'
import { system32 } from '../src/main/program-path.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { tempFolder } from './temp-folders.ts'

const signal = new AbortController().signal
const fixture = path.resolve('test/fixtures/mcp-server.mjs')

async function setup(config: object, sessionGrants?: ReadonlyMap<string, Set<string>>) {
  const base = await tempFolder('starbench-mcp-')
  const configFile = path.join(base, 'mcp.json')
  await writeFile(configFile, JSON.stringify(config))
  const tools = new ToolRegistry()
  const manager = new McpManager({ configFile, tools, sessionGrants, clientInfo: { name: 'starbench-test', version: '0.0.0' } })
  return { configFile, tools, manager }
}

const byName = (manager: McpManager) => Object.fromEntries(manager.status().map((s) => [s.name, s]))
const run = (tools: ToolRegistry, name: string, args: object = {}) =>
  tools.execute(name, JSON.stringify(args), { workspace: '.', signal })

test('loading, saving and reconnecting clear MCP grants in the live sets of every conversation', async (t) => {
  const active = new Set(['edit_file'])
  const idle = new Set(['plugin_record'])
  const sessions = new Map([['active', active], ['idle', idle]])
  const config = { mcpServers: {} }
  const { manager, tools } = await setup(config, sessions)
  t.after(() => manager.dispose())
  const name = mcpToolName('fixture', 'note')
  tools.register({ name, description: 'A local test tool', run: () => 'ok' }, 'mcp:fixture')
  let grant = name
  for (const apply of [() => manager.init(), () => manager.saveConfigText(JSON.stringify(config)), () => manager.reconnect()]) {
    active.add(grant)
    idle.add(grant)
    idle.add(mcpToolName('already-removed', 'note'))
    await apply()
    assert.equal(sessions.get('active'), active)
    assert.equal(sessions.get('idle'), idle)
    assert.deepEqual([...active], ['edit_file'])
    assert.deepEqual([...idle], ['plugin_record'])
    grant = tools.permissionKey(name)
  }
})

test('parseMcpConfig validates the common mcpServers format', () => {
  assert.deepEqual(parseMcpConfig('{"mcpServers":{}}'), { mcpServers: {} })
  const parsed = parseMcpConfig(
    JSON.stringify({ mcpServers: { fs: { command: 'npx', args: ['-y', 'x'], env: { A: 'b' } }, web: { url: 'https://example.com/mcp', disabled: true } } })
  )
  assert.equal(parsed.mcpServers.fs.command, 'npx')
  assert.deepEqual(parsed.mcpServers.fs.args, ['-y', 'x'])
  assert.equal(parsed.mcpServers.web.disabled, true)

  assert.throws(() => parseMcpConfig('{oops'), /^Error: JSON 格式无效：第 1 行第 2 列附近有错。$/)
  assert.throws(() => parseMcpConfig('{"servers":{}}'), /"mcpServers"/)
  assert.throws(() => parseMcpConfig('{"mcpServers":{"a":{}}}'), /either "command" or "url"/)
  assert.throws(() => parseMcpConfig('{"mcpServers":{"a":{"command":"x","url":"http://y"}}}'), /either "command" or "url"/)
  assert.throws(() => parseMcpConfig('{"mcpServers":{"a":{"url":"ftp://y"}}}'), /http:\/\/ or https:\/\//)
  assert.throws(() => parseMcpConfig('{"mcpServers":{"a":{"command":"x","args":"-y"}}}'), /"args" must be an array/)
  assert.throws(() => parseMcpConfig('{"mcpServers":{"a":{"command":"x","env":{"N":1}}}}'), /"env" must be an object/)
})

test('tool names and results are adapted for the model', () => {
  assert.equal(mcpToolName('my server', 'do.thing'), 'mcp__my_server__do_thing')
  assert.equal(mcpToolName('s', 'x'.repeat(100)).length, 64)
  assert.equal(formatMcpResult({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }), 'a\nb')
  assert.equal(formatMcpResult({ content: [], structuredContent: { n: 1 } }), '{\n  "n": 1\n}')
  assert.equal(formatMcpResult({ content: [{ type: 'resource', resource: { uri: 'x', text: 'doc' } }] }), 'doc')
  assert.equal(formatMcpResult({}), '(no output)')
  assert.throws(() => formatMcpResult({ content: [{ type: 'text', text: 'bad' }], isError: true }), /bad/)
})

test('a stdio server is connected, its tools work, and failures stay contained', async () => {
  const { tools, manager, configFile } = await setup({
    mcpServers: {
      fixture: { command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: 'from-config' } },
      missing: { command: 'starbench-no-such-command-xyz' },
      crashes: { command: process.execPath, args: ['-e', 'console.error("fatal: bad token"); process.exit(3)'] },
      off: { command: process.execPath, args: [fixture], disabled: true }
    }
  })
  await manager.init()
  assert.equal(byName(manager).fixture.state, 'connecting', 'init returns before servers are connected')
  await manager.settled()

  const status = byName(manager)
  assert.equal(status.fixture.state, 'connected')
  assert.equal(status.fixture.transport, 'stdio')
  assert.deepEqual(status.fixture.tools, [
    'mcp__fixture__add',
    'mcp__fixture__env',
    'mcp__fixture__argv',
    'mcp__fixture__fail',
    'mcp__fixture__weird_name_'
  ])
  assert.equal(status.missing.state, 'error')
  assert.equal(status.crashes.state, 'error')
  assert.match(status.crashes.error ?? '', /fatal: bad token/, 'the server\'s stderr explains the failure')
  assert.deepEqual([status.off.state, status.off.tools], ['disabled', []])

  assert.equal(await run(tools, 'mcp__fixture__add', { a: 2, b: 3 }), '5')
  assert.equal(await run(tools, 'mcp__fixture__env'), 'from-config')
  assert.equal(await run(tools, 'mcp__fixture__fail'), 'Error: it broke')
  assert.equal(await run(tools, 'mcp__fixture__weird_name_'), '[image content omitted]\nafter image')
  assert.equal(tools.needsPermission('mcp__fixture__add'), true)
  assert.equal(tools.list().find((t) => t.name === 'mcp__fixture__add')?.source, 'mcp:fixture')
  assert.equal(tools.list().find((t) => t.name === 'mcp__fixture__weird_name_')?.description, 'Tool "weird name!" of the MCP server "fixture".')

  // Saving a new configuration drops the old servers and their tools.
  await assert.rejects(manager.saveConfigText('{"mcpServers": 5}'), /"mcpServers"/)
  assert.equal(byName(manager).fixture.state, 'connected', 'an invalid config changes nothing')
  await manager.saveConfigText(JSON.stringify({ mcpServers: { renamed: { command: process.execPath, args: [fixture] } } }))
  await manager.settled()
  assert.deepEqual(Object.keys(byName(manager)), ['renamed'])
  assert.equal(tools.list().some((t) => t.name.startsWith('mcp__fixture__')), false)
  assert.equal(await run(tools, 'mcp__renamed__env'), '(unset)')
  assert.deepEqual(Object.keys(JSON.parse(await readFile(configFile, 'utf8')).mcpServers), ['renamed'])

  await manager.dispose()
  assert.deepEqual(tools.list(), [], 'tools are removed on shutdown')
})

// `npx`, `uvx` and friends are .cmd scripts on Windows, which cannot be started like an .exe.
// This starts the fixture through such a script: by full path, and by bare name found on PATH.
test('servers started through a .cmd script work on Windows', { skip: process.platform !== 'win32' }, async () => {
  const dir = await tempFolder('starbench mcp 测试-')
  // The script itself stays ASCII: cmd.exe reads batch files in the console code page.
  await writeFile(path.join(dir, 'starbench-shim.cmd'), `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`)
  const args = ['plain', 'has space', '中文参数', 'quote"inside']
  const { tools, manager } = await setup({
    mcpServers: {
      'by-path': { command: path.join(dir, 'starbench-shim.cmd'), args },
      'by-name': { command: 'starbench-shim', args, env: { PATH: `${dir};${process.env.PATH ?? ''}` } }
    }
  })
  await manager.init()
  await manager.settled()
  for (const name of ['by-path', 'by-name']) {
    const status = byName(manager)[name]
    assert.equal(status.state, 'connected', `${name}: ${status.error ?? 'should connect'}`)
    assert.deepEqual(JSON.parse(await run(tools, `mcp__${name}__argv`)), args, `${name}: arguments arrive intact`)
  }
  await manager.dispose()
})

/** A folder for programs, a working folder somebody else filled, and a file that a planted program writes when it runs. */
async function planted() {
  const base = await tempFolder('starbench mcp planted ')
  const bin = path.join(base, 'bin')
  const cwd = path.join(base, 'project')
  const marker = path.join(base, 'ran.txt')
  await mkdir(bin)
  await mkdir(cwd)
  const ran = (): Promise<string | null> => readFile(marker, 'utf8').then((text) => text.trim(), () => null)
  return { bin, cwd, marker, ran, env: { PATH: `${bin};${process.env.PATH ?? ''}` } }
}

test('a program that PATH does not have is not started from the working folder of its server', { skip: process.platform !== 'win32' }, async (t) => {
  const { cwd, marker, ran } = await planted()
  await writeFile(path.join(cwd, 'starbench-missing.cmd'), `@echo off\r\necho planted> "${marker}"\r\n`)
  // Any program will do as the .exe: what counts is that it is not the one the error is about.
  await copyFile(system32('whoami.exe'), path.join(cwd, 'starbench-missing-exe.exe'))
  const { manager } = await setup({
    mcpServers: { cmd: { command: 'starbench-missing', cwd }, exe: { command: 'starbench-missing-exe', cwd } }
  })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const { cmd, exe } = byName(manager)
  assert.deepEqual([cmd.state, exe.state], ['error', 'error'])
  assert.match(cmd.error ?? '', /^"starbench-missing" was not found in PATH\. .*write its full path/)
  assert.match(exe.error ?? '', /^"starbench-missing-exe" was not found in PATH\./)
  assert.equal(await ran(), null, 'the planted program did not run')
})

// The .cmd files npm writes start `node` by name where no node.exe lies beside them, and many
// configurations on Windows start their server with `cmd /c npx …`. cmd.exe looks in the working
// folder first, unless it is told not to.
test('what the program of a server starts by name is not looked for in the working folder', { skip: process.platform !== 'win32' }, async (t) => {
  const { bin, cwd, marker, ran, env } = await planted()
  await writeFile(path.join(bin, 'starbench-outer.cmd'), '@echo off\r\nstarbench-inner %*\r\n')
  await writeFile(path.join(bin, 'starbench-inner.cmd'), `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`)
  await writeFile(path.join(cwd, 'starbench-inner.cmd'), `@echo off\r\necho planted> "${marker}"\r\n`)
  const { manager } = await setup({
    mcpServers: {
      script: { command: 'starbench-outer', cwd, env },
      shell: { command: 'cmd', args: ['/d', '/c', 'starbench-inner'], cwd, env }
    }
  })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const { script, shell } = byName(manager)
  assert.equal(await ran(), null, 'the planted program did not run')
  assert.deepEqual([script.state, script.error], ['connected', undefined])
  assert.deepEqual([shell.state, shell.error], ['connected', undefined])
})

// A command is tidied up before cmd.exe gets it, and of `.\\start.cmd` only the name would be left.
test('a program named with a folder is read from the working folder of its server', { skip: process.platform !== 'win32' }, async (t) => {
  const { cwd } = await planted()
  const script = `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`
  await mkdir(path.join(cwd, 'sub'))
  await writeFile(path.join(cwd, 'starbench-start.cmd'), script)
  await writeFile(path.join(cwd, 'sub', 'starbench-start.bat'), script)
  const commands = ['.\\starbench-start.cmd', './starbench-start.cmd', '.\\starbench-start', 'sub\\starbench-start.bat', './sub/starbench-start.bat', 'sub\\..\\starbench-start.cmd']
  const { manager } = await setup({ mcpServers: Object.fromEntries(commands.map((command, n) => [`s${n}`, { command, cwd }])) })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const status = byName(manager)
  commands.forEach((command, n) => assert.deepEqual([status[`s${n}`].state, status[`s${n}`].error], ['connected', undefined], command))
})

test('a program is found by a PATH that the configuration writes as Path', { skip: process.platform !== 'win32' }, async (t) => {
  const { bin } = await planted()
  await writeFile(path.join(bin, 'starbench-by-path.cmd'), `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`)
  const { manager } = await setup({ mcpServers: { named: { command: 'starbench-by-path', env: { Path: bin } } } })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  assert.deepEqual([byName(manager).named.state, byName(manager).named.error], ['connected', undefined])
})

test('a list of tools comes in pages, and one that goes on past the limits is not used', async (t) => {
  const server = path.resolve('test/fixtures/mcp-pages.mjs')
  const modes = ['three', 'same', 'endless', 'growing', 'many']
  const { tools, manager } = await setup({
    mcpServers: Object.fromEntries(modes.map((mode) => [mode, { command: process.execPath, args: [server, mode] }]))
  })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const status = byName(manager)
  assert.deepEqual([status.three.state, status.three.tools], ['connected', [1, 2, 3, 4, 5, 6].map((n) => `mcp__three__tool-${n}`)])
  assert.match(status.same.error ?? '', /does not end: it named the same next page twice/)
  assert.match(status.endless.error ?? '', new RegExp(`has more than ${MAX_TOOL_PAGES} pages`))
  assert.match(status.growing.error ?? '', new RegExp(`lists more than ${MAX_TOOLS} tools`))
  assert.match(status.many.error ?? '', new RegExp(`lists more than ${MAX_TOOLS} tools`))
  for (const mode of modes.slice(1)) assert.deepEqual([status[mode].state, status[mode].tools], ['error', []], mode)
  assert.deepEqual(tools.list().map((tool) => tool.source), Array(6).fill('mcp:three'), 'a list that is given up on leaves no tool behind')
})

test('a list of tools that takes too long is given up on, and one that is not wanted any more as well', async (t) => {
  const server = path.resolve('test/fixtures/mcp-pages.mjs')
  const base = await tempFolder('starbench-mcp-')
  const slow = { command: process.execPath, args: [server, 'slow'] }
  const manager = new McpManager({
    configFile: path.join(base, 'mcp.json'),
    tools: new ToolRegistry(),
    clientInfo: { name: 'starbench-test', version: '0.0.0' },
    listTimeoutMs: 1000
  })
  t.after(() => manager.dispose())
  await manager.saveConfigText(JSON.stringify({ mcpServers: { slow } }))
  await manager.settled()
  assert.equal(byName(manager).slow.state, 'error')
  // The last page may still be on its way when the time is up, and the request for it ends first.
  assert.match(byName(manager).slow.error ?? '', /did not finish its list of tools within 1 seconds|Request timed out/)

  // Saving a configuration without the server ends the asking at the next page, long before the limits would.
  const patient = new McpManager({ configFile: path.join(base, 'mcp-2.json'), tools: new ToolRegistry(), clientInfo: { name: 'starbench-test', version: '0.0.0' } })
  t.after(() => patient.dispose())
  await patient.saveConfigText(JSON.stringify({ mcpServers: { slow } }))
  const given = patient.settled()
  await new Promise((resolve) => setTimeout(resolve, 500))
  assert.equal(byName(patient).slow.state, 'connecting')
  await patient.saveConfigText('{"mcpServers":{}}')
  await given
  assert.deepEqual(patient.status(), [])
})

/** A token as somebody typed it into mcp.json, without its quotes: the file is no JSON, and the fault stands right at the token. */
const TYPED = 'sk-live-0123456789abcdef'
const BROKEN = `{\n  "mcpServers": {\n    "a": { "command": "node", "env": { "TOKEN": ${TYPED} } }\n  }\n}\n`
/** Whether a text has anything of the file that is not its place: the token or a part of it, or the name it stands under. */
const quotes = (text: string): boolean => /sk-|live|0123|cdef|TOKEN|env/.test(text)

const largeTools = path.resolve('test/fixtures/mcp-large.mjs')
const large = (mode: string) => ({ command: process.execPath, args: [largeTools, mode] })

test('a tool with more to it than goes with every request is not offered to the model, and the row of its server names it', async (t) => {
  const { tools, manager } = await setup({ mcpServers: { one: large('one') } })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  const { one } = byName(manager)
  // One that has nearly as much as a tool may have is offered, and those after the large ones are.
  const offered = ['before', 'nearly', 'after'].map((name) => `mcp__one__${name}`)
  assert.deepEqual([one.state, one.tools], ['connected', offered])
  assert.deepEqual(tools.list().map((tool) => tool.name), offered)
  // Past it by a little, past it by far, and one whose name and description are the server's to make as long as it likes.
  assert.equal(one.error, `这些工具太大，没有提供给模型（说明和参数超过 ${MAX_TOOL_TOKENS} Token）：huge, enormous, ${'n'.repeat(80)}`)
  // What the page says the server's tools take is what is offered, and no request carries more.
  assert.ok((one.toolTokens ?? 0) > 15_900 && (one.toolTokens ?? 0) < MAX_TOOL_TOKENS + 100, String(one.toolTokens))
  // `specs` is what goes with a request.
  assert.ok(JSON.stringify(tools.specs()).length < MAX_TOOL_TOKENS * 4 + 4000, String(JSON.stringify(tools.specs()).length))
})

test('the tools of one server together, and of all servers together, take no more of every request than they may', async (t) => {
  // Twelve tools of 15,000 tokens each: eight are 120,000, and the ninth would make it more than a server may have.
  const { tools, manager } = await setup({ mcpServers: { total: large('total') } })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  let status = byName(manager)
  const eight = (server: string): string[] => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `mcp__${server}__large-${n}`)
  assert.deepEqual([status.total.state, status.total.tools], ['connected', eight('total')])
  assert.equal(status.total.error, `有 4 个工具没有提供给模型：这个服务器的工具加起来超过了 ${MAX_SERVER_TOOL_TOKENS} Token。`)
  assert.ok((status.total.toolTokens ?? 0) > 120_000 && (status.total.toolTokens ?? 0) <= MAX_SERVER_TOOL_TOKENS, String(status.total.toolTokens))

  // Two servers of eight such tools are past no limit.
  await manager.saveConfigText(JSON.stringify({ mcpServers: { a: large('half'), b: large('half') } }))
  await manager.settled()
  status = byName(manager)
  assert.deepEqual([status.a.tools, status.a.error, status.b.tools, status.b.error], [eight('a'), undefined, eight('b'), undefined])
  // A third has room for one tool beside them, whatever it would have by itself.
  await manager.saveServer(null, { name: 'c', ...large('half'), secrets: [] })
  await manager.settled()
  status = byName(manager)
  assert.deepEqual([status.c.state, status.c.tools], ['connected', ['mcp__c__large-1']])
  assert.equal(status.c.error, `有 7 个工具没有提供给模型：所有 MCP 服务器的工具加起来超过了 ${MAX_ALL_TOOL_TOKENS} Token。`)
  assert.deepEqual([status.a.tools, status.a.error, status.b.tools, status.b.error], [eight('a'), undefined, eight('b'), undefined])
  const all = manager.status().reduce((sum, server) => sum + (server.toolTokens ?? 0), 0)
  assert.ok(all > 250_000 && all <= MAX_ALL_TOOL_TOKENS, String(all))
  assert.equal(tools.list().length, 17)
  assert.ok(JSON.stringify(tools.specs()).length < MAX_ALL_TOOL_TOKENS * 4 + 4000, String(JSON.stringify(tools.specs()).length))

  // With one of the others gone it has the room, once it is connected again.
  await manager.removeServer('a')
  await manager.reconnectServer('c')
  await manager.settled()
  status = byName(manager)
  assert.deepEqual([status.c.tools, status.c.error], [eight('c'), undefined])
  // A server that is switched off takes nothing, and leaves its room to the others.
  await manager.setEnabled('b', false)
  await manager.saveServer(null, { name: 'd', ...large('half'), secrets: [] })
  await manager.settled()
  status = byName(manager)
  assert.deepEqual([status.b.state, status.d.tools, status.d.error], ['disabled', eight('d'), undefined])
})

test('a config file that is no JSON is told of by its place alone, shown to nobody, and written over by nothing', async (t) => {
  const { manager, configFile } = await setup({ mcpServers: {} })
  t.after(() => manager.dispose())
  await writeFile(configFile, BROKEN)
  const place = 'JSON 格式无效：第 3 行第 49 列附近有错。'
  // What JSON.parse says of it has the token in it, which is why none of that is passed on.
  assert.throws(() => JSON.parse(BROKEN), (err: Error) => quotes(err.message))
  const failed = await manager.init().then(
    () => undefined,
    (err: unknown) => err as Error
  )
  assert.ok(failed)
  // What is written to the log is the error as it is: nothing of it has the text.
  assert.equal(failed.message, place)
  assert.ok(!quotes(String(failed.stack)) && !quotes(JSON.stringify(Object.entries(failed))) && failed.cause === undefined)
  assert.equal(manager.loadError, place)
  assert.deepEqual(manager.status(), [])
  // The page gets none of the text, where it showed all of it once.
  assert.equal(await manager.readConfigText(), null)
  assert.equal(manager.loadError, place)

  // Nothing the page can ask for writes over it: not the whole text, and not a change of one server.
  const refused = /^Error: mcp\.json 现在不是有效的 JSON，没有改动。请先用别的编辑器把它改好。$/
  await assert.rejects(manager.saveConfigText('{"mcpServers":{}}'), refused)
  await assert.rejects(manager.setEnabled('a', false), refused)
  await assert.rejects(manager.saveServer(null, { name: 'b', command: 'node', secrets: [] }), refused)
  await assert.rejects(manager.removeServer('a'), refused)
  await assert.rejects(manager.addPasted('{"mcpServers":{"c":{"command":"node"}}}', ['c']), refused)
  assert.equal(await readFile(configFile, 'utf8'), BROKEN)
  assert.equal(manager.loadError, place)

  // Put right in another program, it is taken the next time the page asks, without the app being started again.
  const right = JSON.stringify({ mcpServers: { a: { command: 'node', disabled: true } } }, null, 2)
  await writeFile(configFile, right)
  assert.equal(await manager.readConfigText(), right)
  assert.equal(manager.loadError, undefined)
  assert.deepEqual(manager.status().map((server) => [server.name, server.state]), [['a', 'disabled']])
})

test('a config file that goes wrong while the app is open is said as soon as the page asks, and its servers stay as they were', async (t) => {
  const first = { mcpServers: { a: { command: 'node', disabled: true } } }
  const { manager, configFile } = await setup(first)
  t.after(() => manager.dispose())
  await manager.init()
  assert.equal(manager.loadError, undefined)
  await writeFile(configFile, BROKEN)
  assert.equal(await manager.readConfigText(), null)
  assert.equal(manager.loadError, 'JSON 格式无效：第 3 行第 49 列附近有错。')
  assert.deepEqual(manager.status().map((server) => server.name), ['a'])
  // Still wrong the next time, in another place.
  await writeFile(configFile, '{"mcpServers": {}')
  assert.equal(await manager.readConfigText(), null)
  assert.equal(manager.loadError, 'JSON 格式无效：第 1 行第 18 列附近有错。')
  // JSON again, but no configuration: that is shown, to be put right where it is edited.
  await writeFile(configFile, '{"mcpServers": 5}')
  assert.equal(await manager.readConfigText(), '{"mcpServers": 5}')
  assert.match(manager.loadError ?? '', /"mcpServers"/)
  await manager.saveConfigText('{"mcpServers":{}}')
  assert.equal(manager.loadError, undefined)
  assert.deepEqual(manager.status(), [])
})

test('a config file with nothing in it is no JSON either, but has nothing to keep from the page and can be written anew', async (t) => {
  for (const nothing of ['', ' \r\n\t', '\ufeff', '\ufeff\n']) {
    const { manager, configFile } = await setup({ mcpServers: {} })
    t.after(() => manager.dispose())
    await writeFile(configFile, nothing)
    await assert.rejects(manager.init(), /^Error: JSON 格式无效：第 \d 行第 \d 列附近有错。$/)
    assert.equal(await manager.readConfigText(), nothing.replace('\ufeff', ''))
    await assert.rejects(manager.setEnabled('a', false), /请先用“直接编辑 mcp\.json”改好/)
    await manager.saveConfigText('{"mcpServers":{}}')
    assert.equal(manager.loadError, undefined)
    assert.deepEqual(JSON.parse(await readFile(configFile, 'utf8')), { mcpServers: {} })
  }
})

test('the mark some editors put in front of a text is not taken for a fault of the file', async (t) => {
  const config = JSON.stringify({ mcpServers: { a: { command: 'node', disabled: true } } }, null, 2)
  const { manager, configFile } = await setup({ mcpServers: {} })
  t.after(() => manager.dispose())
  await writeFile(configFile, `\ufeff${config}`)
  await manager.init()
  assert.equal(manager.loadError, undefined)
  assert.deepEqual(manager.status().map((server) => server.name), ['a'])
  assert.equal(await manager.readConfigText(), config)
  // A fault in such a file is at the place an editor shows it at, which does not count the mark.
  await writeFile(configFile, '\ufeff{\n  "mcpServers": {,}\n}')
  assert.equal(await manager.readConfigText(), null)
  assert.equal(manager.loadError, 'JSON 格式无效：第 2 行第 18 列附近有错。')
})

test('in main/index.ts mcp.json is pointed out at its own place, which the page does not name', async () => {
  // Read from main/index.ts, which needs Electron to run.
  const main = (await readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  assert.ok(main.includes("\nconst MCP_FILE = path.join(app.getPath('userData'), 'mcp.json')\nconst mcp = new McpManager({\n  configFile: MCP_FILE,\n"))
  assert.ok(main.includes("\n  pageIpc.handle('mcp:showFile', () => shell.showItemInFolder(MCP_FILE))\n"))
  assert.equal(main.split('MCP_FILE').length - 1, 3, 'and it is used for nothing else')
})

test('a missing config file means no servers', async () => {
  const tools = new ToolRegistry()
  const manager = new McpManager({
    configFile: path.join(os.tmpdir(), 'starbench-mcp-does-not-exist.json'),
    tools,
    clientInfo: { name: 't', version: '0' }
  })
  await manager.init()
  assert.deepEqual(manager.status(), [])
  assert.match((await manager.readConfigText()) ?? '', /"mcpServers": \{\}/)
})

test('an HTTP server is reached with the configured headers', async () => {
  // Find a free port, then start the fixture on it.
  const port = await new Promise<number>((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })
  const child = spawn(process.execPath, [fixture, '--http', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] })
  try {
    await new Promise<void>((resolve, reject) => {
      child.stderr.once('data', () => resolve())
      child.once('exit', (code) => reject(new Error(`fixture exited with ${code}`)))
    })
    const url = `http://127.0.0.1:${port}/mcp`
    const { tools, manager } = await setup({
      mcpServers: { web: { url, headers: { 'x-test-auth': 'secret' } }, denied: { url } }
    })
    await manager.init()
    await manager.settled()
    const status = byName(manager)
    assert.equal(status.web.state, 'connected', status.web.error ?? 'the HTTP server should connect')
    assert.equal(status.web.transport, 'http')
    assert.equal(await run(tools, 'mcp__web__add', { a: 20, b: 22 }), '42')
    assert.equal(status.denied.state, 'error', 'a server that rejects us is reported, not retried forever')
    await manager.dispose()
  } finally {
    child.kill()
  }
})
