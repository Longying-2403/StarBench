// Run with: node --test test/worktree-own-refs.test.ts
// Commits that refs of a worktree alone name (refs/worktree, refs/bisect, refs/rewritten, in what
// git keeps of it), and those that a rebase or a bisect began at on no git branch: they go with the
// worktree, so they count as its work and are asked about, be its folder there or not. A ref that
// cannot be told is not taken for none, and the worktree stays. Where git keeps refs in a table,
// those cannot be counted, and it is asked about all the same. Tried with git itself, with git
// keeping what it read of folders (`core.fscache`) and without.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { hold } from './hold.ts'
import { dropLink, linkKinds } from './links.ts'
import { began, exists, inTable, refused, scratch, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

const BRANCH = 'starbench/one'
const notRead = refused(/^Git was not run: .* cannot be read right now/)
/** Any refusal: some of what is tried here is refused by the look at `.git` before git is run (git-folder.ts), before it is counted. */
const notRun = refused(/^Git was not run: /)

/** Commits a new file in a worktree, and resolves with the commit. */
async function commit(s: Scratch, folder: string, name: string): Promise<string> {
  await s.put(folder, name, `${name}\n`)
  s.raw(folder, 'add', name)
  s.raw(folder, 'commit', '-q', '-m', name)
  return s.raw(folder, 'rev-parse', 'HEAD').trim()
}

/** A worktree with two commits that the main folder has as well. */
async function merged(s: Scratch, fscache = true): Promise<{ info: WorktreeInfo; folder: string; record: string }> {
  s.raw(s.repo, 'config', '--global', 'core.fscache', String(fscache))
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  for (const name of ['1.txt', '2.txt']) await commit(s, folder, name)
  s.raw(s.repo, 'merge', '-q', '--ff-only', BRANCH)
  return { info, folder, record: path.join(s.repo, '.git', 'worktrees', 'one') }
}

/** A commit made on no git branch, kept by `keep`; then the worktree goes back to its branch, and nothing else names it. */
async function aside(s: Scratch, folder: string, keep: (made: string) => unknown): Promise<string> {
  s.raw(folder, 'checkout', '-q', '--detach')
  const made = await commit(s, folder, 'a1.txt')
  await keep(made)
  s.raw(folder, 'checkout', '-q', BRANCH)
  return made
}

/** What the worktree is told to have, and that it stays when it is asked to go without its work. */
async function counts(s: Scratch, info: WorktreeInfo, files: string[], said: string): Promise<void> {
  const state = await s.worktrees.state(info)
  assert.deepEqual([state.ahead, state.files.map((file) => file.path).sort()], [files.length, files], said)
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: files.length, commits: files.length }, said)
  assert.deepEqual(worktreesOf(s).sort(), [state.gone ? 'one, not found' : 'one', 'repo'], said)
}

for (const fscache of [true, false]) {
  test(`what only refs of the worktree alone name counts, and is asked about, be its folder there or not (core.fscache ${fscache})`, withGit, async (t) => {
    const all: Record<string, (s: Scratch, folder: string) => Promise<unknown>> = {
      'refs/worktree, deep in it': (s, folder) => aside(s, folder, (made) => s.raw(folder, 'update-ref', 'refs/worktree/keep/deep/x', made)),
      'refs/bisect': (s, folder) => aside(s, folder, (made) => s.raw(folder, 'update-ref', 'refs/bisect/bad', made)),
      'refs/rewritten': (s, folder) => aside(s, folder, (made) => s.raw(folder, 'update-ref', 'refs/rewritten/label', made)),
      // An annotated tag of it, whose own ref is deleted: the tag object is gone through.
      'refs/worktree, by a tag': (s, folder) =>
        aside(s, folder, (made) => {
          s.raw(folder, 'tag', '-a', '-m', 'mine', 'mine', made)
          s.raw(folder, 'update-ref', 'refs/worktree/tagged', s.raw(folder, 'rev-parse', 'refs/tags/mine').trim())
          s.raw(folder, 'tag', '-d', 'mine')
        }),
      // A rebase begun on no git branch that stopped, and the worktree moved on: only what git keeps of the rebase names where it began.
      'where a rebase began': async (s, folder) => {
        s.raw(folder, 'checkout', '-q', '--detach')
        await commit(s, folder, 'a1.txt')
        assert.throws(() => s.raw(folder, 'rebase', '-q', '-x', 'false', 'HEAD~1'))
        await began(s, 'rebase')
        s.raw(folder, 'reset', '-q', '--hard', 'main')
      }
    }
    // Without what git keeps of folders, two of them: a ref deep in folders, and a file of the rebase.
    const cases = fscache ? Object.entries(all) : Object.entries(all).filter(([what]) => what === 'refs/worktree, deep in it' || what === 'where a rebase began')
    for (const [what, act] of cases) {
      const s = await scratch(t)
      const { info, folder } = await merged(s, fscache)
      await act(s, folder)
      for (const gone of [false, true]) {
        if (gone) await fs.rm(folder, { recursive: true })
        await counts(s, info, ['a1.txt'], `${what}, ${gone}`)
      }
    }
  })
}

test('what a bisect began at on no git branch counts; what began on a branch, and ORIG_HEAD, do not', withGit, async (t) => {
  // Begun on no branch: BISECT_START names the commit, which no ref of the bisect does.
  let s = await scratch(t)
  let { info, folder } = await merged(s)
  s.raw(folder, 'checkout', '-q', '--detach')
  const first = await commit(s, folder, 'a1.txt')
  await commit(s, folder, 'a2.txt')
  s.raw(folder, 'bisect', 'start', first, 'main~1')
  await began(s, 'bisect')
  s.raw(folder, 'checkout', '-q', '--detach', 'main')
  await counts(s, info, ['a1.txt', 'a2.txt'], 'begun on no branch')

  // Begun on its branch: BISECT_START names the branch, which keeps what it has.
  s = await scratch(t)
  ;({ info, folder } = await merged(s))
  s.raw(folder, 'bisect', 'start', 'HEAD', 'main~1')
  await began(s, 'bisect')
  assert.equal((await s.worktrees.state(info)).ahead, 0)

  // What ORIG_HEAD alone names goes with the worktree, as with git itself.
  s = await scratch(t)
  ;({ info, folder } = await merged(s))
  s.raw(folder, 'checkout', '-q', '--detach')
  await commit(s, folder, 'a1.txt')
  s.raw(folder, 'reset', '-q', '--hard', 'main')
  assert.equal((await s.worktrees.state(info)).ahead, 0)

  // A rebase begun on its branch: where it began is what the branch has, counted once.
  s = await scratch(t)
  ;({ info, folder } = await merged(s))
  await commit(s, folder, 'a1.txt')
  assert.throws(() => s.raw(folder, 'rebase', '-q', '-x', 'false', 'HEAD~1'))
  await began(s, 'rebase')
  s.raw(folder, 'reset', '-q', '--hard', 'main')
  assert.equal((await s.worktrees.state(info)).ahead, 1)
})

test('a ref of the worktree that names another, a tree or a blob adds nothing; one that cannot be told is not taken for none', withGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, record } = await merged(s)
  const refs = path.join(record, 'refs', 'worktree')
  s.raw(folder, 'symbolic-ref', 'refs/worktree/link', 'refs/heads/main')
  s.raw(folder, 'update-ref', 'refs/worktree/tree', s.raw(folder, 'rev-parse', 'HEAD^{tree}').trim())
  s.raw(folder, 'update-ref', 'refs/worktree/blob', s.raw(folder, 'rev-parse', 'HEAD:1.txt').trim())
  assert.equal((await s.worktrees.state(info)).ahead, 0)

  // A commit that only the reflog has now: a lock with all of it in it is a ref that git is writing, and counts.
  const made = await aside(s, folder, () => {})
  const lock = path.join(refs, 'new.lock')
  await fs.writeFile(lock, `${made}\n`)
  await counts(s, info, ['a1.txt'], 'a lock')
  await fs.rm(lock)

  for (const [what, name, text] of [
    ['a lock that is half written', 'new.lock', made.slice(0, 20)],
    ['an empty ref', 'empty', ''],
    ['one that is no ref', 'odd', 'not a ref\n'],
    ['a name that Node cannot read back', `a${String.fromCharCode(0xfffd)}b`, `${made}\n`]
  ]) {
    const file = path.join(refs, name)
    await fs.writeFile(file, text)
    for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), what.startsWith('a name') ? notRun : notRead, what)
    assert.equal(await exists(folder), true, what)
    await fs.rm(file)
  }
  assert.equal((await s.worktrees.state(info)).ahead, 0)
})

test('a ref of the worktree that another program holds is not taken for none', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, record } = await merged(s)
  await aside(s, folder, (made) => s.raw(folder, 'update-ref', 'refs/bisect/bad', made))
  for (const gone of [false, true]) {
    if (gone) await fs.rm(folder, { recursive: true })
    const letGo = hold(path.join(record, 'refs', 'bisect', 'bad'))
    try {
      for (const ask of [() => s.worktrees.state(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), notRead, String(gone))
    } finally {
      letGo()
    }
    await counts(s, info, ['a1.txt'], String(gone))
  }
})

test('a link among the refs of the worktree is not gone through', withGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, record } = await merged(s)
  const made = await aside(s, folder, (one) => s.raw(folder, 'update-ref', 'refs/worktree/keep', one))
  const elsewhere = path.join(s.root, 'elsewhere')
  for (const [kind, link] of await linkKinds(s.root)) {
    await fs.mkdir(elsewhere)
    await fs.writeFile(path.join(elsewhere, 'x'), `${made}\n`)
    const at = path.join(record, 'refs', 'worktree', 'sub')
    await link(elsewhere, at)
    await assert.rejects(s.worktrees.state(info), notRun, kind)
    await dropLink(at)
    await fs.rm(elsewhere, { recursive: true })
  }
  await counts(s, info, ['a1.txt'], 'without the links')
})

test('where git keeps refs in a table, a worktree is asked about before it goes, as its own cannot be counted', withGit, async (t) => {
  const s = await scratch(t)
  if (!inTable(s)) return t.skip('this git keeps no refs in a table')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  for (const gone of [false, true]) {
    if (gone) await fs.rm(folder, { recursive: true })
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'unmerged', files: 0, commits: 0, uncounted: true }, String(gone))
  }
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual(worktreesOf(s), ['repo'])
})
