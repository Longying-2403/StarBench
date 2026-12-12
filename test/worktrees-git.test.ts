// Where git is run for the worktrees of a repository, and where it is not, tried with git itself:
// what it is kept from starting, and what a folder has to be to it. The look at `.git` before
// every command is in test/git-check.test.ts.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Explained, Git, GitUntrusted } from '../src/main/git.ts'
import type { GitAt, GitResult } from '../src/main/git.ts'
import { Worktrees, repoKind, takenNames } from '../src/main/worktrees.ts'
import { GIT_MISSING } from '../src/shared/worktree.ts'
import { appBranches, AS_IT_WAS, byShortName, exists, explained, forShell, meddling, onADrive, places, program, refused, scratch, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

/** A hook that leaves a mark when git runs it. */
async function plantHook(s: Scratch, name: string): Promise<void> {
  const file = await s.put(path.join(s.repo, '.git', 'hooks'), name, `#!/bin/sh\necho ${name} >> "${forShell(s.marker)}"\n`)
  await fs.chmod(file, 0o755)
}

test('git is not started where it was not allowed, nor in a folder that is neither the repository nor a worktree of it', withGit, async (t) => {
  const s = await scratch(t)
  await plantHook(s, 'post-checkout')
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--is-inside-work-tree'])).stdout.trim(), 'true')

  // A folder beside the repository, the one above it, and a folder inside it that is no worktree of the app's.
  for (const cwd of [s.root, path.dirname(s.root), path.join(s.repo, '.git'), path.join(s.repo, 'sub')]) {
    await assert.rejects(s.git.at(s.repo, cwd).run(['status']), refused(/only in the folder of a repository/), cwd)
  }
  // A worktree of another repository is not one of this repository's.
  await assert.rejects(s.git.at(s.repo, path.join(s.root, 'other', '.starbench', 'worktrees', 'x')).run(['status']), refused(/only in the folder of a repository/))

  s.allowed.clear()
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/has not been allowed/))
  await assert.rejects(s.worktrees.create(s.repo, 'one'), refused(/has not been allowed/))
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(await s.ran(), false)
})

test('git is not started by name: without one in PATH the call is refused', withGit, async (t) => {
  const s = await scratch(t)
  const none = new Git({ noHooksDir: path.join(s.root, 'no hooks'), allowed: () => true, env: { PATH: '' }, platform: 'win32' })
  await assert.rejects(none.at(s.repo, s.repo).run(['status']), refused(/not found/))
  // Told to the person in the one wording the Worktree switch uses as well.
  await assert.rejects(none.at(s.repo, s.repo).run(['status']), (err: unknown) => err instanceof Explained && err.told === GIT_MISSING)
})

test('what stands in for the hooks is an empty file, and nothing else in its folder is looked at', withGit, async (t) => {
  const s = await scratch(t)
  const dir = path.join(s.root, 'no hooks')
  // As Git LFS left them in the folder that stood in for the hooks before.
  for (const name of ['post-checkout', 'post-commit', 'post-merge', 'pre-push']) await s.put(dir, name, `#!/bin/sh\necho ${name} >> "${forShell(s.marker)}"\n`)
  const info = await s.worktrees.create(s.repo, 'one')
  assert.equal(await s.ran(), false)
  assert.equal((await s.worktrees.remove(info)).kind, 'removed')
  assert.deepEqual((await fs.readdir(dir)).sort(), ['no-hooks', 'nowhere', 'post-checkout', 'post-commit', 'post-merge', 'pre-push'])
  assert.deepEqual(await fs.readdir(path.join(dir, 'nowhere')), [])

  // No hook can be put there. Where it is something else all the same, git is not run.
  const file = path.join(dir, 'no-hooks')
  await assert.rejects(fs.mkdir(path.join(file, 'hooks'), { recursive: true }))
  await fs.writeFile(file, '#!/bin/sh\n')
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/hooks has to be an empty file/))
  await fs.rm(file)
  await fs.mkdir(file)
  await assert.rejects(s.git.at(s.repo, s.repo).run(['status']), refused(/hooks has to be an empty file/))
  await fs.rmdir(file)
  assert.equal((await s.git.at(s.repo, s.repo).run(['status'])).code, 0)
})

test('no hook of the repository runs: not when a worktree is made, nor at a commit, nor at a merge', withGit, async (t) => {
  const s = await scratch(t)
  for (const name of ['post-checkout', 'pre-commit', 'post-commit', 'post-merge']) await plantHook(s, name)
  // Left to itself git runs them, here the one for a checkout.
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'by-hand', path.join(s.root, 'by hand'))
  assert.equal(await s.ran(), true, 'the planted hook is one that git runs when left to itself')

  const info = await s.worktrees.create(s.repo, 'one')
  assert.equal(await s.ran(), false, 'making a worktree')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  assert.match((await s.worktrees.commit(info, 'add b')).commit ?? '', /^[0-9a-f]{40}$/)
  assert.equal(await s.ran(), false, 'a commit')
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')
  assert.equal(await s.ran(), false, 'a merge')
  assert.equal((await s.worktrees.remove(info)).kind, 'removed')
  assert.equal(await s.ran(), false, 'taking it away')
})

test('a filter that the repository names is not run, and its worktrees can still go; one the person named is run', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, '.gitattributes', 'a.txt filter=planted\ng.txt filter=mine\n')
  await s.put(s.repo, 'g.txt', 'AAA\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'filters')
  s.raw(s.repo, 'config', 'filter.planted.smudge', 'sed s/A/B/')
  s.raw(s.repo, 'config', 'filter.planted.required', 'true')
  s.raw(s.root, 'config', '--global', 'filter.mine.smudge', 'sed s/A/G/')
  const read = (folder: string, name: string): Promise<string> => fs.readFile(path.join(folder, name), 'utf8')

  // Left to itself git runs both.
  const byHand = path.join(s.root, 'by hand')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'by-hand', byHand)
  assert.deepEqual([await read(byHand, 'a.txt'), await read(byHand, 'g.txt')], ['BAA\n', 'GAA\n'])

  // Without the first one, files could be committed as they are. So no worktree is made, and nothing is left of one.
  const said = explained(/filter\.planted\.smudge is among the settings .* a filter that the repository brings along/)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), said)
  assert.deepEqual([await exists(path.join(s.repo, '.starbench')), appBranches(s)], [false, ''])
  s.raw(s.repo, 'config', '--remove-section', 'filter.planted')
  const info = await s.worktrees.create(s.repo, 'one')
  const one = s.worktrees.folderOf(info)
  assert.deepEqual([await read(one, 'a.txt'), await read(one, 'g.txt')], ['AAA\n', 'GAA\n'])

  // The repository puts a program of its own in the place of the person's filter: the person's is the one that runs.
  s.raw(s.repo, 'config', 'filter.mine.smudge', 'sed s/A/Z/')
  const two = s.worktrees.folderOf(await s.worktrees.create(s.repo, 'two'))
  assert.deepEqual([await read(two, 'a.txt'), await read(two, 'g.txt')], ['AAA\n', 'GAA\n'])

  // With one that they have not got, as in a worktree that an earlier version made: nothing is done
  // until its folder is gone. Then the conversation can go, and all that was committed stays.
  s.raw(one, 'commit', '-q', '--allow-empty', '-m', 'work')
  const tip = s.raw(one, 'rev-parse', 'HEAD')
  s.raw(s.repo, 'config', 'filter.planted.clean', 'sed s/B/A/')
  const refused = explained(/filter\.planted\.clean is among the settings .* delete the folder of that worktree by hand, and then delete the conversation/)
  for (const step of [() => s.worktrees.state(info), () => s.worktrees.commit(info, 'x'), () => s.worktrees.update(info), () => s.worktrees.merge(info, 'x'), () => s.worktrees.removable(info), () => s.worktrees.remove(info), () => s.worktrees.remove(info, { discard: true })]) {
    await assert.rejects(step(), refused)
  }
  assert.equal(await read(one, 'a.txt'), 'AAA\n')
  // A folder that is no worktree any more is left of one, and can hold anything.
  await fs.rename(path.join(one, '.git'), path.join(s.root, 'the file'))
  await assert.rejects(s.worktrees.remove(info), refused)
  await fs.rm(one, { recursive: true })
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.equal(s.raw(s.repo, 'rev-parse', 'starbench/one'), tip)
  assert.equal(await exists(two), true)
  // For any other reason not to run git, it stays: that can be put right.
  s.raw(s.repo, 'config', '--unset', 'filter.planted.clean')
  await fs.writeFile(path.join(s.repo, '.git', 'commondir'), '../elsewhere\n')
  await assert.rejects(s.worktrees.remove(info), explained(/commondir would have git use/))
})

test('a program the repository names as the watcher of its files is not asked', withGit, async (t) => {
  const s = await scratch(t)
  const watcher = await s.put(s.root, 'watcher.sh', `#!/bin/sh\necho watcher >> "${forShell(s.marker)}"\n`)
  await fs.chmod(watcher, 0o755)
  s.raw(s.repo, 'config', 'core.fsmonitor', `"${forShell(watcher)}"`)
  s.raw(s.repo, 'status', '--porcelain')
  assert.equal(await s.ran(), true, 'the planted watcher is one that git asks when left to itself')

  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  await s.worktrees.state(info)
  await s.worktrees.commit(info, 'add b')
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')
  assert.equal(await s.ran(), false)
})

test('a merge driver that the repository names is not run: the file is told as one both sides changed', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, '.gitattributes', 'm.txt merge=planted\n')
  await s.put(s.repo, 'm.txt', 'one\ntwo\nthree\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'm')
  // It leaves a mark and says all went well, having merged nothing: one side's change would be lost without a word.
  s.raw(s.repo, 'config', 'merge.planted.driver', `echo driver >> "${forShell(s.marker)}"`)

  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'm.txt', 'one\nTWO in the worktree\nthree\n')
  await s.worktrees.commit(info, 'the worktree changes m')
  await s.put(s.repo, 'm.txt', 'one\ntwo\nTHREE in the main folder\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'the main folder changes m')

  // What stands in for the driver merges nothing either, and writes no marks: the file lies there as the worktree
  // had it, and is one for which a side has to be chosen before anything is committed.
  assert.deepEqual(await s.worktrees.update(info), { kind: 'conflict', files: ['m.txt'], undecided: ['m.txt'], open: true })
  assert.equal(await s.ran(), false)
  assert.deepEqual((await s.worktrees.state(info)).conflicts, ['m.txt'])
  assert.deepEqual(await s.worktrees.commit(info, 'too early'), { commit: null, files: 0, unfinished: [], undecided: ['m.txt'] })
  assert.equal(await s.ran(), false)
})

test('a repository whose settings place its files in another folder is refused', withGit, async (t) => {
  const s = await scratch(t)
  const elsewhere = path.join(s.root, 'elsewhere')
  await fs.mkdir(elsewhere)
  s.raw(s.repo, 'config', 'core.worktree', elsewhere)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), refused(/core\.worktree/))
  assert.deepEqual(await fs.readdir(elsewhere), [])
})

test('what a folder is to git is told from the folder itself', withGit, async (t) => {
  const s = await scratch(t)
  assert.equal(await repoKind(s.repo), 'main')
  assert.equal(await repoKind(s.root), 'none')
  assert.equal(await repoKind(path.join(s.root, 'not there')), 'none')
  const linked = path.join(s.root, 'linked')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'by-hand', linked)
  assert.equal(await repoKind(linked), 'linked')
  await assert.rejects(s.worktrees.create(linked, 'one'), /itself a worktree/)
  await assert.rejects(s.worktrees.create(s.root, 'one'), /not a git repository/)

  const empty = path.join(s.root, 'empty')
  await fs.mkdir(empty)
  s.raw(empty, 'init', '-q', '-b', 'main', '.')
  s.allowed.add(empty)
  await assert.rejects(s.worktrees.create(empty, 'one'), /no commit yet/)
  assert.equal(await exists(path.join(empty, '.starbench', 'worktrees', 'one')), false)
})

/**
 * Git as it stands to a folder that belongs to another user of the computer, or that lies on a
 * drive that keeps no owners: it works there only where the person named the folder to it. The
 * person's own settings are the scratch's.
 */
function wary(s: Scratch): { git: Git; worktrees: Worktrees } {
  const git = new Git({
    noHooksDir: path.join(s.root, 'no hooks'),
    allowed: (folder) => s.allowed.has(folder),
    extraEnv: { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig'), GIT_TEST_ASSUME_DIFFERENT_OWNER: '1' }
  })
  return { git, worktrees: new Worktrees({ whereIs, usedBy, git }) }
}

test('a repository git does not trust is said to be that, whatever is asked of it, and nothing is done there', withGit, async (t) => {
  const s = await scratch(t)
  // A worktree from while git still trusted the repository: as when the whole of it is moved to such a drive afterwards.
  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  const there = wary(s).worktrees
  const untrusted = (err: unknown): boolean => {
    assert.ok(err instanceof GitUntrusted, String(err))
    assert.match(err.message, /^Git does not trust this repository/)
    assert.doesNotMatch(err.message, /no commit yet/)
    // The person is told in the language of the app, and both name the command for the repository, not for the worktree.
    assert.match(err.told, /^git 不信任这个仓库/)
    for (const said of [err.message, err.told]) assert.ok(said.includes(`git config --global --add safe.directory "${forShell(s.repo)}"`), said)
    return true
  }
  await assert.rejects(there.create(s.repo, 'two'), untrusted)
  await assert.rejects(there.state(info), untrusted)
  await assert.rejects(there.commit(info, 'not here'), untrusted)
  await assert.rejects(there.update(info), untrusted)
  await assert.rejects(there.resolve(info, 'a.txt', 'main'), untrusted)
  await assert.rejects(there.merge(info, 'not here'), untrusted)
  await assert.rejects(there.removable(info), untrusted)
  await assert.rejects(there.remove(info), untrusted)
  await assert.rejects(there.remove(info, { discard: true }), untrusted)
  assert.deepEqual(await takenNames(s.repo), ['one'])
  assert.equal(await fs.readFile(path.join(s.worktrees.folderOf(info), 'b.txt'), 'utf8'), 'B\n')
  assert.equal(s.raw(s.worktrees.folderOf(info), 'log', '--format=%s').trim(), 'first')
})

test('a worktree of the app is trusted as far as its repository is, and what the repository names is still not run there', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, '.gitattributes', '*.txt filter=planted\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'a filter is named for the texts')
  s.raw(s.repo, 'config', 'filter.planted.smudge', 'sed s/A/S/')
  s.raw(s.repo, 'config', 'filter.planted.clean', 'sed s/B/C/')
  for (const name of ['smudge', 'clean']) s.raw(s.root, 'config', '--global', `filter.planted.${name}`, 'cat')
  // What the person is asked for: that they name the repository to git. The worktree in it is a
  // folder of its own to git, and they are not asked to name that one as well.
  s.raw(s.root, 'config', '--global', '--add', 'safe.directory', forShell(s.repo))
  const there = wary(s)

  const info = await there.worktrees.create(s.repo, 'one')
  const folder = there.worktrees.folderOf(info)
  // Left to itself, git turns the worktree down: asked from the repository, which it trusts, to look at the worktree.
  await assert.rejects(there.git.at(s.repo, s.repo).run(['-C', folder, 'status']), GitUntrusted)

  // The app's own commands work there, and read the repository's settings for it: the person's filter runs at both ends, and none of its own.
  assert.equal(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), 'AAA\n')
  await s.put(folder, 'b.txt', 'BBB\n')
  assert.equal((await there.worktrees.state(info)).uncommitted, 1)
  assert.match((await there.worktrees.commit(info, 'add b')).commit ?? '', /^[0-9a-f]{40}$/)
  assert.equal(s.raw(s.repo, 'cat-file', '-p', `starbench/${info.name}:b.txt`), 'BBB\n')
  assert.deepEqual(await there.worktrees.update(info), { kind: 'current' })
  assert.equal((await there.worktrees.merge(info, 'unused')).kind, 'merged')
  assert.deepEqual(await there.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual(await takenNames(s.repo), [])
})

test('a folder whose .git file names another repository is no worktree of this one', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // Another repository with a worktree of its own: the file that names it is put where ours was.
  const other = path.join(s.root, 'other')
  await fs.mkdir(other)
  s.raw(other, 'init', '-q', '-b', 'main', '.')
  await s.put(other, 'x.txt', 'x\n')
  s.raw(other, 'add', '.')
  s.raw(other, 'commit', '-q', '-m', 'x')
  s.raw(other, 'worktree', 'add', '-q', '-b', 'side', path.join(s.root, 'side'))
  await fs.copyFile(path.join(s.root, 'side', '.git'), path.join(folder, '.git'))

  await assert.rejects(s.git.at(s.repo, folder).run(['status']), refused(/no worktree of this repository/))
  // To the app it is what was left of a worktree: nothing is asked of git there, and it goes on a yes alone.
  assert.equal((await s.worktrees.state(info)).gone, 'left')
  await assert.rejects(s.worktrees.commit(info, 'not there'), /no worktree any more/)
  // Its two files, the one that names the other repository among them, are files left: nothing there is a change git could tell of.
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'left', files: 2, commits: 0 })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.equal(s.raw(other, 'log', '-1', '--format=%s', 'side').trim(), 'x')
})

test('a repository opened through a link, or with worktrees named from where they lie, has its worktrees known for its own', withGit, async (t) => {
  const s = await scratch(t)
  // Git writes the place of a worktree's own folder by its real path, and the app knows the repository by the link.
  const linked = path.join(s.root, 'via link')
  await fs.symlink(s.repo, linked, 'junction')
  s.allowed.add(linked)
  const info = await s.worktrees.create(linked, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  assert.equal((await s.worktrees.state(info)).uncommitted, 1)
  assert.equal((await s.worktrees.merge(info, 'through the link')).kind, 'merged')
  // Locked by the person, it is told as that through the link as well.
  s.raw(s.repo, 'worktree', 'lock', path.join(s.repo, '.starbench', 'worktrees', 'one'))
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'locked', reason: '' })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })

  // Where the person's settings have git name that folder from the worktree itself (git 2.48 and later; older ones take no notice).
  s.raw(s.root, 'config', '--global', 'worktree.useRelativePaths', 'true')
  const near = await s.worktrees.create(s.repo, 'two')
  await s.put(s.worktrees.folderOf(near), 'c.txt', 'C\n')
  assert.equal((await s.worktrees.state(near)).uncommitted, 1)
  assert.equal((await s.worktrees.merge(near, 'named from where it lies')).kind, 'merged')
  assert.deepEqual(await s.worktrees.remove(near), { kind: 'removed' })
})

test('a repository opened by a short name is worked in as by its whole one, and so are its worktrees', windowsGit, async (t) => {
  const s = await byShortName(t)
  if (!s) return t.skip('this drive keeps no short names')
  const info = await s.worktrees.create(s.repo, 'one')
  assert.equal(info.repo, s.repo)
  const folder = s.worktrees.folderOf(info)
  assert.equal(folder, path.join(s.repo, '.starbench', 'worktrees', 'one'))
  assert.deepEqual(await takenNames(s.repo), ['one'])
  assert.equal(s.raw(s.repo, 'status', '--porcelain'), '')

  // Both change the same file. The merge is tried and given up, left open, settled, and then made.
  await s.put(folder, 'a.txt', 'from the worktree\n')
  await s.put(folder, 'b.txt', 'B\n')
  assert.equal((await s.worktrees.state(info)).uncommitted, 2)
  assert.equal((await s.worktrees.commit(info, 'the worktree changes a')).files, 2)
  await s.put(s.repo, 'a.txt', 'from the main folder\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'the main folder changes a')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), { kind: 'conflict', files: ['a.txt'] })
  assert.deepEqual(await s.worktrees.update(info), { kind: 'conflict', files: ['a.txt'], undecided: [], open: true })
  assert.deepEqual((await s.worktrees.state(info)).conflicts, ['a.txt'])
  const [told] = await s.worktrees.history(info, ['a.txt'])
  assert.deepEqual([...told.worktree, ...told.main].map((line) => line.replace(/^[0-9a-f]+ /, '')), ['the worktree changes a', 'the main folder changes a'])
  assert.deepEqual(await s.worktrees.resolve(info, 'a.txt', 'worktree'), { kind: 'settled', file: 'a.txt', keep: 'worktree', deleted: false })
  assert.match((await s.worktrees.commit(info, 'Merge main into starbench/one')).commit ?? '', /^[0-9a-f]{40}$/)
  const merged = await s.worktrees.merge(info, 'unused')
  assert.ok(merged.kind === 'merged', merged.kind)
  assert.equal(await fs.readFile(path.join(s.repo, 'a.txt'), 'utf8'), 'from the worktree\n')

  // It is taken back. What lies in its way by then is found, though git ignores it.
  await s.put(s.repo, path.join('.git', 'info', 'exclude'), `${await fs.readFile(path.join(s.repo, '.git', 'info', 'exclude'), 'utf8')}b.txt\n`)
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), before)
  await s.put(s.repo, 'b.txt', 'not committed\n')
  assert.deepEqual(await s.worktrees.merge(info, 'unused'), { kind: 'blocked', files: ['b.txt'] })
  await fs.rm(path.join(s.repo, 'b.txt'))
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 2, commits: 2 })
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')

  // Locked by the person, it is told as that, and goes on their word.
  s.raw(s.repo, 'worktree', 'lock', '--reason', 'mine', folder)
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'locked', reason: 'mine' })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s), await takenNames(s.repo)], [['repo'], '', []])
})

test('git forgets a worktree of a repository opened by a short name, and none of the others', windowsGit, async (t) => {
  const s = await byShortName(t)
  if (!s) return t.skip('this drive keeps no short names')
  const connect = await onADrive(s)
  const folder = s.worktrees.folderOf({ repo: s.repo, name: 'one' })
  const app = path.join(s.repo, '.starbench')
  const left = (): unknown[] => [worktreesOf(s), appBranches(s)]
  // Somebody deleted its folder, or those around it as well. With those gone, git finds it only by
  // the path that it knows it by. That one is locked, too.
  for (const [gone, locked] of [[folder, false], [app, true]] as const) {
    const info = await s.worktrees.create(s.repo, 'one')
    if (locked) s.raw(s.repo, 'worktree', 'lock', folder)
    await fs.rm(gone, { recursive: true })
    assert.deepEqual(await s.worktrees.remove(info, { discard: false }), locked ? { kind: 'locked', reason: '' } : { kind: 'removed' }, gone)
    if (locked) assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    assert.deepEqual(left(), [['mine, not found', 'repo'], ''], gone)
  }
  // It was not made after all.
  for (const gone of [false, true]) {
    const badly = meddling(s, 'worktree add', 'after', async () => {
      if (gone) await fs.rm(folder, { recursive: true })
      throw new Error('ended badly')
    })
    await assert.rejects(new Worktrees({ whereIs, usedBy, git: badly }).create(s.repo, 'one'), /ended badly/)
    assert.deepEqual([...left(), await exists(app)], [['mine, not found', 'repo'], '', false], String(gone))
  }
  // What git keeps of it was moved away. Where that has to be is said by the whole name, as git writes it down.
  const info = await s.worktrees.create(s.repo, 'one')
  const [record, away] = [path.join(s.repo, '.git', 'worktrees', 'one'), path.join(s.root, 'record')]
  await fs.rename(record, away)
  const told = path.join(await fs.realpath(path.dirname(record)), 'one')
  const lost = (err: unknown): boolean => refused(/does not take .* for a worktree: what git keeps of it .* is not there/)(err) && (err as Error).message.includes(`(${told})`)
  for (const step of [() => s.worktrees.state(info), () => s.worktrees.remove(info, { discard: true })]) await assert.rejects(step(), lost)
  await fs.rename(away, record)
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.deepEqual(left(), [['mine, not found', 'repo'], ''])
  assert.equal(await connect(), AS_IT_WAS)
})

test('where git cannot list its worktrees, one that it still keeps by another spelling of its place is not taken for forgotten', windowsGit, async (t) => {
  // Git as it is, but that it fails to list its worktrees from the second time on: the first time is the look for a lock, the second the one before git is told to forget. What it was asked is kept.
  const listsOnce = (s: Scratch, asked: string[]): Git => {
    let lists = 0
    const failed: GitResult = { code: 128, stdout: '', stderr: 'fatal: could not list' }
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      return {
        run: (args, opts) => {
          asked.push(args.join(' '))
          return args.join(' ').startsWith('worktree list') && ++lists > 1 ? Promise.resolve(failed) : real.run(args, opts)
        },
        read: (args, opts) => {
          asked.push(args.join(' '))
          return real.read(args, opts)
        }
      }
    }
    return { at } as unknown as Git
  }
  const s = await byShortName(t)
  if (!s) return t.skip('this drive keeps no short names')
  const folder = s.worktrees.folderOf({ repo: s.repo, name: 'one' })
  const app = path.join(s.repo, '.starbench')
  const aboutTheBranch = (asked: readonly string[]): string[] => asked.filter((words) => /^(?:for-each-ref|branch) /.test(words))

  // Its folder is gone, and those above it are there: git finds it by the path the app has, short name and all, and forgets it.
  {
    const info = await s.worktrees.create(s.repo, 'one')
    await fs.rm(folder, { recursive: true })
    const asked: string[] = []
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: listsOnce(s, asked) }).remove(info, { discard: true }), { kind: 'removed' })
    assert.equal(asked.filter((words) => words.startsWith('worktree list')).length, 2, 'the second list is the one that failed')
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])
    assert.equal(aboutTheBranch(asked).length, 2, 'forgotten: its branch was asked about, and deleted')
  }
  // The folders above it are gone as well. Git has only the letters to go by then, and it wrote the place down by the whole names:
  // by the short one it knows no such worktree. It keeps it all the same, so it is not forgotten, and its branch is not touched.
  {
    const info = await s.worktrees.create(s.repo, 'one')
    await fs.rm(app, { recursive: true })
    const asked: string[] = []
    assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: listsOnce(s, asked) }).remove(info, { discard: true }), { kind: 'removed' })
    assert.equal(asked.filter((words) => words.startsWith('worktree remove')).length, 1, 'git was asked once, by the path the app has, and not again by another')
    assert.deepEqual(aboutTheBranch(asked), [], 'not forgotten: nothing is asked or done about its branch')
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['one, not found', 'repo'], 'starbench/one'])
    assert.deepEqual(await fs.readdir(path.join(await fs.realpath(s.repo), '.git', 'worktrees')), ['one'], 'what git keeps of it is as it was')
    // With git listing again, it is forgotten like any other.
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    assert.deepEqual([worktreesOf(s), appBranches(s)], [['repo'], ''])
  }
})

test('in a repository that is not looked at, nothing is done whatever is asked, and its worktree is one that nobody can check', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const work = await s.put(s.worktrees.folderOf(info), 'work.txt', 'not committed')
  const git = { at: () => assert.fail('git was asked') } as unknown as Git
  const reasons = { missing: /^The folder of the repository is not there: /, moved: /^The folder of the repository .* does not lead where it did/ } as const
  for (const why of ['missing', 'moved'] as const) {
    const worktrees = new Worktrees({ git, usedBy, whereIs: async () => why })
    const unchecked = { kind: 'unchecked', why, repo: s.repo }
    assert.deepEqual(await worktrees.unchecked(s.repo), unchecked)
    // Not even the yes to throwing work away counts: it was given to a worktree that could be looked at.
    for (const opts of [undefined, { discard: true }]) assert.deepEqual(await worktrees.remove(info, opts), unchecked)
    assert.deepEqual(await worktrees.removable(info), unchecked)
    const merged = { before: info.base, after: info.base, target: 'main' }
    const asked: Record<string, () => Promise<unknown>> = {
      state: () => worktrees.state(info),
      commit: () => worktrees.commit(info, 'work'),
      update: () => worktrees.update(info),
      merge: () => worktrees.merge(info, 'work'),
      undo: () => worktrees.undo(s.repo, merged),
      history: () => worktrees.history(info, ['work.txt']),
      resolve: () => worktrees.resolve(info, 'work.txt', 'main'),
      create: () => worktrees.create(s.repo, 'two')
    }
    for (const [what, ask] of Object.entries(asked)) await assert.rejects(ask(), explained(reasons[why]), `${what}, ${why}`)
  }
  assert.equal(await fs.readFile(work, 'utf8'), 'not committed')
  assert.deepEqual(await takenNames(s.repo), ['one'])
})

test('a repository that is taken away and put back has its worktrees as they were', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'work.txt', 'not committed')
  // As on a drive that is not connected.
  const away = path.join(s.root, 'away')
  await fs.rename(s.repo, away)
  const unchecked = { kind: 'unchecked', why: 'missing', repo: s.repo }
  assert.deepEqual(await s.worktrees.removable(info), unchecked)
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), unchecked)
  // Not that git could not be started, which is all that its start would tell.
  await assert.rejects(s.worktrees.state(info), explained(/^The folder of the repository is not there: /))
  await fs.rename(away, s.repo)
  assert.equal(await s.worktrees.unchecked(s.repo), null)
  const state = await s.worktrees.state(info)
  assert.deepEqual([state.gone, state.uncommitted], [false, 1])
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 1, commits: 0 })
})

test('git is not run in a folder that is no repository of its own any more, where it would find the one around it', withGit, async (t) => {
  const s = await scratch(t)
  // A repository inside another one. Git was allowed in the inner one alone.
  const inner = path.join(s.repo, 'inner')
  await fs.mkdir(inner)
  s.raw(inner, 'init', '-q', '-b', 'main', '.')
  await s.put(inner, 'b.txt', 'BBB\n')
  s.raw(inner, 'add', '.')
  s.raw(inner, 'commit', '-q', '-m', 'inner')
  s.allowed.delete(s.repo)
  s.allowed.add(inner)
  const info = await s.worktrees.create(inner, 'one')
  const work = await s.put(s.worktrees.folderOf(info), 'work.txt', 'not committed')

  // The outer one has a git branch by the name the app gives that of the worktree, and a worktree on a drive that is not connected.
  s.raw(s.repo, 'branch', 'starbench/one')
  const theirs = path.join(s.root, 'theirs')
  s.raw(s.repo, 'worktree', 'add', '-q', theirs)
  await fs.rename(theirs, path.join(s.root, 'not connected'))
  const outer = (): string[] => [s.raw(s.repo, 'branch', '--list', 'starbench/*').trim(), String(s.raw(s.repo, 'worktree', 'list').trim().split('\n').length)]
  const before = outer()
  assert.deepEqual(before, ['starbench/one', '2'])

  const dotGit = path.join(inner, '.git')
  const away = path.join(s.root, 'git of the inner one')
  await fs.rename(dotGit, away)
  const unchecked = { kind: 'unchecked', why: 'no-repo', repo: inner }
  const notOne = /^The folder .*inner is not the main folder of a git repository any more/
  const still = async (): Promise<void> => {
    assert.deepEqual(await s.worktrees.removable(info), unchecked)
    for (const opts of [undefined, { discard: true }]) assert.deepEqual(await s.worktrees.remove(info, opts), unchecked)
    await assert.rejects(s.worktrees.state(info), explained(notOne))
    await assert.rejects(s.worktrees.commit(info, 'work'), explained(notOne))
    assert.deepEqual(outer(), before)
    assert.equal(await fs.readFile(work, 'utf8'), 'not committed')
  }
  await still()
  // A .git file names a repository whose folder is another one.
  await s.put(inner, '.git', `gitdir: ${forShell(path.join(s.repo, '.git', 'worktrees', 'theirs'))}\n`)
  await still()
  await fs.rm(dotGit)
  // Asked for a worktree there, the person is told what the folder is, as ever.
  await assert.rejects(s.worktrees.create(inner, 'two'), explained(/^This folder is not a git repository/))

  await fs.rename(away, dotGit)
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 1, commits: 0 })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual(outer(), before)
})

test('git is not run where a link on the way to one of its worktrees is not read as it is written', { skip: !program ? 'git is not installed' : process.platform !== 'win32' ? 'Windows only' : false }, async (t) => {
  const s = await scratch(t)
  const { holder, outside } = await places(s)
  const one = await s.worktrees.create(s.repo, 'one')
  const two = await s.worktrees.create(s.repo, 'two')
  const link = s.worktrees.folderOf(one)
  await fs.rm(link, { recursive: true })
  // As it is written, this leads to a folder beside the link that is not there. Windows goes by
  // the one called `worktrees` instead, which can be a link to anywhere.
  const made = await fs.symlink('.\\\\..\\worktrees\\gone', link, 'dir').then(() => true, (err: NodeJS.ErrnoException) => err.code)
  if (made === 'EPERM') return t.skip('this computer lets no symbolic links be made')
  assert.equal(made, true)
  await fs.mkdir(path.join(outside, 'gone'))
  await fs.symlink(outside, path.join(holder, 'worktrees'), 'junction')
  assert.equal(await fs.realpath(link), await fs.realpath(path.join(outside, 'gone')))
  const away = refused(/^Git was not run: the way to one of the worktrees of this repository \(.*one\) goes through a link/)
  await assert.rejects(s.worktrees.removable(two), away)
  await assert.rejects(s.worktrees.create(s.repo, 'three'), away)
})

test('git is not run where a record of a worktree is no text, which git goes by as it is', { skip: !program ? 'git is not installed' : process.platform !== 'win32' ? 'Windows only' : false }, async (t) => {
  const s = await scratch(t)
  const one = await s.worktrees.create(s.repo, 'one')
  const record = path.join(s.repo, '.git', 'worktrees', 'two')
  await fs.mkdir(record)
  const text = (...bytes: number[]): Buffer => Buffer.concat([Buffer.from(forShell(path.join(s.root, 'odd'))), Buffer.from(bytes), Buffer.from('/.git\n')])
  await fs.writeFile(path.join(record, 'gitdir'), text(0xed, 0xa0, 0x80))
  const away = refused(/^Git was not run: the way to one of the worktrees of this repository \(.*odd.*\) goes through a link/)
  await assert.rejects(s.worktrees.removable(one), away)
  await assert.rejects(s.worktrees.create(s.repo, 'three'), away)
  // Text that only looks like it, as names have it that were taken for another encoding, is no reason.
  await fs.writeFile(path.join(record, 'gitdir'), text(0xef, 0xbf, 0xbd))
  assert.deepEqual(await s.worktrees.removable(one), { kind: 'removed' })
})

test('git is not run where the way to one of its worktrees leads to another computer', { skip: !program ? 'git is not installed' : process.platform !== 'win32' ? 'Windows only' : false }, async (t) => {
  const s = await scratch(t)
  const one = await s.worktrees.create(s.repo, 'one')
  const two = await s.worktrees.create(s.repo, 'two')
  const link = s.worktrees.folderOf(one)
  await fs.rm(link, { recursive: true })
  // This computer itself, with a share it does not have. Git would go there to see whether the worktree is there.
  const made = await fs.symlink('\\\\localhost\\starbench-no-such-share\\one', link, 'dir').then(() => true, (err: NodeJS.ErrnoException) => err.code)
  if (made === 'EPERM') return t.skip('this computer lets no symbolic links be made')
  assert.equal(made, true)
  const away = refused(/^Git was not run: the way to one of the worktrees of this repository \(.*one\) goes through a link to another computer/)
  await assert.rejects(s.worktrees.state(two), away)
  await assert.rejects(s.worktrees.removable(two), away)
  await assert.rejects(s.worktrees.create(s.repo, 'three'), away)
  // Of the worktree whose folder is the link it is told which link that is, before anything else.
  await assert.rejects(s.worktrees.remove(one, { discard: true }), explained(/^Nothing was deleted: .*one is a link to /))

  // A link to somewhere on this computer is no reason, and neither is the folder being gone.
  await fs.rm(link)
  assert.equal((await s.worktrees.state(two)).gone, false)
  await fs.symlink(path.join(s.root, 'nowhere'), link, 'junction')
  assert.deepEqual(await s.worktrees.removable(two), { kind: 'removed' })
})
