// Commits that only what git keeps of a worktree (its record) names: those that were made there on
// no git branch, and what was put aside as a merge or a rebase was begun. They count as work of the
// worktree, be its folder there or not, and none of them is lost unasked. Tried with git itself.

import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { Git, GitAt } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { hold } from './hold.ts'
import { STATUSES, answering, appBranches, began, exists, feed, forShell, heldWhile, inTable, meddling, refused, scratch, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

const BRANCH = 'starbench/one'
const HEAD = 'worktrees/one/HEAD'

/** Commits a new file in a worktree, and resolves with the commit. */
async function commit(s: Scratch, folder: string, name: string): Promise<string> {
  await s.put(folder, name, `${name}\n`)
  s.raw(folder, 'add', name)
  s.raw(folder, 'commit', '-q', '-m', name)
  return s.raw(folder, 'rev-parse', 'HEAD').trim()
}

/** A worktree with three commits that the main folder has as well. */
async function merged(s: Scratch): Promise<{ info: WorktreeInfo; folder: string; record: string }> {
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  for (const name of ['1.txt', '2.txt', '3.txt']) await commit(s, folder, name)
  s.raw(s.repo, 'merge', '-q', '--ff-only', BRANCH)
  return { info, folder, record: path.join(s.repo, '.git', 'worktrees', 'one') }
}

const detach = (s: Scratch, folder: string, at = 'HEAD'): string => s.raw(folder, 'checkout', '-q', '--detach', at)
/** A rebase that stops after the last commit, which stays the same. */
async function rebase(s: Scratch, folder: string, ...flags: string[]): Promise<void> {
  assert.throws(() => s.raw(folder, 'rebase', '-q', ...flags, '-x', 'false', 'HEAD~1'))
  await began(s, 'rebase')
}
/** Git as it is, but that it lists its worktrees just once. After that, `late` is done. */
function listsOnce(s: Scratch, late: () => unknown): Git {
  let lists = 0
  s.checks.push(() => assert.equal(lists, 2))
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const run: GitAt['run'] = async (args, opts) => {
      if (!args.join(' ').startsWith('worktree list') || lists++ === 0) return real.run(args, opts)
      await late()
      return { code: 128, stdout: '', stderr: 'fatal: no' }
    }
    return { run, read: (args, opts) => real.read(args, opts) }
  }
  return { at } as unknown as Git
}
const notRead = (...names: string[]) => refused(new RegExp(`^Git was not run: .*\\.git[\\\\/]${names.join('[\\\\/]')} cannot be read right now`))

test('what was committed in a worktree on no git branch counts, and is asked about, be its folder there or not', withGit, async (t) => {
  /** What is done there, and how many commits come of it that are nowhere else. Each adds a file. */
  const cases: Record<string, [act: (s: Scratch, folder: string) => Promise<unknown>, commits: number]> = {
    'at its last commit, with one more': [async (s, folder) => (detach(s, folder), commit(s, folder, 'a1.txt')), 1],
    'at an earlier one, with two more': [async (s, folder) => (detach(s, folder, 'HEAD~2'), await commit(s, folder, 'a1.txt'), commit(s, folder, 'a2.txt')), 2],
    'in the middle of a rebase': [async (s, folder) => (await rebase(s, folder), commit(s, folder, 'a1.txt')), 1],
    'in the middle of a bisect': [async (s, folder) => (s.raw(folder, 'bisect', 'start', 'HEAD', 'HEAD~3'), await began(s, 'bisect'), commit(s, folder, 'a1.txt')), 1],
    'in a ref that is only for the worktree': [async (s, folder) => (detach(s, folder), await commit(s, folder, 'a1.txt'), s.raw(folder, 'update-ref', 'refs/worktree/mine', 'HEAD')), 1],
    // Somebody else's work has nothing to do with it, though git says that it has nothing in common with the main folder.
    'on a commit without one before it': [
      async (s, folder) => {
        detach(s, folder, s.raw(folder, 'commit-tree', '-m', 'first of its own', 'HEAD~2^{tree}').trim())
        s.raw(folder, 'tag', 'theirs')
        await commit(s, folder, 'a1.txt')
      },
      1
    ]
  }
  for (const [what, [act, commits]] of Object.entries(cases)) {
    const s = await scratch(t)
    const { info, folder } = await merged(s)
    await act(s, folder)
    const at = s.raw(folder, 'rev-parse', 'HEAD').trim()
    assert.match(s.raw(s.repo, 'worktree', 'list', '--porcelain'), new RegExp(`^HEAD ${at}\r?\ndetached\r?$`, 'm'), what)
    for (const gone of [false, true]) {
      const said = `${what}, ${gone}`
      if (gone) await fs.rm(folder, { recursive: true })
      const state = await s.worktrees.state(info)
      const files = what.startsWith('on a commit') ? 0 : commits
      assert.deepEqual([state.ahead, state.uncommitted, state.files.map((file) => file.path).sort()], [commits, 0, ['a1.txt', 'a2.txt'].slice(0, files)], said)
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'unmerged', files, commits }, said)
      assert.deepEqual([s.raw(s.repo, 'rev-parse', HEAD).trim(), await exists(path.join(folder, 'a1.txt'))], [at, !gone], said)
    }
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, what)
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''], what)
  }

  // Files that its git branch has changed as well are told once.
  for (const gone of [false, true]) {
    const s = await scratch(t)
    const { info, folder } = await merged(s)
    await commit(s, folder, 'b.txt')
    detach(s, folder, 'HEAD~1')
    for (const name of ['c.txt', 'b.txt', 'a1.txt']) await commit(s, folder, name)
    if (gone) await fs.rm(folder, { recursive: true })
    const { ahead, files } = await s.worktrees.state(info)
    assert.deepEqual([ahead, files.map((file) => file.path)], [4, ['a1.txt', 'b.txt', 'c.txt']], String(gone))
  }

  // They are merged as any others, and then they are in the main folder.
  const s = await scratch(t)
  const { info, folder } = await merged(s)
  detach(s, folder)
  const at = await commit(s, folder, 'a1.txt')
  assert.equal((await s.worktrees.merge(info, 'x')).kind, 'merged')
  assert.deepEqual([s.raw(s.repo, 'rev-parse', 'main').trim(), (await s.worktrees.state(info)).ahead], [at, 0])
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
})

test('where a worktree is on no git branch, and all it has is somewhere else as well, it goes unasked', withGit, async (t) => {
  const cases: Record<string, (s: Scratch, folder: string) => Promise<unknown>> = {
    'nothing was committed': async (s, folder) => detach(s, folder),
    'it is at an earlier commit': async (s, folder) => detach(s, folder, 'HEAD~2'),
    'it is in the middle of a rebase': async (s, folder) => rebase(s, folder),
    'there is a tag for it': async (s, folder) => (detach(s, folder), await commit(s, folder, 'a1.txt'), s.raw(folder, 'tag', 'mine')),
    'it is in another branch': async (s, folder) => (detach(s, folder), await commit(s, folder, 'a1.txt'), s.raw(folder, 'branch', 'mine')),
    'it is on another branch': async (s, folder) => (s.raw(folder, 'checkout', '-q', '-b', 'mine'), commit(s, folder, 'a1.txt')),
    'it is on a branch without a commit': async (s, folder) => s.raw(folder, 'symbolic-ref', 'HEAD', 'refs/heads/none'),
    'the main folder is at it, on no branch either': async (s, folder) => (detach(s, folder), detach(s, s.repo, await commit(s, folder, 'a1.txt'))),
    'other branches are broken': async (s, folder) => {
      detach(s, folder)
      const at = await commit(s, folder, 'a1.txt')
      s.raw(folder, 'tag', 'mine')
      const heads = path.join(s.repo, '.git', 'refs', 'heads')
      await fs.writeFile(path.join(heads, 'empty'), '')
      await fs.writeFile(path.join(heads, 'lost'), `${at.replace(/^.{8}/, '12345678')}\n`)
    }
  }
  for (const [what, act] of Object.entries(cases)) {
    for (const gone of [false, true]) {
      const said = `${what}, ${gone}`
      const s = await scratch(t)
      const { info, folder } = await merged(s)
      await act(s, folder)
      // Without a commit, git takes all that is there for new.
      if (what === 'it is on a branch without a commit' && !gone) {
        const { ahead, uncommitted } = await s.worktrees.state(info)
        assert.deepEqual([ahead, uncommitted > 0, (await s.worktrees.remove(info)).kind], [0, true, 'unmerged'])
        continue
      }
      if (gone) await fs.rm(folder, { recursive: true })
      assert.equal((await s.worktrees.state(info)).ahead, 0, said)
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'removed' }, said)
      assert.deepEqual([worktreesOf(s), await exists(folder)], [['repo'], false], said)
    }
  }
})

test('what was put aside as a merge or a rebase was begun counts, be the folder there or not', withGit, async (t) => {
  for (const what of ['rebase', 'MERGE_AUTOSTASH', 'rebase-merge/autostash', 'rebase-apply/autostash']) {
    const s = await scratch(t)
    const { info, folder, record } = await merged(s)
    await s.put(folder, 'a.txt', 'not committed\n')
    if (what === 'rebase') {
      await rebase(s, folder, '--autostash')
    } else {
      const id = s.raw(folder, 'stash', 'create').trim()
      s.raw(folder, 'checkout', '-q', '--', 'a.txt')
      await s.put(record, what, `${id}\n`)
    }
    assert.equal(s.raw(folder, 'status', '--porcelain'), '', what)
    for (const gone of [false, true]) {
      const said = `${what}, ${gone}`
      if (gone) await fs.rm(folder, { recursive: true })
      // Git keeps what was staged in a commit of its own, behind the one of the changes. That is one piece of work, and told as one.
      const kept = { kind: 'unmerged', files: 1, commits: 1 }
      assert.deepEqual((await s.worktrees.state(info)).files.map((file) => file.path), ['a.txt'], said)
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), kept, said)
    }
    const file = path.join(record, ...(what === 'rebase' ? 'rebase-merge/autostash' : what).split('/'))
    const text = await fs.readFile(file, 'utf8')
    const unclear = notRead('worktrees', 'one', '.*(?:AUTOSTASH|autostash)')
    for (const other of ['', 'nothing\n', `${text.trim()}^\n`, '--all\n']) {
      await fs.writeFile(file, other)
      for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), unclear, `${what}: ${other}`)
    }
    // Nor can it be told what something else than a commit is worth.
    await fs.writeFile(file, `${s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()}\n`)
    for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), notRead('objects'), what)
    await fs.writeFile(file, text)
    if (process.platform === 'win32') {
      const letGo = hold(file)
      try {
        await assert.rejects(s.worktrees.remove(info), unclear, what)
      } finally {
        letGo()
      }
    }
    assert.deepEqual(worktreesOf(s), ['one, not found', 'repo'], what)
    // With a yes, it goes whatever it holds.
    await fs.writeFile(file, 'nothing\n')
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, what)
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''], what)
  }
})

test('where git cannot list its worktrees any more, what it keeps of one tells what that is at', withGit, async (t) => {
  type Act = (s: Scratch, folder: string) => unknown
  const nothing: Act = () => {}
  /** What is done before, and what is as git is to list them after the folder was deleted, and whether what it keeps of it stays then. */
  const cases: Record<string, [before: Act, late: Act, stays: boolean]> = {
    'it is on a git branch': [nothing, nothing, false],
    'it is at a commit that was counted': [detach, nothing, false],
    'it is at another one': [detach, (s) => s.raw(s.repo, 'update-ref', '--no-deref', HEAD, s.raw(s.repo, 'commit-tree', '-m', 'late', 'HEAD^{tree}').trim()), true],
    'there is nothing of it any more': [nothing, (s) => fs.rm(path.join(s.repo, '.git', 'worktrees', 'one'), { recursive: true }), false],
    'it says nothing of that': [nothing, (s) => fs.writeFile(path.join(s.repo, '.git', ...HEAD.split('/')), 'ref: refs/heads/\n'), true]
  }
  for (const [what, [before, late, stays]] of Object.entries(cases)) {
    for (const discard of [false, true]) {
      const said = `${what}, ${discard}`
      const s = await scratch(t)
      const { info, folder } = await merged(s)
      before(s, folder)
      const git = listsOnce(s, () => late(s, folder))
      assert.deepEqual(await new Worktrees({ whereIs, usedBy, git }).remove(info, { discard }), { kind: 'removed' }, said)
      const kept = stays && !discard
      assert.deepEqual([worktreesOf(s), await exists(folder), appBranches(s)], [kept ? ['one, not found', 'repo'] : ['repo'], false, kept ? BRANCH : ''], said)
    }
  }

  // Nobody can tell which one it is while what names its place is held.
  if (process.platform !== 'win32') return
  const s = await scratch(t)
  const { info, record } = await merged(s)
  let letGo = (): void => {}
  try {
    const git = listsOnce(s, () => (letGo = hold(path.join(record, 'gitdir'))))
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git }).remove(info), { kind: 'removed' })
  } finally {
    letGo()
  }
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['one, not found', 'repo'], BRANCH])
})

test('nothing is forgotten unasked but the one record that was looked through', withGit, async (t) => {
  // There are two by the place of the worktree, as git cannot list them.
  const s = await scratch(t)
  const { info, record } = await merged(s)
  const another = path.join(path.dirname(record), 'a')
  assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: listsOnce(s, () => fs.cp(record, another, { recursive: true })) }).remove(info), { kind: 'removed' })
  assert.deepEqual([await exists(record), await exists(another), appBranches(s)], [true, true, BRANCH])

  // Git lists one there, and what it keeps names another place.
  for (const gone of [false, true]) {
    const s = await scratch(t)
    const { info, folder, record } = await merged(s)
    if (gone) await fs.rm(folder, { recursive: true })
    const elsewhere = async (): Promise<void> => fs.writeFile(path.join(record, 'gitdir'), `${forShell(path.join(s.root, 'elsewhere'))}/.git\n`)
    if (gone) await elsewhere()
    let lists = 0
    const stdout = [`worktree ${forShell(folder)}`, `HEAD ${'1'.repeat(40)}`, `branch refs/heads/${BRANCH}`, '', ''].join('\0')
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      const run: GitAt['run'] = async (args, opts) => {
        if (!args.join(' ').startsWith('worktree list')) return real.run(args, opts)
        if (++lists === 2) await elsewhere()
        return { code: 0, stdout, stderr: '' }
      }
      return { run, read: (args, opts) => real.read(args, opts) }
    }
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git }).remove(info), { kind: 'removed' }, String(gone))
    assert.deepEqual([lists, await exists(path.join(record, 'HEAD')), await exists(folder), appBranches(s)], [2, true, false, BRANCH], String(gone))
  }
})

test('what only a record names counts, also where that names the place of the worktree from where it lies itself', withGit, async (t) => {
  const asked = { kind: 'unmerged', files: 1, commits: 1 }
  const cases: Record<string, [act: (s: Scratch, folder: string, record: string) => Promise<unknown>, came: object]> = {
    nothing: [async () => {}, { kind: 'removed' }],
    'a commit': [async (s, folder) => (detach(s, folder), commit(s, folder, 'a1.txt')), asked],
    'what was put aside': [async (s, folder) => (await s.put(folder, 'a.txt', 'not committed\n'), rebase(s, folder, '--autostash')), asked],
    'a module': [(_s, _folder, record) => fs.mkdir(path.join(record, 'modules')), { kind: 'unmerged', files: 0, commits: 0, modules: true }]
  }
  for (const [what, [act, came]] of Object.entries(cases)) {
    for (const gone of [false, true]) {
      const said = `${what}, ${gone}`
      const s = await scratch(t)
      const { info, folder, record } = await merged(s)
      await act(s, folder, record)
      await fs.writeFile(path.join(record, 'gitdir'), '../../../.starbench/worktrees/one/.git\n')
      // Git before 2.48 counts that from where it is started.
      if (!s.raw(s.repo, 'worktree', 'list', '--porcelain').split(/\r?\n/).includes(`worktree ${forShell(folder)}`)) return
      if (gone) await fs.rm(folder, { recursive: true })
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), came, said)
      assert.equal(await exists(record), what !== 'nothing', said)
      assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, said)
      assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''], said)
    }
  }
})

test('where git keeps its refs in a table, it tells what a worktree is at', withGit, async (t) => {
  /** What is done there, and how many commits come of it that are nowhere else. Null where git takes all that is there for new. */
  const cases: Record<string, [act: (s: Scratch, folder: string) => unknown, commits: number | null]> = {
    'on its branch': [() => {}, 0],
    'on no branch': [detach, 0],
    'on no branch, with a commit': [(s, folder) => (detach(s, folder), commit(s, folder, 'a1.txt')), 1],
    'on a branch without a commit': [(s, folder) => s.raw(folder, 'symbolic-ref', 'HEAD', 'refs/heads/none'), null]
  }
  for (const [what, [act, commits]] of Object.entries(cases)) {
    const s = await scratch(t)
    if (!inTable(s)) return
    const { info, folder, record } = await merged(s)
    await act(s, folder)
    assert.equal((await fs.readFile(path.join(record, 'HEAD'), 'utf8')).trim(), 'ref: refs/heads/.invalid')
    for (const gone of [false, true]) {
      if (gone) await fs.rm(folder, { recursive: true })
      const { ahead, uncommitted } = await s.worktrees.state(info)
      assert.deepEqual([ahead, uncommitted > 0], [commits ?? 0, commits === null && !gone], `${what}, ${gone}`)
    }
    // Not that it is at nothing, where git does not list it.
    const unlisted = new Worktrees({ whereIs, usedBy, git: answering(s, { 'worktree list': { code: 0, stdout: '', stderr: '' } }) })
    await assert.rejects(unlisted.remove(info), notRead('worktrees'), what)
    // Its refs of its own are in the table too, and nobody counts them (`uncounted`): it is asked about all the same.
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: commits ? 1 : 0, commits: commits ?? 0, uncounted: true }, what)
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['one, not found', 'repo'], BRANCH], what)
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, what)
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''], what)
  }
})

test('where nobody can tell what a worktree is at, nothing of it goes', windowsGit, async (t) => {
  for (const table of [false, true]) {
    const s = await scratch(t)
    if (table && !inTable(s)) continue
    const { info, folder, record } = await merged(s)
    detach(s, folder)
    const at = await commit(s, folder, 'a1.txt')
    const file = (): string => (table ? path.join(record, 'reftable', readdirSync(path.join(record, 'reftable')).find((name) => name.endsWith('.ref')) ?? '') : path.join(record, 'HEAD'))
    for (const gone of [false, true]) {
      if (gone) await fs.rm(folder, { recursive: true })
      const letGo = hold(file())
      try {
        // In the worktree, git takes it for none then, or all that is there for new. Only its words differ.
        for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), gone ? notRead('worktrees', ...(table ? [] : ['one', 'HEAD'])) : () => true, `${table}, ${gone}`)
      } finally {
        letGo()
      }
      assert.deepEqual([s.raw(s.repo, 'rev-parse', HEAD).trim(), await exists(folder), appBranches(s)], [at, !gone, BRANCH])
    }
    if (table) continue
    // Its commit can be in a pack that is held. Nothing would name it any more.
    const [object, away] = [path.join(s.repo, '.git', 'objects', at.slice(0, 2), at.slice(2)), path.join(s.root, 'object')]
    await fs.rename(object, away)
    for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), notRead('objects'))
    assert.deepEqual(worktreesOf(s), ['one, not found', 'repo'])
    await fs.rename(away, object)
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1 })
  }

  // The same where its folder is there.
  const s = await scratch(t)
  const { info, folder } = await merged(s)
  detach(s, folder)
  const at = await commit(s, folder, 'a1.txt')
  const object = path.join(s.repo, '.git', 'objects', at.slice(0, 2), at.slice(2))
  await fs.rename(object, path.join(s.root, 'object'))
  await assert.rejects(s.worktrees.state(info), notRead('objects'))
  await assert.rejects(s.worktrees.remove(info))
  await fs.rename(path.join(s.root, 'object'), object)
  assert.deepEqual([await exists(path.join(folder, 'a1.txt')), worktreesOf(s)], [true, ['one', 'repo']])
})

test('a commit that cannot be read just as git counts does not count for none', windowsGit, async (t) => {
  for (const packed of [false, true]) {
    for (const gone of [false, true]) {
      const said = `${packed}, ${gone}`
      const s = await scratch(t)
      const { info, folder } = await merged(s)
      detach(s, folder)
      const at = await commit(s, folder, 'a1.txt')
      let file = path.join(s.repo, '.git', 'objects', at.slice(0, 2), at.slice(2))
      if (packed) {
        const packs = path.join(s.repo, '.git', 'objects', 'pack')
        feed(s, s.repo, Buffer.from(s.raw(s.repo, 'rev-list', '--objects', at, '--not', 'main')), 'pack-objects', '-q', path.join(packs, 'pack'))
        s.raw(s.repo, 'prune-packed', '-q')
        assert.equal(await exists(file), false)
        file = path.join(packs, readdirSync(packs).find((name) => name.endsWith('.pack')) ?? '')
      }
      // Told that before it is told the commit, git left to itself counts none. From 2.56 on, it
      // fails where the commit is in a file of its own.
      const letGo = hold(file)
      let alone = ''
      try {
        alone = s.raw(s.repo, 'rev-list', '--count', '--ignore-missing', at, '--not', 'HEAD', '--glob=refs/*').trim()
      } catch (err) {
        alone = (err as Error).message
      } finally {
        letGo()
      }
      assert.match(alone, packed ? /^0$/ : /^0$|is corrupt/, said)
      if (gone) await fs.rm(folder, { recursive: true })
      const letBe = heldWhile(s, 'rev-list --count', () => file, 'each')
      for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), notRead('objects'), said)
      letBe()
      assert.deepEqual([s.raw(s.repo, 'rev-parse', HEAD).trim(), await exists(folder)], [at, !gone], said)
      assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1 }, said)
    }
  }
})

test('what only the record of a worktree names counts, though its .git file cannot be read for a moment', withGit, async (t) => {
  // Right after git told what it is at. That is asked for twice.
  for (const fails of [[1], [2], [1, 2]]) {
    const s = await scratch(t)
    const { info, folder } = await merged(s)
    await s.put(folder, 'a.txt', 'not committed\n')
    await rebase(s, folder, '--autostash')
    const file = path.join(folder, '.git')
    let asked = 0
    let closed = false
    const { readFile } = fs
    const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => {
      if (!closed || String(args[0]) !== file) return (readFile as (...all: unknown[]) => Promise<unknown>)(...args)
      closed = false
      throw Object.assign(new Error('held'), { code: 'EBUSY' })
    })
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      const run: GitAt['run'] = async (args, opts) => {
        const told = await real.run(args, opts)
        if (args.join(' ') === 'rev-parse --verify --quiet HEAD^{commit}') closed = fails.includes(++asked)
        return told
      }
      return { run, read: (args, opts) => real.read(args, opts) }
    }
    try {
      await assert.rejects(new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git }).remove(info), refused(/^Git was not run: .*one[\\/]\.git cannot be read right now/), fails.join())
    } finally {
      mocked.mock.restore()
    }
    assert.deepEqual([asked, closed, await exists(folder)], [fails[0], false, true])
    // What was put aside is one piece of work, though git keeps it in two commits.
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1 }, fails.join())
  }
})

test('what is committed on no git branch after all was counted is not lost', withGit, async (t) => {
  const late = async (s: Scratch, folder: string): Promise<void> => {
    detach(s, folder)
    await commit(s, folder, 'late.txt')
  }
  // Right after the last look at what has changed: it is counted then.
  const s = await scratch(t)
  const { info, folder } = await merged(s)
  const counted = new Worktrees({ whereIs, usedBy, git: meddling(s, 'status', 'after', () => late(s, folder), STATUSES) })
  assert.deepEqual(await counted.remove(info), { kind: 'unmerged', files: 1, commits: 1 })
  assert.equal(await exists(path.join(folder, 'late.txt')), true)

  // After what the worktree is at was asked for once more: what git keeps of it stays, and names
  // the commit. Where the folder is gone, git is asked for nothing then until it lists them.
  for (const gone of [false, true]) {
    const s = await scratch(t)
    const { info, folder } = await merged(s)
    const [words, when] = gone ? (['worktree list', 'before'] as const) : (['rev-parse --verify --quiet HEAD^{commit}', 'after'] as const)
    let at = ''
    const act = async (): Promise<void> => {
      if (gone) {
        at = s.raw(s.repo, 'commit-tree', '-p', 'HEAD', '-m', 'late', 'HEAD^{tree}').trim()
        s.raw(s.repo, 'update-ref', '--no-deref', HEAD, at)
      } else {
        await late(s, folder)
        at = s.raw(folder, 'rev-parse', 'HEAD').trim()
      }
    }
    if (gone) await fs.rm(folder, { recursive: true })
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: meddling(s, words, when, act, 2) }).remove(info), { kind: 'removed' }, String(gone))
    assert.deepEqual([worktreesOf(s), appBranches(s), s.raw(s.repo, 'rev-parse', HEAD).trim(), await exists(folder)], [['one, not found', 'repo'], BRANCH, at, false], String(gone))
    // It counts by now.
    assert.equal((await s.worktrees.state(info)).ahead, 1)
  }
})

test('every range the app gives git has -- after it, so that git never looks for a file by its name', withGit, async (t) => {
  const s = await scratch(t)
  const { info, folder } = await merged(s)
  // A commit on the worktree's branch, and one that only a ref of the worktree names: both ways of counting are asked.
  await commit(s, folder, 'b1.txt')
  detach(s, folder)
  await commit(s, folder, 'a1.txt')
  s.raw(folder, 'update-ref', 'refs/worktree/mine', 'HEAD')
  s.raw(folder, 'checkout', '-q', BRANCH)
  const given: string[][] = []
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    return {
      run: (args, opts) => (given.push([...args]), real.run(args, opts)),
      read: (args, opts) => (given.push([...args]), real.read(args, opts))
    }
  }
  const worktrees = new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git })
  const state = await worktrees.state(info)
  assert.deepEqual([state.ahead, state.files.map((file) => file.path).sort()], [2, ['a1.txt', 'b1.txt']])
  assert.deepEqual(await worktrees.removable(info), { kind: 'unmerged', files: 2, commits: 2 })
  const isRange = (arg: string): boolean => !arg.startsWith('-') && /\.\.\.?/.test(arg)
  const ranged = given.filter((args) => args.some(isRange))
  // The branch counted and its files listed, and the files of the commit that only the ref names.
  assert.ok(ranged.length >= 3, ranged.map((args) => args.join(' ')).join('\n'))
  for (const args of ranged) assert.ok(args.indexOf('--', args.findIndex(isRange)) > 0, args.join(' '))
})
