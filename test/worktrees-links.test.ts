// The same as in test/worktrees-update.test.ts, where a junction or a module lies in the worktree.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { dropLink, linkKinds } from './links.ts'
import { add, changesIn, explained, LINES, nothing, places, scratch, together, windowsGit, withGit, worktree } from './worktree-scratch.ts'
import type { Change } from './worktree-scratch.ts'

test('nothing that a junction leads to is lost in a merge into a worktree, wherever it lies', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const files: Change = async (put) => {
    for (const name of ['old/one.txt', 'old/in/two.txt', 'b.txt', 'deep/three.txt']) await put(name, `${LINES}${name}\n`)
  }
  /** A symbolic link, as git keeps one. */
  const symbolic: Change = async (_put, git) => git('update-index', '--add', '--cacheinfo', `120000,${git('rev-parse', 'HEAD:b.txt').trim()},notes`)
  const gone = (...names: string[]): Change => async (_put, git) => git('rm', '-q', '-r', ...names)
  const clash: Change = async (put, git) => put('b.txt', `${Math.random()}\n`).then(() => git('add', 'b.txt'))
  /** Each: what the main folder does, where the junction lies, whether it leads to an empty folder, and what is told. */
  const cases: Record<string, [theirs: Change[], at: string, empty: boolean, told: string]> = {
    'where a file comes': [[add('notes')], 'notes', false, 'notes'],
    'where a file comes, to an empty folder': [[add('notes')], 'notes', true, 'notes'],
    'further in': [[add('build/deep/x.txt')], 'build/deep/x.txt', false, 'build/deep/x.txt'],
    'in a folder where a file comes': [[add('notes')], 'notes/in', false, 'notes/'],
    'in one that holds nothing else, to an empty folder': [[add('notes')], 'notes/very/deep/in', true, 'notes/'],
    'in a folder of git that becomes a file': [[gone('old'), add('old')], 'old/linked', false, 'old/linked'],
    'further in there': [[gone('old'), add('old')], 'old/in/linked', true, 'old/in/linked'],
    'where a file comes by another name': [[async (_put, git) => git('mv', 'deep/three.txt', 'notes')], 'notes', false, 'notes'],
    'where a symbolic link comes': [[symbolic], 'notes', false, 'notes'],
    'above what comes': [[add('build/deep/in/x.txt')], 'build/deep', true, 'build/deep'],
    'where a file comes, and another one clashes': [[add('notes'), clash], 'notes', false, 'notes']
  }
  const check = async (what: string): Promise<void> => {
    const [theirs, at, empty, told] = cases[what]
    const s = await scratch(t)
    const { outside } = await places(s)
    if (!empty) await s.put(path.join(outside, 'sub'), 'mine.env', 'only here\n')
    else await fs.mkdir(path.join(outside, 'sub'))
    const { info, folder, commit } = await together(s, files)
    const forward = await worktree(s, 'forward')
    await commit(folder, what.endsWith('clashes') ? clash : add('own.txt'))
    for (const one of theirs) await commit(s.repo, one)
    for (const [tree, dir] of [[info, folder], [forward, s.worktrees.folderOf(forward)]] as const) {
      await fs.mkdir(path.dirname(path.join(dir, at)), { recursive: true })
      await fs.symlink(outside, path.join(dir, at), 'junction')
      assert.equal(changesIn(s, dir), 0, what)
      const said = (err: unknown): boolean => {
        explained(/needs these places/)(err)
        assert.ok((err as Error).message.includes(`lies there: ${told}. One that ends`), `${what}: ${(err as Error).message}`)
        return true
      }
      for (const step of [() => s.worktrees.update(tree), ...(tree === info ? [() => s.worktrees.merge(tree, 'unused')] : [])]) {
        await assert.rejects(step(), said, what)
        assert.equal((await fs.lstat(path.join(dir, at))).isSymbolicLink(), true, what)
        assert.deepEqual(await fs.readdir(outside, { recursive: true }), empty ? ['sub'] : ['sub', path.join('sub', 'mine.env')], what)
      }
      await fs.unlink(path.join(dir, at))
      assert.match((await s.worktrees.update(tree)).kind, /^(?:updated|conflict)$/, what)
    }
  }
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 4 }, some))
})

test('a folder that git keeps files in, and that is a junction, stays one: nothing comes or goes in it', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const files: Change = async (put) => {
    for (const name of ['shared/a.txt', 'shared/b.txt', 'shared/sub/c.txt', 'other/in/d.txt', 'e.txt']) await put(name, `${LINES}${name}\n`)
  }
  const said = (names: string) => explained(new RegExp(`they are links: ${names}\\. .* Put a real folder with the same files in its place, and try again`))
  /** Each: what the main folder does, and which link is told. */
  const cases: Record<string, [theirs: Change, link: string]> = {
    'a file goes': [async (_put, git) => git('rm', '-q', 'shared/a.txt'), 'shared'],
    'one further in goes': [async (_put, git) => git('rm', '-q', 'shared/sub/c.txt'), 'shared'],
    'all of it goes': [async (_put, git) => git('rm', '-q', '-r', 'shared'), 'shared'],
    'a file is renamed': [async (_put, git) => git('mv', 'shared/a.txt', 'shared/z.txt'), 'shared'],
    'a file is taken out of it': [async (_put, git) => git('mv', 'shared/b.txt', 'b.txt'), 'shared'],
    'a file comes': [add('shared/new.txt'), 'shared'],
    'a file comes in its place': [async (put, git, dir) => {
      git('rm', '-q', '-r', 'shared')
      await add('shared')(put, git, dir)
    }, 'shared'],
    'a file comes in the place of the folder above it': [async (put, git, dir) => {
      git('rm', '-q', '-r', 'other')
      await add('other')(put, git, dir)
    }, 'other/in']
  }
  const check = async (what: string): Promise<void> => {
    const [theirs, link] = cases[what]
    const s = await scratch(t)
    const { outside } = await places(s)
    const { info, folder, commit } = await together(s, files)
    const forward = await worktree(s, 'forward')
    await commit(folder, add('own.txt'))
    // What is only changed there is changed where it lies.
    await commit(s.repo, async (put, git) => {
      for (const name of ['shared/a.txt', 'other/in/d.txt']) await put(name, 'changed\n')
      git('add', '.')
    })
    const trees = [[info, folder], [forward, s.worktrees.folderOf(forward)]] as const
    const whole: Record<string, string[]> = {}
    for (const [tree, dir] of trees) {
      const real = path.join(outside, tree.name)
      await fs.rename(path.join(dir, link), real)
      await s.put(real, 'mine.env', 'only here\n')
      await fs.symlink(real, path.join(dir, link), 'junction')
      whole[tree.name] = (await fs.readdir(real, { recursive: true })).sort()
      assert.equal((await s.worktrees.update(tree)).kind, 'updated', what)
      assert.deepEqual((await fs.readdir(real, { recursive: true })).sort(), whole[tree.name], what)
    }
    await commit(s.repo, theirs)
    for (const [tree, dir] of trees) {
      const real = path.join(outside, tree.name)
      for (const step of [() => s.worktrees.update(tree), ...(tree === info ? [() => s.worktrees.merge(tree, 'unused')] : [])]) {
        await assert.rejects(step(), said(link), what)
        assert.equal((await fs.lstat(path.join(dir, link))).isSymbolicLink(), true, what)
        assert.deepEqual((await fs.readdir(real, { recursive: true })).sort(), whole[tree.name], what)
        assert.equal(changesIn(s, dir), 0, what)
      }
      // As they are told to.
      await fs.unlink(path.join(dir, link))
      await fs.cp(real, path.join(dir, link), { recursive: true, filter: (from) => !from.endsWith('.env') })
      assert.equal((await s.worktrees.update(tree)).kind, 'updated', what)
      assert.equal(changesIn(s, dir), 0, what)
      assert.deepEqual((await fs.readdir(real, { recursive: true })).sort(), whole[tree.name], what)
    }
  }
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 4 }, some))
})

test('a link that Node does not know is one in a merge as well, be it in either folder', windowsGit, async (t) => {
  const s = await scratch(t)
  const link = (await linkKinds(s.root)).find(([kind]) => kind === 'a junction by the volume')?.[1]
  if (!link) return t.skip('this drive has no number')
  const { outside } = await places(s)
  const { info, folder, commit } = await together(s, add('shared/a.txt', 'shared/b.txt'))
  await commit(folder, add('own.txt'))
  /** Puts a folder that git keeps files in elsewhere, with a link in its place, and one that leads to nothing beside it. */
  const put = async (dir: string): Promise<() => Promise<void>> => {
    const [at, real] = [path.join(dir, 'shared'), path.join(outside, path.basename(dir))]
    await fs.rename(at, real)
    await link(real, at)
    await link(path.join(s.root, 'nothing'), path.join(dir, 'notes'))
    assert.equal(changesIn(s, dir), 0)
    return async () => {
      assert.deepEqual((await fs.readdir(real)).sort(), ['a.txt', 'b.txt'])
      for (const one of [at, path.join(dir, 'notes')]) await dropLink(one)
      await fs.rename(real, at)
    }
  }
  const gone: Change = async (_put, git) => git('rm', '-q', 'shared/a.txt')

  // In the worktree: a file comes to the folder, and one to where nothing seems to be.
  let back = await put(folder)
  for (const [theirs, said] of [
    [add('shared/new.txt'), /they are links: shared\. /],
    [gone, /they are links: shared\. /],
    [add('notes'), /needs these places .* lies there: notes\. /]
  ] as const) {
    const before = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
    await commit(s.repo, theirs)
    for (const step of [() => s.worktrees.update(info), () => s.worktrees.merge(info, 'unused')]) await assert.rejects(step(), explained(said), String(said))
    s.raw(s.repo, 'reset', '-q', '--hard', before)
  }
  await back()

  // In the main folder: one goes from the folder, and one comes to where nothing seems to be.
  back = await put(s.repo)
  const start = s.raw(folder, 'rev-parse', 'HEAD').trim()
  for (const [own, told] of [
    [gone, { kind: 'linked', folders: ['shared'] }],
    [add('notes'), { kind: 'blocked', files: ['notes'] }]
  ] as const) {
    await commit(folder, own)
    assert.deepEqual(await s.worktrees.merge(info, 'unused'), told)
    s.raw(folder, 'reset', '-q', '--hard', start)
  }
  await back()
})

test('the folder of a module is not taken away for something else, nor is anything else for a module', withGit, async (t) => {
  const module = (name: string, id = '1'): Change => async (_put, git) => git('update-index', '--add', '--cacheinfo', `160000,${id.repeat(40)},${name}`)
  const instead = (kind: string): Change => async (_put, git) => {
    const id = git('rev-parse', 'HEAD:.gitignore').trim()
    git('update-index', '--force-remove', 'sub')
    git('update-index', '--add', '--cacheinfo', `${kind},${id},sub`)
  }
  /** Each: what git keeps at first, what comes, what lies there, and what is told. Nothing where the merge goes on, and leaves all of it as it is. */
  const cases: Record<string, [first: Change, theirs: Change, lying: string[], told: string | null]> = {
    'a file comes in its place': [module('sub'), instead('100644'), ['sub/.git/HEAD', 'sub/in.txt'], 'sub/'],
    'a symbolic link does': [module('sub'), instead('120000'), ['sub/mine.txt'], 'sub/'],
    'a file comes in the place of the folder above it': [module('libs/sub'), async (_put, git) => {
      const id = git('rev-parse', 'HEAD:.gitignore').trim()
      git('update-index', '--force-remove', 'libs/sub')
      git('update-index', '--add', '--cacheinfo', `100644,${id},libs`)
    }, ['libs/sub/.git/HEAD', 'libs/sub/mine.txt'], 'libs/sub/'],
    'a file comes to where one lies in its folder': [module('sub'), async (put, git, dir) => {
      git('update-index', '--force-remove', 'sub')
      await add('sub/mine.env')(put, git, dir)
    }, ['sub/.git/HEAD', 'sub/mine.env'], 'sub/mine.env'],
    'it is changed, and a file lies in its place': [module('sub'), module('sub', '2'), ['sub'], 'sub'],
    'it comes to a file': [nothing, module('notes'), ['notes'], 'notes'],
    ...(process.platform === 'win32'
      ? ({
          'it goes, and a link lies in its place': [module('sub'), async (_put, git) => git('update-index', '--force-remove', 'sub'), ['link sub'], 'sub'],
          'it is changed, and one does': [module('sub'), module('sub', '2'), ['link sub'], 'sub'],
          'it is changed behind one': [module('libs/sub'), module('libs/sub', '2'), ['link libs'], null],
          'it goes behind one': [module('libs/sub'), async (_put, git) => git('update-index', '--force-remove', 'libs/sub'), ['link libs'], null]
        } satisfies typeof cases)
      : {}),
    'it goes': [module('sub'), async (_put, git) => git('update-index', '--force-remove', 'sub'), ['sub/.git/HEAD', 'sub/mine.txt'], null],
    'it is changed': [module('sub'), module('sub', '2'), ['sub/.git/HEAD', 'sub/mine.txt'], null],
    'it comes to a folder': [nothing, module('notes'), ['notes/.git/HEAD', 'notes/mine.txt'], null],
    'a folder comes in its place': [module('sub'), async (put, git, dir) => {
      git('update-index', '--force-remove', 'sub')
      await add('sub/new.txt')(put, git, dir)
    }, ['sub/.git/HEAD', 'sub/mine.txt'], null]
  }
  const check = async (what: string): Promise<void> => {
    const [first, theirs, lying, told] = cases[what]
    const s = await scratch(t)
    const { info, folder, commit } = await together(s, nothing)
    await commit(s.repo, first)
    assert.match((await s.worktrees.update(info)).kind, /^(?:updated|current)$/, what)
    const forward = await worktree(s, 'forward')
    await commit(folder, add('own.txt'))
    await commit(s.repo, theirs)
    for (const [tree, dir] of [[info, folder], [forward, s.worktrees.folderOf(forward)]] as const) {
      const link = lying[0].startsWith('link ') ? lying[0].slice(5) : null
      if (!lying[0].includes('/')) await fs.rm(path.join(dir, link ?? lying[0]), { recursive: true, force: true })
      if (link) {
        const outside = path.join(s.root, `outside ${tree.name}`)
        await s.put(path.join(outside, 'sub'), 'mine.env', 'only here\n')
        await fs.symlink(outside, path.join(dir, link), 'junction')
        await fs.appendFile(path.join(s.repo, '.git', 'info', 'exclude'), '/libs\n')
        if (told === null) {
          await assert.rejects(s.worktrees.update(tree), explained(new RegExp(`they are links: ${link}\\. `)), what)
          assert.deepEqual([await fs.readFile(path.join(dir, link, 'sub', 'mine.env'), 'utf8'), await fs.readdir(outside)], ['only here\n', ['sub']], what)
          await fs.unlink(path.join(dir, link))
          assert.equal((await s.worktrees.update(tree)).kind, 'updated', what)
          continue
        }
      } else for (const name of lying) await s.put(dir, name, 'only here\n')
      const there = async (): Promise<void> => {
        if (link) assert.equal(await fs.readFile(path.join(dir, link, 'sub', 'mine.env'), 'utf8'), 'only here\n', what)
        else for (const name of lying) assert.equal(await fs.readFile(path.join(dir, name), 'utf8'), 'only here\n', `${what}: ${name}`)
      }
      if (told !== null) {
        const said = (err: unknown): boolean => {
          explained(/needs these places/)(err)
          assert.ok((err as Error).message.includes(`lies there: ${told}. One that ends`), `${what}: ${(err as Error).message}`)
          return true
        }
        for (const step of [() => s.worktrees.update(tree), ...(tree === info ? [() => s.worktrees.merge(tree, 'unused')] : [])]) {
          await assert.rejects(step(), said, what)
          await there()
        }
        if (link) await fs.unlink(path.join(dir, link))
        else await fs.rename(path.join(dir, told), path.join(s.root, `away ${tree.name}`))
      }
      assert.equal((await s.worktrees.update(tree)).kind, 'updated', what)
      if (told === null) await there()
    }
  }
  const left = Object.keys(cases)
  const some = async (): Promise<void> => {
    for (let what = left.shift(); what; what = left.shift()) await check(what)
  }
  await Promise.all(Array.from({ length: 4 }, some))
})
