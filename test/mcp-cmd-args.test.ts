// A local MCP server that is started through a .cmd file, as npx is and every program that npm
// installs: its arguments reach it as they are written, whatever cmd.exe makes of the characters in
// them, and a server that cmd.exe cannot be handed is told as not started, with the others going on.
// The MCP client starts programs with cross-spawn, which writes the line for cmd.exe.
// Run with: node --test test/mcp-cmd-args.test.ts
import assert from 'node:assert/strict'
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { McpManager } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { tempFolder } from './temp-folders.ts'

const signal = new AbortController().signal
const fixture = path.resolve('test/fixtures/mcp-server.mjs')
const onlyWindows = { skip: process.platform !== 'win32' ? 'only Windows has .cmd files' : false }
/** A variable the servers are started with. Named in an argument, it is to stay the name. */
const VARIABLE = 'STARBENCH_CMD_TEST'

/** A folder with a .cmd file that starts the test server with what it was given, and the servers of a configuration, connected or failed. */
async function started(t: TestContext, servers: (shim: string, dir: string) => Record<string, object>): Promise<{ tools: ToolRegistry; manager: McpManager }> {
  // With a space and letters that are not ASCII in its name, as a folder of a person may have.
  const dir = await tempFolder('starbench mcp 参数 ')
  const shim = path.join(dir, 'starbench-shim.cmd')
  // The script itself stays ASCII: cmd.exe reads batch files in the console code page. `%*` hands
  // on what the script was given, which cmd.exe reads a second time there.
  await writeFile(shim, `@echo off\r\n"${process.execPath}" "${fixture}" %*\r\n`)
  const configFile = path.join(dir, 'mcp.json')
  await writeFile(configFile, JSON.stringify({ mcpServers: servers(shim, dir) }))
  const tools = new ToolRegistry()
  const manager = new McpManager({ configFile, tools, clientInfo: { name: 'starbench-test', version: '0.0.0' } })
  // The servers after the test. Their folder goes with the others once every test has run
  // (temp-folders.ts): cmd.exe may be a moment in going, and is gone by then.
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  return { tools, manager }
}

const statusOf = (manager: McpManager, name: string) => manager.status().find((server) => server.name === name)
const argvOf = async (tools: ToolRegistry, name: string): Promise<unknown> => JSON.parse(await tools.execute(`mcp__${name}__argv`, '{}', { workspace: '.', signal }))

test('the arguments of a server that is started through a .cmd file reach it as they are written', onlyWindows, async (t) => {
  const args = [
    'plain', 'has space', '中文参数', '--flag=value with space',
    // Quotes, which the line for cmd.exe is written with.
    'quote"inside', '"', 'ends with a quote"', '"begins with one', 'two "" together',
    // Variables: cmd.exe puts their values in their place, also between quotes.
    '100%', '%', '%%', `%${VARIABLE}%`, '%PATH%', `%${VARIABLE}`, `!${VARIABLE}!`, 'bang!',
    // What cmd.exe takes for more commands, or for where their output goes.
    'a&b', 'a&&b', 'a|b', 'a^b', '^', '<in>', '(paren)', 'a;b', 'a,b', 'a=b',
    // Backslashes, which count before a quote only.
    'ends with a backslash\\', 'two at the end\\\\', 'back\\slash inside', 'backslash before a quote\\"x', 'C:\\Program Files\\x\\',
    // And the rest of what a keyboard has.
    'star*', 'question?', '`tick`', "single'quote", '~tilde', '@at', '#hash', '$dollar', '{brace}', '[bracket]', '+plus', '-dash', 'tab\there', ' ', ''
  ]
  const { tools, manager } = await started(t, (shim, dir) => ({
    'by-path': { command: shim, args, env: { [VARIABLE]: 'EXPANDED' } },
    'by-name': { command: 'starbench-shim', args, env: { [VARIABLE]: 'EXPANDED', PATH: `${dir};${process.env.PATH ?? ''}` } }
  }))
  for (const name of ['by-path', 'by-name']) {
    const status = statusOf(manager, name)
    assert.equal(status?.state, 'connected', `${name}: ${status?.error ?? 'should connect'}`)
    assert.deepEqual(await argvOf(tools, name), args, name)
  }
})

test('an argument with a line break is not handed to cmd.exe: that server is told as not started, and the others go on', onlyWindows, async (t) => {
  const { tools, manager } = await started(t, (shim) => ({
    'line-feed': { command: shim, args: ['one\ntwo'] },
    'carriage-return': { command: shim, args: ['fine', 'one\rtwo & echo never'] },
    good: { command: shim, args: ['fine'] },
    // Without cmd.exe in between, a line break is a character like the others.
    direct: { command: process.execPath, args: [fixture, 'one\ntwo'] }
  }))
  for (const name of ['line-feed', 'carriage-return']) {
    const status = statusOf(manager, name)
    assert.equal(status?.state, 'error', name)
    assert.match(status?.error ?? '', /cannot contain line breaks when executed through cmd\.exe/, name)
    assert.equal(tools.specs().some((tool) => tool.name.startsWith(`mcp__${name}__`)), false, name)
  }
  for (const [name, args] of [['good', ['fine']], ['direct', ['one\ntwo']]] as const) {
    const status = statusOf(manager, name)
    assert.equal(status?.state, 'connected', `${name}: ${status?.error ?? 'should connect'}`)
    assert.deepEqual(await argvOf(tools, name), args, name)
  }
})
