// Run with: node --test test/mcp-git.test.ts
//
// A git that a local MCP server starts is given one of the settings of the app's own git, as one
// is that a command of the model's runs (test/command-git.test.ts): by way of the variables the
// server is started with. The server of this test tells what it was started with, and what git
// reads where the server starts it.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { McpManager } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { program, withGit } from './git-scratch.ts'
import { clear } from './links.ts'

const fixture = path.join(import.meta.dirname, 'fixtures', 'mcp-git.mjs')

test('a git that a local MCP server starts is given the setting, after those that its configuration hands on', withGit, async (t) => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench mcp git ')))
  // In the place of the person's own settings is a file that turns the setting on, as the
  // installer of git for Windows does. The servers work in a folder that is no repository.
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig') }
  await fs.writeFile(own.GIT_CONFIG_GLOBAL, '[core]\n\tfscache = true\n')
  const server = { command: process.execPath, args: [fixture, program!], cwd: root }
  const configFile = path.join(root, 'mcp.json')
  const theirs = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Somebody' }
  await fs.writeFile(configFile, JSON.stringify({ mcpServers: { plain: { ...server, env: own }, handing: { ...server, env: { ...own, ...theirs } } } }))
  const tools = new ToolRegistry()
  const manager = new McpManager({ configFile, tools, clientInfo: { name: 'starbench-test', version: '0.0.0' } })
  // The servers first: Windows deletes no folder that a program works in.
  t.after(async () => {
    await manager.dispose()
    await clear(root)
  })
  await manager.init()
  await manager.settled()
  for (const { name, state, error } of manager.status()) assert.deepEqual([state, error], ['connected', undefined], name)
  const ask = (tool: string, args: object): Promise<string> => tools.execute(tool, JSON.stringify(args), { workspace: root, signal: new AbortController().signal })
  const started = (name: string, ...variables: string[]): Promise<string[]> => Promise.all(variables.map((variable) => ask(`mcp__${name}__variable`, { name: variable })))

  assert.deepEqual(await started('plain', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0'), ['1', 'core.fscache', 'false'])
  assert.equal(await ask('mcp__plain__setting', { key: 'core.fscache' }), '0: false')
  // What the configuration of a server hands to git in the same way is kept, and comes first.
  assert.deepEqual(await started('handing', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_KEY_1', 'GIT_CONFIG_VALUE_1'), ['2', 'user.name', 'core.fscache', 'false'])
  assert.equal(await ask('mcp__handing__setting', { key: 'user.name' }), '0: Somebody')
  assert.equal(await ask('mcp__handing__setting', { key: 'core.fscache' }), '0: false')
})
