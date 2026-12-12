// Two things that were told wrong of a repository, tried with git itself: a git branch that could
// not be read was told as "no commit yet", and changes that git put aside were told as two
// commits. Nothing else changes by how they are told: no worktree is made, and nothing is lost.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Explained } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { hold } from './hold.ts'
import { answering, exists, heldWhile, inTable, scratch, usedBy, whereIs, windowsGit, withGit } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

/** How git asks for the commit that a new worktree starts from. */
const ASKED = 'rev-parse --verify --quiet HEAD^{commit}'
/** Git that finds no commit there, and says nothing: as it does where it cannot open the file of the branch. */
const findsNone = (s: Scratch): Worktrees => new Worktrees({ whereIs, usedBy, git: answering(s, { [ASKED]: { code: 1, stdout: '', stderr: '' } }) })

const NONE = /^This repository has no commit yet, and a worktree starts from one\. Commit something first\.$/
const HELD = /^The git branch that the main folder is on cannot be read right now: another program has a file in the \.git folder of this repository open\. No worktree was made\. Try again in a moment\.$/
const EITHER = /^Git found no commit in this repository that a worktree could start from\. Either nothing was committed there yet, or git could not read the git branch that the main folder is on: another program can have its file open just now\./
/** What the person is told, in the language of the app, begins with this. */
const TOLD = new Map<RegExp, string>([
  [NONE, '这个仓库还没有任何提交，'],
  [HELD, '暂时读不到主文件夹所在的 git 分支，所以没有建 worktree：'],
  [EITHER, 'git 在这个仓库里没有找到提交，而 worktree 要从一个提交出发。可能是仓库还没有任何提交，也可能是']
])
/** A worktree is refused by one of the three, to the model and to the person, and nothing is made. */
const refusedBy = async (worktrees: Worktrees, repo: string, said: RegExp, what: string): Promise<void> => {
  await assert.rejects(
    worktrees.create(repo, 'one'),
    (err: unknown) => {
      assert.ok(err instanceof Explained, `${what}: ${String(err)}`)
      assert.match(err.message, said, what)
      assert.ok(err.told.startsWith(TOLD.get(said) ?? assert.fail(what)), `${what}: ${err.told}`)
      return true
    },
    what
  )
  assert.equal(await exists(path.join(repo, '.starbench')), false, what)
}

test('a repository without a commit is told as that only where the app reads for itself that its branch is nowhere', withGit, async (t) => {
  // Nothing was committed: the branch is in no file of its own, and in no file with others.
  const s = await scratch(t)
  const empty = path.join(s.root, 'empty')
  await fs.mkdir(empty)
  s.raw(empty, 'init', '-q', '-b', 'main', '.')
  s.allowed.add(empty)
  await refusedBy(s.worktrees, empty, NONE, 'nothing committed')
  // Nor where other branches are kept together in a file, and this one is not among them.
  await fs.writeFile(path.join(empty, '.git', 'packed-refs'), `# pack-refs with: peeled fully-peeled sorted \n${'1'.repeat(40)} refs/heads/mainly\n`)
  await refusedBy(s.worktrees, empty, NONE, 'another branch in the file with others')

  // The branch is there, in a file of its own, and git found no commit by it: it cannot be told here why.
  await refusedBy(findsNone(s), s.repo, EITHER, 'a file of its own')
  // In the file with others.
  s.raw(s.repo, 'pack-refs', '--all')
  assert.equal(await exists(path.join(s.repo, '.git', 'refs', 'heads', 'main')), false)
  await refusedBy(findsNone(s), s.repo, EITHER, 'a file with others')
  // On no branch.
  s.raw(s.repo, 'checkout', '-q', '--detach')
  await refusedBy(findsNone(s), s.repo, EITHER, 'on no branch')
  // On a branch by a name that nothing is read by here, and that git takes for none either.
  for (const named of ['ref: refs/heads/.hidden\n', 'ref: refs/heads/a:b\n', 'ref: refs/heads/../../HEAD\n', 'ref: refs/heads/a\\b\n', 'ref: refs/tags/v1\n']) {
    await fs.writeFile(path.join(empty, '.git', 'HEAD'), named)
    await refusedBy(findsNone(s), empty, EITHER, JSON.stringify(named))
  }

  // A branch whose name has other letters than ASCII: its file is looked for under its own name.
  const named = await scratch(t)
  named.raw(named.repo, 'checkout', '-q', '-b', '功能')
  assert.equal(await exists(path.join(named.repo, '.git', 'refs', 'heads', '功能')), true)
  await refusedBy(findsNone(named), named.repo, EITHER, 'a name in other letters, in a file of its own')
  named.raw(named.repo, 'pack-refs', '--all')
  assert.equal(await exists(path.join(named.repo, '.git', 'refs', 'heads', '功能')), false)
  await refusedBy(findsNone(named), named.repo, EITHER, 'a name in other letters, in the file with others')
  // And one that is nowhere, by such a name.
  named.raw(named.repo, 'checkout', '-q', '--orphan', '新的')
  await refusedBy(named.worktrees, named.repo, NONE, 'a name in other letters, nowhere')
  // A name that is not written as git writes names tells nothing.
  await fs.writeFile(path.join(named.repo, '.git', 'HEAD'), Buffer.concat([Buffer.from('ref: refs/heads/'), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]))
  await refusedBy(findsNone(named), named.repo, EITHER, 'a name that is no text')

  // Git keeps the branches in a table, which the app does not read.
  const tabled = await scratch(t)
  if (inTable(tabled)) await refusedBy(findsNone(tabled), tabled.repo, EITHER, 'a table')
})

test('a git branch that another program holds is told as held where the app cannot open it either, and as either where it can by then', windowsGit, async (t) => {
  const s = await scratch(t)
  const file = path.join(s.repo, '.git', 'refs', 'heads', 'main')
  // Held all the while: git finds no commit, and the app cannot open the file either.
  const letGo = hold(file)
  try {
    await refusedBy(s.worktrees, s.repo, HELD, 'held all the while')
  } finally {
    letGo()
  }
  // Held just while git looks: the app can read the file by the time it looks, and names both.
  const free = heldWhile(s, ASKED, () => file)
  await refusedBy(s.worktrees, s.repo, EITHER, 'held while git looks')
  free()
  // Let go of, a worktree is made.
  assert.equal((await s.worktrees.create(s.repo, 'one')).name, 'one')
})

test('changes that git put aside count as one piece of work, and commits that do not stand behind them as git makes them still count', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const record = path.join(s.repo, '.git', 'worktrees', 'one')
  /** The commits that nothing but the worktree keeps, as git counts them. */
  const lone = (id: string): number => Number(s.raw(s.repo, 'rev-list', '--count', id, '--not', 'HEAD', '--glob=refs/*').trim())
  const asked = async (): Promise<unknown[]> => [(await s.worktrees.state(info)).ahead, await s.worktrees.removable(info)]

  // With a file that git did not know, it keeps three commits: the changes, what was staged, and that file.
  await s.put(folder, 'a.txt', 'AAA\nchanged\n')
  await s.put(folder, 'new.txt', 'new\n')
  s.raw(folder, 'stash', 'push', '-q', '-u')
  const aside = s.raw(folder, 'rev-parse', 'stash@{0}').trim()
  s.raw(folder, 'stash', 'drop', '-q')
  await s.put(record, 'MERGE_AUTOSTASH', `${aside}\n`)
  assert.equal(lone(aside), 3)
  // The file that git did not know is in a commit behind the one of the changes, and is not among the files told.
  assert.deepEqual(await asked(), [1, { kind: 'unmerged', files: 1, commits: 1 }])

  // A commit that is named there and is not made that way: what stands behind it is work, and all of it counts.
  const tree = s.raw(s.repo, 'rev-parse', 'HEAD^{tree}').trim()
  const first = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const made = (message: string, ...on: string[]): string => s.raw(s.repo, 'commit-tree', tree, ...on.flatMap((one) => ['-p', one]), '-m', message).trim()
  const one = made('one', first)
  const two = made('two', one)
  const joined = made('joined', first, two)
  await s.put(record, 'MERGE_AUTOSTASH', `${joined}\n`)
  assert.equal(lone(joined), 3)
  assert.deepEqual(await asked(), [3, { kind: 'unmerged', files: 0, commits: 3 }])
})
