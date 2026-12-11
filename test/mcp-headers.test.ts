// Run with: node --test test/mcp-headers.test.ts
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { forInterface, installInterfaceLanguage, setInterfaceLanguage } from '../src/main/interface-language.ts'
import { McpManager } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'

test('headers are not sent over plain http to an address on the internet', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'starbench mcp '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const configFile = path.join(dir, 'mcp.json')
  // An address of the range kept for documentation. Nothing is sent to it: the test sees what would be.
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (to: string | URL | Request) => {
    sent.push(new URL(to instanceof Request ? to.url : to).pathname)
    throw new Error('not sent')
  })
  const servers = {
    remote: { url: 'http://203.0.113.7:9/mcp', headers: { Authorization: 'Bearer secret' } },
    'remote-sse': { url: 'http://203.0.113.7:9/sse', type: 'sse', headers: { 'X-Api-Key': 'secret' } },
    // These have nothing to keep to themselves.
    open: { url: 'http://203.0.113.7:9/open' },
    'open-sse': { url: 'http://203.0.113.7:9/open-sse', type: 'sse' }
  }
  await writeFile(configFile, JSON.stringify({ mcpServers: servers }))
  const manager = new McpManager({ configFile, tools: new ToolRegistry(), clientInfo: { name: 'starbench-test', version: '0.0.0' } })
  t.after(() => manager.dispose())
  await manager.init()
  await manager.settled()
  for (const status of manager.status()) {
    assert.equal(status.state, 'error', status.name)
    assert.match(status.error ?? '', status.name.startsWith('open') ? /not sent/ : /https/, status.name)
  }
  // Statuses were recorded before the switch. The explanation is app copy, whereas the transport reports its own error verbatim.
  installInterfaceLanguage()
  setInterfaceLanguage('zh-Hant')
  t.after(() => setInterfaceLanguage('zh-CN'))
  for (const status of forInterface(() => manager.status())) {
    assert.match(status.error ?? '', status.name.startsWith('open') ? /not sent/ : /標頭通常含有權杖/)
  }
  assert.deepEqual([...new Set(sent)].sort(), ['/open', '/open-sse'], 'the others are refused before anything is sent')
})
