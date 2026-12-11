// By what git keeps of a worktree, it is told which folder that is, and whether it is locked, before
// it is deleted. Tried with git itself.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Worktrees } from '../src/main/worktrees.ts'
import { listen } from './pipe.ts'
import { appBranches, exists, forShell, oldGit, places, refused, scratch, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

test('a lock is found by any git, with what was written, and by whatever path git knows the worktree', withGit, async (t) => {
  for (const git of ['any', 'before 2.36']) {
    const s = await scratch(t)
    const worktrees = git === 'any' ? s.worktrees : new Worktrees({ whereIs, usedBy, git: oldGit(s) })
    // Standing, it is read as it was written. Gone, it is read from a list, which is written in another way by the older git.
    const reasons = ['mine', ...(git === 'any' ? [] : ['', 'two\nlines', '他说 "留着", 不要 \\ 删', 'a tab\tin it'])]
    for (const reason of reasons) {
      for (const gone of reason === 'mine' ? [false, true] : [true]) {
        const said = `${git}, ${gone}: ${reason}`
        const info = await worktrees.create(s.repo, 'one')
        const folder = worktrees.folderOf(info)
        s.raw(s.repo, 'worktree', 'lock', ...(reason ? ['--reason', reason] : []), folder)
        if (gone) await fs.rm(folder, { recursive: true })
        for (const ask of [() => worktrees.removable(info), () => worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'locked', reason }, said)
        assert.equal(await exists(path.join(folder, 'a.txt')), !gone, said)
        assert.deepEqual(await worktrees.remove(info, { discard: true }), { kind: 'removed' }, said)
        assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''], said)
      }
    }
  }

  // Git knows it by a path that goes by way of a link, and one of its own settings has it counted from there.
  const s = await scratch(t)
  const beside = path.join(s.root, 'beside')
  await fs.symlink(s.repo, beside, 'junction')
  const record = path.join(s.repo, '.git', 'worktrees', 'one')
  const inBeside = path.join(beside, '.starbench', 'worktrees', 'one')
  for (const named of [`${forShell(inBeside)}/.git\n`, `${forShell(path.relative(record, s.worktrees.folderOf({ repo: s.repo, name: 'one' })))}/.git\n`]) {
    for (const locked of [true, false]) {
      const info = await s.worktrees.create(s.repo, 'one')
      const folder = s.worktrees.folderOf(info)
      await fs.writeFile(path.join(record, 'gitdir'), named)
      if (locked) {
        await fs.writeFile(path.join(record, 'locked'), 'mine\n')
        for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'locked', reason: 'mine' }, named)
        assert.equal(await exists(path.join(folder, 'a.txt')), true)
      }
      assert.deepEqual(await s.worktrees.remove(info, { discard: locked }), { kind: 'removed' }, named)
      assert.deepEqual([worktreesOf(s), appBranches(s), await exists(record)], [['repo'], '', false], named)
    }
  }
})

test('a folder that git does not keep as the place of a worktree counts as what was left, and nothing of another worktree is touched', withGit, async (t) => {
  const slashes = (file: string): string => `${forShell(file)}/.git\n`
  interface Place {
    s: Scratch
    folder: string
    record: string
    other: string
  }
  const copied = async ({ folder, record, other }: Place): Promise<void> => {
    await fs.cp(folder, other, { recursive: true })
    await fs.writeFile(path.join(record, 'gitdir'), slashes(other))
  }
  const named = (text: (place: Place) => string) => (place: Place) => fs.writeFile(path.join(place.record, 'gitdir'), text(place))
  /** What is done to a worktree, and how it stands with its git branch once its folder is gone. */
  const cases: Record<string, [act: (place: Place) => Promise<unknown>, branch: 'stays' | 'goes']> = {
    'it names a copy of it': [copied, 'stays'],
    'it names a place where nothing is': [named(({ other }) => slashes(other)), 'stays'],
    'it names the main folder': [named(({ s }) => slashes(s.repo)), 'stays'],
    'it names a place in the folder': [named(({ folder }) => slashes(path.join(folder, 'in'))), 'stays'],
    'it names no place': [({ record }) => fs.rm(path.join(record, 'gitdir')), 'goes'],
    'the folder is said to be another worktree': [
      async ({ s, folder, other }) => {
        s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'other', other)
        await fs.copyFile(path.join(other, '.git'), path.join(folder, '.git'))
      },
      'goes'
    ],
    ...(process.platform === 'win32' ? { 'it is written with backslashes': [named(({ folder }) => `${folder}\\.git\n`), 'stays'] } : {})
  }
  for (const [what, [act, branch]] of Object.entries(cases)) {
    for (const locked of /copy|another worktree/.test(what) ? [false, true] : [false]) {
      const said = `${what}${locked ? ', locked' : ''}`
      const s = await scratch(t)
      await s.put(s.repo, '.gitignore', '.env\n')
      s.raw(s.repo, 'add', '.')
      s.raw(s.repo, 'commit', '-q', '-m', 'first')
      const info = await s.worktrees.create(s.repo, 'one')
      const [folder, record, other] = [s.worktrees.folderOf(info), path.join(s.repo, '.git', 'worktrees', 'one'), path.join(s.root, 'other')]
      await s.put(folder, '.env', 'only here\n')
      await act({ s, folder, record, other })
      // Of the record that the folder says that it is, which can be that of another worktree.
      const own = what === 'the folder is said to be another worktree' ? path.join(path.dirname(record), 'other') : record
      if (locked) await fs.writeFile(path.join(own, 'locked'), 'mine\n')
      const around = async (): Promise<unknown> => [
        await exists(other) && (await fs.readdir(other)).sort(),
        ...(await Promise.all(['gitdir', 'HEAD', 'locked'].map((name) => fs.readFile(path.join(own, name), 'utf8').catch(() => null))))
      ]
      const [before, files] = [await around(), (await fs.readdir(folder)).sort()]
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'left', files: 4, commits: 0 }, said)
      assert.deepEqual([await around(), (await fs.readdir(folder)).sort(), appBranches(s)], [before, files, 'starbench/one'], said)
      assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, said)
      assert.equal(await exists(folder), false, said)
      assert.deepEqual([await around(), appBranches(s)], [before, branch === 'stays' ? 'starbench/one' : ''], said)
    }
    // Nothing is left of it but that lock.
    if (what !== 'it names no place') continue
    const s = await scratch(t)
    const info = await s.worktrees.create(s.repo, 'one')
    const record = path.join(s.repo, '.git', 'worktrees', 'one')
    await act({ s, folder: s.worktrees.folderOf(info), record, other: '' })
    await fs.writeFile(path.join(record, 'locked'), 'mine\n')
    await fs.rm(path.join(s.worktrees.folderOf(info), 'a.txt'))
    const asked = new Worktrees({ whereIs, usedBy, git: s.git })
    t.mock.method(fs, 'readdir', async () => [])
    assert.deepEqual(await asked.removable(info), { kind: 'locked', reason: 'mine' })
    t.mock.restoreAll()
  }
})

test('a folder that git keeps as the place of two worktrees counts as what was left, whichever it says that it is', withGit, async (t) => {
  for (const [own, beside, locked] of [['one', false, ''], ['two', false, ''], ['two', true, ''], ['one', false, 'one'], ['one', false, 'two'], ['two', false, 'two']] as const) {
    const said = `${own}, ${beside}, ${locked}`
    const s = await scratch(t)
    await s.put(s.repo, '.gitignore', '.env\n')
    s.raw(s.repo, 'add', '.')
    s.raw(s.repo, 'commit', '-q', '-m', 'first')
    const info = await s.worktrees.create(s.repo, 'one')
    const [folder, records] = [s.worktrees.folderOf(info), path.join(s.repo, '.git', 'worktrees')]
    await s.put(folder, '.env', 'only here\n')
    await fs.cp(path.join(records, 'one'), path.join(records, 'two'), { recursive: true })
    // It is hidden on Windows, and cannot be written over there.
    await fs.rm(path.join(folder, '.git'))
    await fs.writeFile(path.join(folder, '.git'), `gitdir: ${forShell(path.join(records, own))}\n`)
    // One can name it by another path.
    if (beside) {
      await fs.symlink(s.repo, path.join(s.root, 'beside'), 'junction')
      await fs.writeFile(path.join(records, 'one', 'gitdir'), `${forShell(path.join(s.root, 'beside', '.starbench', 'worktrees', 'one'))}/.git\n`)
    }
    if (locked) await fs.writeFile(path.join(records, locked, 'locked'), 'mine\n')
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'left', files: 4, commits: 0 }, said)
    assert.equal(await exists(path.join(folder, '.env')), true, said)
    if (locked === 'two') {
      // Git unlocks the first one, which is not locked.
      await assert.rejects(s.worktrees.remove(info, { discard: true }), /The worktree stays locked, and nothing of it was deleted/, said)
      assert.equal(await exists(path.join(folder, '.env')), true, said)
      continue
    }
    // Either can be another worktree. So what git keeps by that path stays where it is of two, and so does the git branch.
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, said)
    assert.deepEqual([await exists(folder), (await fs.readdir(records)).sort(), appBranches(s)], [false, beside ? ['one'] : ['one', 'two'], 'starbench/one'], said)
  }
})

test('what git keeps of a worktree is read by way of no link to elsewhere, and nothing is deleted where there is one', windowsGit, async (t) => {
  // A link to a pipe of this test stands for one to another computer.
  const { place, looked } = await listen(t)
  const linked = async (at: string): Promise<void> => {
    await fs.rm(at, { force: true })
    await fs.symlink(place, at, 'file')
  }
  for (const what of ['gitdir', 'dir', 'junction'] as const) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const info = await s.worktrees.create(s.repo, 'one')
    const record = path.join(s.repo, '.git', 'worktrees', 'one')
    const other = path.join(outside, 'one')
    const made = await (what === 'gitdir' ? linked(path.join(record, 'gitdir')) : fs.cp(record, other, { recursive: true }).then(() => linked(path.join(other, 'gitdir')))).then(() => true, () => false)
    if (!made) return t.skip('this computer lets no symbolic links be made')
    if (what !== 'gitdir') {
      await fs.rename(record, path.join(s.root, 'record'))
      await fs.symlink(other, record, what)
    }
    const link = path.join(what === 'gitdir' ? record : other, 'gitdir')
    if (what === 'gitdir') {
      await fs.readFile(link).catch(() => {})
      assert.ok((await looked()) > 0, 'as it is seen where something goes there')
    }
    const asks = [() => s.worktrees.removable(info), () => s.worktrees.remove(info), () => s.worktrees.remove(info, { discard: true })]
    for (const ask of asks) {
      await assert.rejects(ask(), refused(/^Git was not run: the way to .*gitdir goes through a link to another computer/), what)
      assert.equal(await looked(), 0, what)
    }
    assert.deepEqual([await exists(path.join(s.worktrees.folderOf(info), 'a.txt')), appBranches(s)], [true, 'starbench/one'], what)
    await fs.unlink(link)
  }
})

test('what git keeps of a worktree is read again where it cannot be read for a moment, and otherwise that is said', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const { readFile } = fs
  let times = 0
  const heldFor = async (looks: number, ask: () => Promise<unknown>): Promise<void> => {
    times = 0
    t.mock.method(fs, 'readFile', async (...args: Parameters<typeof readFile>) => {
      if (path.basename(String(args[0])) === 'gitdir' && times++ < looks) throw Object.assign(new Error('held'), { code: 'EBUSY' })
      return readFile(...args)
    })
    await ask()
    t.mock.restoreAll()
  }
  await heldFor(2, async () => assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' }))
  assert.ok(times > 2)
  // Git could read it again by the time that it would be run.
  for (const opts of [{}, { discard: true }]) {
    await heldFor(6, () => assert.rejects(s.worktrees.remove(info, opts), refused(/^Git was not run: .*gitdir cannot be read right now/)))
    assert.equal(times, 6)
  }
  assert.deepEqual([await exists(path.join(s.worktrees.folderOf(info), 'a.txt')), appBranches(s)], [true, 'starbench/one'])
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
})

test('a folder is the place of a worktree however git can have written that down', withGit, async (t) => {
  const s = await scratch(t)
  const record = path.join(s.repo, '.git', 'worktrees', 'one')
  const ways: Record<string, (folder: string) => string> = {
    'no line end': (folder) => `${forShell(folder)}/.git`,
    'another line end, and an empty line': (folder) => `${forShell(folder)}/.git\r\n\r\n`,
    'a blank at the end': (folder) => `${forShell(folder)}/.git \n`,
    'the folder alone': (folder) => `${forShell(folder)}\n`,
    'counted from the record': (folder) => `${forShell(path.relative(record, folder))}/.git\n`,
    ...(process.platform === 'win32' ? { 'in capitals': (folder: string) => `${forShell(folder).toUpperCase()}/.git\n` } : {})
  }
  for (const [what, write] of Object.entries(ways)) {
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    await fs.writeFile(path.join(record, 'gitdir'), write(folder))
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'removed' }, what)
    assert.equal(await exists(folder), false, what)
    // Git may not take that for a name of the folder itself. Then it keeps what it has, which is taken away here.
    await fs.rm(record, { recursive: true, force: true })
    if (appBranches(s)) s.raw(s.repo, 'branch', '-D', 'starbench/one')
  }
})
