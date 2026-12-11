// A folder is deleted with all that is in it, and with nothing that a link in it leads to
// (delete-folder.ts). It is tried with real folders and links, all in a folder of the test's own.
// How a worktree is deleted is tried in test/worktrees-remove.test.ts.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import timers from 'node:timers/promises'
import { Replaced, deleteFolder, printOf } from '../src/main/delete-folder.ts'
import { clear, dropLink, linkKinds } from './links.ts'

const windows = process.platform === 'win32'

/** A folder for a test, with one that is to be deleted and one beside it that links lead to. */
async function scratch(t: TestContext): Promise<{ root: string; folder: string; outside: string; put(...names: string[]): Promise<string> }> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench delete ')))
  t.after(() => clear(root))
  const [folder, outside] = [path.join(root, 'folder'), path.join(root, 'outside')]
  for (const dir of [folder, outside]) await fs.mkdir(dir)
  const put = async (...names: string[]): Promise<string> => {
    const file = path.join(...names)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, path.basename(file))
    return file
  }
  return { root, folder, outside, put }
}

/** All that is in a folder. */
const listed = async (folder: string): Promise<string[]> => (await fs.readdir(folder, { recursive: true })).sort()

const failure = (code: string, at: unknown): Error => Object.assign(new Error(code), { code, path: String(at) })

test('a folder goes with all that is in it, however many there are, and however they are called', async (t) => {
  const { root, folder, put } = await scratch(t)
  // More in one folder than is deleted at the same time, and more folders.
  for (let i = 0; i < 150; i++) await put(folder, 'many', `${i}.txt`)
  for (let i = 0; i < 40; i++) await put(folder, 'folders', String(i), 'in', 'it.txt')
  await fs.mkdir(path.join(folder, 'empty', 'too'), { recursive: true })
  for (const name of ['.git', '.hidden', '带 空格 的 名字.txt', ...(windows ? ['dot.', 'blank ', 'dots..'] : [])]) await put(folder, name)
  if (windows) for (const name of ['folder.', 'folder ', 'folder']) await put(folder, name, 'in.txt')
  // Longer than Windows takes otherwise.
  const deep = path.join(folder, ...Array(6).fill('d'.repeat(60)))
  await put(deep, 'deep.txt')
  // Half a character, which is no text: its bytes. Not every system lets something be called so.
  const half = Buffer.from([0x68, 0xed, 0xa0, 0x80])
  for (const dir of [folder, deep]) {
    const named = Buffer.concat([Buffer.from(dir + path.sep), half])
    const made = await fs.mkdir(named).then(() => true, () => false)
    if (made) for (const name of ['.txt', '']) await fs.writeFile(Buffer.concat([named, Buffer.from(path.sep), half, Buffer.from(name)]), 'x')
  }
  const readOnly = await put(folder, 'read-only', 'file.txt')
  await fs.chmod(readOnly, 0o444)
  if (windows) execFileSync('attrib.exe', ['+R', path.dirname(readOnly)], { windowsHide: true })

  await deleteFolder(folder, await printOf(folder), '.git')
  assert.deepEqual(await fs.readdir(root), ['outside'])
})

test('a link in a folder goes by itself, whatever kind it is, and nothing is changed where it leads', async (t) => {
  const { root, folder, outside, put } = await scratch(t)
  for (const name of ['mine.txt', path.join('sub', 'deep.txt')]) await put(outside, name)
  const kinds = await linkKinds(root)
  assert.ok(kinds.length > 0)
  for (const [kind, link] of kinds) {
    // There is another one behind each. One leads back to where it lies, and others to what is above that, or to nothing.
    const further = path.join(root, 'further')
    await put(further, 'further.txt')
    await link(further, path.join(outside, 'behind'))
    const before = [await listed(outside), await listed(further)]
    for (const dir of ['', 'in', path.join('in', 'deeper')]) {
      const at = path.join(folder, dir)
      await put(at, 'a file.txt')
      for (const [name, target] of Object.entries({ first: outside, inside: path.join(outside, 'sub'), up: root, round: at, nothing: path.join(root, 'nothing') })) await link(target, path.join(at, name))
    }
    await deleteFolder(folder, await printOf(folder))
    assert.deepEqual(await fs.readdir(root).then((names) => names.sort()), ['further', 'outside'], kind)
    assert.deepEqual([await listed(outside), await listed(further)], before, kind)
    await dropLink(path.join(outside, 'behind'))
    await fs.rm(further, { recursive: true })
    await fs.mkdir(folder)
  }
  // Links to files, of which there are symbolic ones alone.
  if (kinds.some(([kind]) => kind === 'a symbolic link')) {
    for (const [name, target] of Object.entries({ file: path.join(outside, 'mine.txt'), nothing: path.join(root, 'nothing.txt'), folder: outside })) await fs.symlink(target, path.join(folder, name), 'file')
    await deleteFolder(folder, await printOf(folder))
    assert.deepEqual(await fs.readdir(root), ['outside'])
  }
  assert.equal(await fs.readFile(path.join(outside, 'mine.txt'), 'utf8'), 'mine.txt')
})

test('what cannot be deleted is not gone into, nothing more is begun, and what goes last stays', async (t) => {
  const { root, folder, outside, put } = await scratch(t)
  for (const name of ['mine.txt', path.join('sub', 'deep.txt')]) await put(outside, name)
  for (const [kind, link] of await linkKinds(root)) {
    for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
      const said = `${kind}, ${code}`
      await put(folder, '.GIT')
      await put(folder, 'in', 'file.txt')
      // So many that they are not all begun at the same time.
      for (let i = 0; i < 300; i++) await put(folder, `${i}.txt`)
      const at = path.join(folder, '0 link')
      await link(outside, at)
      const held = (one: unknown): boolean => String(one).endsWith('0 link')
      const asked: string[] = []
      const waited: unknown[] = []
      for (const name of ['rmdir', 'unlink', 'readdir', 'stat', 'chmod'] as const) {
        const real = fs[name] as (...args: unknown[]) => Promise<unknown>
        t.mock.method(fs, name, async (...args: unknown[]) => {
          if (!held(args[0])) return real(...args)
          asked.push(name)
          throw failure(code, args[0])
        })
      }
      t.mock.method(timers, 'setTimeout', async (ms: unknown) => void waited.push(ms))
      syncBuiltinESMExports()
      try {
        await assert.rejects(deleteFolder(folder, await printOf(folder), '.git'), (err: NodeJS.ErrnoException) => err.code === code && err.path === at, said)
      } finally {
        t.mock.restoreAll()
        syncBuiltinESMExports()
      }
      // It is only ever told to delete an empty folder there, a few times. On another system, that can be no folder, and a link is told to be deleted.
      assert.deepEqual([...new Set(asked)], ['rmdir'], said)
      assert.deepEqual([asked.length, waited], [4, [100, 200, 300]], said)
      const left = await fs.readdir(folder)
      assert.ok(left.includes('.GIT') && left.includes('0 link') && left.length > 100, `${said}: ${left.length}`)
      assert.deepEqual(await listed(outside), ['mine.txt', 'sub', path.join('sub', 'deep.txt')], said)
      // The next time, it goes.
      await deleteFolder(folder, await printOf(folder), '.git')
      assert.deepEqual(await fs.readdir(root), ['outside'], said)
      await fs.mkdir(folder)
    }
  }
})

test('once something could not be deleted, no more is begun in any other folder', async (t) => {
  const { folder, put } = await scratch(t)
  const bad = await put(folder, 'one', 'bad.txt')
  for (let i = 0; i < 200; i++) await put(folder, 'two', `${i}.txt`)
  for (const name of ['a', 'b']) await put(folder, 'two', name, 'deep.txt')
  await put(folder, 'three', 'in', 'deep', 'x.txt')
  for (const names of [['beside.txt'], ['found', 'x.txt']]) await put(folder, 'four', ...names)
  const { unlink, readdir } = fs
  let fail = (): void => {}
  const failed = new Promise<void>((resolve) => (fail = resolve))
  // It fails once something in each of the others is on its way. That is only done after the failure was told.
  const begun: string[] = []
  let go = (): void => {}
  const allBegun = new Promise<void>((resolve) => (go = resolve))
  const onItsWay = async (where: string): Promise<void> => {
    begun.push(where)
    if (['two', 'in', 'four'].every((one) => begun.includes(one))) go()
    await failed
    await new Promise((resolve) => setImmediate(resolve))
  }
  t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
    const at = String(args[0])
    if (at.endsWith('bad.txt')) {
      await allBegun
      setImmediate(fail)
      throw failure('EIO', args[0])
    }
    await onItsWay(path.basename(path.dirname(at)))
    return unlink(...args)
  })
  const listedLater: string[] = []
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const name = path.basename(String(args[0]))
    if (name === 'in') await onItsWay(name)
    if (['a', 'b', 'deep', 'found'].includes(name)) listedLater.push(name)
    return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
  })
  await assert.rejects(deleteFolder(folder, await printOf(folder)), (err: NodeJS.ErrnoException) => err.code === 'EIO' && err.path === bad)
  t.mock.restoreAll()
  assert.deepEqual(begun.sort(), ['four', 'in', ...Array(64).fill('two')])
  assert.deepEqual(listedLater, [])
  // Nothing is left out of what was on its way, and nothing else is deleted.
  assert.deepEqual(await listed(path.join(folder, 'three')), ['in', path.join('in', 'deep'), path.join('in', 'deep', 'x.txt')])
  assert.deepEqual(await listed(path.join(folder, 'four')), ['found', path.join('found', 'x.txt')])
})

test('something that is in use for a moment is tried again, and what is gone by then is no failure', async (t) => {
  const { root, folder, put } = await scratch(t)
  for (const name of ['a.txt', path.join('in', 'b.txt')]) await put(folder, name)
  const waited: unknown[] = []
  t.mock.method(timers, 'setTimeout', async (ms: unknown) => void waited.push(ms))
  const { unlink, rmdir, readdir } = fs
  let closed = 1
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    if (String(args[0]).endsWith('in') && closed-- > 0) throw failure('EPERM', args[0])
    return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
  })
  let fails = 2
  t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
    if (String(args[0]).endsWith('b.txt') && fails-- > 0) throw failure('EBUSY', args[0])
    // Somebody else deletes this one.
    if (String(args[0]).endsWith('a.txt')) await fs.rm(path.join(folder, 'a.txt'))
    return unlink(...args)
  })
  let full = 1
  t.mock.method(fs, 'rmdir', async (...args: Parameters<typeof rmdir>) => {
    // What was deleted can still be there for a moment.
    if (String(args[0]).endsWith('in') && !(await readdir(args[0])).length && full-- > 0) throw failure('ENOTEMPTY', args[0])
    return rmdir(...args)
  })
  syncBuiltinESMExports()
  t.after(syncBuiltinESMExports)
  await deleteFolder(folder, await printOf(folder))
  assert.deepEqual(await fs.readdir(root), ['outside'])
  assert.deepEqual(waited, [100, 100, 200, 100])
})

test('a folder that somebody else deletes in the meantime is no failure, and one that cannot be listed is', async (t) => {
  const { root, folder, put } = await scratch(t)
  const { readdir, unlink } = fs
  const sub = path.join(folder, 'sub')
  // Before it is listed, right after that, and between two parts of what is in it.
  for (const when of ['before', 'after', 'between']) {
    for (let i = 0; i < 130; i++) await put(sub, `${i}.txt`)
    await put(sub, 'in', 'deep.txt')
    await put(folder, 'beside.txt')
    const deleted = (): Promise<void> => fs.rm(sub, { recursive: true })
    t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
      const list = (): Promise<unknown> => (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
      if (when === 'between' || !String(args[0]).endsWith('sub')) return list()
      const found = when === 'after' ? await list() : null
      await deleted()
      return found ?? list()
    })
    let gone = 0
    t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
      await unlink(...args)
      if (String(args[0]).includes('sub') && ++gone === 64) await deleted()
    })
    await deleteFolder(folder, await printOf(folder))
    t.mock.restoreAll()
    assert.deepEqual([await fs.readdir(root), gone], [['outside'], when === 'between' ? 64 : 0], when)
    await fs.mkdir(folder)
  }

  await put(sub, 'a.txt')
  let asked = 0
  t.mock.method(timers, 'setTimeout', async () => {})
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    if (!String(args[0]).endsWith('sub')) return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
    asked++
    throw failure('EACCES', args[0])
  })
  syncBuiltinESMExports()
  t.after(syncBuiltinESMExports)
  await assert.rejects(deleteFolder(folder, await printOf(folder)), (err: NodeJS.ErrnoException) => err.code === 'EACCES' && err.path === sub)
  t.mock.restoreAll()
  assert.deepEqual([asked, await listed(folder)], [4, ['sub', path.join('sub', 'a.txt')]])
})

test('a folder that is another one by now is not gone into, be it a link or not', async (t) => {
  const { root, folder, outside, put } = await scratch(t)
  const aside = path.join(root, 'aside')
  const print = await printOf(folder)
  assert.ok(print)
  await put(outside, 'mine.txt')
  const replaced = (at: string) => (err: unknown): boolean => err instanceof Replaced && err.at === at
  const kept = async (what: string): Promise<void> => assert.deepEqual(await listed(outside), ['mine.txt'], what)

  // The folder itself, before anything is deleted. There may also be none, or it was none from the beginning.
  for (const other of [null, 'no such print', await printOf(outside)]) await assert.rejects(deleteFolder(folder, other), replaced(folder))
  await assert.rejects(deleteFolder(path.join(root, 'none'), print), replaced(path.join(root, 'none')))
  await fs.rename(folder, aside)
  for (const [kind, link] of await linkKinds(root)) {
    await link(outside, folder)
    await assert.rejects(deleteFolder(folder, print), replaced(folder), kind)
    await dropLink(folder)
    await kept(kind)
  }
  await fs.rename(aside, folder)

  // One that cannot be looked at any more can be another one.
  const { lstat, readdir, rmdir, unlink } = fs
  const seen = await put(folder, 'sub', 'mine.txt')
  let looked = 0
  t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (String(args[0]).endsWith('sub') && looked++ > 0) throw failure('EPERM', args[0])
    return (lstat as (...all: unknown[]) => Promise<unknown>)(...args)
  })
  await assert.rejects(deleteFolder(folder, print), replaced(path.dirname(seen)))
  t.mock.restoreAll()
  assert.equal(await fs.readFile(seen, 'utf8'), 'mine.txt')

  for (const [kind, link] of await linkKinds(root)) {
    // One in it, once the system has said that it is a folder: right after that, and right before and after it is listed.
    const sub = path.join(folder, 'sub')
    for (const when of ['at once', 'before', 'after']) {
      await put(sub, 'mine.txt')
      const swap = async (): Promise<void> => {
        await fs.rename(sub, aside)
        await link(outside, sub)
      }
      t.mock.method(fs, 'rmdir', async (...args: Parameters<typeof rmdir>) => {
        if (when !== 'at once' || !String(args[0]).endsWith('sub')) return rmdir(...args)
        return rmdir(...args).catch((err: unknown) => swap().then(() => Promise.reject(err)))
      })
      t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
        const list = (): Promise<unknown> => (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
        if (when === 'at once' || !String(args[0]).endsWith('sub')) return list()
        const found = when === 'after' ? await list() : null
        await swap()
        return found ?? list()
      })
      await assert.rejects(deleteFolder(folder, print), replaced(sub), `${kind}, ${when}`)
      t.mock.restoreAll()
      await kept(`${kind}, ${when}`)
      await dropLink(sub)
      assert.deepEqual(await listed(aside), ['mine.txt'])
      await fs.rm(aside, { recursive: true })
    }

    // It was moved away, with a link to it in its place. Node tells of where some links lead as if that lay there.
    if (kind !== 'a junction by the volume') {
      const moved = await put(sub, 'mine.txt')
      t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
        if (String(args[0]).endsWith('sub')) {
          await fs.rename(sub, aside)
          await link(aside, sub)
        }
        return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
      })
      await assert.rejects(deleteFolder(folder, print), replaced(sub), kind)
      t.mock.restoreAll()
      assert.equal(await fs.readFile(moved, 'utf8'), 'mine.txt', kind)
      await dropLink(sub)
      await fs.rm(aside, { recursive: true })
    }

    // Between two parts of what is in it. Files by the same names as in the next one are where it leads.
    const names = Array.from({ length: 130 }, (_one, i) => `${String(i).padStart(3, '0')}.txt`)
    for (const name of names) for (const dir of [sub, outside]) await put(dir, name)
    let gone = 0
    t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
      await unlink(...args)
      // Only once all that was begun with it is done.
      if (++gone < 64) return
      await fs.rename(sub, aside)
      await link(outside, sub)
    })
    await assert.rejects(deleteFolder(folder, print), replaced(sub), kind)
    t.mock.restoreAll()
    assert.equal(gone, 64, kind)
    assert.deepEqual(await listed(outside), [...names, 'mine.txt'], kind)
    assert.equal((await listed(aside)).length, 66, kind)
    for (const name of names) await fs.rm(path.join(outside, name))
    await dropLink(sub)
    await fs.rm(aside, { recursive: true })
  }
})

test('a folder is known again on a drive that tells the last change in it as the time it was made at', async (t) => {
  const { root, folder, outside, put } = await scratch(t)
  const { lstat, unlink } = fs
  // Some drives give folders no numbers either.
  for (const numbered of [true, false]) {
    for (let i = 0; i < 130; i++) await put(folder, 'sub', `${i}.txt`)
    for (const name of ['.git', 'a.txt']) await put(folder, name)
    let last = 1n
    t.mock.method(fs, 'lstat', async (...args: unknown[]) =>
      Object.assign(await (lstat as (...all: unknown[]) => Promise<object>)(...args), { birthtimeNs: last, ...(numbered ? {} : { ino: 0n }) })
    )
    t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
      await unlink(...args)
      last++
    })
    await deleteFolder(folder, await printOf(folder), '.git')
    assert.deepEqual([await fs.readdir(root), last], [['outside'], 133n])
    // On Windows, its number is enough where there is one.
    const print = await printOf(outside)
    last++
    assert.equal((await printOf(outside)) === print, windows && numbered)
    t.mock.restoreAll()
  }
})

test('what comes to lie in a folder after it was listed is not deleted', async (t) => {
  const { folder, put } = await scratch(t)
  await put(folder, 'in', 'a.txt')
  await put(folder, '.git')
  const { readdir } = fs
  t.mock.method(timers, 'setTimeout', async () => {})
  t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
    const found = await (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
    if (String(args[0]).endsWith('in')) await put(folder, 'in', 'new.txt')
    return found
  })
  syncBuiltinESMExports()
  t.after(syncBuiltinESMExports)
  await assert.rejects(deleteFolder(folder, await printOf(folder), '.git'), (err: NodeJS.ErrnoException) => ['ENOTEMPTY', 'EEXIST'].includes(err.code!) && err.path === path.join(folder, 'in'))
  t.mock.restoreAll()
  assert.deepEqual(await listed(folder), ['.git', 'in', path.join('in', 'new.txt')])
})

test('a failure is told once nothing of it is at work any more', async (t) => {
  const { folder, put } = await scratch(t)
  for (const name of ['bad.txt', 'slow.txt', path.join('in', 'deep', 'slow.txt')]) await put(folder, name)
  const { unlink } = fs
  let slow = 0
  t.mock.method(fs, 'unlink', async (...args: Parameters<typeof unlink>) => {
    if (String(args[0]).endsWith('bad.txt')) throw failure('EIO', args[0])
    slow++
    await new Promise((resolve) => setTimeout(resolve, 50))
    await unlink(...args)
    slow--
  })
  await assert.rejects(deleteFolder(folder, await printOf(folder)), { code: 'EIO' })
  t.mock.restoreAll()
  assert.equal(slow, 0)
  assert.deepEqual((await fs.readdir(folder)).filter((name) => name.endsWith('.txt')), ['bad.txt'])
})

test('only so much of a large folder is begun at the same time', async (t) => {
  const { root, folder, put } = await scratch(t)
  for (let i = 0; i < 200; i++) await put(folder, 'files', `${i}.txt`)
  for (let i = 0; i < 60; i++) for (let j = 0; j < 3; j++) await put(folder, 'folders', String(i), String(j), 'x.txt')
  const most: Record<string, number> = {}
  for (const name of ['readdir', 'unlink', 'rmdir'] as const) {
    const real = fs[name] as (...args: unknown[]) => Promise<unknown>
    let now = 0
    t.mock.method(fs, name, async (...args: unknown[]) => {
      most[name] = Math.max(most[name] ?? 0, ++now)
      try {
        return await real(...args)
      } finally {
        now--
      }
    })
  }
  await deleteFolder(folder, await printOf(folder))
  t.mock.restoreAll()
  assert.deepEqual(await fs.readdir(root), ['outside'])
  // More than one at a time, and not all there are.
  assert.ok(most.readdir > 1 && most.readdir <= 16, JSON.stringify(most))
  assert.ok(most.unlink > 1 && most.unlink <= 16 * 64, JSON.stringify(most))
})
