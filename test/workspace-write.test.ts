import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { WorkspaceWrites, useWorkspaceWrites } from '../src/main/workspace-write.ts'
import { hold } from './hold.ts'
import { clear } from './links.ts'

async function fixture(t: TestContext) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'sb-write-')))
  t.after(() => clear(root))
  const folder = path.join(root, 'files')
  await fs.mkdir(folder)
  let notices = 0
  const store = new WorkspaceWrites(path.join(root, 'recovery'), () => { notices++ })
  useWorkspaceWrites(store)
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const call = (name: string, args: object) => tools.execute(name, JSON.stringify(args), { workspace: folder, signal: new AbortController().signal })
  const file = path.join(folder, 'file.txt')
  await fs.writeFile(file, 'old contents')
  return { root, folder, file, call, store, notices: () => notices }
}

test('write and edit preserve the file shared by hard links, access mode and alternate streams', async t => {
  const { file, folder, call, store } = await fixture(t)
  const alias = path.join(folder, 'alias')
  await fs.link(file, alias)
  if (process.platform === 'win32') await fs.writeFile(file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3')
  else await fs.chmod(file, 0o640)
  const before = await fs.stat(file, { bigint: true })
  assert.match(await call('write_file', { path: 'alias', content: 'updated' }), /^Wrote/)
  assert.match(await call('edit_file', { path: 'file.txt', old_string: 'dated', new_string: '!' }), /^Replaced/)
  assert.equal(await fs.readFile(alias, 'utf8'), 'up!')
  const after = await fs.stat(file, { bigint: true })
  assert.deepEqual([after.dev, after.ino, after.mode, after.nlink], [before.dev, before.ino, before.mode, before.nlink])
  if (process.platform === 'win32') assert.equal(await fs.readFile(file + ':Zone.Identifier', 'utf8'), '[ZoneTransfer]\r\nZoneId=3')
  assert.deepEqual(await fs.readdir(store.folder), [])
})

test('new files in a linked folder use the checked location, and an intervening file wins', async t => {
  const { folder, call, store, file } = await fixture(t)
  const sub = path.join(folder, 'sub')
  await fs.mkdir(sub)
  await fs.symlink(sub, path.join(folder, 'via'), process.platform === 'win32' ? 'junction' : 'dir')
  assert.match(await call('write_file', { path: 'via/new.txt', content: 'complete' }), /^Wrote/)
  assert.equal(await fs.readFile(path.join(sub, 'new.txt'), 'utf8'), 'complete')
  const fresh = path.join(folder, 'raced')
  let checks = 0
  await assert.rejects(store.write(fresh, 'discard', async () => {
    if (++checks === 2) await fs.link(file, fresh)
    return fresh
  }), { code: 'EEXIST' })
  assert.equal(await fs.readFile(file, 'utf8'), 'old contents')
  assert.deepEqual(await fs.readdir(store.folder), [])
})

test('read-only and exclusively held files keep their contents', { skip: process.platform !== 'win32' }, async t => {
  const { file, call } = await fixture(t)
  await fs.chmod(file, 0o444)
  try { assert.match(await call('write_file', { path: 'file.txt', content: 'changed' }), /^Error:/) }
  finally { await fs.chmod(file, 0o666) }
  const release = hold(file)
  try { assert.match(await call('write_file', { path: 'file.txt', content: 'changed' }), /^Error:/) }
  finally { release() }
  assert.equal(await fs.readFile(file, 'utf8'), 'old contents')
})

for (const canRestore of [true, false]) {
  test('partial write ' + (canRestore ? 'restores the same inode' : 'keeps a complete copy across restart'), async t => {
    const { file, folder, store, notices } = await fixture(t)
    const alias = path.join(folder, 'alias')
    await fs.link(file, alias)
    const open = fs.open
    t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
      const handle = await open(...args)
      if (args[0] === file && args[1] === 'r+') {
        t.mock.method(handle, 'writeFile', async () => {
          await handle.write(Buffer.from('par'), 0, 3, 0)
          if (!canRestore) t.mock.method(handle, 'write', async () => { throw new Error('disk still full') })
          throw new Error('disk full')
        })
      }
      return handle
    })
    await assert.rejects(store.write(file, 'replacement', async () => file), canRestore ? /disk full/ : /recovery copy/)
    const restarted = new WorkspaceWrites(store.folder)
    assert.equal(await restarted.hasRecovery(), !canRestore)
    assert.equal(notices(), canRestore ? 0 : 1)
    if (canRestore) {
      assert.equal(await fs.readFile(alias, 'utf8'), 'old contents')
      assert.deepEqual(await fs.readdir(store.folder), [])
    } else {
      const [record] = await fs.readdir(store.folder)
      assert.equal(await fs.readFile(path.join(store.folder, record, 'original'), 'utf8'), 'old contents')
      assert.equal(await fs.readFile(path.join(store.folder, record, 'destination.txt'), 'utf8'), file)
    }
  })
}

for (const existing of [true, false]) {
  test('a stopped writer leaves a complete recovery copy for ' + (existing ? 'an existing file' : 'a new file'), async t => {
    const { file: original, folder, store } = await fixture(t)
    const file = existing ? original : path.join(folder, 'new.txt')
    const moduleUrl = new URL('../src/main/workspace-write.ts', import.meta.url).href
    // Terminate only the child writing this fixture, after its first bytes reach the file.
    const child = [
      "import fs from 'node:fs/promises'",
      "const [moduleUrl, root, file, existed] = process.argv.slice(1)",
      "const { WorkspaceWrites } = await import(moduleUrl)",
      "const open = fs.open",
      "fs.open = async (...args) => {",
      "  const handle = await open(...args)",
      "  if (args[0] === file) {",
      "    const originalWrite = handle.write.bind(handle)",
      "    handle[existed === 'true' ? 'writeFile' : 'write'] = async () => {",
      "      await originalWrite(Buffer.from('part'), 0, 4, 0)",
      "      await handle.sync()",
      "      process.exit(23)",
      "    }",
      "  }",
      "  return handle",
      "}",
      "await new WorkspaceWrites(root).write(file, 'complete intended contents', async () => file)"
    ].join('\n')
    await assert.rejects(promisify(execFile)(process.execPath, ['--input-type=module', '-e', child, moduleUrl, store.folder, file, String(existing)],
      { windowsHide: true }), { code: 23 })
    assert.match(await fs.readFile(file, 'utf8'), /^part/)
    assert.equal(await new WorkspaceWrites(store.folder).hasRecovery(), true)
    const [record] = await fs.readdir(store.folder)
    assert.equal(await fs.readFile(path.join(store.folder, record, existing ? 'original' : 'new-content'), 'utf8'),
      existing ? 'old contents' : 'complete intended contents')
  })
}

test('a busy recovery directory is logged after a successful write and cleaned at a later startup', async t => {
  const { call, file, store, notices } = await fixture(t)
  const busy = Object.assign(new Error('recovery directory is busy'), { code: 'EBUSY' })
  const warnings = t.mock.method(console, 'warn', (..._args: unknown[]) => {})
  const remove = fs.rmdir
  let held = true
  t.mock.method(fs, 'rmdir', async (dir: string) => {
    if (held && path.dirname(dir) === store.folder) throw busy
    return remove(dir)
  })
  assert.match(await call('edit_file', { path: 'file.txt', old_string: 'old', new_string: 'saved' }), /^Replaced/)
  assert.equal(await fs.readFile(file, 'utf8'), 'saved contents')
  assert.equal(notices(), 0)
  assert.ok(warnings.mock.calls.some(({ arguments: args }) => args.includes(busy)))
  const [left] = await fs.readdir(store.folder)
  assert.deepEqual(await fs.readdir(path.join(store.folder, left)), [])
  const restart = new WorkspaceWrites(store.folder)
  assert.equal(await restart.hasRecovery(), false)
  held = false
  assert.equal(await restart.hasRecovery(), false)
  assert.deepEqual(await fs.readdir(store.folder), [])
})

for (const part of ['target', 'backup'] as const) {
  test('closing the ' + part + ' preserves the correct write outcome', async t => {
    const { file, store, notices } = await fixture(t)
    const open = fs.open
    const closeError = new Error('fixture close failure')
    const warnings = t.mock.method(console, 'warn', (..._args: unknown[]) => {})
    t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
      const handle = await open(...args)
      const selected = part === 'target' ? args[0] === file && args[1] === 'r+' :
        typeof args[0] === 'string' && path.dirname(path.dirname(args[0])) === store.folder && path.basename(args[0]) === 'original'
      if (selected) {
        const close = handle.close.bind(handle)
        t.mock.method(handle, 'close', async () => { await close(); throw closeError })
      }
      return handle
    })
    const written = store.write(file, 'saved', async () => file)
    if (part === 'target') {
      await assert.rejects(written, err => err === closeError)
      assert.equal(notices(), 1)
      assert.equal(await store.hasRecovery(), true)
      const [record] = await fs.readdir(store.folder)
      assert.equal(await fs.readFile(path.join(store.folder, record, 'original'), 'utf8'), 'old contents')
    } else {
      await written
      assert.equal(notices(), 0)
      assert.ok(warnings.mock.calls.some(({ arguments: args }) => args.includes(closeError)))
      assert.deepEqual(await fs.readdir(store.folder), [])
    }
    assert.equal(await fs.readFile(file, 'utf8'), 'saved')
  })
}
