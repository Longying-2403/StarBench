// What git is run with, and when it is not, tried with git itself: the look at `.git` before every
// command, and how git is started. What is looked at of indexes is in test/git-index.test.ts, and
// of settings in test/git-asked.test.ts. The rules are in test/git-settings.test.ts and
// test/git-folder.test.ts, and the work of the app in test/worktrees*.test.ts.

import assert from 'node:assert/strict'
import child_process, { execFile, execFileSync } from 'node:child_process'
import type { ChildProcess, SpawnOptions } from 'node:child_process'
import fs from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { Explained, GitRefused, gitEnv, isWorktreeOf } from '../src/main/git.ts'
import type { GitResult } from '../src/main/git.ts'
import { lookInto } from '../src/main/git-folder.ts'
import { verdictOn } from '../src/main/git-settings.ts'
import { beforeStart, exists, forShell, HOOK, program, refused, rename, repository, runsHooks, scratch, twoSides, withGit } from './git-scratch.ts'
import { dropLink, linkKinds } from './links.ts'
import { listen } from './pipe.ts'
import { windowsHide } from './shared-console.ts'
import { GOES_ON_MS, longProgram, over, runs, until } from './waiting.ts'

test('what lies in .git is looked at before every command, and each goes by what was found for it', withGit, async (t) => {
  const s = await scratch(t)
  const makesBranch = ['update-ref', 'refs/heads/new', 'HEAD']
  const merge = await twoSides(s)
  assert.equal((await s.at.run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  const before = await fs.readFile(s.inGit('config'))

  await s.set(HOOK(s.planted))
  await assert.rejects(s.at.run(makesBranch), refused(/^Git was not run: hook\.x\.command is among the settings of this repository \(.*config\)\. Git runs the program/))
  // Read as well where git is asked for something that changes nothing, and so is what a worktree has.
  await assert.rejects(s.at.run(['rev-parse', 'HEAD']), refused(/hook\.x\.command/))
  await fs.writeFile(s.inGit('config'), before)
  assert.equal((await s.at.run(['rev-parse', '--verify', 'HEAD'])).code, 0)
  await fs.writeFile(s.inGit('config.worktree'), '[core]\n\tunsetenvvars = GIT_CONFIG_PARAMETERS\n')
  await assert.rejects(s.at.run(makesBranch), refused(/core\.unsetenvvars is among the settings of this repository \(.*config\.worktree\)/))
  await fs.rm(s.inGit('config.worktree'))

  await fs.writeFile(s.inGit('commondir'), '../elsewhere\n')
  await assert.rejects(s.at.run(makesBranch), refused(/commondir would have git use the settings and the files of another repository/))
  await fs.rm(s.inGit('commondir'))
  await fs.mkdir(path.join(s.root, 'outside'))
  await fs.symlink(path.join(s.root, 'outside'), s.inGit('sequencer'), 'junction')
  await assert.rejects(s.at.run(makesBranch), refused(/sequencer is a link/))
  await fs.rm(s.inGit('sequencer'))

  // A program that comes to be named while work goes on is set aside for the next command, and a filter refused.
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt merge=late filter=late\n')
  await s.set(`[merge "late"]\n\tdriver = ${s.planted}\n`)
  assert.equal((await s.at.run(merge)).code, 1)
  assert.equal(await s.ran(), false)
  s.raw(s.repo, ...merge)
  assert.equal(await s.ran(), true, 'the planted program is one that git runs when left to itself')
  await s.set(`[filter "late"]\n\tclean = ${s.planted}\n`)
  await assert.rejects(s.at.run(['hash-object', '--path=a.txt', 'a.txt']), refused(/filter\.late\.clean is among the settings .*a filter that the repository brings along/))
  assert.equal(await s.ran(), false)
  s.raw(s.repo, 'hash-object', '--path=a.txt', 'a.txt')
  assert.equal(await s.ran(), true, 'so is the planted filter')
  await assert.rejects(fs.stat(s.inGit('refs', 'heads', 'new')))
})

test('commands at the same time each go by the settings that were found for them', withGit, async (t) => {
  const s = await scratch(t)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  // The settings change over and over. Whatever a command finds, it goes by that, or is refused by what it is.
  const texts = [start, `${start}[filter "one"]\n\tclean = x\n`, `${start}[merge "two"]\n\tdriver = x\n`, `${start}[hook "x"]\n\tcommand = x\n`]
  let over = false
  const changing = (async (): Promise<void> => {
    for (let i = 0; !over; i++) {
      // Put in its place whole, as git does it.
      await fs.writeFile(s.inGit('config.new'), texts[i % texts.length])
      await fs.rename(s.inGit('config.new'), s.inGit('config')).catch(() => {})
    }
  })()
  const outcomes = await Promise.all(Array.from({ length: 24 }, () => s.at.run(['rev-parse', '--verify', 'HEAD']).then((result) => `${result.code}`, (err: unknown) => (err instanceof GitRefused ? 'refused' : String(err)))))
  over = true
  await changing
  for (const outcome of outcomes) assert.match(outcome, /^(?:0|refused)$/)
  await fs.writeFile(s.inGit('config'), start)
  assert.equal((await s.at.run(['rev-parse', '--verify', 'HEAD'])).code, 0)
})

test('a worktree is told by where its .git file leads, and not by a name that Windows takes for another', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const named = await fs.readFile(path.join(tree, '.git'), 'utf8')
  const write = (text: string): Promise<void> => fs.rm(path.join(tree, '.git')).then(() => fs.writeFile(path.join(tree, '.git'), text))
  for (const end of ['/', '/.', '/./']) {
    await write(named.replace('/worktrees/one', `/worktrees/one${end}`))
    assert.equal(s.raw(tree, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'one', end)
    assert.equal(await isWorktreeOf(s.repo, tree), true, end)
  }
  // The record that is looked at has to be the one that git would take for this one.
  for (const end of ['.', ' ', '..', './']) {
    await write(named.replace('/worktrees/one', `/worktrees/one${end}`))
    assert.equal(await isWorktreeOf(s.repo, tree), process.platform !== 'win32', end)
  }
  // Nor is one that goes into a folder and back again, or from wherever git is started. They lead there for Node.
  const back = path.relative(tree, s.inGit()).replaceAll('\\', '/')
  for (const way of [`${forShell(s.repo)}/sub/../.git`, `${back.slice(0, -'.git'.length)}sub/../.git`, ...(process.platform === 'win32' ? [forShell(s.inGit()).replace(':/', ':')] : [])]) {
    await write(`gitdir: ${way}/worktrees/one\n`)
    assert.equal(await isWorktreeOf(s.repo, tree), false, way)
  }
  await write(`gitdir: ${back}/worktrees/one\n`)
  assert.equal(await isWorktreeOf(s.repo, tree), true, back)
  // It has to lead there from where the worktree is as it was opened, and from where it really is.
  await fs.mkdir(path.join(s.root, 'links'))
  await fs.symlink(s.root, path.join(s.root, 'links', 'way'), 'junction')
  const opened = path.join(s.root, 'links', 'way', 'repo')
  const ways: [string, boolean][] = [
    [back, true],
    ['../../../../repo/.git', true],
    ['../../../../../way/repo/.git', false],
    [`../../../../../${path.basename(s.root)}/repo/.git`, false]
  ]
  for (const [way, fine] of ways) {
    await write(`gitdir: ${way}/worktrees/one\n`)
    assert.equal(await isWorktreeOf(opened, path.join(opened, '.starbench', 'worktrees', 'one')), fine, way)
  }
  assert.equal(await isWorktreeOf(s.repo, tree), true, ways[3][0])
  // So it is by way of a link: git would go by another one than the one that is looked at here.
  for (const name of process.platform === 'win32' ? ['way', 'way.', 'way '] : []) {
    const way = path.join(s.root, name)
    await fs.symlink(s.inGit(), way, 'junction')
    await write(`gitdir: ${forShell(way)}/worktrees/one\n`)
    assert.equal(await isWorktreeOf(s.repo, tree), name === 'way', JSON.stringify(name))
    await fs.unlink(way)
  }
  await write(named)
  assert.equal(await isWorktreeOf(s.repo, tree), true)
})

test('a worktree is looked at before every command, its .git file read just as git reads it', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const at = s.git.at(s.repo, tree)
  assert.equal((await at.run(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim(), 'one')
  const file = path.join(tree, '.git')
  const own = await fs.readFile(file, 'utf8')
  const named = own.slice('gitdir: '.length).trim()
  const other = await repository(s.raw, s.root, 'other')
  // Git hides the file on Windows, where a hidden one cannot be written over.
  const write = (text: string): Promise<void> => fs.rm(file).then(() => fs.writeFile(file, text))
  for (const text of ['', named, `gitdir:${named}`, ` gitdir: ${named}`, `\ngitdir: ${named}`, `gitdir: \ngitdir: ${named}`, `gitdir: ${forShell(path.join(other, '.git'))}\ngitdir: ${named}`, `gitdir: ${named}\ngitdir: ${named}`, `gitdir: ${named}\0x`, `gitdir: ${named}${String.fromCharCode(0xfffd)}`, `gitdir: ${forShell(path.join(other, '.git'))}`]) {
    await write(text)
    assert.equal(await isWorktreeOf(s.repo, tree), false, JSON.stringify(text))
    await assert.rejects(at.run(['rev-parse', 'HEAD']), refused(/This folder is no worktree of this repository/), JSON.stringify(text))
  }
  for (const text of [`gitdir: ${named}`, `gitdir: ${named}\r\n\r\n`]) {
    await write(text)
    assert.equal((await at.run(['rev-parse', '--abbrev-ref', 'HEAD'])).stdout.trim(), 'one', JSON.stringify(text))
  }
  // Not even where that is known to be one, and the file goes in that very moment, is the main folder found.
  const late = s.anew()
  beforeStart(late, 'rev-parse --abbrev-ref', () => fs.rm(file))
  await assert.rejects(late.at(s.repo, tree).run(['rev-parse', '--abbrev-ref', 'HEAD']), refused(/^Git does not take .*one for a worktree: what git keeps of it in the repository \(.*\.git.worktrees.one\) is not there/))
})

test('git takes no other repository for the one that was looked at, be it found around it or in the folder itself', withGit, async (t) => {
  const s = await scratch(t)
  // A repository in another one, which nobody allowed.
  const inner = await repository(s.raw, s.repo, 'inner')
  await s.set(HOOK(s.planted))
  const part = refused(/inner.\.git is not there, is no folder, or lacks what makes it a repository/)
  await fs.rename(path.join(inner, '.git', 'objects'), path.join(inner, 'aside'))
  assert.equal(s.raw(inner, 'rev-parse', '--show-toplevel').trim(), forShell(s.repo), 'git left to itself takes the one around it')
  await assert.rejects(s.git.at(inner, inner).run(['update-ref', 'refs/heads/new', 'HEAD']), part)

  // The folder itself is set up as one without files of its own.
  s.raw(s.root, 'clone', '-q', '--bare', inner.replace('inner', ''), path.join(s.root, 'bare'))
  await fs.cp(path.join(s.root, 'bare'), inner, { recursive: true })
  await fs.appendFile(path.join(inner, 'config'), HOOK(s.planted))
  await s.ran()
  s.raw(inner, 'update-ref', 'refs/heads/by-hand', 'HEAD')
  assert.equal(await s.ran(), runsHooks(), 'git left to itself goes by the settings in the folder')
  await assert.rejects(s.git.at(inner, inner).run(['update-ref', 'refs/heads/new', 'HEAD']), part)

  // Where it is whole as it is looked at, and not any more as git starts.
  for (const bare of [true, false]) {
    if (!bare) await fs.rm(path.join(inner, 'HEAD'))
    await fs.rename(path.join(inner, 'aside'), path.join(inner, '.git', 'objects'))
    const git = s.anew()
    beforeStart(git, 'update-ref', () => fs.rename(path.join(inner, '.git', 'objects'), path.join(inner, 'aside')))
    await assert.rejects(git.at(inner, inner).run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/^Git does not take .*inner for a repository of its own/))
  }
  assert.equal(await s.ran(), false)
  for (const repo of [s.repo, inner]) assert.equal(await exists(path.join(repo, 'refs', 'heads', 'new')), false)
  assert.equal(await exists(s.inGit('refs', 'heads', 'new')), false)
})

test('a HEAD is one to the look at .git where it is one to git, and nowhere else', withGit, async (t) => {
  const s = await scratch(t)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const blanks = [' ', '\t', '\n', '\r', '\v', '\f', '\0', String.fromCharCode(0xa0), String.fromCharCode(0x2028), String.fromCharCode(0xfeff)]
  const texts = [
    ...blanks.flatMap((blank) => [`ref:${blank}refs/heads/main`, `${blank}ref: refs/heads/main`, `${blank}${id}`]),
    ...['ref: refs/', 'ref: refs', 'Ref: refs/heads/main', 'ref : refs/heads/main', 'ref: ../refs/x', id, id.toUpperCase(), id.slice(1), `${id}x`, `${id.slice(0, 39)}g`, '0'.repeat(64), ''],
    ...[244, 245, 246, 247, 248].map((count) => `ref:${' '.repeat(count)}refs/heads/main`)
  ]
  const env = { ...gitEnv(process.env), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig'), GIT_CEILING_DIRECTORIES: forShell(s.root) }
  for (const text of texts) {
    await fs.writeFile(s.inGit('HEAD'), text)
    // Only whether it is a repository counts, and not whether there is such a branch.
    const said = await new Promise<string>((resolve) => execFile(program!, ['rev-parse', '--git-dir'], { cwd: s.repo, env, windowsHide: true }, (_err, _out, err) => resolve(err)))
    const taken = !/not a git repository/.test(said)
    const passes = await lookInto(s.repo).then(() => true, () => false)
    assert.equal(passes, taken, JSON.stringify(text))
  }
})

test('git is not told to forget a worktree that it keeps a module of with a link in it, which can be known before', withGit, async (t) => {
  const s = await scratch(t)
  const [tree, outside] = [path.join(s.root, 'mine'), path.join(s.root, 'outside')]
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', tree)
  await fs.rm(tree, { recursive: true })
  await fs.mkdir(path.join(outside, 'sub'), { recursive: true })
  await fs.writeFile(path.join(outside, 'sub', 'theirs.txt'), 'theirs')
  const at = s.inGit('worktrees', 'mine', 'modules', 'lib', 'in')
  await fs.mkdir(path.dirname(at), { recursive: true })
  const run = (args: string[], opts = {}): Promise<unknown> => s.git.at(s.repo, s.repo).run(args, opts)
  for (const [kind, link] of await linkKinds(s.root)) {
    await link(outside, at)
    await run(['worktree', 'list'])
    for (const [args, opts] of [[['worktree', 'list'], { modules: true }], [['worktree', 'remove', tree], {}]] as const) {
      await assert.rejects(run([...args], opts), refused(/^Git was not run: .*mine.modules.lib.in is a link/), `${kind}, ${args.join(' ')}`)
    }
    assert.equal(await fs.readFile(path.join(outside, 'sub', 'theirs.txt'), 'utf8'), 'theirs', kind)
    await dropLink(at)
  }
  assert.deepEqual(await run(['worktree', 'remove', tree]), { code: 0, stdout: '', stderr: '' })
  assert.equal(await exists(s.inGit('worktrees', 'mine')), false)
})

test('a worktree whose record is a repository of its own is not worked in', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const record = s.inGit('worktrees', 'one')
  for (const name of ['objects', 'refs']) await fs.cp(s.inGit(name), path.join(record, name), { recursive: true })
  await fs.writeFile(path.join(record, 'config'), `[core]\n\trepositoryformatversion = 0\n${HOOK(s.planted)}`)
  for (const common of [null, '.', './\n', '']) {
    if (common === null) await fs.rm(path.join(record, 'commondir'))
    else await fs.writeFile(path.join(record, 'commondir'), common)
    for (const cwd of [tree, s.repo]) await assert.rejects(s.git.at(s.repo, cwd).run(['update-ref', 'refs/heads/new', 'HEAD']), refused(/one, where git keeps what it has to know of a worktree, is not complete, or does not belong/))
  }
  assert.equal(await s.ran(), false)
  await fs.rm(path.join(record, 'commondir'))
  s.raw(tree, 'update-ref', 'refs/heads/by-hand', 'HEAD')
  assert.equal(await s.ran(), runsHooks(), 'git left to itself goes by the settings in the record')

  // Without any of these, it is none to git. Git makes `refs` in some records, and never `objects`.
  const away = path.join(s.root, 'away')
  for (const name of ['objects', 'HEAD', 'refs']) {
    await fs.rename(path.join(record, name), away)
    assert.throws(() => s.raw(tree, 'update-ref', 'refs/heads/by-hand', 'HEAD'), /not a git repository|not point to a valid repository/, name)
    const inMain = s.git.at(s.repo, s.repo)
    const made = inMain.run(['update-ref', `refs/heads/without-${name}`, 'HEAD'])
    if (name === 'refs') {
      await assert.rejects(made, refused(/is not complete, or does not belong/))
    } else {
      assert.equal((await made).code, 0, name)
      for (const args of [['worktree', 'list'], ['status'], ['for-each-ref', '--format=%(worktreepath)'], ['rev-parse', 'worktrees/one/HEAD']]) await inMain.run(args)
    }
    await fs.rename(away, path.join(record, name))
  }
  assert.equal(await s.ran(), false)
})

test('a record with anything called objects is a repository of its own to git, and the app does not say where else they are', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const record = s.inGit('worktrees', 'one')
  await fs.rm(path.join(record, 'commondir'))
  await fs.mkdir(path.join(record, 'refs'), { recursive: true })
  await fs.writeFile(path.join(record, 'config'), `[core]\n\trepositoryformatversion = 0\n\tfsmonitor = ${s.planted}\n`)
  /** Whether git left to itself runs what the record names. */
  const runsIt = async (env: Record<string, string> = {}): Promise<boolean> => {
    const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }
    try {
      execFileSync(program!, ['status'], { cwd: tree, env: gitEnv(process.env, { ...own, ...env }), windowsHide, stdio: 'ignore' })
    } catch {
      // It can end badly, as nothing else is there.
    }
    return s.ran()
  }
  assert.equal(await runsIt(), false)
  for (const name of process.platform === 'win32' ? ['objects', 'OBJECTS'] : ['objects']) {
    await fs.writeFile(path.join(record, name), '', { mode: 0o755 })
    assert.equal(await runsIt(), true, name)
    for (const cwd of [tree, s.repo]) await assert.rejects(s.git.at(s.repo, cwd).run(['status']), refused(/is not complete, or does not belong/), name)
    await fs.rm(path.join(record, name))
  }
  // Where somebody sets this for another git, that is not passed on.
  const elsewhere = { GIT_OBJECT_DIRECTORY: s.inGit('objects') }
  assert.equal(await runsIt(elsewhere), true)
  const git = s.anew({ env: { ...process.env, ...elsewhere } })
  await assert.rejects(git.at(s.repo, tree).run(['status']), refused(/does not take .*one.* for a worktree/))
  assert.equal((await git.at(s.repo, s.repo).run(['status'])).code, 0)
  assert.equal(await s.ran(), false)
})

test('git reads refs in a record that is no repository to it, and is not run where that leads elsewhere', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const { place, looked } = await listen(t)
  const leads: Record<string, [at: string[], said: RegExp]> = {
    'the refs of all in one file': [['packed-refs'], /the way to .*one.packed-refs goes through a link to another computer/],
    'its branch': [['refs', 'heads', 'one'], /the way to .*one.refs.heads.one goes through a link to another computer/],
    'what it is at': [['HEAD'], /the way to .*one.HEAD goes through a link to another computer/],
    'its tables': [['reftable', 'tables.list'], /tables\.list/]
  }
  for (const [what, [names, said]] of Object.entries(leads)) {
    const s = await scratch(t)
    const inTable = what === 'its tables'
    try {
      if (inTable) s.raw(s.repo, 'refs', 'migrate', '--ref-format=reftable')
    } catch {
      // Not every git can keep them in a table.
      continue
    }
    s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', path.join(s.root, 'one'))
    const record = s.inGit('worktrees', 'one')
    const at = path.join(record, ...names)
    const link = inTable ? path.join(s.root, 'elsewhere') : at
    await fs.rm(path.join(record, 'commondir'))
    await fs.mkdir(path.dirname(link), { recursive: true })
    await fs.rm(link, { force: true })
    // Windows does not let everybody make one.
    if (!(await fs.symlink(place, link, 'file').then(() => true, () => false))) return
    if (inTable) await fs.writeFile(at, `${forShell(path.relative(path.dirname(at), link))}\n`)
    // The pipe has to be answered meanwhile. It can end badly for what it finds there.
    const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }
    await over(new Promise((resolve) => execFile(program!, ['worktree', 'list'], { cwd: s.repo, env: gitEnv(process.env, own), windowsHide }, resolve)))
    assert.ok((await looked()) > 0, `git left to itself goes by ${what}`)
    await assert.rejects(s.at.run(['worktree', 'list']), refused(said), what)
    assert.equal(await looked(), 0, what)
  }
})

test('git is not run where it keeps the place of a worktree by a name that Windows takes for another', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  const elsewhere = path.join(s.root, 'elsewhere')
  await fs.mkdir(elsewhere)
  s.raw(s.repo, 'worktree', 'add', '-q', path.join(elsewhere, 'tree'))
  await fs.symlink(elsewhere, path.join(s.root, 'linked'), 'junction')
  const status = (name: string): Promise<unknown> => fs.writeFile(s.inGit('worktrees', 'tree', 'gitdir'), `${forShell(path.join(s.root, name))}/.git\n`).then(() => s.git.at(s.repo, s.repo).run(['status']))
  const found = (): boolean => !s.raw(s.repo, 'worktree', 'list', '--porcelain').includes('prunable')
  // A link that stays on this computer is gone by, and nothing has to be there.
  for (const [name, there] of [['linked/tree', true], ['none/tree', false]] as const) {
    await status(name)
    assert.equal(found(), there, name)
  }
  // Nor is it run where a link on the way cannot be followed to its end, however the way is written.
  await fs.symlink(path.join(s.root, 'about'), path.join(s.root, 'round'), 'junction')
  await fs.symlink(path.join(s.root, 'round'), path.join(s.root, 'about'), 'junction')
  for (const name of ['round/tree', 'elsewhere/../round/tree', 'elsewhere/tree/.git/../../../round/tree', 'elsewhere\\tree\\..\\..\\round\\tree', 'none\\..\\round']) {
    await assert.rejects(status(name), refused(/the way to one of the worktrees of this repository \(.*round/), name)
  }
  // Git goes by way of the link, where Node finds nothing to look at.
  for (const name of ['linked./tree', 'linked/tree.']) {
    await assert.rejects(status(name), refused(/the way to one of the worktrees of this repository \(.*linked/), name)
    assert.equal(found(), true, name)
    await assert.rejects(fs.lstat(path.join(s.root, name, '.git')), { code: 'ENOENT' }, name)
  }
})

test('git is not run where a record says that a worktree lies on another computer, and nothing is looked for there', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.root, 'mine')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', tree)
  const record = s.inGit('worktrees', 'mine')
  const file = path.join(record, 'gitdir')
  const was = await fs.readFile(file, 'utf8')
  const status = ['status', '--porcelain']
  assert.equal((await s.at.run(status)).code, 0)
  for (const place of ['//localhost/starbench-no-such-share/one', '\\\\localhost\\starbench-no-such-share\\one', '//?/UNC/localhost/starbench-no-such-share/one', '//./pipe/starbench-none', '//?/GLOBALROOT/one']) {
    await fs.writeFile(file, `${place}/.git\n`)
    const asked = t.mock.method(fs, 'lstat')
    await assert.rejects(s.git.at(s.repo, s.repo).run(status), (err: unknown) => {
      refused(/^Git was not run: a record of a worktree of this repository \(.*\) says that the worktree is on another computer, or it cannot be told where it is: /)(err)
      assert.ok((err as Error).message.includes(`(${record}) says`), (err as Error).message)
      assert.ok((err as Error).message.includes(`where it is: ${path.resolve(place)}. Git looks`), (err as Error).message)
      return true
    }, place)
    for (const call of asked.mock.calls) assert.doesNotMatch(String(call.arguments[0]), /localhost|starbench-none|GLOBALROOT/)
    asked.mock.restore()
  }
  // Node finds a place on this computer by each of these, and git may go to another one.
  const { root } = path.parse(s.repo)
  for (const text of ['//localhost', '///localhost/starbench-no-such-share/one/.git', '/??/UNC/localhost/starbench-no-such-share/one/.git', `${root.slice(0, 2)}one/.git`, '../../../sub/../one/.git', `${forShell(s.repo)}/sub/../one/.git`]) {
    await fs.writeFile(file, `${text}\n`)
    const asked = t.mock.method(fs, 'lstat')
    await assert.rejects(s.git.at(s.repo, s.repo).run(status), (err: unknown) => {
      refused(/says that the worktree is on another computer, or it cannot be told where it is: /)(err)
      assert.ok((err as Error).message.includes(`(${record}) says`) && (err as Error).message.includes(`where it is: ${text}. Git looks`), (err as Error).message)
      return true
    }, text)
    for (const call of asked.mock.calls) assert.doesNotMatch(String(call.arguments[0]), /localhost|\?\?/)
    asked.mock.restore()
  }
  // What is on this computer is fine, be it gone, or written by git in WSL.
  for (const text of [path.join(tree, '.git'), path.join(s.root, 'gone', '.git'), '/mnt/c/one/.git', path.relative(record, path.join(tree, '.git')).replaceAll('\\', '/'), '']) {
    await fs.writeFile(file, `${text}\n`)
    assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0, text)
  }
  // What is there and cannot be read is refused, as git may be let read it. There may be none.
  await fs.rm(file)
  assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  await fs.mkdir(file)
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/gitdir has to be a file, and is none/))
  await fs.rmdir(file)
  await fs.writeFile(file, `${' '.repeat(4 * 1024 * 1024)}x`)
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/gitdir is larger than 4 MB/))
  await fs.writeFile(file, was)
  const readFile = fs.readFile as unknown as (...args: unknown[]) => Promise<unknown>
  let fails = Infinity
  const held = t.mock.method(fs, 'readFile', (...args: unknown[]) =>
    String(args[0]) === file && fails-- > 0 ? Promise.reject(Object.assign(new Error('EBUSY'), { code: 'EBUSY' })) : readFile.apply(fs, args)
  )
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/gitdir cannot be read right now/))
  fails = 2
  assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  held.mock.restore()
  // One that is a link is not gone by to where that cannot be told, and is none of git's anyway.
  const [round, about, odd] = [path.join(s.root, 'round'), path.join(s.root, 'about'), s.inGit('worktrees', 'odd')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  await fs.symlink(round, odd, 'junction')
  const asked = t.mock.method(fs, 'lstat')
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/the way to .*worktrees.odd.gitdir goes through a link to another computer, or/))
  assert.deepEqual(asked.mock.calls.filter((call) => String(call.arguments[0]) === path.join(odd, 'gitdir')), [])
  asked.mock.restore()
  await fs.unlink(odd)
  await fs.symlink(record, odd, 'junction')
  await assert.rejects(s.git.at(s.repo, s.repo).run(status), refused(/worktrees.odd is a link/))
  await fs.unlink(odd)
  // As they are told to: with the record put away, git is run, and the worktree works again once it is back.
  await fs.rename(record, path.join(s.root, 'away'))
  assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  await fs.mkdir(path.dirname(record), { recursive: true })
  await fs.rename(path.join(s.root, 'away'), record)
  await fs.writeFile(file, was)
  assert.equal((await s.git.at(s.repo, s.repo).run(status)).code, 0)
  assert.equal(s.raw(tree, 'status', '--porcelain'), '')
})

test('a worktree that a record names from where it lies is looked for from either side of a .git that is a link', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', path.join(s.root, 'mine'))
  const kept = path.join(s.root, 'elsewhere', 'kept')
  await fs.mkdir(path.dirname(kept))
  await fs.rename(s.inGit(), kept)
  await fs.symlink(kept, s.inGit(), 'junction')
  const run = (): Promise<GitResult> => s.git.at(s.repo, s.repo).run(['status', '--porcelain', '--untracked-files=no'])
  assert.deepEqual(await run(), { code: 0, stdout: '', stderr: '' })
  await fs.writeFile(s.inGit('worktrees', 'mine', 'gitdir'), '../../../net/x/.git\n')
  assert.equal((await run()).code, 0)
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  for (const side of [s.repo, path.dirname(kept)]) {
    const net = path.join(side, 'net')
    await fs.symlink(round, net, 'junction')
    const said = refused(/^Git was not run: the way to one of the worktrees of this repository \(.*\) goes through a link to another computer, or through one that leads where it cannot be told/)
    await assert.rejects(run(), (err: unknown) => said(err) && (err as Error).message.includes(`(${path.join(net, 'x')}) goes`), side)
    await fs.unlink(net)
    assert.equal((await run()).code, 0, side)
  }
  // A name that Windows takes for another is told by the place as well, be it on one side only.
  await fs.mkdir(path.join(s.root, 'links'))
  for (const name of ['odd.', 'odd ']) {
    await fs.symlink(s.root, path.join(s.root, 'links', name), 'junction')
    await fs.writeFile(s.inGit('worktrees', 'mine', 'gitdir'), `../../../../links/${name}/mine/.git\n`)
    await assert.rejects(run(), refused(/^Git was not run: the way to one of the worktrees of this repository \(.*odd[. ].mine\) goes/), name)
  }
})

test('a worktree is taken away by what its .git file names, or not at all', withGit, async (t) => {
  const s = await scratch(t)
  const [one, two] = ['one', 'two'].map((name) => path.join(s.repo, '.starbench', 'worktrees', name))
  for (const tree of [one, two]) s.raw(s.repo, 'worktree', 'add', '-q', '-b', path.basename(tree), tree)
  // Git looks at no index where the file and its record do not name each other. It would say that it cannot read this one.
  const own = await fs.readFile(path.join(one, '.git'), 'utf8')
  await fs.writeFile(s.inGit('worktrees', 'one', 'index'), 'no index')
  await fs.rm(path.join(one, '.git'))
  await fs.writeFile(path.join(one, '.git'), own.replace('/worktrees/one', '/worktrees/two'))
  const removed = await s.git.at(s.repo, s.repo).run(['worktree', 'remove', one])
  assert.notEqual(removed.code, 0)
  assert.match(removed.stderr, /does not point back to/)
  assert.doesNotMatch(removed.stderr, /index/)
  for (const tree of [one, two]) assert.equal(await exists(path.join(tree, 'a.txt')), true)
  // Where they do, it is the index that was looked through.
  await fs.writeFile(path.join(one, '.git'), own)
  await assert.rejects(s.git.at(s.repo, s.repo).run(['worktree', 'remove', one]), refused(/one.index is an index, .* git cannot read it/))
  assert.equal((await s.git.at(s.repo, s.repo).run(['worktree', 'remove', two])).code, 0)
})

test('where git is not let open a file for a moment, it is asked once more what it only reads', withGit, async (t) => {
  const s = await scratch(t)
  const tree = path.join(s.repo, '.starbench', 'worktrees', 'one')
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'one', tree)
  const start = s.git['start'].bind(s.git)
  const git = { words: '', fails: 0, says: '', asked: 0 }
  s.git['start'] = async (program, cwd, args, ...rest) => {
    if (!args.join(' ').includes(git.words)) return start(program, cwd, args, ...rest)
    git.asked++
    return git.fails-- > 0 ? { code: 128, stdout: '', stderr: git.says } : start(program, cwd, args, ...rest)
  }
  const held = "fatal: unable to access '.git/config': Permission denied"
  for (const words of ['config --show-scope', 'rev-parse --git-dir']) {
    const run = (fails: number, says: string): Promise<GitResult> => {
      Object.assign(git, { words, fails, says, asked: 0 })
      return s.git.at(s.repo, tree).run(['rev-parse', 'HEAD'])
    }
    assert.equal((await run(5, held)).code, 0, words)
    assert.equal(git.asked, 6, words)
    await assert.rejects(run(6, held), /Permission denied/, words)
    assert.equal(git.asked, 6, words)
    // Anything else stays as it is.
    await assert.rejects(run(1, 'fatal: something else'), /something else/, words)
    assert.equal(git.asked, 1, words)
  }

  // So is a command that only reads, and no other: it may have done a part of its work.
  const command = async (args: string[], fails: number, says: string): Promise<[code: number, asked: number]> => {
    Object.assign(git, { words: args.join(' '), fails, says, asked: 0 })
    return [(await s.git.at(s.repo, s.repo).run(args)).code, git.asked]
  }
  for (const args of [['status', '--porcelain'], ['ls-files', '-z'], ['symbolic-ref', '--quiet', '--short', 'HEAD'], ['merge-tree', '--write-tree', 'HEAD', 'one'], ['worktree', 'list']]) {
    assert.deepEqual(await command(args, 2, held), [0, 3], args.join(' '))
    assert.deepEqual(await command(args, 3, held), [128, 3], args.join(' '))
    assert.deepEqual(await command(args, 1, 'fatal: something else'), [128, 1], args.join(' '))
  }
  for (const args of [['branch', 'new'], ['worktree', 'unlock', tree], ['add', '-A'], ['commit', '--allow-empty', '-m', 'x'], ['merge', 'one'], ['update-ref', 'refs/heads/new', 'HEAD']]) {
    assert.deepEqual(await command(args, 1, held), [128, 1], args.join(' '))
  }
  // What it was given to read is given to it again.
  Object.assign(git, { words: 'hash-object --stdin', fails: 1, says: held, asked: 0 })
  assert.equal((await s.git.at(s.repo, s.repo).run(['hash-object', '--stdin'], { input: 'AAA\n' })).stdout, s.raw(s.repo, 'rev-parse', 'HEAD:a.txt'))
  assert.equal(git.asked, 2)
})

test('settings that come while git is asked what it goes by are looked at first, and not told as ones that count', withGit, async (t) => {
  const s = await scratch(t)
  const merge = await twoSides(s)
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt merge=late\n')
  let asked = 0
  beforeStart(s.git, 'config --show-scope', async () => {
    if (asked++ === 0) await s.set(`[merge "late"]\n\tdriver = ${s.planted}\n`)
  })
  assert.equal((await s.git.at(s.repo, s.repo).run(merge)).code, 1)
  assert.equal(await s.ran(), false)
  assert.equal(asked, 3)
})

test('git goes by no notes of what was solved, nor by a list of packs, as those can name anything', withGit, async (t) => {
  const s = await scratch(t)
  const theirs = path.join(s.root, 'outside', 'theirs.txt')
  await fs.mkdir(path.dirname(theirs))
  const clash = (name: string): string => `<<<<<<<${name && ` ${name}`}\na\n=======\nb\n>>>>>>>${name && ` ${name}`}\n`
  const id = 'ab'.repeat(20)
  for (const alone of [true, false]) {
    await fs.writeFile(theirs, clash('x'))
    await fs.mkdir(s.inGit('rr-cache', id), { recursive: true })
    await fs.writeFile(s.inGit('rr-cache', id, 'preimage'), clash(''))
    await fs.writeFile(s.inGit('rr-cache', id, 'postimage'), 'planted\n')
    await fs.writeFile(s.inGit('MERGE_RR'), `${id}\t${forShell(theirs)}\0`)
    // Switched on by the settings of the repository as well, which makes no difference.
    if (!alone) await s.set('[rerere]\n\tenabled = true\n\tautoUpdate = true\n')
    await fs.writeFile(path.join(s.repo, 'a.txt'), `${alone}\n`)
    if (alone) s.raw(s.repo, 'commit', '-q', '-am', 'left to itself')
    else assert.equal((await s.at.run(['commit', '-q', '-am', 'not so'])).code, 0)
    assert.equal(await fs.readFile(theirs, 'utf8'), alone ? 'planted\n' : clash('x'))
  }

  // All that there is, in one pack that lies elsewhere, and a list of packs that says where.
  s.raw(s.repo, 'repack', '-a', '-d', '-q')
  s.raw(s.repo, 'multi-pack-index', 'write')
  const packs = s.inGit('objects', 'pack')
  const index = (await fs.readdir(packs)).find((name) => name.endsWith('.idx'))!
  const up = '../../../../outside/'
  const other = `${up}${'p'.repeat(index.length - up.length - 4)}.idx`
  for (const name of await fs.readdir(packs)) await fs.chmod(path.join(packs, name), 0o666)
  await rename(path.join(packs, 'multi-pack-index'), index, other)
  for (const name of (await fs.readdir(packs)).filter((one) => one.startsWith(index.slice(0, -4)))) {
    await fs.rename(path.join(packs, name), path.join(s.root, 'outside', `${path.basename(other, '.idx')}${path.extname(name)}`))
  }
  assert.equal(s.raw(s.repo, 'cat-file', '-p', 'HEAD:a.txt'), 'false\n')
  assert.notEqual((await s.at.run(['cat-file', '-p', 'HEAD:a.txt'])).code, 0)
})

test('git and what it starts are given what keeps them off the network, and it cannot be taken from them', withGit, async (t) => {
  const s = await scratch(t)
  const listed = async (): Promise<Map<string, string>> => {
    const { stdout } = await s.git.at(s.repo, s.repo).run(['config', '--show-scope', '--list', '-z'])
    const parts = stdout.split('\0')
    return new Map(parts.flatMap((part, i) => (i % 2 === 1 && parts[i - 1] === 'command' ? [[part.slice(0, part.indexOf('\n')), part.slice(part.indexOf('\n') + 1)]] : [])))
  }
  const [one, other] = [await listed(), await listed()]
  assert.equal(one.get('core.hookspath'), path.join(s.root, 'own', 'no-hooks'))
  for (const key of ['core.unsetenvvars', 'credential.helper', 'core.askpass']) assert.equal(one.get(key), '', key)
  const others = { 'gpg.format': 'openpgp', 'core.ignorestat': 'false', 'log.mailmap': 'false', 'diff.orderfile': '/dev/null', 'status.showuntrackedfiles': 'all', 'status.submodulesummary': 'false', 'sparse.expectfilesoutsideofpatterns': 'false', 'rerere.enabled': 'false', 'core.multipackindex': 'false', 'core.untrackedcache': 'false', 'core.fscache': 'false', 'merge.ff': 'true', 'merge.autostash': 'false', 'core.fsmonitor': 'false', 'submodule.recurse': 'false' }
  for (const [key, value] of Object.entries(others)) assert.equal(one.get(key), value, key)
  // What is let be because it is given with every command is among what is given, and has the last word.
  for (const key of one.keys()) assert.notEqual(verdictOn({ key, value: 'x' }, null), 'aside', key)
  const given = ['core.askPass', 'core.fscache', 'core.fsmonitor', 'core.hooksPath', 'core.multiPackIndex', 'core.untrackedCache', 'rerere.enabled', 'sparse.expectFilesOutsideOfPatterns', 'core.protectHFS', 'core.protectNTFS', 'core.quotePath', 'credential.helper', 'diff.orderFile', 'gc.auto', 'i18n.commitEncoding', 'i18n.logOutputEncoding', 'lfs.skipDownloadErrors', 'lfs.url', 'log.mailmap', 'maintenance.auto', 'merge.autoStash', 'merge.ff', 'status.showUntrackedFiles', 'status.submoduleSummary', 'submodule.recurse']
  for (const key of given) {
    assert.equal(verdictOn({ key, value: 'x' }, null), 'given', key)
    assert.ok(one.has(key.toLowerCase()), key)
  }
  const before = await fs.readFile(s.inGit('config'), 'utf8')
  await s.set(`${given.map((key) => `[${key.slice(0, key.indexOf('.'))}]\n\t${key.slice(key.indexOf('.') + 1)} = x`).join('\n')}\n`)
  assert.deepEqual([...(await listed()).keys()], [...one.keys()])
  await fs.writeFile(s.inGit('config'), before)
  assert.deepEqual(
    ['safe.barerepository', 'lfs.url', 'lfs.skipdownloaderrors', 'lfs.remote.searchall', 'lfs.remote.autodetect'].map((key) => one.get(key)),
    ['explicit', 'http://127.0.0.1:0/', 'true', 'false', 'false']
  )
  // By the same name for both, and by another one each time.
  const agents = [one, other].map((settings) => [settings.get('lfs.standalonetransferagent'), settings.get('lfs.http://127.0.0.1:0/.standalonetransferagent')])
  for (const [agent, also] of agents) {
    assert.match(agent ?? '', /^starbench-[0-9a-f-]{36}$/)
    assert.equal(agent, also)
  }
  assert.notEqual(agents[0][0], agents[1][0])

  // What a program gets that git starts: one the person named, for the files of every repository.
  const told = path.join(s.root, 'environment.txt')
  s.raw(s.root, 'config', '--global', 'filter.mine.clean', `env > '${forShell(told)}'; cat`)
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt filter=mine\n')
  assert.equal((await s.git.at(s.repo, s.repo).run(['hash-object', '--path=a.txt', 'a.txt'])).code, 0)
  const variables = new Map((await fs.readFile(told, 'utf8')).split(/\r?\n/).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
  assert.deepEqual(['GIT_ALLOW_PROTOCOL', 'GIT_NO_LAZY_FETCH', 'GIT_SSH_COMMAND', 'GIT_ASKPASS', 'GIT_TERMINAL_PROMPT'].map((name) => variables.get(name)), ['none', '1', 'exit 1 #', '', '0'])
  assert.match(variables.get('GIT_CONFIG_PARAMETERS') ?? '', /core\.hookspath/i)
})

test('git is started without a window, whatever it is started for', withGit, async (t) => {
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const s = await scratch(t)
  const { spawn } = child_process
  const started: [program: string, command: string, windowsHide: unknown][] = []
  const others: string[] = []
  t.mock.method(child_process, 'spawn', ((program: string, args: string[], opts: SpawnOptions) => {
    started.push([program, args.find((arg) => /^[a-z-]+$/.test(arg) && !arg.startsWith('-')) ?? '', opts.windowsHide])
    if (!args.some((arg, i) => arg === 'core.fscache=false' && args[i - 1] === '-c')) others.push(args.join(' '))
    return spawn(program, args, opts)
  }) as typeof spawn)
  syncBuiltinESMExports()
  assert.equal((await s.anew().at(s.repo, s.repo).run(['status'])).code, 0)
  // To read the settings, to tell what git goes by, to look through the index, and what was asked for.
  assert.deepEqual([...new Set(started.map(([, command]) => command))].sort(), ['config', 'ls-files', 'status'])
  for (const one of started) assert.deepEqual([one[0], one[2]], [program, true], one.join(' '))
  // Each that is started for a repository is told to keep nothing of what it reads of folders.
  assert.deepEqual([...new Set(others)], ['--no-pager config --file - --no-includes --list -z'])
})

test('nothing is fetched for a partial clone, and what is missing from it is told as that', withGit, async (t) => {
  const s = await scratch(t)
  const start = await fs.readFile(s.inGit('config'), 'utf8')
  const partial = `${start.replace('repositoryformatversion = 0', 'repositoryformatversion = 1')}[extensions]\n\tpartialClone = origin\n[remote "origin"]\n\turl = ssh://127.0.0.1:9/none\n\tpromisor = true\n\tpartialclonefilter = blob:none\n[core]\n\tsshCommand = ${s.planted}\n`
  const missing = refused(/^This could not be finished\. The repository is a partial clone/, Explained)
  await fs.writeFile(path.join(s.repo, 'a.txt'), 'BBB\n')
  const added = ['worktree', 'add', '-q', '--detach', path.join(s.root, 'made')]
  for (const [what, command] of [['HEAD:a.txt', ['diff', 'HEAD']], ['HEAD:a.txt', added], ['HEAD^{tree}', ['diff', '--name-only', 'HEAD']], ['HEAD^{tree}', added]] as const) {
    const id = s.raw(s.repo, 'rev-parse', what).trim()
    const object = s.inGit('objects', id.slice(0, 2), id.slice(2))
    const bytes = await fs.readFile(object)
    await fs.writeFile(s.inGit('config'), partial)
    await fs.rm(object, { force: true })
    await assert.rejects(s.git.at(s.repo, s.repo).run(command), missing, `${what}, ${command[0]}`)
    assert.equal(await s.ran(), false, what)
    assert.throws(() => execFileSync(program!, command, { cwd: s.repo, env: { ...gitEnv(process.env), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }, stdio: 'ignore', windowsHide: true }))
    assert.equal(await s.ran(), true, `git fetches when left to itself: ${what}`)
    // With all there, it is as good as any.
    await fs.writeFile(object, bytes)
    assert.equal((await s.git.at(s.repo, s.repo).run(command)).code, 0, what)
    if (command === added) s.raw(s.repo, 'worktree', 'remove', '--force', added[4])
  }
  // In any other repository it is not told as that, and neither is another failure in this one.
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'no-such-branch'])).code, 128)
  await fs.writeFile(s.inGit('config'), start)
  const tree = s.raw(s.repo, 'rev-parse', 'HEAD^{tree}').trim()
  await fs.rm(s.inGit('objects', tree.slice(0, 2), tree.slice(2)), { force: true })
  assert.equal((await s.git.at(s.repo, s.repo).run(['diff', '--name-only', 'HEAD'])).code, 128)
})

test('of a long list, only what is asked for is read, wherever it is cut as it comes', withGit, async (t) => {
  const s = await scratch(t)
  /** Where going through it fails, so does the call, and no more is asked: what was found by then is not all there is. */
  const failsAt = async (last: number): Promise<void> => {
    let asked = 0
    const only = (): boolean => {
      if (++asked === last) throw new Error('nobody knows')
      return true
    }
    await assert.rejects(s.at.run(['ls-files', '-z'], { only }), { message: 'What git wrote could not be gone through: nobody knows' })
    assert.equal(asked, last)
  }
  // Git has written all of it and ended by then.
  await failsAt(1)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()
  // More than is read of anything else: 60,000 entries of some 300 bytes. Every fourth is a module, so that some are cut where a piece ends.
  const modules: string[] = []
  const commit = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const entries = Array.from({ length: 60_000 }, (_one, i) => {
    const name = `${'d'.repeat(120)}/${'f'.repeat(120)}${i}`
    if (i % 4 !== 0) return `100644 ${id}\t${name}`
    modules.push(name)
    return `160000 ${commit}\t${name}`
  })
  execFileSync(program!, ['update-index', '-z', '--index-info'], { cwd: s.repo, input: `${entries.join('\0')}\0`, env: gitEnv(process.env), windowsHide: true })
  await assert.rejects(s.at.run(['ls-files', '-s', '-z']), /Git wrote more than is read of it/)
  const listed = await s.at.run(['ls-files', '-s', '-z'], { only: (entry) => entry.startsWith('160000 ') })
  assert.deepEqual(listed.stdout.split('\0').filter(Boolean).map((entry) => entry.slice(entry.indexOf('\t') + 1)).sort(), modules.sort())
  // Each comes with how many come before it.
  let told = 0
  assert.equal((await s.at.run(['ls-files', '-z'], { only: (_entry, _bytes, before) => before !== told++ })).stdout, '')
  assert.equal(told, 60_001)
  for (const last of [1, 20_000]) await failsAt(last)

  // One entry is not kept for as long as it takes to end, be it wanted or not.
  await fs.writeFile(path.join(s.root, 'endless'), Buffer.alloc(17 * 1024 * 1024, 'x'))
  const endless = s.raw(s.repo, 'hash-object', '-w', path.join(s.root, 'endless')).trim()
  await assert.rejects(s.at.run(['cat-file', 'blob', endless], { only: () => false }), /Git wrote more than is read of it/)
})

test('a git that ends by itself just as it is stopped is not waited for, whatever it has started', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const held = await longProgram(t)
  const s = await scratch(t)
  // In the place of taskkill, something that takes its time, as where git is faster than that.
  const { spawn } = child_process
  let stops = 0
  t.mock.method(child_process, 'spawn', ((program: string, ...rest: unknown[]) => {
    if (!/taskkill/i.test(program)) return (spawn as (...args: unknown[]) => ChildProcess)(program, ...rest)
    stops++
    const standIn = spawn(process.execPath, ['-e', `setTimeout(() => {}, ${GOES_ON_MS})`], { windowsHide: true, stdio: 'ignore' })
    t.after(() => standIn.kill())
    return standIn
  }) as typeof spawn)
  syncBuiltinESMExports()
  // In the place of git, it starts something that goes on and holds its output, and ends once it is told to.
  const [script, started, go] = ['git.mjs', 'held.mjs', 'go.txt'].map((name) => path.join(s.root, name))
  await fs.writeFile(started, held.code)
  await fs.writeFile(
    script,
    `import { spawn } from 'node:child_process'
import fs from 'node:fs'
spawn(process.execPath, [${JSON.stringify(started)}], { detached: true, windowsHide: true, stdio: 'inherit' }).unref()
setInterval(() => fs.existsSync(${JSON.stringify(go)}) && process.exit(0), 50)
setTimeout(() => process.exit(1), ${GOES_ON_MS})
`
  )
  const stop = new AbortController()
  const run = s.git['start'](process.execPath, s.root, [script], { signal: stop.signal })
  await held.number()
  stop.abort()
  await fs.writeFile(go, '')
  await assert.rejects(over(run), /Cancelled/)
  assert.equal(stops, 1)
})

test('a command that was stopped says why, and what git does not read to its end does no harm', withGit, async (t) => {
  const programs = [await longProgram(t), await longProgram(t), await longProgram(t)]
  const s = await scratch(t)
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(s.at.run(['status'], { signal: stop.signal }), /Cancelled/)
  // With what it has started, which would hold its output open for long. Once git has ended by itself, nothing is stopped by its number.
  const slow = path.join(s.root, 'slow.mjs')
  s.raw(s.root, 'config', '--global', 'filter.slow.clean', `'${forShell(process.execPath)}' '${forShell(slow)}'`)
  await fs.writeFile(path.join(s.repo, '.gitattributes'), '*.txt filter=slow\n')
  /** How long a command may take is over once the test says so. */
  let limit = (): void => {}
  const { setTimeout: later } = globalThis
  t.mock.method(globalThis, 'setTimeout', ((act: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms === GOES_ON_MS) limit = act
    return later(act, ms, ...(rest as []))
  }) as unknown as typeof setTimeout)
  // The first is given its time alone, and the second a stop alone. The third is given both, and is
  // to run to its end: the stop is not heard once it runs, and its time ends it all the same.
  for (const [i, program] of programs.entries()) {
    await fs.writeFile(slow, program.code)
    const stop = new AbortController()
    const how = [{ timeoutMs: GOES_ON_MS }, { signal: stop.signal }, { timeoutMs: GOES_ON_MS, signal: stop.signal, toTheEnd: true }][i]
    const run = s.git.at(s.repo, s.repo).run(['hash-object', '--path=a.txt', 'a.txt'], how)
    const started = await program.number()
    if (i !== 0) stop.abort()
    if (i !== 1) limit()
    await assert.rejects(over(run), i === 1 ? /Cancelled/ : /Git took longer than 300 seconds and was stopped/)
    // Elsewhere, what git has started goes on.
    if (process.platform === 'win32') await until(() => !runs(started))
  }
  await fs.rm(path.join(s.repo, '.gitattributes'))
  const late = new AbortController()
  assert.equal((await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'], { signal: late.signal })).code, 0)
  late.abort()
  // Git ends long before it has read all of this.
  assert.equal((await s.at.run(['rev-parse', '--verify', 'HEAD'], { input: Buffer.alloc(4 * 1024 * 1024, 'x') })).code, 0)
  assert.notEqual((await s.at.run(['no-such-command'], { input: Buffer.alloc(4 * 1024 * 1024, 'x') })).code, 0)
})
