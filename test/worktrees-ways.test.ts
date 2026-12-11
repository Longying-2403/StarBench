// The folders that git goes by way of as it compares what is in two files, tried with git itself:
// they are looked at before that, and where it cannot be told where one leads, nothing is merged.

import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { gitEnv } from '../src/main/git.ts'
import type { Git, GitAt } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { listen } from './pipe.ts'
import { add, answering, changesIn, exists, explained, feed, forShell, LINES, meddling, nothing, places, program, refused, scratch, together, usedBy, whereIs, windowsGit, worktree } from './worktree-scratch.ts'
import type { Change, Scratch } from './worktree-scratch.ts'

/** Two links that lead to each other: where one leads cannot be told, as of one to another computer. Nothing is gone to. */
async function circle(s: Scratch): Promise<string> {
  const [round, about] = [path.join(s.root, 'round'), path.join(s.root, 'about')]
  await fs.symlink(about, round, 'junction')
  await fs.symlink(round, about, 'junction')
  return round
}

/** A refusal for a link at this place. */
const awayAt = (at: string) => (err: unknown): boolean => {
  refused(/^Git was not run: the way to .* goes through a link to another computer, or through one that leads where it cannot be told/)(err)
  assert.ok((err as Error).message.includes(`the way to ${at.trimEnd()} goes`), (err as Error).message)
  return true
}

/** The commands that are run for a repository from now on, without what each of them is given. */
function startedBy(s: Scratch): string[] {
  const started: string[] = []
  const start = s.git['start'].bind(s.git)
  s.git['start'] = (program, cwd, args, ...rest) => {
    const at = args.findIndex((arg, i) => !arg.startsWith('-') && args[i - 1] !== '-c')
    started.push(args.slice(at).join(' '))
    return start(program, cwd, args, ...rest)
  }
  return started
}

/** Commits of just the files that are told for each. Every one is a git branch of its own, by its name. */
function commitsOf(s: Scratch, wanted: Record<string, { after?: string[]; files: Record<string, string> }>): void {
  const data = (text: string): string => `data ${Buffer.byteLength(text)}\n${text}\n`
  const each = Object.entries(wanted).map(([name, { after = [], files }]) => [
    `commit refs/heads/${name}\ncommitter Scratch <scratch@example.invalid> 1700000000 +0000\n`,
    data(name),
    ...after.map((one, i) => `${i === 0 ? 'from' : 'merge'} refs/heads/${one}\n`),
    'deleteall\n',
    ...Object.entries(files).map(([file, text]) => `M 100644 inline ${file}\n${data(text)}`)
  ])
  feed(s, s.repo, Buffer.from(each.flat().join('')), 'fast-import', '--quiet')
}

/** Keeps something among the objects of git, just as git does. It would not take some of this, and is one more program each time. */
function objectOf(s: Scratch, kind: 'blob' | 'tree' | 'commit', content: Buffer): string {
  const whole = Buffer.concat([Buffer.from(`${kind} ${content.length}\0`), content])
  const id = createHash('sha1').update(whole).digest('hex')
  const file = path.join(s.repo, '.git', 'objects', id.slice(0, 2), id.slice(2))
  mkdirSync(path.dirname(file), { recursive: true })
  if (!existsSync(file)) writeFileSync(file, deflateSync(whole))
  return id
}

/** What git keeps of a folder with just these in it, each with its kind and its object. A name can be any bytes. */
function treeOf(s: Scratch, entries: readonly (readonly [kind: string, name: string | readonly number[], id: string])[]): string {
  const named = entries.map(([kind, name, id]) => ({ kind, name: typeof name === 'string' ? Buffer.from(name) : Buffer.from(name), id }))
  // In the order that git has them in: a folder as if its name ended with a separator.
  const key = ({ kind, name }: { kind: string; name: Buffer }): Buffer => (kind === '40000' ? Buffer.concat([name, Buffer.from('/')]) : name)
  named.sort((a, b) => Buffer.compare(key(a), key(b)))
  return objectOf(s, 'tree', Buffer.concat(named.flatMap(({ kind, name, id }) => [Buffer.from(`${kind} `), name, Buffer.from([0]), Buffer.from(id, 'hex')])))
}

/** A commit of what `treeOf` made. */
function commitOf(s: Scratch, tree: string, ...after: string[]): string {
  const who = 'Scratch <scratch@example.invalid> 1700000000 +0000'
  return objectOf(s, 'commit', Buffer.from(`tree ${tree}\n${after.map((one) => `parent ${one}\n`).join('')}author ${who}\ncommitter ${who}\n\nmade\n`))
}

test('nothing is merged into a worktree where git could go by a link that leads where it cannot be told', windowsGit, async (t) => {
  const move =
    (from: string, to: string, text: string): Change =>
    async (put, git, dir) => {
      await fs.mkdir(path.dirname(path.join(dir, to)), { recursive: true })
      git('mv', from, to)
      await put(to, text)
      git('add', '-f', to)
    }
  const changed =
    (name: string, text: string): Change =>
    async (put, git) => {
      await put(name, text)
      git('add', '-f', name)
    }
  const [ours, theirs] = [`${LINES}ours\n`, `theirs\n${LINES}`]
  const module = (id: string): Change => async (_put, git, dir) => {
    await fs.mkdir(path.join(dir, 'linked'), { recursive: true })
    git('update-index', '--add', '--cacheinfo', `160000,${id.repeat(40)},linked`)
  }
  /** Each: what both begin with, what the worktree and the main folder do, what is told, and whether something would come to where the link is. */
  const cases: Record<string, [first: Change, ours: Change, theirs: Change, at: string, comes: boolean]> = {
    'a file that the worktree has moved, and the main folder changes': [changed('linked/x.txt', LINES), move('linked/x.txt', 'other/x.txt', ours), changed('linked/x.txt', theirs), 'linked', false],
    'the same, further in': [changed('linked/in/x.txt', LINES), move('linked/in/x.txt', 'other/x.txt', ours), changed('linked/in/x.txt', theirs), 'linked/in', false],
    'a file that the main folder moves there': [changed('b.txt', LINES), changed('b.txt', ours), move('b.txt', 'linked/b.txt', theirs), 'linked', true],
    'a module that the worktree has not any more': [module('1'), async (_put, git) => git('rm', '-q', '--cached', 'linked'), module('2'), 'linked', true]
  }
  for (const [what, [first, mine, others, told, comes]] of Object.entries(cases)) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const round = await circle(s)
    const { info, folder, commit } = await together(s, first)
    await commit(folder, mine)
    await commit(s.repo, others)
    const link = path.join(folder, 'linked')
    await fs.rm(link, { recursive: true, force: true })
    const head = s.raw(folder, 'rev-parse', 'HEAD')
    const away = path.join(folder, ...told.split('/'))
    // Behind one that stays on this computer, where it is further in.
    if (told !== 'linked') await fs.symlink(outside, link, 'junction')
    await fs.symlink(round, away, 'junction')
    assert.equal(changesIn(s, folder), 0, what)
    const started = startedBy(s)
    for (const step of [() => s.worktrees.update(info), () => s.worktrees.merge(info, 'unused')]) await assert.rejects(step(), awayAt(away), what)
    assert.deepEqual(started.filter((args) => /^(?:merge|merge-tree) /.test(args)), [], what)
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head, what)

    // One that stays on this computer is no more in the way than it was.
    await fs.unlink(away)
    if (told === 'linked') await fs.symlink(outside, link, 'junction')
    if (comes) {
      await assert.rejects(s.worktrees.update(info), explained(/never committed to this .*: linked\. One that ends/), what)
      assert.equal(started.filter((args) => args.startsWith('merge-tree ')).length, 1, what)
      await fs.unlink(link)
    }
    assert.equal((await s.worktrees.update(info)).kind, what.startsWith('a module') ? 'conflict' : 'updated', what)
    assert.deepEqual(await fs.readdir(outside), [], what)
    if (!comes) assert.equal(await fs.readFile(path.join(folder, 'other', 'x.txt'), 'utf8'), `theirs\n${ours}`, what)
    if (!comes) assert.equal((await fs.lstat(link)).isSymbolicLink(), true, what)
  }
})

test('the folders are looked at of all commits that git can need for a merge', windowsGit, async (t) => {
  const start = { '.gitignore': 'far-*\n', 'a.txt': 'AAA\n' }
  const file = (...names: string[]): Record<string, string> => Object.fromEntries(names.map((name) => [name, `${name}\n${LINES}`]))
  /** Each: the commits, and the folders that only older ones have files in. */
  const cases: Record<string, [Parameters<typeof commitsOf>[1], string[]]> = {
    'one that both sides have moved on from': [
      { base: { files: { ...start, ...file('far-1/x.txt') } }, mine: { after: ['base'], files: { ...start, ...file('mine.txt') } }, theirs: { after: ['base'], files: { ...start, ...file('theirs.txt') } } },
      ['far-1']
    ],
    'two, with one before both': [
      {
        root: { files: { ...start, ...file('far-1/x.txt') } },
        b1: { after: ['root'], files: { ...start, ...file('b1.txt') } },
        b2: { after: ['root'], files: { ...start, ...file('b2.txt', 'far-2/x.txt') } },
        mine: { after: ['b2', 'b1'], files: { ...start, ...file('b1.txt', 'b2.txt', 'mine.txt') } },
        theirs: { after: ['b1', 'b2'], files: { ...start, ...file('b1.txt', 'b2.txt', 'theirs.txt') } }
      },
      ['far-1', 'far-2']
    ],
    'three, with another one before any two of them': [
      {
        root: { files: start },
        x: { after: ['root'], files: { ...start, ...file('far-1/x.txt') } },
        y: { after: ['root'], files: { ...start, ...file('far-2/x.txt') } },
        z: { after: ['root'], files: { ...start, ...file('far-3/x.txt') } },
        b1: { after: ['x', 'y'], files: { ...start, ...file('b1.txt') } },
        b2: { after: ['x', 'z'], files: { ...start, ...file('b2.txt') } },
        b3: { after: ['y', 'z'], files: { ...start, ...file('b3.txt') } },
        mine: { after: ['b1', 'b2', 'b3'], files: { ...start, ...file('b1.txt', 'b2.txt', 'b3.txt', 'mine.txt') } },
        theirs: { after: ['b3', 'b2', 'b1'], files: { ...start, ...file('b1.txt', 'b2.txt', 'b3.txt', 'theirs.txt') } }
      },
      ['far-1', 'far-2', 'far-3']
    ],
    'two, with two before both, and one before those': [
      {
        root: { files: { ...start, ...file('far-1/x.txt') } },
        a1: { after: ['root'], files: { ...start, ...file('a1.txt') } },
        a2: { after: ['root'], files: { ...start, ...file('a2.txt') } },
        b1: { after: ['a1', 'a2'], files: { ...start, ...file('a1.txt', 'a2.txt', 'b1.txt') } },
        b2: { after: ['a2', 'a1'], files: { ...start, ...file('a1.txt', 'a2.txt', 'b2.txt') } },
        mine: { after: ['b1', 'b2'], files: { ...start, ...file('a1.txt', 'a2.txt', 'b1.txt', 'b2.txt', 'mine.txt') } },
        theirs: { after: ['b2', 'b1'], files: { ...start, ...file('a1.txt', 'a2.txt', 'b1.txt', 'b2.txt', 'theirs.txt') } }
      },
      ['far-1']
    ]
  }
  for (const [what, [wanted, folders]] of Object.entries(cases)) {
    const s = await scratch(t)
    const round = await circle(s)
    commitsOf(s, wanted)
    s.raw(s.repo, 'reset', '-q', '--hard', 'mine')
    const info = await worktree(s, 'one')
    s.raw(s.repo, 'reset', '-q', '--hard', 'theirs')
    for (const name of folders) {
      const link = path.join(s.worktrees.folderOf(info), name)
      await fs.symlink(round, link, 'junction')
      await assert.rejects(s.worktrees.update(info), awayAt(link), `${what}: ${name}`)
      await fs.unlink(link)
    }
    assert.match((await s.worktrees.update(info)).kind, /^(?:updated|conflict)$/, what)
  }
})

test('for a merge, folders are looked at right before git works it out, right before it is made, and only where git compares something', windowsGit, async (t) => {
  for (const [words, when] of [['merge-tree', 'before'], ['merge-tree', 'after'], ['merge --no-edit', 'before']] as const) {
    const s = await scratch(t)
    const round = await circle(s)
    const { info, folder, commit } = await together(s, async (put) => put('linked/x.txt', LINES))
    // Gone on one side, and changed on neither: git can still take it for one that was moved.
    await commit(folder, async (put, git) => {
      git('rm', '-q', '-r', 'linked')
      await add('own.txt')(put, git, '')
    })
    const theirs: Change = async (_put, git) => git('rm', '-q', '-r', 'linked')
    await commit(s.repo, theirs)
    const link = path.join(folder, 'linked')
    const head = s.raw(folder, 'rev-parse', 'HEAD')
    const started = startedBy(s)
    const meddled = new Worktrees({ whereIs, usedBy, git: meddling(s, words, when, () => fs.symlink(round, link, 'junction')) })
    await assert.rejects(meddled.update(info), awayAt(link), `${when} ${words}`)
    assert.deepEqual(started.map((args) => args.split(' ')[0]).filter((one) => one.startsWith('merge') && one !== 'merge-base'), words === 'merge-tree' && when === 'before' ? [] : ['merge-tree'])
    assert.equal(s.raw(folder, 'rev-parse', 'HEAD'), head)
    assert.equal(await exists(path.join(s.repo, '.git', 'worktrees', 'one', 'MERGE_HEAD')), false)
    // Elsewhere, no path leads to another computer, and nothing is looked at for it.
    const elsewhere = new Worktrees({ whereIs, usedBy, git: s.git, windows: false })
    started.length = 0
    assert.equal((await elsewhere.update(info)).kind, 'updated')
    assert.deepEqual(started.filter((args) => /^merge-base --all /.test(args)), [])
    await fs.unlink(link)
  }

  // Where it only moves forward, git compares nothing, and the link is not asked about.
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => put('linked/x.txt', LINES))
  await commit(s.repo, async (_put, git) => git('rm', '-q', '-r', 'linked'))
  const started = startedBy(s)
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  await commit(s.repo, add('later.txt'))
  await fs.symlink(await circle(s), path.join(folder, 'linked'), 'junction')
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
  assert.deepEqual(started.filter((args) => /^merge-base --all /.test(args)), [])
})

test('a name in a commit by which nobody can tell where git goes keeps a merge from being made, but for one in an older commit', windowsGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, nothing)
  const [id, ignored] = ['a.txt', '.gitignore'].map((name) => s.raw(s.repo, 'rev-parse', `HEAD:${name}`).trim())
  const files = [['100644', 'a.txt', id], ['100644', '.gitignore', ignored]] as const
  /** With a file that is like no other. */
  const [mineToo, theirsToo] = ['mine.txt', 'theirs.txt'].map((name) => treeOf(s, [...files, ['100644', name, objectOf(s, 'blob', Buffer.from(`${name}\n`))]]))
  const inFolder = treeOf(s, [['100644', 'x.txt', id]])
  const first = s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const lost = (...names: string[]) => (err: unknown): boolean => {
    explained(/^Nothing was merged\. The merge needs these places in the worktree, .* or where it cannot be told what lies there: /)(err)
    assert.deepEqual(/lies there: (.*)\. One that ends/s.exec((err as Error).message)?.[1].split(', ').sort(), names.sort())
    return true
  }
  const unreadable = String.fromCharCode(0xfffd)
  /** Each: the name of a folder, how it is told, and what it is to Windows, which counts where only an older commit has it. Null: that keeps a merge from being made as well. */
  const odd: [name: string | number[], told: string, is: string | null][] = [
    ['..', '..', null],
    ['.git', '.git', null],
    ['.git.', '.git.', null],
    ['C:', 'C:', null],
    ['x:y', 'x:y', null],
    ['\\x', '\\x', null],
    ['x\\..\\..\\y', 'x\\..\\..\\y', null],
    ['x\\y', 'x\\y', 'x/y'],
    ['x.', 'x.', 'x'],
    ['x..', 'x..', 'x..'],
    ['x ', 'x ', 'x '],
    ['x .', 'x .', 'x '],
    ['xx:y', 'xx:y', 'xx'],
    ['xx.::$INDEX_ALLOCATION', 'xx.::$INDEX_ALLOCATION', 'xx.'],
    [[0xb9, 0xfd], unreadable.repeat(2), ''],
    [[0x78, 0xed, 0xa0, 0x80], `x${unreadable.repeat(3)}`, ''],
    [[0xb9, 0xfd, ...Buffer.from('\\..\\..\\y')], `${unreadable.repeat(2)}\\..\\..\\y`, null]
  ]

  // In what the main folder is at: the name of a folder, also further in, and of a module.
  await commit(folder, add('own.txt'))
  const git = s.git.at(s.repo, folder)
  const started = startedBy(s)
  for (const [name, told] of odd) {
    const head = commitOf(s, treeOf(s, [...files, ['40000', name, inFolder], ['40000', 'fine', treeOf(s, [['40000', name, inFolder]])], ['40000', 'lib', treeOf(s, [['160000', name, first]])]]), first)
    await assert.rejects(s.worktrees['mergeOf'](git, head), lost(`${told}/x.txt`, `fine/${told}/x.txt`, `lib/${told}`.trim()), told)
  }
  s.raw(s.repo, 'update-ref', 'refs/heads/main', commitOf(s, treeOf(s, [...files, ['40000', 'x.', inFolder]]), first))
  await assert.rejects(s.worktrees.update(info), lost('x./x.txt'))
  assert.deepEqual(started.filter((args) => /^(?:merge|merge-tree) /.test(args)), [])
  // The name of a file does not count, as git goes no further than its folder.
  const named = commitOf(s, treeOf(s, [...files, ['40000', 'fine', treeOf(s, [['100644', [0xb9, 0xfd], id]])]]), first)
  assert.deepEqual((await s.worktrees['mergeOf'](git, named)).ways, ['fine'])

  // In an older commit, which both sides have moved on from.
  const round = await circle(s)
  for (const [name, told, is] of odd) {
    const base = commitOf(s, treeOf(s, [...files, ['40000', name, inFolder], ['40000', 'linked', treeOf(s, [['40000', name, inFolder]])]]), first)
    s.raw(folder, 'reset', '-q', '--hard', commitOf(s, mineToo, base))
    const theirs = commitOf(s, theirsToo, base)
    if (is === null) {
      // A drive is one only at the beginning of a path.
      await assert.rejects(s.worktrees['mergeOf'](git, theirs), lost(`${told}/x.txt`, ...(told.includes(':') ? [] : [`linked/${told}/x.txt`])), told)
      continue
    }
    // What it is to Windows is looked at, and so are the folders above it in any case.
    for (const at of is === '' ? ['linked'] : ['linked', is, `linked/${is}`]) {
      const link = path.join(folder, ...at.split('/'))
      await fs.mkdir(path.dirname(link), { recursive: true })
      await fs.symlink(round, link, 'junction')
      await assert.rejects(s.worktrees['mergeOf'](git, theirs), awayAt(link), `${told}: ${at}`)
      await fs.unlink(link)
      await fs.rm(path.join(folder, at.split('/')[0]), { recursive: true, force: true })
    }
    const { ways } = await s.worktrees['mergeOf'](git, theirs)
    assert.deepEqual(ways.sort(), (is === '' ? ['linked'] : is === 'x/y' ? ['linked', 'linked/x', 'linked/x/y', 'x', 'x/y'] : ['linked', `linked/${is}`, is]).sort(), told)
    if (name !== 'x.' && is !== '') continue
    s.raw(s.repo, 'update-ref', 'refs/heads/main', theirs)
    assert.equal((await s.worktrees.update(info)).kind, 'updated', told)
  }

  // It is no older one where the worktree is at it as well. Its index need not tell of it.
  const [base, theirs] = [first, commitOf(s, theirsToo, first)]
  s.raw(folder, 'reset', '-q', '--hard', commitOf(s, mineToo, first))
  for (const [kinds, fine] of [['000000 100644', true], ['100644 000000', false], ['100644 100644', false]] as const) {
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      return {
        read: (args, opts) => real.read(args, opts),
        run: async (args, opts) => {
          if (args[0] !== 'diff' || args.at(-2) !== base) return real.run(args, opts)
          const name = Buffer.concat([Buffer.from([0xb9, 0xfd]), Buffer.from('/x.txt')])
          opts?.only?.(`:${kinds} 0000000 1111111 M`, Buffer.alloc(0), 0)
          opts?.only?.(name.toString('utf8'), name, 1)
          return { code: 0, stdout: '', stderr: '' }
        }
      }
    }
    const told = new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git })
    const ways = told['waysOfMerge'](at(s.repo, folder), theirs)
    if (fine) assert.deepEqual(await ways, [], kinds)
    else await assert.rejects(ways, lost(`${unreadable.repeat(2)}/x.txt`), kinds)
  }
  // The place of a module is a folder, whichever of the two has it.
  for (const [kinds, expected] of [['160000 000000', ['in/lib', 'in']], ['000000 160000', ['in/lib', 'in']], ['100644 160000', ['in/lib', 'in']], ['100644 120000', ['in']]] as const) {
    const run: GitAt['run'] = async (_args, opts) => {
      opts?.only?.(`:${kinds} 0000000 1111111 M`, Buffer.alloc(0), 0)
      opts?.only?.('in/lib', Buffer.from('in/lib'), 1)
      return { code: 0, stdout: '', stderr: '' }
    }
    const { folders, odd } = await s.worktrees['waysBetween']({ run, read: () => Promise.reject(new Error('not asked')) }, ['one', 'other'])
    assert.deepEqual([folders, odd], [expected, []], kinds)
  }
})

test('two histories that have nothing in common are told of by git itself, and what keeps it from saying so as that', windowsGit, async (t) => {
  const s = await scratch(t)
  const info = await worktree(s, 'one')
  commitsOf(s, { unlike: { files: { 'b.txt': 'BBB\n' } } })
  s.raw(s.repo, 'reset', '-q', '--hard', 'unlike')
  const failing = new Worktrees({ whereIs, usedBy, git: answering(s, { 'merge-base --all': { code: 128, stdout: '', stderr: 'fatal: something else' } }) })
  await assert.rejects(failing.update(info), /something else/)
  await assert.rejects(s.worktrees.update(info), /refusing to merge unrelated histories/)
})

test('it is not looked for all commits that a merge can need for longer than a merge may take', windowsGit, async (t) => {
  const s = await scratch(t)
  const start = { 'a.txt': 'AAA\n' }
  commitsOf(s, {
    root: { files: start },
    b1: { after: ['root'], files: { ...start, 'b1.txt': '1\n' } },
    b2: { after: ['root'], files: { ...start, 'b2.txt': '2\n' } },
    mine: { after: ['b2', 'b1'], files: { ...start, 'b1.txt': '1\n', 'b2.txt': '2\n', 'mine.txt': '3\n' } },
    theirs: { after: ['b1', 'b2'], files: { ...start, 'b1.txt': '1\n', 'b2.txt': '2\n', 'theirs.txt': '4\n' } }
  })
  s.raw(s.repo, 'reset', '-q', '--hard', 'mine')
  const info = await worktree(s, 'one')
  s.raw(s.repo, 'reset', '-q', '--hard', 'theirs')
  const started = startedBy(s)
  const compared = (): string[] => started.filter((args) => /^(?:merge-base --all|diff --raw) /.test(args)).map((args) => args.split(' ')[0])
  const now = Date.now
  for (const [words, number, expected] of [['merge-base --all', 1, ['merge-base']], ['merge-base --all', 2, ['merge-base', 'merge-base']], ['diff --raw', 1, ['merge-base', 'merge-base', 'diff']]] as const) {
    let later = 0
    const clock = t.mock.method(Date, 'now', () => now() + later)
    started.length = 0
    const slow = new Worktrees({ whereIs, usedBy, git: meddling(s, words, 'after', async () => (later = 10 * 60_000 + 1000), number) })
    await assert.rejects(slow.update(info), /^Error: Git took longer than 600 seconds and was stopped\.$/, words)
    assert.deepEqual(compared(), expected, words)
    clock.mock.restore()
  }
  assert.equal((await s.worktrees.update(info)).kind, 'updated')
})

test('where git cannot be asked for what was renamed in a merge, the history is told without it, or not at all', windowsGit, async (t) => {
  const drawn = (how: string): string => `${how}\n${LINES}`
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => {
    await put('linked/x.txt', drawn('at first'))
    await put('b.txt', 'BBB\n')
  })
  await commit(folder, async (put, git, dir) => {
    await fs.mkdir(path.join(dir, 'other'))
    git('mv', 'linked/x.txt', 'other/x.txt')
    await put('other/x.txt', drawn('in the worktree'))
    git('add', 'other')
  })
  await commit(s.repo, async (put, git) => {
    await put('linked/x.txt', drawn('in the main folder'))
    git('add', '-f', 'linked')
  })
  const clash = await s.worktrees.update(info)
  assert.deepEqual(clash.kind === 'conflict' && clash.files, ['other/x.txt'])
  const whole = await s.worktrees.history(info, ['other/x.txt'])
  assert.deepEqual([whole[0].also, whole[0].worktree.length, whole[0].main.length], [['linked/x.txt'], 1, 1])

  const link = path.join(folder, 'linked')
  await fs.rm(link, { recursive: true, force: true })
  await fs.symlink(await circle(s), link, 'junction')
  await assert.rejects(s.worktrees.history(info, ['other/x.txt']), awayAt(link))
  // Elsewhere, no path leads to another computer, and nothing is looked at for it.
  const started = startedBy(s)
  assert.deepEqual(await new Worktrees({ whereIs, usedBy, git: s.git, windows: false }).history(info, ['other/x.txt']), whole)
  assert.deepEqual(started.filter((args) => args.startsWith('diff --raw ')), [])
  await fs.unlink(link)
  assert.deepEqual(await s.worktrees.history(info, ['other/x.txt']), whole)
  // Where git says nothing of it, and where a name cannot be told, it is told by the one name.
  const alone = [{ file: 'other/x.txt', worktree: whole[0].worktree, main: [] }]
  const none = new Worktrees({ whereIs, usedBy, git: answering(s, { 'diff --raw': { code: 128, stdout: '', stderr: 'fatal: no merge base' } }) })
  assert.deepEqual(await none.history(info, ['other/x.txt']), alone)
  const asked = async (answer: NonNullable<GitAt['run']>): Promise<unknown> => {
    const at = (repo: string, cwd: string): GitAt => {
      const real = s.git.at(repo, cwd)
      return { read: (args, opts) => real.read(args, opts), run: (args, opts) => (args[1] === '--raw' ? answer(args, opts) : real.run(args, opts)) }
    }
    started.length = 0
    return new Worktrees({ whereIs, usedBy, git: { at } as unknown as Git }).history(info, ['other/x.txt'])
  }
  const odd: GitAt['run'] = async (_args, opts) => {
    opts?.only?.(':100644 000000 0000000 1111111 D', Buffer.alloc(0), 0)
    opts?.only?.('../x.txt', Buffer.from('../x.txt'), 1)
    return { code: 0, stdout: '', stderr: '' }
  }
  assert.deepEqual(await asked(odd), alone)
  assert.deepEqual(started.filter((args) => args.startsWith('diff -M ')), [])
  // Whatever else keeps git from being asked keeps it from all that comes after that.
  await assert.rejects(asked(() => Promise.reject(new Error('not asked'))), /^Error: not asked$/)
})

test('nothing that is run looks for attributes by way of a link that no index tells of, as git does by itself', windowsGit, async (t) => {
  // A file that is looked for in this place is a pipe of this test, which tells of each look.
  const { place, looked } = await listen(t, '.gitattributes')
  const own = (s: Scratch): NodeJS.ProcessEnv => gitEnv(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') })
  /** Git left to itself, while the pipe is answered. */
  const alone = (s: Scratch, cwd: string, ...args: string[]): Promise<number> =>
    new Promise((resolve) => execFile(program!, args, { cwd, env: own(s), windowsHide: true }, () => resolve(0))).then(looked)

  // What was committed, with an ignored link in the place of the folder that a file was moved out of.
  const one = await scratch(t)
  const moved = await together(one, async (put) => put('linked/x.txt', LINES))
  const link = path.join(moved.folder, 'linked')
  await fs.mkdir(path.join(moved.folder, 'other'))
  one.raw(moved.folder, 'mv', 'linked/x.txt', 'other/x.txt')
  await one.put(moved.folder, 'other/x.txt', `${LINES}last\n`)
  one.raw(moved.folder, 'add', 'other/x.txt')
  await fs.rm(link, { recursive: true, force: true })
  const made = await fs.symlink(place, link, 'dir').then(() => true, () => false)
  if (!made) return t.skip('this computer lets no symbolic links be made')
  t.after(() => fs.unlink(link).catch(() => {}))
  assert.ok((await alone(one, moved.folder, 'commit', '-m', 'moved')) > 0)
  one.raw(moved.folder, 'reset', '-q', '--soft', 'HEAD~1')
  assert.match((await one.worktrees.commit(moved.info, 'moved')).commit ?? '', /^[0-9a-f]{40}$/)
  assert.equal(await looked(), 0)
  // A merge that compares it: the worktree has moved it, and the main folder changes it.
  await moved.commit(one.repo, async (put, git) => put('linked/x.txt', `first\n${LINES}`).then(() => git('add', '-f', 'linked')))
  assert.ok((await alone(one, moved.folder, 'merge-tree', '--write-tree', 'HEAD', 'main')) > 0)
  await assert.rejects(one.worktrees.update(moved.info), awayAt(link))
  assert.equal(await looked(), 0)

  // What a merge comes to, where the link comes with it: git makes one, and then compares what was there.
  const two = await scratch(t)
  const linked = await together(two, async (put) => {
    await put('old/x.txt', LINES)
    await put('.gitattributes', 'old symlink=dir\n')
  })
  two.raw(two.repo, 'config', 'core.symlinks', 'true')
  const [another, both, clash] = [await worktree(two, 'two'), await worktree(two, 'both'), await worktree(two, 'clash')]
  // Git would read a link to the pipe itself back in other words, which is a change. So there is another one in between.
  const gate = path.join(two.root, 'gate')
  await fs.symlink(place, gate, 'dir')
  t.after(() => fs.unlink(gate).catch(() => {}))
  await fs.writeFile(path.join(two.root, 'target'), forShell(gate))
  const target = two.raw(two.repo, 'hash-object', '-w', path.join(two.root, 'target')).trim()
  const replaced: Change = async (_put, git) => {
    git('rm', '-q', '-r', '--cached', 'old')
    git('update-index', '--add', '--cacheinfo', `120000,${target},old`)
  }
  await linked.commit(linked.folder, replaced)
  const tip = two.raw(linked.folder, 'rev-parse', 'HEAD').trim()
  const beside = path.join(two.root, 'beside')
  two.raw(two.repo, 'worktree', 'add', '-q', '--detach', beside, 'main')
  assert.ok((await alone(two, beside, 'merge', '--ff-only', tip)) > 0)
  assert.equal((await fs.lstat(path.join(beside, 'old'))).isSymbolicLink(), true)
  await alone(two, linked.folder, 'reset', '-q', '--hard')
  assert.equal(changesIn(two, linked.folder), 0)
  assert.equal((await two.worktrees.merge(linked.info, 'unused')).kind, 'merged')
  assert.equal(await looked(), 0)
  assert.equal((await two.worktrees.update(another)).kind, 'updated')
  assert.equal(await looked(), 0)
  // The same where both sides have moved on, and where something else clashes.
  await linked.commit(two.worktrees.folderOf(both), add('own.txt'))
  two.raw(two.repo, 'worktree', 'add', '-q', '--detach', path.join(two.root, 'alike'), 'starbench/both')
  assert.ok((await alone(two, path.join(two.root, 'alike'), 'merge', '--no-edit', 'main')) > 0)
  assert.equal((await two.worktrees.update(both)).kind, 'updated')
  await two.put(two.worktrees.folderOf(both), 'later.txt', 'later\n')
  assert.equal((await two.worktrees.merge(both, 'later')).kind, 'merged')
  await linked.commit(two.worktrees.folderOf(clash), async (put, git) => put('a.txt', 'in the worktree\n').then(() => git('add', 'a.txt')))
  await linked.commit(two.repo, async (put, git) => put('a.txt', 'in the main folder\n').then(() => git('add', 'a.txt')))
  assert.equal((await two.worktrees.update(clash, { giveUp: true })).kind, 'conflict')
  assert.equal((await fs.lstat(path.join(two.worktrees.folderOf(clash), 'old'))).isDirectory(), true)
  const left = await two.worktrees.update(clash)
  assert.deepEqual(left.kind === 'conflict' && left.files, ['a.txt'])
  // What was renamed cannot be asked for now.
  await assert.rejects(two.worktrees.history(clash, ['a.txt']), awayAt(path.join(two.worktrees.folderOf(clash), 'old')))
  assert.equal((await two.worktrees.resolve(clash, 'a.txt', 'worktree')).kind, 'settled')
  assert.equal((await two.worktrees.merge(clash, 'solved')).kind, 'merged')
  for (const dir of [two.repo, ...[another, both, clash].map((info) => two.worktrees.folderOf(info))]) {
    assert.equal((await fs.lstat(path.join(dir, 'old'))).isSymbolicLink(), true, dir)
  }
  for (const info of [linked.info, another, both, clash]) assert.equal((await two.worktrees.state(info)).uncommitted, 0)
  assert.equal(await looked(), 0)

  // The commits of a clash, where the file that clashes was made of one in a folder that came and went.
  const three = await scratch(t)
  const clashing = await together(three, nothing)
  await clashing.commit(clashing.folder, async (put, git) => put('linked/x.txt', LINES).then(() => git('add', '-f', 'linked')))
  await clashing.commit(clashing.folder, async (put, git) => {
    git('rm', '-q', '-r', 'linked')
    await put('f.txt', `${LINES}in the worktree\n`)
    git('add', 'f.txt')
  })
  await clashing.commit(three.repo, async (put, git) => put('f.txt', `${LINES}in the main folder\n`).then(() => git('add', 'f.txt')))
  three.raw(three.repo, 'config', 'log.follow', 'true')
  const third = path.join(clashing.folder, 'linked')
  await fs.symlink(place, third, 'dir')
  t.after(() => fs.unlink(third).catch(() => {}))
  assert.equal((await three.worktrees.update(clashing.info)).kind, 'conflict')
  assert.equal(await looked(), 0)
  assert.ok((await alone(three, clashing.folder, 'log', '--no-merges', '--format=%h', '-n2', 'MERGE_HEAD..HEAD', '--', 'f.txt')) > 0)
  const [told] = await three.worktrees.history(clashing.info, ['f.txt'])
  assert.deepEqual([told.worktree.length, told.main.length], [1, 1])
  assert.equal(await looked(), 0)
})
