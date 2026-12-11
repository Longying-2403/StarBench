// What git for Windows does not find in a folder is found (missed-files.ts), and nothing else. It
// is tried with real folders, all in one of the test's own. What git makes of them, and what is
// asked about before a worktree is deleted, is tried in test/worktrees-missed.test.ts.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { GitRefused } from '../src/main/git.ts'
import { missedFiles } from '../src/main/missed-files.ts'
import { hold } from './hold.ts'
import { clear, dropLink, linkKinds } from './links.ts'
import { UNREADABLE, putNamed, withHalf } from './odd-names.ts'
import { listen } from './pipe.ts'

const windows = process.platform === 'win32'
const none: ReadonlySet<string> = new Set()

/** A folder for a test, and what makes a file in it. */
async function scratch(t: TestContext): Promise<{ root: string; folder: string; put(...names: (string | Buffer)[]): Promise<void>; missed(passed?: ReadonlySet<string>): Promise<string[]> }> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench missed ')))
  t.after(() => clear(root))
  const folder = path.join(root, 'folder')
  await fs.mkdir(folder)
  return { root, folder, put: (...names) => putNamed(folder, ...names), missed: (passed = none) => missedFiles(folder, passed, 100) }
}

/** Whether a system lets a name be called so. */
const lets = (putting: Promise<void>): Promise<boolean> => putting.then(() => true, () => false)

test('what has an ordinary name is found by git, and is not told', async (t) => {
  const { folder, put, missed } = await scratch(t)
  for (const name of ['a.txt', '.git', '.hidden', '.env.local', 'no end', '带 空格 的 名字', 'a.b.c', UNREADABLE]) await put(name)
  for (const name of ['dir', 'a.dir', '..a', ' a', `in ${UNREADABLE}`]) await put(name, 'deep', 'a.txt')
  await fs.mkdir(path.join(folder, 'empty', 'too'), { recursive: true })
  assert.deepEqual(await missed(), [])
})

test('files are told in a folder whose name ends with a dot or a blank, or has half a character in it, and by such names', { skip: windows ? false : 'Windows only' }, async (t) => {
  const { root, folder, put, missed } = await scratch(t)
  const outside = path.join(root, 'outside')
  await fs.mkdir(outside)
  await fs.writeFile(path.join(outside, 'mine.txt'), 'x')
  for (const name of ['dot.', 'dots..', 'blank ', 'both. ']) await put(name, 'deep', 'a.txt')
  await put('in', 'dot.', 'b.txt')
  // One without a file in it holds nothing.
  await fs.mkdir(path.join(folder, 'none.', 'either'), { recursive: true })
  const told = ['blank /deep/a.txt', 'both. /deep/a.txt', 'dot./deep/a.txt', 'dots../deep/a.txt', 'in/dot./b.txt']
  // Half a character is told as git reads it. Beside it can be something by just that name.
  if (await lets(put(withHalf('half'), 'c.txt'))) {
    for (const name of [`half${UNREADABLE}`, 'half']) await put(name, 'c.txt')
    await put(Buffer.concat([withHalf(''), withHalf('')]), 'deep', 'd.txt')
    await put('in', withHalf('half', '.txt'))
    await put('in', `half${UNREADABLE}.txt`)
    told.push(`half${UNREADABLE}/c.txt`, `in/half${UNREADABLE}.txt`, `${UNREADABLE}${UNREADABLE}/deep/d.txt`)
  }
  assert.deepEqual(await missed(), told.sort())

  // A link counts there as well, and by such a name. None is gone into, and elsewhere none is told.
  for (const [kind, link] of await linkKinds(root)) {
    // Those by the volume are made by a program that does not find such a folder.
    if (kind === 'a junction by the volume') continue
    const links = ['dot./linked', 'in/linked', 'linked.']
    for (const name of links) await link(outside, path.join(folder, ...name.split('/')))
    assert.deepEqual(await missed(), [...told, 'dot./linked'].sort(), kind)
    for (const name of links) await dropLink(path.join(folder, ...name.split('/')))
  }
})

test('a folder that is passed over is so only where git gets there, and by the bytes of its name', { skip: windows ? false : 'Windows only' }, async (t) => {
  const { put, missed } = await scratch(t)
  await put('cache', 'dot.', 'a.txt')
  await put('in', 'cache', 'dot.', 'a.txt')
  await put('dot.', 'cache', 'a.txt')
  await put('带', 'dot.', 'a.txt')
  const all = ['cache/dot./a.txt', 'dot./cache/a.txt', 'in/cache/dot./a.txt', '带/dot./a.txt']
  assert.deepEqual(await missed(), all.sort())
  const passed = new Set(['cache', 'in/cache', 'dot./cache', Buffer.from('带').toString('latin1'), 'i', 'in/'])
  assert.deepEqual(await missed(passed), ['dot./cache/a.txt'])
  // A name that ends so can be ignored itself, but nothing says what it is that git takes for it.
  assert.deepEqual(await missed(new Set([...passed, 'dot.'])), ['dot./cache/a.txt'])
})

test('what is called .git further down is told, and not gone into, and neither is one of those in what is passed over', async (t) => {
  const { folder, put, missed } = await scratch(t)
  await put('.git', 'mine.txt').catch(() => {})
  await fs.rm(path.join(folder, '.git'), { recursive: true, force: true })
  for (const names of [['.git'], ['known', '.git', 'mine.txt'], ['file', '.GIT'], ['new', 'deep', '.Git', 'config'], ['ignored', '.git', 'config'], ['.github', 'x.git']]) await put(...names)
  assert.deepEqual(await missed(new Set(['ignored'])), ['file/.GIT', 'known/.git', 'new/deep/.Git'])
})

test('a folder that cannot be read is told, and one that is gone by then is not', async (t) => {
  const { folder, put, missed } = await scratch(t)
  for (const name of ['closed', 'gone', 'open']) await put('in', name, 'a.txt')
  const { readdir } = fs
  let code = 'EPERM'
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const name = path.basename(String(args[0]))
    if (name === 'closed' || name === 'gone') throw Object.assign(new Error(name), { code: name === 'gone' ? 'ENOENT' : code })
    return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
  })
  for (code of ['EPERM', 'EACCES', 'EIO']) assert.deepEqual(await missed(), ['in/closed'], code)
  t.mock.restoreAll()
  t.mock.method(fs, 'readdir', async () => Promise.reject(Object.assign(new Error('closed'), { code: 'EPERM' })))
  assert.deepEqual(await missed(), ['.'])
  t.mock.restoreAll()
  assert.deepEqual(await missed(), [])
  assert.deepEqual(await fs.readdir(folder), ['in'])
})

test('what is told as a link is gone into where it is none, such as a folder kept in the cloud', { skip: windows ? false : 'Windows only' }, async (t) => {
  const { root, folder, put, missed } = await scratch(t)
  await put('cloud', 'dot.', 'a.txt')
  await put('cloud', 'b.txt')
  const { readdir } = fs
  const asLinks = async (...args: unknown[]): Promise<unknown> => {
    const found = (await (readdir as (...all: unknown[]) => Promise<unknown>)(...args)) as { isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean }[]
    for (const entry of found) Object.assign(entry, { isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false })
    return found
  }
  t.mock.method(fs, 'readdir', asLinks)
  assert.deepEqual(await missed(), ['cloud/dot./a.txt'])
  t.mock.restoreAll()
  // Node takes some links for what they lead to. They are told as links by the folder that they lie in.
  const link = (await linkKinds(root)).find(([kind]) => kind === 'a junction by the volume')?.[1]
  if (!link) return
  await fs.mkdir(path.join(root, 'outside', 'dot.'), { recursive: true })
  await fs.writeFile(path.join(root, 'outside', 'dot.', 'mine.txt'), 'x')
  const entered: string[] = []
  for (const target of ['outside', 'nothing']) {
    await link(path.join(root, target), path.join(folder, 'linked'))
    t.mock.method(fs, 'readdir', async (...args: unknown[]) => (entered.push(path.basename(String(args[0]))), (readdir as (...all: unknown[]) => Promise<unknown>)(...args)))
    assert.deepEqual(await missed(), ['cloud/dot./a.txt'], target)
    t.mock.restoreAll()
    await dropLink(path.join(folder, 'linked'))
  }
  assert.ok(entered.includes('cloud') && !entered.includes('linked'), entered.join())
})

test('rules are read where git goes by them, and it is said where they can be opened, and not read', async (t) => {
  const { root, folder, put, missed } = await scratch(t)
  for (const name of ['.gitignore', 'a.txt', 'sub/deep/.gitignore', 'sub/b.txt', 'passed/.gitignore', 'a folder/.gitignore/c.txt']) await put(...name.split('/'))
  if (windows) for (const name of ['CASE/.GitIgnore', 'dot./.gitignore']) await put(...name.split('/'))
  const { open } = fs
  /** Those that were opened, and how often each one cannot be read. */
  let opened: string[] = []
  const closed = new Map<string, number>()
  t.mock.method(fs, 'open', async (...args: unknown[]) => {
    const name = path.relative(path.toNamespacedPath(folder), String(args[0])).split(path.sep).join('/')
    opened.push(name)
    const file = await (open as (...all: unknown[]) => Promise<FileHandle>)(...args)
    const times = closed.get(name) ?? 0
    closed.set(name, times - 1)
    if (times > 0) file.readFile = () => Promise.reject(Object.assign(new Error('locked'), { code: 'EBUSY' }))
    return file
  })
  const passed = new Set(['passed'])
  const told = windows ? ['dot./.gitignore'] : []
  assert.deepEqual(await missed(passed), told)
  const read = ['.gitignore', ...(windows ? ['CASE/.GitIgnore'] : []), 'sub/deep/.gitignore']
  assert.deepEqual(opened.sort(), read)
  for (const name of read) {
    closed.set(name, Infinity)
    await assert.rejects(missed(passed), (err: unknown) => err instanceof GitRefused && err.message.startsWith(`Git was not run: ${path.join(folder, ...name.split('/'))} cannot be read right now.`), name)
    // It can be so for just a moment.
    closed.set(name, 3)
    opened = []
    assert.deepEqual(await missed(passed), told, name)
    assert.equal(opened.filter((one) => one === name).length, 4, name)
    closed.set(name, 0)
  }
  // Git says so itself where it cannot open them, and reads none that are a link.
  if (!windows) return
  const { place, looked } = await listen(t)
  const letGo = hold(path.join(folder, '.gitignore'))
  try {
    assert.deepEqual(await missed(passed), told)
  } finally {
    letGo()
  }
  await fs.mkdir(path.join(folder, 'linked'))
  if (!(await fs.symlink(place, path.join(folder, 'linked', '.gitignore'), 'file').then(() => true, () => false))) return
  assert.deepEqual(await missed(passed), told)
  assert.equal(await looked(), 0)
  await fs.unlink(path.join(folder, 'linked', '.gitignore'))

  // What is told as a link, and is none, such as a file that is kept in the cloud, is read.
  t.mock.restoreAll()
  const { readdir } = fs
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const found = (await (readdir as (...all: unknown[]) => Promise<unknown>)(...args)) as { name: Buffer; isSymbolicLink(): boolean; isFile(): boolean }[]
    for (const entry of found) if (entry.name.toString() === '.gitignore') Object.assign(entry, { isSymbolicLink: () => true, isFile: () => false })
    return found
  })
  opened = []
  t.mock.method(fs, 'open', async (...args: unknown[]) => (opened.push(path.relative(path.toNamespacedPath(root), String(args[0]))), (open as (...all: unknown[]) => Promise<unknown>)(...args)))
  await missed(passed)
  assert.ok(opened.includes(path.join('folder', '.gitignore')), opened.join())
})

test('no more is told than is asked for, and many folders are gone through', async (t) => {
  const { folder, put, missed } = await scratch(t)
  for (let i = 0; i < 70; i++) await put('many', String(i), '.git')
  assert.equal((await missed()).length, 70)
  for (const most of [1, 5]) assert.equal((await missedFiles(folder, none, most)).length, most)
})
