// How the work of a worktree comes into the main folder and is taken back, tried with git itself,
// and that nothing is lost by either.

import assert from 'node:assert/strict'
import syncFs from 'node:fs'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { ToolRegistry } from '../src/main/tools.ts'
import { worktreeTools } from '../src/main/worktree-tools.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { Merged } from '../src/shared/worktree.ts'
import { GOES_ON_MS, until } from './waiting.ts'
import { add, answering, exists, forShell, LINES, places, scratch, together, usedBy, whereIs, windowsGit, withGit, worktree } from './worktree-scratch.ts'
import type { Change } from './worktree-scratch.ts'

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

  // Stopped before git is started, nothing is begun.
  stop = { when: 'before', turn: new AbortController() }
  assert.equal(await merge(stop.turn), 'Error: Cancelled.')
  assert.deepEqual([merges, told.length, await exists(waiting)], [1, 0, false])
  assert.deepEqual(await main(), [before, '', null, false])

  // Stopped as soon as git has made the merge, it is told as made: nothing is asked of git after it.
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
