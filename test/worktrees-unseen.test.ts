// Changes that git was told not to look at, tried with git itself: they are not lost as a
// worktree is taken away, nor as the main folder is merged into it.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Worktrees } from '../src/main/worktrees.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { add, answering, changesIn, exists, explained, feed, forShell, places, scratch, together, usedBy, whereIs, withGit, worktree } from './worktree-scratch.ts'

test('changes that git was told not to look at are thrown away only on the word of the person', withGit, async (t) => {
  const s = await scratch(t)
  const names = ['a.txt', 'with blank.txt', '名字.txt', 'sub/deep/c.txt', 'sub/d.txt']
  for (const name of names.slice(1)) await s.put(s.repo, name, 'AAA\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'more')
  const marks = { 'left to git': [], unchanged: ['--assume-unchanged'], skipped: ['--skip-worktree'], both: ['--assume-unchanged', '--skip-worktree'] }
  for (const [name, flags] of Object.entries(marks)) {
    const info = await worktree(s, name.replace(/ /g, '-'))
    const folder = s.worktrees.folderOf(info)
    for (const flag of flags) s.raw(folder, 'update-index', flag, ...names)
    // Nothing has changed, though some of it was written anew, and some is gone.
    for (const file of names.slice(0, 3)) await s.put(folder, file, 'AAA\n')
    if (flags.length > 0) await fs.rm(path.join(folder, 'sub', 'deep'), { recursive: true })
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' }, name)

    for (const file of ['with blank.txt', '名字.txt', 'sub/d.txt']) await s.put(folder, file, 'BBB\n')
    const unseen = flags.length > 0 ? { unseen: 3 } : {}
    // Git tells of none of it, and what is told of the worktree is as git tells it.
    assert.equal((await s.worktrees.state(info)).uncommitted, flags.length > 0 ? 0 : 3, name)
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 3, commits: 0, ...unseen }, name)
    // Each file counts once, in whatever else there is.
    await s.put(folder, 'new.txt', 'x\n')
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 4, commits: 0, ...unseen }, name)
    if (flags.length > 0) {
      assert.match((await s.worktrees.commit(info, 'new')).commit ?? '', /^[0-9a-f]{40}$/, name)
      assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged', name)
      assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 3, commits: 0, unseen: 3 }, name)
      s.raw(s.repo, 'reset', '-q', '--hard', 'HEAD~1')
    }
    for (const file of ['with blank.txt', '名字.txt', 'sub/d.txt']) assert.equal(await fs.readFile(path.join(folder, file), 'utf8'), 'BBB\n', name)
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, name)
  }
  // So it does where it was changed and committed before.
  const info = await worktree(s, 'once')
  await s.put(s.worktrees.folderOf(info), 'a.txt', 'committed\n')
  await s.worktrees.commit(info, 'a')
  s.raw(s.worktrees.folderOf(info), 'update-index', '--assume-unchanged', 'a.txt')
  await s.put(s.worktrees.folderOf(info), 'a.txt', 'and changed again\n')
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 1, unseen: 1 })
})

test('an update is not begun where git would put back what it was told to take for unchanged', withGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, 'b.txt', 'BBB\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'b')
  const made: Record<string, { info: WorktreeInfo; folder: string }> = {}
  for (const name of ['alone', 'unchanged', 'skipped', 'both', 'plain']) {
    const info = await worktree(s, name)
    made[name] = { info, folder: s.worktrees.folderOf(info) }
    // Both sides move on, so that this takes a merge.
    await s.put(made[name].folder, 'own.txt', 'own\n')
    await s.worktrees.commit(info, 'own')
    for (const flag of { alone: ['--assume-unchanged'], unchanged: ['--assume-unchanged'], skipped: ['--skip-worktree'], both: ['--assume-unchanged', '--skip-worktree'], plain: ['--assume-unchanged'] }[name] ?? []) {
      s.raw(made[name].folder, 'update-index', flag, 'a.txt', 'b.txt')
    }
    if (name !== 'plain') for (const file of ['a.txt', 'b.txt']) await s.put(made[name].folder, file, 'changed unseen\n')
  }
  await s.put(s.repo, 'a.txt', 'from the main folder\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'the main folder changes a')
  const kept = async (name: string): Promise<string[]> => Promise.all(['a.txt', 'b.txt'].map((file) => fs.readFile(path.join(made[name].folder, file), 'utf8')))

  // Left to itself, git stops, and has put both back by then, though only one of them was in the way.
  assert.throws(() => s.raw(made.alone.folder, 'merge', '--no-edit', 'main'), /would be overwritten by merge/)
  assert.deepEqual(await kept('alone'), ['AAA\n', 'BBB\n'])

  const said = explained(/^Nothing was merged\. .* a\.txt, b\.txt\. If the merge fails, git puts them back/)
  await assert.rejects(s.worktrees.update(made.unchanged.info), said)
  await s.put(made.unchanged.folder, 'new.txt', 'x\n')
  await assert.rejects(s.worktrees.merge(made.unchanged.info, 'new'), said)
  assert.deepEqual(await kept('unchanged'), ['changed unseen\n', 'changed unseen\n'])
  // What git was told to skip stops the merge, and stays as it is.
  for (const name of ['skipped', 'both']) {
    await assert.rejects(s.worktrees.update(made[name].info), explained(/^Nothing was merged\. .* that are in no commit: a\.txt\. .*--no-skip-worktree FILE/), name)
    assert.deepEqual(await kept(name), ['changed unseen\n', 'changed unseen\n'], name)
  }
  // As they are told to: what is not to be committed is put back, and can be marked again after that.
  s.raw(made.skipped.folder, 'update-index', '--no-skip-worktree', 'a.txt')
  s.raw(made.skipped.folder, 'checkout', '--', 'a.txt')
  assert.equal((await s.worktrees.update(made.skipped.info)).kind, 'updated')
  assert.deepEqual(await kept('skipped'), ['from the main folder\n', 'changed unseen\n'])
  s.raw(made.skipped.folder, 'update-index', '--skip-worktree', 'a.txt')
  await s.put(made.skipped.folder, 'a.txt', 'changed unseen\n')
  assert.equal((await s.worktrees.state(made.skipped.info)).uncommitted, 0)
  // What fails for another reason is told as git says it.
  const failing = new Worktrees({ whereIs, usedBy, git: answering(s, { 'merge --no-edit': { code: 128, stdout: '', stderr: 'fatal: something else' } }) })
  await assert.rejects(failing.update(made.plain.info), /something else/)
  // The mark alone is in the way of nothing.
  assert.equal((await s.worktrees.update(made.plain.info)).kind, 'updated')
  assert.deepEqual(await kept('plain'), ['from the main folder\n', 'BBB\n'])
})

test('an update is not begun where git would put back what it was told to take for unchanged, in the place of something else', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  const theirs = await s.put(path.join(outside, 'deep'), 'mine.env', 'only here\n')
  const { info, folder, commit } = await together(s, async (put) => {
    for (const name of ['a.txt', 'dir/a.txt', 'dir/b.txt']) await put(name, 'committed\n')
  })
  await commit(s.repo, async (_put, git) => {
    for (const name of ['sub', 'libs/sub']) git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},${name}`)
  })
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  await commit(folder, add('own.txt'))
  let news = 0
  const put = (name: string): Promise<string> => s.put(folder, name, 'only here\n')
  const away = (...names: string[]): Promise<void> => fs.rm(path.join(folder, ...names), { recursive: true, force: true })
  const link = (name: string): Promise<void> => fs.symlink(outside, path.join(folder, name), 'junction')
  const back = (name: string): RegExp => new RegExp(`not to look for changes in these files .*: ${name}\\. If the merge fails`)
  const needed = (name: string): RegExp => new RegExp(`needs these places .*: ${name}\\. One that ends`)
  /** Each: what is marked, what is put where, and what is said of it. Nothing of it is a change to git. */
  const cases: Record<string, [marked: string[], change: () => Promise<unknown>, said: RegExp, looked: string]> = {
    'a folder in its place': [['a.txt'], () => away('a.txt').then(() => put('a.txt/mine.env')), back('a\\.txt'), 'a.txt/mine.env'],
    'a link in its place': [['a.txt'], () => away('a.txt').then(() => link('a.txt')), back('a\\.txt'), 'a.txt/deep/mine.env'],
    'a file above it': [['dir/a.txt', 'dir/b.txt'], () => away('dir').then(() => put('dir')), back('dir/a\\.txt, dir/b\\.txt'), 'dir'],
    'a link above it': [['dir/a.txt', 'dir/b.txt'], () => away('dir').then(() => link('dir')), back('dir/a\\.txt, dir/b\\.txt'), 'dir/deep/mine.env'],
    'a file in the place of a module': [[], () => away('sub').then(() => put('sub')), needed('sub'), 'sub'],
    'a file above a module': [[], () => away('libs').then(() => put('libs')), needed('libs'), 'libs']
  }
  await fs.appendFile(path.join(s.repo, '.git', 'info', 'exclude'), '/dir\n/libs\n/a.txt\n')
  for (const [what, [marked, change, said, looked]] of Object.entries(cases)) {
    await commit(s.repo, add(`new${++news}.txt`))
    for (const name of marked) s.raw(folder, 'update-index', '--assume-unchanged', name)
    await change()
    assert.equal(changesIn(s, folder), 0, what)
    const head = s.raw(folder, 'rev-parse', 'HEAD')
    for (const step of [() => s.worktrees.update(info), () => s.worktrees.merge(info, 'unused')]) await assert.rejects(step(), explained(said), what)
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head, what)
    assert.equal(await fs.readFile(path.join(folder, looked), 'utf8'), 'only here\n', what)
    // What git was told to skip as well, it does not put back. A module cannot be skipped.
    for (const name of marked) s.raw(folder, 'update-index', '--skip-worktree', name)
    if (marked.length > 0) {
      assert.equal((await s.worktrees.update(info)).kind, 'updated', what)
      assert.equal(await fs.readFile(path.join(folder, looked), 'utf8'), 'only here\n', what)
    }
    await away(looked.split('/')[0])
    s.raw(folder, 'read-tree', 'HEAD')
    s.raw(folder, 'checkout-index', '-q', '-a', '-f')
    s.raw(folder, 'update-index', '-q', '--refresh', '--ignore-submodules')
  }
  // A folder there is left as it is, with all that is in it, and so is one that lies elsewhere.
  await commit(s.repo, add('last.txt'))
  for (const name of ['sub', 'libs/sub']) s.raw(folder, 'update-index', '--assume-unchanged', name)
  await put('sub/mine.txt')
  await away('libs', 'sub')
  await fs.mkdir(path.join(folder, 'libs'), { recursive: true })
  await link('libs/sub')
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  for (const name of [path.join(folder, 'sub', 'mine.txt'), theirs]) assert.equal(await fs.readFile(name, 'utf8'), 'only here\n', name)
})

test('for what git was told not to look at, what lies behind a link is not gone to, nor is anything outside', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  await s.put(s.repo, 'sub/deep/c.txt', 'AAA\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'more')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  s.raw(folder, 'update-index', '--skip-worktree', 'sub/deep/c.txt')
  // A file by that path, in a folder that a link in its place leads to, is none of the worktree's.
  const theirs = await s.put(path.join(outside, 'deep'), 'c.txt', 'theirs')
  await fs.rm(path.join(folder, 'sub'), { recursive: true })
  await fs.symlink(outside, path.join(folder, 'sub'), 'junction')
  const told = await s.worktrees.removable(info)
  assert.equal(told.kind === 'unmerged' ? told.unseen : undefined, undefined)
  await fs.rm(path.join(folder, 'sub'))
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  assert.equal(await fs.readFile(theirs, 'utf8'), 'theirs')

  // Git tells of no such path any more as it is run. Told of one, nobody can say what has changed
  // there, be it what git keeps, and it is not looked at.
  const id = s.raw(s.repo, 'hash-object', theirs).trim()
  for (const name of [forShell(path.relative(folder, theirs)), '../outside/none.txt', '/none.txt', 'x/../../none.txt']) {
    const odd = new Worktrees({ whereIs, usedBy, git: answering(s, { 'ls-files -v': { code: 0, stdout: `h 100644 ${id} 0\t${name}\0`, stderr: '' } }) })
    assert.deepEqual(await odd.removable(info), { kind: 'unmerged', files: 1, commits: 0, unseen: 1 }, name)
  }
})

test('what git was told not to look at is compared as git would, and is changed where nobody can tell', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  // Kept with each kind of line ends, and one that has a filter, which leaves a mark.
  await s.put(s.repo, 'lf.txt', 'one\ntwo\n')
  await s.put(s.repo, 'crlf.txt', 'one\r\ntwo\r\n')
  await s.put(s.repo, 'mixed.txt', 'one\r\ntwo\n')
  await s.put(s.repo, 'x.bin', 'x\n')
  await s.put(s.repo, '.gitattributes', '*.bin filter=mine\n*.none -filter\n')
  await s.put(s.repo, 'x.none', 'x\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'more')
  s.raw(s.repo, 'config', '--global', 'core.autocrlf', 'true')
  const marked = ['lf.txt', 'crlf.txt', 'mixed.txt', 'x.none']
  const make = async (name: string, ...files: string[]): Promise<{ info: Awaited<ReturnType<Worktrees['create']>>; folder: string }> => {
    const info = await worktree(s, name)
    const folder = s.worktrees.folderOf(info)
    s.raw(folder, 'update-index', '--assume-unchanged', ...files)
    return { info, folder }
  }

  const { info, folder } = await make('one', ...marked)
  assert.equal(await fs.readFile(path.join(folder, 'lf.txt'), 'utf8'), 'one\r\ntwo\r\n')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  // As git keeps it is as good as it was checked out.
  await s.put(folder, 'lf.txt', 'one\ntwo\n')
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  for (const [file, text] of [['lf.txt', 'one\r\nthree\r\n'], ['crlf.txt', 'one\n'], ['mixed.txt', 'one\r\ntwo\r\nthree']]) {
    const before = await fs.readFile(path.join(folder, file), 'utf8')
    await s.put(folder, file, text)
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 1, commits: 0, unseen: 1 }, file)
    await s.put(folder, file, before)
    assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' }, file)
  }
  // Where git cannot read one of them, nobody knows of any.
  const blind = new Worktrees({ whereIs, usedBy, git: answering(s, { 'hash-object': { code: 128, stdout: '', stderr: 'fatal: could not open it' } }) })
  assert.deepEqual(await blind.removable(info), { kind: 'unmerged', files: 4, commits: 0, unseen: 4 })
  // A link in its place is not gone by, and what is behind one on the way is not there.
  await fs.writeFile(path.join(outside, 'crlf.txt'), 'theirs')
  await fs.rm(path.join(folder, 'crlf.txt'))
  await fs.symlink(outside, path.join(folder, 'crlf.txt'), 'junction')
  const linked = await s.worktrees.removable(info)
  assert.deepEqual([linked.kind, linked.kind === 'unmerged' && linked.unseen], ['unmerged', 1])
  await fs.rm(path.join(folder, 'crlf.txt'))
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  assert.equal(await fs.readFile(path.join(outside, 'crlf.txt'), 'utf8'), 'theirs')

  // No filter is started, be it the person's own.
  s.raw(s.repo, 'config', '--global', 'filter.mine.clean', `echo ran >> '${forShell(s.marker)}'; cat`)
  const other = await make('two', 'x.bin')
  await s.ran()
  assert.deepEqual(await s.worktrees.remove(other.info), { kind: 'unmerged', files: 1, commits: 0, unseen: 1 })
  assert.equal(await s.ran(), false)
  await fs.rm(path.join(other.folder, 'x.bin'))
  assert.deepEqual(await s.worktrees.remove(other.info), { kind: 'removed' })

  // Where only some files are checked out, the others are marked so, and nothing is there to be lost.
  const part = await make('three', 'lf.txt')
  s.raw(part.folder, 'sparse-checkout', 'set', '--no-cone', '/lf.txt')
  assert.equal(await exists(path.join(part.folder, 'crlf.txt')), false)
  assert.deepEqual(await s.worktrees.removable(part.info), { kind: 'removed' })
  // One of those that is there all the same is git's to look at again.
  await s.put(part.folder, 'crlf.txt', 'theirs\n')
  assert.deepEqual(await s.worktrees.remove(part.info), { kind: 'unmerged', files: 1, commits: 0 })
  assert.equal(await fs.readFile(path.join(part.folder, 'crlf.txt'), 'utf8'), 'theirs\n')
  // Not so once that is switched off with the marks left there, which then is up to the app.
  s.raw(part.folder, 'config', '--worktree', 'core.sparseCheckout', 'false')
  s.raw(part.folder, 'update-index', '--skip-worktree', 'crlf.txt')
  assert.equal((await s.worktrees.state(part.info)).uncommitted, 0)
  assert.deepEqual(await s.worktrees.remove(part.info), { kind: 'unmerged', files: 1, commits: 0, unseen: 1 })
})

test('a file with a name that is not in UTF-8 may have changed where git was told not to look at it', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  // It is committed and ignored as well, so that git tells nothing of it by the name that it has there either.
  const gbk = Buffer.concat([Buffer.from([0xb9, 0xfd]), Buffer.from('.env\0')])
  feed(s, s.repo, Buffer.concat([Buffer.from(`100644 ${s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()}\t`), gbk]), 'update-index', '-z', '--add', '--index-info')
  await s.put(s.repo, '.gitignore', '*.env\n')
  s.raw(s.repo, 'add', '.gitignore')
  s.raw(s.repo, 'commit', '-q', '-m', 'an old name')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const [name] = (await fs.readdir(folder)).filter((one) => one.endsWith('.env'))
  assert.notEqual(name, gbk.toString('utf8', 0, gbk.length - 1))
  assert.deepEqual(await s.worktrees.removable(info), { kind: 'removed' })
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    feed(s, folder, gbk, 'update-index', flag, '-z', '--stdin')
    await s.put(folder, name, 'changed unseen\n')
    assert.equal((await s.worktrees.state(info)).uncommitted, 0, flag)
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 0, unseen: 1 }, flag)
    assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'changed unseen\n', flag)
    feed(s, folder, gbk, 'update-index', flag.replace('--', '--no-'), '-z', '--stdin')
  }

  // Both sides have moved on, and this file is in the way: git would put it back as the merge fails.
  s.raw(folder, 'commit', '-q', '--allow-empty', '-m', 'own')
  await s.put(s.repo, 'other.txt', 'from the main folder\n')
  const other = s.raw(s.repo, 'hash-object', '-w', 'other.txt').trim()
  await fs.rm(path.join(s.repo, 'other.txt'))
  feed(s, s.repo, Buffer.concat([Buffer.from(`100644 ${other}\t`), gbk]), 'update-index', '-z', '--index-info')
  s.raw(s.repo, 'commit', '-q', '-m', 'the main folder changes it')
  feed(s, folder, gbk, 'update-index', '--assume-unchanged', '-z', '--stdin')
  for (const step of [() => s.worktrees.update(info), () => s.worktrees.merge(info, 'unused')]) {
    await assert.rejects(step(), explained(/^Nothing was merged\. Git was told not to look for changes in these files .*, and they were changed, or may have been: .*\.env\. If the merge fails, git puts them back/))
  }
  assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'changed unseen\n')
})
