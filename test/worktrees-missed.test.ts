// What git does not find in a worktree, tried with git itself: it is asked about before the worktree
// is deleted, and nothing is committed by way of a link that git takes a folder for. How such files
// are found is tried in test/missed-files.test.ts.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { Git, GitAt } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { hold } from './hold.ts'
import { dropLink, linkKinds } from './links.ts'
import { UNREADABLE, closed, putNamed, withHalf } from './odd-names.ts'
import { STATUSES, appBranches, exists, forShell, meddling, places, refused, scratch, usedBy, whereIs, windowsGit, withGit, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

/** A repository for these tests. Some of its files have names that git also reads others as. */
async function prepared(s: Scratch): Promise<void> {
  for (const name of ['known/a.txt', `half${UNREADABLE}/c.txt`, `half${UNREADABLE}.txt`]) await s.put(s.repo, name, 'x\n')
  await s.put(s.repo, '.gitignore', '*.log\ncache/\nbuild/*\n!build/notes.\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'first')
}

/** All files in a folder, by the bytes of their names. */
async function allIn(folder: string): Promise<string[]> {
  const found: string[] = []
  const look = async (at: Buffer): Promise<void> => {
    for (const entry of await fs.readdir(at, { encoding: 'buffer', withFileTypes: true }).catch(() => [])) {
      const full = Buffer.concat([at, Buffer.from(path.sep), entry.name])
      if (entry.isDirectory()) await look(full)
      else found.push(full.toString('latin1'))
    }
  }
  await look(Buffer.from(path.toNamespacedPath(folder)))
  return found.sort()
}

const DEEP = Array(6).fill('d'.repeat(60))

test('what git does not find in a worktree is asked about, and goes only on a yes', windowsGit, async (t) => {
  const s = await scratch(t)
  await prepared(s)
  let open = (): void => {}
  t.after(() => open())
  const cases: Record<string, [make: (folder: string) => Promise<unknown>, first: string]> = {
    'the name of a folder ends with a dot': [(folder) => putNamed(folder, 'notes.', 'mine.txt'), 'notes./mine.txt'],
    'it ends with a blank and a dot, beside a folder with nothing but what is ignored': [
      async (folder) => {
        await putNamed(folder, 'notes .', 'deep', 'mine.txt')
        await putNamed(folder, 'notes', 'a.log')
      },
      'notes ./deep/mine.txt'
    ],
    // Git would find these, as it keeps nothing of what it reads of folders, and ignores them.
    'it ends with dots, and the file is ignored anywhere else': [(folder) => putNamed(folder, 'notes..', 'mine.log'), 'notes../mine.log'],
    'the same with a blank': [(folder) => putNamed(folder, 'notes ', 'mine.log'), 'notes /mine.log'],
    'the same with both': [(folder) => putNamed(folder, 'notes. ', 'mine.log'), 'notes. /mine.log'],
    'the same, beside an empty folder without the dot': [
      async (folder) => {
        await putNamed(folder, 'notes.', 'mine.txt')
        await fs.mkdir(path.join(folder, 'notes'))
      },
      'notes./mine.txt'
    ],
    'the same, beside one with nothing but what is ignored': [
      async (folder) => {
        await putNamed(folder, 'notes.', 'mine.txt')
        await putNamed(folder, 'notes', 'a.log')
      },
      'notes./mine.txt'
    ],
    'the same, where git ignores all that it finds in the folder around them': [
      async (folder) => {
        await putNamed(folder, 'build', 'notes.', 'mine.txt')
        await putNamed(folder, 'build', 'notes', 'a.log')
      },
      'build/notes./mine.txt'
    ],
    'the same, in a folder that git keeps files in': [(folder) => putNamed(folder, 'known', 'sub.', 'mine.txt'), 'known/sub./mine.txt'],
    'what is ignored anywhere else': [(folder) => putNamed(folder, 'notes.', 'mine.log'), 'notes./mine.log'],
    'half a character in the name of a folder': [(folder) => putNamed(folder, withHalf('odd'), 'mine.txt'), `odd${UNREADABLE}/mine.txt`],
    'the same, beside the folder that git reads it as': [(folder) => putNamed(folder, withHalf('half'), 'mine.txt'), `half${UNREADABLE}/mine.txt`],
    'half a character in the name of a file, beside the file that git reads it as': [(folder) => putNamed(folder, withHalf('half', '.txt')), `half${UNREADABLE}.txt`],
    'a folder that lies too deep': [(folder) => putNamed(folder, ...DEEP, 'mine.txt'), [...DEEP, 'mine.txt'].join('/')],
    'another repository in a folder that git keeps files in': [(folder) => putNamed(folder, 'known', '.git', 'HEAD'), 'known/.git'],
    'a folder that cannot be read': [
      async (folder) => {
        await putNamed(folder, 'closed', 'mine.txt')
        open = closed(path.join(folder, 'closed'))
      },
      'closed'
    ]
  }
  for (const [what, [make, first]] of Object.entries(cases)) {
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const made = await make(folder).then(() => true, () => false)
    // Not every drive lets something be called so.
    if (!made && what.includes('half a character')) {
      assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
      continue
    }
    assert.ok(made, what)
    const before = await allIn(folder)
    const kept = { kind: 'unmerged', files: 1, commits: 0 }
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) {
      const told = await ask()
      // It may be asked for by a name that is cut. That git finds a file there, too, is no harm.
      assert.ok(told.kind === 'unmerged' && told.missed, `${what}: ${JSON.stringify(told)}`)
      const { missed, ...rest } = told
      assert.deepEqual([rest, missed.files, missed.first], [kept, 1, first.slice(0, missed.first.length)], what)
      assert.ok(missed.first.length >= Math.min(first.length, 190), what)
    }
    assert.deepEqual(await allIn(folder), before, what)
    open()
    open = () => {}
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' }, what)
    assert.deepEqual([worktreesOf(s), appBranches(s), await exists(folder)], [['repo'], '', false], what)
  }
})

test('what a rule for its folder has git ignore goes unasked, whatever it is, and so does a link to nothing', windowsGit, async (t) => {
  const s = await scratch(t)
  await prepared(s)
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  for (const names of [['notes.', 'a.txt'], ['in', 'sub.', 'a.txt'], [...DEEP, 'a.txt'], ['.git', 'config'], ['a.txt']]) await putNamed(folder, 'cache', ...names)
  await putNamed(folder, 'cache', withHalf('half'), 'a.txt').catch(() => {})
  await putNamed(folder, 'known', 'a.log')
  // Git cannot open it, as it would a folder.
  await fs.symlink(path.join(s.root, 'nothing'), path.join(folder, 'dead'), 'junction')
  assert.match(s.raw(folder, 'status', '--porcelain', '--ignored'), /^!! cache\/$/m)
  for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) assert.deepEqual(await ask(), { kind: 'removed' })
  assert.deepEqual([worktreesOf(s), appBranches(s), await exists(folder)], [['repo'], '', false])
})

test('what lies too deep is told as any other change where the person has git use long paths, and is asked about where they have it not to', windowsGit, async (t) => {
  for (const longPaths of [true, false]) {
    const s = await scratch(t)
    await prepared(s)
    await fs.appendFile(path.join(s.root, 'gitconfig'), `[core]\n\tlongpaths = ${longPaths}\n`)
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    // Git finds what is in a folder whose name ends so, as it keeps nothing of what it reads of folders. It is told once.
    for (const name of ['blank ', 'dots..', 'both. ']) {
      await putNamed(folder, name, 'a.txt')
      assert.deepEqual(await s.worktrees.removable(info), { kind: 'unmerged', files: 1, commits: 0 }, name)
      await fs.rm(path.toNamespacedPath(path.join(folder, name)), { recursive: true })
    }
    await putNamed(folder, ...DEEP, 'mine.txt')
    assert.equal((await s.worktrees.state(info)).uncommitted, longPaths ? 1 : 0)
    for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) {
      const told = await ask()
      assert.ok(told.kind === 'unmerged', JSON.stringify(told))
      // With it off in their own settings, git only says that it cannot open a folder on the way.
      assert.deepEqual([told.files, told.missed?.files, DEEP.join('/').startsWith(told.missed?.first.slice(0, 100) ?? '-')], [1, longPaths ? undefined : 1, !longPaths])
    }
    assert.equal((await allIn(folder)).filter((name) => name.endsWith('mine.txt')).length, 1)
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  }
})

test('nothing goes while another program holds rules that take back what others have git ignore', windowsGit, async (t) => {
  // By the order in which they would be deleted, the file comes before the rules, and after them.
  for (const name of ['+keep.txt', 'keep.txt']) {
    for (const since of ['the beginning', 'the last look', 'the last look, for a moment', 'the last look, with a yes'] as const) {
      const said = `${name}, ${since}`
      const s = await scratch(t)
      await s.put(s.repo, '.gitignore', '*.txt\n')
      await s.put(s.repo, 'sub/.gitignore', `!${name}\n`)
      s.raw(s.repo, 'add', '.')
      s.raw(s.repo, 'commit', '-q', '-m', 'first')
      const info = await s.worktrees.create(s.repo, 'one')
      const folder = s.worktrees.folderOf(info)
      const file = await s.put(folder, `sub/${name}`, 'only here\n')
      let letGo = (): void => {}
      const start = async (): Promise<void> => void (letGo = hold(path.join(folder, 'sub', '.gitignore')))
      const discard = since === 'the last look, with a yes'
      // With a yes, git is only asked for the last look. It is asked again as long as that holds the rules.
      const last = discard ? 1 : STATUSES
      let git = s.git
      if (since === 'the beginning') await start()
      else git = meddling(s, 'status', 'before', start, last)
      if (since.endsWith('for a moment')) git = meddling({ ...s, git }, 'status', 'after', async () => letGo(), last + 1)
      if (discard) git = meddling({ ...s, git }, 'status', 'after', async () => letGo(), 4)
      const worktrees = new Worktrees({ whereIs, usedBy, git })
      const changed = { kind: 'unmerged', files: 1, commits: 0 }
      try {
        if (discard) {
          assert.deepEqual(await worktrees.remove(info, { discard }), { kind: 'removed' }, said)
          continue
        }
        if (since === 'the beginning') {
          // Left to itself, git only warns.
          assert.match(s.raw(folder, 'status', '--porcelain', '--ignored', '--untracked-files=all'), new RegExp(`^!! sub/${name.replace('+', '\\+')}$`, 'm'))
        }
        const notRead = refused(/^Git was not run: .*sub[\\/]\.gitignore cannot be read right now/)
        if (since === 'the beginning') await assert.rejects(worktrees.removable(info), notRead, said)
        if (since.endsWith('for a moment')) assert.deepEqual(await worktrees.remove(info), changed, said)
        else await assert.rejects(worktrees.remove(info), notRead, said)
      } finally {
        letGo()
      }
      assert.equal(await fs.readFile(file, 'utf8'), 'only here\n', said)
      assert.deepEqual(await s.worktrees.remove(info), changed, said)
    }
  }
})

test('nothing goes where rules can be opened, and not read, of which git says nothing, but on a yes', windowsGit, async (t) => {
  const s = await scratch(t)
  await s.put(s.repo, '.gitignore', '*.txt\n')
  await s.put(s.repo, 'sub/.gitignore', '!keep.txt\n')
  s.raw(s.repo, 'add', '.')
  s.raw(s.repo, 'commit', '-q', '-m', 'first')
  const { open } = fs
  for (const work of [false, true]) {
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    if (work) await s.put(folder, 'sub/keep.txt', 'only here\n')
    const rules = path.toNamespacedPath(path.join(folder, 'sub', '.gitignore'))
    const mocked = t.mock.method(fs, 'open', async (...args: unknown[]) => {
      const file = await (open as (...all: unknown[]) => Promise<FileHandle>)(...args)
      if (String(args[0]) === rules) file.readFile = () => Promise.reject(Object.assign(new Error('locked'), { code: 'EBUSY' }))
      return file
    })
    try {
      for (const ask of [() => s.worktrees.removable(info), () => s.worktrees.remove(info)]) await assert.rejects(ask(), refused(/^Git was not run: .*sub[\\/]\.gitignore cannot be read right now/))
      assert.equal(await exists(path.join(folder, 'sub', 'keep.txt')), work)
      if (work) assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    } finally {
      mocked.mock.restore()
    }
    if (work) return
    await s.put(folder, 'sub/keep.txt', 'only here\n')
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'unmerged', files: 1, commits: 0 })
    await fs.rm(path.join(folder, 'sub', 'keep.txt'))
    assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
  }
})

test('what git does not find is also looked for in a folder that some rules take back', windowsGit, async (t) => {
  for (const what of ['the rules are held at the first look', 'they are held for a moment', 'they lie too deep for git otherwise'] as const) {
    const s = await scratch(t)
    await s.put(s.repo, '.gitignore', '.gitignore\nx/\n*.log\n')
    await s.put(s.repo, 'sub/a.txt', 'x\n')
    s.raw(s.repo, 'add', '-f', '.')
    s.raw(s.repo, 'commit', '-q', '-m', 'first')
    const info = await s.worktrees.create(s.repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const names = ['sub']
    if (what === 'they lie too deep for git otherwise') {
      while (path.join(folder, ...names).length < 220) names.push('d'.repeat(20))
      names.push('e'.repeat(254 - path.join(folder, ...names).length))
    }
    await putNamed(folder, ...names, 'x', 'n.', 'mine.txt')
    // So git does not warn that it cannot open the other one. This file is ignored by any rules.
    await putNamed(folder, ...names, 'x', 'n', 'a.log')
    const rules = path.toNamespacedPath(path.join(folder, ...names, '.gitignore'))
    await fs.writeFile(rules, '!x/\n')
    let letGo = (): void => {}
    let git = s.git
    if (names.length === 1) {
      git = meddling(s, 'status', 'before', async () => void (letGo = hold(rules)))
      // The last look finds them as they are, whatever the first one found.
      git = meddling({ ...s, git }, 'status', 'after', async () => letGo(), what === 'they are held for a moment' ? 1 : 4)
    }
    const worktrees = new Worktrees({ whereIs, usedBy, git })
    const missed = { kind: 'unmerged', files: 1, commits: 0 }
    try {
      if (what === 'the rules are held at the first look') {
        await assert.rejects(worktrees.remove(info), refused(/sub[\\/]\.gitignore cannot be read right now/))
      } else {
        const told = await worktrees.remove(info)
        assert.ok(told.kind === 'unmerged' && told.missed, `${what}: ${JSON.stringify(told)}`)
        const { missed: found, ...rest } = told
        const whole = `${names.join('/')}/x/n./mine.txt`
        assert.deepEqual([rest, found.files, found.first.slice(0, 150)], [missed, 1, whole.slice(0, Math.min(150, found.first.length))], what)
        assert.ok(found.first.length >= Math.min(whole.length, 190), what)
      }
    } finally {
      letGo()
    }
    assert.equal((await allIn(folder)).filter((name) => name.endsWith('mine.txt')).length, 1, what)
    assert.deepEqual(await s.worktrees.remove(info, { discard: true }), { kind: 'removed' })
  }
})

test('rules that git could not read are told by whatever path it says, unless that is just too long for it', withGit, async (t) => {
  const s = await scratch(t)
  const info = await s.worktrees.create(s.repo, 'one')
  const file = path.join(s.worktrees.folderOf(info), 'sub', '.gitignore')
  const asked = (said: string): Worktrees => {
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      const run: GitAt['run'] = async (args, opts) => {
        const result = await real.run(args, opts)
        return args[0] === 'status' ? { ...result, stderr: said } : result
      }
      return { run, read: (args, opts) => real.read(args, opts) }
    }
    return new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git })
  }
  const held = "warning: unable to access 'sub/.gitignore': Permission denied\n"
  // Nothing is found by that path, as it may be another one. One that is too long is told with or without a file.
  for (const ask of ['removable', 'remove'] as const) await assert.rejects(asked(held)[ask](info), refused(/sub[\\/]\.gitignore cannot be read right now/), ask)
  const long = "warning: unable to access 'sub/.gitignore': Filename too long\n"
  assert.deepEqual(await asked(long).removable(info), { kind: 'removed' })
  await fs.mkdir(file, { recursive: true })
  for (const said of [held, long]) assert.deepEqual(await asked(said).removable(info), { kind: 'removed' }, said)
  await fs.rmdir(file)
  await s.put(path.dirname(file), '.gitignore', '.gitignore\n')
  await assert.rejects(asked(held).removable(info), refused(/cannot be read right now/))
  assert.deepEqual(await asked(long).removable(info), { kind: 'unmerged', files: 1, commits: 0, missed: { files: 1, first: 'sub/.gitignore' } })
  assert.deepEqual(await s.worktrees.remove(info), { kind: 'removed' })
})

test('rules that lie too deep for git are asked about, with long paths on or off', windowsGit, async (t) => {
  const other = await scratch(t)
  await fs.appendFile(path.join(other.root, 'gitconfig'), '[core]\n\tlongpaths = false\n')
  await other.put(other.repo, '.gitignore', '.gitignore\nx\n')
  other.raw(other.repo, 'add', '-f', '.gitignore')
  other.raw(other.repo, 'commit', '-q', '-m', 'first')
  const deep = await other.worktrees.create(other.repo, 'one')
  const top = other.worktrees.folderOf(deep)
  const names: string[] = []
  while (path.join(top, ...names).length < 220) names.push('d'.repeat(20))
  // So that a file with a short name in there is found, and what is called `.gitignore` would not be.
  names.push('e'.repeat(254 - path.join(top, ...names).length))
  await putNamed(top, ...names, 'x')
  assert.deepEqual(await other.worktrees.removable(deep), { kind: 'removed' })
  await putNamed(top, ...names, '.gitignore')
  for (const ask of [() => other.worktrees.removable(deep), () => other.worktrees.remove(deep)]) {
    const told = await ask()
    assert.ok(told.kind === 'unmerged' && told.missed, JSON.stringify(told))
    assert.deepEqual([told.files, told.missed.files, `${names.join('/')}/.gitignore`.startsWith(told.missed.first.slice(0, 150))], [1, 1, true])
  }
  assert.deepEqual(await other.worktrees.remove(deep, { discard: true }), { kind: 'removed' })

  // They are committed, and the person has had git use long paths until now. What they take back is only here.
  const third = await scratch(t)
  const settings = path.join(third.root, 'gitconfig')
  const before = await fs.readFile(settings, 'utf8')
  await fs.writeFile(settings, `${before}[core]\n\tlongpaths = true\n`)
  const tree = third.worktrees.folderOf({ repo: third.repo, name: 'one' })
  const way: string[] = []
  while (path.join(tree, ...way).length < 220) way.push('d'.repeat(20))
  way.push('e'.repeat(249 - path.join(tree, ...way).length))
  await third.put(third.repo, '.gitignore', '*.log\n')
  await third.put(third.repo, [...way, '.gitignore'].join('/'), '!keep.log\n')
  third.raw(third.repo, 'add', '.')
  third.raw(third.repo, 'commit', '-q', '-m', 'first')
  for (const longPaths of [true, false]) {
    const info = await third.worktrees.create(third.repo, 'one')
    assert.equal(path.join(tree, ...way, '.gitignore').length, 261)
    await putNamed(tree, ...way, 'keep.log')
    await fs.writeFile(settings, `${before}[core]\n\tlongpaths = ${longPaths}\n`)
    for (const ask of [() => third.worktrees.removable(info), () => third.worktrees.remove(info)]) {
      const told = await ask()
      assert.ok(told.kind === 'unmerged' && told.files > 0, `${longPaths}: ${JSON.stringify(told)}`)
    }
    assert.equal((await allIn(tree)).filter((name) => name.endsWith('keep.log')).length, 1)
    assert.deepEqual(await third.worktrees.remove(info, { discard: true }), { kind: 'removed' })
    await fs.writeFile(settings, `${before}[core]\n\tlongpaths = true\n`)
  }
})

test('nothing is committed by way of a link that git takes a folder for, and all else is', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  const kinds = await linkKinds(s.root)
  const symbolic = kinds.find(([kind]) => kind === 'a symbolic link')?.[1]
  if (!symbolic) return t.skip('this system does not let a person make one')
  s.raw(s.repo, 'config', 'core.symlinks', 'true')
  await s.put(outside, 'elsewhere.txt', `only outside ${s.root}\n`)
  const id = s.raw(s.repo, 'hash-object', path.join(outside, 'elsewhere.txt')).trim()
  const name = `half${UNREADABLE}`
  const took = (folder: string): string[] => s.raw(folder, 'show', '--name-status', '--format=', '-z', 'HEAD').split('\0').filter(Boolean)
  let odd = true
  for (const [what, rules] of [['git knows the link', ''], ['the link is new', ''], ['the link is ignored', `/in/${name}\n!/in/${name}/\n`]] as const) {
    const repo = path.join(s.root, what)
    s.raw(s.root, 'clone', '-q', s.repo, repo)
    s.allowed.add(repo)
    s.raw(repo, 'config', 'core.symlinks', 'true')
    await s.put(repo, '.gitignore', rules)
    await s.put(repo, 'in/b.txt', 'B\n')
    if (what === 'git knows the link') await symbolic(outside, path.join(repo, 'in', name))
    s.raw(repo, 'add', '.')
    s.raw(repo, 'commit', '-q', '-m', 'prepared')
    const info = await s.worktrees.create(repo, 'one')
    const folder = s.worktrees.folderOf(info)
    const link = path.join(folder, 'in', name)
    if (what !== 'git knows the link') await symbolic(outside, link)
    odd = odd && (await putNamed(folder, 'in', withHalf('half'), 'mine.txt').then(() => true, () => false))
    await s.put(folder, 'in/new.txt', 'new\n')
    await s.put(folder, 'in/b.txt', 'changed\n')
    await fs.rm(path.join(folder, 'a.txt'))
    assert.ok((await s.worktrees.commit(info, 'work')).commit, what)
    const took1 = took(folder)
    for (const [change, file] of [['D', 'a.txt'], ['M', 'in/b.txt'], ['A', 'in/new.txt']]) assert.equal(took1[took1.indexOf(file) - 1], change, `${what}: ${took1.join(' ')}`)
    assert.ok(!took1.includes(`in/${name}/elsewhere.txt`), `${what}: ${took1.join(' ')}`)
    assert.throws(() => s.raw(repo, 'cat-file', '-e', id), what)
    if (what === 'git knows the link') assert.match(s.raw(folder, 'ls-files', '-s', '-z', 'in'), new RegExp(`120000 [0-9a-f]+ 0\tin/${name}\0`))
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true, what)
    await dropLink(link)
  }
  // Windows can take dots and blanks off the end of a name. Without them, it can be that of a link,
  // or of another folder. Where it does not, git still adds nothing by such a name.
  if (process.platform === 'win32') {
    const info = await s.worktrees.create(s.repo, 'dot')
    const folder = s.worktrees.folderOf(info)
    await symbolic(outside, path.join(folder, 'notes'))
    await putNamed(folder, 'in', 'known', 'b.txt')
    await putNamed(folder, 'new.txt')
    for (const end of ['.', '..', ' ', '. ']) {
      await putNamed(folder, `notes${end}`, 'mine.txt')
      await putNamed(folder, 'in', `known${end}`, 'mine.txt')
      const { files } = await s.worktrees.state(info)
      for (const told of end === '.' ? ['notes./elsewhere.txt', 'in/known./b.txt'] : [`notes${end}/mine.txt`, `in/known${end}/mine.txt`]) {
        assert.ok(files.some((file) => file.path === told), `as git tells of it: ${told}`)
      }
    }
    assert.ok((await s.worktrees.commit(info, 'work')).commit)
    assert.deepEqual(took(folder).sort(), ['A', 'A', 'A', 'in/known/b.txt', 'new.txt', 'notes'])
    // What is still told as changed is in nobody's way.
    assert.deepEqual(await s.worktrees.commit(info, 'again'), { commit: null, files: 0, unfinished: [], undecided: [] })
    assert.equal((await s.worktrees.merge(info, 'work')).kind, 'merged')
    assert.throws(() => s.raw(s.repo, 'cat-file', '-e', id))
    for (const dir of [s.repo, folder]) await dropLink(path.join(dir, 'notes'))
  }
  if (!odd) return
  // What lies behind any other link is committed as it always was: git takes a junction for a folder.
  const junction = kinds.find(([kind]) => kind === 'a junction')?.[1]
  if (!junction) return
  const info = await s.worktrees.create(s.repo, 'plain')
  const folder = s.worktrees.folderOf(info)
  await junction(outside, path.join(folder, name))
  assert.ok((await s.worktrees.commit(info, 'work')).commit)
  assert.deepEqual(took(folder), ['A', `${name}/elsewhere.txt`])
  await dropLink(path.join(folder, name))
})

test('a module is gone from a commit where a symbolic link lies above it by now, and git goes into none', withGit, async (t) => {
  const s = await scratch(t)
  const { outside } = await places(s)
  const symbolic = (await linkKinds(s.root)).find(([kind]) => kind === 'a symbolic link')?.[1]
  if (!symbolic) return t.skip('this system does not let a person make one')
  s.raw(s.repo, 'config', 'core.symlinks', 'true')
  const id = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const modules = ['other/lib', 'vendor/deep/er', 'vendor/lib']
  for (const module of modules) s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `160000,${id},${module}`)
  s.raw(s.repo, 'commit', '-q', '-m', 'modules')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  // Each has settings of its own that name a program, and a change of the same length, so that git would have to read it.
  for (const dir of [path.join(folder, 'other', 'lib'), path.join(outside, 'lib'), path.join(outside, 'deep', 'er')]) {
    await s.put(dir, 'm.txt', 'm\n')
    s.raw(dir, 'init', '-q', '-b', 'main', '.')
    s.raw(dir, 'add', '.')
    s.raw(dir, 'commit', '-q', '-m', 'm')
    await s.put(path.join(dir, '.git', 'info'), 'attributes', '* filter=planted\n')
    await fs.appendFile(path.join(dir, '.git', 'config'), `[filter "planted"]\n\tclean = "echo ran >> '${forShell(s.marker)}'; cat"\n`)
    await s.put(dir, 'm.txt', 'x\n')
  }
  await fs.rm(path.join(folder, 'vendor'), { recursive: true })
  await symbolic(outside, path.join(folder, 'vendor'))
  await s.put(folder, 'new.txt', 'new\n')
  assert.ok((await s.worktrees.commit(info, 'work')).commit)
  assert.equal(await s.ran(), false)
  assert.equal(s.raw(folder, 'show', '--name-status', '--format=', '--no-renames', '--ignore-submodules=none', 'HEAD').trim().split('\n').sort().join(', '), 'A\tnew.txt, A\tvendor, D\tvendor/deep/er, D\tvendor/lib')
  const kinds = s.raw(folder, 'ls-files', '-s').trim().split('\n').filter((line) => !line.startsWith('100')).map((line) => `${line.slice(0, 6)} ${line.slice(line.indexOf('\t') + 1)}`)
  assert.deepEqual(kinds, ['160000 other/lib', '120000 vendor'])
  await dropLink(path.join(folder, 'vendor'))
})

test('a module in a folder that git ignores keeps nothing else from being committed, and a file that cannot be read does', withGit, async (t) => {
  const s = await scratch(t)
  const id = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  await s.put(s.repo, 'b.txt', 'B\n')
  await s.put(s.repo, '.gitignore', 'vendor/\nlib\n')
  for (const module of ['vendor/lib', 'lib']) s.raw(s.repo, 'update-index', '--add', '--cacheinfo', `160000,${id},${module}`)
  s.raw(s.repo, 'add', 'b.txt', '.gitignore')
  s.raw(s.repo, 'commit', '-q', '-m', 'modules')
  // Git warns of line ends before it says what it passes over.
  await fs.appendFile(path.join(s.root, 'gitconfig'), '[core]\n\tautocrlf = true\n\tsafecrlf = warn\n[add]\n\tignoreErrors = true\n')
  const info = await s.worktrees.create(s.repo, 'one')
  const folder = s.worktrees.folderOf(info)
  await s.put(folder, 'new.txt', 'new\n')
  await s.put(folder, 'b.txt', 'changed\n')
  await fs.rm(path.join(folder, 'a.txt'))
  const made = await s.worktrees.commit(info, 'work')
  assert.ok(made.commit)
  assert.equal(s.raw(folder, 'show', '--name-status', '--format=', 'HEAD').trim(), 'D\ta.txt\nM\tb.txt\nA\tnew.txt')
  assert.equal(s.raw(folder, 'ls-files', '-s', 'vendor/lib', 'lib').match(/^160000 /gm)?.length, 2)

  if (process.platform !== 'win32') return
  await s.put(folder, 'first.txt', 'first\n')
  const open = closed(await s.put(folder, 'second.txt', 'second\n'))
  try {
    await assert.rejects(s.worktrees.commit(info, 'more'), /git add failed \(exit code 128\)/)
  } finally {
    open()
  }
  // Nothing of it was staged.
  assert.equal(s.raw(folder, 'diff', '--cached', '--name-only'), '')
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD').trim(), made.commit)
})
