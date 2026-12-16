// Run with: node --test test/mcp-secrets.test.ts
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { HIDDEN_FORMS, McpManager } from '../src/main/mcp.ts'
import type { SecretBox } from '../src/main/mcp.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { tempFolder } from './temp-folders.ts'

const fixture = path.resolve('test/fixtures/mcp-server.mjs')

/** Stands in for the operating system's credential store: what it seals is unreadable as it is, and only it opens it again. */
const box: SecretBox = {
  seal: async (value) => Buffer.from(`sealed:${value}`).toString('base64'),
  open: async (sealed) => {
    const text = Buffer.from(sealed, 'base64').toString()
    if (!text.startsWith('sealed:')) throw new Error('not sealed here')
    return text.slice('sealed:'.length)
  }
}

async function managerWith(t: TestContext, fileContent?: unknown): Promise<{ configFile: string; tools: ToolRegistry; manager: McpManager }> {
  const dir = await tempFolder('starbench mcp secrets ', t)
  const configFile = path.join(dir, 'mcp.json')
  if (fileContent !== undefined) await writeFile(configFile, JSON.stringify(fileContent))
  const tools = new ToolRegistry()
  const manager = new McpManager({ configFile, tools, clientInfo: { name: 'starbench-test', version: '0.0.0' }, secrets: box })
  t.after(() => manager.dispose())
  return { configFile, tools, manager }
}

const envOf = (tools: ToolRegistry): Promise<string> => tools.execute('mcp__fixture__env', '{}', { workspace: process.cwd(), signal: new AbortController().signal })

test('secrets are sealed on disk, never shown to the page, and used opened', async (t) => {
  const { configFile, tools, manager } = await managerWith(t)
  await manager.saveConfigText(JSON.stringify({ mcpServers: { fixture: { command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: 'secret-token' } } } }))
  const onDisk = await readFile(configFile, 'utf8')
  assert.ok(!onDisk.includes('secret-token'), 'the token is not on disk as it was written')
  assert.match(onDisk, /"FIXTURE_VALUE": "starbench-sealed:/)
  const shown = (await manager.readConfigText()) ?? ''
  assert.ok(!shown.includes('secret-token') && !shown.includes('starbench-sealed'), 'the page sees neither the value nor its sealed form')
  assert.match(shown, /"FIXTURE_VALUE": "<已加密>"/)
  await manager.settled()
  assert.equal(await envOf(tools), 'secret-token')
  // Saved again as the page shows it, the value is kept, and not sealed twice.
  await manager.saveConfigText(shown)
  await manager.settled()
  assert.equal(await envOf(tools), 'secret-token')
  assert.equal(await readFile(configFile, 'utf8'), onDisk)
})

/** A token as a hand wrote it, in a way that mcp.json does not take: it is neither used nor sealed. */
const TYPED = 'typed-by-hand'

test('what is in env and headers is kept from the page however it is written, and wherever', async (t) => {
  const { configFile, manager } = await managerWith(t, { mcpServers: {} })
  const off = { command: 'node', disabled: true }
  const cases: [name: string, written: unknown, shown: unknown][] = [
    ['a value in an object, beside one in its place and some with nothing in them', { mcpServers: { a: { ...off, env: { TOKEN: { value: TYPED }, OTHER: TYPED, NONE: null, EMPTY: [] } } } }, { mcpServers: { a: { ...off, env: { TOKEN: '<已隐藏>', OTHER: '<已加密>', NONE: null, EMPTY: [] } } } }],
    ['numbers and the like', { mcpServers: { a: { ...off, env: { PIN: 271828, ON: true } } } }, { mcpServers: { a: { ...off, env: { PIN: '<已隐藏>', ON: '<已隐藏>' } } } }],
    ['a list of headers', { mcpServers: { a: { url: 'http://127.0.0.1:9/mcp', headers: { Authorization: ['Bearer', TYPED] } } } }, { mcpServers: { a: { url: 'http://127.0.0.1:9/mcp', headers: { Authorization: '<已隐藏>' } } } }],
    ['the whole field a list', { mcpServers: { a: { ...off, env: [`TOKEN=${TYPED}`] } } }, { mcpServers: { a: { ...off, env: '<已隐藏>' } } }],
    ['the whole field a text', { mcpServers: { a: { ...off, headers: `Authorization: ${TYPED}` } } }, { mcpServers: { a: { ...off, headers: '<已隐藏>' } } }],
    ['the field misspelt', { mcpServers: { a: { ...off, Env: { TOKEN: TYPED }, environment: { TOKEN: TYPED }, header: TYPED } } }, { mcpServers: { a: { ...off, Env: { TOKEN: '<已隐藏>' }, environment: { TOKEN: '<已隐藏>' }, header: '<已隐藏>' } } }],
    ['the form of another app', { servers: { a: { type: 'stdio', command: 'node', env: { TOKEN: TYPED } } }, inputs: [] }, { servers: { a: { type: 'stdio', command: 'node', env: { TOKEN: '<已隐藏>' } } }, inputs: [] }],
    ['the servers alone', { a: { ...off, env: { TOKEN: TYPED } } }, { a: { ...off, env: { TOKEN: '<已隐藏>' } } }],
    ['a list of servers', { mcpServers: [{ name: 'a', ...off, env: { TOKEN: TYPED } }] }, { mcpServers: [{ name: 'a', ...off, env: { TOKEN: '<已隐藏>' } }] }],
    ['beside the servers', { mcpServers: {}, env: { TOKEN: TYPED }, more: [{ headers: [TYPED] }] }, { mcpServers: {}, env: { TOKEN: '<已隐藏>' }, more: [{ headers: '<已隐藏>' }] }],
    // What servers are called says nothing of what is in them.
    ['servers called like the fields', { mcpServers: { env: { ...off, env: { TOKEN: TYPED } }, headers: { ...off } } }, { mcpServers: { env: { ...off, env: { TOKEN: '<已加密>' } }, headers: { ...off } } }]
  ]
  for (const [name, written, shown] of cases) {
    const text = JSON.stringify(written)
    await writeFile(configFile, text)
    const given = (await manager.readConfigText()) ?? ''
    assert.deepEqual(JSON.parse(given), shown, name)
    assert.ok(!given.includes(TYPED) && !given.includes('271828'), name)
    assert.equal(await readFile(configFile, 'utf8'), text, `${name}: the file is as it was`)
  }
  // Written twice, only the last of them is parsed; and a letter can be written by its number.
  for (const env of [`"env": {"TOKEN": "${TYPED}"}, "env": {}`, `"\\u0065nv": {"TOKEN": ["${TYPED}"]}`]) {
    await writeFile(configFile, `{"mcpServers": {"a": {"command": "node", "disabled": true, ${env}}}}`)
    const given = (await manager.readConfigText()) ?? ''
    assert.ok(!given.includes(TYPED), env)
    assert.deepEqual(Object.keys(JSON.parse(given).mcpServers.a), ['command', 'disabled', 'env'])
  }
  // Nothing of the kind in it: given as it was written.
  const plain = '{ "mcpServers": { "a": { "command": "node", "disabled": true } } }'
  await writeFile(configFile, plain)
  assert.equal(await manager.readConfigText(), plain)
})

test('nothing is saved while the text still says that something is hidden, and once it is put right it is sealed', async (t) => {
  const { configFile, manager } = await managerWith(t, { mcpServers: { a: { command: 'node', disabled: true, env: { TOKEN: { value: TYPED } } } } })
  const before = await readFile(configFile, 'utf8')
  await assert.rejects(manager.init(), /"a": "env"/)
  // Which field it is, is said; what is in it is not.
  assert.match(manager.loadError ?? '', /"a": "env"/)
  assert.ok(!(manager.loadError ?? '').includes(TYPED))
  const shown = JSON.parse((await manager.readConfigText()) ?? '')
  for (const form of HIDDEN_FORMS) {
    shown.mcpServers.a.env.TOKEN = form
    await assert.rejects(manager.saveConfigText(JSON.stringify(shown)), /^Error: “mcpServers\.a\.env\.TOKEN”还写着 <已隐藏>，没有保存。/)
  }
  await assert.rejects(manager.saveConfigText(JSON.stringify({ mcpServers: {}, servers: { b: { env: '<已隐藏>' } } })), /“servers\.b\.env”/)
  assert.equal(await readFile(configFile, 'utf8'), before)
  // Nor is it taken for a value where the text is pasted to add a server from it.
  assert.match(manager.readPasted(JSON.stringify({ mcpServers: { b: { command: 'node', env: { TOKEN: '<已隐藏>' } } } }))[0].problem ?? '', /“TOKEN”写着 <已隐藏>/)

  // Elsewhere those words are a text like any other.
  await manager.saveConfigText(JSON.stringify({ mcpServers: { a: { command: 'node', args: ['<已隐藏>'], disabled: true, env: { TOKEN: TYPED } } } }))
  assert.equal(manager.loadError, undefined)
  const onDisk = await readFile(configFile, 'utf8')
  assert.ok(!onDisk.includes(TYPED) && onDisk.includes('starbench-sealed:'))
  assert.equal(JSON.parse((await manager.readConfigText()) ?? '').mcpServers.a.env.TOKEN, '<已加密>')
})

test('a token written into mcp.json by hand is sealed when the app starts', async (t) => {
  const { configFile, tools, manager } = await managerWith(t, { mcpServers: { fixture: { command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: 'by-hand' } } } })
  await manager.init()
  await manager.settled()
  const onDisk = await readFile(configFile, 'utf8')
  assert.ok(!onDisk.includes('by-hand'), 'sealed on disk')
  assert.equal(await envOf(tools), 'by-hand')
})

test('a secret sealed on another computer stops only its own server, and says what to do', async (t) => {
  const foreign = 'starbench-sealed:' + Buffer.from('not-ours').toString('base64')
  const { manager } = await managerWith(t, {
    mcpServers: {
      foreign: { command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: foreign } },
      fine: { command: process.execPath, args: [fixture], env: { FIXTURE_VALUE: 'plain' } }
    }
  })
  await manager.init()
  await manager.settled()
  const status = Object.fromEntries(manager.status().map((s) => [s.name, s]))
  assert.equal(status.foreign.state, 'error')
  assert.match(status.foreign.error ?? '', /Enter it again/)
  assert.equal(status.fine.state, 'connected')
  // The page shows the placeholder for it too, and the form replaces it with a value typed anew.
  const read = await manager.readConfigText()
  assert.ok(read !== null && !read.includes(foreign))
  await manager.saveServer('foreign', { name: 'foreign', command: process.execPath, args: [fixture], secrets: [{ key: 'FIXTURE_VALUE', value: 'typed-again' }] })
  await manager.settled()
  assert.equal(Object.fromEntries(manager.status().map((s) => [s.name, s])).foreign.state, 'connected')
})
