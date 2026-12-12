// How a worktree is made, tried with git itself, and what is left alone as that fails. The other
// tests of worktrees that run git are in the files whose names begin like this one's, and the
// pure parts in test/worktree.test.ts. They take a while, and each file is run beside the others.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Explained, Git } from '../src/main/git.ts'
import type { GitAt } from '../src/main/git.ts'
import { Worktrees, takenNames } from '../src/main/worktrees.ts'
import { EXCLUDE_LINE } from '../src/shared/worktree.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { linkKinds } from './links.ts'
import { answering, appBranches, AS_IT_WAS, commitUnwritable, exists, explained, feed, forShell, meddling, oldGit, onADrive, places, program, scratch, usedBy, whereIs, withGit, worktree, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

/** Git that cannot list them, as where another program holds one of its files open. */
const blindGit = (s: Scratch): Git => answering(s, { 'worktree list': { code: 128, stdout: '', stderr: 'fatal: failed to read' } })

test('a worktree is made inside the repository, on a git branch of its own, and git does not see it from the main folder', withGit, async (t) => {
  const s = await scratch(t)
  // Changed and not committed in the main folder: a worktree starts from the last commit and has none of it.
  await s.put(s.repo, 'a.txt', 'AAA\nnot committed\n')
  await s.put(s.repo, 'loose.txt', 'not committed\n')
  const head = s.raw(s.repo, 'rev-parse', 'HEAD').trim()

  const info = await s.worktrees.create(s.repo, '1125-1')
  assert.deepEqual(info, { repo: s.repo, name: '1125-1', base: head })
  const folder = s.worktrees.folderOf(info)
  assert.equal(folder, path.join(s.repo, '.starbench', 'worktrees', '1125-1'))
  assert.equal(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), 'AAA\n')
  assert.equal(await exists(path.join(folder, 'loose.txt')), false)
  assert.equal(s.raw(folder, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'starbench/1125-1')
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD').trim(), head)

  // The main folder shows its own two changes and nothing of the app's folder; `git add -A` there takes none of it in.
  assert.deepEqual(s.raw(s.repo, 'status', '--porcelain').split(/\r?\n/).filter(Boolean).sort(), [' M a.txt', '?? loose.txt'])
  s.raw(s.repo, 'add', '-A')
  assert.deepEqual(s.raw(s.repo, 'diff', '--cached', '--name-only').trim().split(/\r?\n/).sort(), ['a.txt', 'loose.txt'])

  await s.worktrees.create(s.repo, '1125-2')
  const exclude = await fs.readFile(path.join(s.repo, '.git', 'info', 'exclude'), 'utf8')
  assert.equal(exclude.split(/\r?\n/).filter((line) => line === EXCLUDE_LINE).length, 1)
  assert.deepEqual(await takenNames(s.repo), ['1125-1', '1125-2'])

  await assert.rejects(s.worktrees.create(s.repo, '1125-1'), /there already/)
  for (const name of ['', 'Fix Rail', '-x', '..', 'a/b', 'nul']) await assert.rejects(s.worktrees.create(s.repo, name), /small letters/, name)
  // A git branch left of an earlier worktree keeps its name taken, also once git has put the branches into one file.
  await fs.rm(folder, { recursive: true, force: true })
  await assert.rejects(s.worktrees.create(s.repo, '1125-1'), /git branch starbench\/1125-1 is there already/)
  s.raw(s.repo, 'pack-refs', '--all')
  assert.deepEqual(await takenNames(s.repo), ['1125-1', '1125-2'])
})

test('a worktree that git alone makes for the other tests is as one that the app makes', withGit, async (t) => {
  /** Each file in the repository by then, with what is in it. What is in the index tells when the files were written, and the objects are the same as it. */
  const made = async (make: (s: Scratch, name: string) => Promise<WorktreeInfo>): Promise<Record<string, string>> => {
    const s = await scratch(t)
    const head = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
    const before = new Set(await fs.readdir(s.repo, { recursive: true }))
    for (const name of ['one', 'two']) assert.deepEqual(await make(s, name), { repo: s.repo, name, base: head })
    const found: Record<string, string> = {}
    for (const name of await fs.readdir(s.repo, { recursive: true })) {
      if (/^\.git[\\/]objects[\\/]/.test(name)) continue
      const file = path.join(s.repo, name)
      const isFile = (await fs.stat(file)).isFile()
      const text = isFile && path.basename(name) !== 'index' ? (await fs.readFile(file)).toString('latin1') : ''
      found[`${before.has(name) ? '' : 'new: '}${name}${isFile ? '' : '/'}`] = text.replaceAll(s.root, 'ROOT').replaceAll(forShell(s.root), 'ROOT').replaceAll(head, 'HEAD').replace(/> \d+ [+-]\d{4}/g, '> now')
    }
    return found
  }
  const byApp = await made((s, name) => s.worktrees.create(s.repo, name))
  assert.ok(Object.keys(byApp).some((name) => /^new: \.starbench[\\/]worktrees[\\/]one[\\/]\.git$/.test(name)), Object.keys(byApp).join(', '))
  assert.deepEqual(await made(worktree), byApp)
})

test('git is told to leave the folder of the app alone, and nothing else that it is told changes', withGit, async (t) => {
  const s = await scratch(t)
  const file = path.join(s.repo, '.git', 'info', 'exclude')
  const added = (eol: string): string => `# Added by StarBench: the worktrees it makes lie in this folder.${eol}${EXCLUDE_LINE}${eol}`
  const seen = (): string => s.raw(s.repo, 'status', '--porcelain', '--untracked-files=all')
  const make = async (): Promise<Buffer> => {
    const info = await s.worktrees.create(s.repo, 'one')
    assert.equal(seen(), '')
    assert.equal((await s.worktrees.remove(info)).kind, 'removed')
    return fs.readFile(file)
  }
  /** The same step alone, with something there to be seen: a whole worktree for each of these takes a while. */
  const tell = async (): Promise<Buffer> => {
    await s.worktrees['keepOutOfSight'](s.repo)
    assert.equal(seen(), '')
    return fs.readFile(file)
  }
  await s.put(path.join(s.repo, '.starbench', 'worktrees'), 'x.txt', 'x\n')
  // Chinese in GBK, bytes that are no text at all, line ends of both kinds, and none at the end.
  const gbk = Buffer.from([0x23, 0x20, 0xb9, 0xfd, 0xc2, 0xcb, 0x0a, 0xb2, 0xe2, 0xca, 0xd4, 0x2f])
  const texts: [Buffer, string][] = [
    [Buffer.alloc(0), added('\n')],
    [Buffer.from('*.log\n'), added('\n')],
    [Buffer.from('*.log'), `\n${added('\n')}`],
    [Buffer.from('*.log\r\n*.tmp\r\n'), added('\r\n')],
    [Buffer.from('*.log\r\n*.tmp'), `\r\n${added('\r\n')}`],
    [gbk, `\n${added('\n')}`],
    [Buffer.concat([gbk, Buffer.from('\n')]), added('\n')],
    [Buffer.from([0xff, 0xfe, 0x00, 0x80, 0x0a]), added('\n')],
    [Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0x0a]), added('\n')]
  ]
  // None of these says it: git takes them for something else.
  for (const line of [`# ${EXCLUDE_LINE}`, ` ${EXCLUDE_LINE}`, `${EXCLUDE_LINE}x`, `${EXCLUDE_LINE}\t`, `x${EXCLUDE_LINE}`, `!${EXCLUDE_LINE}`]) texts.push([Buffer.from(`${line}\n`), added('\n')])
  for (const [i, [before, more]] of texts.entries()) {
    await fs.writeFile(file, before)
    assert.equal(seen(), '?? .starbench/worktrees/x.txt\n', JSON.stringify(before.toString('latin1')))
    const told = i === 0 || before === gbk ? make : tell
    assert.deepEqual(await told(), Buffer.concat([before, Buffer.from(more)]), JSON.stringify(before.toString('latin1')))
    // Once it is there, nothing is written any more.
    const stat = await fs.stat(file, { bigint: true })
    await told()
    assert.equal((await fs.stat(file, { bigint: true })).mtimeNs, stat.mtimeNs)
  }
  // Written by hand, with what git takes off: all of these say it.
  for (const line of [EXCLUDE_LINE, `${EXCLUDE_LINE}  \r\n`, `*.log\r\n${EXCLUDE_LINE}\r\n\r\n`]) {
    await fs.writeFile(file, line)
    assert.equal((await tell()).toString(), line)
  }
  // The folder it lies in is made where it is not there.
  await fs.rm(path.dirname(file), { recursive: true })
  assert.equal((await make()).toString(), added('\n'))
})

test('no worktree is made where git cannot be told to leave the folder of the app alone, and that is said', withGit, async (t) => {
  const s = await scratch(t)
  const { app, outside } = await places(s)
  const info = path.join(s.repo, '.git', 'info')
  const file = path.join(info, 'exclude')
  const nothing = async (): Promise<void> => {
    assert.equal(await exists(app), false)
    assert.equal(appBranches(s), '')
  }

  // Behind a link, nothing is written. Where it leads to is found on this computer, and can say it already.
  const aside = path.join(s.root, 'aside')
  await fs.rename(info, aside)
  await fs.writeFile(path.join(outside, 'exclude'), '*.log\n')
  await fs.symlink(outside, info, 'junction')
  const byLink = explained(/^The worktree was not made: .*info is a link to .*outside\. The line \/\.starbench\/ has to be in \.git\/info\/exclude/)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), byLink)
  assert.equal(await fs.readFile(path.join(outside, 'exclude'), 'utf8'), '*.log\n')
  await nothing()
  await fs.rm(path.join(outside, 'exclude'))
  await assert.rejects(s.worktrees.create(s.repo, 'one'), byLink)
  assert.deepEqual(await fs.readdir(outside), [])
  await nothing()
  await fs.writeFile(path.join(outside, 'exclude'), `*.log\n${EXCLUDE_LINE}\n`)
  assert.equal((await s.worktrees.remove(await s.worktrees.create(s.repo, 'one'))).kind, 'removed')
  assert.equal(await fs.readFile(path.join(outside, 'exclude'), 'utf8'), `*.log\n${EXCLUDE_LINE}\n`)
  await fs.rm(info)
  await fs.rename(aside, info)

  // It cannot be written. Where it says it already, that does not matter.
  await fs.writeFile(file, '*.log\n')
  await fs.chmod(file, 0o444)
  if (await fs.appendFile(file, '').then(() => false, () => true)) {
    const unwritten = explained(/^The worktree was not made: the line \/\.starbench\/ has to be in .*exclude, so that .* It may be read-only, in use by another program, or no file\./)
    await assert.rejects(s.worktrees.create(s.repo, 'one'), unwritten)
    assert.equal(await fs.readFile(file, 'utf8'), '*.log\n')
    await nothing()
    await fs.chmod(file, 0o644)
    await fs.writeFile(file, EXCLUDE_LINE)
    await fs.chmod(file, 0o444)
    assert.equal((await s.worktrees.remove(await s.worktrees.create(s.repo, 'one'))).kind, 'removed')
  }
  await fs.chmod(file, 0o644)
  await nothing()
})

test('nothing is added to a file of git\'s that has another name as well: it would be added to under that name too', withGit, async (t) => {
  const s = await scratch(t)
  const { app, outside } = await places(s)
  const file = path.join(s.repo, '.git', 'info', 'exclude')
  const other = path.join(outside, 'the rules of somebody')
  await fs.rm(file, { force: true })
  await fs.writeFile(other, '*.log\n')
  // One file under two names. Not every drive has that.
  if (await fs.link(other, file).then(() => false, () => true)) return t.skip('no hard links on this drive')
  assert.equal((await fs.stat(file)).nlink, 2)
  const byNames = explained(/^The worktree was not made: .*exclude has another name as well \(a hard link\)\. The line \/\.starbench\/ has to be in it, .* Add that line to the file yourself, and try again\.$/)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), byNames)
  assert.equal(await fs.readFile(other, 'utf8'), '*.log\n')
  assert.equal(await exists(app), false)
  assert.equal(appBranches(s), '')
  // Where it says it already, nothing is to be written, and the worktree is made.
  await fs.writeFile(other, `*.log\n${EXCLUDE_LINE}\n`)
  assert.equal((await s.worktrees.remove(await s.worktrees.create(s.repo, 'one'))).kind, 'removed')
  assert.equal(await fs.readFile(other, 'utf8'), `*.log\n${EXCLUDE_LINE}\n`)
  // With the other name gone it is a file like any other, and is added to, once.
  await fs.writeFile(file, '*.log')
  await fs.rm(other)
  assert.equal((await fs.stat(file)).nlink, 1)
  const added = `*.log\n# Added by StarBench: the worktrees it makes lie in this folder.\n${EXCLUDE_LINE}\n`
  for (const name of ['one', 'two']) {
    assert.equal((await s.worktrees.remove(await s.worktrees.create(s.repo, name))).kind, 'removed')
    assert.equal(await fs.readFile(file, 'utf8'), added)
  }
})

test('the file that git is told in is opened once to be added to, and looked at by what was opened', async () => {
  // Read from the code: what lies at a name can change between a look at the name and a write by it.
  const code = (await fs.readFile(path.resolve('src/main/worktrees.ts'), 'utf8')).replace(/\r\n/g, '\n')
  const telling = code.slice(code.indexOf('  private async keepOutOfSight(repo: string)'), code.indexOf('  /** The git branch the main folder is on; null while it is on none. */'))
  assert.ok(telling.length > 500, 'found')
  let at = 0
  for (const step of [
    "const handle = await fs.open(file, 'a+')",
    'const opened = await handle.stat()',
    'if (!opened.isFile()) throw notToldIn(file)',
    'const bytes = await handle.readFile()',
    'if (keepsOut(bytes)) return',
    'if (since) throw notToldByLink(since)',
    'if (opened.nlink > 1) throw notToldByNames(file)',
    'await handle.appendFile(',
    'await handle.close()'
  ]) {
    const found = telling.indexOf(step, at)
    assert.ok(found >= at, step)
    at = found + step.length
  }
  // Nothing is written by the name.
  assert.equal(/fs\.(appendFile|writeFile)\(/.test(telling), false)
})

test('no worktree is made where nobody can tell which folders git goes to, and one that is there can still go', { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }, async (t) => {
  const s = await scratch(t)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD:a.txt').trim()
  feed(s, s.repo, Buffer.concat([Buffer.from(`100644 ${id}\tdocs/`), Buffer.from([0xb9, 0xfd]), Buffer.from('/x.txt\0')]), 'update-index', '-z', '--add', '--index-info')
  s.raw(s.repo, 'commit', '-q', '-m', 'an old name')
  const said = explained(/^Git was not run: .*index is an index, .* the name of a folder in it is not in UTF-8: docs\/.*\/x\.txt\. .*delete the folder of that worktree by hand/)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), said)
  assert.deepEqual([await exists(path.join(s.repo, '.starbench')), appBranches(s), worktreesOf(s)], [false, '', ['repo']])

  // As an earlier version made one.
  const info = { repo: s.repo, name: 'one', base: s.raw(s.repo, 'rev-parse', 'HEAD').trim() }
  const folder = s.worktrees.folderOf(info)
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'starbench/one', folder)
  s.raw(folder, 'commit', '-q', '--allow-empty', '-m', 'work')
  await assert.rejects(s.worktrees.state(info), said)
  for (const discard of [false, true]) await assert.rejects(s.worktrees.remove(info, { discard }), said)
  assert.equal(await exists(path.join(folder, 'a.txt')), true)
  // As the person is told to: it goes once its folder is gone, and its commit only on their word.
  await fs.rm(folder, { recursive: true })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 0, commits: 1 })
  assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  assert.deepEqual([appBranches(s), worktreesOf(s)], ['', ['repo']])
})

test('a worktree of a repository with no file in it has an index as well', withGit, async (t) => {
  const s = await scratch(t)
  s.raw(s.repo, 'rm', '-q', 'a.txt')
  s.raw(s.repo, 'commit', '-q', '-m', 'empty')
  const info = await s.worktrees.create(s.repo, 'one')
  await s.put(s.worktrees.folderOf(info), 'b.txt', 'B\n')
  assert.equal((await s.worktrees.merge(info, 'b')).kind, 'merged')
  assert.equal(await fs.readFile(path.join(s.repo, 'b.txt'), 'utf8'), 'B\n')
})

test('two pieces of work in one repository go one after the other', withGit, async (t) => {
  const s = await scratch(t)
  // Asked for at the same moment, the second waits for the first: both make their worktree, and neither finds the other half done.
  const [one, two] = await Promise.all([s.worktrees.create(s.repo, 'one'), s.worktrees.create(s.repo, 'two')])
  await s.put(s.worktrees.folderOf(one), 'b.txt', 'B\n')
  await s.put(s.worktrees.folderOf(two), 'c.txt', 'C\n')
  const [first, second] = await Promise.all([s.worktrees.merge(one, 'add b'), s.worktrees.merge(two, 'add c')])
  assert.deepEqual([first.kind, second.kind], ['merged', 'merged'])
  assert.deepEqual([await exists(path.join(s.repo, 'b.txt')), await exists(path.join(s.repo, 'c.txt'))], [true, true])
  // The second found the main folder moved on by the first, and took that in before its own work went over.
  assert.equal(second.kind === 'merged' && second.commits, 2)
})

test('what stops a worktree from being made is said to the person in the language of the app as well', withGit, async (t) => {
  const s = await scratch(t)
  const chinese = /[\u4e00-\u9fff]/
  const told = (said: RegExp) => (err: unknown): boolean => {
    assert.ok(err instanceof Explained, String(err))
    assert.match(err.message, said)
    assert.doesNotMatch(err.message, chinese)
    assert.match(err.told, chinese)
    return true
  }
  await assert.rejects(s.worktrees.create(s.repo, 'Not A Name'), told(/small letters/))
  await assert.rejects(s.worktrees.create(s.root, 'one'), told(/not a git repository/))
  const info = await s.worktrees.create(s.repo, 'one')
  await assert.rejects(s.worktrees.create(s.repo, 'one'), told(/there already/))
  await assert.rejects(s.worktrees.create(s.worktrees.folderOf(info), 'two'), told(/itself a worktree/))
  await fs.rm(s.worktrees.folderOf(info), { recursive: true, force: true })
  await assert.rejects(s.worktrees.create(s.repo, 'one'), told(/git branch starbench\/one is there already/))
  const empty = path.join(s.root, 'empty')
  await fs.mkdir(empty)
  s.raw(empty, 'init', '-q', '-b', 'main', '.')
  s.allowed.add(empty)
  await assert.rejects(s.worktrees.create(empty, 'one'), told(/no commit yet/))
})

test(
  'a worktree that cannot be made for the length of a path says so, and nothing is left of it',
  { skip: !program ? 'git is not installed' : process.platform !== 'win32' ? 'the limit is one of Windows' : false },
  async (t) => {
    const s = await scratch(t)
    // A file whose path fits where the repository lies and no longer fits inside a worktree of it, which lies some thirty letters deeper.
    const room = 250 - s.repo.length - '\\f.txt'.length - 1
    if (room < 1 || room > 240) return t.skip('the folder of the test lies too deep, or not deep enough, for a path of that length')
    await s.put(path.join(s.repo, 'd'.repeat(room)), 'f.txt', 'x\n')
    s.raw(s.repo, 'add', '.')
    s.raw(s.repo, 'commit', '-q', '-m', 'a long path')

    await assert.rejects(s.worktrees.create(s.repo, 'one'), /longer than Windows takes[\s\S]*core\.longpaths/)
    assert.equal(await exists(path.join(s.repo, '.starbench')), false)
    assert.equal(appBranches(s), '')
    assert.deepEqual(await takenNames(s.repo), [])
  }
)

// `.starbench`, `worktrees` in it and the worktree's own folder can each be a link that leads out
// of the repository: a commit can hold one, and git makes it where its settings say so, also in a
// pull, which puts it in the place of a folder git ignores. What lies behind it is somebody else's.

test('no worktree is made where a folder it would lie in is a link, and nothing is made where that leads', withGit, async (t) => {
  for (const at of ['.starbench', 'worktrees'] as const) {
    const s = await scratch(t)
    const { app, holder, outside } = await places(s)
    const link = at === '.starbench' ? app : holder
    if (link === holder) await fs.mkdir(app)
    await fs.symlink(outside, link, 'junction')
    await assert.rejects(s.worktrees.create(s.repo, 'one'), explained(/^The worktree was not made: .* is a link to .*outside/))
    assert.deepEqual(await fs.readdir(outside), [], `nothing is made behind ${at}`)
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true, 'the link stays')
    const behind = link === holder ? outside : path.join(outside, 'worktrees')
    await fs.mkdir(path.join(behind, 'theirs'), { recursive: true })
    assert.deepEqual(await takenNames(s.repo), [], 'what lies behind the link is not listed')
    await fs.rm(path.join(outside, link === holder ? 'theirs' : 'worktrees'), { recursive: true })
    const exclude = await fs.readFile(path.join(s.repo, '.git', 'info', 'exclude'), 'utf8').catch(() => '')
    assert.doesNotMatch(exclude, /starbench/, 'it is found before anything is written')

    // One that leads nowhere is a link as well: what is made by way of it would make the folder it names.
    await fs.rm(link)
    await fs.symlink(path.join(s.root, 'gone'), link, 'junction')
    await assert.rejects(s.worktrees.create(s.repo, 'one'), explained(/is a link to .*gone/))
    assert.equal(await exists(path.join(s.root, 'gone')), false)

    // Where it leads is told as the link itself says it. It is not followed for that, here to
    // another link: what it names can be on another computer. A repository writes there what it
    // likes: what does not show is left out of what is told, and so is the end of something long.
    await fs.rm(link)
    const middle = path.join(s.root, 'middle')
    await fs.symlink(outside, middle, 'junction')
    await fs.symlink(middle, link, 'junction')
    await assert.rejects(s.worktrees.create(s.repo, 'one'), explained(/is a link to .*middle, and/))
    await fs.rm(link)
    const turned = String.fromCharCode(0x202e)
    await fs.symlink(path.join(s.root, `${turned}odd`, 'x'.repeat(200)), link, 'junction')
    const said = await s.worktrees.create(s.repo, 'one').catch((err: unknown) => err)
    assert.ok(said instanceof Explained)
    for (const words of [said.message, said.told]) {
      assert.equal(words.includes(turned), false)
      assert.match(words, / odd.*x{20,}…/)
    }
    assert.ok(said.told.length < 700)

    // With the link out of the way it is made as ever.
    await fs.rm(link)
    const info = await s.worktrees.create(s.repo, 'one')
    assert.equal(await fs.readFile(path.join(s.worktrees.folderOf(info), 'a.txt'), 'utf8'), 'AAA\n')
  }
})

test('a file in the way of the folders of the worktrees is told as one, and a name that anything has is taken', withGit, async (t) => {
  const s = await scratch(t)
  const { app, holder } = await places(s)
  // What a repository with a link there looks like where git makes none: a file that holds where it would lead.
  await s.put(app, 'worktrees', '../outside')
  await assert.rejects(s.worktrees.create(s.repo, 'one'), explained(/worktrees is there already, and is no folder/))
  assert.equal(await fs.readFile(holder, 'utf8'), '../outside')

  await fs.rm(holder)
  await s.put(holder, 'one', 'a file')
  await fs.symlink(path.join(s.root, 'gone'), path.join(holder, 'two'), 'junction')
  assert.deepEqual(await takenNames(s.repo), ['one', 'two'])
  // Found before anything is written. The link leads nowhere, and is not followed to find that out.
  const exclude = path.join(s.repo, '.git', 'info', 'exclude')
  await fs.writeFile(exclude, '')
  for (const name of ['one', 'two']) await assert.rejects(s.worktrees.create(s.repo, name), explained(/there already/))
  assert.equal(await fs.readFile(path.join(holder, 'one'), 'utf8'), 'a file')
  assert.equal(await fs.readFile(exclude, 'utf8'), '')
})

test('git is given as long to tell which worktrees it knows as to make one', withGit, async (t) => {
  // It looks at the place of each for both, and a drive that is not connected can take long to answer.
  const s = await scratch(t)
  const given = new Map<string, number | undefined>()
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const noted = (args: readonly string[], opts?: { timeoutMs?: number }): void => void given.set(args.slice(0, 2).join(' '), opts?.timeoutMs)
    return {
      run: (args, opts) => {
        noted(args, opts)
        return real.run(args, opts)
      },
      read: (args, opts) => {
        noted(args, opts)
        return real.read(args, opts)
      }
    }
  }
  await new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git }).create(s.repo, 'one')
  assert.ok(given.get('worktree add'))
  assert.equal(given.get('worktree list'), given.get('worktree add'))
})

test('no worktree is made where git still knows one, whose folder is gone, and git keeps what it knows', withGit, async (t) => {
  for (const age of ['new', 'old'] as const) {
    const s = await scratch(t)
    const worktrees = age === 'old' ? new Worktrees({ whereIs, usedBy, git: oldGit(s) }) : s.worktrees
    const { app, holder } = await places(s)
    const exclude = path.join(s.repo, '.git', 'info', 'exclude')
    const before = await fs.readFile(exclude, 'utf8')
    // The person made it, on a git branch of theirs: nothing else tells that the name is taken.
    s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', path.join(holder, 'one'))
    await fs.rm(app, { recursive: true })
    const linked = path.join(s.root, 'via link')
    await fs.symlink(s.repo, linked, 'junction')
    s.allowed.add(linked)
    let way = ''
    for (const repo of [s.repo, linked]) {
      await assert.rejects(worktrees.create(repo, 'one'), (err: unknown) => {
        explained(/^The worktree was not made: git still knows one at .*\/one, whose folder is gone\. Choose another name, or .*\(git worktree remove ".*\/one"\)/)(err)
        const { told } = err as Explained
        assert.match(told, /^没有建这个 worktree：git 还记着这个位置上以前的一个 worktree（.*\/one），它的文件夹已经不在了。换一个名字；/)
        way = /\ngit worktree remove "(.*)"$/.exec(told)?.[1] ?? ''
        return true
      })
    }
    assert.deepEqual(worktreesOf(s), ['one, not found', 'repo'])
    assert.equal(appBranches(s), '')
    assert.equal(await exists(app), false)
    assert.equal(await fs.readFile(exclude, 'utf8'), before)

    // Git that cannot list them refuses by itself. What it knows stays then too.
    await assert.rejects(new Worktrees({ whereIs, usedBy, git: blindGit(s) }).create(s.repo, 'one'), /already registered worktree/)
    assert.deepEqual(worktreesOf(s), ['one, not found', 'repo'])
    assert.equal(appBranches(s), '')
    assert.equal(await exists(app), false)

    // Another name is free, and so is this one after the command that was told.
    await worktrees.create(s.repo, 'two')
    s.raw(s.repo, 'worktree', 'remove', way)
    await worktrees.create(s.repo, 'one')
    assert.deepEqual(worktreesOf(s), ['one', 'repo', 'two'])
    assert.equal(appBranches(s), 'starbench/one starbench/two')
  }
})

test('a folder that comes to lie at the place of a new worktree while it is made is left alone', withGit, async (t) => {
  // After the look at the place, and before anything is made there.
  const early = await scratch(t)
  const place = path.join(early.repo, '.starbench', 'worktrees', 'one')
  const late = new Worktrees({ whereIs, usedBy, git: meddling(early, 'show-ref', 'after', () => early.put(place, 'theirs.txt', 'kept')) })
  await assert.rejects(late.create(early.repo, 'one'), explained(/there already/))
  assert.equal(await fs.readFile(path.join(place, 'theirs.txt'), 'utf8'), 'kept')
  assert.equal(appBranches(early), '')

  // After git has taken its own folder away again, as it does where a checkout fails. The second
  // time, the folder of the worktrees has become a link by then, and the path leads elsewhere.
  for (const linked of [false, true]) {
    const s = await scratch(t)
    const { holder, outside } = await places(s)
    commitUnwritable(s)
    const meddle = async (): Promise<void> => {
      if (linked) {
        await fs.rm(holder, { recursive: true, force: true })
        await fs.symlink(outside, holder, 'junction')
      }
      await s.put(path.join(holder, 'one'), 'theirs.txt', 'kept')
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, 'worktree add', 'after', meddle) })
    await assert.rejects(worktrees.create(s.repo, 'one'), /invalid path/)
    const theirs = path.join(linked ? outside : holder, 'one', 'theirs.txt')
    assert.equal(await fs.readFile(theirs, 'utf8'), 'kept', linked ? 'behind the link' : 'at the place')
    assert.equal((await fs.lstat(holder)).isSymbolicLink(), linked)
    assert.equal(appBranches(s), '')
  }

  // With nobody else about, nothing is left of it.
  const s = await scratch(t)
  commitUnwritable(s)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), /invalid path/)
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  assert.equal(appBranches(s), '')
})

test('a link that comes to lie there while a worktree is made is not gone through', withGit, async (t) => {
  for (const at of ['.starbench', 'worktrees'] as const) {
    const s = await scratch(t)
    const { app, holder, outside } = await places(s)
    const link = at === '.starbench' ? app : holder
    // After the look for links, and before the folders are made.
    const meddle = async (): Promise<void> => {
      if (link === holder) await fs.mkdir(app)
      await fs.symlink(outside, link, 'junction')
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, 'show-ref', 'after', meddle) })
    await assert.rejects(worktrees.create(s.repo, 'one'), explained(/^The worktree was not made: .* is a link to .*outside/))
    assert.deepEqual(await fs.readdir(outside), [], 'nothing is made behind ' + at)
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true)
    assert.equal(appBranches(s), '')
  }
})

test('where a worktree cannot be made, git forgets that one, and none of the others it does not find', withGit, async (t) => {
  const s = await scratch(t)
  const connect = await onADrive(s)
  const { app, holder } = await places(s)
  const place = path.join(holder, 'one')
  // Git made it, and ended badly all the same. Its folder may be gone by then, or not.
  const badly = (scratched: Scratch, gone: boolean): Git =>
    meddling(scratched, 'worktree add', 'after', async () => {
      if (gone) await fs.rm(place, { recursive: true })
      throw new Error('ended badly')
    })
  for (const gone of [false, true]) {
    await assert.rejects(new Worktrees({ whereIs, usedBy, git: badly(s, gone) }).create(s.repo, 'one'), /ended badly/)
    assert.deepEqual(worktreesOf(s), ['mine, not found', 'repo'], String(gone))
    assert.equal(appBranches(s), '', String(gone))
    assert.equal(await exists(app), false, String(gone))
  }
  // Or it ended before it made anything.
  const early = meddling(s, 'worktree add', 'before', () => Promise.reject(new Error('ended early')))
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: early }).create(s.repo, 'one'), /ended early/)
  assert.deepEqual([worktreesOf(s), appBranches(s), await exists(app)], [['mine, not found', 'repo'], '', false])
  // Git finds something in the folder, and makes none.
  const full = meddling(s, 'worktree add', 'before', () => s.put(place, 'theirs.txt', 'kept'))
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: full }).create(s.repo, 'one'), /already exists/)
  assert.deepEqual(worktreesOf(s), ['mine, not found', 'repo'])
  await fs.rm(app, { recursive: true })

  // Where git could not tell what it knew before, what it knows at that place may be somebody's, and stays.
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: badly({ ...s, git: blindGit(s) }, true) }).create(s.repo, 'one'), /ended badly/)
  assert.deepEqual(worktreesOf(s), ['mine, not found', 'one, not found', 'repo'])
  assert.equal(appBranches(s), 'starbench/one')
  s.raw(s.repo, 'worktree', 'remove', place)
  s.raw(s.repo, 'branch', '-q', '-D', 'starbench/one')

  // The checkout fails, after which git takes away what it made.
  commitUnwritable(s)
  await assert.rejects(s.worktrees.create(s.repo, 'one'), /invalid path/)
  assert.deepEqual(worktreesOf(s), ['mine, not found', 'repo'])
  assert.equal(appBranches(s), '')
  assert.equal(await connect(), AS_IT_WAS)
})

test('as a worktree is taken back that could not be made, nothing is deleted where a link in it leads', withGit, async (t) => {
  const s = await scratch(t)
  const { app, holder, outside } = await places(s)
  const kept = await s.put(outside, 'sub/kept.txt', 'kept')
  for (const [kind, link] of await linkKinds(s.root)) {
    // Something makes the link as soon as git has made the worktree. Git may not have told before which ones it knows.
    for (const git of [s.git, blindGit(s)]) {
      const said = `${kind}, ${git === s.git}`
      const badly = meddling({ ...s, git }, 'worktree add', 'after', async () => {
        await link(outside, path.join(holder, 'one', 'linked'))
        throw new Error('ended badly')
      })
      await assert.rejects(new Worktrees({ whereIs, usedBy, git: badly }).create(s.repo, 'one'), /ended badly/, said)
      assert.equal(await fs.readFile(kept, 'utf8'), 'kept', said)
      assert.deepEqual([worktreesOf(s), appBranches(s), await exists(app)], [['repo'], '', false], said)
    }
  }
})

test("somebody else's worktree at the place is not taken away with one that fails", withGit, async (t) => {
  for (const when of ['before', 'after'] as const) {
    const s = await scratch(t)
    const place = path.join(s.repo, '.starbench', 'worktrees', 'one')
    // Before: git takes the empty folder the app made for its own, and the app's git then says that
    // something is there. After: git took its folder away as the checkout failed, and theirs lies there.
    if (when === 'after') commitUnwritable(s)
    const theirs = async (): Promise<void> => {
      s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'theirs', place, when === 'after' ? 'HEAD~1' : 'HEAD')
      await s.put(place, 'theirs.txt', 'not committed')
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git: meddling(s, 'worktree add', when, theirs) })
    await assert.rejects(worktrees.create(s.repo, 'one'), when === 'before' ? /already exists/ : /invalid path/)
    assert.equal(await fs.readFile(path.join(place, 'theirs.txt'), 'utf8'), 'not committed', when)
    assert.match(s.raw(s.repo, 'worktree', 'list'), /\[theirs\]/, when)
    assert.equal(appBranches(s), '', when)
  }
})

test('what somebody else makes just before git starts is not taken away with a worktree that fails', withGit, async (t) => {
  // A file in the folder made for the worktree: git finds the folder no longer empty, and writes nothing.
  const full = await scratch(t)
  const place = path.join(full.repo, '.starbench', 'worktrees', 'one')
  const late = new Worktrees({ whereIs, usedBy, git: meddling(full, 'worktree add', 'before', () => full.put(place, 'theirs.txt', 'kept')) })
  await assert.rejects(late.create(full.repo, 'one'), /'.*one' already exists/)
  assert.equal(await fs.readFile(path.join(place, 'theirs.txt'), 'utf8'), 'kept')
  assert.equal(appBranches(full), '', 'git had made its branch by then, and it goes')

  // A git branch by the name the worktree's would have, with work of theirs on it.
  const named = await scratch(t)
  const branch = async (): Promise<void> => {
    named.raw(named.repo, 'branch', 'starbench/one')
  }
  const beaten = new Worktrees({ whereIs, usedBy, git: meddling(named, 'worktree add', 'before', branch) })
  await assert.rejects(beaten.create(named.repo, 'one'), /a branch named 'starbench\/one' already exists/)
  assert.equal(appBranches(named), 'starbench/one')
  assert.equal(await exists(path.join(named.repo, '.starbench')), false, 'the folder that was made for it goes')
})
