import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { TestContext } from 'node:test'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { MAX_RECOVERY_BYTES, WorkspaceWrites, useWorkspaceWrites } from '../src/main/workspace-write.ts'
import { hold } from './hold.ts'
import { clear } from './links.ts'
import { tempFolder } from './temp-folders.ts'

async function fixture(t: TestContext) {
  const root = await fs.realpath(await tempFolder('starbench-write-'))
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

test('a write hands back what it wrote over, as it was at that moment', async t => {
  const { file, folder, store } = await fixture(t)
  const over = async (name: string, text: string, most?: number, first = async (): Promise<void> => {}): Promise<string | null | undefined> => {
    let checks = 0
    const bytes = await store.write(name, text, async () => {
      if (++checks === 1) await first()
      return name
    }, undefined, most)
    assert.equal(await fs.readFile(name, 'utf8'), text)
    return bytes && bytes.toString('utf8')
  }
  assert.equal(await over(file, 'second', 100), 'old contents')
  // Changed after whoever writes had looked at it, and before it is written over: what is gone is what was there last.
  assert.equal(await over(file, 'third', 100, async () => fs.writeFile(file, 'by somebody else')), 'by somebody else')
  // Nothing of a file that was not there, and nothing where it was not asked for, or is more than was asked for.
  assert.equal(await over(path.join(folder, 'new.txt'), 'new', 100), null)
  assert.equal(await over(file, 'fourth'), undefined)
  assert.equal(await over(file, 'fifth', 5), undefined)
  assert.equal(await over(file, '', 5), 'fifth')
  assert.equal(await over(file, 'x', 0), '')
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

// The copy that is kept before a file is written over is a whole copy, in the app's data folder.
test('a file too large to keep a copy of is not written over, and no copy is begun', async t => {
  const { file, call, store } = await fixture(t)
  // As large as it says, and written nowhere: the system only moves the end of the file.
  await fs.truncate(file, MAX_RECOVERY_BYTES + 1)
  const began = Date.now()
  // The model is told why, as the answer of the tool.
  assert.match(await call('write_file', { path: 'file.txt', content: 'short' }), /^Error: The file is 256 MB, and was not changed\..*none is kept of a file larger than 256 MB/s)
  await assert.rejects(store.write(file, 'short', async () => file), /was not changed/)
  assert.ok(Date.now() - began < 20_000, 'refused by its size, and not after copying it')
  assert.equal((await fs.stat(file)).size, MAX_RECOVERY_BYTES + 1)
  // Nothing was made for it: neither the folder of the copies nor a record in it.
  assert.deepEqual(await fs.readdir(store.folder).catch((err: NodeJS.ErrnoException) => err.code), 'ENOENT')
  // At the limit itself it is one that is copied.
  const small = new WorkspaceWrites(store.folder, () => {}, { maxBytes: 12 })
  await fs.writeFile(file, 'old contents')
  await small.write(file, 'new', async () => file)
  assert.equal(await fs.readFile(file, 'utf8'), 'new')
  await fs.writeFile(file, 'old contents!')
  await assert.rejects(small.write(file, 'new', async () => file), /was not changed/)
  assert.equal(await fs.readFile(file, 'utf8'), 'old contents!')
  assert.deepEqual(await fs.readdir(store.folder), [])
})

test('a file is not written over where its copy would not fit the disk of the app\'s data', async t => {
  const { root, file } = await fixture(t)
  const asked: string[] = []
  let free: bigint | null = 100n
  const folder = path.join(root, 'recovery')
  const tight = new WorkspaceWrites(folder, () => {}, { reserveBytes: 1000, free: async (where) => (asked.push(where), free) })
  await assert.rejects(tight.write(file, 'new', async () => file), /was not changed.*only 0\.0 MB free/s)
  assert.equal(await fs.readFile(file, 'utf8'), 'old contents')
  assert.deepEqual(asked, [folder], 'asked of the folder the copies are kept in')
  assert.deepEqual(await fs.readdir(folder).catch((err: NodeJS.ErrnoException) => err.code), 'ENOENT')
  // Room for the copy and what is to stay free beside it: written.
  free = BigInt('old contents'.length + 1000)
  await tight.write(file, 'new', async () => file)
  assert.equal(await fs.readFile(file, 'utf8'), 'new')
  // One byte less: not written.
  free = BigInt('new'.length + 999)
  await assert.rejects(tight.write(file, 'newer', async () => file), /was not changed/)
  // Where the system does not say, the write is made as before.
  free = null
  await tight.write(file, 'newest', async () => file)
  assert.equal(await fs.readFile(file, 'utf8'), 'newest')
  // A file that is new has no copy to make room for.
  free = 0n
  const fresh = path.join(path.dirname(file), 'fresh.txt')
  await tight.write(fresh, 'made', async () => fresh)
  assert.equal(await fs.readFile(fresh, 'utf8'), 'made')
})

test('how much is free is told of the real disk, also before the folder of the copies is there', async t => {
  const { root, file } = await fixture(t)
  // With the real look at the disk, and a folder that does not exist yet: an ordinary write goes through.
  const real = new WorkspaceWrites(path.join(root, 'not', 'made-yet'), () => {})
  await assert.rejects(fs.stat(path.join(root, 'not')), { code: 'ENOENT' })
  await real.write(file, 'written', async () => file)
  assert.equal(await fs.readFile(file, 'utf8'), 'written')
  // And it is a number that counts: no disk has this much to spare.
  const greedy = new WorkspaceWrites(path.join(root, 'not', 'made-either'), () => {}, { reserveBytes: Number.MAX_SAFE_INTEGER })
  await assert.rejects(greedy.write(file, 'refused', async () => file), /The file was not changed\..*has only [\d.]+ MB free/s)
  assert.equal(await fs.readFile(file, 'utf8'), 'written')
  await assert.rejects(fs.stat(path.join(root, 'not', 'made-either')), { code: 'ENOENT' })
})

test('the copy is as large as the file was when room was found for it, also where the file has grown since', async t => {
  const { root, file } = await fixture(t)
  const folder = path.join(root, 'recovery')
  let grown = false
  // The look at the free room is the last thing before the copy: the file grows just then.
  const store = new WorkspaceWrites(folder, () => {}, {
    free: async () => {
      await fs.appendFile(file, ' and a great deal more')
      grown = true
      return null
    }
  })
  let copied = -1
  const open = fs.open
  t.mock.method(fs, 'open', async (...args: Parameters<typeof fs.open>) => {
    const handle = await open(...args)
    if (String(args[0]).endsWith('original')) {
      const close = handle.close.bind(handle)
      t.mock.method(handle, 'close', async () => {
        copied = (await handle.stat()).size
        return close()
      })
    }
    return handle
  })
  await assert.rejects(store.write(file, 'new', async () => file), /changed while the write was being prepared/)
  assert.ok(grown)
  assert.equal(copied, 'old contents'.length, 'what was copied is what was looked at')
  assert.equal(await fs.readFile(file, 'utf8'), 'old contents and a great deal more', 'and the file that changed is left as it is')
  assert.deepEqual(await fs.readdir(folder), [])
})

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
