// Run with: node --test test/real-path.test.ts
//
// No link is followed to another computer: Windows would go there and sign in as the person. The
// one computer named here is this one (localhost), with a share it does not have. Whether a call
// followed a link there is told from which calls that follow links were made, and of what: no
// test waits for anything to answer.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { githubRepoOf } from '../src/main/github.ts'
import { Git, GitRefused, isWorktreeOf } from '../src/main/git.ts'
import { system32 } from '../src/main/program-path.ts'
import { NotFollowed, follow, hostOf, isHiddenLink, isHiddenLinkSync, isOwnFolder, isOwnFolderSync, linksOnce, linksToldIn, realPlace, staysOn } from '../src/main/real-path.ts'
import { OutsideWorkspace, ToolRegistry, registerBuiltinTools, workspacePath } from '../src/main/tools.ts'
import { findNamed, howToOpen, readImage } from '../src/main/workspace-files.ts'
import { repoKind, takenNames } from '../src/main/worktrees.ts'
import { worktreeFolder } from '../src/shared/worktree.ts'
import { clear, dropLink, linkKinds } from './links.ts'

const windowsOnly = { skip: process.platform === 'win32' ? false : 'Windows only' }
const SHARE = '\\\\localhost\\starbench-no-such-share'

/** A folder for a test, by where it really is, and gone again after it. */
async function scratch(t: TestContext): Promise<string> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench real ')))
  t.after(() => clear(base))
  return base
}

/**
 * Makes a symbolic link, which Windows lets a person make only where developer mode is on, or as
 * an administrator. Where it does not, the test is skipped, and this says so.
 */
async function linked(t: TestContext, target: string, link: string, type: 'file' | 'dir'): Promise<boolean> {
  try {
    await fs.symlink(target, link, type)
    return true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    t.skip('this computer lets no symbolic links be made')
    return false
  }
}

/** The paths that the calls which follow links are given until the test is over. */
function followed(t: TestContext): string[] {
  const paths: string[] = []
  for (const name of ['realpath', 'stat', 'readFile', 'readdir', 'open', 'access', 'writeFile', 'mkdir'] as const) {
    const real = fs[name] as (...args: unknown[]) => unknown
    t.mock.method(fs, name, (...args: unknown[]) => {
      paths.push(String(args[0]))
      return real.apply(fs, args)
    })
  }
  return paths
}

/** Follows the names from a folder that is where it says it is. */
const followIn = (base: string, names: readonly string[]): ReturnType<typeof follow> => follow(path.join(base, ...names), base)

test('a path on another computer, or of a device, is told from one on this computer', () => {
  const on: [string, string | null][] = [
    ['C:\\Users\\me', null],
    ['\\\\?\\C:\\Users\\me', null],
    ['\\\\?\\c:/Users/me', null],
    ['..\\up', null],
    ['\\from-the-root', null],
    ['name', null],
    ['', null],
    ['\\\\Server\\share\\x', 'server'],
    ['//server/share', 'server'],
    ['\\\\?\\UNC\\Server\\share', 'server'],
    ['\\\\.\\unc\\server\\share', 'server'],
    ['\\\\server@SSL@443\\dav', 'server@ssl@443'],
    ['\\\\.\\pipe\\x', '?'],
    ['\\\\?\\GLOBALROOT\\Device\\Mup\\server\\share', '?'],
    ['\\\\?\\Volume{0}\\x', '?'],
    ['\\??\\UNC\\server\\share', '?'],
    ['\\\\', '?']
  ]
  for (const [target, host] of on) assert.equal(hostOf(target, true), host, target)
  // Only Windows reads two slashes as the name of a computer.
  assert.equal(hostOf('//server/share', false), null)
})

test('a device is never taken to be on the same computer as anything', windowsOnly, () => {
  assert.equal(staysOn('\\\\server\\other', 'server'), true)
  assert.equal(staysOn('C:\\x', 'server'), true)
  assert.equal(staysOn('\\\\server\\share', null), false)
  assert.equal(staysOn('\\\\?\\Volume{0}\\x', hostOf('\\\\?\\Volume{0}\\y')), false)
})

test('a path is followed link by link, to where it really lies or as far as it is there', async (t) => {
  const base = await scratch(t)
  await fs.mkdir(path.join(base, 'real', 'deep'), { recursive: true })
  await fs.writeFile(path.join(base, 'real', 'deep', 'a.txt'), 'a')
  await fs.symlink(path.join(base, 'real'), path.join(base, 'one'), 'junction')
  await fs.symlink(path.join(base, 'one', 'deep'), path.join(base, 'two'), 'junction')
  await fs.symlink(path.join(base, 'gone'), path.join(base, 'nowhere'), 'junction')
  await fs.symlink(path.join(base, 'round'), path.join(base, 'about'), 'junction')
  await fs.symlink(path.join(base, 'about'), path.join(base, 'round'), 'junction')

  const real = path.join(base, 'real', 'deep')
  assert.deepEqual(await followIn(base, []), { real: base, missing: [], broken: false, links: 0, through: [] })
  // Each name was looked for in a folder, what a link says among them: from `base` on, as all of it lies there.
  const through = [base, base, base, path.join(base, 'real'), real]
  assert.deepEqual(await followIn(base, ['two', 'a.txt']), { real: path.join(real, 'a.txt'), missing: [], broken: false, links: 2, through })
  // What is not there comes after what is, and is the path's own.
  assert.deepEqual(await followIn(base, ['two', 'new', 'b.txt']), { real, missing: ['new', 'b.txt'], broken: false, links: 2, through })
  // Under a file nothing can be.
  assert.deepEqual((await followIn(base, ['two', 'a.txt', 'x'])).missing, ['x'])
  // A link that leads nowhere is told as that, however far its own words or the path go on.
  for (const names of [['nowhere'], ['nowhere', 'b.txt']]) assert.equal((await followIn(base, names)).broken, true, names.join('/'))
  await assert.rejects(followIn(base, ['about', 'x']), NotFollowed)

  assert.equal(await realPlace(path.join(base, 'two', 'a.txt'), base), path.join(real, 'a.txt'))
  assert.equal(await realPlace(path.join(base, 'two', 'b.txt'), base), null)
  assert.equal(await realPlace(path.join(base, 'nowhere'), base), null)
  assert.equal(await realPlace(path.join(base, 'about'), base), null)
})

test('a link back into the folder it is followed from is gone on with there, however that folder is named', async (t) => {
  const base = await scratch(t)
  const home = path.join(base, 'home')
  await fs.mkdir(path.join(home, 'src'), { recursive: true })
  await fs.writeFile(path.join(home, 'src', 'a.txt'), 'a')
  // The folder as the person opened it, and a link in it that names it that way, as programs write them.
  await fs.symlink(home, path.join(base, 'opened'), 'junction')
  await fs.symlink(path.join(base, 'opened', 'src'), path.join(home, 'lib'), 'junction')
  await fs.symlink(path.join(home, 'src'), path.join(home, 'direct'), 'junction')
  const looked: string[] = []
  const lstat = fs.lstat as (...args: unknown[]) => unknown
  t.mock.method(fs, 'lstat', (...args: unknown[]) => {
    looked.push(String(args[0]))
    return lstat.apply(fs, args)
  })
  assert.equal((await followIn(home, ['direct', 'a.txt'])).real, path.join(home, 'src', 'a.txt'))
  // Nothing above it is looked at: the person may not be let.
  assert.deepEqual(looked.filter((one) => !one.startsWith(home + path.sep)), [])
  assert.equal((await followIn(home, ['lib', 'a.txt'])).real, path.join(home, 'src', 'a.txt'))

  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const workspace = path.join(base, 'opened')
  for (const file of ['lib/a.txt', 'direct/a.txt']) {
    assert.equal(await tools.execute('read_file', JSON.stringify({ path: file }), { workspace, place: home, signal: new AbortController().signal }), '1\ta\n[EOF]', file)
  }
})

test('a link that goes down into a folder and up again is not followed, and one that only goes up is', async (t) => {
  const base = await scratch(t)
  await fs.mkdir(path.join(base, 'in', 'deep'), { recursive: true })
  await fs.mkdir(path.join(base, 'next'))
  if (!(await linked(t, path.join('..', '..', 'next'), path.join(base, 'in', 'deep', 'up'), 'dir'))) return
  // Not put together with path.join, which would tidy it up.
  await linked(t, ['deep', '..', '..', 'next'].join(path.sep), path.join(base, 'in', 'down'), 'dir')
  const through = [base, path.join(base, 'in'), path.join(base, 'in', 'deep'), base]
  assert.deepEqual(await followIn(base, ['in', 'deep', 'up']), { real: path.join(base, 'next'), missing: [], broken: false, links: 1, through })
  await assert.rejects(followIn(base, ['in', 'down']), (err) => err instanceof NotFollowed && /cannot be followed safely/.test(err.message))
})

test('what a link says is read as Windows reads it, or not at all', windowsOnly, async (t) => {
  const base = await scratch(t)
  const deep = path.join(base, 'in', 'deep')
  for (const dir of ['x/x/x/x', 'in/x/x/x', 'in/deep/x/x/x/x']) await fs.mkdir(path.join(base, dir), { recursive: true })
  const link = path.join(deep, 'link')
  // Every way to put up to four of these together. The last one leaves two separators in a row, or one at the end.
  const parts = ['..', '.', 'x', '']
  let texts: string[][] = [[]]
  const counts = { same: 0, refused: 0, missing: 0 }
  for (let length = 1; length <= 4; length++) {
    texts = texts.flatMap((text) => parts.map((part) => [...text, part]))
    for (const names of texts) {
      const text = names.join('\\')
      // Node writes one that begins at the top of the drive out in full.
      if (!text || text.startsWith('\\')) continue
      if (!(await linked(t, text, link, 'dir'))) return
      assert.equal(await fs.readlink(link), text)
      const [system, mine] = await Promise.all([fs.realpath(link).catch(() => null), followIn(base, ['in', 'deep', 'link']).catch((err: unknown) => err)])
      if (mine instanceof NotFollowed) counts.refused++
      else {
        const { real, missing } = mine as Awaited<ReturnType<typeof follow>>
        assert.equal(missing.length > 0 ? null : real, system, JSON.stringify(text))
        counts[missing.length > 0 ? 'missing' : 'same']++
      }
      // Two separators in a row are always refused, whatever they come to.
      if (/\\\\/.test(text)) assert.ok(mine instanceof NotFollowed, text)
      await fs.unlink(link)
    }
  }
  assert.ok(counts.same > 40 && counts.refused > 40, JSON.stringify(counts))
})

test('what a link says with the other separator leads nowhere on Windows, and is not followed', windowsOnly, async (t) => {
  const base = await scratch(t)
  await fs.mkdir(path.join(base, 'x'))
  if (!(await linked(t, 'x', path.join(base, 'link'), 'dir'))) return
  // Node writes every `/` as the other one, as git does. Not every program does.
  for (const text of ['./x', 'x/', '.\\x/', '../x']) {
    const says = t.mock.method(fs, 'readlink', async () => text)
    await assert.rejects(followIn(base, ['link']), (err) => err instanceof NotFollowed && /cannot be followed safely/.test(err.message), text)
    says.mock.restore()
  }
})

test('a link is not followed where what it says cannot be told as text', async (t) => {
  const base = await scratch(t)
  const mark = String.fromCharCode(0xfffd)
  const target = path.join(base, `x${mark}`)
  await fs.mkdir(target)
  const safely = (err: unknown): boolean => err instanceof NotFollowed && /cannot be followed safely/.test(err.message)
  // Half a character is told as marks for what cannot be read. Whether it was one cannot be told any more.
  if (!(await linked(t, `x${mark}`, path.join(base, 'relative'), 'dir'))) return
  await fs.symlink(target, path.join(base, 'absolute'), 'junction')
  for (const name of ['relative', 'absolute']) await assert.rejects(followIn(base, [name]), safely, name)
  // A path that says it itself is one that is told as it is.
  assert.equal((await followIn(base, [`x${mark}`])).real, target)
  await linked(t, 'x', path.join(base, 'plain'), 'dir')
  await fs.mkdir(path.join(base, 'x'))
  assert.equal((await followIn(base, ['plain'])).real, path.join(base, 'x'))
})

test('a link up past the top of the drive is not followed, as Windows does not stop there', windowsOnly, async (t) => {
  const base = await scratch(t)
  await fs.mkdir(path.join(base, 'x'))
  const below = path.relative(path.parse(base).root, base).split(path.sep)
  const link = path.join(base, 'link')
  // To the top of the drive, and down again from there.
  if (!(await linked(t, [...below.map(() => '..'), ...below, 'x'].join('\\'), link, 'dir'))) return
  assert.equal((await followIn(base, ['link'])).real, path.join(base, 'x'))
  assert.equal(await fs.realpath(link), path.join(base, 'x'))
  await fs.unlink(link)
  await fs.symlink(['..', ...below.map(() => '..'), ...below, 'x'].join('\\'), link, 'dir')
  await assert.rejects(followIn(base, ['link']), (err) => err instanceof NotFollowed && /up past the top of the drive/.test(err.message))
  await assert.rejects(fs.realpath(link))
})

test('a link is followed to where the system goes by it, or not at all', async (t) => {
  const base = await scratch(t)
  const one = path.join(base, 'pkgs', 'one')
  for (const dir of [path.join(one, 'in'), path.join(one, 'other'), path.join(base, 'pkgs', 'beside'), path.join(base, 'deep', 'er', 'beside'), path.join(base, 'way')]) {
    await fs.mkdir(dir, { recursive: true })
  }
  const up = (...names: string[]): string => names.join(path.sep)
  if (!(await linked(t, up('..', 'other'), path.join(one, 'in', 'stays'), 'dir'))) return
  await linked(t, up('..', '..', 'beside'), path.join(one, 'in', 'leaves'), 'dir')
  await linked(t, up('..', '..', 'one', 'other'), path.join(one, 'in', 'returns'), 'dir')
  await linked(t, up('..', 'pkgs'), path.join(base, 'way', 'pkgs'), 'dir')
  const join = (...names: string[]): string => path.join(base, ...names)
  await fs.symlink(one, join('deep', 'er', 'first'), 'junction')
  // To a link, past one, and by way of one that the place is named with.
  await fs.symlink(join('deep', 'er', 'first'), join('second'), 'junction')
  await fs.symlink(join('deep', 'er', 'first', 'in'), join('third'), 'junction')
  await fs.symlink(join('way', 'pkgs', 'one'), join('fourth'), 'junction')
  await fs.symlink(join('deep', 'er', 'first', 'in', 'stays'), join('fifth'), 'junction')
  await fs.symlink(join('deep', 'er', 'first', 'in', 'leaves'), join('sixth'), 'junction')
  // And one that is met behind another: the way it names its place by is its own again.
  await fs.symlink(join('way', 'pkgs', 'one'), path.join(one, 'again'), 'junction')

  const other = path.join(one, 'other')
  const places: [string[], string][] = [
    [['pkgs', 'one', 'in', 'leaves'], join('pkgs', 'beside')],
    [['pkgs', 'one', 'in', 'returns'], other],
    [['deep', 'er', 'first', 'in', 'stays'], other],
    [['second', 'in', 'stays'], other],
    [['fourth', 'other'], other],
    [['fourth', 'in', 'stays'], other],
    [['fifth'], other],
    [['deep', 'er', 'first', 'again', 'in', 'stays'], other]
  ]
  for (const [names, place] of places) {
    assert.equal((await followIn(base, names)).real, place, names.join('/'))
    assert.equal(await fs.realpath(join(...names)), place, `${names.join('/')}, by the system`)
  }
  // Windows counts these from where the junction lies: from there the first leads to another folder, and the others to none.
  if (process.platform === 'win32') assert.equal(await fs.realpath(join('deep', 'er', 'first', 'in', 'leaves')), join('deep', 'er', 'beside'))
  for (const names of [['deep', 'er', 'first', 'in', 'leaves'], ['deep', 'er', 'first', 'in', 'returns'], ['second', 'in', 'leaves'], ['third', 'stays'], ['sixth']]) {
    await assert.rejects(followIn(base, names), (err) => err instanceof NotFollowed && /out of the folder the first leads to/.test(err.message), names.join('/'))
  }
})

test('a link that names its place from the root of the drive is not followed', windowsOnly, async (t) => {
  const base = await scratch(t)
  // Node would write such a link out in full. Git makes it as it is, and so does this.
  spawnSync(system32('cmd.exe'), ['/d', '/c', 'mklink', '/D', path.join(base, 'rooted'), '\\Windows'])
  const says = await fs.readlink(path.join(base, 'rooted')).catch(() => null)
  if (says === null) return t.skip('this computer lets no symbolic links be made')
  assert.equal(says, '\\Windows')
  await assert.rejects(followIn(base, ['rooted']), (err) => err instanceof NotFollowed && /cannot be followed safely/.test(err.message))
})

test('what is read, written and opened is the place that was found, and not the path that was asked about', async (t) => {
  const base = await scratch(t)
  const workspace = path.join(base, 'workspace')
  await fs.mkdir(path.join(workspace, 'src'), { recursive: true })
  await fs.writeFile(path.join(workspace, 'src', 'a.txt'), 'one\n')
  await fs.symlink(path.join(workspace, 'src'), path.join(workspace, 'near'), 'junction')
  await fs.symlink(workspace, path.join(base, 'opened'), 'junction')
  const asked = followed(t)
  // The workspace as it is, and by way of a link of the person's own: it is gone on with as it was opened.
  for (const opened of [workspace, path.join(base, 'opened')]) {
    const tools = new ToolRegistry()
    registerBuiltinTools(tools)
    const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace: opened, place: workspace, signal: new AbortController().signal })
    asked.length = 0
    assert.equal(await run('read_file', { path: 'near/a.txt' }), '1\tone\n[EOF]')
    assert.equal(await run('write_file', { path: 'near/new/b.txt', content: 'two' }), 'Wrote 3 characters to near/new/b.txt')
    assert.equal(await run('edit_file', { path: 'near/new/b.txt', old_string: 'two', new_string: 'three' }), 'Replaced 1 occurrence in near/new/b.txt')
    assert.equal(await run('list_dir', { path: 'near' }), 'a.txt\nnew/')
    // What is found is called as it was asked for.
    assert.equal(await run('search', { pattern: 'three', path: 'near' }), 'near/new/b.txt:1: three')
    assert.equal(await run('search', { pattern: 'three', path: 'near/new/b.txt' }), 'near/new/b.txt:1: three')
    assert.equal(await run('search', { pattern: 'three' }), 'src/new/b.txt:1: three')
    assert.equal(await workspacePath(opened, 'near/x/y.txt', workspace), path.join(opened, 'src', 'x', 'y.txt'))
    assert.equal(await workspacePath(opened, '.', workspace), opened)
    const found = await findNamed(opened, 'near/a.txt', workspace)
    assert.equal(typeof found !== 'string' && found.full, path.join(opened, 'src', 'a.txt'))
    assert.ok(asked.some((one) => one === path.join(opened, 'src', 'new', 'b.txt')), 'the files themselves were asked about')
    assert.deepEqual(asked.filter((one) => /[\\/]near(?:[\\/]|$)/.test(one)), [])
    await fs.rm(path.join(workspace, 'src', 'new'), { recursive: true })
  }
})

test('behind a junction, a link up and out of where it leads is not gone by, neither in the workspace nor out of it', windowsOnly, async (t) => {
  // As npm lays out the packages of a repository: a junction in node_modules leads to a package,
  // which holds a link that a commit brought. Where the package is, that leads to a folder in the
  // workspace. By way of the junction, Windows takes it to `step`, which leads anywhere.
  const base = await scratch(t)
  const workspace = path.join(base, 'workspace')
  const pkg = path.join(workspace, 'packages', 'group', 'pkg')
  const outside = path.join(base, 'outside')
  const hooks = path.join(workspace, '.git', 'hooks')
  const step = path.join(workspace, 'step')
  for (const dir of [pkg, outside, hooks, path.join(workspace, 'node_modules'), path.join(workspace, 'packages', 'step')]) await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(workspace, 'packages', 'step', 'a.txt'), 'harmless')
  await fs.writeFile(path.join(outside, 'a.txt'), 'PRIVATE')
  await fs.symlink(pkg, path.join(workspace, 'node_modules', 'pkg'), 'junction')
  if (!(await linked(t, '..\\..\\step', path.join(pkg, 'link'), 'dir'))) return
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace, signal: new AbortController().signal })

  await fs.symlink(outside, step, 'junction')
  assert.equal(await fs.readFile(path.join(workspace, 'node_modules', 'pkg', 'link', 'a.txt'), 'utf8'), 'PRIVATE', 'that is where Windows goes')
  for (const target of [outside, hooks, `${SHARE}\\x`]) {
    await fs.rm(step)
    await fs.symlink(target, step, target.startsWith('\\\\') ? 'dir' : 'junction')
    const asked = followed(t)
    const calls: [string, object][] = [
      ['read_file', { path: 'node_modules/pkg/link/a.txt' }],
      ['list_dir', { path: 'node_modules/pkg/link' }],
      ['search', { pattern: 'PRIVATE', path: 'node_modules/pkg/link' }],
      ['write_file', { path: 'node_modules/pkg/link/pre-commit', content: 'x' }],
      ['edit_file', { path: 'node_modules/pkg/link/a.txt', old_string: 'PRIVATE', new_string: 'x' }]
    ]
    for (const [name, args] of calls) {
      assert.match(await run(name, args), /^Error: Path goes through a link and then, by another one, out of the folder the first leads to/, `${name}, ${target}`)
    }
    assert.equal(await findNamed(workspace, 'node_modules/pkg/link/a.txt'), 'outside')
    assert.deepEqual(await readImage(workspace, 'node_modules/pkg/link/a.png'), { ok: false, reason: 'outside' })
    assert.deepEqual(asked.filter((one) => /[\\/](?:node_modules|step)(?:[\\/]|$)/.test(one) || hostOf(one) !== null), [])
    t.mock.restoreAll()
  }
  // By its own path the package is read as it is, and so is what the link leads to from there.
  assert.equal(await run('read_file', { path: 'packages/group/pkg/link/a.txt' }), '1\tharmless\n[EOF]')
  assert.equal(await fs.readFile(path.join(outside, 'a.txt'), 'utf8'), 'PRIVATE')
  assert.deepEqual([await fs.readdir(outside), await fs.readdir(hooks)], [['a.txt'], []])
})

test('a name with a colon is not gone by, in a path or in what a link says', windowsOnly, async (t) => {
  // What follows a colon names a part of a file. After the name of a link, some of them have it
  // look as if nothing was there, and Windows goes where it leads all the same.
  const base = await scratch(t)
  const workspace = path.join(base, 'workspace')
  const outside = path.join(base, 'outside')
  const config = path.join(workspace, '.git', 'config')
  for (const dir of [path.join(workspace, '.git'), outside]) await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(config, '[core]')
  await fs.writeFile(path.join(outside, 'a.txt'), 'PRIVATE')
  await fs.writeFile(path.join(outside, 'a.png'), 'PRIVATE')
  await fs.writeFile(path.join(workspace, 'plain.txt'), 'plain')
  await fs.symlink(outside, path.join(workspace, 'junction'), 'junction')
  await fs.symlink(path.join(workspace, '.git'), path.join(workspace, 'settings'), 'junction')
  if (!(await linked(t, '..\\outside', path.join(workspace, 'symlink'), 'dir'))) return
  await linked(t, '..\\outside\\a.txt', path.join(workspace, 'file.txt'), 'file')
  await linked(t, 'junction:$I30', path.join(workspace, 'says'), 'dir')
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace, signal: new AbortController().signal })
  assert.equal(await fs.readFile(path.join(workspace, 'symlink:$I30', 'a.txt'), 'utf8'), 'PRIVATE', 'that is where Windows goes')

  const endings = ['::$ATTRIBUTE_LIST', ':$I30:$ATTRIBUTE_LIST', ':x:$ATTRIBUTE_LIST', '::$BITMAP', ':$I30:$BITMAP', ':$I30:$REPARSE_POINT', ':x:$REPARSE_POINT', ':$I30', '::$REPARSE_POINT', '::$INDEX_ALLOCATION', ':$I30:$INDEX_ALLOCATION']
  const asked = followed(t)
  for (const link of ['junction', 'symlink']) {
    for (const by of endings.map((ending) => link + ending)) {
      await assert.rejects(followIn(workspace, [by, 'a.txt']), (err) => err instanceof NotFollowed && /colon/.test(err.message), by)
      const calls: [string, object][] = [
        ['read_file', { path: `${by}/a.txt` }],
        ['write_file', { path: `${by}/b.txt`, content: 'x' }],
        ['edit_file', { path: `${by}/a.txt`, old_string: 'PRIVATE', new_string: 'x' }],
        ['list_dir', { path: by }],
        ['search', { path: by, pattern: 'PRIVATE' }]
      ]
      for (const [name, args] of calls) assert.match(await run(name, args), /^Error: Path has a colon in one of its names/, `${name} ${by}`)
      assert.deepEqual(await readImage(workspace, `${by}/a.png`), { ok: false, reason: 'missing' }, by)
      assert.equal(await findNamed(workspace, `${by}/a.txt`), 'missing', by)
    }
  }
  // What is written there is refused, and so it is not asked about. A part of a file is refused as
  // well: of one outside that a link leads to, and of one that lies in the workspace.
  for (const target of ['settings:$I30/config', 'file.txt:note', 'plain.txt:note', 'new:note', 'says/a.txt']) {
    assert.match(await run('write_file', { path: target, content: 'x' }), /^Error: Path has a colon in one of its names/, target)
  }
  const refused = { path: 'settings:$I30/config', old_string: '[core]', new_string: 'x' }
  assert.equal(await tools.accessFor('edit_file', JSON.stringify(refused), { workspace, place: workspace }), 'edit')
  assert.match(await run('edit_file', refused), /^Error: Path has a colon/)
  assert.deepEqual(asked.filter((one) => one !== workspace), [], 'nothing was asked about by such a name')
  t.mock.restoreAll()
  assert.equal(await tools.accessFor('edit_file', JSON.stringify({ path: 'settings/config' }), { workspace, place: workspace }), 'other')
  assert.deepEqual([await fs.readdir(outside), await fs.readFile(path.join(outside, 'a.txt'), 'utf8'), await fs.readFile(config, 'utf8')], [['a.png', 'a.txt'], 'PRIVATE', '[core]'])
  for (const file of [path.join(outside, 'a.txt'), path.join(workspace, 'plain.txt')]) await assert.rejects(fs.readFile(`${file}:note`), { code: 'ENOENT' })
})

test('what is not found on the way must be missing for the system as well', async (t) => {
  // As if there was one more way to write a link so that nothing seems to be there.
  const base = await scratch(t)
  const workspace = path.join(base, 'workspace')
  const outside = path.join(base, 'outside')
  for (const dir of [workspace, outside]) await fs.mkdir(dir)
  await fs.writeFile(path.join(outside, 'a.txt'), 'PRIVATE')
  const link = path.join(workspace, 'link')
  await fs.symlink(outside, link, 'junction')
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace, signal: new AbortController().signal })
  const lstat = fs.lstat as (...args: unknown[]) => unknown
  t.mock.method(fs, 'lstat', async (...args: unknown[]) => {
    if (args[0] === link) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    return lstat.apply(fs, args)
  })
  for (const [name, args] of [
    ['read_file', { path: 'link/a.txt' }],
    ['write_file', { path: 'link/b.txt', content: 'x' }],
    ['write_file', { path: 'link/new/b.txt', content: 'x' }],
    ['edit_file', { path: 'link/a.txt', old_string: 'PRIVATE', new_string: 'x' }]
  ] as [string, object][]) {
    assert.match(await run(name, args), /^Error: Path cannot be followed safely: link/, `${name} ${JSON.stringify(args)}`)
  }
  assert.equal(await findNamed(workspace, 'link/a.txt'), 'outside')
  // Where the system finds nothing either, a file is made as ever.
  assert.match(await run('write_file', { path: 'new/deeper/b.txt', content: 'x' }), /^Wrote 1 characters/)
  t.mock.restoreAll()
  assert.deepEqual(await fs.readdir(outside), ['a.txt'])
  assert.equal(await fs.readFile(path.join(outside, 'a.txt'), 'utf8'), 'PRIVATE')
})

test('what a press on a link to a file does hangs on the file it leads to, and not on what the link is called', async (t) => {
  const workspace = path.join(await scratch(t), 'workspace')
  await fs.mkdir(path.join(workspace, 'Tool.app'), { recursive: true })
  const put = (name: string, text: string): Promise<void> => fs.writeFile(path.join(workspace, name), text)
  await put('run.cmd', 'echo ran')
  await put('real.txt', 'text')
  await put('blob', 'picture')
  await fs.symlink(path.join(workspace, 'Tool.app'), path.join(workspace, 'docs'), 'junction')
  const opened = async (address: string): Promise<[string, string]> => {
    const found = await findNamed(workspace, address)
    assert.ok(typeof found !== 'string', address)
    return [howToOpen(found), path.relative(workspace, found.full)]
  }
  assert.deepEqual(await opened('docs'), ['reveal', 'Tool.app'])
  if (!(await linked(t, 'run.cmd', path.join(workspace, 'notes.txt'), 'file'))) return
  await linked(t, 'real.txt', path.join(workspace, 'start.cmd'), 'file')
  await linked(t, 'blob', path.join(workspace, 'logo.png'), 'file')
  assert.deepEqual(await opened('notes.txt'), ['reveal', 'run.cmd'])
  assert.deepEqual(await opened('start.cmd'), ['open', 'real.txt'])
  // A picture is only read and drawn: the name of the link tells what kind it is.
  assert.deepEqual(await opened('logo.png'), ['reveal', 'blob'])
  assert.deepEqual(await readImage(workspace, 'logo.png'), { ok: true, url: `data:image/png;base64,${Buffer.from('picture').toString('base64')}` })
})

test('a link that Node does not know is told from a folder that lies there, and from nothing', windowsOnly, async (t) => {
  const base = await scratch(t)
  const link = (await linkKinds(base)).find(([kind]) => kind === 'a junction by the volume')?.[1]
  if (!link) return t.skip('this drive has no number')
  const [dir, at] = [path.join(base, 'in'), path.join(base, 'in', 'a linked folder')]
  const [own, beside, outside] = [path.join(dir, 'own'), path.join(dir, 'beside'), path.join(base, 'outside')]
  for (const folder of [own, beside, outside]) await fs.mkdir(folder, { recursive: true })
  const isOwn = async (folder: string): Promise<boolean> => {
    const stat = await fs.lstat(folder)
    assert.deepEqual([stat.isDirectory(), stat.isSymbolicLink()], [true, false], 'as Node tells it')
    const told = await isOwnFolder(folder, stat)
    assert.deepEqual([isOwnFolderSync(folder, stat, linksToldIn), await isOwnFolder(folder, stat, linksOnce())], [told, told])
    return told
  }
  // Also to a folder beside it, and by its other names.
  for (const target of [outside, beside]) {
    await link(target, at)
    for (const name of ['a linked folder', 'A LINKED Folder', 'ALINKE~1']) {
      // Not every drive keeps short names.
      if (name.includes('~') && !(await fs.lstat(path.join(dir, name)).catch(() => null))) continue
      assert.equal(await isOwn(path.join(dir, name)), false, name)
    }
    for (const folder of [own, beside, outside, dir]) assert.equal(await isOwn(folder), true, folder)
    // Where the folder above cannot be read, it can be one, and is asked about.
    const closed = t.mock.method(fs, 'readdir', async () => Promise.reject(new Error('closed')))
    assert.deepEqual([await isOwnFolder(at, await fs.lstat(at)), await isOwnFolder(own, await fs.lstat(own))], [false, true])
    closed.mock.restore()
    for (const links of [null, new Set<string>(), new Set(['something'])]) {
      const stat = await fs.lstat(at)
      assert.deepEqual([isOwnFolderSync(at, stat, () => links), await isOwnFolder(at, stat, () => links)], [links !== null, links !== null])
    }
    await dropLink(at)
  }
  await link(path.join(base, 'nothing'), at)
  await assert.rejects(fs.lstat(at), { code: 'ENOENT' }, 'as Node tells it')
  assert.deepEqual([await isHiddenLink(at), isHiddenLinkSync(at)], [true, true])
  await dropLink(at)
  for (const none of [at, path.join(at, 'further'), path.join(dir, 'no such file.txt')]) assert.deepEqual([await isHiddenLink(none), isHiddenLinkSync(none)], [false, false])

  // Windows takes each of these for the other, also at the end of a word.
  await fs.mkdir(path.join(dir, 'in it'))
  const [greek, other] = [path.join(dir, 'in it', 'ΟΔΟΣ'), path.join(dir, 'in it', 'οδοσ')]
  await link(outside, greek)
  if (await fs.lstat(other).catch(() => null)) assert.deepEqual([await isOwn(greek), await isOwn(other)], [false, false])
  await dropLink(greek)
  // Where the folder above tells of no link, a folder can also have another name.
  await fs.mkdir(path.join(dir, 'a folder of its own'))
  if (await fs.lstat(path.join(dir, 'AFOLDE~1')).catch(() => null)) assert.equal(await isOwn(path.join(dir, 'AFOLDE~1')), true)
  // Nothing goes by way of an ordinary folder, which can be a link by now: the one above it is listed, once for many, and that is all.
  const stat = await fs.lstat(own)
  const asked = followed(t)
  assert.equal(await isOwnFolder(own, stat), true)
  assert.deepEqual(asked.splice(0), [dir])
  assert.equal(await isOwnFolder(own, stat, () => new Set()), true)
  assert.deepEqual(asked, [])
  for (const links of [null, new Set(['own'])]) assert.equal(await isOwnFolder(own, stat, () => links), true)
  t.mock.restoreAll()
  // One that is kept in the cloud is told as a link there, and lies there itself.
  const { readdir } = fs
  const asLinks = async (...args: unknown[]): Promise<unknown> => {
    const found = (await (readdir as (...all: unknown[]) => Promise<unknown>)(...args)) as { isSymbolicLink(): boolean }[]
    for (const entry of found) entry.isSymbolicLink = () => true
    return found
  }
  t.mock.method(fs, 'readdir', asLinks)
  assert.equal(await isOwnFolder(own, stat), true)
  // A drive that has no other place than the folder that it is mounted in has another number.
  const { stat: statOf, realpath } = fs
  const outer = t.mock.method(fs, 'stat', async (at: string) => Object.assign(await statOf(at), { dev: stat.dev + 1 }))
  assert.equal(await isOwnFolder(own, stat), false)
  outer.mock.restore()
  // Where the system does not tell, as of some drives in memory, it is taken for one.
  t.mock.method(fs, 'realpath', async (...args: Parameters<typeof realpath>) => (String(args[0]) === own ? Promise.reject(new Error('no such call')) : realpath(...args)))
  assert.equal(await isOwnFolder(own, stat), true)
})

test('a link to another computer is refused before anything goes there', windowsOnly, async (t) => {
  const base = await scratch(t)
  const far = path.join(base, 'far')
  if (!(await linked(t, `${SHARE}\\x`, far, 'dir'))) return
  await fs.symlink(far, path.join(base, 'near'), 'junction')
  await linked(t, '\\\\?\\GLOBALROOT\\Device\\Mup\\localhost\\starbench-no-such-share', path.join(base, 'device'), 'dir')
  const asked = followed(t)
  for (const names of [['far'], ['far', 'a.txt'], ['near', 'a.txt']]) {
    await assert.rejects(followIn(base, names), (err) => err instanceof NotFollowed && /another computer/.test(err.message), names.join('/'))
  }
  // Written in a way that is read as a device, or as a place on this computer where nothing is.
  const device = await followIn(base, ['device']).catch((err: unknown) => err)
  assert.ok(device instanceof NotFollowed || (device as { broken: boolean }).broken, String(device))
  assert.equal(await realPlace(path.join(far, 'a.txt'), base), null)
  assert.equal(await realPlace(`${SHARE}\\x`, base), null)
  assert.deepEqual(asked, [])

  // What is on another computer anyway may lead to more of that one, but not to a third, and no device is ever the same place.
  await assert.rejects(follow(far, '\\\\elsewhere\\share'), NotFollowed)
  assert.equal(await realPlace('\\\\elsewhere\\share\\x', '\\\\localhost\\c$'), null)
  assert.equal(await realPlace('\\\\?\\Volume{0}\\x', '\\\\?\\Volume{0}\\y'), null)
  assert.deepEqual(asked, [])
})

test('the tools, and what an answer shows and links to, go to no other computer', windowsOnly, async (t) => {
  const workspace = path.join(await scratch(t), 'workspace')
  await fs.mkdir(path.join(workspace, 'docs'), { recursive: true })
  if (!(await linked(t, `${SHARE}\\readme.md`, path.join(workspace, 'docs', 'readme.md'), 'file'))) return
  await linked(t, SHARE, path.join(workspace, 'assets'), 'dir')
  // By way of another link, which is on this computer.
  await fs.symlink(path.join(workspace, 'assets'), path.join(workspace, 'pictures'), 'junction')

  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const asked = followed(t)
  const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace, signal: new AbortController().signal })
  const refused: [string, object][] = [
    ['read_file', { path: 'docs/readme.md' }],
    ['read_file', { path: 'pictures/a.txt' }],
    ['list_dir', { path: 'assets' }],
    ['search', { pattern: 'x', path: 'assets' }],
    ['write_file', { path: 'assets/new/a.txt', content: 'x' }],
    ['edit_file', { path: 'docs/readme.md', old_string: 'a', new_string: 'b' }]
  ]
  for (const [name, args] of refused) {
    assert.match(await run(name, args), /^Error: Path leads through a link to another computer, outside the workspace/, `${name} ${JSON.stringify(args)}`)
  }
  // Whether a write is asked about is told before it is refused, and goes nowhere either.
  assert.equal(await tools.accessFor('write_file', JSON.stringify({ path: 'assets/a.txt', content: 'x' }), { workspace, place: workspace }), 'edit')
  assert.deepEqual(await readImage(workspace, 'pictures/a.png'), { ok: false, reason: 'outside' })
  assert.equal(await findNamed(workspace, 'docs/readme.md'), 'outside')
  // The links themselves are seen, and passed by.
  assert.equal(await run('list_dir', { path: 'docs' }), 'readme.md')
  assert.equal(await run('search', { pattern: 'x' }), 'No matches')
  const through = asked.filter((one) => one.includes('readme.md') || /[\\/](assets|pictures)/.test(one) || hostOf(one) !== null)
  assert.deepEqual(through, [])
})

test('what the app reads of a folder by itself goes to no other computer', windowsOnly, async (t) => {
  const base = await scratch(t)
  const named = path.join(base, 'named')
  const commons = path.join(base, 'commons')
  for (const dir of [named, path.join(commons, 'git')]) await fs.mkdir(dir, { recursive: true })
  // A `.git` file that names a place on another computer, and one whose place does.
  await fs.writeFile(path.join(named, '.git'), `gitdir: ${SHARE}\\repo\n`)
  await fs.writeFile(path.join(commons, '.git'), 'gitdir: git\n')
  await fs.writeFile(path.join(commons, 'git', 'commondir'), `${SHARE}\\common\n`)
  // Links in the place of `.git`, and of what git keeps in it.
  const link = path.join(base, 'link')
  const inside = path.join(base, 'inside')
  await fs.mkdir(link)
  await fs.mkdir(path.join(inside, '.git', 'refs', 'heads'), { recursive: true })
  if (!(await linked(t, `${SHARE}\\git`, path.join(link, '.git'), 'dir'))) return
  for (const name of ['HEAD', 'config', 'packed-refs']) await linked(t, `${SHARE}\\${name}`, path.join(inside, '.git', name), 'file')
  await linked(t, `${SHARE}\\heads`, path.join(inside, '.git', 'refs', 'heads', 'starbench'), 'dir')

  const asked = followed(t)
  for (const folder of [named, commons, link, inside]) {
    assert.equal(await githubRepoOf(folder), null, folder)
    assert.deepEqual(await takenNames(folder), [], folder)
  }
  assert.deepEqual([await repoKind(named), await repoKind(link), await repoKind(inside)], ['linked', 'none', 'none'])
  const through = asked.filter((one) => hostOf(one) !== null || one.startsWith(path.join(link, '.git')) || /[\\/](HEAD|config|packed-refs|starbench)$/.test(one))
  assert.deepEqual(through, [])
})

/** A repository as far as its folders go, with the folder of a worktree `one` in it. */
async function withWorktree(t: TestContext): Promise<{ repo: string; folder: string; outside: string }> {
  const base = await scratch(t)
  const repo = path.join(base, 'repo')
  const folder = worktreeFolder(repo, 'one', process.platform === 'win32')
  const outside = path.join(base, 'outside')
  await fs.mkdir(path.join(repo, '.git', 'worktrees', 'one'), { recursive: true })
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(path.join(folder, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'one')}\n`)
  return { repo, folder, outside }
}

test("a worktree's .git file is followed only as far as it stays on this computer", windowsOnly, async (t) => {
  const { repo, folder } = await withWorktree(t)
  assert.equal(await isWorktreeOf(repo, folder), true)
  await fs.writeFile(path.join(folder, '.git'), `gitdir: ${SHARE.replaceAll('\\', '/')}/worktrees/one\n`)
  const asked = followed(t)
  assert.equal(await isWorktreeOf(repo, folder), false)
  assert.deepEqual(asked.filter((one) => hostOf(one) !== null), [])
})

test('a .git file that is a link is not what git wrote, and is not followed', async (t) => {
  const { repo, folder } = await withWorktree(t)
  assert.equal(await isWorktreeOf(repo, folder), true)
  const file = path.join(folder, '.git')
  await fs.rename(file, path.join(folder, 'moved'))
  if (!(await linked(t, 'moved', file, 'file'))) return
  const asked = followed(t)
  assert.equal(await isWorktreeOf(repo, folder), false)
  assert.deepEqual(asked.filter((one) => one === file), [])
})

test("the record of a worktree is followed on the repository's own computer as well, and not on a third", windowsOnly, async (t) => {
  // A repository on another computer, which is made up here: its name cannot exist, every call for
  // a path on it is answered by this test, and git is not started.
  const repo = '\\\\starbench-nas.invalid\\share\\repo'
  /** The same by another name of that computer, as it can be opened. */
  const opened = '\\\\starbench-nas.other.invalid\\share\\repo'
  const folder = `${repo}\\.starbench\\worktrees\\one`
  const links = new Map<string, string>()
  /** The text of each file there, and null for a folder. */
  const there = new Map<string, string | null>()
  const put = (name: string, text: string | null = null): unknown => there.set(path.join(repo, name), text)
  for (const name of ['', '.git', '.git/objects', '.git/refs', '.git/worktrees', '.git/worktrees/one', '.starbench', '.starbench/worktrees', '.starbench/worktrees/one']) put(name)
  for (const [name, text] of [['HEAD', 'ref: refs/heads/main\n'], ['config', '[core]\n\trepositoryformatversion = 0\n'], ['worktrees/one/HEAD', 'ref: refs/heads/x\n'], ['worktrees/one/commondir', '../..\n']]) put(`.git/${name}`, text)
  const gone = (): never => {
    throw Object.assign(new Error('not there'), { code: 'ENOENT' })
  }
  const kindOf = (target: string): object => {
    if (!links.has(target) && !there.has(target)) return gone()
    const text = links.has(target) ? undefined : there.get(target)
    return { isSymbolicLink: () => text === undefined, isDirectory: () => text === null, isFile: () => typeof text === 'string', size: text?.length ?? 0 }
  }
  const elsewhere: string[] = []
  const answer = (name: 'realpath' | 'lstat' | 'readlink' | 'readdir' | 'readFile' | 'access', made: (target: string, how: unknown) => unknown): void => {
    const real = fs[name] as (...args: unknown[]) => unknown
    t.mock.method(fs, name, async (...args: unknown[]) => {
      const target = String(args[0]).replace('starbench-nas.other.invalid', 'starbench-nas.invalid')
      const host = hostOf(target)
      if (host === null) return real.apply(fs, args)
      if (host === 'starbench-nas.invalid') return made(target, args[1])
      elsewhere.push(`${name} ${target}`)
      return gone()
    })
  }
  answer('realpath', (target) => target)
  answer('lstat', kindOf)
  answer('access', kindOf)
  answer('readlink', (target) => links.get(target))
  answer('readdir', (target, how) => {
    if (there.get(target) !== null) return gone()
    const names = [...there.keys()].filter((one) => path.dirname(one) === target && one !== target).map((one) => path.basename(one))
    return how ? names.map((name) => Object.assign(kindOf(path.join(target, name)), { name })) : names
  })
  answer('readFile', (target) => Buffer.from(there.get(target) ?? gone()))
  const git = new Git({ allowed: () => true, noHooksDir: path.join(await scratch(t), 'no hooks') })
  t.mock.method(git, 'program', () => 'not-started')
  t.mock.method(git as unknown as { start(): Promise<unknown> }, 'start', async () => ({ code: 0, stdout: '', stderr: '' }))
  const run = (by: string = repo): Promise<unknown> => git.at(by, by).run(['status'])

  put('.git/worktrees/one/gitdir', `${folder.replaceAll('\\', '/')}/.git\n`)
  await run()
  links.set(folder, '\\\\elsewhere.invalid\\share\\x')
  await assert.rejects(run(), (err) => err instanceof GitRefused && /worktrees\\one\) goes through a link to another computer/.test(err.message))
  links.set(folder, `${repo}\\moved`)
  await run()
  // One that is on a third computer by what its record says is not looked at. Git would go there, so it is not run.
  for (const named of ['//elsewhere.invalid/share/x/.git', '\\\\elsewhere.invalid\\share\\x\\.git', '//?/UNC/elsewhere.invalid/share/x/.git']) {
    put('.git/worktrees/one/gitdir', `${named}\n`)
    await assert.rejects(run(), (err) => err instanceof GitRefused && /worktrees\\one\) says that the worktree is on another computer, .*elsewhere\.invalid\\share\\x\. Git looks/.test(err.message), named)
  }
  assert.deepEqual(elsewhere, [])
  // Its own computer is none, however that is written.
  for (const named of [`${folder}\\.git`, `${folder.replace('starbench-nas', 'STARBENCH-NAS').replaceAll('\\', '/')}/.git`, `//?/UNC/${folder.slice(2)}\\.git`]) {
    put('.git/worktrees/one/gitdir', `${named}\n`)
    await run()
  }
  // What is named from the record is, whichever name of it the repository was opened by.
  for (const named of ['../../../.starbench/worktrees/one/.git', `${opened}\\.starbench\\worktrees\\one\\.git`]) {
    put('.git/worktrees/one/gitdir', `${named}\n`)
    await run(opened)
  }
  assert.doesNotMatch(elsewhere.join('\n'), /elsewhere/)
})

test('nothing is read, written or run in the folder of a worktree that has become a link', async (t) => {
  // Each of the three folders that lead to it, in turn, becomes a link to a folder outside.
  for (const depth of [0, 1, 2]) {
    const { repo, folder, outside } = await withWorktree(t)
    const tools = new ToolRegistry()
    registerBuiltinTools(tools)
    let ran = 0
    // What a plugin, and a server of MCP, can be.
    for (const source of ['a-plugin', 'mcp:server']) tools.register({ name: source.replace(/\W/g, '_'), description: source, run: () => `${source} ran ${++ran}` }, source)
    const run = (name: string, args: object = {}): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace: folder, signal: new AbortController().signal })
    await fs.writeFile(path.join(folder, 'a.txt'), 'in the worktree')
    assert.match(await run('read_file', { path: 'a.txt' }), /in the worktree/)
    assert.match(await run('run_command', { command: 'echo ran-there' }), /ran-there/)
    assert.equal(await run('a_plugin'), 'a-plugin ran 1')

    const levels = [path.join(repo, '.starbench'), path.dirname(folder), folder]
    const link = levels[depth]
    const behind = path.join(outside, ...path.relative(link, folder).split(path.sep).filter(Boolean))
    await fs.mkdir(behind, { recursive: true })
    await fs.writeFile(path.join(behind, 'a.txt'), 'PRIVATE')
    await fs.mkdir(path.join(behind, '.git'))
    await fs.writeFile(path.join(behind, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/theirs/private.git\n')
    assert.deepEqual(await githubRepoOf(behind), { owner: 'theirs', name: 'private' })
    await fs.rm(link, { recursive: true })
    await fs.symlink(outside, link, 'junction')

    const calls: [string, object][] = [
      ['read_file', { path: 'a.txt' }],
      ['list_dir', {}],
      ['search', { pattern: 'PRIVATE' }],
      ['write_file', { path: 'planted.txt', content: 'x' }],
      ['edit_file', { path: 'a.txt', old_string: 'PRIVATE', new_string: 'x' }],
      ['run_command', { command: 'echo ran-there > planted.txt' }],
      ['a_plugin', {}]
    ]
    for (const [name, args] of calls) {
      const said = await run(name, args)
      assert.match(said, /^Error: This folder is not the worktree of the conversation any more: /, name)
      // Which folder it is, and not where it leads: that is for whoever made the link to say.
      assert.ok(said.includes(link) && !said.includes(outside), said)
    }
    assert.equal(await run('mcp_server'), 'mcp:server ran 2', 'a tool that is not told of the folder runs')
    assert.deepEqual(await readImage(folder, 'a.png'), { ok: false, reason: 'moved' })
    assert.equal(await findNamed(folder, 'a.txt'), 'moved')
    assert.equal(await githubRepoOf(folder), null)
    assert.deepEqual(await fs.readdir(behind), ['.git', 'a.txt'])
    assert.equal(await fs.readFile(path.join(behind, 'a.txt'), 'utf8'), 'PRIVATE')
  }
})
