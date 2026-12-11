// The indexes that git reads for a command, tried with git itself: each is looked through before
// that, and so are the folders that it tells of.

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Git, GitRefused, gitEnv, isWorktreeOf } from '../src/main/git.ts'
import type { GitAt, GitResult, RunOptions } from '../src/main/git.ts'
import { changing, exists, forShell, HOOK, program, refused, rename, scratch, stoppedClock, withGit } from './git-scratch.ts'
import type { Scratch } from './git-scratch.ts'
import { listen } from './pipe.ts'
import { shareConsole } from './shared-console.ts'

shareConsole()

test('git is not run where an index tells of something elsewhere, which git would look at', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const theirs = path.join(s.root, 'outside', 'theirs.txt')
  await fs.mkdir(path.dirname(theirs))
  await fs.writeFile(theirs, 'AAA\n')
  const id = s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()
  const [main, worktree] = [s.repo, tree].map((cwd) => s.git.at(s.repo, cwd))
  const status = ['status', '--porcelain=v1', '-z', '--untracked-files=no']
  const refusal = (index: string, name: string) => (err: unknown): boolean => {
    assert.ok(err instanceof GitRefused, String(err))
    assert.ok(err.message.includes(`${index} is an index, `) && err.message.includes(`one of the names in it is not that of a file in the folder: ${name}. `), err.message)
    assert.match(err.told, /^没有运行 git：.*是 git 的索引/)
    return true
  }
  /** A name of the same length, at the same place among the others. */
  const standIn = (name: string): string => (name < 'a.txt' ? 'A' : 'x').repeat(Buffer.byteLength(name))
  const folders = [[s.repo, s.inGit('index'), main], [tree, s.inGit('worktrees', 'one', 'index'), worktree]] as const

  const toTheirs = (cwd: string): string => forShell(path.relative(cwd, theirs))
  for (const [cwd, index, own] of folders) {
    const before = await fs.readFile(index)
    for (const name of [forShell(theirs), toTheirs(cwd), ...(process.platform === 'win32' ? [theirs, path.relative(cwd, theirs)] : [])]) {
      s.raw(cwd, 'update-index', '--add', '--cacheinfo', `100644,${id},${standIn(name)}`)
      await rename(index, standIn(name), name)
      // Left to itself, git finds the same content there, and then another one.
      assert.ok(s.raw(cwd, ...status).split('\0').includes(`A  ${name}`), name)
      await fs.writeFile(theirs, 'changed\n')
      assert.ok(s.raw(cwd, ...status).split('\0').includes(`AM ${name}`), name)
      await fs.writeFile(theirs, 'AAA\n')
      // It counts for what is run in its folder, and for nothing that is run elsewhere, but that a
      // worktree is taken away: before that, git has another git look at what has changed there.
      await assert.rejects(own.run(status), refusal(index, name), name)
      assert.equal((await (own === main ? worktree : main).run(status)).code, 0, name)
      const remove = main.run(['worktree', 'remove', forShell(tree)])
      if (cwd === tree) await assert.rejects(remove, refusal(index, name), name)
      else {
        assert.equal((await remove).code, 0, name)
        s.raw(s.repo, 'worktree', 'add', '-q', tree, 'one')
      }
      await fs.writeFile(index, before)
      for (const at of [main, worktree]) assert.equal((await at.run(status)).stdout, '', name)
    }
  }

  // A part of an index that is kept by itself is looked through with it, whatever the other says.
  const name = toTheirs(s.repo)
  s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `100644,${id},${standIn(name)}`)
  s.raw(s.repo, 'update-index', '--split-index')
  assert.equal((await main.run(status)).code, 0)
  const shared = (await fs.readdir(s.inGit())).filter((one) => one.startsWith('sharedindex.'))
  assert.equal(shared.length, 1)
  const bytes = await fs.readFile(s.inGit(shared[0]))
  // Git does not look at the sum at its end, which is how it knows that it belongs there.
  await fs.chmod(s.inGit(shared[0]), 0o666)
  bytes.write(name, bytes.indexOf(standIn(name)))
  await fs.writeFile(s.inGit(shared[0]), bytes)
  assert.ok(s.raw(s.repo, ...status).split('\0').includes(`A  ${name}`))
  await assert.rejects(main.run(status), refusal(s.inGit('index'), name))

  // One that git cannot read is told as that.
  await fs.writeFile(s.inGit('index'), 'no index')
  await assert.rejects(main.run(status), refused(/\.git.index is an index, .* git cannot read it\. It may be damaged\. Move it out of \.git/))
  await fs.rm(s.inGit('index'))
  assert.equal((await main.run(status)).code, 0)
})

test('what changes while an index is looked through is found before the command', withGit, async (t) => {
  for (const [where, what] of [['main', 'commondir'], ['worktree', 'commondir'], ['main', 'config'], ['worktree', 'config']]) {
    const s = await scratch(t)
    const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
    s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
    const at = s.git.at(s.repo, where === 'main' ? s.repo : tree)
    assert.equal((await at.run(['status'])).code, 0)
    const start = s.git['startNowhere'].bind(s.git)
    s.git['startNowhere'] = async (program, args, ...rest) => {
      const listed = await start(program, args, ...rest)
      if (args.includes('ls-files')) await (what === 'config' ? s.set(HOOK(s.planted)) : fs.writeFile(s.inGit('commondir'), '../elsewhere\n'))
      return listed
    }
    // The folders were looked at for the first command, so nothing else comes in between now.
    await fs.utimes(where === 'main' ? s.inGit('index') : s.inGit('worktrees', 'one', 'index'), 1e9, 1e9)
    await assert.rejects(at.run(['update-ref', 'refs/heads/new', 'HEAD']), refused(what === 'config' ? /hook\.x\.command/ : /commondir would have git use/), `${where}, ${what}`)
    assert.equal(await s.ran(), false)
    await assert.rejects(fs.stat(s.inGit('refs', 'heads', 'new')), where)
  }
})

test('a folder that an index keeps as one is looked through by its name, and a git that does not tell it is not run', withGit, async (t) => {
  const s = await scratch(t)
  const name = '../outside'
  const folder = 'A'.repeat(name.length)
  for (const dir of [folder, 'other', 'sub']) {
    await fs.mkdir(path.join(s.repo, dir))
    await fs.writeFile(path.join(s.repo, dir, 'x.txt'), 'x\n')
  }
  s.raw(s.repo, 'add', '-A')
  s.raw(s.repo, 'commit', '-q', '-m', 'folders')
  s.raw(s.repo, 'sparse-checkout', 'set', '--cone', '--sparse-index', 'sub')
  const kept = s.raw(s.repo, 'ls-files', '--sparse', '-s').split('\n').filter((line) => line.startsWith('040000')).map((line) => line.split('\t')[1])
  assert.deepEqual(kept, [`${folder}/`, 'other/'])
  const status = ['status', '--porcelain']
  assert.deepEqual(await s.at.run(status), { code: 0, stdout: '', stderr: '' })
  await rename(s.inGit('index'), `${folder}/`, `${name}/`)
  await assert.rejects(s.at.run(status), refused(/one of the names in it is not that of a file in the folder: \.\.\/outside\/\./))

  await rename(s.inGit('index'), `${name}/`, `${folder}/`)
  // Its own name counts as that of a folder.
  if (process.platform === 'win32') {
    const gbk = Buffer.concat([Buffer.from(folder.slice(2)), Buffer.from([0xb9, 0xfd]), Buffer.from('/')])
    await rename(s.inGit('index'), `${folder}/`, gbk)
    await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/the name of a folder in it is not in UTF-8: A+/))
    await rename(s.inGit('index'), gbk, `${folder}/`)
    assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  }

  // Before 2.35, git does not know the word for it.
  const old = s.anew()
  const start = old['startNowhere'].bind(old)
  old['startNowhere'] = async (program, args, ...rest) => (args.includes('--sparse') ? { code: 129, stdout: '', stderr: "error: unknown option `sparse'" } : start(program, args, ...rest))
  await assert.rejects(old.at(s.repo, s.repo).run(status), refused(/this version of git is too old/))
  assert.equal((await s.at.run(status)).code, 0)
})

test('folders that come with a command are looked at before it, whatever an index tells of', withGit, async (t) => {
  const s = await scratch(t)
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  const net = path.join(s.repo, 'net')
  const said = (at: string) => (err: unknown): boolean => {
    refused(/^Git was not run: the way to .* goes through a link to another computer, or through one that leads where it cannot be told/)(err)
    assert.ok((err as Error).message.includes(`the way to ${at} goes`), (err as Error).message)
    return true
  }
  const folders = ['net', 'net/in', 'none']
  // For what looks at files, for what looks at none, and for what changes something.
  const status = ['status', '--porcelain', '--untracked-files=no']
  for (const [args, opts] of [[status, {}], [['rev-parse', 'HEAD'], {}], [['diff', '--name-only', 'HEAD', 'HEAD'], { apart: true }]] as [string[], RunOptions][]) {
    const at = s.git.at(s.repo, s.repo)
    assert.equal((await at.run(args, { ...opts, folders })).code, 0, args[0])
    await fs.symlink(round, net, 'junction')
    await assert.rejects(at.run(args, { ...opts, folders }), said(net), args[0])
    // They are only for the one that they come with.
    assert.equal((await at.run(args, opts)).code, 0, args[0])
    assert.equal((await at.run(args, { ...opts, folders: ['none'] })).code, 0, args[0])
    await fs.unlink(net)
    assert.equal((await at.run(args, { ...opts, folders })).code, 0, args[0])
  }
  await fs.symlink(round, net, 'junction')
  await assert.rejects(s.at.run(['update-ref', 'refs/heads/new', 'HEAD'], { folders }), said(net))
  await assert.rejects(fs.stat(s.inGit('refs', 'heads', 'new')), { code: 'ENOENT' })
  // A link that stays on this computer is let be, and what lies behind it is looked at.
  await fs.unlink(net)
  const here = path.join(s.root, 'here')
  await fs.mkdir(here)
  await fs.symlink(here, net, 'junction')
  assert.equal((await s.at.run(status, { folders })).code, 0)
  await fs.symlink(round, path.join(here, 'in'), 'junction')
  await assert.rejects(s.at.run(status, { folders }), said(path.join(net, 'in')))
  await fs.unlink(path.join(here, 'in'))
  // The look at .git comes after it, right before the command.
  const lstat = fs.lstat as unknown as (...args: unknown[]) => Promise<unknown>
  let planted = false
  t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (args[0] === net && !planted) {
      planted = true
      await s.set(HOOK(s.planted))
    }
    return lstat.apply(fs, args)
  })
  await assert.rejects(s.at.run(['update-ref', 'refs/heads/new', 'HEAD'], { folders }), refused(/hook\.x\.command/))
  assert.equal(planted, true)
  assert.equal(await s.ran(), false)
})

test('git looks at no files where it cannot be told where one of their folders leads, be it a module', withGit, async (t) => {
  const s = await scratch(t)
  for (const folder of ['sub/deep', 'mods/lib']) await fs.mkdir(path.join(s.repo, folder), { recursive: true })
  await fs.writeFile(path.join(s.repo, 'sub', 'deep', 'c.txt'), 'c\n')
  s.raw(s.repo, 'add', 'sub')
  s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `160000,${s.raw(s.repo, 'rev-parse', 'HEAD').trim()},mods/lib`)
  s.raw(s.repo, 'commit', '-q', '-m', 'folders')
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  await fs.writeFile(s.inGit('info', 'exclude'), '/.starbench/\n')
  const status = ['status', '--porcelain', '--ignore-submodules=all']
  // Two links that lead to each other.
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  const at = (cwd: string): GitAt => s.git.at(s.repo, cwd)
  for (const cwd of [s.repo, tree]) assert.deepEqual(await at(cwd).run(status), { code: 0, stdout: '', stderr: '' })
  const said = refused(/^Git was not run: the way to .* goes through a link to another computer, or through one that leads where it cannot be told/)

  for (const cwd of [s.repo, tree]) {
    const other = cwd === tree ? s.repo : tree
    for (const name of ['sub', 'sub/deep', 'mods', 'mods/lib']) {
      const folder = path.join(cwd, ...name.split('/'))
      const away = path.join(s.root, 'away')
      await fs.rename(folder, away)
      await fs.symlink(round, folder, 'junction')
      const now = at(cwd)
      await assert.rejects(now.run(status), (err: unknown) => said(err) && (err as Error).message.includes(`the way to ${folder} goes`), name)
      // What looks at no files is run, and so is git where the link is not.
      assert.equal((await now.run(['rev-parse', 'HEAD'])).code, 0, name)
      assert.equal((await now.run(['diff', '--name-only', 'HEAD~1', 'HEAD'], { apart: true })).code, 0, name)
      assert.equal((await at(other).run(status)).code, 0, name)
      // It is found again, and gone once the folder is back: for the same piece of work as well.
      await assert.rejects(now.run(status), said, name)
      await fs.rm(folder)
      await fs.rename(away, folder)
      assert.equal((await now.run(status)).stdout, '', name)
    }
  }
  // Those count that the index of the folder itself tells of files in, and no others.
  for (const [cwd, other, name] of [[s.repo, tree, 'here'], [tree, s.repo, 'there']]) {
    const [folder, beside] = [path.join(cwd, name), path.join(other, name)]
    await fs.mkdir(folder)
    await fs.writeFile(path.join(folder, 'x.txt'), 'x\n')
    s.raw(cwd, 'add', name)
    await fs.symlink(round, beside, 'junction')
    for (const one of [cwd, other]) assert.equal((await at(one).run(status)).code, 0, name)
    await fs.rm(folder, { recursive: true })
    await fs.symlink(round, folder, 'junction')
    await assert.rejects(at(cwd).run(status), said, name)
    assert.equal((await at(other).run(status)).code, 0, name)
    for (const link of [folder, beside]) await fs.rm(link)
  }
  // One that leads to another folder on this computer is none of that.
  await fs.rename(path.join(s.repo, 'sub'), path.join(s.root, 'shared'))
  await fs.symlink(path.join(s.root, 'shared'), path.join(s.repo, 'sub'), 'junction')
  assert.equal((await at(s.repo).run(status)).code, 0)
})

test('git looks at no files where an index has a folder in it of which nobody can tell which one that is', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const [blob, commit] = ['HEAD:a.txt', 'HEAD'].map((what) => s.raw(s.repo, 'rev-parse', what).trim())
  const status = ['status', '--porcelain', '--untracked-files=no', '--ignore-submodules=all']
  const indexes: Record<string, string> = { [s.repo]: s.inGit('index'), [tree]: s.inGit('worktrees', 'one', 'index') }
  const put = (cwd: string, mode: string, id: string, ...parts: (string | number[])[]): void =>
    s.feed(cwd, Buffer.concat([`${mode} ${id}\t`, ...parts, '\0'].map((part) => (typeof part === 'string' ? Buffer.from(part) : Buffer.from(part)))), 'update-index', '-z', '--add', '--index-info')

  // GBK, a byte that begins nothing, and half a character.
  for (const odd of [[0xb9, 0xfd], [0x64, 0x81], [0x64, 0xed, 0xa0, 0x80]]) {
    for (const cwd of [s.repo, tree]) {
      const other = cwd === tree ? s.repo : tree
      const before = await fs.readFile(indexes[cwd])
      const places: Record<string, () => void> = {
        'at the top': () => put(cwd, '100644', blob, odd, '/x.txt'),
        'further in': () => put(cwd, '100644', blob, 'sub/', odd, '/deep/x.txt'),
        'a module': () => put(cwd, '160000', commit, odd),
        'a module further in': () => put(cwd, '160000', commit, 'sub/', odd)
      }
      for (const [place, change] of Object.entries(places)) {
        const what = `${Buffer.from(odd).toString('hex')} ${place}`
        change()
        const said = refused(/^Git was not run: .*index is an index, .* the name of a folder in it is not in UTF-8: .*\ufffd/)
        const now = s.git.at(s.repo, cwd)
        await assert.rejects(now.run(status), (err: unknown) => said(err) && (err as Error).message.includes(`${indexes[cwd]} is an index`), what)
        // For what is in the index, git can look for a folder as well, and a worktree would be just like this.
        await assert.rejects(now.run(['rev-parse', ':a.txt']), said, what)
        await assert.rejects(now.run(['worktree', 'add', '--detach', path.join(s.root, 'none')]), said, what)
        assert.equal((await now.run(['rev-parse', 'HEAD'])).code, 0, what)
        assert.equal((await now.run(['worktree', 'list'])).code, 0, what)
        assert.equal((await s.git.at(s.repo, other).run(status)).code, 0, what)
        await fs.writeFile(indexes[cwd], before)
        assert.equal((await now.run(status)).code, 0, what)
      }
      // It is the same to git and to what looks at it where only the file is called that, and where
      // what is told in its place is what the folder is called.
      put(cwd, '100644', blob, odd, '.txt')
      put(cwd, '100644', blob, 'sub/', odd)
      put(cwd, '100644', blob, '名字/', odd)
      put(cwd, '100644', blob, `${String.fromCharCode(0xfffd)}/x.txt`)
      assert.equal((await s.git.at(s.repo, cwd).run(status)).code, 0)
      await fs.writeFile(indexes[cwd], before)
    }
  }

  // Such a folder is looked at by its name, as any other.
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  for (const name of ['été', String.fromCharCode(0xfffd)]) {
    put(s.repo, '100644', blob, `${name}/x.txt`)
    await fs.symlink(round, path.join(s.repo, name), 'junction')
    await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/goes through a link to another computer, or through one that leads where it cannot be told/))
    await fs.rm(path.join(s.repo, name))
    assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  }
})

test('an index is looked through without a look at what it tells of', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  // Something on this computer that has such a name, and tells of each look at it.
  const { place: pipe, looked } = await listen(t)
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }
  /** Git left to itself, while the pipe is answered: how often that was. */
  const alone = async (...args: string[]): Promise<number> => {
    await looked()
    await new Promise((resolve) => execFile(program!, args, { cwd: s.repo, env: gitEnv(process.env, own), windowsHide: true }, resolve))
    return looked()
  }
  const standIn = 'A'.repeat(pipe.length)
  const status = ['status', '--porcelain=v1', '-z', '--untracked-files=no']
  s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `100644,${s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()},${standIn}`)
  const before = await fs.readFile(s.inGit('index'))
  await rename(s.inGit('index'), standIn, pipe)
  assert.ok((await alone(...status)) > 0)
  const said = refused(/one of the names in it is not that of a file in the folder: .*starbench-test-/)
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), said)
  assert.equal(await looked(), 0)

  // Git looks at some of them as it reads an index, where only some folders are checked out: also to list them.
  await fs.writeFile(s.inGit('index'), before)
  s.raw(s.repo, 'update-index', '--skip-worktree', standIn)
  await rename(s.inGit('index'), standIn, pipe)
  await s.set('[core]\n\tsparseCheckout = true\n')
  assert.ok((await alone('ls-files', '-z')) > 0)
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), said)
  assert.equal(await looked(), 0)
})

test('indexes of every kind that git makes are fine, and are looked through once for as long as they stay', withGit, async (t) => {
  const s = await scratch(t)
  for (const name of ['with blank.txt', '名字.txt', '.hidden', 'a..b', 'sub/deep/c.txt', 'other/d.txt', 'other/.gitignore']) {
    await fs.mkdir(path.dirname(path.join(s.repo, name)), { recursive: true })
    await fs.writeFile(path.join(s.repo, name), 'x\n')
  }
  s.raw(s.repo, 'add', '-A')
  s.raw(s.repo, 'commit', '-q', '-m', 'more')
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const listed: (string | undefined)[] = []
  const start = s.git['startNowhere'].bind(s.git)
  s.git['startNowhere'] = async (program, args, opts, folder) => {
    if (args.includes('ls-files')) listed.push(folder)
    return start(program, args, opts, folder)
  }
  const status = async (cwd: string): Promise<string[]> => {
    listed.length = 0
    const { code, stdout } = await s.git.at(s.repo, cwd).run(['status', '--porcelain', '--', 'a.txt', 'sub'])
    assert.deepEqual([code, stdout], [0, ''])
    return [...new Set(listed.map((folder) => path.basename(folder ?? '')))].sort()
  }
  // Only the one that git reads.
  assert.deepEqual(await status(s.repo), ['.git'])
  assert.deepEqual(await status(tree), ['one'])
  for (const cwd of [s.repo, tree]) assert.deepEqual(await status(cwd), [])
  const kinds: [string, ...string[]][] = [
    ['a newer form', 'update-index', '--index-version', '4'],
    ['in two parts', 'update-index', '--split-index'],
    ['in one again', 'update-index', '--no-split-index'],
    ['with what is not known to git', 'update-index', '--force-untracked-cache'],
    ['for some folders', 'sparse-checkout', 'set', '--cone', 'sub'],
    ['and the others kept as one', 'sparse-checkout', 'set', '--cone', '--sparse-index', 'sub']
  ]
  for (const [what, ...args] of kinds) {
    s.raw(tree, ...args)
    assert.deepEqual(await status(tree), ['one'], what)
    assert.deepEqual(await status(s.repo), [], what)
    assert.equal((await s.git.at(s.repo, tree).run(['ls-files', '-z'])).code, 0, what)
  }
  // So it is with a new commit, and with a program that is another one by then.
  await fs.writeFile(path.join(s.repo, 'a.txt'), 'changed\n')
  const at = s.git.at(s.repo, s.repo)
  assert.equal((await at.run(['commit', '-q', '-am', 'changed'])).code, 0)
  assert.deepEqual(await status(s.repo), ['.git'])
  const real = fs.stat as unknown as (...args: unknown[]) => Promise<object>
  const updated = t.mock.method(fs, 'stat', async (...args: unknown[]) => (String(args[0]) === program ? Object.assign(await real.apply(fs, args), { mtimeMs: 1 }) : real.apply(fs, args)))
  if (process.platform === 'win32') for (const [cwd, name] of [[s.repo, '.git'], [tree, 'one']]) assert.deepEqual(await status(cwd), [name])
  updated.mock.restore()
})

test('what looks at no files reads no index, and is run whatever is in one', withGit, async (t) => {
  const s = await scratch(t)
  await fs.writeFile(path.join(s.repo, 'a.txt'), 'BBB\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'second')
  const [one, two] = ['one', 'two'].map((name) => path.join(s.repo, '.starbench', 'worktrees', name))
  for (const tree of [one, two]) s.raw(s.repo, 'worktree', 'add', '-q', '-b', path.basename(tree), tree)
  s.raw(s.repo, 'worktree', 'lock', two)
  s.raw(s.repo, 'branch', 'spare')
  const ofTwo = s.inGit('worktrees', 'two', 'index')
  const before = await fs.readFile(ofTwo)
  for (const index of [s.inGit('index'), s.inGit('worktrees', 'one', 'index'), ofTwo]) await fs.writeFile(index, 'no index')

  // All of these, as the app runs them (worktrees.ts). Git would say that it cannot read the index.
  const plain = ['--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all']
  const commands: [args: string[], opts?: RunOptions][] = [
    [['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']],
    [['rev-parse', '--git-path', 'index']],
    [['show-ref', '--verify', '--quiet', 'refs/heads/main']],
    [['symbolic-ref', '--quiet', '--short', 'HEAD']],
    [['rev-list', '--left-right', '--count', 'HEAD~1...HEAD']],
    [['rev-list', '--count', 'HEAD~1..HEAD', '--']],
    [['merge-base', '--is-ancestor', 'HEAD~1', 'HEAD']],
    [['log', '--no-merges', '--no-show-signature', '--format=%h %s', '-n5', 'HEAD~1..HEAD', '--', ':(literal)a.txt']],
    [['config', '--get', 'user.name']],
    [['diff', '--name-status', '-z', ...plain, 'HEAD~1', 'HEAD'], { apart: true }],
    [['diff', '--name-status', '-z', ...plain, 'HEAD~1...HEAD'], { apart: true }],
    [['worktree', 'list', '--porcelain']]
  ]
  for (const cwd of [s.repo, one]) {
    const at = s.git.at(s.repo, cwd)
    for (const [args, opts] of commands) {
      const { code, stdout, stderr } = await at.run(args, opts)
      assert.deepEqual([code, stderr], [0, ''], args.join(' '))
      if (args[0] === 'diff') assert.equal(stdout, 'M\0a.txt\0')
    }
    await assert.rejects(at.run(['status']), refused(/index is an index, .* git cannot read it/))
  }
  const main = s.git.at(s.repo, s.repo)
  for (const args of [['branch', '-D', 'spare'], ['worktree', 'unlock', two]]) assert.equal((await main.run(args)).code, 0, args.join(' '))
  await assert.rejects(main.run(['worktree', 'remove', two]), refused(/two.index is an index, .* git cannot read it/))
  await fs.writeFile(ofTwo, before)
  assert.equal((await main.run(['worktree', 'remove', two])).code, 0)
  assert.equal(await exists(two), false)
  // What is not there has no index, and git says so itself.
  assert.notEqual((await main.run(['worktree', 'remove', two])).code, 0)
})

test('the index of a worktree is the one that git goes by, whatever Windows knows its record as', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  await fs.mkdir(path.join(s.repo, 'sub'))
  await fs.writeFile(path.join(s.repo, 'sub', 'x.txt'), 'x\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'sub')
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'a-rather-long-name')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const short = s.inGit('worktrees', 'A-RATH~1')
  if (!(await exists(short))) return t.skip('this drive keeps no short names')
  await fs.rm(path.join(tree, '.git'))
  await fs.writeFile(path.join(tree, '.git'), `gitdir: ${forShell(short)}\n`)
  const status = ['status', '--porcelain', '--untracked-files=no']
  assert.deepEqual(await s.git.at(s.repo, tree).run(status), { code: 0, stdout: '', stderr: '' })

  const index = s.inGit('worktrees', 'a-rather-long-name', 'index')
  const before = await fs.readFile(index)
  await rename(index, 'sub/x.txt', '../xx.txt')
  await assert.rejects(s.git.at(s.repo, tree).run(status), refused(/one of the names in it is not that of a file in the folder: \.\.\/xx\.txt/))
  await fs.writeFile(index, before)
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  await fs.rename(path.join(tree, 'sub'), path.join(s.root, 'away'))
  await fs.symlink(round, path.join(tree, 'sub'), 'junction')
  await assert.rejects(s.git.at(s.repo, tree).run(status), refused(/goes through a link to another computer, or through one that leads where it cannot be told/))
  await fs.rm(path.join(tree, 'sub'))
  await fs.rename(path.join(s.root, 'away'), path.join(tree, 'sub'))

  // Git writes out the whole name. Where that ends with a dot, it is another one to Windows.
  const records = s.inGit('worktrees')
  await fs.cp(path.join(records, 'a-rather-long-name'), path.join(s.root, 'kept'), { recursive: true })
  for (const name of ['one.', 'one ']) {
    await fs.mkdir(path.join(records, name))
    for (const file of ['HEAD', 'commondir', 'gitdir', 'index']) await fs.copyFile(path.join(s.root, 'kept', file), path.join(records, name, file))
    const { ino } = await fs.lstat(path.join(records, name), { bigint: true })
    assert.equal((await fs.lstat(path.join(records, 'ONE~1'), { bigint: true })).ino, ino)
    await fs.writeFile(path.join(tree, '.git'), `gitdir: ${forShell(path.join(records, 'ONE~1'))}\n`)
    assert.equal(await isWorktreeOf(s.repo, tree), false, JSON.stringify(name))
    await assert.rejects(s.git.at(s.repo, tree).run(status), refused(/This folder is no worktree of this repository/), JSON.stringify(name))
    await fs.rm(path.join(records, name), { recursive: true })
  }
  await fs.writeFile(path.join(tree, '.git'), `gitdir: ${forShell(short)}\n`)
  assert.deepEqual(await s.git.at(s.repo, tree).run(status), { code: 0, stdout: '', stderr: '' })

  // So it is with where a record says that its worktree lies.
  const holder = path.join(s.root, 'docs.')
  await fs.mkdir(path.join(holder, 'theirs'), { recursive: true })
  await fs.writeFile(path.join(holder, 'theirs', '.git'), 'x')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'theirs', path.join(s.root, 'theirs'))
  const place = s.inGit('worktrees', 'theirs', 'gitdir')
  for (const [named, fine] of [[path.join(s.root, 'DOCS~1', 'theirs', '.git'), false], [path.join(s.root, 'DOCS~1', 'gone', 'x', '.git'), false], [path.join(s.root, 'theirs', '.git'), true]] as const) {
    await fs.writeFile(place, `${forShell(named)}\n`)
    const run = s.git.at(s.repo, s.repo).run(['worktree', 'list'])
    if (fine) assert.equal((await run).code, 0)
    else await assert.rejects(run, refused(/the way to one of the worktrees of this repository/), named)
  }
})

test('an index that is another one right after each time that it was looked through is looked at for a while, and then told as that', withGit, async (t) => {
  const s = await scratch(t)
  const clock = stoppedClock(t)
  let stamp = 0
  /** Has the index be another one right after git has listed it, so many times, and tells of each time that it did. */
  const turning = (git: Git, times: number, then: (listed: number) => void): { listed: number } => {
    const seen = { listed: 0 }
    const start = git['startNowhere'].bind(git)
    git['startNowhere'] = async (program, args, ...rest) => {
      const result = await start(program, args, ...rest)
      if (!args.includes('ls-files')) return result
      if (seen.listed++ < times) await fs.utimes(s.inGit('index'), 1e9, 1e9 + ++stamp)
      then(seen.listed)
      return result
    }
    return seen
  }
  const status = (git: Git, signal?: AbortSignal): Promise<GitResult> => git.at(s.repo, s.repo).run(['status'], { signal })
  // It takes longer than a few looks, and stays as it is then. That is waited for up to ten seconds.
  const some = turning(s.git, 15, () => clock.pass(600))
  assert.equal((await status(s.git)).code, 0)
  assert.equal(some.listed, 16)

  // A few times at least, however short the while is. What looks at no files does not hang on it.
  const hasty = s.anew({ patienceMs: 0 })
  const all = turning(hasty, Infinity, () => clock.pass(100))
  await assert.rejects(status(hasty), refused(/^Git was not run: what is in .*\.git kept changing/))
  assert.equal(all.listed, 5)
  assert.equal((await hasty.at(s.repo, s.repo).run(['rev-parse', 'HEAD'])).code, 0)

  // Once it was waited for in vain, it is not waited for as long again, until some time has passed.
  const once = s.anew({ patienceMs: 1500 })
  const each = turning(once, Infinity, () => clock.pass(100))
  const listed: number[] = []
  for (const later of [0, 0, 1499, 1500]) {
    clock.pass(later)
    const before = each.listed
    await assert.rejects(status(once), refused(/kept changing/))
    listed.push(each.listed - before)
  }
  // Five of a few looks, and then four of each: one, and three to catch up with it.
  assert.deepEqual(listed, [17, 5, 5, 17])

  // It ends as soon as it is stopped.
  const stop = new AbortController()
  const other = s.anew()
  const until = turning(other, Infinity, (listed) => {
    clock.pass(500)
    if (listed === 8) stop.abort()
  })
  await assert.rejects(status(other, stop.signal), /Cancelled/)
  assert.equal(until.listed, 8)
})

test('an index that changes as often as the settings is caught up with, and never gone by unseen', withGit, async (t) => {
  const s = await scratch(t)
  const clock = stoppedClock(t)
  await fs.mkdir(path.join(s.repo, 'sub'))
  await fs.writeFile(path.join(s.repo, 'sub', 'x.txt'), 'x\n')
  s.raw(s.repo, 'add', '.')
  const index = s.inGit('index')
  const text = await fs.readFile(s.inGit('config'), 'utf8')
  const changes = changing(t, s.inGit('config'), Infinity, (read) => `${text}[gitflow "qa"]\n\tcounter = ${read}\n`)
  let stamp = 0
  const seen = { listed: 0, then: async (): Promise<unknown> => null }
  const start = s.git['startNowhere'].bind(s.git)
  s.git['startNowhere'] = async (program, args, ...rest) => {
    // It is another one by the time that git has read the settings.
    if (args.includes('--file')) await fs.utimes(index, 1e9, 1e9 + ++stamp)
    const result = await start(program, args, ...rest)
    if (args.includes('ls-files')) {
      seen.listed++
      clock.pass(250)
      await seen.then()
    }
    return result
  }
  const status = ['status', '--porcelain', '--untracked-files=no']
  const at = s.git.at(s.repo, s.repo)
  assert.equal((await at.run(status)).stdout, 'A  sub/x.txt\n')
  // Five times for nothing, as often as anything is looked at again. Then once more for nothing and
  // once for itself each, before its folders are looked at and before the command.
  const hasty = seen.listed
  assert.equal(hasty, 9)
  // It is not caught up with where it is another one right after it was looked through as well.
  seen.then = async () => fs.utimes(index, 1e9, 1e9 + ++stamp)
  s.git['opts'].patienceMs = 4000
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/kept changing/))
  s.git['opts'].patienceMs = undefined
  // It is tried for as long as anything is waited for, and not given up before that.
  assert.equal(seen.listed - hasty, 17)
  // And what it comes to be then is looked through, too.
  const other = s.git.at(s.repo, s.repo)
  const [before, from] = [await fs.readFile(index), seen.listed]
  seen.then = async () => (seen.listed === from + 7 ? rename(index, 'sub/x.txt', '../xx.txt') : null)
  s.git['restless'].clear()
  await assert.rejects(other.run(status), refused(/one of the names in it is not that of a file in the folder: \.\.\/xx\.txt/))
  assert.equal(seen.listed, from + 8)
  await fs.writeFile(index, before)
  changes.end()
})

test('all of .git but its settings is looked at again as an index is caught up with', withGit, async (t) => {
  const changes: Record<string, [act: (s: Scratch, tree: string) => Promise<unknown>, said: RegExp]> = {
    commondir: [(s) => fs.writeFile(s.inGit('commondir'), '../elsewhere\n'), /commondir would have git use/],
    'a repository to borrow from': [(s) => fs.writeFile(s.inGit('objects', 'info', 'alternates'), '/elsewhere\n'), /kept in another one/],
    'a link': [(s) => fs.symlink(s.root, s.inGit('sequencer'), 'junction'), /sequencer is a link/],
    'a list of parts': [(s) => fs.mkdir(s.inGit('objects', 'info', 'commit-graphs'), { recursive: true }).then(() => fs.writeFile(s.inGit('objects', 'info', 'commit-graphs', 'commit-graph-chain'), '../x\n')), /commit-graph-chain would have git read/],
    'another record': [(s) => fs.writeFile(s.inGit('worktrees', 'two', 'commondir'), '../elsewhere\n'), /does not belong to this repository/],
    'the .git file': [(_s, tree) => fs.rm(path.join(tree, '.git')).then(() => fs.writeFile(path.join(tree, '.git'), 'gitdir: /elsewhere\n')), /This folder is no worktree of this repository/]
  }
  const clock = stoppedClock(t)
  for (const [what, [act, said]] of Object.entries(changes)) {
    const s = await scratch(t)
    const [tree, other] = ['one', 'two'].map((name) => path.join(s.repo, '.starbench', 'worktrees', name))
    for (const one of [tree, other]) s.raw(s.repo, 'worktree', 'add', '-q', '-b', path.basename(one), one)
    // The folders that the index tells of were looked at before, so the command comes right after it.
    const at = s.git.at(s.repo, tree)
    assert.equal((await at.run(['status', '--porcelain', '--untracked-files=no'])).code, 0, what)
    const text = await fs.readFile(s.inGit('config'), 'utf8')
    const turning = changing(t, s.inGit('config'), Infinity, (read) => `${text}[gitflow "qa"]\n\tcounter = ${read}\n`)
    let [stamp, listed] = [0, 0]
    const start = s.git['startNowhere'].bind(s.git)
    s.git['startNowhere'] = async (program, args, ...rest) => {
      if (args.includes('--file')) await fs.utimes(s.inGit('worktrees', 'one', 'index'), 1e9, 1e9 + ++stamp)
      const result = await start(program, args, ...rest)
      if (args.includes('ls-files')) clock.pass(250)
      // The seventh is the first one that is caught up with. Git is not started for its settings after that.
      if (args.includes('ls-files') && ++listed === 7) await act(s, tree)
      return result
    }
    await assert.rejects(at.run(['update-ref', 'refs/heads/new', 'HEAD']), refused(said), what)
    assert.equal(listed, 7, what)
    await assert.rejects(fs.stat(s.inGit('refs', 'heads', 'new')), what)
    turning.end()
  }
})

test('an index that git cannot read for a moment is no damaged one, and one that stays so is told as what it is', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const [ofMain, ofTree] = [s.inGit('index'), s.inGit('worktrees', 'one', 'index')]
  const start = s.git['startNowhere'].bind(s.git)
  const git = { fails: 0, says: '', meanwhile: async (): Promise<unknown> => null, asked: 0 }
  s.git['startNowhere'] = async (program, args, ...rest) => {
    if (!args.includes('ls-files')) return start(program, args, ...rest)
    git.asked++
    if (git.fails === 0) return start(program, args, ...rest)
    git.fails--
    await git.meanwhile()
    return { code: 128, stdout: '', stderr: git.says }
  }
  let times = 0
  /** Runs a command after an index has come to be another one, with git not reading it so many times. */
  const run = async (cwd: string, fails: number, says: string, meanwhile: () => Promise<unknown> = async () => null): Promise<number> => {
    const index = cwd === tree ? ofTree : ofMain
    await fs.utimes(index, 1e9, 1e9 + ++times)
    Object.assign(git, { fails, says, meanwhile, asked: 0 })
    return s.git.at(s.repo, cwd).run(['status', '--porcelain', '--untracked-files=no']).then(({ code }) => code)
  }
  const damaged = 'error: bad signature 0x00000000\nfatal: index file corrupt'
  assert.equal(await run(s.repo, 5, damaged), 0)
  assert.equal(git.asked, 6)
  await assert.rejects(run(s.repo, 6, damaged), refused(/index is an index, .* git cannot read it\. It may be damaged\. Move it out of \.git/))
  assert.equal(git.asked, 6)
  // It is not kept in mind, and each one has a look of its own.
  assert.equal((await s.git.at(s.repo, s.repo).run(['status'])).code, 0)
  assert.equal(await run(s.repo, 9, damaged, () => fs.utimes(ofMain, 1e9, 2e9 + ++times)), 0)
  assert.equal(git.asked, 10)
  // One that is gone by then has nothing in it.
  const before = await fs.readFile(ofMain)
  assert.equal(await run(s.repo, 1, damaged, () => fs.rm(ofMain)), 0)
  assert.equal(git.asked, 1)
  await fs.writeFile(ofMain, before)

  // Told as what can pass, and as a record that git does not take for one.
  for (const says of ["fatal: .git/index: index file open failed: Permission denied", "fatal: unable to access '.git/config': Permission denied", 'fatal: .git/index: index file open failed: Device or resource busy']) {
    await assert.rejects(run(s.repo, 6, says), refused(/^Git was not run: .*index cannot be read right now/), says)
  }
  for (const says of ["fatal: not a git repository: 'x'", 'fatal: gitfile does not point to a valid repository: x']) {
    await assert.rejects(run(tree, 6, says), refused(/^Git does not take .*one for a worktree: what git keeps of it in the repository \(.*one\) is not there/), says)
    assert.equal(await run(tree, 5, says), 0, says)
  }
})
