// What the stop of a model's turn does to the work in a worktree, tried with git itself. The
// tools are given that stop. A commit, an update from the main folder and the settling of a file
// hear it until git begins to write, and are carried to their end from there: git that is ended
// in the middle leaves its lock on the index, or files half written. A merge into the main folder
// that is stopped between its steps says what was done in the worktree by then. What a stop does
// to the merge in the main folder itself is in test/worktrees-merge.test.ts.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { ToolRegistry } from '../src/main/tools.ts'
import { stoppedText, worktreeTools } from '../src/main/worktree-tools.ts'
import { MergeStopped } from '../src/main/worktrees.ts'
import type { Merged, WorktreeInfo } from '../src/shared/worktree.ts'
import { GOES_ON_MS, over, runs, until } from './waiting.ts'
import { exists, forShell, scratch, withGit, worktree } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

const CANCELLED = 'Error: Cancelled.'

interface Stopping {
  s: Scratch
  info: WorktreeInfo
  /** The folder of the worktree. */
  folder: string
  /** The merges into the main folder that the conversation was told of. */
  told: Merged[]
  /** Calls a tool of the worktree's, with the stop of a turn. */
  call(name: string, args: object, turn?: AbortController): Promise<string>
  /** Has `turn` stopped right before git is started for the next command that begins with `words`, or as soon as that git has ended. */
  stopAt(words: string, when: 'before' | 'after', turn: AbortController): void
  /**
   * Has git wait in the next command that begins with `words`, as it reads a file in (`clean`)
   * or writes one out (`smudge`): the one that the command does under its lock. The other way goes
   * through at once, as git also has a file read in where it only compares, before it takes the lock.
   * `waits` resolves, with the number of the program that git started for the file, once git waits;
   * `go` lets it go on.
   */
  holdAt(words: string, way: 'clean' | 'smudge'): { waits(): Promise<number>; go(): Promise<void> }
  /** How often git was started for a command that begins with `words`. */
  started(words: string): number
  /** In the worktree's folder or the main one: its commit, what git tells of changes there, whether a lock is on its index, and whether a merge is open. */
  at(dir: string): Promise<[head: string, changes: string, lock: boolean, merging: boolean]>
  /** The lock that git holds on the index of a folder while it writes. */
  lockOf(dir: string): string
}

/**
 * A repository with a worktree, the tools of that, and the means to stop a turn at a given
 * command of git, or to hold git in the middle of one. Git is held by a filter of the person's
 * own, for every `.txt` file where `.gitattributes` names it (`*.txt filter=wait`): it passes
 * the file on as it is, and waits before that while the test holds it.
 */
async function stopping(t: TestContext): Promise<Stopping> {
  const s = await scratch(t)
  const [script, waiting, go, held] = ['wait.mjs', 'waiting.txt', 'go.txt', 'held.txt'].map((name) => path.join(s.root, name))
  await fs.writeFile(
    script,
    `import fs from 'node:fs'
const pieces = []
process.stdin.on('data', (piece) => pieces.push(piece))
process.stdin.on('end', () => {
  const on = () => process.stdout.write(Buffer.concat(pieces), () => process.exit(0))
  // Only the way that is held just now waits.
  if (fs.existsSync(${JSON.stringify(go)}) || fs.readFileSync(${JSON.stringify(held)}, 'utf8') !== process.argv[2]) return on()
  fs.writeFileSync(${JSON.stringify(waiting)}, String(process.pid))
  const timer = setInterval(() => {
    if (!fs.existsSync(${JSON.stringify(go)})) return
    clearInterval(timer)
    on()
  }, 20)
})
setTimeout(() => process.exit(1), ${GOES_ON_MS})
`
  )
  for (const way of ['clean', 'smudge']) s.raw(s.root, 'config', '--global', `filter.wait.${way}`, `'${forShell(process.execPath)}' '${forShell(script)}' ${way}`)
  await fs.writeFile(go, '')
  await fs.writeFile(held, '')
  const info = await worktree(s, 'one')
  const folder = s.worktrees.folderOf(info)
  const told: Merged[] = []
  const tools = worktreeTools(new ToolRegistry(), { info, worktrees: s.worktrees, merged: (done) => void told.push(done) })
  const gitDir = (dir: string): string => (dir === s.repo ? path.join(s.repo, '.git') : path.join(s.repo, '.git', 'worktrees', info.name))

  const seen: string[] = []
  let stop: { words: string; when: 'before' | 'after'; turn: AbortController } | null = null
  let hold: { words: string; way: string; begun(): void } | null = null
  const start = s.git['start']
  s.git['start'] = async (...args) => {
    // What git is told to do stands behind the settings that it is given for the one command.
    const words = args[2].slice(args[2].lastIndexOf('-c') + 2).join(' ')
    seen.push(words)
    const now = stop !== null && words.startsWith(stop.words) ? stop : null
    if (now) stop = null
    if (hold !== null && words.startsWith(hold.words)) {
      const { begun, way } = hold
      hold = null
      await fs.writeFile(held, way)
      await fs.rm(waiting, { force: true })
      await fs.rm(go)
      begun()
    }
    if (now?.when === 'before') now.turn.abort()
    try {
      return await start.apply(s.git, args)
    } finally {
      if (now?.when === 'after') now.turn.abort()
    }
  }
  // Whatever a test leaves held is let go once it is over, so that nothing waits for the program.
  t.after(() => fs.writeFile(go, '').catch(() => {}))

  return {
    s,
    info,
    folder,
    told,
    call: (name, args, turn = new AbortController()) => tools.execute(name, JSON.stringify(args), { workspace: folder, signal: turn.signal }),
    stopAt: (words, when, turn) => void (stop = { words, when, turn }),
    holdAt: (words, way) => {
      let begun = (): void => {}
      const from = new Promise<void>((resolve) => (begun = resolve))
      hold = { words, way, begun }
      return {
        waits: async () => {
          // Not before git is started for that command: the mark of an earlier one tells nothing.
          await over(from)
          let number = ''
          await until(async () => /^\d+$/.test((number = await fs.readFile(waiting, 'utf8').catch(() => ''))))
          return Number(number)
        },
        go: () => fs.writeFile(go, '')
      }
    },
    started: (words) => seen.filter((one) => one.startsWith(words)).length,
    at: async (dir) => [
      s.raw(dir, 'rev-parse', 'HEAD').trim(),
      s.raw(dir, 'status', '--porcelain', '-uall').trimEnd(),
      await exists(path.join(gitDir(dir), 'index.lock')),
      await exists(path.join(gitDir(dir), 'MERGE_HEAD'))
    ],
    lockOf: (dir) => path.join(gitDir(dir), 'index.lock')
  }
}

/** Commits what a folder holds, as the person would at a terminal. */
const commitAll = (s: Scratch, dir: string, message: string): void => {
  s.raw(dir, 'add', '-A')
  s.raw(dir, 'commit', '-q', '-m', message)
}

test('a stop keeps a commit from being begun, and does not break it off: it is made whole, and told as made', withGit, async (t) => {
  const h = await stopping(t)
  const { s, folder } = h
  const commit = (message: string, turn?: AbortController): Promise<string> => h.call('worktree_commit', { message }, turn)
  const COMMITTED = (files: number): RegExp => new RegExp(`^Committed ${files} file\\(s\\) as ([0-9a-f]{10}) on starbench/one\\.$`)
  /** What a commit that was told as made left: the worktree is at it, by that message, with nothing changed and no lock. */
  const made = async (said: string, files: number, message: string): Promise<string> => {
    const id = COMMITTED(files).exec(said)?.[1]
    assert.ok(id, said)
    const [head, changes, lock, merging] = await h.at(folder)
    assert.deepEqual([head.slice(0, 10), changes, lock, merging, s.raw(folder, 'log', '-1', '--format=%s').trim()], [id, '', false, false, message])
    return head
  }
  await s.put(folder, '.gitattributes', '*.txt filter=wait\n')
  await s.put(folder, 'w.txt', 'read in by git\n')
  const first = (await h.at(folder))[0]

  // Stopped right before git is started to stage, nothing is begun: nothing is staged, and there is no commit.
  let turn = new AbortController()
  h.stopAt('add ', 'before', turn)
  assert.equal(await commit('the work', turn), CANCELLED)
  assert.deepEqual([h.started('add '), h.started('commit ')], [1, 0])
  assert.deepEqual(await h.at(folder), [first, '?? .gitattributes\n?? w.txt', false, false])
  assert.equal(s.raw(folder, 'diff', '--cached', '--name-only').trim(), '')

  // Stopped as soon as git has staged, the commit is made all the same, and told with its name.
  turn = new AbortController()
  h.stopAt('add ', 'after', turn)
  const second = await made(await commit('the work', turn), 2, 'the work')
  assert.equal(turn.signal.aborted, true)
  assert.notEqual(second, first)

  // Stopped as soon as git has committed, it is told as committed, and not as stopped.
  await s.put(folder, 'b.txt', 'B\n')
  turn = new AbortController()
  h.stopAt('commit ', 'after', turn)
  const third = await made(await commit('one more', turn), 1, 'one more')
  assert.equal(turn.signal.aborted, true)

  // Stopped while git is staging, git is not ended: it goes on once the file is read in, and the commit is made to its end.
  await s.put(folder, 'w.txt', 'changed, and read in by git once more\n')
  turn = new AbortController()
  const hold = h.holdAt('add ', 'clean')
  const said = commit('held', turn)
  try {
    await hold.waits()
    // By now git holds its lock on the index.
    assert.equal(await exists(h.lockOf(folder)), true)
    turn.abort()
  } finally {
    await hold.go()
    await said.catch(() => {})
  }
  const fourth = await made(await said, 1, 'held')
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD^').trim(), third)
  assert.notEqual(fourth, third)
})

test('a commit that a stop does not end any more is still ended by the time that git is given', withGit, async (t) => {
  const h = await stopping(t)
  const { s, folder } = h
  await s.put(folder, '.gitattributes', '*.txt filter=wait\n')
  await s.put(folder, 'w.txt', 'read in by git\n')
  const before = (await h.at(folder))[0]
  /** The time that the command which stages is given is over once the test says so. */
  let limit: (() => void) | null = null
  const { setTimeout: later } = globalThis
  t.mock.method(globalThis, 'setTimeout', ((act: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms === 10 * 60_000) limit = act
    return later(act, ms, ...(rest as []))
  }) as unknown as typeof setTimeout)

  const turn = new AbortController()
  const hold = h.holdAt('add ', 'clean')
  const said = h.call('worktree_commit', { message: 'the work' }, turn)
  let program = 0
  try {
    program = await hold.waits()
    turn.abort()
    assert.ok(limit, 'git was given its time as it staged')
    ;(limit as () => void)()
    assert.match(await over(said), /^Error: Git took longer than 600 seconds and was stopped\./)
  } finally {
    // On Windows, what git started is ended with it. Elsewhere it goes on, and is let go here.
    if (process.platform === 'win32' && program) await until(() => !runs(program))
    await hold.go()
    await said.catch(() => {})
  }
  // Nothing was committed.
  assert.equal(s.raw(folder, 'rev-parse', 'HEAD').trim(), before)
  assert.equal(h.started('commit '), 0)
})

test('a stop keeps an update from being begun, and does not break the merge off: it is made, or left open, whole', withGit, async (t) => {
  const h = await stopping(t)
  const { s, folder } = h
  const update = (turn?: AbortController): Promise<string> => h.call('worktree_update', {}, turn)
  // Both have a commit of their own. The main folder's brings a file that git writes out by the filter.
  await s.put(folder, 'b.txt', 'B\n')
  commitAll(s, folder, 'b in the worktree')
  await s.put(s.repo, '.gitattributes', '*.txt filter=wait\n')
  await s.put(s.repo, 'w.txt', 'written out by git\n')
  commitAll(s, s.repo, 'w in the main folder')
  const own = (await h.at(folder))[0]

  // Stopped right before git is started for the merge, nothing is begun.
  let turn = new AbortController()
  h.stopAt('merge --no-edit', 'before', turn)
  assert.equal(await update(turn), CANCELLED)
  assert.deepEqual([h.started('merge --no-edit'), await h.at(folder), await exists(path.join(folder, 'w.txt'))], [1, [own, '', false, false], false])

  // Stopped while git is merging, git is not ended, and the merge is made to its end.
  turn = new AbortController()
  let hold = h.holdAt('merge --no-edit', 'smudge')
  let said = update(turn)
  try {
    await hold.waits()
    // By now git holds its lock on the index, and the file is not written.
    assert.deepEqual([await exists(h.lockOf(folder)), await exists(path.join(folder, 'w.txt'))], [true, false])
    turn.abort()
  } finally {
    await hold.go()
    await said.catch(() => {})
  }
  const merged = /^The commits of the main folder were merged into the worktree \(merge commit ([0-9a-f]{10})\)\.$/.exec(await said)?.[1]
  assert.ok(merged, await said)
  const [head, changes, lock, merging] = await h.at(folder)
  assert.deepEqual([head.slice(0, 10), changes, lock, merging], [merged, '', false, false])
  // A merge of the two, with the file of the main folder in it.
  assert.deepEqual(s.raw(folder, 'rev-list', '--parents', '-n', '1', 'HEAD').trim().split(' ').slice(1), [own, s.raw(s.repo, 'rev-parse', 'HEAD').trim()])
  assert.equal(await fs.readFile(path.join(folder, 'w.txt'), 'utf8'), 'written out by git\n')

  // The two clash in one file, and the main folder changed another. Stopped while git is merging, the merge is left open
  // whole: the file that clashes holds its marks, the other is written, and no lock is left.
  await s.put(folder, 'a.txt', 'AAA\nof the worktree\n')
  commitAll(s, folder, 'a in the worktree')
  await s.put(s.repo, 'a.txt', 'AAA\nof the main folder\n')
  await s.put(s.repo, 'w.txt', 'written out by git once more\n')
  commitAll(s, s.repo, 'a and w in the main folder')
  const clashing = (await h.at(folder))[0]
  turn = new AbortController()
  hold = h.holdAt('merge --no-edit', 'smudge')
  said = update(turn)
  try {
    await hold.waits()
    assert.equal(await exists(h.lockOf(folder)), true)
    turn.abort()
  } finally {
    await hold.go()
    await said.catch(() => {})
  }
  assert.match(await said, /^The commits of the main folder clash with this worktree's in: a\.txt\. The merge is open in the worktree\. /)
  const open = await h.at(folder)
  assert.deepEqual([open[0], open[2], open[3]], [clashing, false, true])
  assert.match(await fs.readFile(path.join(folder, 'a.txt'), 'utf8'), /^AAA\n<<<<<<< /)
  assert.equal(await fs.readFile(path.join(folder, 'w.txt'), 'utf8'), 'written out by git once more\n')
})

test('a stop keeps the settling of a file from being begun, and does not break it off: git is given the answer', withGit, async (t) => {
  const h = await stopping(t)
  const { s, folder } = h
  const resolve = (file: string, keep: 'worktree' | 'main', turn?: AbortController): Promise<string> => h.call('worktree_resolve', { file, keep }, turn)
  /** The versions of a file that git still holds apart: none once it has its answer. */
  const apart = (file: string): number => s.raw(folder, 'ls-files', '-u', '--', file).split('\n').filter(Boolean).length
  // The two clash in a file that git writes out by the filter. Another one is changed here, and deleted in the main folder.
  await s.put(s.repo, '.gitattributes', '*.txt filter=wait\n')
  await s.put(s.repo, 'd.txt', 'D\n')
  commitAll(s, s.repo, 'the filter, and d')
  assert.match(await h.call('worktree_update', {}), /^The commits of the main folder were merged into the worktree/)
  await s.put(folder, 'a.txt', 'AAA\nof the worktree\n')
  await s.put(folder, 'd.txt', 'D\nchanged in the worktree\n')
  commitAll(s, folder, 'a and d in the worktree')
  await s.put(s.repo, 'a.txt', 'AAA\nof the main folder\n')
  await fs.rm(path.join(s.repo, 'd.txt'))
  commitAll(s, s.repo, 'a in the main folder, and d is gone')
  assert.match(await h.call('worktree_update', {}), /^The commits of the main folder clash with this worktree's in: /)
  const open = (await h.at(folder))[0]
  assert.deepEqual([apart('a.txt'), apart('d.txt')], [3, 2])
  const marks = await fs.readFile(path.join(folder, 'a.txt'), 'utf8')
  assert.match(marks, /<<<<<<< /)

  // Stopped right before git is started to write the file, nothing is begun: it is in conflict as before, with its marks.
  let turn = new AbortController()
  h.stopAt('checkout --theirs', 'before', turn)
  assert.equal(await resolve('a.txt', 'main', turn), CANCELLED)
  assert.deepEqual([h.started('checkout --theirs'), apart('a.txt'), await fs.readFile(path.join(folder, 'a.txt'), 'utf8')], [1, 3, marks])

  // Stopped while git is writing the file, git is not ended, and it is given the answer: the file is in conflict no more.
  turn = new AbortController()
  const hold = h.holdAt('checkout --theirs', 'smudge')
  const said = resolve('a.txt', 'main', turn)
  try {
    await hold.waits()
    assert.equal(await exists(h.lockOf(folder)), true)
    turn.abort()
  } finally {
    await hold.go()
    await said.catch(() => {})
  }
  assert.equal(await said, 'Settled: a.txt is now the version of the main folder. Call worktree_commit once every file of the merge is solved.')
  assert.deepEqual([apart('a.txt'), await fs.readFile(path.join(folder, 'a.txt'), 'utf8')], [0, 'AAA\nof the main folder\n'])
  // Nothing is committed by that, and the merge is still open, with no lock left.
  const settled = await h.at(folder)
  assert.deepEqual([settled[0], settled[2], settled[3]], [open, false, true])

  // A file that the side to keep has deleted: stopped right before git is started to delete it, nothing is begun.
  turn = new AbortController()
  h.stopAt('rm ', 'before', turn)
  assert.equal(await resolve('d.txt', 'main', turn), CANCELLED)
  assert.deepEqual([h.started('rm '), apart('d.txt'), await exists(path.join(folder, 'd.txt'))], [1, 2, true])
  // Stopped as soon as git has deleted it, it is told as settled.
  turn = new AbortController()
  h.stopAt('rm ', 'after', turn)
  assert.equal(await resolve('d.txt', 'main', turn), 'Settled: d.txt is deleted, as the main folder has it. Call worktree_commit once every file of the merge is solved.')
  assert.deepEqual([turn.signal.aborted, apart('d.txt'), await exists(path.join(folder, 'd.txt'))], [true, 0, false])
  // The merge is finished by a commit, as after any settling.
  assert.match(await h.call('worktree_commit', { message: 'solved' }), /^Committed \d+ file\(s\) as [0-9a-f]{10} on starbench\/one\.$/)
  assert.deepEqual((await h.at(folder)).slice(1), ['', false, false])
})

test('a merge into the main folder that is stopped between its steps tells what was done in the worktree, and leaves the main folder as it was', withGit, async (t) => {
  const h = await stopping(t)
  const { s, folder, info, told } = h
  const merge = (turn?: AbortController): Promise<string> => h.call('worktree_merge', { message: 'the work' }, turn)
  const MERGED = /^Merged into main: \d+ file\(s\), \d+ commit\(s\)\. The main folder is now at [0-9a-f]{10}\./
  const start = (await h.at(s.repo))[0]
  await s.put(folder, 'b.txt', 'B\n')

  // Stopped before the first step has begun to write, nothing is done at all, and it is told as any call that was stopped.
  let turn = new AbortController()
  h.stopAt('add ', 'before', turn)
  assert.equal(await merge(turn), CANCELLED)
  assert.deepEqual([await h.at(folder), await h.at(s.repo), told.length], [[start, '?? b.txt', false, false], [start, '', false, false], 0])

  // Stopped as soon as what was changed is committed in the worktree: the commit is told, and the main folder was not touched.
  turn = new AbortController()
  h.stopAt('commit ', 'after', turn)
  let said = await merge(turn)
  const committed = (await h.at(folder))[0]
  assert.notEqual(committed, start)
  assert.equal(said, stoppedText({ commit: committed, files: 1, updated: null }, info))
  assert.equal(
    said,
    `Not merged: the call was stopped before the main folder was touched, and nothing was changed there. What was changed in this worktree was committed as ${committed.slice(0, 10)} (1 file(s)) on starbench/one. That stands. Call worktree_merge again to merge into the main folder.`
  )
  assert.deepEqual([await h.at(folder), await h.at(s.repo), told.length, h.started('merge --ff-only')], [[committed, '', false, false], [start, '', false, false], 0, 0])
  // Asked for again, the merge goes on from there.
  assert.match(await merge(), MERGED)
  assert.deepEqual([(await h.at(s.repo))[0], told.length, told[0].before, told[0].after], [committed, 1, start, committed])

  // Both have moved on, so the commits of the main folder are merged into the worktree first. Stopped as soon as that is
  // done: both steps are told, and the main folder was not touched.
  await s.put(s.repo, 'c.txt', 'C\n')
  commitAll(s, s.repo, 'c in the main folder')
  const ahead = (await h.at(s.repo))[0]
  await s.put(folder, 'd.txt', 'D\n')
  turn = new AbortController()
  h.stopAt('merge --no-edit', 'after', turn)
  said = await merge(turn)
  const updated = (await h.at(folder))[0]
  const [own, from] = s.raw(folder, 'rev-list', '--parents', '-n', '1', 'HEAD').trim().split(' ').slice(1)
  assert.equal(from, ahead)
  assert.equal(said, stoppedText({ commit: own, files: 1, updated }, info))
  assert.equal(
    said,
    `Not merged: the call was stopped before the main folder was touched, and nothing was changed there. What was changed in this worktree was committed as ${own.slice(0, 10)} (1 file(s)) on starbench/one. The commits of the main folder were brought into this worktree by a merge, which is now at ${updated.slice(0, 10)}. That stands. Call worktree_merge again to merge into the main folder.`
  )
  assert.deepEqual([await h.at(folder), await h.at(s.repo), told.length, h.started('merge --ff-only')], [[updated, '', false, false], [ahead, '', false, false], 1, 1])
  assert.match(await merge(), MERGED)
  assert.deepEqual([(await h.at(s.repo))[0], told.length, told[1].before, told[1].after], [updated, 2, ahead, updated])

  // Stopped where only the second step had something to do: that one is told alone.
  await s.put(s.repo, 'e.txt', 'E\n')
  commitAll(s, s.repo, 'e in the main folder')
  await s.put(folder, 'f.txt', 'F\n')
  commitAll(s, folder, 'f in the worktree')
  turn = new AbortController()
  h.stopAt('merge --no-edit', 'after', turn)
  said = await merge(turn)
  const again = (await h.at(folder))[0]
  assert.equal(
    said,
    `Not merged: the call was stopped before the main folder was touched, and nothing was changed there. The commits of the main folder were brought into this worktree by a merge, which is now at ${again.slice(0, 10)}. That stands. Call worktree_merge again to merge into the main folder.`
  )
  assert.equal(told.length, 2)
})

test('a merge that was stopped between its steps is a stop to whoever asks no further', () => {
  const stopped = new MergeStopped({ commit: 'a'.repeat(40), files: 3, updated: null })
  assert.deepEqual([stopped.message, stopped.name, stopped instanceof Error, stopped.commit, stopped.files, stopped.updated], ['Cancelled.', 'MergeStopped', true, 'a'.repeat(40), 3, null])
})
