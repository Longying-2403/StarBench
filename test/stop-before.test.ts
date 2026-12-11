// Run with: node --test test/stop-before.test.ts
//
// Before a tool does anything, the folder of the conversation is looked at, which takes a moment,
// and longer where it is on another computer. A stop can come in between. Here it comes as soon as
// the call was made, before anything has been looked at.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'

/** A folder for a test, by where it really is, and gone again after it. */
async function scratch(t: TestContext): Promise<string> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench stop ')))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  return base
}

test('a command is not started once a stop has come', async (t) => {
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  for (const when of ['before the call', 'while the folder is looked at']) {
    const workspace = await scratch(t)
    const stop = new AbortController()
    if (when === 'before the call') stop.abort()
    const call = tools.execute('run_command', JSON.stringify({ command: 'echo ran > ran.txt' }), { workspace, place: workspace, signal: stop.signal })
    stop.abort()
    // A command that was started and then stopped says so in brackets.
    assert.equal(await call, 'Cancelled by user', when)
    assert.deepEqual(await fs.readdir(workspace), [], when)
  }
})

test("no other tool is run once a stop has come, be it while the folder is looked at for a plugin's", async (t) => {
  const workspace = await scratch(t)
  const ran: string[] = []
  const tools = new ToolRegistry()
  const add = (name: string, source: string): (() => void) =>
    tools.register(
      {
        name,
        description: 'Says that it ran',
        parameters: { type: 'object', properties: {} },
        run: () => {
          ran.push(name)
          return 'ran'
        }
      },
      source
    )
  add('of_plugin', 'a plugin')
  add('of_mcp', 'mcp:a server')
  const call = (name: string, signal: AbortSignal): Promise<string> => tools.execute(name, '{}', { workspace, place: workspace, signal })

  const stop = new AbortController()
  const held = call('of_plugin', stop.signal)
  stop.abort()
  assert.equal(await held, 'Cancelled by user')
  for (const name of ['of_plugin', 'of_mcp']) assert.equal(await call(name, stop.signal), 'Cancelled by user', name)
  assert.deepEqual(ran, [])

  // Without a stop, they run.
  for (const name of ['of_plugin', 'of_mcp']) assert.equal(await call(name, new AbortController().signal), 'ran', name)
  assert.deepEqual(ran, ['of_plugin', 'of_mcp'])
})
