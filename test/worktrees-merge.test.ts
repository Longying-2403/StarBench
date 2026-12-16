// How the work of a worktree comes into the main folder and is taken back, tried with git itself,
// and that nothing is lost by either.

import assert from 'node:assert/strict'
import syncFs from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import type { Git, GitAt } from '../src/main/git.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { elsewhereText, mergeText, stoppedText, updateText, worktreeTools } from '../src/main/worktree-tools.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { Merged } from '../src/shared/worktree.ts'
import { GOES_ON_MS, until } from './waiting.ts'
import { add, answering, exists, forShell, LINES, places, scratch, together, usedBy, whereIs, windowsGit, withGit, worktree } from './worktree-scratch.ts'
import type { Change, Scratch } from './worktree-scratch.ts'

test('a merge is not taken back where that would write over or delete what was never committed', withGit, async (t) => {
  const windows = process.platform === 'win32'
  const files: Change = async (put) => {
    for (const name of ['gone.env', 'renamed.env', 'folder/one.env', 'folder/in/two.env', 'becomes', 'turned/x.txt', 'Case.txt', 'shared/a.txt', 'shared/b.txt']) await put(name, `${LINES}${name}\n`)
  }
  /** What the worktree does. Taking it back undoes all of this. */
  const ours: Change = async (put, git, dir) => {
    git('rm', '-q', '-r', 'gone.env', 'folder', 'becomes', 'turned')
    git('mv', 'renamed.env', 'other.env')
    git('mv', 'Case.txt', 'case.txt')
    git('rm', '-q', 'shared/a.txt')
    await add('becomes/now.txt', 'turned', 'new.txt')(put, git, dir)
  }
  type Lying = (put: (name: string) => Promise<string>, link: (name: string) => Promise<void>, away: (name: string) => Promise<void>) => Promise<unknown>
  /** Each: what lies in the main folder by then, and what is said to be in the way, or null where nothing is. */
  const cases: Record<string, [lying: Lying, told: string[] | null]> = {
    nothing: [async () => {}, null],
    'a file': [(put) => put('gone.env'), ['gone.env']],
    'a file where one is renamed': [(put) => put('renamed.env'), ['renamed.env']],
    'a file in a folder that is there again': [(put) => put('folder/in/two.env').then(() => put('folder/other.env')), ['folder/in/two.env']],
    'a file where a folder comes back': [(put) => put('folder'), ['folder']],
    'a folder where a file comes back': [(put) => put('gone.env/deep/mine.txt'), ['gone.env/']],
    'other files in folders of git': [(put) => put('becomes/mine.env').then(() => put('folder/mine.env')).then(() => put('mine.env')), ['becomes/mine.env']],
    ...(windows
      ? {
          'a link': [(_put, link) => link('gone.env'), ['gone.env']],
          'a link to where a file comes back': [(_put, link) => link('folder'), ['folder']],
          'a link in a folder where a file comes back': [(put, link) => put('becomes/in/x').then(() => link('becomes/in/linked')), ['becomes/in/']],
          'another spelling': [(put) => put('GONE.ENV'), ['gone.env']]
        } satisfies Record<string, [Lying, string[]]>
      : {}),
    'empty folders, and what is in none of these places': [(put) => put('build/x').then(() => put('folder.env')), null]
  }
  const check = async (what: string): Promise<void> => {
    const [lying, told] = cases[what]
    const s = await scratch(t)
    const { outside } = await places(s)
    await s.put(path.join(outside, 'in'), 'two.env', 'only here\n')
    const { info, folder, commit } = await together(s, files)
    await commit(folder, ours)
    const merged = await s.worktrees.merge(info, 'unused')
    assert.equal(merged.kind, 'merged', what)
    if (merged.kind !== 'merged') return
    await fs.appendFile(path.join(s.repo, '.git', 'info', 'exclude'), '/folder\n/becomes/in\n')
    const links: string[] = []
    const mine: string[] = []
    if (what.startsWith('empty')) await fs.mkdir(path.join(s.repo, 'gone.env', 'empty'), { recursive: true })
    await lying(
      (name) => s.put(s.repo, name, 'only here\n').finally(() => mine.push(name)),
      (name) => fs.symlink(outside, path.join(s.repo, name), 'junction').finally(() => links.push(name)),
      (name) => fs.rm(path.join(s.repo, name), { recursive: true })
    )
    const same = async (): Promise<void> => {
      for (const name of mine) assert.equal(await fs.readFile(path.join(s.repo, name), 'utf8'), 'only here\n', `${what}: ${name}`)
      for (const name of links) assert.equal((await fs.lstat(path.join(s.repo, name))).isSymbolicLink(), true, `${what}: ${name}`)
      assert.deepEqual((await fs.readdir(outside, { recursive: true })).sort(), ['in', path.join('in', 'two.env')], what)
    }
    if (told !== null) {
      assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'inTheWay', files: told }, what)
      await same()
      assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), merged.after, what)
      for (const name of told) await fs.rename(path.join(s.repo, name), path.join(s.root, `away ${name.replace(/\W/g, '-')}`))
    }
    // As they are told to: once it is out of the way, the merge is taken back, and all the rest stays.
    assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' }, what)
    if (told === null) await same()
    for (const name of ['gone.env', 'folder/in/two.env', 'turned/x.txt', 'shared/a.txt']) assert.equal(await fs.readFile(path.join(s.repo, name), 'utf8'), `${LINES}${name}\n`, `${what}: ${name}`)
    assert.deepEqual((await fs.readdir(s.repo)).filter((name) => /^case/i.test(name)), ['Case.txt'], what)
  }
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 4 }, some))
})

test('a merge is not taken back where a folder that it is about is a link by then, nor where that takes a module away', withGit, async (t) => {
  const windows = process.platform === 'win32'
  for (const [what, ours, told] of [
    ['a file comes back', async (_put, git) => git('rm', '-q', 'shared/a.txt'), true],
    ['a file goes', add('shared/new.txt'), windows],
    ['a file is changed', async (put, git) => put('shared/a.txt', 'changed\n').then(() => git('add', '.')), false]
  ] satisfies [string, Change, boolean][]) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const { info, folder, commit } = await together(s, async (put) => put('shared/a.txt', 'AAA\n').then(() => put('shared/b.txt', 'BBB\n')))
    await commit(folder, ours)
    const merged = await s.worktrees.merge(info, 'unused')
    assert.equal(merged.kind, 'merged', what)
    if (merged.kind !== 'merged') return
    const real = path.join(outside, 'shared')
    await fs.rename(path.join(s.repo, 'shared'), real)
    await s.put(real, 'mine.env', 'only here\n')
    await fs.symlink(real, path.join(s.repo, 'shared'), 'junction')
    const before = (await fs.readdir(real)).sort()
    if (told) {
      assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'linked', folders: ['shared'] }, what)
      assert.equal((await fs.lstat(path.join(s.repo, 'shared'))).isSymbolicLink(), true, what)
      assert.deepEqual((await fs.readdir(real)).sort(), before, what)
      await fs.unlink(path.join(s.repo, 'shared'))
      await fs.cp(real, path.join(s.repo, 'shared'), { recursive: true })
      // They are no other files to git for having been written at another time.
      for (const name of before) await fs.utimes(path.join(s.repo, 'shared', name), 1_600_000_000, 1_600_000_000)
    } else if (!windows) {
      continue
    }
    assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' }, what)
    assert.equal(await fs.readFile(path.join(s.repo, 'shared', 'a.txt'), 'utf8'), 'AAA\n', what)
    assert.deepEqual((await fs.readdir(real)).sort(), before, what)
  }

  // Where the merge brought a module, its folder would go with all that has come there by then.
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => put('sub', 'a file\n'))
  await commit(folder, async (_put, git) => {
    git('update-index', '--force-remove', 'sub')
    git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},sub`)
  })
  await fs.rm(path.join(folder, 'sub'))
  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  for (const name of ['sub/.git/HEAD', 'sub/mine.txt']) await s.put(s.repo, name, 'only here\n')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'inTheWay', files: ['sub/'] })
  for (const name of ['.git/HEAD', 'mine.txt']) assert.equal(await fs.readFile(path.join(s.repo, 'sub', name), 'utf8'), 'only here\n')
  await fs.rename(path.join(s.repo, 'sub'), path.join(s.root, 'away'))
  await fs.mkdir(path.join(s.repo, 'sub'))
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.equal(await fs.readFile(path.join(s.repo, 'sub'), 'utf8'), 'a file\n')
})

test('the work of a worktree comes into the main folder by moving it forward, and can be taken back', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, 'd.txt', 'D\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'd')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'a.txt', 'AAA\nfrom the worktree\n')
  await s.put(folder, 'b.txt', 'B\n')
  // Of the main folder's own, not committed, and nothing the merge writes: both stay as they are.
  await s.put(s.repo, 'd.txt', 'D\nlocal\n')
  await s.put(s.repo, 'c.txt', 'untracked\n')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  // What is not committed in the worktree is committed first, under the words given.
  const merged = await s.worktrees.merge(info, '导轨的滚动')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.equal(merged.before, before)
  assert.equal(merged.after, s.raw(folder, 'rev-parse', 'HEAD').trim())
  assert.equal(merged.after, s.raw(s.repo, 'rev-parse', 'HEAD').trim())
  assert.deepEqual([merged.target, merged.commits], ['main', 1])
  assert.deepEqual(merged.files, [
    { path: 'a.txt', change: 'modified' },
    { path: 'b.txt', change: 'added' }
  ])
  assert.equal(s.raw(s.repo, 'log', '-1', '--format=%s').trim(), '导轨的滚动')
  assert.equal(await fs.readFile(path.join(s.repo, 'b.txt'), 'utf8'), 'B\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'd.txt'), 'utf8'), 'D\nlocal\n')
  assert.equal(s.raw(s.repo, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main')
  assert.deepEqual((await s.worktrees.state(info)).ahead, 0)
  assert.deepEqual(await s.worktrees.merge(info, 'again'), { kind: 'nothing' })

  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), before)
  assert.equal(await exists(path.join(s.repo, 'b.txt')), false)
  assert.equal(await fs.readFile(path.join(s.repo, 'a.txt'), 'utf8'), 'AAA\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'd.txt'), 'utf8'), 'D\nlocal\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'c.txt'), 'utf8'), 'untracked\n')
  // The worktree keeps its commits, so the same work can be merged once more.
  assert.equal((await s.worktrees.state(info)).ahead, 1)
  const again = await s.worktrees.merge(info, 'unused')
  assert.equal(again.kind === 'merged' && again.after, merged.after)

  // Once something was committed on top of it, a merge is no longer taken back.
  s.raw(s.repo, 'add', 'c.txt')
  s.raw(s.repo, 'commit', '-q', '-m', 'c')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'moved' })
  assert.equal(await exists(path.join(s.repo, 'b.txt')), true)
})

test('a worktree that the person moved to another git branch is not committed in, brought up to date or merged, and that is said', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const own = 'starbench/one'
  const at = (dir: string, what = 'HEAD'): string => s.raw(dir, 'rev-parse', what).trim()
  await s.put(folder, 'own.txt', 'of its own branch\n')
  assert.equal((await s.worktrees.commit(info, 'own')).files, 1)
  const ownTip = at(folder)
  // The person switches it to a branch of theirs, commits there, and leaves a file that is not committed.
  s.raw(folder, 'switch', '-q', '-c', 'mine')
  await s.put(folder, 'mine.txt', 'not for the main folder\n')
  s.raw(folder, 'add', '.')
  s.raw(folder, 'commit', '-q', '-m', 'mine')
  await s.put(folder, 'loose.txt', 'not committed\n')
  const [main, mine] = [at(s.repo), at(folder)]
  // Its state is counted by its own branch, as ever: one commit, and none of what the other branch has.
  const state = await s.worktrees.state(info)
  assert.deepEqual([state.ahead, state.at, state.files.map((file) => file.path)], [1, mine, ['loose.txt', 'own.txt']])

  const elsewhere = { kind: 'elsewhere', branch: 'mine', own }
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), elsewhere)
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, mine), elsewhere, 'also where the page showed it at this commit')
  // And where it showed it at another: shown again, it would look no other than it does, so that is what is said.
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, ownTip), elsewhere)
  assert.deepEqual(await s.worktrees.update(info), elsewhere)
  assert.deepEqual(await s.worktrees.commit(info, 'unused'), { commit: null, files: 0, unfinished: [], undecided: [], elsewhere })
  // Nothing was committed on either branch, and nothing came into the main folder.
  assert.deepEqual([at(s.repo), at(folder), at(folder, 'mine'), at(folder, own), s.raw(folder, 'status', '--porcelain').trim()], [main, mine, mine, ownTip, '?? loose.txt'])
  assert.equal(await exists(path.join(s.repo, 'own.txt')), false)
  // The same with commits of the main folder to bring in: they would be merged into the branch of the person.
  await s.put(s.repo, 'main.txt', 'of the main folder\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'main moves on')
  s.raw(folder, 'stash', '-q', '-u')
  assert.deepEqual(await s.worktrees.update(info), elsewhere)
  assert.deepEqual([at(folder), at(folder, 'mine')], [mine, mine])
  s.raw(folder, 'stash', 'pop', '-q')

  // A model is told so in words, and not to switch the branch by itself.
  for (const said of [mergeText({ kind: 'elsewhere', branch: 'mine', own }), updateText({ kind: 'elsewhere', branch: 'mine', own }), elsewhereText({ branch: 'mine', own })]) {
    assert.match(said, /This worktree is on the git branch mine, and not on its own branch, starbench\/one\. The user moved it there\..* Tell the user, and do not switch the branch yourself/)
  }
  assert.match(mergeText({ kind: 'elsewhere', branch: null, own }), /^Not merged, and nothing was changed or committed\. This worktree is on no git branch \(a detached HEAD\)/)
  assert.match(mergeText({ kind: 'moved' }), /^Not merged: the worktree is not where it was a moment ago\..* Look at it again with worktree_status, then merge\.$/)

  // Back on its own branch it is merged: what is not committed with it, and nothing of the other branch.
  s.raw(folder, 'switch', '-q', own)
  const merged = await s.worktrees.merge(info, 'the rest', undefined, ownTip)
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual(merged.files.map((file) => file.path), ['loose.txt', 'own.txt'])
  assert.deepEqual([await exists(path.join(s.repo, 'mine.txt')), at(folder, 'mine'), at(s.repo) === at(folder)], [false, mine, true])
})

test('a worktree on no git branch is merged only where that brings what its state counts', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const own = 'starbench/one'
  const at = (dir: string, what = 'HEAD'): string => s.raw(dir, 'rev-parse', what).trim()
  const none = { kind: 'elsewhere', branch: null, own }
  for (const name of ['one.txt', 'two.txt']) {
    await s.put(folder, name, `${name}\n`)
    assert.equal((await s.worktrees.commit(info, name)).files, 1)
  }
  const main = at(s.repo)

  // Back at an earlier commit of its own branch: less would come over than is shown.
  s.raw(folder, 'switch', '-q', '--detach', 'HEAD~1')
  assert.equal((await s.worktrees.state(info)).ahead, 2)
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), none)
  // Nor is anything committed there, or brought in: it would lie on top of what is not shown.
  await s.put(folder, 'loose.txt', 'not committed\n')
  const there = at(folder)
  assert.deepEqual(await s.worktrees.commit(info, 'unused'), { commit: null, files: 0, unfinished: [], undecided: [], elsewhere: none })
  assert.deepEqual(await s.worktrees.update(info), none)
  assert.deepEqual([at(folder), s.raw(folder, 'status', '--porcelain').trim()], [there, '?? loose.txt'])
  await fs.rm(path.join(folder, 'loose.txt'))

  // At what another branch has, on top of all of its own: that would come over, and is not shown.
  s.raw(folder, 'switch', '-q', '-c', 'theirs', own)
  await s.put(folder, 'theirs.txt', 'theirs\n')
  s.raw(folder, 'add', '.')
  s.raw(folder, 'commit', '-q', '-m', 'theirs')
  s.raw(folder, 'switch', '-q', '--detach', 'theirs')
  assert.equal((await s.worktrees.state(info)).ahead, 2)
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), none)
  assert.deepEqual([at(s.repo), await exists(path.join(s.repo, 'one.txt'))], [main, false])

  // On top of its own branch with commits that nothing else has: those its state counts, and it is merged, with what is not committed.
  s.raw(folder, 'switch', '-q', '--detach', own)
  await s.put(folder, 'three.txt', 'three\n')
  s.raw(folder, 'add', '.')
  s.raw(folder, 'commit', '-q', '-m', 'three')
  await s.put(folder, 'four.txt', 'four\n')
  const state = await s.worktrees.state(info)
  assert.deepEqual([state.ahead, state.uncommitted, state.at], [3, 1, at(folder)])
  const merged = await s.worktrees.merge(info, 'four', undefined, state.at ?? '')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual([merged.commits, merged.files.map((file) => file.path)], [4, ['four.txt', 'one.txt', 'three.txt', 'two.txt']])
  assert.deepEqual([at(s.repo) === at(folder), await exists(path.join(s.repo, 'theirs.txt'))], [true, false])
})

test('a merge the person asks for is made only while the worktree is at the commit it was shown at', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const at = (dir: string): string => s.raw(dir, 'rev-parse', 'HEAD').trim()
  await s.put(folder, 'a.txt', 'AAA\nshown\n')
  assert.equal((await s.worktrees.commit(info, 'shown')).files, 1)
  const shown = await s.worktrees.state(info)
  assert.equal(shown.at, at(folder))
  // Another program commits there before the person presses.
  await s.put(folder, 'later.txt', 'not shown\n')
  s.raw(folder, 'add', '.')
  s.raw(folder, 'commit', '-q', '-m', 'later')
  const main = at(s.repo)
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, shown.at ?? ''), { kind: 'moved' })
  // A page that names no commit has shown none.
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, ''), { kind: 'moved' })
  assert.deepEqual([at(s.repo), await exists(path.join(s.repo, 'later.txt'))], [main, false])

  // It is looked at again once what was changed is committed. Here another program commits just before that: the commit lies on top of that one.
  await s.put(folder, 'loose.txt', 'not committed\n')
  const inner = s.worktrees as unknown as { commitNow(...args: unknown[]): Promise<unknown> }
  const real = inner.commitNow.bind(s.worktrees)
  inner.commitNow = async (...args) => {
    await s.put(folder, 'between.txt', 'not shown either\n')
    s.raw(folder, 'add', 'between.txt')
    s.raw(folder, 'commit', '-q', '-m', 'between')
    return real(...args)
  }
  assert.deepEqual(await s.worktrees.merge(info, 'the rest', undefined, at(folder)), { kind: 'moved' })
  assert.deepEqual([at(s.repo), s.raw(folder, 'log', '-2', '--format=%s').trim().split('\n')], [main, ['the rest', 'between']])
  // And here it is moved to another branch just after.
  await s.put(folder, 'loose2.txt', 'not committed\n')
  inner.commitNow = async (...args) => {
    const done = await real(...args)
    s.raw(folder, 'switch', '-q', '-c', 'aside')
    return done
  }
  assert.deepEqual(await s.worktrees.merge(info, 'the rest of it', undefined, at(folder)), { kind: 'moved' })
  assert.equal(at(s.repo), main)
  delete (inner as { commitNow?: unknown }).commitNow
  s.raw(folder, 'switch', '-q', 'starbench/one')

  // Shown as it is now, it is merged. What is not committed does not move it: the merge commits that.
  await s.put(folder, 'more.txt', 'not committed either\n')
  const now = await s.worktrees.state(info)
  const merged = await s.worktrees.merge(info, 'more', undefined, now.at ?? '')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual([merged.commits, merged.after === at(folder), merged.after === at(s.repo)], [Number(s.raw(folder, 'rev-list', '--count', `${main}..HEAD`).trim()), true, true])
  assert.equal(merged.commits, 6)
})

test('a merge that first brings in the commits of the main folder takes along nothing that another program commits just before', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const at = (dir: string): string => s.raw(dir, 'rev-parse', 'HEAD').trim()
  await s.put(folder, 'own.txt', 'of its own\n')
  assert.equal((await s.worktrees.commit(info, 'own')).files, 1)
  // The main folder moves on: its commits are brought into the worktree before the merge.
  await s.put(s.repo, 'main.txt', 'of the main folder\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'main moves on')
  const main = at(s.repo)
  const shown = await s.worktrees.state(info)
  assert.deepEqual([shown.ahead, shown.behind, shown.at], [1, 1, at(folder)])
  const inner = s.worktrees as unknown as { updateNow(...args: unknown[]): Promise<unknown> }
  const real = inner.updateNow.bind(s.worktrees)
  inner.updateNow = async (...args) => {
    await s.put(folder, 'between.txt', 'not shown\n')
    s.raw(folder, 'add', 'between.txt')
    s.raw(folder, 'commit', '-q', '-m', 'between')
    return real(...args)
  }
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, shown.at ?? ''), { kind: 'moved' })
  delete (inner as { updateNow?: unknown }).updateNow
  // Nothing came into the main folder. The worktree has the commit of that program, and those of the main folder on top.
  assert.deepEqual([at(s.repo), await exists(path.join(s.repo, 'between.txt')), await exists(path.join(s.repo, 'own.txt'))], [main, false, false])
  assert.deepEqual(s.raw(folder, 'log', '-1', '--format=%P').trim().split(' ').length, 2)
  assert.equal(await exists(path.join(folder, 'main.txt')), true)
  // Shown as it is now, it is merged.
  const now = await s.worktrees.state(info)
  assert.deepEqual([now.behind, now.at], [0, at(folder)])
  const merged = await s.worktrees.merge(info, 'unused', undefined, now.at ?? '')
  assert.equal(merged.kind, 'merged')
  assert.deepEqual([at(s.repo) === at(folder), await exists(path.join(s.repo, 'between.txt')), await exists(path.join(s.repo, 'own.txt'))], [true, true, true])
})

test('the page asks for a merge with the commit it shows the worktree at and the git branch it names, and the main process goes by nothing else', async () => {
  // Read from the code: these run in a window and behind it.
  const read = async (file: string): Promise<string> => (await fs.readFile(path.resolve(file), 'utf8')).replace(/\r\n/g, '\n')
  assert.ok((await read('src/renderer/src/App.tsx')).includes('const outcome = await worktreesApi.merge(id, treeState?.at ?? null, treeState?.target ?? null)\n'))
  assert.ok((await read('src/preload/index.ts')).includes("  merge: (sessionId, shown, onto) => ipcRenderer.invoke('worktrees:merge', sessionId, shown, onto),\n"))
  const ipc = await read('src/main/worktree-ipc.ts')
  assert.ok(ipc.includes("  ipc.handle('worktrees:merge', async (_e, sessionId: unknown, shown: unknown, onto: unknown): Promise<MergeOutcome> => {\n"))
  assert.ok(ipc.includes("undefined, typeof shown === 'string' ? shown : '', typeof onto === 'string' ? onto : null)\n"))
})

test('a merge that would write over what is not committed in the main folder changes nothing', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'a.txt', 'AAA\nfrom the worktree\n')
  await s.put(folder, 'b.txt', 'B\n')
  await s.worktrees.commit(info, 'the worktree changes a and adds b')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  // A file the merge would change is changed here, and one it would add lies here already.
  await s.put(s.repo, 'a.txt', 'AAA\nlocal\n')
  await s.put(s.repo, 'b.txt', 'in the way\n')
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), { kind: 'blocked', files: ['a.txt', 'b.txt'] })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), before)
  assert.equal(await fs.readFile(path.join(s.repo, 'a.txt'), 'utf8'), 'AAA\nlocal\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'b.txt'), 'utf8'), 'in the way\n')

  // With those two out of the way it goes through.
  s.raw(s.repo, 'checkout', '-q', '--', 'a.txt')
  await fs.rm(path.join(s.repo, 'b.txt'))
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')

  // Taking it back is stopped the same way, by a change to a file it would write.
  const merged = { before, after: s.raw(s.repo, 'rev-parse', 'HEAD').trim(), target: 'main' }
  await s.put(s.repo, 'b.txt', 'B\nlocal\n')
  const undone = await s.worktrees.undo(s.repo, merged)
  assert.equal(undone.kind, 'blocked')
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), merged.after)
  assert.equal(await fs.readFile(path.join(s.repo, 'b.txt'), 'utf8'), 'B\nlocal\n')

  // What git has to look at first can fail for another reason, and nothing is taken back then. With
  // the change gone, what was only written anew is none.
  await s.put(s.repo, 'b.txt', 'B\n')
  for (const name of ['a.txt', 'b.txt']) await fs.utimes(path.join(s.repo, name), 1_600_000_000, 1_600_000_000)
  const failing = new Worktrees({ whereIs, usedBy, git: answering(s, { 'update-index --refresh': { code: 128, stdout: '', stderr: 'fatal: something else' } }) })
  await assert.rejects(failing.undo(s.repo, merged), /something else/)
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), merged.after)
  await s.put(s.repo, 'elsewhere.txt', 'not committed\n')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.equal(await fs.readFile(path.join(s.repo, 'elsewhere.txt'), 'utf8'), 'not committed\n')
})

test('a main folder that is on no git branch, or in a merge of its own, is not merged into', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  const head = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  s.raw(s.repo, 'checkout', '-q', '--detach')
  assert.deepEqual(await s.worktrees.merge(info, 'work'), { kind: 'detached' })
  s.raw(s.repo, 'checkout', '-q', 'main')

  await s.put(path.join(s.repo, '.git'), 'MERGE_HEAD', `${head}\n`)
  assert.deepEqual(await s.worktrees.merge(info, 'work'), { kind: 'busy' })
  await fs.rm(path.join(s.repo, '.git', 'MERGE_HEAD'))
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), head)

  await fs.rm(s.worktrees.folderOf(info), { recursive: true, force: true })
  assert.deepEqual(await s.worktrees.merge(info, 'work'), { kind: 'gone', folder: 'missing' })
  assert.deepEqual(await s.worktrees.update(info), { kind: 'gone', folder: 'missing' })
  assert.deepEqual(await s.worktrees.resolve(info, 'b.txt', 'main'), { kind: 'gone', folder: 'missing' })
})

test('a merge is taken back only on the git branch that took it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  const merged = await s.worktrees.merge(info, 'add b')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return

  // The person goes on, on a new git branch that stands at the same commit. Taken back there, the
  // merge would stay on main, and the new branch would lose a commit.
  s.raw(s.repo, 'checkout', '-q', '-b', 'feature')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'moved' })
  assert.deepEqual([s.raw(s.repo, 'rev-parse', 'feature').trim(), s.raw(s.repo, 'rev-parse', 'main').trim()], [merged.after, merged.after])
  // The same on no git branch at all.
  s.raw(s.repo, 'checkout', '-q', '--detach')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'moved' })

  s.raw(s.repo, 'checkout', '-q', 'main')
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.deepEqual([s.raw(s.repo, 'rev-parse', 'feature').trim(), s.raw(s.repo, 'rev-parse', 'main').trim()], [merged.after, merged.before])
})

/**
 * The app, and another program beside it, such as an editor, that does something once: as soon as
 * the app has asked git for `command` in the folder `where`, the main one unless said otherwise.
 */
function beside(s: Scratch, command: string, act: () => void, where = s.repo): Worktrees {
  let done = false
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const then = <T>(args: readonly string[], asked: Promise<T>): Promise<T> =>
      asked.finally(() => {
        if (done || cwd !== where || args[0] !== command) return
        done = true
        act()
      })
    return { run: (args, opts) => then(args, real.run(args, opts)), read: (args, opts) => then(args, real.read(args, opts)) }
  }
  return new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git })
}

test('a merge is not taken back where another program moves the main folder while the app looks: no other branch is moved, and no commit is lost', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  const merged = await s.worktrees.merge(info, 'add b')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  const at = (name: string): string => s.raw(s.repo, 'rev-parse', name).trim()
  const there = path.join(s.repo, 'b.txt')

  // Switched to another branch at the same commit, while git goes through the files.
  s.raw(s.repo, 'branch', 'feature')
  assert.deepEqual(await beside(s, 'update-index', () => s.raw(s.repo, 'checkout', '-q', 'feature')).undo(s.repo, merged), { kind: 'moved' })
  assert.deepEqual([at('feature'), at('main'), await exists(there)], [merged.after, merged.after, true])
  // To no branch, at the same commit.
  s.raw(s.repo, 'checkout', '-q', 'main')
  assert.deepEqual(await beside(s, 'update-index', () => s.raw(s.repo, 'checkout', '-q', '--detach')).undo(s.repo, merged), { kind: 'moved' })
  assert.deepEqual([at('HEAD'), at('main'), await exists(there)], [merged.after, merged.after, true])
  // Something is committed on the branch that took the merge: going back would take that away as well.
  s.raw(s.repo, 'checkout', '-q', 'main')
  let made = ''
  const commits = beside(s, 'update-index', () => {
    s.raw(s.repo, 'commit', '-q', '--allow-empty', '-m', 'beside')
    made = at('HEAD')
  })
  assert.deepEqual(await commits.undo(s.repo, merged), { kind: 'moved' })
  assert.deepEqual([at('main'), await exists(there)], [made, true])
  assert.notEqual(made, merged.after)

  // Where nobody moves it, it is taken back.
  s.raw(s.repo, 'reset', '-q', '--hard', merged.after)
  assert.deepEqual(await beside(s, 'update-index', () => {}).undo(s.repo, merged), { kind: 'undone' })
  assert.deepEqual([at('main'), at('feature'), await exists(there)], [merged.before, merged.after, false])
})

test('a merge is not made where another program moves the main folder while the app looks, and what that program commits is in the merge the next time', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  const at = (name: string): string => s.raw(s.repo, 'rev-parse', name).trim()
  const there = path.join(s.repo, 'b.txt')
  const head = at('main')

  // Switched to another branch at the same commit: that one would take the merge, and be told as main.
  s.raw(s.repo, 'branch', 'feature')
  assert.deepEqual(await beside(s, 'status', () => s.raw(s.repo, 'checkout', '-q', 'feature')).merge(info, 'add b'), { kind: 'mainMoved' })
  assert.deepEqual([at('feature'), at('main'), await exists(there)], [head, head, false])

  // Something is committed there while the app looks. With the main folder's commits brought into the
  // worktree, as both have moved on, the merge would take it along, and taking the merge back would lose it.
  s.raw(s.repo, 'checkout', '-q', 'main')
  await s.put(s.repo, 'main.txt', 'of the main folder\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'main moves on')
  let made = ''
  const commits = beside(s, 'merge-base', () => {
    s.raw(s.repo, 'commit', '-q', '--allow-empty', '-m', 'beside')
    made = at('HEAD')
  })
  assert.deepEqual(await commits.merge(info, 'unused'), { kind: 'mainMoved' })
  assert.deepEqual([at('main'), await exists(there)], [made, false])

  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual([merged.before, merged.target, await exists(there)], [made, 'main', true])
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.deepEqual([at('main'), await exists(there)], [made, false])
  // What a model is told of it.
  assert.match(mergeText({ kind: 'mainMoved' }), /^Not merged, and the main folder was left as it is\. .*worktree_status/)
})

test('a merge goes into the git branch that it was asked for into, or is not made and nothing is committed for it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'b.txt', 'B\n')
  const at = (name: string, dir = s.repo): string => s.raw(dir, 'rev-parse', name).trim()
  const there = path.join(s.repo, 'b.txt')
  const head = at('main')
  const shown = await s.worktrees.state(info)
  assert.equal(shown.target, 'main')
  s.raw(s.repo, 'branch', 'feature')
  /** Nothing came of it: no branch has moved, and what was changed in the worktree is as it was. */
  const untouched = async (): Promise<void> => {
    assert.deepEqual([at('main'), at('feature'), at('HEAD', folder), await exists(there)], [head, head, shown.at, false])
    assert.equal(s.raw(folder, 'status', '--porcelain').trim(), '?? b.txt')
  }

  // Switched before the button was pressed, which still names main: the branch it is on now is not the one that was asked for.
  s.raw(s.repo, 'checkout', '-q', 'feature')
  assert.deepEqual(await s.worktrees.merge(info, 'add b', undefined, shown.at ?? '', shown.target), { kind: 'mainMoved' })
  await untouched()
  // Shown as on none, and on one now.
  assert.deepEqual(await s.worktrees.merge(info, 'add b', undefined, shown.at ?? '', null), { kind: 'mainMoved' })
  await untouched()

  // Switched while what was changed in the worktree is committed, before anything is asked of the main folder:
  // the commit is made there, and the merge is not. The same where a model asks, which names no branch.
  s.raw(s.repo, 'checkout', '-q', 'main')
  const away = (): void => void s.raw(s.repo, 'checkout', '-q', 'feature')
  assert.deepEqual(await beside(s, 'commit', away, folder).merge(info, 'add b', undefined, shown.at ?? '', 'main'), { kind: 'mainMoved' })
  assert.deepEqual([at('main'), at('feature'), await exists(there)], [head, head, false])
  s.raw(s.repo, 'checkout', '-q', 'main')
  await s.put(folder, 'c.txt', 'C\n')
  assert.deepEqual(await beside(s, 'commit', away, folder).merge(info, 'add c'), { kind: 'mainMoved' })
  assert.deepEqual([at('main'), at('feature'), await exists(there)], [head, head, false])

  // On no branch, and shown so: said as that. On the branch that was shown: made.
  s.raw(s.repo, 'checkout', '-q', '--detach')
  const now = await s.worktrees.state(info)
  assert.equal(now.target, null)
  assert.deepEqual(await s.worktrees.merge(info, 'unused', undefined, now.at ?? '', now.target), { kind: 'detached' })
  s.raw(s.repo, 'checkout', '-q', 'main')
  const merged = await s.worktrees.merge(info, 'unused', undefined, now.at ?? '', 'main')
  assert.deepEqual(merged.kind === 'merged' && [merged.target, merged.commits, at('main'), at('feature')], ['main', 2, at('HEAD', folder), head])
})

test('a git branch that shares its name with a tag is told apart from it where a merge goes into it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  s.raw(s.repo, 'tag', 'main')
  const shown = await s.worktrees.state(info)
  // Git tells the short name as far as no other has it.
  assert.equal(shown.target, 'heads/main')
  const merged = await s.worktrees.merge(info, 'add b', undefined, shown.at ?? '', shown.target)
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
})

test('a merge does not write over what git ignores in the main folder', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, '.gitignore', '*.env\ncache\nbuild\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'what is not kept in git')
  // The person's own, which git knows nothing of: the keys of a service, and a file that is called as a folder will be.
  await s.put(s.repo, 'app.env', 'SECRET=real\n')
  await s.put(s.repo, 'cache', 'no folder\n')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  // The worktree commits files of those names all the same. Git would put them over the main folder's without a word.
  await s.put(folder, 'app.env', 'SECRET=placeholder\n')
  await s.put(folder, path.join('cache', 'data.txt'), 'data\n')
  s.raw(folder, 'add', '-f', 'app.env', 'cache/data.txt')
  s.raw(folder, 'commit', '-q', '-m', 'adds what the main folder ignores')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  assert.deepEqual(await s.worktrees.merge(info, 'unused'), { kind: 'blocked', files: ['app.env', 'cache'] })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), before)
  assert.equal(await fs.readFile(path.join(s.repo, 'app.env'), 'utf8'), 'SECRET=real\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'cache'), 'utf8'), 'no folder\n')

  // Put out of the way, they let the merge through.
  await fs.rename(path.join(s.repo, 'app.env'), path.join(s.root, 'app.env'))
  await fs.rm(path.join(s.repo, 'cache'))
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')
  assert.equal(await fs.readFile(path.join(s.repo, 'app.env'), 'utf8'), 'SECRET=placeholder\n')
  assert.equal(await fs.readFile(path.join(s.repo, 'cache', 'data.txt'), 'utf8'), 'data\n')

  // A folder that git ignores, where the worktree puts a file: that one is left for git to judge, which is told to keep it.
  await s.put(path.join(s.repo, 'build'), 'keep.txt', 'mine\n')
  await s.put(folder, 'build', 'a file\n')
  s.raw(folder, 'add', '-f', 'build')
  s.raw(folder, 'commit', '-q', '-m', 'a file where the main folder has a folder')
  const then = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), { kind: 'blocked', files: ['build/'] })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), then)
  assert.equal(await fs.readFile(path.join(s.repo, 'build', 'keep.txt'), 'utf8'), 'mine\n')
})

test('however many new files a merge brings, no folder is listed or looked for again for each of them', windowsGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, 'dir/in/x.txt', 'x\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'first')
  /** How often that was, for so many new files. One cannot be read: it is not listed again either, but what is in it is looked for. */
  const listings = async (files: number, closed: string): Promise<number> => {
    const info = await s.worktrees.create(s.repo, 'one')
    for (let i = 0; i < files; i++) await s.put(s.worktrees.folderOf(info), `dir/in/${closed ? 'closed' : 'open'}-${files}-${i}.txt`, 'x\n')
    await s.worktrees.commit(info, 'files')
    let count = 0
    const [{ readdir, realpath }, { readdirSync }] = [fs, syncFs]
    const counted = (dir: unknown): void => {
      if (![s.repo, path.join(s.repo, 'dir')].includes(String(dir))) return
      count++
      if (String(dir) === closed) throw Object.assign(new Error('closed'), { code: 'EPERM' })
    }
    t.mock.method(fs, 'readdir', async (...args: unknown[]) => (counted(args[0]), (readdir as (...all: unknown[]) => Promise<unknown>)(...args)))
    t.mock.method(syncFs, 'readdirSync', (...args: unknown[]) => (counted(args[0]), (readdirSync as (...all: unknown[]) => unknown)(...args)))
    t.mock.method(fs, 'realpath', async (...args: Parameters<typeof realpath>) => {
      if (!closed && String(args[0]).startsWith(path.join(s.repo, 'dir'))) count++
      return realpath(...args)
    })
    syncBuiltinESMExports()
    try {
      assert.equal((await s.worktrees.merge(info, 'merge')).kind, 'merged')
    } finally {
      t.mock.restoreAll()
      syncBuiltinESMExports()
    }
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
    return count
  }
  for (const closed of ['', path.join(s.repo, 'dir')]) {
    const few = await listings(2, closed)
    assert.ok(few > 0)
    assert.equal(await listings(20, closed), few, closed)
  }
})

test('a merge into the main folder takes no module away, and no link', withGit, async (t) => {
  const windows = process.platform === 'win32'
  const files: Change = async (put) => {
    for (const name of ['docs/a.txt', 'docs/b.txt', 'docs/in/c.txt', 'old/in/d.txt', 'e.txt']) await put(name, `${LINES}${name}\n`)
  }
  const instead = (kind: string): Change => async (_put, git) => {
    const id = git('rev-parse', 'HEAD:e.txt').trim()
    git('update-index', '--force-remove', 'sub')
    git('update-index', '--add', '--cacheinfo', `${kind},${id},sub`)
  }
  type Lying = (put: (name: string) => Promise<string>, link: (name: string, to: string) => Promise<void>, dir: string) => Promise<unknown>
  /** The folder that git keeps `docs` in lies elsewhere, with a junction in its place. */
  const elsewhere: Lying = async (_put, link, dir) => {
    await fs.rename(path.join(dir, 'docs'), path.join(dir, '..', 'docs'))
    await link('docs', path.join(dir, '..', 'docs'))
  }
  const module: Lying = (put) => put('sub/.git/HEAD').then(() => put('sub/mine.txt'))
  /** Each: what the worktree commits, what lies in the main folder, and how the merge ends. */
  const cases: Record<string, [ours: Change, lying: Lying, ended: { kind: 'blocked'; files: string[] } | { kind: 'linked'; folders: string[] } | null]> = {
    'a file in the place of a module': [instead('100644'), module, { kind: 'blocked', files: ['sub/'] }],
    'a symbolic link there': [instead('120000'), module, { kind: 'blocked', files: ['sub/'] }],
    'a module that changes, and a file in its place': [async (_put, git) => git('update-index', '--cacheinfo', `160000,${'2'.repeat(40)},sub`), async (put, _link, dir) => fs.rm(path.join(dir, 'sub'), { recursive: true, force: true }).then(() => put('sub')), { kind: 'blocked', files: ['sub'] }],
    'a module that changes': [async (_put, git) => git('update-index', '--cacheinfo', `160000,${'2'.repeat(40)},sub`), module, null],
    'a module that goes': [async (_put, git) => git('update-index', '--force-remove', 'sub'), module, null],
    ...(windows
      ? ({
          'a file that goes behind a link': [async (_put, git) => git('rm', '-q', 'docs/a.txt'), elsewhere, { kind: 'linked', folders: ['docs'] }],
          'one further in': [async (_put, git) => git('rm', '-q', 'docs/in/c.txt'), elsewhere, { kind: 'linked', folders: ['docs'] }],
          'a file that comes there': [add('docs/new.txt'), elsewhere, null],
          'a file that is changed there': [async (put, git) => put('docs/a.txt', 'changed\n').then(() => git('add', '.')), elsewhere, null],
          'a folder that holds only a link to an empty folder': [add('notes'), async (_put, link, dir) => {
            await fs.mkdir(path.join(dir, 'notes', 'deep'), { recursive: true })
            await fs.mkdir(path.join(dir, '..', 'empty'))
            await link('notes/deep/in', path.join(dir, '..', 'empty'))
          }, { kind: 'blocked', files: ['notes/'] }],
          'a folder of git that does so as well': [async (put, git, dir) => {
            git('rm', '-q', '-r', 'old')
            await add('old')(put, git, dir)
          }, async (_put, link, dir) => {
            await fs.mkdir(path.join(dir, '..', 'empty'))
            await link('old/linked', path.join(dir, '..', 'empty'))
          }, { kind: 'blocked', files: ['old/linked'] }]
        } satisfies typeof cases)
      : {}),
    'an empty folder': [add('notes'), async (_put, _link, dir) => fs.mkdir(path.join(dir, 'notes', 'deep'), { recursive: true }), null]
  }
  const check = async (what: string): Promise<void> => {
    const [ours, lying, ended] = cases[what]
    const s = await scratch(t)
    const { info, folder, commit } = await together(s, files)
    await commit(s.repo, async (_put, git) => git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},sub`))
    assert.equal((await s.worktrees.update(info)).kind, 'updated', what)
    await commit(folder, ours)
    // What was put into the index alone is put into the folder as well.
    s.raw(folder, 'reset', '-q', '--hard')
    const mine: string[] = []
    const links: string[] = []
    await lying(
      (name) => s.put(s.repo, name, 'only here\n').finally(() => mine.push(name)),
      (name, to) => fs.symlink(to, path.join(s.repo, name), 'junction').finally(() => links.push(name)),
      s.repo
    )
    const before = s.raw(s.repo, 'rev-parse', 'HEAD')
    const same = async (): Promise<void> => {
      for (const name of mine) assert.equal(await fs.readFile(path.join(s.repo, name), 'utf8'), 'only here\n', `${what}: ${name}`)
      for (const name of links) assert.equal((await fs.lstat(path.join(s.repo, name))).isSymbolicLink(), true, `${what}: ${name}`)
    }
    if (ended) {
      assert.deepEqual(await s.worktrees.merge(info, 'unused'), ended, what)
      assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD'), before, what)
      await same()
      // As the person is told to.
      if (ended.kind === 'blocked') for (const name of ended.files) await fs.rename(path.join(s.repo, name), path.join(s.root, 'away'))
      else {
        await fs.unlink(path.join(s.repo, 'docs'))
        await fs.cp(path.join(s.repo, '..', 'docs'), path.join(s.repo, 'docs'), { recursive: true })
      }
    }
    assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged', what)
    if (!ended) await same()
  }
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 4 }, some))
})

test('a file that is renamed in nothing but the case of its letters is not in the way of its own merge', withGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  // To Windows the new name is the file that lies there already, and git keeps that one.
  s.raw(folder, 'mv', 'a.txt', 'A.txt')
  s.raw(folder, 'commit', '-q', '-m', 'a capital letter')
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')
  assert.deepEqual(s.raw(s.repo, 'ls-files').split(/\r?\n/).filter(Boolean), ['A.txt'])
  assert.deepEqual((await fs.readdir(s.repo)).filter((name) => /^a\.txt$/i.test(name)), ['A.txt'])
})

test('a merge is told as made where the path of the repository is long, and is taken back there', withGit, async (t) => {
  const s = await scratch(t)
  // Git takes `<commit>..<commit>` for the name of a file as well, unless `--` follows, and fails
  // where the path to that is longer than Windows takes: from 178 letters on, for the folder of the
  // repository. The commits were counted that way once git had merged, so a merge that was made was
  // told as an error. From 190 letters on, git makes no worktree at all.
  const lengths = [178, 181, 185]
  if (s.root.length > lengths[0] - 4) {
    t.skip(`the temporary folder is ${s.root.length} letters deep`)
    return
  }
  for (const length of lengths) {
    const repo = path.join(s.root, String(length).padEnd(length - s.root.length - 1, 'x'))
    assert.equal(repo.length, length)
    await fs.mkdir(repo)
    s.raw(repo, 'init', '-q', '-b', 'main', '.')
    await s.put(repo, 'a.txt', 'AAA\n')
    s.raw(repo, 'add', '.')
    s.raw(repo, 'commit', '-q', '-m', 'first')
    s.allowed.add(repo)
    const info = await worktree({ ...s, repo }, 'one')
    await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
    const before = s.raw(repo, 'rev-parse', 'HEAD').trim()

    const merged = await s.worktrees.merge(info, 'add b')
    assert.equal(merged.kind, 'merged', String(length))
    if (merged.kind !== 'merged') return
    assert.deepEqual([merged.before, merged.commits, s.raw(repo, 'rev-parse', 'HEAD').trim()], [before, 1, merged.after], String(length))
    assert.deepEqual(await s.worktrees.undo(repo, merged), { kind: 'undone' }, String(length))
    assert.deepEqual([s.raw(repo, 'rev-parse', 'HEAD').trim(), await exists(path.join(repo, 'b.txt'))], [before, false], String(length))
  }
})

test('a stop keeps a merge into the main folder from being begun, and does not break it off: it is made whole, and told as made', withGit, async (t) => {
  const s = await scratch(t)
  // In the place of a filter of the person's own: as git writes a file of the merge, it waits until it is let go on.
  const [script, waiting, go] = ['wait.mjs', 'waiting.txt', 'go.txt'].map((name) => path.join(s.root, name))
  await fs.writeFile(
    script,
    `import fs from 'node:fs'
const pieces = []
process.stdin.on('data', (piece) => pieces.push(piece))
process.stdin.on('end', () => {
  fs.writeFileSync(${JSON.stringify(waiting)}, '')
  const timer = setInterval(() => {
    if (!fs.existsSync(${JSON.stringify(go)})) return
    clearInterval(timer)
    process.stdout.write(Buffer.concat(pieces), () => process.exit(0))
  }, 20)
})
setTimeout(() => process.exit(1), ${GOES_ON_MS})
`
  )
  s.raw(s.root, 'config', '--global', 'filter.wait.smudge', `'${forShell(process.execPath)}' '${forShell(script)}'`)
  await fs.writeFile(go, '')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, '.gitattributes', 'w.txt filter=wait\n')
  await s.put(folder, 'w.txt', 'written by the merge\n')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const lock = path.join(s.repo, '.git', 'index.lock')
  const written = (): Promise<string | null> => fs.readFile(path.join(s.repo, 'w.txt'), 'utf8').catch(() => null)
  /** The main folder: its commit, what git tells of changes in it, the file of the merge, and whether a lock is on its index. */
  const main = async (): Promise<unknown[]> => [s.raw(s.repo, 'rev-parse', 'HEAD').trim(), s.raw(s.repo, 'status', '--porcelain').trim(), await written(), await exists(lock)]

  // Only the tool of a model is given a stop, that of its turn. It tells the conversation of a merge, which keeps what takes it back.
  const told: Merged[] = []
  const tools = worktreeTools(new ToolRegistry(), { info, worktrees: s.worktrees, merged: (done) => void told.push(done) })
  const merge = (turn: AbortController): Promise<string> => tools.execute('worktree_merge', JSON.stringify({ message: 'the work' }), { workspace: folder, signal: turn.signal })
  const MERGED = /^Merged into main: 2 file\(s\), 1 commit\(s\)\. The main folder is now at [0-9a-f]{10}\./
  /** The merge that was told last is all there, and is taken back by what was told of it. */
  const madeAndTakenBack = async (count: number): Promise<void> => {
    assert.equal(told.length, count)
    const done = told[count - 1]
    assert.deepEqual([done.before, done.target, done.commits], [before, 'main', 1])
    assert.deepEqual(await main(), [done.after, '', 'written by the merge\n', false])
    assert.deepEqual(await s.worktrees.undo(s.repo, done), { kind: 'undone' })
    assert.deepEqual(await main(), [before, '', null, false])
  }

  /** When the test stops the turn: right before git is started for the merge, or as soon as that git has ended. */
  let stop: { when: 'before' | 'after'; turn: AbortController } | null = null
  let merges = 0
  const start = s.git['start']
  s.git['start'] = async (...args) => {
    if (!args[2].slice(args[2].lastIndexOf('-c') + 2).join(' ').startsWith('merge --ff-only')) return start.apply(s.git, args)
    merges++
    if (stop?.when === 'before') stop.turn.abort()
    try {
      return await start.apply(s.git, args)
    } finally {
      if (stop?.when === 'after') stop.turn.abort()
    }
  }

  // Stopped before git is started, nothing is begun in the main folder. What was changed in the worktree was committed on the way
  // there, and that is told with it: asked again, the merge goes on from that commit.
  stop = { when: 'before', turn: new AbortController() }
  const stopped = await merge(stop.turn)
  assert.equal(stopped, stoppedText({ commit: s.raw(folder, 'rev-parse', 'HEAD').trim(), files: 2, updated: null }, info))
  assert.match(stopped, /^Not merged: the call was stopped before the main folder was touched, and nothing was changed there\. What was changed in this worktree was committed as [0-9a-f]{10} \(2 file\(s\)\) on starbench\/one\. That stands\. Call worktree_merge again to merge into the main folder\.$/)
  assert.equal(s.raw(folder, 'status', '--porcelain').trim(), '')
  assert.deepEqual([merges, told.length, await exists(waiting)], [1, 0, false])
  assert.deepEqual(await main(), [before, '', null, false])

  // Stopped as soon as git has made the merge, it is told as made: what git is asked after it, of the files of the merge, hears no stop.
  stop = { when: 'after', turn: new AbortController() }
  assert.match(await merge(stop.turn), MERGED)
  assert.deepEqual([merges, stop.turn.signal.aborted], [2, true])
  await madeAndTakenBack(1)

  // Stopped while git is writing, the merge is made to its end.
  stop = null
  await fs.rm(go)
  await fs.rm(waiting)
  const turn = new AbortController()
  const said = merge(turn)
  try {
    await until(() => exists(waiting))
    // By now git holds its lock on the index, and has not written the file.
    assert.deepEqual([await exists(lock), await written()], [true, null])
    turn.abort()
  } finally {
    await fs.writeFile(go, '')
    await said.catch(() => {})
  }
  assert.match(await said, MERGED)
  assert.equal(merges, 3)
  await madeAndTakenBack(2)
})
