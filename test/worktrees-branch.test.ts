// The git branch of a worktree, where git cannot read it, or where it moves on meanwhile: none of
// its commits is lost unasked. Tried with git itself. While another program holds the file that a
// branch is in (test/hold.ts), git takes it for none. What git keeps of an open merge is in here
// as well, as that can be held the same way.

import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { GitResult } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { hold } from './hold.ts'
import { listen } from './pipe.ts'
import { STATUSES, add, answering, appBranches, exists, heldWhile, inTable, meddling, refused, scratch, together, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

const BRANCH = 'starbench/one'
const REF = `refs/heads/${BRANCH}`

/** A worktree with a commit that the main folder does not have. */
async function committed(s: Scratch): Promise<{ info: WorktreeInfo; folder: string; tip: string }> {
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'b.txt', 'B\n')
  const { commit } = await s.worktrees.commit(info, 'b')
  return { info, folder, tip: commit ?? '' }
}

/** Where a branch is now. */
const tipOf = (s: Scratch, ref = REF): string => s.raw(s.repo, 'rev-parse', '--verify', `${ref}^{commit}`).trim()

/** A commit on top of another one, in no branch. */
const onTop = (s: Scratch, of: string): string => s.raw(s.repo, 'commit-tree', '-p', of, '-m', 'later', `${of}^{tree}`).trim()

const notRead = (...names: string[]) => refused(new RegExp(`^Git was not run: .*\\.git[\\\\/]${names.join('[\\\\/]')} cannot be read right now`))

/** Git before 2.43: it cannot tell a branch that is held from none. */
const OLDER: Readonly<Record<string, GitResult>> = { 'show-ref --exists': { code: 129, stdout: '', stderr: "error: unknown option `exists'" } }

/** What tells of the branch, by where git keeps it: the file to hold, and what is said to be unreadable. Null where git keeps none there. */
const PLACES: Record<string, (s: Scratch, tip: string) => [held: string, said: string[]] | null> = {
  'a file of its own': (s) => [path.join(s.repo, '.git', ...REF.split('/')), REF.split('/')],
  'a file with others': (s) => {
    s.raw(s.repo, 'pack-refs', '--all')
    return [path.join(s.repo, '.git', 'packed-refs'), ['packed-refs']]
  },
  'a table': (s) => {
    const tables = path.join(s.repo, '.git', 'reftable')
    const table = readdirSync(tables).find((name) => name.endsWith('.ref'))
    return table === undefined ? null : [path.join(tables, table), ['reftable']]
  },
  'its commit, in a file of its own': (s, tip) => [path.join(s.repo, '.git', 'objects', tip.slice(0, 2), tip.slice(2)), ['objects']]
}

test('where what tells of its git branch is held, a worktree is not said to have no commits, and stays', windowsGit, async (t) => {
  for (const [what, place] of Object.entries(PLACES)) {
    const s = await scratch(t)
    if (what === 'a table' && !inTable(s)) continue
    const { info, folder, tip } = await committed(s)
    for (const gone of [false, true]) {
      if (gone) await fs.rm(folder, { recursive: true })
      const [file, said] = place(s, tip) ?? assert.fail(what)
      const letGo = hold(file)
      try {
        const asks = [() => s.worktrees.state(info), () => s.worktrees.removable(info), () => s.worktrees.remove(info), () => s.worktrees.remove(info, { discard: true })]
        for (const ask of asks) await assert.rejects(ask(), notRead(...said), `${what}, ${gone}`)
      } finally {
        letGo()
      }
      assert.deepEqual([tipOf(s), worktreesOf(s), await exists(path.join(folder, 'b.txt'))], [tip, gone ? ['one, not found', 'repo'] : ['one', 'repo'], !gone], what)
      // Where git keeps refs in a table, those of the worktree alone are not counted, and it says so (`uncounted`).
      assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 1, commits: 1, ...(what === 'a table' ? { uncounted: true } : {}) }, what)
    }
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, what)
    assert.equal(appBranches(s), '', what)
  }
})

test('one that is held only as its commit is asked for is asked for again', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info } = await committed(s)
  let letGo = (): void => {}
  const first = meddling(s, `rev-parse --verify --quiet ${REF}`, 'after', async () => letGo())
  const git = meddling({ ...s, git: first }, `rev-parse --verify --quiet ${REF}`, 'before', async () => void (letGo = hold(path.join(s.repo, '.git', ...REF.split('/')))))
  try {
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git }).remove(info), { kind: 'unmerged', files: 1, commits: 1 })
  } finally {
    letGo()
  }
})

test('git before 2.43 does not tell a branch that is held from none, and it stays with its commits', windowsGit, async (t) => {
  for (const what of ['a file of its own', 'a file with others']) {
    const s = await scratch(t)
    const { info, folder, tip } = await committed(s)
    const [file, said] = PLACES[what](s, tip) ?? assert.fail(what)
    const letGo = hold(file)
    try {
      await fs.rm(folder, { recursive: true })
      if (what === 'a file of its own') {
        // Held as the commits are counted, and not any more as git is to delete the branch.
        const git = meddling({ ...s, git: answering(s, OLDER) }, 'worktree remove', 'before', async () => letGo())
        assert.deepEqual(await new Worktrees({ whereIs, usedBy, git }).remove(info), { kind: 'removed' })
      } else {
        await assert.rejects(new Worktrees({ whereIs, usedBy, git: answering(s, OLDER) }).remove(info), notRead(...said))
      }
    } finally {
      letGo()
    }
    assert.equal(tipOf(s), tip, what)
  }
  // As it is told otherwise: one that is there, and one that is not.
  const s = await scratch(t)
  const { info, tip } = await committed(s)
  const older = new Worktrees({ whereIs, usedBy, git: answering(s, OLDER) })
  assert.deepEqual(await older.removable(info), { kind: 'unmerged', files: 1, commits: 1 })
  await assert.rejects(older.create(s.repo, 'one'), /there already/)
  await fs.rm(path.join(s.repo, '.git', 'objects', tip.slice(0, 2), tip.slice(2)), { force: true })
  await fs.rm(older.folderOf(info), { recursive: true })
  await assert.rejects(older.create(s.repo, 'one'), /The git branch starbench\/one is there already/)
  assert.deepEqual(await older.remove(info), { kind: 'removed' })
  assert.equal(appBranches(s), BRANCH)
  assert.equal((await older.create(s.repo, 'two')).name, 'two')
})

test('what is committed after the commits were counted stays in its git branch', withGit, async (t) => {
  // In the worktree itself. Once git has told last of all what has changed there, it is counted.
  // It is not after git has told once more what the worktree is at.
  for (const [words, number, counts] of [['status', STATUSES, true], ['rev-parse --verify --quiet HEAD^{commit}', 2, false]] as const) {
    const s = await scratch(t)
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const late = async (): Promise<void> => {
      await s.put(folder, 'late.txt', 'late\n')
      s.raw(folder, 'add', '.')
      s.raw(folder, 'commit', '-q', '-m', 'late')
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, words, 'after', late, number) })
    assert.deepEqual(await worktrees.remove(info), counts ? { kind: 'unmerged', files: 1, commits: 1 } : { kind: 'removed' })
    assert.deepEqual([await exists(folder), worktreesOf(s), s.raw(s.repo, 'log', '-n1', '--format=%s', BRANCH).trim()], [counts, counts ? ['one', 'repo'] : ['repo'], 'late'])
  }

  // By somebody who moves the branch, or makes it where there was none. The folder is there, or is not.
  for (const gone of [false, true]) {
    for (const none of [false, true]) {
      if (none && !gone) continue
      const said = `${gone}, ${none}`
      const s = await scratch(t)
      const info = await s.worktrees.create(s.repo, 'one')
      if (gone) await fs.rm(s.worktrees.folderOf(info), { recursive: true })
      if (none) s.raw(s.repo, 'update-ref', '-d', REF)
      const moved = onTop(s, tipOf(s, 'HEAD'))
      const move = async (): Promise<void> => void s.raw(s.repo, 'update-ref', REF, moved)
      const git = none ? meddling(s, 'show-ref --exists', 'after', move) : meddling(s, 'rev-list', 'after', move)
      assert.deepEqual(await new Worktrees({ whereIs, usedBy, git }).remove(info), { kind: 'removed' }, said)
      assert.deepEqual([worktreesOf(s), tipOf(s)], [['repo'], moved], said)
    }
  }

  // All of it goes with a yes, and so does what is counted as it is thrown away.
  const other = await scratch(t)
  const { info: thrown } = await committed(other)
  assert.deepEqual(await other.worktrees.remove(thrown, { discard: true }), { kind: 'removed' })
  assert.equal(appBranches(other), '')
})

test('a git branch that is there already stays where a worktree cannot be made, also where it is held', windowsGit, async (t) => {
  for (const what of ['a file of its own', 'a file with others', 'a table']) {
    const s = await scratch(t)
    if (what === 'a table' && !inTable(s)) continue
    const tip = onTop(s, tipOf(s, 'HEAD'))
    s.raw(s.repo, 'update-ref', REF, tip)
    const [file, said] = PLACES[what](s, tip) ?? assert.fail(what)
    const letGo = hold(file)
    try {
      // Git keeps `HEAD` in the table as well, and finds no commit by it. The app does not read tables, so it says neither that there is none yet nor that the table is held: it names both.
      await assert.rejects(s.worktrees.create(s.repo, 'one'), what === 'a table' ? /Git found no commit in this repository that a worktree could start from\. Either nothing was committed there yet, or git could not read the git branch/ : notRead(...said), what)
    } finally {
      letGo()
    }
    assert.deepEqual([tipOf(s), worktreesOf(s), await exists(path.join(s.repo, '.starbench'))], [tip, ['repo'], false], what)
  }

  // Git before 2.43 goes on to make it, and cannot, for as long as the branch is held.
  const s = await scratch(t)
  const tip = onTop(s, tipOf(s, 'HEAD'))
  s.raw(s.repo, 'update-ref', REF, tip)
  const letGo = hold(path.join(s.repo, '.git', ...REF.split('/')))
  try {
    const git = meddling({ ...s, git: answering(s, OLDER) }, 'worktree add', 'after', async () => letGo())
    await assert.rejects(new Worktrees({ whereIs, usedBy, git }).create(s.repo, 'one'), /git worktree failed/)
  } finally {
    letGo()
  }
  assert.deepEqual([tipOf(s), worktreesOf(s), await exists(path.join(s.repo, '.starbench'))], [tip, ['repo'], false])
})

test('the git branch of a worktree that could not be made goes only as long as it is where the worktree was to start', withGit, async (t) => {
  for (const moved of [false, true]) {
    const s = await scratch(t)
    const later = onTop(s, tipOf(s, 'HEAD'))
    const badly = meddling(s, 'worktree add', 'after', async () => {
      if (moved) s.raw(s.repo, 'update-ref', REF, later)
      throw new Error('ended badly')
    })
    await assert.rejects(new Worktrees({ whereIs, usedBy, git: badly }).create(s.repo, 'one'), /ended badly/)
    assert.deepEqual([appBranches(s), worktreesOf(s)], [moved ? BRANCH : '', ['repo']])
    if (moved) assert.equal(tipOf(s), later)
  }
})

test('a git branch that is broken, or whose commit is not there, is not deleted', withGit, async (t) => {
  for (const text of ['', 'nothing\n']) {
    for (const gone of [true, false]) {
      const said = `${JSON.stringify(text)}, ${gone}`
      const s = await scratch(t)
      const { info, folder, tip } = await committed(s)
      if (gone) await fs.rm(folder, { recursive: true })
      const file = path.join(s.repo, '.git', ...REF.split('/'))
      await fs.writeFile(file, text)
      // Without a commit, git takes all that is there for new. So it is asked about.
      const { ahead, uncommitted } = await s.worktrees.state(info)
      assert.deepEqual([ahead, uncommitted], [0, gone ? 0 : 2], said)
      if (!gone) assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 2, commits: 0 }, said)
      assert.deepEqual(await s.worktrees.remove(info, { discard: !gone }), { kind: 'removed' }, said)
      assert.deepEqual([worktreesOf(s), await fs.readFile(file, 'utf8')], [['repo'], text], said)
      // Git also keeps where the branch was. Its last commit can be found by that.
      assert.match(await fs.readFile(path.join(s.repo, '.git', 'logs', ...REF.split('/')), 'utf8'), new RegExp(` ${tip} .*\n$`), said)
      assert.equal(s.raw(s.repo, 'cat-file', '-t', tip).trim(), 'commit', said)
      await assert.rejects(s.worktrees.create(s.repo, 'one'), /git worktree failed/, said)
      assert.deepEqual([await exists(path.join(s.repo, '.starbench')), await fs.readFile(file, 'utf8')], [false, text], said)
    }
  }

  const s = await scratch(t)
  const { info, folder, tip } = await committed(s)
  const [object, away] = [path.join(s.repo, '.git', 'objects', tip.slice(0, 2), tip.slice(2)), path.join(s.root, 'object')]
  await fs.rename(object, away)
  // That can be so for as long as a pack is held. What is changed in the worktree cannot be told either.
  await assert.rejects(s.worktrees.state(info), notRead('objects'))
  for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) await assert.rejects(ask())
  assert.deepEqual([await exists(path.join(folder, 'b.txt')), worktreesOf(s)], [true, ['one', 'repo']])
  await fs.rm(folder, { recursive: true })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  await fs.rename(away, object)
  assert.deepEqual([worktreesOf(s), tipOf(s)], [['repo'], tip])
})

test('what is left of a record is in nobody\'s way where another program held a file in it as git deleted it', windowsGit, async (t) => {
  const left = (s: Scratch): string[] => readdirSync(path.join(s.repo, '.git', 'worktrees', 'one'))
  /** Nothing of it keeps another worktree from being used, nor this conversation from being deleted. */
  const goesOn = async (s: Scratch, info: WorktreeInfo, other: WorktreeInfo, said: string): Promise<void> => {
    await s.put(s.worktrees.folderOf(other), 'c.txt', 'C\n')
    assert.equal((await s.worktrees.state(other)).uncommitted, 1, said)
    assert.equal((await s.worktrees.merge(other, 'c')).kind, 'merged', said)
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' }, said)
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo', 'two'], 'starbench/two'], said)
    assert.equal((await s.worktrees.create(s.repo, 'one')).name, 'one', said)
  }
  // Git begins with `commondir`, goes on in this order, and stops at the first that it cannot delete.
  for (const name of ['HEAD', 'index', 'logs/HEAD']) {
    for (const gone of [false, true]) {
      const said = `${name}, ${gone}`
      const s = await scratch(t)
      const [info, other] = [await s.worktrees.create(s.repo, 'one'), await s.worktrees.create(s.repo, 'two')]
      if (gone) await fs.rm(s.worktrees.folderOf(info), { recursive: true })
      let letGo = (): void => {}
      const git = meddling(s, 'worktree remove', 'before', async () => void (letGo = hold(path.join(s.repo, '.git', 'worktrees', 'one', ...name.split('/')))))
      try {
        await assert.rejects(new Worktrees({ whereIs, usedBy, git }).remove(info), /git worktree failed/, said)
      } finally {
        letGo()
      }
      assert.deepEqual([left(s).includes('commondir'), left(s).includes(name.split('/')[0])], [false, true], said)
      await goesOn(s, info, other, said)
    }
  }

  // As somebody has git forget it. It takes one whose place it cannot read for gone.
  for (const name of ['gitdir', 'HEAD']) {
    const s = await scratch(t)
    const [info, other] = [await s.worktrees.create(s.repo, 'one'), await s.worktrees.create(s.repo, 'two')]
    await fs.rm(s.worktrees.folderOf(info), { recursive: true })
    const letGo = hold(path.join(s.repo, '.git', 'worktrees', 'one', name))
    try {
      s.raw(s.repo, 'worktree', 'prune')
    } catch {
      // It can end badly for that.
    } finally {
      letGo()
    }
    assert.deepEqual([left(s).includes('commondir'), left(s).includes(name), left(s).includes('HEAD')], [false, true, true], name)
    await goesOn(s, info, other, `prune, ${name}`)
  }
})

test('a worktree is forgotten also where git does not list it just then, as its place is held', windowsGit, async (t) => {
  for (const gone of [false, true]) {
    const s = await scratch(t)
    const [info, other] = [await s.worktrees.create(s.repo, 'one'), await s.worktrees.create(s.repo, 'two')]
    if (gone) await fs.rm(s.worktrees.folderOf(info), { recursive: true })
    const place = path.join(s.repo, '.git', 'worktrees', 'one', 'gitdir')
    const letGo = hold(place)
    assert.deepEqual(worktreesOf(s), ['repo', 'two'])
    letGo()
    heldWhile(s, 'worktree list', () => place, 2)
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' }, String(gone))
    assert.deepEqual([worktreesOf(s), appBranches(s), await exists(place)], [['repo', 'two'], 'starbench/two', false], String(gone))
    assert.deepEqual(await s.worktrees.remove(other), { kind: 'removed' })
  }

  // For as long as it is held, that is said. The worktree can be taken away again after that.
  const s = await scratch(t)
  const { info, folder } = await committed(s)
  s.raw(s.repo, 'merge', '-q', '--ff-only', BRANCH)
  let letGo = (): void => {}
  const start = s.git['start']
  let lists = 0
  s.git['start'] = (...args) => {
    if (args[2].join(' ').includes('worktree list') && ++lists === 2) letGo = hold(path.join(s.repo, '.git', 'worktrees', 'one', 'gitdir'))
    return start.apply(s.git, args)
  }
  try {
    await assert.rejects(s.worktrees.remove(info), notRead('worktrees', 'one', 'gitdir'))
  } finally {
    letGo()
  }
  assert.deepEqual([worktreesOf(s), appBranches(s), await exists(folder)], [['one, not found', 'repo'], BRANCH, false])
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])
})

test('a merge is open also while what git keeps of it is held, and is not given up then', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, add('c.txt'))
  const change = (dir: string, text: string): Promise<void> =>
    commit(dir, async (put, git) => {
      await put('c.txt', text)
      git('add', 'c.txt')
    })
  await change(folder, 'in the worktree\n')
  await change(s.repo, 'in the main folder\n')
  assert.equal((await s.worktrees.update(info)).kind, 'conflict')
  // Nothing is different from the last commit by now. All that is left to do is to commit the merge.
  assert.equal((await s.worktrees.resolve(info, 'c.txt', 'worktree')).kind, 'settled')
  assert.equal((await s.worktrees.state(info)).uncommitted, 0)
  const file = path.join(s.repo, '.git', 'worktrees', 'one', 'MERGE_HEAD')
  const letGo = hold(file)
  try {
    const told = await s.worktrees.update(info)
    assert.ok(told.kind === 'conflict' && told.open)
    await assert.rejects(s.worktrees.merge(info, 'x'), /MERGE_HEAD/)
  } finally {
    letGo()
  }
  assert.equal(await exists(file), true)
  assert.equal((await s.worktrees.merge(info, 'both')).kind, 'merged')
  assert.equal(s.raw(s.repo, 'log', '-n1', '--format=%p').trim().split(' ').length, 2)
  assert.equal(await fs.readFile(path.join(s.repo, 'c.txt'), 'utf8'), 'in the worktree\n')

  // Whatever it is, as it is to git. A link is not gone by, and git is not run where there is one.
  await change(s.repo, 'later\n')
  await fs.mkdir(file)
  assert.throws(() => s.raw(folder, 'merge', 'main'), /MERGE_HEAD exists/)
  const told = await s.worktrees.update(info)
  assert.ok(told.kind === 'conflict' && told.open)
  await fs.rmdir(file)
  const { place, looked } = await listen(t)
  if (await fs.symlink(place, file, 'file').then(() => true, () => false)) {
    for (const ask of [() => s.worktrees.update(info), () => s.worktrees.merge(info, 'x'), () => s.worktrees.state(info)]) {
      await assert.rejects(ask(), refused(/^Git was not run: the way to .*MERGE_HEAD goes through a link to another computer/))
      assert.equal(await looked(), 0)
    }
    await fs.unlink(file)
  }
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
})
