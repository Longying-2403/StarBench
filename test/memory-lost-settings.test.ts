import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { MemoryService } from '../src/main/memory.ts'
import { ToolRegistry } from '../src/main/tools.ts'

for (const scope of ['global', 'workspace'] as const) {
  test('first use records settings and loss of them with ' + scope + ' notes closes access', async t => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sb-settings-'))
    t.after(() => fs.rm(dir, { recursive: true, force: true }))
    const make = () => new MemoryService({ dir, windows: false, emit() {} })
    const file = path.join(dir, 'settings.json')
    const first = make()
    await first.init()
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).enabled, true)
    assert.equal(first.modeOf('first'), 'rw')
    await first.save({ scope, workspace: dir, kind: 'user', text: 'a saved preference' })
    await first.setProviderMode('private', 'off')
    await fs.unlink(file)
    const next = make()
    await next.init()
    assert.equal((await next.state()).enabled, false)
    for (const local of [true, false]) {
      const provider = { id: local ? 'private' : 'new', local }
      const tools = new ToolRegistry()
      const prepared = await next.forRequest({ session: 'one', workspace: dir, model: 'test', provider }, tools)
      assert.deepEqual(prepared, { tools, memoryHistory: 'off' })
    }
    await next.setEnabled(true)
    assert.equal(next.modeOf('new'), 'off')
    await next.setProviderMode('new', 'rw')
    const again = make()
    await again.init()
    assert.equal(again.modeOf('new'), 'rw')
    assert.equal(again.modeOf('private'), 'off')
  })
}

test('empty note directories still use first-run defaults and a concurrently restored settings file wins', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sb-initial-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  await fs.mkdir(path.join(dir, 'global'))
  const file = path.join(dir, 'settings.json')
  const make = () => new MemoryService({ dir, windows: false, emit() {} })
  assert.equal((await make().state()).enabled, true)
  await fs.unlink(file)
  const link = fs.link
  t.mock.method(fs, 'link', async (source: string, dest: string) => {
    if (dest === file) await fs.writeFile(file, JSON.stringify({ enabled: false, providers: { legacy: 'off' } }), { flag: 'wx' })
    return link(source, dest)
  })
  const memory = make()
  const state = await memory.state()
  assert.equal(state.enabled, false)
  assert.equal(memory.historySetting('legacy'), 'off')
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { enabled: false, providers: { legacy: 'off' } })
})
