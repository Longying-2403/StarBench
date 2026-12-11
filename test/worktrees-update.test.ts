// How the commits of the main folder come into a worktree, tried with git itself, and that
// nothing is lost by it that was never committed.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { GitResult } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { add, answering, changesIn, exists, explained, feed, LINES, nothing, places, scratch, together, usedBy, whereIs, withGit, worktree } from './worktree-scratch.ts'
import type { Change } from './worktree-scratch.ts'

test('no merge into a worktree is begun where something would come to what was never committed', withGit, async (t) => {
  const windows = process.platform === 'win32'
  const files: Change = async (put) => {
    for (const one of ['1', '2', '3']) await put(`old/${one}.txt`, `${LINES}${one}\n`)
    await put('far/in/x.txt', 'XXX\n')
    await put('b.txt', 'BBB\n')
    await put('settled.env', 'committed\n')
  }
  const clash: Change = async (put, git) => put('b.txt', `${Math.random()}\n`).then(() => git('add', 'b.txt'))
  /** Each: what the worktree commits, what the main folder does, what lies in the worktree, and what is told. */
  const cases: Record<string, [ours: Change, theirs: Change, lying: string[], told: string[]]> = {
    'a file': [nothing, add('local.env'), ['local.env'], ['local.env']],
    'a file, and both have moved on': [add('own.txt'), add('local.env'), ['local.env'], ['local.env']],
    'a file, and another one clashes': [clash, async (...to) => clash(...to).then(() => add('local.env')(...to)), ['local.env'], ['local.env']],
    'some, with odd names': [add('own.txt'), add('a b.env', '名字.env', "it's;(x).env"), ['a b.env', '名字.env', "it's;(x).env"], ['a b.env', "it's;(x).env", '名字.env']],
    'one in a folder that is ignored': [add('own.txt'), add('build/deep/out.js'), ['build/deep/out.js', 'build/more.js'], ['build/deep/out.js']],
    'a folder': [add('own.txt'), add('notes'), ['notes/deep/one.txt'], ['notes/']],
    'a folder of git that has something else in it': [add('own.txt'), async (put, git, dir) => {
      git('rm', '-q', '-r', 'old')
      await add('old')(put, git, dir)
    }, ['old/deep/in/mine.env', 'old/mine.env', 'old/other.env'], ['old/deep/', 'old/mine.env', 'old/other.env']],
    'one that has files of git only further in': [add('own.txt'), async (put, git, dir) => {
      git('rm', '-q', '-r', 'far')
      await add('far')(put, git, dir)
    }, ['far/mine.env'], ['far/mine.env']],
    'a file where a folder has to be': [add('own.txt'), add('notes/deep/one.txt'), ['notes'], ['notes']],
    'a file that gets another name': [add('own.txt'), async (_put, git) => git('mv', 'b.txt', 'renamed.env'), ['renamed.env'], ['renamed.env']],
    'the main folder adds to a folder that the worktree has renamed': [async (_put, git) => git('mv', 'old', 'build'), add('old/new.txt'), ['build/new.txt'], ['build/new.txt']],
    'the main folder renames a folder that the worktree adds to': [add('old/new.txt'), async (_put, git) => git('mv', 'old', 'build'), ['build/new.txt', 'build/1.txt'], ['build/1.txt', 'build/new.txt']],
    'a file that the worktree keeps out of its commits, and the main folder changes': [async (_put, git) => git('rm', '-q', '--cached', 'settled.env'), async (put, git) => put('settled.env', 'changed\n').then(() => git('add', '-f', 'settled.env')), ['settled.env'], ['settled.env']],
    'the name of a file that clashes with a folder': [add('thing'), add('thing/x.txt'), ['thing~HEAD'], ['thing~HEAD']],
    'a module': [add('own.txt'), async (_put, git) => git('update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},notes`), ['notes'], ['notes']],
    ...(windows ? { 'another spelling': [add('own.txt'), add('LOCAL.env', 'BUILD/OUT.js'), ['local.env', 'build/out.js'], ['BUILD/OUT.js', 'LOCAL.env']] } : {})
  }
  const check = async (what: string): Promise<void> => {
    const [ours, theirs, lying, told] = cases[what]
    const s = await scratch(t)
    const { info, folder, commit } = await together(s, files)
    if (ours !== nothing) await commit(folder, ours)
    for (const name of lying) await s.put(folder, name, 'only here\n')
    await commit(s.repo, theirs)
    const head = s.raw(folder, 'rev-parse', 'HEAD')
    assert.equal(changesIn(s, folder), 0, what)
    const said = (err: unknown): boolean => {
      explained(/^Nothing was merged\. The merge needs these places in the worktree, where something lies that was never committed to this repository/)(err)
      assert.ok((err as Error).message.includes(`lies there: ${told.join(', ')}. One that ends`), `${what}: ${(err as Error).message}`)
      return true
    }
    // A commit of its own would keep the folder from being only moved on.
    for (const step of [() => s.worktrees.update(info), ...(ours === nothing ? [] : [() => s.worktrees.merge(info, 'unused')])]) {
      await assert.rejects(step(), what.startsWith('some,') ? /Nothing was merged/ : said, what)
      for (const name of lying) assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'only here\n', `${what}: ${name}`)
    }
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head, what)
    assert.equal(await exists(path.join(s.repo, '.git', 'worktrees', 'one', 'MERGE_HEAD')), false, what)

    // As they are told to: once it is out of the way, the merge goes on.
    for (const name of new Set(told.map((one) => one.replace(/\/$/, '')))) await fs.rename(path.join(folder, name), path.join(s.root, `away ${name.replace(/\W/g, '-')}`))
    assert.match((await s.worktrees.update(info)).kind, /^(?:updated|conflict)$/, what)
  }
  // Some at the same time, as each takes a while.
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 5 }, some))
})

test('a merge into a worktree is kept from by nothing else', withGit, async (t) => {
  const files: Change = async (put) => {
    await put('Kept.txt', 'kept\n')
    await put('gone.env', 'gone\n')
    await put('turns/one.txt', 'one\n')
    await put('turns/deep/two.txt', 'two\n')
    await put('was', 'was\n')
  }
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, files)
  await commit(folder, async (put, git) => {
    await add('own.txt')(put, git, '')
    // What the main folder leaves as it is does not come back.
    git('rm', '-q', '--cached', 'gone.env')
  })
  const lying = ['gone.env', 'other.env', 'build/mine.js', 'local.env.txt.env', 'passing.env']
  for (const name of lying) await s.put(folder, name, 'only here\n')
  await fs.mkdir(path.join(folder, 'notes', 'empty'), { recursive: true })
  await commit(s.repo, add('passing.env'))
  await commit(s.repo, async (put, git, dir) => {
    git('rm', '-q', '-f', 'passing.env')
    // Only its spelling changes, a folder of git's becomes a file, and a file a folder.
    git('mv', 'Kept.txt', 'kept.txt')
    git('rm', '-q', '-r', 'turns')
    git('rm', '-q', 'was')
    await fs.rm(path.join(dir, 'turns'), { recursive: true, force: true })
    await add('turns', 'was/now.txt', 'local.env', 'build/theirs.js', 'notes')(put, git, dir)
  })
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  for (const name of lying) assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'only here\n', name)
  for (const name of ['turns', 'was/now.txt', 'local.env', 'build/theirs.js', 'notes']) assert.equal(await fs.readFile(path.join(folder, name), 'utf8'), 'committed\n', name)
  assert.equal(await fs.readFile(path.join(folder, 'kept.txt'), 'utf8'), 'kept\n')
})

test('a merge into a worktree goes by no link to what is not its own', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  const theirs = await s.put(outside, 'x.txt', 'theirs\n')
  const { info, folder, commit } = await together(s, async (put) => put('shared/kept.txt', 'kept\n'))
  await commit(folder, add('own.txt'))
  await fs.symlink(outside, path.join(folder, 'linked'), 'junction')
  await commit(s.repo, add('linked/x.txt'))
  const said = explained(/never committed to this .*: linked\. One that ends/)
  await assert.rejects(s.worktrees.update(info), said)
  await assert.rejects(s.worktrees.merge(info, 'unused'), said)
  assert.equal(await fs.readFile(theirs, 'utf8'), 'theirs\n')
  // So it is with one in the place of what comes, and further in.
  await fs.rename(path.join(folder, 'linked'), path.join(s.root, 'away'))
  await commit(s.repo, add('build/deep/x.txt'))
  await fs.mkdir(path.join(folder, 'build'))
  for (const [at, name] of [['build/deep', 'build/deep'], ['notes', 'notes']]) {
    if (at === 'notes') await commit(s.repo, add('notes'))
    await fs.symlink(outside, path.join(folder, at), 'junction')
    await assert.rejects(s.worktrees.update(info), explained(new RegExp(`never committed to this .*: ${name}\\. One that ends`)), at)
    await fs.rm(path.join(folder, at))
  }
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  assert.equal(await fs.readFile(theirs, 'utf8'), 'theirs\n')

  // A folder that git keeps files in can lie elsewhere, as the person put it there. What is in it is
  // changed there, as by any git. Nothing new comes there.
  if (process.platform !== 'win32') return
  const elsewhere = path.join(s.root, 'elsewhere')
  await fs.rename(path.join(folder, 'shared'), elsewhere)
  await fs.symlink(elsewhere, path.join(folder, 'shared'), 'junction')
  await commit(s.repo, async (put, git) => put('shared/kept.txt', 'changed\n').then(() => git('add', '.')))
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  assert.equal(await fs.readFile(path.join(elsewhere, 'kept.txt'), 'utf8'), 'changed\n')
  await commit(s.repo, add('shared/new.txt'))
  await assert.rejects(s.worktrees.update(info), explained(/bring files to these folders, or delete some in them, and they are links: shared\. /))
  assert.deepEqual(await fs.readdir(elsewhere), ['kept.txt'])
})

test('a symbolic link of its own is not gone by in a merge either', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  const made = await fs.symlink(outside, path.join(s.root, 'link'), 'dir').then(() => true, () => false)
  if (!made) return t.skip('this computer lets no symbolic links be made')
  s.raw(s.repo, 'config', 'core.symlinks', 'true')
  const { info, folder, commit } = await together(s, async (put, _git, dir) => {
    await put('a.txt', 'AAA\n')
    for (const name of ['way', 'goes']) await fs.symlink(outside, path.join(dir, name), 'dir')
  })
  for (const name of ['way', 'goes']) assert.equal((await fs.lstat(path.join(folder, name))).isSymbolicLink(), true)
  // One that only goes is in no way, wherever it is.
  await commit(s.repo, async (_put, git) => git('rm', '-q', 'goes'))
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  await assert.rejects(fs.lstat(path.join(folder, 'goes')), { code: 'ENOENT' })
  await commit(s.repo, async (put, git, dir) => {
    git('rm', '-q', 'way')
    await add('way/x.txt')(put, git, dir)
  })
  // On Windows, it could be a junction as well. Elsewhere, git puts a folder there, and takes only the link away.
  const way = (): Promise<boolean> => fs.lstat(path.join(folder, 'way')).then((stat) => stat.isSymbolicLink())
  if (process.platform === 'win32') {
    await assert.rejects(s.worktrees.update(info), explained(/never committed to this .*: way\. One that ends/))
    assert.equal(await way(), true)
  } else {
    assert.equal((await s.worktrees.update(info)).kind, 'updated')
    assert.equal(await way(), false)
  }
  assert.deepEqual(await fs.readdir(outside), [])
})

test('a name that only looks like one of git\'s own is not taken for it in a merge', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  // In small letters, both of these are the same to JavaScript, and to Windows they are two.
  const [letter, sign] = ['K.env', `${String.fromCharCode(0x212a)}.env`]
  assert.equal(letter.toLowerCase(), sign.toLowerCase())
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, add(sign))
  // Git itself stops a merge that only moves on.
  await commit(folder, add('own.txt'))
  await s.put(folder, letter, 'only here\n')
  assert.equal(await fs.readFile(path.join(folder, sign), 'utf8'), 'committed\n')
  await commit(s.repo, add(letter))
  await assert.rejects(s.worktrees.update(info), explained(/never committed to this .*: K\.env\. One that ends/))
  assert.equal(await fs.readFile(path.join(folder, letter), 'utf8'), 'only here\n')
  await fs.rm(path.join(folder, letter))
  assert.equal((await s.worktrees.update(info)).kind, 'updated')

  // So are two that are told by the same marks, as neither is in UTF-8.
  const other = await scratch(t)
  const there = await together(other, nothing)
  const id = other.raw(other.repo, 'rev-parse', 'HEAD:.gitignore').trim()
  const put = (dir: string, ...bytes: number[]): void => {
    feed(other, dir, Buffer.concat([Buffer.from(`100644 ${id}\t`), Buffer.from(bytes), Buffer.from('.env\0')]), 'update-index', '-z', '--add', '--index-info')
    other.raw(dir, 'commit', '-q', '-m', 'an old name')
    other.raw(dir, 'checkout-index', '-a')
  }
  put(there.folder, 0xb9, 0xfd)
  put(other.repo, 0xfd, 0xb9)
  await assert.rejects(other.worktrees.update(there.info), explained(/or where it cannot be told what lies there: .*\.env\. One that ends/))
})

test('what would be lost in a merge is told where it cannot be told what is there, and where git is too old to say what comes', withGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, nothing)
  await commit(folder, add('own.txt'))
  await commit(s.repo, add('local.env', 'deep/in/x.env'))
  await s.put(folder, 'local.env', 'only here\n')
  const answered = (answers: Record<string, GitResult>): Worktrees => new Worktrees({ whereIs, usedBy, git: answering(s, answers) })
  const old = answered({ 'merge-tree': { code: 129, stdout: '', stderr: "error: unknown option `write-tree'" } })
  await assert.rejects(old.update(info), explained(/^Nothing was merged\. .*too old for that\. Install a newer version of Git \(2\.38 or later\)/))
  await assert.rejects(answered({ 'merge-tree': { code: 128, stdout: '', stderr: 'fatal: something else' } }).update(info), /something else/)
  await assert.rejects(answered({ 'diff --raw': { code: 128, stdout: '', stderr: 'fatal: something else' } }).update(info), /something else/)
  await assert.rejects(answered({ 'ls-files -s': { code: 128, stdout: '', stderr: 'fatal: something else' } }).update(info), /something else/)
  // Names that lead out, that are no text, and that cannot be looked at.
  for (const name of ['../x', `${String.fromCharCode(0xfffd)}.env`]) {
    await assert.rejects(answered({ 'diff --raw': { code: 0, stdout: `:000000 100644 0000000 1111111 A\0${name}\0`, stderr: '' } }).update(info), explained(/never committed/), name)
  }
  assert.equal(await fs.readFile(path.join(folder, 'local.env'), 'utf8'), 'only here\n')

  // A folder that cannot be listed, and one with a name in it that is no text, can hold anything.
  await commit(s.repo, add('notes'))
  await fs.rename(path.join(folder, 'local.env'), path.join(s.root, 'local.env'))
  await fs.mkdir(path.join(folder, 'notes', 'deep'), { recursive: true })
  const real = fs.readdir as unknown as (...args: unknown[]) => Promise<unknown>
  for (const answer of [() => Promise.reject(Object.assign(new Error('EACCES'), { code: 'EACCES' })), () => Promise.resolve([String.fromCharCode(0xfffd)])]) {
    const mocked = t.mock.method(fs, 'readdir', (...args: unknown[]) => (String(args[0]) === path.join(folder, 'notes', 'deep') ? answer() : real.apply(fs, args)))
    await assert.rejects(s.worktrees.update(info), explained(/never committed to this .*: notes\/\. One that ends/))
    mocked.mock.restore()
  }
  assert.equal((await s.worktrees.update(info)).kind, 'updated')

  // Where it only moves on, any git will do, and git itself is told to write over nothing.
  const two = await worktree(s, 'two')
  await commit(s.repo, add('later.env'))
  await s.put(s.worktrees.folderOf(two), 'later.env', 'only here\n')
  await assert.rejects(answered({ 'merge-tree': { code: 129, stdout: '', stderr: '' } }).update(two), explained(/never committed to this .*: later\.env\./))
  const unseen = answered({ 'diff --raw': { code: 0, stdout: '', stderr: '' } })
  await assert.rejects(unseen.update(two), explained(/never committed to this .*: later\.env\./))
  assert.equal(await fs.readFile(path.join(s.worktrees.folderOf(two), 'later.env'), 'utf8'), 'only here\n')
  await fs.rm(path.join(s.worktrees.folderOf(two), 'later.env'))
  assert.equal((await old.update(two)).kind, 'updated')
})

test('where both have moved on, the commits of the main folder are merged into the worktree first', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'b.txt', 'B\n')
  await s.worktrees.commit(info, 'the worktree adds b')
  await s.put(s.repo, 'c.txt', 'C\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'the main folder adds c')
  const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  // The worktree's commit and the one that joined the two.
  assert.deepEqual([merged.before, merged.commits], [before, 2])
  assert.deepEqual(merged.files, [{ path: 'b.txt', change: 'added' }])
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), s.raw(folder, 'rev-parse', 'HEAD').trim())
  assert.equal(s.raw(folder, 'log', '-1', '--format=%s').trim(), 'Merge main into starbench/one')
  assert.equal(await exists(path.join(s.repo, 'b.txt')), true)
  assert.equal(await exists(path.join(folder, 'c.txt')), true)
  assert.deepEqual(await s.worktrees.update(info), { kind: 'current' })
})
