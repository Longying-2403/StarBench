import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { MemoryService } from '../src/main/memory.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import type { MemoryCommand, MemoryEvent } from '../src/shared/memory.ts'
import { tempFolder } from './temp-folders.ts'

async function notes(t: TestContext, { command = 'memory-edit' as MemoryCommand | null, now = (): number => 1000 } = {}) {
  const dir = await tempFolder('starbench-notes-', t)
  const changes: string[] = []
  const memory = new MemoryService({
    dir, windows: false, now,
    emit(e: MemoryEvent) { if (e.type === 'notice') changes.push(e.change.id) }
  })
  const turn = { workspace: dir, session: 'test', provider: { id: 'mock', local: true }, model: 'fake', ...(command ? { command } : {}) }
  const { tools } = await memory.forTurn(turn, new ToolRegistry())
  const remember = (text: string, scope: string, replaces?: string) =>
    tools.execute('remember', JSON.stringify({ text, kind: 'project', scope, replaces }), { workspace: dir, signal: new AbortController().signal })
  const id = /#(\w+)/.exec(await remember('original', 'workspace'))![1]
  const [workspaceDir] = await fs.readdir(path.join(dir, 'workspaces'))
  return { dir, memory, changes, remember, id, source: path.join(dir, 'workspaces', workspaceDir, `${id}.md`), target: path.join(dir, 'global', `${id}.md`) }
}

const diskError = () => Object.assign(new Error('injected storage failure'), { code: 'EIO' })

for (const author of ['page', 'model']) {
  test(`${author} move keeps the source on failed creation or cleanup and can be retried`, async (t) => {
    const { dir, memory, remember, id, source, target } = await notes(t)
    const original = await fs.readFile(source)
    const move = async (): Promise<string> => author === 'model' ? remember('moved', 'global', id) :
      memory.save({ id, from: { scope: 'workspace', workspace: dir }, scope: 'global', kind: 'project', text: 'moved' }).then(() => 'moved', (err: Error) => err.message)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, 'occupied by a different file')
    assert.match(await move(), author === 'model' ? /same name already exists at the destination/ : /要移过去的地方已经有一个同名的文件，这次没有移动。请在记忆页看一下全局和工作区两边的记忆，处理掉重名的再试。/)
    assert.equal(await fs.readFile(target, 'utf8'), 'occupied by a different file')
    assert.deepEqual(await fs.readFile(source), original)
    await fs.unlink(target)
    const link = fs.link.bind(fs)
    const creation = t.mock.method(fs, 'link', (a: string, b: string) => b === target ? Promise.reject(diskError()) : link(a, b))
    const open = fs.open.bind(fs)
    const exclusive = t.mock.method(fs, 'open', (...args: Parameters<typeof open>) =>
      args[0] === target && args[1] === 'wx' ? Promise.reject(diskError()) : open(...args))
    assert.match(await move(), /injected storage failure/)
    assert.deepEqual(await fs.readFile(source), original)
    creation.mock.restore()
    exclusive.mock.restore()
    const rm = fs.rm.bind(fs)
    let holdTarget = false
    const cleanup = t.mock.method(fs, 'rm', (file: string, options: Parameters<typeof fs.rm>[1]) =>
      file === source || (holdTarget && file === target) ? Promise.reject(diskError()) : rm(file, options))
    assert.match(await move(), /injected storage failure/)
    await assert.rejects(fs.stat(target), { code: 'ENOENT' })
    assert.deepEqual(await fs.readFile(source), original)
    holdTarget = true
    assert.match(await move(), /injected storage failure/)
    assert.deepEqual(await fs.readFile(source), original)
    assert.match(await fs.readFile(target, 'utf8'), /moved/)
    cleanup.mock.restore()
    assert.match(await move(), /moved|Updated note/)
    assert.match(await fs.readFile(target, 'utf8'), /moved/)
    await assert.rejects(fs.stat(source), { code: 'ENOENT' })
  })

  test(`${author} move reports a concurrent source change in the recipient's language`, async (t) => {
    const { dir, memory, remember, id, source, target } = await notes(t)
    const updated = (await fs.readFile(source, 'utf8')).replace('original', 'edited by the person')
    const link = fs.link.bind(fs)
    t.mock.method(fs, 'link', async (from: string, to: string) => {
      await link(from, to)
      if (to === target) await fs.writeFile(source, updated)
    })
    if (author === 'model') {
      assert.match(await remember('moved', 'global', id), /source note has changed/)
    } else {
      await assert.rejects(memory.save({ id, from: { scope: 'workspace', workspace: dir }, scope: 'global', kind: 'project', text: 'moved' }), /这条记忆刚才又被改过，这次没有移动。请看过现在的内容再试。/)
    }
    assert.equal(await fs.readFile(source, 'utf8'), updated)
    await assert.rejects(fs.stat(target), { code: 'ENOENT' })
  })
}

test('an unsupported hard link falls back to exclusive creation, including when the destination appears meanwhile', async (t) => {
  const { remember, id, source, target } = await notes(t)
  const original = await fs.readFile(source)
  let occupied = true
  const link = fs.link.bind(fs)
  t.mock.method(fs, 'link', async (from: string, to: string) => {
    if (to !== target) return link(from, to)
    if (occupied) await fs.writeFile(target, 'written by another operation', { flag: 'wx' })
    // libuv on Windows maps ERROR_INVALID_FUNCTION to EISDIR.
    throw Object.assign(new Error('hard links unavailable'), { code: 'EISDIR' })
  })
  assert.match(await remember('moved', 'global', id), /same name already exists at the destination/)
  assert.equal(await fs.readFile(target, 'utf8'), 'written by another operation')
  assert.deepEqual(await fs.readFile(source), original)
  await fs.unlink(target)
  occupied = false
  assert.match(await remember('moved', 'global', id), /Updated note/)
  assert.match(await fs.readFile(target, 'utf8'), /moved/)
  await assert.rejects(fs.stat(source), { code: 'ENOENT' })
})

test('a failed same-path undo keeps its current version and the undo record', async (t) => {
  const { memory, changes, remember, id, source } = await notes(t)
  assert.match(await remember('current', 'workspace', id), /Updated note/)
  const key = changes.at(-1)!
  const rename = fs.rename.bind(fs)
  const failure = t.mock.method(fs, 'rename', (a: string, b: string) => b === source ? Promise.reject(diskError()) : rename(a, b))
  await assert.rejects(memory.undo(key), /injected storage failure/)
  assert.match(await fs.readFile(source, 'utf8'), /current/)
  failure.mock.restore()
  assert.equal(await memory.undo(key), true)
  assert.match(await fs.readFile(source, 'utf8'), /original/)
  assert.equal(await memory.undo(key), false)
})

test('cross-scope undo keeps both an occupied destination and the version being undone', async (t) => {
  const { memory, changes, remember, id, source, target } = await notes(t)
  assert.match(await remember('moved', 'global', id), /Updated note/)
  const key = changes.at(-1)!
  await fs.writeFile(source, 'separate file')
  await assert.rejects(memory.undo(key), /要移过去的地方已经有一个同名的文件，这次没有移动。请在记忆页看一下全局和工作区两边的记忆，处理掉重名的再试。/)
  assert.equal(await fs.readFile(source, 'utf8'), 'separate file')
  assert.match(await fs.readFile(target, 'utf8'), /moved/)
  await fs.unlink(source)
  assert.equal(await memory.undo(key), true)
  assert.match(await fs.readFile(source, 'utf8'), /original/)
  await assert.rejects(fs.stat(target), { code: 'ENOENT' })
})

test('confirming a global note still lets the person undo the original model save', async (t) => {
  const { memory, changes, dir, remember } = await notes(t, { command: null })
  assert.match(await remember('global note', 'global'), /Saved as note/)
  const save = changes.at(-1)!
  const [pending] = (await memory.list(dir, null)).global
  assert.equal(pending.pending, true)
  assert.equal(pending.origin, dir)

  const confirmed = await memory.confirm(pending.id)
  assert.equal(confirmed.pending, undefined)
  assert.equal(confirmed.origin, undefined)
  assert.equal(confirmed.updated, pending.updated)
  assert.equal(await memory.undo(save), true)
  assert.deepEqual(await fs.readdir(path.join(dir, 'global')), [])
  assert.equal(await memory.undo(save), false)
})

test('undoing a confirmed model edit restores the previous global note', async (t) => {
  let clock = 1000
  const { memory, changes, dir, remember } = await notes(t, { now: () => clock })
  assert.match(await remember('original global note', 'global'), /Saved as note/)
  const save = changes.at(-1)!
  const [original] = (await memory.list(dir, null)).global
  assert.equal(original.pending, undefined)
  assert.equal(original.origin, undefined)

  clock = 2000
  const turn = { workspace: dir, session: 'later', provider: { id: 'mock', local: true }, model: 'editor' }
  const { tools } = await memory.forTurn(turn, new ToolRegistry())
  const edit = { replaces: original.id, scope: 'global', text: 'revised note', details: 'new details', kind: 'reference' }
  assert.match(await tools.execute('remember', JSON.stringify(edit), { workspace: dir, signal: new AbortController().signal }), /Updated note/)
  const update = changes.at(-1)!
  const [pending] = (await memory.list(dir, null)).global
  assert.equal(pending.pending, true)
  assert.equal(pending.origin, dir)
  clock = 3000
  const confirmed = await memory.confirm(original.id)
  assert.equal(confirmed.pending, undefined)
  assert.equal(confirmed.text, edit.text)

  clock = 4000
  assert.equal(await memory.undo(update), true)
  assert.deepEqual((await memory.list(dir, null)).global, [{ ...original, byUser: clock }])
  assert.equal(await memory.undo(save), true)
  assert.deepEqual((await memory.list(dir, null)).global, [])
})

test('undo of a confirmed note still checks its contents and update time', async (t) => {
  let clock = 1000
  const { memory, changes, remember, id, source, target } = await notes(t, { command: null, now: () => clock })
  assert.match(await remember('moved note', 'global', id), /Updated note/)
  const move = changes.at(-1)!
  const confirmed = await memory.confirm(id)
  const edit = { id, scope: 'global', kind: 'project' } as const

  const revised = await memory.save({ ...edit, text: 'later edit' })
  assert.equal(revised.updated, confirmed.updated)
  assert.equal(await memory.undo(move), false)
  assert.match(await fs.readFile(target, 'utf8'), /later edit/)

  clock += 1
  const retouched = await memory.save({ ...edit, text: confirmed.text })
  assert.equal(retouched.updated, confirmed.updated + 1)
  assert.equal(await memory.undo(move), false)
  assert.match(await fs.readFile(target, 'utf8'), /moved note/)
  await assert.rejects(fs.stat(source), { code: 'ENOENT' })
})
