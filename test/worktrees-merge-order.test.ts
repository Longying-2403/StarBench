// D25: a model that asks for a merge of a worktree the person moved to another git branch, or to
// no branch at commits that are not all its own, with changes not committed and no message, is
// told of that first, as the merge itself tells it. Told of the changes first, it would commit
// them and be refused once more, for the branch. Where the worktree stands where its state is
// counted, the message is asked for as before. Asking only looks: nothing is changed by it.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { ToolRegistry } from '../src/main/tools.ts'
import { mergeText, worktreeTools } from '../src/main/worktree-tools.ts'
import { scratch, withGit, worktree } from './worktree-scratch.ts'

const OWN = 'starbench/one'
const NOT_COMMITTED = /^Not merged: the worktree has changes that are not committed\. Commit them with worktree_commit/

/** A worktree with a file not committed, the tool that merges it as a model calls it, and all that a merge could change. */
async function together(t: TestContext) {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const tools = worktreeTools(new ToolRegistry(), { info, worktrees: s.worktrees, merged: () => assert.fail('nothing is merged here') })
  const merge = (args: Record<string, unknown>): Promise<string> =>
    tools.execute('worktree_merge', JSON.stringify(args), { workspace: folder, signal: new AbortController().signal })
  /** Where each folder is, every branch and the commit it names, both indexes, what git tells of changes, and the file not committed, byte for byte. */
  const all = async (): Promise<unknown[]> => [
    s.raw(s.repo, 'rev-parse', 'HEAD'),
    s.raw(folder, 'rev-parse', 'HEAD'),
    s.raw(s.repo, 'for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads'),
    s.raw(s.repo, 'rev-list', '--all', '--count'),
    s.raw(s.repo, 'ls-files', '-s'),
    s.raw(folder, 'ls-files', '-s'),
    s.raw(s.repo, 'status', '--porcelain'),
    s.raw(folder, 'status', '--porcelain'),
    await readFile(path.join(folder, 'loose.txt'))
  ]
  return { s, info, folder, merge, all }
}

test('a merge without a message, of a worktree on another branch with changes not committed, is refused for the branch first, and nothing is changed', withGit, async (t) => {
  const { s, folder, merge, all } = await together(t)
  // On its own branch, with a file not committed, a message is asked for, as before.
  await s.put(folder, 'loose.txt', 'not committed\n')
  assert.match(await merge({}), NOT_COMMITTED)

  // The person switches it to a branch of theirs, at the same commit. The file is still not committed.
  s.raw(folder, 'switch', '-q', '-c', 'mine')
  const before = await all()
  const said = await merge({})
  assert.equal(said, mergeText({ kind: 'elsewhere', branch: 'mine', own: OWN }))
  assert.match(said, /^Not merged, and nothing was changed or committed\. This worktree is on the git branch mine, and not on its own branch, starbench\/one\./)
  assert.deepEqual(await all(), before)
  // Given a message, the merge itself refuses it for the same reason, and for that one only.
  assert.equal(await merge({ message: 'the work' }), said)
  assert.deepEqual(await all(), before)

  // Back on its own branch, the message is asked for again: the look at the branch kept nothing.
  s.raw(folder, 'switch', '-q', OWN)
  assert.match(await merge({}), NOT_COMMITTED)
})

test('on no branch, the message is asked for where the commits are all its own, and the merge is refused first where they are not', withGit, async (t) => {
  const { s, info, folder, merge, all } = await together(t)
  await s.put(folder, 'own.txt', 'of its own branch\n')
  assert.equal((await s.worktrees.commit(info, 'own')).files, 1)

  // At the commit of its own branch, on no branch: what it would bring is what its state counts.
  s.raw(folder, 'switch', '-q', '--detach', OWN)
  await s.put(folder, 'loose.txt', 'not committed\n')
  let before = await all()
  assert.match(await merge({}), NOT_COMMITTED)
  assert.deepEqual(await all(), before)
  // A commit made there, that nothing else has, is its own too.
  await s.put(folder, 'extra.txt', 'made on no branch\n')
  s.raw(folder, 'add', 'extra.txt')
  s.raw(folder, 'commit', '-q', '-m', 'extra')
  before = await all()
  assert.match(await merge({}), NOT_COMMITTED)
  assert.deepEqual(await all(), before)

  // At a commit that a branch of the person's has: not its own.
  s.raw(folder, 'switch', '-q', '-c', 'mine')
  await s.put(folder, 'mine.txt', 'not for the main folder\n')
  s.raw(folder, 'add', 'mine.txt')
  s.raw(folder, 'commit', '-q', '-m', 'mine')
  s.raw(folder, 'switch', '-q', '--detach', 'mine')
  before = await all()
  const said = await merge({})
  assert.equal(said, mergeText({ kind: 'elsewhere', branch: null, own: OWN }))
  assert.match(said, /^Not merged, and nothing was changed or committed\. This worktree is on no git branch \(a detached HEAD\)/)
  assert.deepEqual(await all(), before)
  // Given a message, the merge itself refuses it for the same reason.
  assert.equal(await merge({ message: 'the work' }), said)
  assert.deepEqual(await all(), before)
})

test('where it cannot be told which branch the worktree is on, that is said as the error it is, and not as changes not committed', async () => {
  const asked: string[] = []
  const worktrees = {
    state: async () => (asked.push('state'), { gone: false, uncommitted: 2, ahead: 0, behind: 0, files: [], target: 'main', conflicts: [], at: null }),
    elsewhereOf: async () => {
      asked.push('elsewhereOf')
      throw new Error('git could not tell the branch')
    },
    merge: async () => assert.fail('nothing is merged')
  }
  const tools = worktreeTools(new ToolRegistry(), { info: { repo: 'nowhere', name: 'one', base: '' }, worktrees: worktrees as never, merged: () => {} })
  const said = await tools.execute('worktree_merge', '{}', { workspace: 'nowhere', signal: new AbortController().signal })
  assert.equal(said, 'Error: git could not tell the branch')
  assert.deepEqual(asked, ['state', 'elsewhereOf'])
})
