// What has changed in a worktree, and how it is committed, tried with git itself: with modules,
// where git is refused on the way, and where a folder has no index or record any more.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { Worktrees } from '../src/main/worktrees.ts'
import { appBranches, exists, explained, forShell, meddling, refused, scratch, usedBy, whereIs, withGit, worktreesOf } from './worktree-scratch.ts'

test('modules are left out of what is committed, and git does not go into them', withGit, async (t) => {
  const s = await scratch(t)
  const raw = (cwd: string, ...args: string[]): string => s.raw(cwd, '-c', 'protocol.file.allow=always', '-c', 'advice.addEmbeddedRepo=false', ...args)
  // Names that mean something to git where it takes them for patterns, each with a folder beside it that the pattern would fit.
  const modules = ['lib', 'deep/er', 'with blank', '名字', 'lib[1]', 'b[a-c].txt', '!bang', '^hat', '-dash']
  const beside = ['lib1', 'lib2', 'deep/er2']
  const moduleIn = async (folder: string, name: string): Promise<string> => {
    const dir = path.join(folder, ...name.split('/'))
    await fs.mkdir(dir, { recursive: true })
    raw(dir, 'init', '-q', '-b', 'main', '.')
    await s.put(dir, 'm.txt', 'm\n')
    raw(dir, 'add', '.')
    raw(dir, 'commit', '-q', '-m', 'm')
    return dir
  }
  for (const name of modules) await moduleIn(s.repo, name)
  for (const name of beside) await s.put(s.repo, `${name}/a.txt`, 'a\n')
  await s.put(s.repo, 'bb.txt', 'b\n')
  raw(s.repo, 'add', '-A')
  raw(s.repo, 'commit', '-q', '-m', 'modules')
  const links = (folder: string, of: string): string => raw(folder, 'ls-tree', '-r', of).split('\n').filter((line) => line.startsWith('160000')).join('\n')

  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  /** Settings of its own in a module that name a program, and a change of the same length, so that git has to read it to tell. */
  const plant = async (dir: string): Promise<void> => {
    await s.put(path.join(dir, '.git', 'info'), 'attributes', '* filter=planted\n')
    await fs.appendFile(path.join(dir, '.git', 'config'), `[filter "planted"]\n\tclean = "echo ran >> '${forShell(s.marker)}'; cat"\n`)
    await s.put(dir, 'm.txt', 'x\n')
  }
  for (const name of modules) {
    const dir = path.join(folder, ...name.split('/'))
    await fs.rm(dir, { recursive: true })
    const made = await moduleIn(folder, name)
    await plant(made)
  }
  assert.equal(links(folder, 'HEAD').split('\n').length, modules.length)
  const before = links(folder, 'HEAD')

  // All but the modules goes into the commit: what is new, changed and deleted.
  await s.put(folder, 'a.txt', 'changed\n')
  await s.put(folder, 'new file.txt', 'new\n')
  await s.put(folder, 'bb.txt', 'changed\n')
  for (const name of beside) await s.put(folder, `${name}/a.txt`, 'changed\n')
  await fs.rm(path.join(folder, 'lib2', 'a.txt'))
  await s.put(folder, 'lib2/b.txt', 'b\n')
  const done = await s.worktrees.commit(info, 'work')
  assert.match(done.commit ?? '', /^[0-9a-f]{40}$/)
  assert.equal(await s.ran(), false)
  assert.equal(links(folder, 'HEAD'), before)
  assert.deepEqual(s.raw(folder, 'show', '--name-status', '--format=', 'HEAD').trim().split(/\r?\n/).map((line) => line.split('\t').join(' ')).sort(), ['A lib2/b.txt', 'A new file.txt', 'D lib2/a.txt', 'M a.txt', 'M bb.txt', 'M deep/er2/a.txt', 'M lib1/a.txt'])
  // Nothing is left but in the modules, so there is nothing to commit, and git is not asked to say so.
  assert.deepEqual(await s.worktrees.commit(info, 'nothing'), { commit: null, files: 0, unfinished: [], undecided: [] })
  assert.equal(await s.ran(), false)

  // A repository that somebody put there becomes a module with the next commit. Git goes into it from the one after that on.
  const nested = await moduleIn(folder, 'nested')
  await plant(nested)
  for (const text of ['one', 'two']) {
    await s.put(folder, 'a.txt', `${text}\n`)
    assert.match((await s.worktrees.commit(info, text)).commit ?? '', /^[0-9a-f]{40}$/)
    await s.put(nested, 'm.txt', `${text[0]}\n`)
    assert.equal(await s.ran(), false, text)
  }
  assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged')
  await s.worktrees.state(info)
  assert.equal(await s.ran(), false)
  await s.put(folder, 'a.txt', 'three\n')
  raw(folder, 'add', '-A')
  assert.equal(await s.ran(), true, 'git goes into the modules when left to itself')
})

test('what comes to nothing as it is staged is not committed, and where the person has staged a module is', withGit, async (t) => {
  const s = await scratch(t)
  const module = path.join(s.repo, 'lib')
  await fs.mkdir(module)
  s.raw(module, 'init', '-q', '-b', 'main', '.')
  s.raw(module, 'commit', '-q', '--allow-empty', '-m', 'one')
  s.raw(s.repo, '-c', 'advice.addEmbeddedRepo=false', 'add', 'lib')
  await s.put(s.repo, '.gitattributes', '*.txt text eol=lf\n')
  s.raw(s.repo, 'add', '.gitattributes')
  s.raw(s.repo, 'commit', '-q', '-m', 'module')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const head = s.raw(folder, 'rev-parse', 'HEAD')
  // Changed on the disk, and the same in git, which puts the line ends right. Git may tell of it as changed until it is staged.
  await s.put(folder, 'a.txt', 'AAA\r\n')
  assert.equal((await s.worktrees.commit(info, 'line ends')).commit, null)
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head)

  // Whatever the settings say of modules, git commits what was staged of one.
  s.raw(s.repo, 'config', 'diff.ignoreSubmodules', 'all')
  s.raw(module, 'commit', '-q', '--allow-empty', '-m', 'two')
  const id = s.raw(module, 'rev-parse', 'HEAD').trim()
  s.raw(folder, 'update-index', '--cacheinfo', `160000,${id},lib`)
  await s.put(folder, 'a.txt', 'changed\n')
  assert.match((await s.worktrees.commit(info, 'with the module')).commit ?? '', /^[0-9a-f]{40}$/)
  assert.match(s.raw(folder, 'ls-tree', 'HEAD', 'lib'), new RegExp(`^160000 commit ${id}`))

  // Nothing but that is staged, and the one change there is comes to nothing.
  s.raw(module, 'commit', '-q', '--allow-empty', '-m', 'three')
  s.raw(folder, 'update-index', '--cacheinfo', `160000,${s.raw(module, 'rev-parse', 'HEAD').trim()},lib`)
  await s.put(folder, 'a.txt', 'changed\r\n')
  assert.match((await s.worktrees.commit(info, 'only the module')).commit ?? '', /^[0-9a-f]{40}$/)
  assert.equal(s.raw(folder, 'show', '--ignore-submodules=none', '--name-only', '--format=', 'HEAD').trim(), 'lib')
})

test('a module that both sides moved is not settled by the app, and git is not run in it', withGit, async (t) => {
  const s = await scratch(t)
  const module = path.join(s.root, 'lib')
  await fs.mkdir(module)
  s.raw(module, 'init', '-q', '-b', 'main', '.')
  const commits = ['base', 'ours', 'theirs'].map((name) => {
    if (name === 'theirs') s.raw(module, 'checkout', '-q', '-b', 'side', 'HEAD~1')
    s.raw(module, 'commit', '-q', '--allow-empty', '-m', name)
    return s.raw(module, 'rev-parse', 'HEAD').trim()
  })
  const move = (folder: string, id: string): void => {
    s.raw(folder, 'update-index', '--add', '--cacheinfo', `160000,${id},lib`)
    s.raw(folder, 'commit', '-q', '-m', `lib ${id.slice(0, 4)}`)
  }
  move(s.repo, commits[0])
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  move(folder, commits[1])
  move(s.repo, commits[2])
  const updated = await s.worktrees.update(info)
  assert.deepEqual([updated.kind, updated.kind === 'conflict' && updated.files], ['conflict', ['lib']])
  for (const keep of ['worktree', 'main'] as const) {
    await assert.rejects(s.worktrees.resolve(info, 'lib', keep), explained(/^Nothing was done: lib is a submodule/))
    await assert.rejects(s.worktrees.resolve(info, 'lib/', keep), explained(/^Nothing was done: lib is a submodule/))
  }
  assert.equal(s.raw(folder, 'ls-files', '-u').trim().split('\n').length, 3)
  assert.equal((await s.worktrees.commit(info, 'too early')).commit, null)
})

test('where git is refused in the middle of a piece of work, nothing is lost, and it goes on once that is settled', withGit, async (t) => {
  const s = await scratch(t)
  const config = path.join(s.repo, '.git', 'config')
  const settings = await fs.readFile(config)
  const refuse = (): Promise<void> => fs.appendFile(config, '[core]\n\tunsetenvvars = X\n')
  const settle = (): Promise<void> => fs.writeFile(config, settings)
  const odd = refused(/core\.unsetenvvars is among the settings/)
  const others = new Worktrees({ whereIs, usedBy, git: s.git })
  const at = (words: string, when: 'before' | 'after', number?: number): Worktrees => new Worktrees({ whereIs, usedBy, git: meddling(s, words, when, refuse, number) })

  // Making one: before git makes it, and right after. What git made by then is taken away later.
  await assert.rejects(at('worktree add', 'before').create(s.repo, 'made'), odd)
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)
  await settle()
  assert.equal(appBranches(s), '')
  await assert.rejects(at('worktree list', 'after').create(s.repo, 'made'), odd)
  await settle()
  assert.equal(await exists(path.join(s.repo, '.starbench')), false)

  const info = await others.create(s.repo, 'one')
  const folder = others.folderOf(info)
  await s.put(folder, 'b.txt', 'work\n')

  // Committing: it is all still there, staged or not, and the next one takes it.
  for (const words of ['status', 'ls-files', 'add', 'diff', 'commit']) {
    await assert.rejects(at(words, 'after').commit(info, 'work').then((made) => (words === 'commit' ? Promise.reject(new Error(`made ${made.commit}`)) : made)), odd, words)
    await settle()
    assert.equal(await fs.readFile(path.join(folder, 'b.txt'), 'utf8'), 'work\n', words)
    if (words !== 'commit') assert.deepEqual((await others.state(info)).files.map((file) => file.path), ['b.txt'], words)
  }
  assert.equal((await others.state(info)).ahead, 1)

  // Merging, where both have moved on and they clash: at no point is the main folder in the middle of it.
  await s.put(folder, 'a.txt', 'in the worktree\n')
  await s.put(s.repo, 'a.txt', 'in the main folder\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'main')
  const main = s.raw(s.repo, 'rev-parse', 'HEAD')
  for (const [words, when] of [['commit', 'after'], ['merge --no-edit', 'before'], ['merge --no-edit', 'after'], ['merge --abort', 'before']] as const) {
    await assert.rejects(at(words, when).merge(info, 'work'), odd, `${when} ${words}`)
    await settle()
    assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD'), main)
    assert.equal(s.raw(s.repo, 'status', '--porcelain'), '')
    const state = await others.state(info)
    assert.equal(state.gone, false)
    // A merge that was left open in the worktree is told there as one, and can be taken back.
    if (state.conflicts.length > 0) s.raw(folder, 'merge', '--abort')
    assert.equal(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), 'in the worktree\n', `${when} ${words}`)
  }
  assert.deepEqual(await others.merge(info, 'work'), { kind: 'conflict', files: ['a.txt'] })

  // Without a clash: before the main folder is moved, nothing is. Once it was moved, the merge is told as
  // made, whatever git is refused for by then: it is only asked what the files of the merge are like, and that
  // this could not be looked at is told with the merge, in both ways. What was told takes it back.
  s.raw(s.repo, 'reset', '-q', '--hard', 'HEAD~1')
  const was = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  await assert.rejects(at('merge --ff-only', 'before').merge(info, 'work'), odd)
  await settle()
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), was)
  const made = await at('merge --ff-only', 'after').merge(info, 'work')
  await settle()
  const after = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  assert.equal(after, s.raw(folder, 'rev-parse', 'HEAD').trim())
  assert.equal(made.kind, 'merged')
  if (made.kind !== 'merged') return
  assert.deepEqual([made.before, made.after, made.target, made.commits], [was, after, 'main', 2])
  assert.equal(made.left, undefined)
  assert.match(made.unchecked?.said ?? '', /core\.unsetenvvars is among the settings/)
  assert.doesNotMatch(made.unchecked?.said ?? '', /\p{Script=Han}/u)
  assert.match(made.unchecked?.told ?? '', /\p{Script=Han}/u)
  assert.deepEqual(await others.merge(info, 'work'), { kind: 'nothing' })
  await assert.rejects(at('reset', 'before').undo(s.repo, made), odd)
  await settle()
  assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), after)
  assert.deepEqual(await others.undo(s.repo, made), { kind: 'undone' })

  // Taking it away: before anything goes, all is there. After that, git's branch keeps the commits, and the rest goes the next time.
  await assert.rejects(at('worktree list', 'before').remove(info, { discard: true }), odd)
  await settle()
  const whole = await others.state(info)
  assert.deepEqual([whole.gone, whole.uncommitted, whole.ahead], [false, 0, 2])
  await assert.rejects(at('worktree remove', 'before').remove(info, { discard: true }), odd)
  await settle()
  assert.deepEqual([(await others.state(info)).gone, (await others.state(info)).ahead], ['missing', 2])
  await assert.rejects(at('worktree remove', 'after').remove(info, { discard: true }), odd)
  await settle()
  assert.equal(appBranches(s), 'starbench/one')
  const left = await others.state(info)
  assert.deepEqual([left.gone, left.ahead], ['missing', 2])
  assert.equal((await others.remove(info, { discard: true })).kind, 'removed')
  assert.equal(appBranches(s), '')
  assert.deepEqual(worktreesOf(s), ['repo'])
})

test('what a worktree changed is told, committed or not, and so is how far the two have parted', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // It tells the commit the worktree is at: a merge that the person asks for goes with it.
  assert.deepEqual(await s.worktrees.state(info), { gone: false, uncommitted: 0, ahead: 0, behind: 0, files: [], target: 'main', conflicts: [], at: s.raw(folder, 'rev-parse', 'HEAD').trim() })
  assert.deepEqual(await s.worktrees.commit(info, 'nothing'), { commit: null, files: 0, unfinished: [], undecided: [] })

  await s.put(folder, 'a.txt', 'AAA\nmore\n')
  await s.put(folder, '新 文件.txt', '内容\n')
  const loose = await s.worktrees.state(info)
  assert.deepEqual([loose.uncommitted, loose.ahead], [2, 0])
  assert.deepEqual(loose.files, [
    { path: 'a.txt', change: 'modified' },
    { path: '新 文件.txt', change: 'added' }
  ])

  await assert.rejects(s.worktrees.commit(info, '   '), /needs a message/)
  const done = await s.worktrees.commit(info, '修复：中文说明\n\n第二段。')
  assert.equal(done.files, 2)
  assert.equal(done.commit, s.raw(folder, 'rev-parse', 'HEAD').trim())
  assert.equal(s.raw(folder, 'log', '-1', '--format=%s').trim(), '修复：中文说明')
  const committed = await s.worktrees.state(info)
  assert.deepEqual([committed.uncommitted, committed.ahead, committed.behind], [0, 1, 0])
  assert.deepEqual(committed.files, loose.files)

  // The main folder goes on by itself, and changes a file the worktree did not: that is not the worktree's change.
  await s.put(s.repo, 'c.txt', 'C\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'the main folder adds c')
  const parted = await s.worktrees.state(info)
  assert.deepEqual([parted.ahead, parted.behind], [1, 1])
  assert.deepEqual(parted.files, loose.files)

  s.raw(s.repo, 'checkout', '-q', '--detach')
  assert.equal((await s.worktrees.state(info)).target, null)
})

test('nothing is lost or left out by what git is set to overlook, to put aside or to keep to, whoever set it', withGit, async (t) => {
  for (const who of ['the repository', 'the person']) {
    const s = await scratch(t)
    const set = (key: string, value: string): string => s.raw(s.repo, 'config', who === 'the person' ? '--global' : '--local', key, value)
    /** Git left to itself stops where that file is not there. */
    const raw = (cwd: string, ...args: string[]): string => s.raw(cwd, '-c', 'diff.orderFile=/dev/null', ...args)
    set('status.showUntrackedFiles', 'no')
    set('merge.autoStash', 'true')
    set('merge.ff', 'only')
    set('diff.orderFile', path.join(s.root, 'not there'))
    // A repository that has this is refused.
    if (who === 'the person') set('core.ignoreStat', 'true')
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const during = (words: string, act: () => Promise<unknown>): Worktrees => new Worktrees({ whereIs, usedBy, git: meddling(s, words, 'before', act) })

    // What is changed is told and committed, and what is new in the main folder still comes to the worktree.
    await s.put(folder, 'a.txt', 'from the worktree\n')
    assert.equal((await s.worktrees.state(info)).uncommitted, 1, who)
    assert.match((await s.worktrees.commit(info, 'a')).commit ?? '', /^[0-9a-f]{40}$/, who)
    assert.equal(raw(folder, 'show', '--name-only', '--format=', 'HEAD').trim(), 'a.txt', who)
    await s.put(s.repo, 'b.txt', 'b\n')
    raw(s.repo, 'add', 'b.txt')
    raw(s.repo, 'commit', '-q', '-m', 'b')
    assert.equal((await s.worktrees.update(info)).kind, 'updated', who)

    // The person changes a file right before the merge would write it: it stays as it is, and is not put aside.
    const before = raw(s.repo, 'rev-parse', 'HEAD')
    const merged = await during('merge --ff-only', () => s.put(s.repo, 'a.txt', 'theirs\n')).merge(info, 'unused')
    assert.deepEqual(merged, { kind: 'blocked', files: ['a.txt'] }, who)
    assert.equal(await fs.readFile(path.join(s.repo, 'a.txt'), 'utf8'), 'theirs\n', who)
    assert.deepEqual([raw(s.repo, 'rev-parse', 'HEAD'), raw(s.repo, 'stash', 'list')], [before, ''], who)
    raw(s.repo, 'checkout', '-q', '-f')
    assert.equal((await s.worktrees.merge(info, 'unused')).kind, 'merged', who)

    // Or saves a new one in the worktree as late as git can still tell of it, before that would be taken away.
    assert.deepEqual(await during('status', () => s.put(folder, 'late.txt', 'theirs\n')).remove(info), { kind: 'unmerged', files: 1, commits: 0 }, who)
    assert.equal(await fs.readFile(path.join(folder, 'late.txt'), 'utf8'), 'theirs\n', who)
  }
})

test('where a folder has no index, nothing is committed or merged there, and what git ignores is not lost', withGit, async (t) => {
  const s = await scratch(t)
  // Files that are committed, and that git is told to ignore as well.
  await s.put(s.repo, 'kept.env', 'kept\n')
  await s.put(s.repo, 'built/out.js', 'built\n')
  await s.put(s.repo, '.gitignore', '*.env\nbuilt/\n')
  s.raw(s.repo, 'add', '-f', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'ignored, and kept')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  const index = path.join(s.repo, '.git', 'worktrees', 'one', 'index')
  const away = path.join(s.root, 'index')
  const none = (where: string) => (err: unknown): boolean => explained(/has no index, .* run git reset, .* has to be marked again/)(err) && (err as Error).message.includes(`Nothing was done: ${where} has no index`)
  await s.put(folder, 'a.txt', 'changed\n')
  const head = s.raw(folder, 'rev-parse', 'HEAD')

  await fs.rename(index, away)
  await assert.rejects(s.worktrees.commit(info, 'a'), none(folder))
  await assert.rejects(s.worktrees.merge(info, 'a'), none(folder))
  await assert.rejects(s.worktrees.update(info), none(folder))
  assert.equal((await s.worktrees.remove(info)).kind, 'unmerged')
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head)
  // As they are told to: then only what was changed is committed.
  s.raw(folder, 'reset', '-q')
  const done = await s.worktrees.commit(info, 'a')
  assert.equal(s.raw(folder, 'show', '--name-status', '--format=', done.commit ?? 'none').trim(), 'M\ta.txt')

  // It is asked right before each step that goes by it, and can be gone since the state was looked at.
  const meanwhile = (words: string): Worktrees => new Worktrees({ whereIs, usedBy, git: meddling(s, words, 'after', () => fs.rename(index, away)) })
  await s.put(folder, 'a.txt', 'changed again\n')
  await assert.rejects(meanwhile('status').commit(info, 'again'), none(folder))
  await fs.rename(away, index)
  await s.worktrees.commit(info, 'again')
  await s.put(s.repo, 'b.txt', 'b\n')
  s.raw(s.repo, 'add', 'b.txt')
  s.raw(s.repo, 'commit', '-q', '-m', 'b')
  await assert.rejects(meanwhile('status').update(info), none(folder))
  await fs.rename(away, index)
  assert.equal((await s.worktrees.update(info)).kind, 'updated')

  // So it is in the main folder, which is told as that.
  const main = path.join(s.repo, '.git', 'index')
  await fs.rename(main, away)
  await assert.rejects(s.worktrees.merge(info, 'unused'), none(s.repo))
  await fs.rename(away, main)
  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  // Nor is that taken back then: what is changed in a file that git ignores could be written over.
  await fs.rename(main, away)
  await assert.rejects(s.worktrees.undo(s.repo, merged), none(s.repo))
  await fs.rename(away, main)
  for (const [name, text] of [['kept.env', 'kept\n'], ['built/out.js', 'built\n'], ['a.txt', 'changed again\n']]) assert.equal(await fs.readFile(path.join(s.repo, name), 'utf8'), text, name)
})

test('where a folder with an open merge has no index, it is said what is lost of the merge with it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'a.txt', 'from the worktree\n')
  await s.worktrees.commit(info, 'the worktree changes a')
  await s.put(s.repo, 'a.txt', 'from the main folder\n')
  s.raw(s.repo, 'commit', '-q', '-am', 'the main folder changes a')
  assert.equal((await s.worktrees.update(info)).kind, 'conflict')
  const index = path.join(s.repo, '.git', 'worktrees', 'one', 'index')
  await fs.rename(index, path.join(s.root, 'index'))
  // Without it, git knows of no file in conflict: that must not look as if there was none left.
  const open = explained(/has no index, .* A merge is open there as well\. git reset ends it, but its conflict marks stay in the files/)
  for (const step of [() => s.worktrees.update(info), () => s.worktrees.commit(info, 'x'), () => s.worktrees.merge(info, 'x')]) await assert.rejects(step(), open)
  await fs.rename(path.join(s.root, 'index'), index)
  assert.deepEqual(await s.worktrees.update(info), { kind: 'conflict', files: ['a.txt'], undecided: [], open: true })
  // Nothing is said of a merge where there is none.
  await fs.rename(index, path.join(s.root, 'index'))
  await fs.rm(path.join(path.dirname(index), 'MERGE_HEAD'))
  await assert.rejects(s.worktrees.update(info), (err: unknown) => explained(/has no index/)(err) && !/merge is open/.test((err as Error).message))
})

test('a worktree whose record was moved away is whole again once that is back, and goes once its folder is gone', withGit, async (t) => {
  for (const work of [false, true]) {
    const s = await scratch(t)
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    if (work) {
      await s.put(folder, 'b.txt', 'B\n')
      await s.worktrees.commit(info, 'b')
    }
    await s.put(folder, 'a.txt', 'changed\n')
    const record = path.join(s.repo, '.git', 'worktrees', 'one')
    const away = path.join(s.root, 'record')
    await fs.rename(record, away)
    // Nothing of it is lost, and it is said where its record has to be, and how it goes without that.
    const lost = (err: unknown): boolean => refused(/does not take .* for a worktree: what git keeps of it .* is not there.* works again once that is back.* delete its folder by hand/)(err) && (err as Error).message.includes(`(${record})`)
    for (const step of [() => s.worktrees.state(info), () => s.worktrees.commit(info, 'x'), () => s.worktrees.merge(info, 'x'), () => s.worktrees.remove(info), () => s.worktrees.remove(info, { discard: true })]) await assert.rejects(step(), lost)
    assert.equal(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), 'changed\n')
    assert.equal(appBranches(s), 'starbench/one')
    await fs.rename(away, record)
    assert.deepEqual([(await s.worktrees.state(info)).uncommitted, (await s.worktrees.state(info)).ahead], [1, work ? 1 : 0])

    // The person takes the folder away themselves: what was committed is still asked about.
    await fs.rename(record, away)
    await fs.rm(folder, { recursive: true })
    assert.deepEqual(await s.worktrees.remove(info), work ? { kind: 'unmerged', files: 1, commits: 1 } : { kind: 'removed' })
    if (work) assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    assert.equal(appBranches(s), '')
    assert.equal((await s.worktrees.create(s.repo, 'one')).name, 'one')
  }
})
