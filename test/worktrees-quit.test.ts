// The app waits for its own git work before it quits (main/git-work.ts), tried with git itself: it
// is told to quit while git is in the middle of a merge into the main folder.
//
// Git is held where it writes a file of the merge, by a filter in the place of one of the person's
// own, until the test lets it go on. So nothing here waits for a set time: what is not over is not
// over because it is held, and not because a clock was faster.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { GitWork, beforeQuitting } from '../src/main/git-work.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { registerWorktreeIpc } from '../src/main/worktree-ipc.ts'
import { worktreeTools } from '../src/main/worktree-tools.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { branchOf } from '../src/shared/worktree.ts'
import type { MergeOutcome, WorktreeInfo } from '../src/shared/worktree.ts'
import { GOES_ON_MS, WAITED_MS, over, until } from './waiting.ts'
import { appBranches, exists, forShell, scratch, usedBy, whereIs, withGit, worktree, worktreesOf } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

const CANCELLED = /^Error: Cancelled\.$/

/** How some work ended: done, or the words of what it was refused with. */
const ended = (work: Promise<unknown>): Promise<string> => work.then(() => 'done', (err: unknown) => String(err))

type Tree = 'one' | 'two'

interface HalfWay {
  s: Scratch
  /** What the app waits for before it quits, and the worktrees that hand their work to it. */
  work: GitWork
  worktrees: Worktrees
  trees: Record<Tree, WorktreeInfo>
  folders: Record<Tree, string>
  /** What was done, in its order. */
  noted: string[]
  /** The file a merge is written down in, as the app writes it down with its conversation. */
  records: string
  /** Asks as the page does. */
  page(channel: string, ...args: unknown[]): Promise<unknown>
  /** The commit the page shows a worktree at, which it asks for a merge with. */
  shown(tree: Tree): string
  /** Asks as a model does, with a tool of the conversation of a worktree. */
  tool(tree: Tree, name: string, args: object): Promise<string>
  /** Resolves once git waits in the middle of the merge. */
  held(): Promise<void>
  letGo(): Promise<void>
  /** The main folder: its commit, what git tells of changes in it, the file of the merge, and whether a lock is on its index. */
  main(): Promise<unknown[]>
  /** The same in the middle of a merge, without what git tells of changes: which files it has written by then is its own matter. */
  midWay(): Promise<unknown[]>
  /** What the app does before it quits, with the time it gives git. Each step is noted. */
  quit(gitMs: number): Promise<void>
}

/**
 * A repository with two worktrees, and the app's ways to them: the page's and a model's. The merge
 * of the first cannot end by itself. As git writes a file of it into the main folder, it waits
 * until it is let go on (`letGo`). By then it holds its lock on the index, and one file of the
 * merge is written and the other is not. The second worktree has a file that is not committed.
 */
async function halfWay(t: TestContext): Promise<HalfWay> {
  const s = await scratch(t)
  const [script, waiting, go, records] = ['wait.mjs', 'waiting.txt', 'go.txt', 'records.json'].map((name) => path.join(s.root, name))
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
  const trees = { one: await worktree(s, 'one'), two: await worktree(s, 'two') }
  const folders = { one: s.worktrees.folderOf(trees.one), two: s.worktrees.folderOf(trees.two) }
  await s.put(folders.one, '.gitattributes', 'w.txt filter=wait\n')
  await s.put(folders.one, 'w.txt', 'written by the merge\n')
  await s.put(folders.two, 'b.txt', 'not committed\n')

  const work = new GitWork()
  const worktrees = new Worktrees({ git: s.git, whereIs, usedBy, work })
  const noted: string[] = []
  const handlers = new Map<string, (event: unknown, ...args: any[]) => unknown>()
  registerWorktreeIpc(
    { handle: (name, listener) => void handlers.set(name, listener) },
    {
      worktrees,
      work,
      hasGit: () => true,
      trusts: async () => true,
      allows: async () => true,
      allow: async () => '',
      forget: async () => '',
      worktreeOf: async (id) => (id === 'one' || id === 'two' ? { info: trees[id], title: `the work of ${id}` } : null),
      running: () => false,
      merged: async (id, done) => {
        await fs.writeFile(records, JSON.stringify({ id, ...done }))
        noted.push('written down')
      },
      recordOf: async () => null,
      undone: async () => {}
    }
  )
  const lock = path.join(s.repo, '.git', 'index.lock')
  const written = (): Promise<string | null> => fs.readFile(path.join(s.repo, 'w.txt'), 'utf8').catch(() => null)
  return {
    s,
    work,
    worktrees,
    trees,
    folders,
    noted,
    records,
    page: (channel, ...args) => Promise.resolve(handlers.get(channel)!(null, ...args)),
    shown: (tree) => s.raw(folders[tree], 'rev-parse', 'HEAD').trim(),
    tool: (tree, name, args) =>
      worktreeTools(new ToolRegistry(), { info: trees[tree], worktrees, work, merged: () => void noted.push('told') }).execute(name, JSON.stringify(args), { workspace: folders[tree], signal: new AbortController().signal }),
    held: () => until(() => exists(waiting)),
    letGo: () => fs.writeFile(go, ''),
    main: async () => [s.raw(s.repo, 'rev-parse', 'HEAD').trim(), s.raw(s.repo, 'status', '--porcelain').trim(), await written(), await exists(lock)],
    midWay: async () => [s.raw(s.repo, 'rev-parse', 'HEAD').trim(), await written(), await exists(lock)],
    quit: (gitMs) => beforeQuitting(work, async () => void noted.push('let go'), { gitMs, releaseMs: WAITED_MS }).then(() => void noted.push('quit'))
  }
}

test('told to quit in the middle of a merge, the app waits for the merge and for its record, and begins no other git work meanwhile', withGit, async (t) => {
  const h = await halfWay(t)
  const { s, worktrees, trees, folders, noted } = h
  const [before] = await h.main()
  assert.deepEqual(await h.main(), [before, '', null, false])

  const asked = h.page('worktrees:merge', 'one', h.shown('one'), 'main') as Promise<MergeOutcome>
  void asked.catch(() => {})
  let afterRelease: Promise<MergeOutcome>
  let quit: Promise<void>
  let late: Promise<string>[] = []
  try {
    await h.held()
    // Ended here, git would leave the main folder like this: at the commit it was at, with a file of the merge missing, and with its lock.
    assert.deepEqual(await over(h.midWay()), [before, null, true])

    quit = h.quit(WAITED_MS)
    // Asked for from here on, git work is not begun. The page and a model are told so at once, as after a stop.
    await over(assert.rejects(h.page('worktrees:merge', 'two', h.shown('two'), 'main'), CANCELLED))
    assert.equal(await over(h.tool('two', 'worktree_merge', { message: 'late' })), 'Error: Cancelled.')
    // What was asked of the repository and waits for its turn there is refused when that comes.
    late = [ended(worktrees.commit(trees.two, 'late')), ended(worktrees.create(s.repo, 'three')), ended(worktrees.remove(trees.two, { discard: true }))]
    // What only reads is answered meanwhile: a page that is still there goes on showing how a worktree stands.
    assert.equal((await over(h.page('worktrees:state', 'two')) as { uncommitted: number }).uncommitted, 1)

    // The app has not gone on, and git is where it was.
    assert.deepEqual(noted, [])
    assert.deepEqual(await over(h.midWay()), [before, null, true])
  } finally {
    await h.letGo()
    afterRelease = over(asked)
    await afterRelease.catch(() => {})
  }

  const merged = await afterRelease
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  await over(quit)
  // The merge was written down before anything was let go of, and the app quit after both.
  assert.deepEqual(noted, ['written down', 'let go', 'quit'])
  // The merge is whole: nothing of it is missing in the main folder, and no lock is left there.
  assert.deepEqual([merged.before, merged.target, merged.commits], [before, 'main', 1])
  assert.deepEqual(await h.main(), [merged.after, '', 'written by the merge\n', false])
  assert.deepEqual(JSON.parse(await fs.readFile(h.records, 'utf8')), { id: 'one', ...merged })

  // Nothing else was begun: the other worktree is as it was, with its file that is not committed, and none was made.
  assert.deepEqual(await over(Promise.all(late)), ['Error: Cancelled.', 'Error: Cancelled.', 'Error: Cancelled.'])
  assert.deepEqual([s.raw(folders.two, 'status', '--porcelain').trim(), s.raw(s.repo, 'rev-parse', branchOf('two')).trim()], ['?? b.txt', trees.two.base])
  assert.deepEqual([appBranches(s), worktreesOf(s)], ['starbench/one starbench/two', ['one', 'repo', 'two']])

  // From then on none of the app's git work is begun, whatever it is: git is not started for it, and the repository is not even looked at.
  let started = 0
  const start = s.git['start']
  s.git['start'] = (...args) => {
    started++
    return start.apply(s.git, args)
  }
  const asks: Record<string, () => Promise<unknown>> = {
    create: () => worktrees.create(s.repo, 'three'),
    commit: () => worktrees.commit(trees.two, 'late'),
    update: () => worktrees.update(trees.two),
    merge: () => worktrees.merge(trees.two, 'late'),
    undo: () => worktrees.undo(s.repo, merged),
    remove: () => worktrees.remove(trees.two, { discard: true }),
    removable: () => worktrees.removable(trees.two),
    history: () => worktrees.history(trees.one, ['w.txt']),
    resolve: () => worktrees.resolve(trees.one, 'w.txt', 'main')
  }
  for (const [what, ask] of Object.entries(asks)) await assert.rejects(over(ask()), CANCELLED, what)
  assert.equal(started, 0)
  assert.deepEqual(await h.main(), [merged.after, '', 'written by the merge\n', false])
  assert.deepEqual([s.raw(folders.two, 'status', '--porcelain').trim(), appBranches(s)], ['?? b.txt', 'starbench/one starbench/two'])
})

test('where git is not over in the time the app gives it, the app waits no longer, and quits as it did before', withGit, async (t) => {
  const h = await halfWay(t)
  const [before] = await h.main()
  const asked = h.page('worktrees:merge', 'one', h.shown('one'), 'main') as Promise<MergeOutcome>
  void asked.catch(() => {})
  let afterRelease: Promise<MergeOutcome>
  try {
    await h.held()
    // However long this computer takes for it, git is not over: it is held.
    await over(h.quit(1))
    assert.deepEqual(h.noted, ['let go', 'quit'])
    // The app is gone by now, and git with it, in the middle of the merge. Nothing is written down.
    assert.deepEqual(await over(h.midWay()), [before, null, true])
    assert.equal(await exists(h.records), false)
  } finally {
    await h.letGo()
    afterRelease = over(asked)
    await afterRelease.catch(() => {})
  }
  // Here nothing ends git, so the merge is made to its end all the same. Nothing was broken off by the wait being given up.
  const merged = await afterRelease
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  assert.deepEqual(h.noted, ['let go', 'quit', 'written down'])
  assert.deepEqual(await h.main(), [merged.after, '', 'written by the merge\n', false])
})

test('with no git work under way the app does not wait before it quits, whatever git did before', withGit, async (t) => {
  const h = await halfWay(t)
  // Nothing holds git this time.
  await h.letGo()
  const merged = (await over(h.page('worktrees:merge', 'one', h.shown('one'), 'main'))) as MergeOutcome
  assert.equal(merged.kind, 'merged')
  assert.equal((await over(h.worktrees.commit(h.trees.two, 'the rest'))).files, 1)
  assert.match(await over(h.tool('two', 'worktree_merge', {})), /^Merged into main: 1 file\(s\), /)
  assert.deepEqual(h.noted, ['written down', 'told'])

  let later = false
  const next = new Promise<void>((resolve) =>
    setImmediate(() => {
      later = true
      resolve()
    })
  )
  await over(h.quit(GOES_ON_MS))
  // The next thing the process had to do has not been done yet: nothing was waited for, not for a moment.
  assert.deepEqual([h.noted, later], [['written down', 'told', 'let go', 'quit'], false])
  await next
})
