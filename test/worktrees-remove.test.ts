// When a worktree is taken away, and what stays then, tried with git itself.

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import syncFs from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { Explained, gitEnv } from '../src/main/git.ts'
import type { Git, GitAt } from '../src/main/git.ts'
import { Worktrees, takenNames } from '../src/main/worktrees.ts'
import type { TreeUser } from '../src/shared/worktree.ts'
import { dropLink, linkKinds } from './links.ts'
import { answering, appBranches, AS_IT_WAS, commitUnwritable, exists, explained, forShell, meddling, oldGit, onADrive, places, program, refused, scratch, STATUSES, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

test('a worktree that holds work the main folder lacks is not taken away unasked', withGit, async (t) => {
  const s = await scratch(t)
  const listed = (): string[] => s.raw(s.repo, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter((line) => line.startsWith('worktree '))
  const branches = (): string => appBranches(s)

  // Nothing was done in it: it goes without a question, and the app's folder with it.
  const idle = await s.worktrees.create(s.repo, 'idle')
  assert.deepEqual(await s.worktrees.remove(idle), { kind: 'removed' })
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(branches(), '')

  // Changed and not committed.
  const loose = await s.worktrees.create(s.repo, 'loose')
  await s.put(s.worktrees.folderOf(loose), 'b.txt', 'B\n')
  assert.deepEqual(await s.worktrees.remove(loose), { kind: 'unmerged', files: 1, commits: 0 })
  assert.equal(await exists(path.join(s.worktrees.folderOf(loose), 'b.txt')), true)
  // Committed and not merged.
  await s.worktrees.commit(loose, 'add b')
  assert.deepEqual(await s.worktrees.remove(loose), { kind: 'unmerged', files: 1, commits: 1 })
  // Merged: nothing would be lost.
  const merged = await s.worktrees.create(s.repo, 'merged')
  await s.put(s.worktrees.folderOf(merged), 'c.txt', 'C\n')
  assert.equal((await s.worktrees.merge(merged, 'add c')).kind, 'merged')
  assert.deepEqual(await s.worktrees.remove(merged), { kind: 'removed' })
  assert.equal(await exists(s.worktrees.folderOf(merged)), false)
  assert.equal(branches(), 'starbench/loose')
  assert.equal(await exists(path.join(s.repo, 'c.txt')), true)

  // Told to throw the work away.
  assert.deepEqual(await s.worktrees.remove(loose, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(s.worktrees.folderOf(loose)), false)
  assert.equal(branches(), '')
  assert.equal(listed().length, 1)
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(await exists(path.join(s.repo, 'b.txt')), false)
})

test('a worktree whose folder was deleted by hand is still known by its git branch', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  await s.worktrees.commit(info, 'add b')
  await fs.rm(s.worktrees.folderOf(info), { recursive: true, force: true })

  const state = await s.worktrees.state(info)
  assert.deepEqual([state.gone, state.uncommitted, state.ahead], ['missing', 0, 1])
  assert.deepEqual(state.files, [{ path: 'b.txt', change: 'added' }])
  // Said for what it is: what was not committed went with the folder, and nothing is said of a .git file.
  await assert.rejects(s.worktrees.commit(info, 'not there'), /^Error: Not committed\. The folder of this worktree is no longer there: it was deleted, or moved away, and what was changed in it and not committed went with it\.$/)
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1 })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.equal(appBranches(s), '')
  assert.equal(s.raw(s.repo, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter((line) => line.startsWith('worktree ')).length, 1)
  // Its name is free again.
  assert.deepEqual(await takenNames(s.repo), [])
  assert.deepEqual((await s.worktrees.create(s.repo, 'one')).name, 'one')
})

test('a worktree that holds a link to another folder is taken away whole, and what the link leads to stays', withGit, async (t) => {
  const s = await scratch(t)
  // What a worktree is given so that programs find what was installed: a link to a folder of modules. Left to
  // itself, git before 2.54 deletes what is in there as it takes the worktree away.
  const modules = path.join(s.root, 'modules')
  await s.put(modules, 'dep.txt', 'kept\n')
  const link = (folder: string): Promise<void> => fs.symlink(modules, path.join(folder, 'node_modules'), 'junction')

  // With work in it, which goes on a yes.
  const loose = await s.worktrees.create(s.repo, 'loose')
  await link(s.worktrees.folderOf(loose))
  await s.put(s.worktrees.folderOf(loose), 'b.txt', 'B\n')
  assert.equal((await s.worktrees.remove(loose)).kind, 'unmerged')
  assert.deepEqual(await s.worktrees.remove(loose, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(s.worktrees.folderOf(loose)), false)
  assert.equal(await fs.readFile(path.join(modules, 'dep.txt'), 'utf8'), 'kept\n')
  assert.deepEqual(await takenNames(s.repo), [])
  assert.equal(appBranches(s), '')

  // With nothing of its own but the link, which git ignores there: it goes unasked, and the app's folder with it.
  await s.put(s.repo, '.gitignore', 'node_modules\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'the modules are not kept in git')
  const idle = await s.worktrees.create(s.repo, 'idle')
  await link(s.worktrees.folderOf(idle))
  assert.deepEqual(await s.worktrees.remove(idle), { kind: 'removed' })
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(await fs.readFile(path.join(modules, 'dep.txt'), 'utf8'), 'kept\n')
  // Its name is free again.
  assert.equal((await s.worktrees.create(s.repo, 'idle')).name, 'idle')
})

test('a worktree goes with every kind of link in it, and nothing is changed where those lead, whatever git is used', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  for (const name of ['kept.txt', 'mine.txt', 'sub/deep.txt']) await s.put(outside, name, 'kept\n')
  for (const name of ['dir/kept.txt', 'further/in/a.txt']) await s.put(s.repo, name, 'kept\n')
  await s.put(s.repo, '.gitignore', 'linked*\nmine.txt\nsub\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'first')
  const other = await s.worktrees.create(s.repo, 'other')
  await s.put(s.worktrees.folderOf(other), 'theirs.txt', 'not committed\n')
  const around = async (): Promise<unknown> => [
    (await fs.readdir(outside, { recursive: true })).sort(),
    (await fs.readdir(s.repo, { recursive: true })).filter((name) => !/^\.git[\\/]|worktrees[\\/]one/.test(name)).sort()
  ]
  const before = await around()
  const kinds = await linkKinds(s.root)
  for (const [kind, link] of kinds) {
    // What was left goes in just the same way, whatever kind of link is in it.
    for (const way of ['unasked', 'on a yes', ...(kind === kinds.at(-1)?.[0] ? ['only what was left'] : [])]) {
      const said = `${kind}, ${way}`
      const info = await s.worktrees.create(s.repo, 'one')
      const folder = s.worktrees.folderOf(info)
      const targets = { outside, repo: s.repo, git: path.join(s.repo, '.git'), above: path.dirname(folder), itself: folder, other: s.worktrees.folderOf(other), nothing: path.join(s.root, 'nothing') }
      for (const [name, target] of Object.entries(targets)) await link(target, path.join(folder, 'further', 'in', `linked ${name}`))
      await link(outside, path.join(folder, 'linked'))
      // In the place of a folder that git keeps files in, with the same files. Git takes a symbolic link for a change.
      const changed = kind === 'a symbolic link'
      await fs.rm(path.join(folder, 'dir'), { recursive: true })
      await link(outside, path.join(folder, 'dir'))
      if (way === 'unasked') assert.deepEqual(await s.worktrees.remove(info), changed ? { kind: 'unmerged', files: 2, commits: 0 } : { kind: 'removed' }, said)
      if (way === 'on a yes') s.raw(s.repo, 'worktree', 'lock', folder)
      if (way === 'only what was left') {
        await fs.rm(path.join(folder, '.git'))
        assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 3, commits: 0 }, said)
      }
      if (way !== 'unasked' || changed) assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, said)
      assert.deepEqual(await around(), before, said)
    }
  }
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['other', 'repo'], 'starbench/other'])
  assert.deepEqual([s.raw(s.repo, 'status', '--porcelain'), s.raw(s.worktrees.folderOf(other), 'status', '--porcelain')], ['', '?? theirs.txt\n'])
})

test('a worktree that holds anything of a module goes only on a yes, as git would not delete it either', withGit, async (t) => {
  const s = await scratch(t)
  const module = path.join(s.root, 'module')
  await fs.mkdir(module)
  s.raw(module, 'init', '-q', '-b', 'main', '.')
  s.raw(module, 'commit', '-q', '--allow-empty', '-m', 'one')
  const id = s.raw(module, 'rev-parse', 'HEAD').trim()
  s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `160000,${id},libs/lib`)
  s.raw(s.repo, 'commit', '-q', '-m', 'a module')
  await fs.mkdir(path.join(s.repo, 'libs', 'lib'), { recursive: true })
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const at = path.join(folder, 'libs', 'lib')
  const record = path.join(s.repo, '.git', 'worktrees', 'one')
  const asked = { kind: 'unmerged', files: 0, commits: 0, modules: true }
  /** Each does something that counts, and resolves with what undoes it. */
  const cases: Record<string, () => Promise<() => unknown>> = {
    'a file in its folder': async () => {
      const file = await s.put(at, 'loose.txt', 'only here\n')
      return () => fs.rm(file)
    },
    'a repository in its folder': async () => {
      await fs.cp(module, at, { recursive: true })
      return () => fs.rm(at, { recursive: true }).then(() => fs.mkdir(at))
    },
    // Git ends badly as it looks for what has changed there.
    'a .git file that leads nowhere': async () => {
      const file = await s.put(at, '.git', 'gitdir: ../nowhere\n')
      return () => fs.rm(file)
    },
    'a file in its place': async () => {
      await fs.rmdir(at)
      await fs.writeFile(at, 'only here\n')
      return () => fs.rm(at).then(() => fs.mkdir(at))
    },
    'what git keeps of one': async () => {
      await s.put(path.join(record, 'modules', 'lib'), 'HEAD', `${id}\n`)
      return () => fs.rm(path.join(record, 'modules'), { recursive: true })
    },
    'another commit of it, for the next commit': async () => {
      s.raw(folder, 'update-index', '--cacheinfo', `160000,${'2'.repeat(40)},libs/lib`)
      return () => s.raw(folder, 'update-index', '--cacheinfo', `160000,${id},libs/lib`)
    },
    'one more, for the next commit': async () => {
      s.raw(folder, 'update-index', '--add', '--cacheinfo', `160000,${id},more`)
      return () => s.raw(folder, 'update-index', '--force-remove', 'more')
    },
    'one less in the next commit': async () => {
      s.raw(folder, 'update-index', '--force-remove', 'libs/lib')
      return () => s.raw(folder, 'update-index', '--add', '--cacheinfo', `160000,${id},libs/lib`)
    }
  }
  for (const [what, act] of Object.entries(cases)) {
    const undo = await act()
    assert.deepEqual(await s.worktrees.removable(info), asked, what)
    await undo()
  }
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  // With work in it, both are told. Nothing is deleted until the yes, and all of it after that.
  await cases['a repository in its folder']()
  await cases['what git keeps of one']()
  await s.put(folder, 'b.txt', 'B\n')
  assert.deepEqual(await s.worktrees.remove(info), { ...asked, files: 1 })
  assert.equal(s.raw(at, 'rev-parse', 'HEAD').trim(), id)
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s), await exists(record)], [['repo'], '', false])

  // What git keeps of one counts as well where the folder of the worktree is gone, or is empty by now.
  for (const left of [false, true]) {
    const gone = await s.worktrees.create(s.repo, 'gone')
    const kept = path.join(s.repo, '.git', 'worktrees', 'gone', 'modules', 'lib')
    await fs.cp(path.join(module, '.git'), kept, { recursive: true })
    await fs.rm(s.worktrees.folderOf(gone), { recursive: true })
    if (left) await fs.mkdir(s.worktrees.folderOf(gone))
    for (const ask of [() => s.worktrees.removable(gone), () => s.worktrees.remove(gone)]) assert.deepEqual(await ask(), asked, String(left))
    assert.equal(s.raw(kept, 'rev-parse', 'HEAD').trim(), id)
    assert.deepEqual(await s.worktrees.remove(gone, { discard: true }), { kind: 'removed' }, String(left))
    assert.deepEqual([worktreesOf(s), appBranches(s), await exists(kept)], [['repo'], '', false])
  }

  // So it does in either of two records that name its place.
  const twice = await s.worktrees.create(s.repo, 'twice')
  const records = path.join(s.repo, '.git', 'worktrees')
  await fs.rm(s.worktrees.folderOf(twice), { recursive: true })
  await fs.cp(path.join(records, 'twice'), path.join(records, 'a'), { recursive: true })
  for (const name of ['a', 'twice']) {
    await fs.mkdir(path.join(records, name, 'modules'))
    for (const ask of [() => s.worktrees.removable(twice), () => s.worktrees.remove(twice)]) assert.deepEqual(await ask(), asked, name)
    await fs.rmdir(path.join(records, name, 'modules'))
  }
  await fs.rm(path.join(records, 'a'), { recursive: true })
  assert.deepEqual(await s.worktrees.remove(twice), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])

  // Nothing is lost with an empty folder, with none, or with a link, which goes by itself.
  for (const [kind, link] of [['an empty folder', null], ['no folder', null], ...(await linkKinds(s.root))] as const) {
    const next = await s.worktrees.create(s.repo, 'next')
    const place = path.join(s.worktrees.folderOf(next), 'libs', 'lib')
    if (kind !== 'an empty folder') await fs.rmdir(place)
    await link?.(module, place)
    assert.deepEqual(await s.worktrees.remove(next), { kind: 'removed' }, kind)
    assert.equal(s.raw(module, 'rev-parse', 'HEAD').trim(), id, kind)
  }
})

test('what was committed in modules, however deep, and is only in the record of a worktree, is asked about', withGit, async (t) => {
  const s = await scratch(t)
  const submodule = (cwd: string, ...args: string[]): string => s.raw(cwd, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', ...args)
  const made = async (name: string): Promise<string> => {
    const at = path.join(s.root, name)
    await fs.mkdir(at)
    s.raw(at, 'init', '-q', '-b', 'main', '.')
    s.raw(at, 'commit', '-q', '--allow-empty', '-m', name)
    return at
  }
  const [inner, lib] = [await made('inner'), await made('lib')]
  try {
    submodule(lib, 'add', forShell(inner), 'inner')
  } catch {
    return t.skip('this git cannot check modules out')
  }
  s.raw(lib, 'commit', '-q', '-m', 'inner')
  submodule(s.repo, 'add', forShell(lib), 'lib')
  s.raw(s.repo, 'commit', '-q', '-m', 'lib')
  const [info, next] = [await s.worktrees.create(s.repo, 'one'), await s.worktrees.create(s.repo, 'next')]
  const folder = s.worktrees.folderOf(info)
  submodule(folder, 'update', '--init', '--recursive')
  /** Commits something in a module, and resolves with what tells whether it is in the folder that git keeps of that. */
  const commit = (at: string, kept: string): (() => Promise<boolean>) => {
    s.raw(at, 'commit', '-q', '--allow-empty', '-m', 'only here')
    const id = s.raw(at, 'rev-parse', 'HEAD').trim()
    return () => exists(path.join(s.repo, '.git', kept, 'objects', id.slice(0, 2), id.slice(2)))
  }
  const there = commit(path.join(folder, 'lib', 'inner'), 'worktrees/one/modules/lib/modules/inner')
  const mine = commit(path.join(s.repo, 'lib'), 'modules/lib')
  submodule(folder, 'deinit', '-f', 'lib')
  assert.deepEqual(await fs.readdir(path.join(folder, 'lib')), [])
  for (const gone of [false, true]) {
    if (gone) await fs.rm(folder, { recursive: true })
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'unmerged', files: 0, commits: 0, modules: true }, String(gone))
    assert.equal(await there(), true, String(gone))
  }
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  // What the main folder has stays as it is. So nothing is asked of a worktree where no module was checked out.
  await fs.rm(s.worktrees.folderOf(next), { recursive: true })
  assert.deepEqual(await s.worktrees.remove(next), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s), await there(), await mine()], [['repo'], '', false, true])
})

test('a module that cannot be looked into counts as one that holds something', withGit, async (t) => {
  const s = await scratch(t)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  for (const name of ['aa', 'libs/bb']) s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `160000,${id},${name}`)
  s.raw(s.repo, 'commit', '-q', '-m', 'modules')
  const info = await s.worktrees.create(s.repo, 'one')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  const { readdirSync } = syncFs
  for (const closed of ['aa', 'libs/bb']) {
    t.mock.method(syncFs, 'readdirSync', (...args: unknown[]) => {
      if (String(args[0]) === path.join(s.worktrees.folderOf(info), ...closed.split('/'))) throw Object.assign(new Error('closed'), { code: 'EPERM' })
      return (readdirSync as (...all: unknown[]) => unknown)(...args)
    })
    syncBuiltinESMExports()
    try {
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'unmerged', files: 0, commits: 0, modules: true }, closed)
    } finally {
      t.mock.restoreAll()
      syncBuiltinESMExports()
    }
  }
  // So does what git may keep of some, be the folder of the worktree there or not.
  const kept = path.join(s.repo, '.git', 'worktrees', 'one', 'modules')
  const { lstat } = fs
  for (const gone of [false, true]) {
    if (gone) await fs.rm(s.worktrees.folderOf(info), { recursive: true })
    const mocked = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
      if (String(args[0]) === kept) throw Object.assign(new Error('closed'), { code: 'EPERM' })
      return (lstat as (...all: unknown[]) => Promise<unknown>)(...args)
    })
    try {
      assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 0, commits: 0, modules: true }, String(gone))
    } finally {
      mocked.mock.restore()
    }
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  }
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
})

test('what git keeps of a worktree counts, whenever its .git file cannot be read before git is run there', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const file = path.join(s.worktrees.folderOf(info), '.git')
  const kept = path.join(s.repo, '.git', 'worktrees', 'one', 'modules', 'lib')
  await fs.mkdir(kept, { recursive: true })
  const { readFile } = fs
  const came: string[] = []
  for (let number = 1; ; number++) {
    let read = 0
    let before = true
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      const isBefore = (): void => void (before &&= cwd === repo)
      return { run: (args, opts) => (isBefore(), real.run(args, opts)), read: (args, opts) => (isBefore(), real.read(args, opts)) }
    }
    const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => {
      if (before && String(args[0]) === file && read < number && ++read === number) throw Object.assign(new Error('held'), { code: 'EBUSY' })
      return (readFile as (...all: unknown[]) => Promise<unknown>)(...args)
    })
    try {
      const worktrees = new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git })
      came.push(await worktrees.remove(info).then(({ kind }) => kind, (err: unknown) => (err as Error).message))
    } finally {
      mocked.mock.restore()
    }
    assert.deepEqual([await exists(file), await exists(kept)], [true, true], came.join('\n'))
    if (read < number) break
  }
  // It is taken for what was left of one, then for one that cannot be read, and at last all was read.
  assert.deepEqual([came[0], came.at(-1), came.includes('removed')], ['left', 'unmerged', false], came.join('\n'))
  assert.ok(came.some((one) => /one[\\/]\.git cannot be read right now/.test(one)), came.join('\n'))
})

test('what was left of a worktree is not taken for gone where it cannot be looked at', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await fs.rm(path.join(folder, '.git'))
  const { stat, lstat } = fs
  const real = { stat, lstat } as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>
  /** Has the folder not be looked at each time that `fails` says so, and tells how often that was asked for. */
  const closed = (name: 'stat' | 'lstat', fails: (asked: number) => boolean): (() => number) => {
    let asked = 0
    t.mock.method(fs, name, async (...args: unknown[]) => {
      if (String(args[0]) === folder && fails(++asked)) throw Object.assign(new Error('closed'), { code: 'EPERM' })
      return real[name](...args)
    })
    return () => asked
  }
  const goesOn = async (): Promise<void> => {
    t.mock.restoreAll()
    assert.deepEqual([await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), worktreesOf(s), appBranches(s)], ['AAA\n', ['one, not found', 'repo'], 'starbench/one'])
  }
  const notRead = refused(/^Git was not run: .*worktrees[\\/]one cannot be read right now/)

  const asks: (() => Promise<unknown>)[] = [() => s.worktrees.state(info), () => s.worktrees.commit(info, 'x'), () => s.worktrees.update(info), () => s.worktrees.merge(info, 'x')]
  asks.push(() => s.worktrees.resolve(info, 'a.txt', 'worktree'), () => s.worktrees.removable(info), () => s.worktrees.remove(info), () => s.worktrees.remove(info, { discard: true }))
  for (const ask of asks) {
    closed('stat', () => true)
    await assert.rejects(ask(), notRead, String(ask))
    await goesOn()
  }
  // Where nobody can tell whether it is a link, it is not gone by as one.
  const followed = closed('stat', () => false)
  closed('lstat', () => true)
  await assert.rejects(s.worktrees.state(info), notRead)
  assert.equal(followed(), 0)
  await goesOn()
  // Nor is it said to be deleted whichever time that is just once.
  for (const name of ['stat', 'lstat'] as const) {
    for (let number = 1; ; number++) {
      const asked = closed(name, (one) => one === number)
      const came = await s.worktrees.remove(info).then(({ kind }) => kind, (err: unknown) => (err as Error).message)
      await goesOn()
      assert.notEqual(came, 'removed', `${name}, ${number}`)
      if (asked() < number) {
        assert.deepEqual([came, number > 1], ['left', true], name)
        break
      }
    }
  }

  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 1, commits: 0 })
  await fs.rm(folder, { recursive: true })
  assert.equal((await s.worktrees.state(info)).gone, 'missing')
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])
})

test('a worktree is not said to be deleted where it cannot be looked at right before that', withGit, async (t) => {
  const s = await scratch(t)
  // Each look since git was asked for the last time before that fails just once, one after the other.
  const { lstat } = fs
  for (const [discard, words, last] of [[false, 'rev-parse --verify --quiet HEAD^{commit}', 2], [true, 'worktree list', 1]] as const) {
    const came: string[] = []
    for (let number = 1; ; number++) {
      const info = await s.worktrees.create(s.repo, `tree-${discard}-${number}`)
      const folder = s.worktrees.folderOf(info)
      let since = false
      let asked = 0
      const mocked = t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
        if (since && String(args[0]) === folder && ++asked === number) throw Object.assign(new Error('closed'), { code: 'EPERM' })
        return (lstat as (...all: unknown[]) => Promise<unknown>)(...args)
      })
      try {
        const git = meddling(s, words, 'after', async () => (since = true), last)
        came.push(await new Worktrees({ whereIs, usedBy, git }).remove(info, { discard }).then(({ kind }) => kind, (err: unknown) => (err as Error).message))
      } finally {
        mocked.mock.restore()
      }
      const said = `${discard}, ${number}: ${came.at(-1)}`
      assert.equal(await exists(path.join(folder, 'a.txt')), came.at(-1) !== 'removed', said)
      if (asked < number) break
    }
    assert.ok(came.some((one) => /^Git was not run: .*worktrees[\\/]tree-.* cannot be read right now/.test(one)), came.join('\n'))
    assert.deepEqual([came.at(-1), came.length > 2], ['removed', true], came.join('\n'))
  }
})

test('a worktree with no commit on its branch is asked about and deleted like any other', withGit, async (t) => {
  const s = await scratch(t)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const cases: Record<string, [act: (folder: string) => unknown, stops: object | null]> = {
    'files for its first one': [() => {}, { kind: 'unmerged', files: 1, commits: 0 }],
    'a module for its first one': [(folder) => s.raw(folder, 'update-index', '--add', '--cacheinfo', `160000,${id},lib`), { kind: 'unmerged', files: 2, commits: 0, modules: true }],
    'nothing for its first one': [(folder) => s.raw(folder, 'rm', '-q', '-r', '-f', '.'), null]
  }
  for (const [what, [act, stops]] of Object.entries(cases)) {
    for (const deleted of [false, true]) {
      const said = `${what}${deleted ? ', as its branch was deleted' : ''}`
      const info = await s.worktrees.create(s.repo, 'one')
      const folder = s.worktrees.folderOf(info)
      if (deleted) s.raw(folder, 'update-ref', '-d', 'refs/heads/starbench/one')
      else s.raw(folder, 'checkout', '-q', '--orphan', 'fresh')
      await act(folder)
      assert.deepEqual(await s.worktrees.removable(info), stops ?? { kind: 'removed' }, said)
      if (stops) assert.deepEqual(await s.worktrees.remove(info), stops, said)
      assert.deepEqual(await s.worktrees.remove(info, stops ? { discard: true } : {}), { kind: 'removed' }, said)
      assert.deepEqual([worktreesOf(s), appBranches(s), await exists(folder)], [['repo'], '', false], said)
    }
  }
})

test('where something in a worktree cannot be deleted, what is left is one still, and it is said that some may be gone', windowsGit, async (t) => {
  // What is done after a test comes in this order: the program has to end before the folder of the test can go.
  const running: { kill(): unknown }[] = []
  t.after(() => running.forEach((child) => child.kill()))
  const s = await scratch(t)
  await s.put(s.repo, 'in/use.txt', 'x\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'first')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // A program that runs in a folder keeps that from being deleted.
  const child = spawn(process.execPath, ['-e', "process.stdin.resume().on('end', () => process.exit()); process.stdout.write('on')"], { cwd: path.join(folder, 'in'), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
  running.push(child)
  await once(child.stdout, 'data')
  const open = explained(/^The folder of the worktree could not be deleted: something in it is open in another program, a program is running there, or StarBench may not delete it \(.*one.in\)\. Some of the files may be gone already, and what was committed can still be got back from git\. Close that program, or change the permissions, and delete again\.$/)
  for (const opts of [undefined, { discard: true }]) {
    await assert.rejects(s.worktrees.remove(info, opts), open)
    // It still tells what is gone. All that was committed is there.
    const state = await s.worktrees.state(info)
    assert.equal(state.gone, false)
    assert.ok(state.files.every(({ change }) => change === 'deleted'), JSON.stringify(state.files))
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['one', 'repo'], 'starbench/one'])
    s.raw(folder, 'checkout', '-q', '-f')
  }
  child.stdin.end()
  await once(child, 'close')
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual([await exists(path.join(s.repo, '.starbench')), worktreesOf(s), appBranches(s)], [false, ['repo'], ''])
})

test('another folder that comes to lie in the place of a worktree, or of a folder in it, is not deleted', withGit, async (t) => {
  for (const discard of [false, true]) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const kept = await s.put(outside, 'kept.txt', 'kept')
    await s.put(s.repo, 'in/a.txt', 'A\n')
    s.raw(s.repo, 'add', '.')
    s.raw(s.repo, 'commit', '-q', '-m', 'first')
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const aside = path.join(s.root, 'aside')
    // After the last time that git is asked. It can be a copy, which git takes for the worktree.
    const swap = async (): Promise<void> => {
      await fs.rename(folder, aside)
      await fs.cp(aside, folder, { recursive: true })
      await s.put(folder, 'theirs.txt', 'kept')
    }
    const other = new Worktrees({ whereIs, usedBy, git: discard ? meddling(s, 'worktree list', 'after', swap) : meddling(s, 'status', 'after', swap, STATUSES) })
    await assert.rejects(other.remove(info, { discard }), explained(/^Nothing was deleted: the folder of the worktree \(.*one\) is another one by now than the one that was looked at\./))
    assert.equal(await fs.readFile(path.join(folder, 'theirs.txt'), 'utf8'), 'kept')
    await fs.rm(folder, { recursive: true })
    await fs.rename(aside, folder)

    // Once some of it is deleted. Without the yes, it is looked through for what git does not find before that on Windows.
    const { readdir } = fs
    const inside = path.join(folder, 'in')
    let times = 0
    t.mock.method(fs, 'readdir', async (...args: unknown[]) => {
      if (String(args[0]).endsWith(path.join('one', 'in')) && Buffer.isBuffer(args[0]) && ++times === (discard ? 1 : STATUSES)) {
        await fs.rename(inside, aside)
        await fs.symlink(outside, inside, 'junction')
      }
      return (readdir as (...all: unknown[]) => Promise<unknown>)(...args)
    })
    await assert.rejects(s.worktrees.remove(info, { discard }), explained(/^The folder of the worktree was not deleted any further: something else lies in the place of .*in by now, .* Some of the files may be gone already, and what was committed can still be got back from git\. Look at what is there, and delete again\.$/))
    t.mock.restoreAll()
    assert.equal(await fs.readFile(kept, 'utf8'), 'kept')
    assert.equal((await s.worktrees.state(info)).gone, false)
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    assert.equal(await fs.readFile(kept, 'utf8'), 'kept')
  }
})

test('what is left of a worktree is none: git is not run there, and the main folder is not taken for it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // As after git took the worktree away and could not delete all of it: the folder is there, without the file that names its repository.
  await fs.rm(path.join(folder, '.git'))
  s.raw(s.repo, 'worktree', 'prune')
  // Something of the main folder's own, changed and not committed: asked in the folder that is left, git would tell of this.
  await s.put(s.repo, 'a.txt', 'AAA\nlocal\n')
  const head = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  await assert.rejects(s.git.at(s.repo, folder).run(['status']), refused(/no worktree of this repository/))
  const state = await s.worktrees.state(info)
  assert.deepEqual([state.gone, state.uncommitted, state.files], ['left', 0, []])
  // A commit there would be one of the main folder's changes, on the main folder's git branch. What is said of it
  // says that the folder and its files are there: a model told less said that what it had written was lost.
  await assert.rejects(s.worktrees.commit(info, 'not the main folder'), /^Error: Not committed\. The folder of this worktree is still there, and so are the files in it .*no worktree any more/)
  assert.deepEqual(await s.worktrees.update(info), { kind: 'gone', folder: 'left' })
  assert.deepEqual(await s.worktrees.merge(info, 'not the main folder'), { kind: 'gone', folder: 'left' })
  assert.deepEqual(await s.worktrees.resolve(info, 'a.txt', 'main'), { kind: 'gone', folder: 'left' })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), head)
  assert.deepEqual(s.raw(s.repo, 'status', '--porcelain').split(/\r?\n/).filter(Boolean), [' M a.txt'])

  // The file it still holds is nobody's that git knows of: it goes only on a yes, and is told as a file left, not as a change.
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'left', files: 1, commits: 0 })
  assert.equal(await exists(path.join(folder, 'a.txt')), true)
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(appBranches(s), '')
  assert.equal(await fs.readFile(path.join(s.repo, 'a.txt'), 'utf8'), 'AAA\nlocal\n')

  // One that holds nothing but a link goes unasked, and what the link leads to stays.
  const modules = path.join(s.root, 'modules')
  await s.put(modules, 'dep.txt', 'kept\n')
  const two = await s.worktrees.create(s.repo, 'two')
  const left = s.worktrees.folderOf(two)
  await fs.rm(path.join(left, '.git'))
  await fs.rm(path.join(left, 'a.txt'))
  await fs.symlink(modules, path.join(left, 'node_modules'), 'junction')
  s.raw(s.repo, 'worktree', 'prune')
  assert.deepEqual(await s.worktrees.remove(two), { kind: 'removed' })
  assert.equal(await exists(left), false)
  assert.equal(await fs.readFile(path.join(modules, 'dep.txt'), 'utf8'), 'kept\n')
  assert.deepEqual(await takenNames(s.repo), [])
})

test('files left in what was a worktree are told as files, beside what its git branch has, and an empty folder as the branch alone', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'b.txt', 'B\n')
  await s.worktrees.commit(info, 'add b')
  await s.put(folder, 'c.txt', 'C\n')
  await fs.rm(path.join(folder, '.git'))
  s.raw(s.repo, 'worktree', 'prune')

  // What its git branch checked out and one file more, which git can no longer tell from changes: three files, and the
  // commit that the main folder lacks.
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 3, commits: 1 })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'left', files: 3, commits: 1 })
  assert.equal(await exists(path.join(folder, 'c.txt')), true)

  // With nothing left in the folder, what is said is what its git branch has: the file that commit added.
  await fs.rm(folder, { recursive: true })
  await fs.mkdir(folder)
  assert.equal((await s.worktrees.state(info)).gone, 'left')
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1 })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(folder), false)
  assert.equal(appBranches(s), '')
})

test('a worktree the person locked goes only on their word', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  s.raw(s.repo, 'worktree', 'lock', '--reason', '留着，别删', folder)
  // Nothing in it would be lost, and still it is theirs to keep: it is told as locked, with what they wrote, and stays.
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'locked', reason: '留着，别删' })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'locked', reason: '留着，别删' })
  assert.equal(await exists(path.join(folder, 'a.txt')), true)

  // Work that would be lost is the first thing said of it; their yes to that is their word for the lock as well.
  await s.put(folder, 'b.txt', 'B\n')
  assert.equal((await s.worktrees.remove(info)).kind, 'unmerged')
  await fs.rm(path.join(folder, 'b.txt'))
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(folder), false)
  assert.equal(appBranches(s), '')
  assert.deepEqual(await takenNames(s.repo), [])

  // One that is not locked, with nothing of its own, would go unasked.
  const free = await s.worktrees.create(s.repo, 'two')
  assert.deepEqual(await s.worktrees.removable(free), { kind: 'removed' })
  assert.equal(await exists(s.worktrees.folderOf(free)), true)
})

test('a locked worktree that is one no more goes on the word of the person as well, and git keeps nothing of it', withGit, async (t) => {
  const s = await scratch(t)
  /** The worktrees git knows of, the main folder among them. */
  const known = (): number => s.raw(s.repo, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter((line) => line.startsWith('worktree ')).length

  // Locked, and then left without its .git file, with a commit on its git branch: git does not prune a locked one.
  const one = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(one)
  await s.put(folder, 'b.txt', 'B\n')
  await s.worktrees.commit(one, 'add b')
  s.raw(s.repo, 'worktree', 'lock', '--reason', '留着', folder)
  await fs.rm(path.join(folder, '.git'))
  s.raw(s.repo, 'worktree', 'prune')
  assert.equal(known(), 2)
  // What would be lost is what is said of it, as of one that stands; the yes to that is the word for the lock as well.
  assert.deepEqual(await s.worktrees.remove(one), { kind: 'left', files: 2, commits: 1 })
  assert.deepEqual(await s.worktrees.remove(one, { discard: true }), { kind: 'removed' })
  assert.equal(await exists(folder), false)
  assert.equal(known(), 1)
  assert.equal(appBranches(s), '')

  // Its folder gone, with nothing that would be lost: asked about as locked, as one that stands is, and nothing is touched until then.
  const two = await s.worktrees.create(s.repo, 'two')
  s.raw(s.repo, 'worktree', 'lock', s.worktrees.folderOf(two))
  await fs.rm(s.worktrees.folderOf(two), { recursive: true, force: true })
  assert.deepEqual(await s.worktrees.removable(two), { kind: 'locked', reason: '' })
  assert.deepEqual(await s.worktrees.remove(two), { kind: 'locked', reason: '' })
  assert.equal(appBranches(s), 'starbench/two')
  assert.deepEqual(await s.worktrees.remove(two, { discard: true }), { kind: 'removed' })
  assert.equal(known(), 1)
  assert.equal(appBranches(s), '')

  // The folders of the app gone with it: git is asked by the path it knows the worktree by.
  const three = await s.worktrees.create(s.repo, 'three')
  s.raw(s.repo, 'worktree', 'lock', s.worktrees.folderOf(three))
  await fs.rm(path.join(s.repo, '.starbench'), { recursive: true, force: true })
  assert.deepEqual(await s.worktrees.removable(three), { kind: 'locked', reason: '' })
  assert.deepEqual(await s.worktrees.remove(three, { discard: true }), { kind: 'removed' })
  assert.equal(known(), 1)
  assert.equal(appBranches(s), '')

  // In a repository opened through a link, where git knows the worktree by where it really lies.
  const linked = path.join(s.root, 'via link')
  await fs.symlink(s.repo, linked, 'junction')
  s.allowed.add(linked)
  const four = await s.worktrees.create(linked, 'four')
  s.raw(s.repo, 'worktree', 'lock', path.join(s.repo, '.starbench', 'worktrees', 'four'))
  await fs.rm(s.worktrees.folderOf(four), { recursive: true, force: true })
  assert.deepEqual(await s.worktrees.removable(four), { kind: 'locked', reason: '' })
  assert.deepEqual(await s.worktrees.remove(four, { discard: true }), { kind: 'removed' })
  assert.equal(known(), 1)
  assert.equal(appBranches(s), '')

  // Where git will not unlock it, as where something holds the file of the lock open, nothing of it is deleted, and the
  // person is told so in the language of the app, with the command that unlocks it.
  const five = await s.worktrees.create(s.repo, 'five')
  const left = s.worktrees.folderOf(five)
  await s.put(left, 'c.txt', 'C\n')
  s.raw(s.repo, 'worktree', 'lock', left)
  await fs.rm(path.join(left, '.git'))
  const stubborn = answering(s, { 'worktree unlock': { code: 1, stdout: '', stderr: "error: unable to unlink '.git/worktrees/five/locked': Permission denied" } })
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: stubborn }).remove(five, { discard: true }), (err: unknown) => {
    assert.ok(err instanceof Explained, String(err))
    assert.match(err.told, /^没能解开这个 worktree 的锁，所以还什么都没删。/)
    assert.match(err.told, /\ngit worktree unlock ".+five"\ngit 的原话：error: unable to unlink/)
    return true
  })
  assert.equal(await exists(path.join(left, 'c.txt')), true)
  assert.equal(appBranches(s), 'starbench/five')
  assert.deepEqual(await s.worktrees.remove(five, { discard: true }), { kind: 'removed' })
  assert.equal(known(), 1)
  assert.equal(appBranches(s), '')
  assert.deepEqual(await takenNames(s.repo), [])
})

test('where nobody can tell whether a worktree is locked, nothing of it is deleted', withGit, async (t) => {
  const s = await scratch(t)
  // As where another program holds a lock open: git reads the lock of every worktree to list them, and stops.
  const blind = new Worktrees({ whereIs, usedBy, git: answering(s, { 'worktree list': { code: 128, stdout: '', stderr: "fatal: failed to read '.git/worktrees/one/locked': Permission denied" } }) })
  const unknown = (err: unknown): boolean => {
    assert.ok(err instanceof Explained, String(err))
    assert.match(err.told, /^没能确认这个 worktree 有没有被锁住，所以还什么都没删。.*\ngit 的原话：fatal: failed to read/s)
    return true
  }

  // One that stands, locked, with a change: the question is asked, and on the yes nothing is deleted, which is said in the language of the app.
  const one = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(one), 'b.txt', 'B\n')
  s.raw(s.repo, 'worktree', 'lock', s.worktrees.folderOf(one))
  assert.deepEqual(await blind.remove(one), { kind: 'unmerged', files: 1, commits: 0 })
  await assert.rejects(blind.remove(one, { discard: true }), unknown)
  assert.equal(await exists(path.join(s.worktrees.folderOf(one), 'b.txt')), true)
  assert.equal(appBranches(s), 'starbench/one')

  // One whose folder is gone, locked, with nothing that would be lost: said before anything is done, as the deleting of a workspace asks it.
  const two = await s.worktrees.create(s.repo, 'two')
  s.raw(s.repo, 'worktree', 'lock', s.worktrees.folderOf(two))
  await fs.rm(s.worktrees.folderOf(two), { recursive: true, force: true })
  assert.equal((await blind.state(two)).gone, 'missing')
  await assert.rejects(blind.removable(two), unknown)
  await assert.rejects(blind.remove(two), unknown)
  assert.equal(appBranches(s), 'starbench/one starbench/two')

  // Git takes whatever is called so for the lock. It cannot be read where it is a folder.
  const three = await s.worktrees.create(s.repo, 'three')
  const lock = path.join(s.repo, '.git', 'worktrees', 'three', 'locked')
  await fs.mkdir(lock)
  const listed = new Worktrees({ whereIs, usedBy, git: answering(s, { 'worktree list': { code: 0, stdout: '', stderr: '' } }) })
  for (const ask of [() => listed.removable(three), () => listed.remove(three)]) {
    await assert.rejects(ask(), (err: unknown) => err instanceof Explained && err.message.startsWith(`${lock} could not be read (EISDIR). `) && /^没能确认这个 worktree 有没有被锁住，所以还什么都没删。[^\n]*$/.test(err.told))
  }
  assert.equal(await exists(path.join(s.worktrees.folderOf(three), 'a.txt')), true)
  await fs.rmdir(lock)
  for (const info of [one, two, three]) assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual([appBranches(s), await takenNames(s.repo)], ['', []])
})

test('a file that lies where a worktree was is left alone when its conversation goes', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await fs.rm(folder, { recursive: true })
  await fs.writeFile(folder, 'theirs')
  assert.equal((await s.worktrees.state(info)).gone, 'missing')
  for (const opts of [undefined, { discard: true }]) assert.deepEqual(await s.worktrees.remove(info, opts), { kind: 'removed' })
  assert.equal(await fs.readFile(folder, 'utf8'), 'theirs')
  // Git forgets a worktree only where nothing lies at its place, and keeps its git branch until then.
  assert.deepEqual(worktreesOf(s), ['one, not found', 'repo'])
  assert.equal(appBranches(s), 'starbench/one')
  // With the file out of the way, the person can have both go, and the name is free again.
  await fs.rm(folder)
  s.raw(s.repo, 'worktree', 'remove', folder)
  s.raw(s.repo, 'branch', '-q', '-D', 'starbench/one')
  await s.worktrees.create(s.repo, 'one')
  assert.deepEqual(worktreesOf(s), ['one', 'repo'])
})

test('git is made to forget the worktree that is deleted, and none of the others it does not find', withGit, async (t) => {
  const ways: Record<string, (folder: string) => Promise<unknown>> = {
    'it is as it was': async () => {},
    'its folder was deleted': (folder) => fs.rm(folder, { recursive: true }),
    'the folders around it were deleted as well': (folder) => fs.rm(path.join(folder, '..', '..'), { recursive: true }),
    'an empty folder is left': (folder) => fs.rm(folder, { recursive: true }).then(() => fs.mkdir(folder))
  }
  const s = await scratch(t)
  const connect = await onADrive(s)
  // Another one of the app's, whose conversation stays, and whose folder was deleted.
  const other = await s.worktrees.create(s.repo, 'other')
  await fs.rm(s.worktrees.folderOf(other), { recursive: true })
  // Opened through a link, a repository has its worktrees known to git by where they really lie.
  const linked = path.join(s.root, 'via link')
  await fs.symlink(s.repo, linked, 'junction')
  s.allowed.add(linked)

  const old = new Worktrees({ whereIs, usedBy, git: oldGit(s) })
  const each = Object.entries(ways)
  const tried = [[s.worktrees, s.repo, undefined, each], [s.worktrees, linked, { discard: true }, each.slice(1, 3)], [old, s.repo, undefined, each.slice(0, 2)]] as const
  for (const [worktrees, repo, opts, some] of tried) {
    for (const [way, leave] of some) {
      const said = `${way}, ${path.basename(repo)}, ${worktrees === old ? 'old git' : 'git'}`
      const info = await worktrees.create(repo, 'one')
      assert.deepEqual(worktreesOf(s), ['mine, not found', 'one', 'other, not found', 'repo'], said)
      await leave(worktrees.folderOf(info))
      assert.deepEqual(await worktrees.remove(info, opts), { kind: 'removed' }, said)
      assert.deepEqual(worktreesOf(s), ['mine, not found', 'other, not found', 'repo'], said)
      assert.equal(appBranches(s), 'starbench/other', said)
    }
  }
  assert.equal(await connect(), AS_IT_WAS)
  assert.deepEqual(await s.worktrees.remove(other), { kind: 'removed' })
  assert.deepEqual(worktreesOf(s), ['mine', 'repo'])
  assert.equal(appBranches(s), '')
})

test('where git cannot be made to forget one worktree alone, it keeps what it knows, and the git branch stays', withGit, async (t) => {
  // It knows two at that place, and either can be this one.
  const s = await scratch(t)
  const one = await s.worktrees.create(s.repo, 'one')
  await s.worktrees.create(s.repo, 'two')
  await s.put(path.join(s.repo, '.git', 'worktrees', 'two'), 'gitdir', `${forShell(path.join(s.worktrees.folderOf(one), '.git'))}\n`)
  await fs.rm(s.worktrees.folderOf(one), { recursive: true })
  assert.deepEqual(await s.worktrees.remove(one), { kind: 'removed' })
  assert.deepEqual(worktreesOf(s), ['one, not found', 'one, not found', 'repo'])
  assert.equal(appBranches(s), 'starbench/one starbench/two')

  // It fails at it, which is said.
  const other = await scratch(t)
  const last = await other.worktrees.create(other.repo, 'last')
  await fs.rm(other.worktrees.folderOf(last), { recursive: true })
  const failing = answering(other, { 'worktree remove': { code: 128, stdout: '', stderr: 'fatal: not now' } })
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: failing }).remove(last), /not now/)
  assert.deepEqual(worktreesOf(other), ['last, not found', 'repo'])
  assert.equal(appBranches(other), 'starbench/last')
})

/**
 * All that has git forget a worktree, done once `plant` is: one is deleted that stands, one whose
 * folder is gone, and one that a file lies in the place of, and one that cannot be made is taken
 * back. Resolves with what came of each, by its name.
 */
async function forgotten(s: Scratch, plant: () => Promise<unknown>): Promise<Record<string, string>> {
  const [stands, gone, file] = [await s.worktrees.create(s.repo, 'stands'), await s.worktrees.create(s.repo, 'gone'), await s.worktrees.create(s.repo, 'file')]
  for (const info of [gone, file]) await fs.rm(s.worktrees.folderOf(info), { recursive: true })
  await fs.writeFile(s.worktrees.folderOf(file), 'theirs')
  commitUnwritable(s)
  await plant()
  const came: Record<string, string> = {}
  const told = async (what: string, ask: () => Promise<unknown>): Promise<void> => {
    came[what] = await ask().then(
      () => 'done',
      (err: unknown) => (err instanceof Error ? err.message : String(err))
    )
  }
  for (const info of [stands, gone, file]) await told(info.name, () => s.worktrees.remove(info, { discard: true }))
  await told('not-made', () => s.worktrees.create(s.repo, 'not-made'))
  return came
}

test('git keeps what it has of every other worktree, also of those that it does not list', withGit, async (t) => {
  const s = await scratch(t)
  // Worktrees of the person's own, which work, each with a file that is staged: for git nothing is
  // written down of where the first lies, or it is empty, or one that it reads before says the same.
  const spoils: Record<string, (record: string) => Promise<unknown>> = {
    missing: (record) => fs.rm(path.join(record, 'gitdir')),
    empty: (record) => fs.writeFile(path.join(record, 'gitdir'), ''),
    twice: async (record) => {
      const before = path.join(path.dirname(record), 'a')
      await fs.mkdir(before)
      for (const name of ['HEAD', 'commondir', 'gitdir']) await fs.copyFile(path.join(record, name), path.join(before, name))
    }
  }
  for (const name of Object.keys(spoils)) {
    const mine = path.join(s.root, name)
    s.raw(s.repo, 'worktree', 'add', '-q', '-b', name, mine)
    await s.put(mine, 'theirs.txt', 'staged')
    s.raw(mine, 'add', 'theirs.txt')
  }
  const came = await forgotten(s, async () => {
    for (const [name, spoil] of Object.entries(spoils)) await spoil(path.join(s.repo, '.git', 'worktrees', name))
  })
  assert.deepEqual([came.stands, came.gone, came.file], ['done', 'done', 'done'])
  assert.match(came['not-made'], /invalid path/)
  assert.equal(appBranches(s), 'starbench/file')
  for (const name of Object.keys(spoils)) assert.equal(s.raw(path.join(s.root, name), 'status', '--porcelain', '--branch').trim(), `## ${name}\nA  theirs.txt`)
})

test('nothing outside of the repository is deleted, though what git keeps of worktrees leads there', withGit, async (t) => {
  // All of it does, by a link of either kind, or some of it, by both. No symbolic link is made where this computer does not let it.
  for (const kinds of [['junction'], ['dir'], ['junction', 'dir']] as const) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const theirs: string[] = []
    const came = await forgotten(s, async () => {
      const records = path.join(s.repo, '.git', 'worktrees')
      if (kinds.length === 1) await fs.rename(records, path.join(s.root, 'as it was'))
      for (const kind of kinds) {
        const files = [await s.put(path.join(outside, kind), 'theirs.txt', 'kept'), await s.put(path.join(outside, kind, 'deeper', 'down'), 'theirs.txt', 'kept')]
        const made = fs.symlink(path.join(outside, kind), kinds.length === 1 ? records : path.join(records, `z-${kind}`), kind)
        await made.then(
          () => theirs.push(...files),
          (err: NodeJS.ErrnoException) => assert.equal(err.code, 'EPERM')
        )
      }
    })
    for (const file of theirs) assert.equal(await fs.readFile(file, 'utf8').catch(() => 'deleted'), 'kept', `${kinds.join(' and ')}: ${JSON.stringify(came)}`)
  }
})

test('a worktree that somebody makes where one was is left alone, as that one is deleted', withGit, async (t) => {
  // After git was asked about the old one, and right before it is told to forget it.
  for (const [words, when] of [['worktree list', 'after'], ['worktree remove', 'before']] as const) {
    const s = await scratch(t)
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    await fs.rm(folder, { recursive: true })
    const theirs = async (): Promise<void> => {
      s.raw(s.repo, 'worktree', 'add', '-q', '-f', '-b', 'theirs', folder)
      await s.put(folder, 'theirs.txt', 'not committed')
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, words, when, theirs) })
    if (words === 'worktree list') assert.deepEqual(await worktrees.remove(info), { kind: 'removed' })
    else await assert.rejects(worktrees.remove(info), /contains modified or untracked files/)
    assert.equal(await fs.readFile(path.join(folder, 'theirs.txt'), 'utf8'), 'not committed', words)
    assert.equal(s.raw(folder, 'status', '--porcelain', '--branch').trim(), '## theirs\n?? theirs.txt', words)
    assert.deepEqual(worktreesOf(s), ['one', 'repo'], words)
    assert.equal(appBranches(s), 'starbench/one', words)
  }
})

test('git is told to forget nothing by way of a link, behind which a worktree of somebody can be', withGit, async (t) => {
  // The link comes to lie there after git has told what it knows, once it is asked about a lock and
  // once to forget the worktree. Theirs is there, or on a drive that is not connected.
  for (const [number, connected] of [[1, true], [1, false], [2, true], [2, false]] as const) {
    const said = `${number}, ${connected}`
    const s = await scratch(t)
    const { holder, outside } = await places(s)
    const info = await s.worktrees.create(s.repo, 'one')
    const theirs = path.join(outside, 'one')
    s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', theirs)
    if (!connected) await fs.rename(theirs, path.join(s.root, 'not connected'))
    await fs.rm(holder, { recursive: true })
    const before = worktreesOf(s)
    let followed: string[] | undefined
    const { realpath } = fs
    t.mock.method(fs, 'realpath', (...args: Parameters<typeof realpath>) => {
      followed?.push(String(args[0]))
      return realpath(...args)
    })
    const meddle = async (): Promise<void> => {
      await fs.symlink(outside, holder, 'junction')
      followed = []
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, 'worktree list', 'after', meddle, number) })
    assert.deepEqual(await worktrees.remove(info), { kind: 'removed' }, said)
    t.mock.restoreAll()
    // Nor does the app follow it, as it can lead to another computer. What git goes by is written out: the
    // repository with its .git, and where each of its worktrees is kept to lie.
    assert.deepEqual(followed?.filter((one) => one.startsWith(path.dirname(holder))), [], said)
    for (const one of new Set(followed)) assert.ok([s.repo, path.join(s.repo, '.git'), outside, path.join(theirs, '.git')].includes(one), `${said}: ${one}`)
    assert.equal((await fs.lstat(holder)).isSymbolicLink(), true, said)
    if (connected) assert.equal(await fs.readFile(path.join(theirs, 'a.txt'), 'utf8'), 'AAA\n', said)
    await fs.rm(holder)
    assert.deepEqual(worktreesOf(s), before, said)
    assert.equal(appBranches(s), 'starbench/one', said)
  }
})

test('a worktree that another conversation works in stays, whatever was said to throwing work away', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const work = await s.put(folder, 'work.txt', 'not committed')
  s.raw(s.repo, 'worktree', 'lock', '--reason', 'mine', folder)
  const by: TreeUser = { id: 'other', title: 'the rail' }
  const asked: unknown[][] = []
  const worktrees = new Worktrees({
    whereIs,
    git: s.git,
    usedBy: async (...args) => {
      asked.push(args)
      return args[1].includes('other') ? null : by
    }
  })
  const used = { kind: 'used', by }
  for (const opts of [undefined, { discard: true }, { discard: true, leaving: ['old'] }]) assert.deepEqual(await worktrees.remove(info, opts), used)
  for (const opts of [undefined, { leaving: ['old'] }]) assert.deepEqual(await worktrees.removable(info, opts), used)
  assert.deepEqual(await worktrees.stays(info, ['old']), used)
  // Nobody is left out who was not named.
  assert.deepEqual(asked, [[], [], ['old'], [], ['old'], ['old']].map((leaving) => [info, leaving]))
  assert.equal(await fs.readFile(work, 'utf8'), 'not committed')
  assert.match(s.raw(s.repo, 'worktree', 'list', '--porcelain'), /^locked mine$/m)
  assert.equal(appBranches(s), 'starbench/one')

  // Once that one is deleted as well, it goes as ever.
  const all = ['old', 'other']
  assert.equal(await worktrees.stays(info, all), null)
  assert.deepEqual(await worktrees.removable(info, { leaving: all }), { kind: 'unmerged', files: 1, commits: 0 })
  assert.deepEqual(await worktrees.remove(info, { leaving: all }), { kind: 'unmerged', files: 1, commits: 0 })
  assert.deepEqual(await worktrees.remove(info, { discard: true, leaving: all }), { kind: 'removed' })
  assert.deepEqual(worktreesOf(s), ['repo'])
  assert.equal(appBranches(s), '')
})

test('who else works in a worktree is asked once all before it is done, and again right before anything is deleted', withGit, async (t) => {
  const s = await scratch(t)
  const order: string[] = []
  const noted = new Worktrees({
    whereIs,
    git: s.git,
    usedBy: async () => {
      order.push('asked')
      return null
    }
  })
  const first = await noted.create(s.repo, 'first')
  // A conversation that is about to work there, whose worktree is being made, is not missed.
  await Promise.all([noted.create(s.repo, 'second').then(() => order.push('made')), noted.remove(first)])
  assert.deepEqual(order, ['made', 'asked', 'asked'])

  // After that, only the changes are asked for, and what it is at. A file can be saved at any moment, and is not seen once they are told.
  const third = await noted.create(s.repo, 'third')
  const folderOfThird = noted.folderOf(third)
  const asked: string[] = []
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const note = async <T>(args: readonly string[], call: () => Promise<T>): Promise<T> => {
      if (await exists(folderOfThird)) asked.push(args[0])
      return call()
    }
    return { run: (args, opts) => note(args, () => real.run(args, opts)), read: (args, opts) => note(args, () => real.read(args, opts)) }
  }
  const inOrder = new Worktrees({ whereIs, git: { at } as unknown as Git, usedBy: async () => (asked.push('who'), null) })
  assert.deepEqual(await inOrder.remove(third), { kind: 'removed' })
  assert.deepEqual([asked[0], asked.slice(-3), asked.filter((one) => one === 'status').length], ['who', ['who', 'status', 'rev-parse'], STATUSES])

  // In what was left of one, nothing else tells of its files. So they are counted after that.
  const left = await noted.create(s.repo, 'left')
  for (const name of ['.git', 'a.txt']) await fs.rm(path.join(noted.folderOf(left), name))
  let times = 0
  const savedLate = new Worktrees({
    whereIs,
    git: s.git,
    usedBy: async () => {
      if (++times === 2) await s.put(noted.folderOf(left), 'late.txt', 'x\n')
      return null
    }
  })
  assert.deepEqual(await savedLate.remove(left), { kind: 'left', files: 1, commits: 0 })
  assert.equal(await fs.readFile(path.join(noted.folderOf(left), 'late.txt'), 'utf8'), 'x\n')
  assert.deepEqual(await savedLate.remove(left, { discard: true }), { kind: 'removed' })
  // What lies in its place by then is not gone into, be it a folder of somebody else or a link.
  const { outside } = await places(s)
  for (const ask of ['removable', 'remove'] as const) {
    for (const link of [false, true]) {
      const info = await noted.create(s.repo, 'swapped')
      const [folder, aside] = [noted.folderOf(info), path.join(s.root, 'aside')]
      for (const name of ['.git', 'a.txt']) await fs.rm(path.join(folder, name))
      const swap = async (): Promise<void> => {
        await fs.rename(folder, aside)
        if (link) await fs.symlink(outside, folder, 'junction')
        else await s.put(folder, 'theirs.txt', 'x\n')
      }
      const meddled = new Worktrees({ whereIs, usedBy, git: meddling(s, 'rev-parse --verify', 'after', swap) })
      const entered: string[] = []
      const { readdir } = fs
      t.mock.method(fs, 'readdir', (...args: unknown[]) => (entered.push(String(args[0])), (readdir as (...all: unknown[]) => Promise<unknown>)(...args)))
      await assert.rejects(meddled[ask](info), explained(/^Nothing was deleted: the folder of the worktree \(.*swapped\) is another one by now/), `${ask}, ${link}`)
      t.mock.restoreAll()
      assert.deepEqual(entered.filter((one) => one.startsWith(folder)), [], `${ask}, ${link}`)
      await (link ? fs.unlink(folder) : fs.rm(folder, { recursive: true }))
      await fs.rename(aside, folder)
      assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
    }
  }

  const unclear = new Explained('in English', '中文')
  for (const discard of [false, true]) {
    // Once they have said yes, it is unlocked first, which takes a while as well.
    if (discard) {
      const info = await s.worktrees.create(s.repo, 'unlocked')
      s.raw(s.repo, 'worktree', 'lock', s.worktrees.folderOf(info))
      const by: TreeUser = { id: 'other', title: 'the rail' }
      let late = false
      const git = meddling(s, 'worktree unlock', 'after', async () => (late = true))
      assert.deepEqual(await new Worktrees({ whereIs, git, usedBy: async () => (late ? by : null) }).remove(info, { discard }), { kind: 'used', by })
      assert.equal(await exists(path.join(s.worktrees.folderOf(info), 'a.txt')), true)
      assert.deepEqual(await s.worktrees.remove(info, { discard }), { kind: 'removed' })
    }
    for (const [answer, words] of [['used', 'rev-parse --verify'], ['unclear', 'rev-parse --verify'], ['unclear', '']] as const) {
      const name = `${discard ? 'yes' : 'no'}-${answer}${words ? '' : '-first'}`
      const info = await s.worktrees.create(s.repo, name)
      const folder = s.worktrees.folderOf(info)
      if (discard) s.raw(s.repo, 'worktree', 'lock', folder)
      const by: TreeUser = { id: 'other', title: 'the rail' }
      // It begins to work there, or cannot be told any more, while git tells how the worktree stands.
      let late = !words
      const git = words ? meddling(s, words, 'after', async () => (late = true)) : s.git
      const worktrees = new Worktrees({ whereIs, git, usedBy: async () => (!late ? null : answer === 'used' ? by : Promise.reject(unclear)) })
      if (answer === 'used') assert.deepEqual(await worktrees.remove(info, { discard }), { kind: 'used', by }, name)
      else await assert.rejects(worktrees.remove(info, { discard }), unclear, name)
      if (!words) await assert.rejects(worktrees.removable(info), unclear, name)
      assert.equal(await exists(path.join(folder, 'a.txt')), true, name)
      assert.equal(await exists(path.join(s.repo, '.git', 'worktrees', name, 'locked')), discard, name)
    }
  }
  assert.equal(appBranches(s), ['no-unclear', 'no-unclear-first', 'no-used', 'second', 'yes-unclear', 'yes-unclear-first', 'yes-used'].map((name) => `starbench/${name}`).join(' '))

  // Where the repository is not looked at, that is told, and nobody is asked.
  const away = new Worktrees({ git: s.git, whereIs: async () => 'moved', usedBy: async () => assert.fail('asked') })
  const info = { repo: s.repo, name: 'second', base: first.base }
  for (const told of [await away.stays(info, []), await away.removable(info), await away.remove(info, { discard: true })]) assert.deepEqual(told, { kind: 'unchecked', why: 'moved', repo: s.repo })
})

test('what lies behind a link is no worktree of the app, and nothing of it is deleted, whatever is answered', withGit, async (t) => {
  // Each puts something behind the link by the name of the worktree, and resolves with what has to be there afterwards.
  const behind: Record<string, (s: Scratch, outside: string) => Promise<string>> = {
    'a folder with files': (s, outside) => s.put(path.join(outside, 'one'), 'theirs.txt', 'kept'),
    'a folder with nothing but folders in it': async (_s, outside) => {
      const deeper = path.join(outside, 'one', 'deeper')
      await fs.mkdir(deeper, { recursive: true })
      return deeper
    },
    'a file': (s, outside) => s.put(outside, 'one', 'kept'),
    "the person's own worktree of the same repository": (s, outside) => {
      s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', path.join(outside, 'one'))
      return s.put(path.join(outside, 'one'), 'theirs.txt', 'not committed')
    }
  }
  for (const [what, put] of Object.entries(behind)) {
    const s = await scratch(t)
    const { holder, outside } = await places(s)
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    await fs.rm(holder, { recursive: true })
    s.raw(s.repo, 'worktree', 'prune')
    await fs.symlink(outside, holder, 'junction')
    const kept = await put(s, outside)

    // Taken neither for the worktree nor for what was left of it: what was at its place is gone.
    assert.equal((await s.worktrees.state(info)).gone, 'missing', what)
    await assert.rejects(s.git.at(s.repo, folder).run(['status']), refused(/no worktree of this repository.*by way of a link/), what)
    await assert.rejects(s.worktrees.commit(info, 'not there'), /^Error: Not committed\. The folder of this worktree is no longer there/, what)
    assert.deepEqual(await s.worktrees.merge(info, 'not there'), { kind: 'gone', folder: 'missing' }, what)

    const nothing = explained(/^Nothing was deleted: .*worktrees is a link to .*outside\. .*Rename the link, or delete the link alone and nothing it leads to, and delete again/)
    await assert.rejects(s.worktrees.removable(info), nothing, what)
    await assert.rejects(s.worktrees.remove(info), nothing, what)
    await assert.rejects(s.worktrees.remove(info, { discard: true }), nothing, what)
    assert.equal(await exists(kept), true, what)
    assert.equal((await fs.lstat(holder)).isSymbolicLink(), true, what)
    assert.equal(appBranches(s), 'starbench/one', `${what}: its git branch is not deleted either`)

    // With the link out of the way it goes as one whose folder is missing, and what lay behind the link stays.
    await fs.rm(holder)
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' }, what)
    assert.equal(await exists(kept), true, what)
    assert.equal(appBranches(s), '', what)
  }
})

test('the folder of the app and the folder of one worktree are looked at for links as well', withGit, async (t) => {
  for (const own of [false, true]) {
    const s = await scratch(t)
    const { app, outside } = await places(s)
    const info = await s.worktrees.create(s.repo, 'one')
    const link = own ? s.worktrees.folderOf(info) : app
    await fs.rm(link, { recursive: true })
    const kept = await s.put(own ? outside : path.join(outside, 'worktrees', 'one'), 'theirs.txt', 'kept')
    await fs.symlink(outside, link, 'junction')
    assert.equal((await s.worktrees.state(info)).gone, 'missing')
    await assert.rejects(s.worktrees.removable(info), explained(/^Nothing was deleted/))
    await assert.rejects(s.worktrees.remove(info, { discard: true }), explained(/^Nothing was deleted/))
    assert.equal(await fs.readFile(kept, 'utf8'), 'kept')
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true)
  }
})

test('a link that Node does not know is told as one where a worktree is made, and where one is deleted', windowsGit, async (t) => {
  const s = await scratch(t)
  const link = (await linkKinds(s.root)).find(([kind]) => kind === 'a junction by the volume')?.[1]
  if (!link) return t.skip('this drive has no number')
  const { app, holder, outside } = await places(s)
  const [own, aside, nothing] = [path.join(holder, 'one'), path.join(s.root, 'aside'), path.join(s.root, 'nothing')]
  for (const at of [app, holder, own]) {
    for (const target of [outside, nothing]) {
      await fs.mkdir(path.dirname(at), { recursive: true })
      await link(target, at)
      await assert.rejects(s.worktrees.create(s.repo, 'one'), at === own ? /there already/ : explained(/^The worktree was not made: .* is a link/), `${at}, ${target}`)
      await dropLink(at)
      await fs.rm(app, { recursive: true, force: true })
    }
  }
  assert.deepEqual(await fs.readdir(outside), [])

  const info = await s.worktrees.create(s.repo, 'one')
  for (const at of [app, holder, own]) {
    await fs.rename(at, aside)
    // There is a worktree by that name behind it, as far as its files tell.
    const behind = path.join(outside, path.relative(at, own))
    await fs.cp(path.join(aside, path.relative(at, own)), behind, { recursive: true })
    await s.put(behind, 'theirs.txt', 'kept')
    for (const target of [outside, nothing]) {
      const said = `${at}, ${target}`
      await link(target, at)
      assert.equal((await s.worktrees.state(info)).gone, 'missing', said)
      for (const opts of [undefined, { discard: true }]) await assert.rejects(s.worktrees.remove(info, opts), explained(/^Nothing was deleted: .* is a link/), said)
      assert.equal(await fs.readFile(path.join(behind, 'theirs.txt'), 'utf8'), 'kept', said)
      // It is still there, and goes as a link.
      await dropLink(at)
    }
    await fs.rename(aside, at)
    for (const name of await fs.readdir(outside)) await fs.rm(path.join(outside, name), { recursive: true })
  }
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
})

test('a link that comes to lie there as git forgets a worktree is not gone through, and stays', withGit, async (t) => {
  const s = await scratch(t)
  const { holder, outside } = await places(s)
  const kept = await s.put(path.join(outside, 'one'), 'theirs.txt', 'kept')
  const info = await s.worktrees.create(s.repo, 'one')
  const meddle = async (): Promise<void> => {
    await fs.rm(holder, { recursive: true, force: true })
    await fs.symlink(outside, holder, 'junction')
  }
  const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, 'worktree remove', 'after', meddle) })
  assert.deepEqual(await worktrees.remove(info), { kind: 'removed' })
  assert.equal(await fs.readFile(kept, 'utf8'), 'kept')
  // Deleting it as an empty folder of the app's would delete the link, whatever lies behind it.
  assert.equal((await fs.lstat(holder)).isSymbolicLink(), true)
})

test('a link that comes to lie there right before a worktree is deleted is found, and nothing is deleted', withGit, async (t) => {
  // After git told what is changed, after it told last of all what the worktree is at, and after
  // the last file was looked for in what it keeps of that.
  const moments: Record<string, [said: RegExp, at: (s: Scratch, meddle: () => Promise<void>) => Git]> = {
    'what is changed': [/^This folder is no worktree of this repository/, (s, meddle) => meddling(s, 'status', 'after', meddle, STATUSES)],
    'what it is at': [/one[\\/]\.git cannot be read right now/, (s, meddle) => meddling(s, 'rev-parse --verify --quiet HEAD^{commit}', 'after', meddle, 2)],
    'what git keeps of it': [
      /^Nothing was deleted: .*worktrees is a link to .*outside/,
      (s, meddle) => {
        const { lstat } = fs
        let looked = 0
        s.checks.push(() => assert.equal(looked, 2))
        t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
          try {
            return await (lstat as (...all: unknown[]) => Promise<unknown>)(...args)
          } finally {
            if (String(args[0]).endsWith(path.join('rebase-apply', 'autostash')) && ++looked === 2) await meddle()
          }
        })
        return s.git
      }
    ]
  }
  for (const [moment, [said, at]] of Object.entries(moments)) {
    const s = await scratch(t)
    const { holder, outside } = await places(s)
    const info = await s.worktrees.create(s.repo, 'one')
    // Its folder goes, and what git knew of it, and a worktree the person made lies behind a link.
    const theirs = path.join(outside, 'one')
    const meddle = async (): Promise<void> => {
      await fs.rm(holder, { recursive: true })
      s.raw(s.repo, 'worktree', 'prune')
      s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', theirs)
      await s.put(theirs, '.env', 'SETTING=1')
      await s.put(path.join(s.repo, '.git', 'info'), 'exclude', '.env\n')
      await fs.symlink(outside, holder, 'junction')
    }
    try {
      await assert.rejects(new Worktrees({ whereIs, usedBy, git: at(s, meddle) }).remove(info), explained(said), moment)
    } finally {
      t.mock.restoreAll()
    }
    assert.equal(await fs.readFile(path.join(theirs, '.env'), 'utf8'), 'SETTING=1')
    assert.match(s.raw(s.repo, 'worktree', 'list'), /\[mine\]/)
  }
})

test('a worktree is not taken away any further where its repository is not looked at by then', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // After git told what is changed, and before anything is deleted.
  let where: 'there' | 'moved' = 'there'
  const git = meddling(s, 'status', 'after', async () => {
    where = 'moved'
  })
  for (const opts of [undefined, { discard: true }]) {
    where = 'there'
    await assert.rejects(new Worktrees({ git: opts ? meddling(s, 'worktree list', 'after', async () => (where = 'moved')) : git, usedBy, whereIs: async () => where }).remove(info, opts), explained(/does not lead where it did/))
    assert.equal(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), 'AAA\n')
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['one', 'repo'], 'starbench/one'])
  }
  // As its folder is deleted. Git is not asked about anything after that.
  await assert.rejects(new Worktrees({ git: s.git, usedBy, whereIs: async () => ((await exists(folder)) ? 'there' : 'moved') }).remove(info), explained(/does not lead where it did/))
  assert.deepEqual([await exists(folder), worktreesOf(s), appBranches(s)], [false, ['one, not found', 'repo'], 'starbench/one'])
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])
})

test('what is left of a worktree is counted, be its names no text, and nothing beside it by those names', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  for (let i = 0; i < 5; i++) await s.put(outside, `${i}.txt`, 'x')
  const info = await s.worktrees.create(s.repo, 'one')
  const left = s.worktrees.folderOf(info)
  // What is left is only a folder and a file whose names are no text, as git checks them out.
  for (const name of ['.git', 'a.txt']) await fs.rm(path.join(left, name))
  const odd = path.join(s.root, 'odd')
  await fs.mkdir(odd)
  const commit = ['blob', 'mark :1', 'data 5', 'inner', 'commit refs/heads/main', 'committer Scratch <scratch@example.invalid> 0 +0000', 'data 0']
  const input = [...commit, 'M 100644 :1 "d\\355\\240\\200/a.txt"', 'M 100644 :1 "f\\355\\240\\200.txt"', ''].join('\n')
  const run = (args: string[], given = ''): unknown =>
    execFileSync(program!, args, { cwd: odd, env: gitEnv(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }), input: given, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
  run(['init', '-q', '-b', 'main', '.'])
  run(['fast-import', '--quiet'], input)
  try {
    run(['reset', '-q', '--hard'])
  } catch {
    return t.skip('this system has no such names')
  }
  await fs.rm(path.join(odd, '.git'), { recursive: true, maxRetries: 10, retryDelay: 200 })
  await fs.rename(odd, path.join(left, 'odd'))
  const told = `d${String.fromCharCode(0xfffd).repeat(3)}`
  if (!(await fs.readdir(path.join(left, 'odd'))).includes(told)) return t.skip('this system has no such names')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 2, commits: 0 })
  const beside = path.join(left, 'odd', told)
  await fs.symlink(outside, beside, 'junction')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 2, commits: 0 })
  await fs.unlink(beside)

  // A real folder of that name, be it empty, says nothing of the one beside it. It is gone into once.
  await fs.mkdir(beside)
  const half = path.join(left, 'half')
  await fs.mkdir(half)
  await fs.rename(path.join(left, 'odd'), path.join(half, 'odd'))
  const empty = await s.worktrees.removable(info)
  assert.deepEqual(empty, { kind: 'left', files: 3, commits: 0 })
  assert.deepEqual(await s.worktrees.remove(info), empty, 'it is asked about first')
  for (const name of ['1.txt', '2.txt', '3.txt']) await s.put(path.join(half, 'odd', told), name, 'x')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 5, commits: 0 })
  await fs.rm(path.join(half, 'odd', told), { recursive: true })
  await fs.rename(path.join(half, 'odd'), path.join(left, 'odd'))
  await fs.rmdir(half)
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 2, commits: 0 })

  // A folder that cannot be opened may hold anything, and so may what cannot be looked at.
  const closed = path.join(left, 'closed')
  await fs.mkdir(closed)
  await fs.symlink(outside, path.join(left, 'cloud'), 'junction')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 2, commits: 0 })
  for (const [name, at] of [['readdir', closed], ['lstat', path.join(left, 'cloud')]] as const) {
    const real = fs[name] as (...args: unknown[]) => unknown
    const mocked = t.mock.method(fs, name, async (...args: unknown[]) => {
      if (String(args[0]) === at) throw Object.assign(new Error('closed'), { code: 'EPERM' })
      return real.apply(fs, args)
    })
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'left', files: 3, commits: 0 }, name)
    mocked.mock.restore()
  }
})
