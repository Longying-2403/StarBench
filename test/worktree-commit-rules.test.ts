// Committing in a worktree while another program holds rules for what to ignore (KNOWN_ISSUES B75),
// tried with git itself. Git takes a `.gitignore` that it is not let open for one that is not there,
// says no more than a warning, and stages what that ignores. Nothing is committed while that is so,
// and what git took in for a moment comes out of the index again before the commit.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { Git } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { hold } from './hold.ts'
import { answering, explained, heldWhile, meddling, refused, scratch, usedBy, whereIs, windowsGit } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

/** As the person may have it: git keeps what it has read of folders, or not. The app has it not either way. */
const BOTH = [true, false] as const

/**
 * A worktree whose folder `sub` has rules that ignore `*.log`, with a change to commit (`b.txt`), a
 * file those rules ignore (`sub/x.log`), and one that was staged against them before (`sub/forced.log`).
 */
async function prepared(s: Scratch, fscache: boolean): Promise<{ info: WorktreeInfo; folder: string; rules: string; before: string }> {
  await fs.appendFile(path.join(s.root, 'gitconfig'), `[core]\n\tfscache = ${fscache}\n`)
  await s.put(s.repo, 'sub/.gitignore', '*.log\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'rules')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const rules = path.join(folder, 'sub', '.gitignore')
  // Unchanged for a while, as rules mostly are: git goes by what its index says of the file, and
  // does not open it to stage the rest. Just checked out, it would, and fail where it cannot.
  const past = new Date(Date.now() - 60_000)
  await fs.utimes(rules, past, past)
  s.raw(folder, 'update-index', '-q', '--refresh')
  await s.put(folder, 'b.txt', 'BBB\n')
  await s.put(folder, 'sub/x.log', 'ignored\n')
  await s.put(folder, 'sub/forced.log', 'staged anyway\n')
  s.raw(folder, 'add', '-f', 'sub/forced.log')
  return { info, folder, rules, before: s.raw(folder, 'rev-parse', 'HEAD').trim() }
}

/** The files of a commit, or of the index (`:`), by their names. */
function filesOf(s: Scratch, folder: string, commit: string): string[] {
  const listed = commit === ':' ? s.raw(folder, 'ls-files', '-z') : s.raw(folder, 'ls-tree', '-r', '-z', '--name-only', commit)
  return listed.split('\0').filter(Boolean).sort()
}

/** What is staged and not committed. */
const staged = (s: Scratch, folder: string): string[] => s.raw(folder, 'diff', '--cached', '--name-only', '-z').split('\0').filter(Boolean).sort()

/** What the last commit holds once the commit went as it should: the change and what was staged before, not what the rules ignore. */
const COMMITTED = ['a.txt', 'b.txt', 'sub/.gitignore', 'sub/forced.log']

test('nothing is committed while another program holds rules for what to ignore', windowsGit, async (t) => {
  for (const fscache of BOTH) {
    const said = `fscache ${fscache}`
    const s = await scratch(t)
    const { info, folder, rules, before } = await prepared(s, fscache)
    // Left to itself, git takes the ignored file for a new one.
    const letGo = hold(rules)
    try {
      assert.match(s.raw(folder, 'status', '--porcelain', '--untracked-files=all'), /^\?\? sub\/x\.log$/m, said)
      await assert.rejects(s.worktrees.commit(info, 'two'), refused(/sub[\\/]\.gitignore cannot be read right now/), said)
    } finally {
      letGo()
    }
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD').trim(), before, said)
    assert.deepEqual(staged(s, folder), ['sub/forced.log'], said)
    // Once it is let go, the commit goes as ever.
    const done = await s.worktrees.commit(info, 'two')
    assert.ok(done.commit, said)
    assert.deepEqual(filesOf(s, folder, 'HEAD'), COMMITTED, said)
    assert.equal(await fs.readFile(path.join(folder, 'sub', 'x.log'), 'utf8'), 'ignored\n', said)
  }
})

test('rules held for a moment are waited for', windowsGit, async (t) => {
  for (const fscache of BOTH) {
    const said = `fscache ${fscache}`
    const s = await scratch(t)
    const { info, folder, rules } = await prepared(s, fscache)
    const letGo = hold(rules)
    try {
      const git = meddling(s, 'status', 'after', async () => letGo())
      const done = await new Worktrees({ whereIs, usedBy, git }).commit(info, 'two')
      assert.ok(done.commit, said)
    } finally {
      letGo()
    }
    assert.deepEqual(filesOf(s, folder, 'HEAD'), COMMITTED, said)
    assert.deepEqual(staged(s, folder), [], said)
  }
})

test('what git staged while it could not read the rules comes out of the index again', windowsGit, async (t) => {
  for (const fscache of BOTH) {
    const said = `fscache ${fscache}`
    const s = await scratch(t)
    const { info, folder, rules } = await prepared(s, fscache)
    // Held only while git stages: the look before read all rules.
    const stop = heldWhile(s, 'add', () => rules)
    let atCommit: string[] = []
    const git = meddling(s, 'commit', 'before', async () => void (atCommit = staged(s, folder)))
    try {
      const done = await new Worktrees({ whereIs, usedBy, git }).commit(info, 'two')
      assert.ok(done.commit, said)
    } finally {
      stop()
    }
    // Right before the commit, nothing was staged that the look before did not tell of.
    assert.deepEqual(atCommit, ['b.txt', 'sub/forced.log'], said)
    assert.deepEqual(filesOf(s, folder, 'HEAD'), COMMITTED, said)
    assert.deepEqual(filesOf(s, folder, ':'), COMMITTED, said)
    assert.equal(await fs.readFile(path.join(folder, 'sub', 'x.log'), 'utf8'), 'ignored\n', said)
    assert.match(s.raw(folder, 'status', '--porcelain', '--ignored', '--untracked-files=all'), /^!! sub\/x\.log$/m, said)
  }
})

test('where what git staged cannot be taken out again, nothing is committed and the person is told', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, rules, before } = await prepared(s, true)
  const stop = heldWhile(s, 'add', () => rules)
  const git: Git = answering(s, { 'rm --cached': { code: 128, stdout: '', stderr: 'fatal: not now\n' } })
  try {
    await assert.rejects(new Worktrees({ whereIs, usedBy, git }).commit(info, 'two'), explained(/could not all be taken out of the index again/))
  } finally {
    stop()
  }
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD').trim(), before)
  // As the person is told: what git took in is still staged.
  assert.deepEqual(staged(s, folder), ['b.txt', 'sub/forced.log', 'sub/x.log'])
})

test('a commit without held rules goes as ever', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info, folder } = await prepared(s, true)
  const done = await s.worktrees.commit(info, 'two')
  assert.ok(done.commit)
  assert.equal(done.files, 2)
  assert.deepEqual(filesOf(s, folder, 'HEAD'), COMMITTED)
  assert.deepEqual(staged(s, folder), [])
})
