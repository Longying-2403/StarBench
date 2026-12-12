// What the app waits for before it quits (main/git-work.ts): its own git work that was begun, with
// what is written down right after it. Git is not run here, and the worktrees are stood in for (the
// real thing is in test/worktrees-quit.test.ts).
//
// Nothing here waits for a set time. What is held goes on until the test lets it end, and which of
// two things came first is told by the order they were noted in.

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { GitWork, beforeQuitting, quitHeld } from '../src/main/git-work.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { registerWorktreeIpc } from '../src/main/worktree-ipc.ts'
import type { WorktreeIpcDeps } from '../src/main/worktree-ipc.ts'
import { worktreeTools } from '../src/main/worktree-tools.ts'
import { mergeRecord } from '../src/shared/worktree.ts'
import type { Merged, WorktreeInfo, WorktreeState } from '../src/shared/worktree.ts'
import { GOES_ON_MS, WAITED_MS, over } from './waiting.ts'

/** Something that goes on until the test ends it. A failed test also releases its hold. */
function held(t: TestContext): { until(): Promise<void>; begun(): Promise<void>; end(): void } {
  let end = (): void => {}
  let begin = (): void => {}
  const ended = new Promise<void>((resolve) => (end = resolve))
  const begun = new Promise<void>((resolve) => (begin = resolve))
  t.after(() => end())
  return {
    until: () => {
      begin()
      return ended
    },
    begun: () => over(begun),
    end
  }
}

/** Once round: whatever was ready to go on has gone on by then. */
const round = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

const CANCELLED = /^Error: Cancelled\.$/

test('the app waits for the work that was begun before it quits, and begins none from then on', async (t) => {
  const work = new GitWork()
  const noted: string[] = []
  const merge = held(t)
  const first = work.run(async () => {
    await merge.until()
    noted.push('merged')
    return 'done'
  })
  const quit = work.finish(WAITED_MS).then((all) => void noted.push(all ? 'quit' : 'gave up'))
  // Asked for now, a piece of work is not begun: it is refused as a stop refuses it.
  await assert.rejects(
    over(work.run(async () => void noted.push('begun late'))),
    CANCELLED
  )
  await round()
  assert.deepEqual([...noted], [])
  merge.end()
  assert.equal(await over(first), 'done')
  await over(quit)
  assert.deepEqual(noted, ['merged', 'quit'])
  // Nor is one begun once all of it is over.
  await assert.rejects(
    over(work.run(async () => void noted.push('begun late'))),
    CANCELLED
  )
  assert.deepEqual(noted, ['merged', 'quit'])
})

test('with no work under way the app does not wait before it quits, not even for a moment', async () => {
  const work = new GitWork()
  // Work that is over is none, however it ended.
  assert.equal(await over(work.run(async () => 'over')), 'over')
  await over(assert.rejects(
    work.run(async () => {
      throw new Error('it failed')
    }),
    /it failed/
  ))
  await over(assert.rejects(
    work.run(() => {
      throw new Error('it failed at once')
    }),
    /it failed at once/
  ))
  let later = false
  const next = new Promise<void>((resolve) =>
    setImmediate(() => {
      later = true
      resolve()
    })
  )
  assert.equal(await over(work.finish(GOES_ON_MS)), true)
  // The next thing the process had to do has not been done yet: nothing was waited for.
  assert.equal(later, false)
  await next

  // The same for work that ended as the app was told to quit.
  const other = new GitWork()
  const merged = other.run(async () => 'merged')
  assert.equal(await over(other.finish(GOES_ON_MS)), true)
  assert.equal(await over(merged), 'merged')
})

test('the app waits no longer than it is given, and what is under way then is not broken off', async (t) => {
  const work = new GitWork()
  const merge = held(t)
  const first = work.run(async () => {
    await merge.until()
    return 'done'
  })
  try {
    assert.equal(await over(work.finish(1)), false)
  } finally {
    merge.end()
  }
  assert.equal(await over(first), 'done')
  // Asked again once it is over, there is nothing left to wait for.
  assert.equal(await over(work.finish(GOES_ON_MS)), true)
})

test('what is written down after a piece of work belongs to it: the app waits for that as well', async (t) => {
  const work = new GitWork()
  const noted: string[] = []
  const [merge, record] = [held(t), held(t)]
  const whole = work.run(async () => {
    await work.run(async () => {
      await merge.until()
      noted.push('merged')
    })
    await record.until()
    noted.push('written down')
  })
  const quit = work.finish(WAITED_MS).then((all) => void noted.push(all ? 'quit' : 'gave up'))
  merge.end()
  await record.begun()
  await round()
  // The merge is made and not written down yet: the app still waits.
  assert.deepEqual(noted, ['merged'])
  record.end()
  await over(whole)
  await over(quit)
  assert.deepEqual(noted, ['merged', 'written down', 'quit'])

  // A piece that had begun, and asks for another once the app is about to quit: that one is not begun, and the first ends with that.
  const late = new GitWork()
  const before = held(t)
  const outer = late.run(async () => {
    await before.until()
    return late.run(async () => 'begun late')
  })
  const finished = late.finish(WAITED_MS)
  before.end()
  await assert.rejects(over(outer), CANCELLED)
  assert.equal(await over(finished), true)
})

test('a piece of work that is not over when a function is, is waited for until it is said to be over', async (t) => {
  const work = new GitWork()
  const noted: string[] = []
  const inFile = work.hold()
  t.after(inFile)
  const quit = work.finish(WAITED_MS).then((all) => void noted.push(all ? 'quit' : 'gave up'))
  await round()
  assert.deepEqual([...noted], [])
  inFile()
  await over(quit)
  assert.deepEqual(noted, ['quit'])
  // Said once more, it is nothing.
  inFile()

  // Asked for once the app is about to quit, nothing is waited for, and what is returned is nothing either.
  const late = work.hold()
  t.after(late)
  assert.equal(await over(work.finish(GOES_ON_MS)), true)
  late()

  // One that is never said to be over is waited for as long as the app is given, and no longer.
  const other = new GitWork()
  t.after(other.hold())
  assert.equal(await over(other.finish(1)), false)
})

test('the app is about to quit from the moment it is told to wait for its git work, and stays so', async (t) => {
  const work = new GitWork()
  const merge = held(t)
  const merged = work.run(() => merge.until())
  assert.equal(work.quitting, false)
  const waited = work.finish(WAITED_MS)
  // At once, and not once the wait is over: nothing is begun in between.
  assert.equal(work.quitting, true)
  merge.end()
  await over(merged)
  assert.equal(await over(waited), true)
  assert.equal(work.quitting, true)
})

test('before the app quits its own git work is waited for first, and then what holds something is told to let go', async (t) => {
  const work = new GitWork()
  const noted: string[] = []
  const merge = held(t)
  const merged = work.run(async () => {
    await merge.until()
    noted.push('merged')
  })
  const release = async (): Promise<void> => void noted.push('let go')
  const quit = beforeQuitting(work, release, { gitMs: WAITED_MS, releaseMs: WAITED_MS }).then(() => void noted.push('quit'))
  await merge.begun()
  await round()
  // Nothing is let go of while git is at work: what a merge writes down needs the rest of the app.
  assert.deepEqual(noted, [])
  merge.end()
  await over(merged)
  await over(quit)
  assert.deepEqual(noted, ['merged', 'let go', 'quit'])
})

test('nothing keeps the app from quitting: neither git that takes long, nor a release that fails or does not end', async (t) => {
  const said = t.mock.method(console, 'error', () => {})
  const noted: string[] = []
  const letGo = async (): Promise<void> => void noted.push('let go')

  // Git takes longer than it is given: the rest is done all the same.
  const work = new GitWork()
  const merge = held(t)
  const merged = work.run(() => merge.until())
  try {
    await over(beforeQuitting(work, letGo, { gitMs: 1, releaseMs: WAITED_MS }))
    assert.deepEqual(noted, ['let go'])
  } finally {
    merge.end()
  }
  await over(merged)

  // A release that fails, one that throws at once, and one that does not end in its time.
  const none = new GitWork()
  await over(beforeQuitting(none, () => Promise.reject(new Error('it failed')), { gitMs: WAITED_MS, releaseMs: WAITED_MS }))
  await over(beforeQuitting(
    none,
    () => {
      throw new Error('it failed at once')
    },
    { gitMs: WAITED_MS, releaseMs: WAITED_MS }
  ))
  assert.deepEqual(
    said.mock.calls.map((call) => [call.arguments[0], (call.arguments[1] as Error).message]),
    [
      ['[main] shutdown failed:', 'it failed'],
      ['[main] shutdown failed:', 'it failed at once']
    ]
  )
  const stuck = held(t)
  try {
    await over(beforeQuitting(none, () => stuck.until(), { gitMs: WAITED_MS, releaseMs: 1 }))
  } finally {
    stuck.end()
  }

  // Nor does a wait for git that fails itself.
  await over(beforeQuitting({ finish: () => Promise.reject(new Error('no wait')) }, letGo, { gitMs: WAITED_MS, releaseMs: WAITED_MS }))
  assert.deepEqual(noted, ['let go', 'let go'])
  assert.deepEqual(said.mock.calls.at(-1)?.arguments.slice(0, 1), ['[main] git work was not waited for:'])
})

test('asked to quit, the app is held until it is ready, however often it is asked meanwhile, and then quits once', async (t) => {
  const noted: string[] = []
  const ready = held(t)
  const heldForNow = quitHeld(
    async () => {
      noted.push('begun')
      await ready.until()
    },
    () => void noted.push('told to quit')
  )
  // Asked for the first time, as from the menu, and twice more, as by its window being closed while it waits.
  assert.deepEqual([heldForNow(), heldForNow(), heldForNow()], [true, true, true])
  await ready.begun()
  await round()
  assert.deepEqual(noted, ['begun'])
  ready.end()
  await round()
  assert.deepEqual(noted, ['begun', 'told to quit'])
  // Asked as it is told to quit, it is let go, and nothing is begun again.
  assert.deepEqual([heldForNow(), heldForNow()], [false, false])
  await round()
  assert.deepEqual(noted, ['begun', 'told to quit'])

  // What fails before it quits does not keep it from quitting either.
  const failing = [
    (): Promise<void> => Promise.reject(new Error('it failed')),
    (): Promise<void> => {
      throw new Error('it failed at once')
    }
  ]
  for (const before of failing) {
    const told: string[] = []
    const asked = quitHeld(before, () => void told.push('told to quit'))
    assert.equal(asked(), true)
    await round()
    assert.deepEqual(told, ['told to quit'])
    assert.equal(asked(), false)
  }
})

test('the app hands all of its git work to what it waits for before it quits, and waits as long as it says', async () => {
  // Read from main/index.ts, which needs Electron to run. What is looked for is on one line each, or told apart from its line ends.
  const main = await readFile(path.resolve('src/main/index.ts'), 'utf8')
  for (const line of [
    'const gitWork = new GitWork()',
    'const worktrees = new Worktrees({ git, whereIs: (repo) => store.whereIs(repo), usedBy, work: gitWork })',
    'worktreeTools(base, { info, worktrees, work: gitWork, merged: (done) => recordMerge(session.id, done) })',
    'const GIT_QUIT_MS = 30_000',
    'const RELEASE_QUIT_MS = 3000',
    '() => beforeQuitting(gitWork, shutdown, { gitMs: GIT_QUIT_MS, releaseMs: RELEASE_QUIT_MS }),',
    'if (heldForNow()) event.preventDefault()',
    // A turn asks whether the app is about to quit (test/quit-turn.test.ts).
    'quitting: () => gitWork.quitting,'
  ]) {
    assert.ok(main.includes(line), line)
  }
  assert.match(main, /registerWorktreeIpc\(pageIpc, \{\s+worktrees,\s+work: gitWork,/)
  assert.match(main, /const heldForNow = quitHeld\(\s+\(\) => beforeQuitting\(/)
  // A copy of the app that never started is let go at once: it is looked at before anything is held.
  assert.match(main, /app\.on\('before-quit', \(event\) => \{\s+\/\/[^\r\n]*\s+if \(!isPrimaryInstance\) return\s+\/\/[^\r\n]*\s+if \(heldForNow\(\)\) event\.preventDefault\(\)\s+\}\)/)
  // The making of a worktree for a new chat is one piece with the first save of the chat: held
  // before git is asked, and until the chat is in its file, which the save says from then on.
  assert.match(main, /const inFile = gitWork\.hold\(\)\s+first\.begun = \(\) => \{\s+beginning\.delete\(soon\)\s+inFile\(\)\s+\}\s+made = await worktrees\.create\(workspace, name\)/)
  assert.match(main, /checkpoint\(\)\s+\/\/[^\r\n]*\s+void saves\.saved\(\)\.finally\(first\.begun\)\s+first\.begun = \(\) => \{\}/)
  // A chat that does not begin is not waited for, whatever stopped it, and every message is begun that one way.
  assert.match(main, /const first = \{ begun: \(\): void => \{\} \}\s+return beginTurnWith\(first, sessionId, workspace, text, skill, extras\)\.catch\(\(err: unknown\) => \{\s+first\.begun\(\)\s+throw err\s+\}\)/)
  assert.equal(main.split('beginTurnWith(').length, 2)
  assert.ok(main.includes('return await beginTurn(sessionId, workspace, text, skill, extras)'))
  // Nothing else there makes worktrees, or a git of its own: all of it goes the one way.
  assert.equal(main.split('new Worktrees(').length, 2)
  assert.equal(main.split('new Git(').length, 2)
})

const INFO: WorktreeInfo = { repo: 'D:\\Projects\\App', name: '1203-1', base: 'a'.repeat(40) }
const MERGED: Merged = { before: 'b'.repeat(40), after: 'c'.repeat(40), target: 'main', commits: 1, files: [{ path: 'a.txt', change: 'modified' }] }
const STATE: WorktreeState = { gone: false, uncommitted: 0, ahead: 1, behind: 0, files: [], target: 'main', conflicts: [], at: null }

/** Worktrees whose merge goes through at once, and what was asked of them. */
function standIn() {
  const asked: string[] = []
  const answer = <T>(what: string, outcome: T) => async (): Promise<T> => {
    asked.push(what)
    return outcome
  }
  return {
    asked,
    state: answer('state', STATE),
    commit: answer('commit', { commit: null, files: 0, unfinished: [], undecided: [] }),
    update: answer('update', { kind: 'current' } as const),
    resolve: answer('resolve', { kind: 'no-merge' } as const),
    history: answer('history', []),
    merge: answer('merge', { kind: 'merged', ...MERGED } as const),
    undo: answer('undo', { kind: 'undone' } as const),
    remove: answer('remove', { kind: 'removed' } as const),
    stays: async () => null,
    // On its own branch, always (D25): not written down, as nothing here asks for it.
    elsewhereOf: async () => null
  }
}

test('a merge the page asks for is one piece of work with the writing down of it, and so is its taking back: the app does not quit between the two', async (t) => {
  for (const [channel, args, what] of [
    ['worktrees:merge', ['tree'], 'merge'],
    ['worktrees:undo', ['tree', 'm1'], 'undo']
  ] as const) {
    const work = new GitWork()
    const worktrees = standIn()
    const noted: string[] = []
    const record = held(t)
    const written = async (): Promise<void> => {
      await record.until()
      noted.push('written down')
    }
    const handlers = new Map<string, (event: unknown, ...args: any[]) => unknown>()
    const deps: WorktreeIpcDeps<string> = {
      worktrees,
      work,
      hasGit: () => true,
      trusts: async () => true,
      allows: async () => true,
      allow: async () => '',
      forget: async () => '',
      worktreeOf: async () => ({ info: INFO, title: 'the work' }),
      running: () => false,
      merged: written,
      recordOf: async () => mergeRecord(MERGED, 'm1', 1000, 1),
      undone: written
    }
    registerWorktreeIpc({ handle: (name, listener) => void handlers.set(name, listener) }, deps)
    const ask = (): Promise<unknown> => Promise.resolve(handlers.get(channel)!(null, ...args))

    const asked = ask()
    await record.begun()
    // Git has done its part, and nothing is written down yet.
    assert.deepEqual(worktrees.asked, [what], channel)
    const quit = work.finish(WAITED_MS).then((all) => void noted.push(all ? 'quit' : 'gave up'))
    await round()
    assert.deepEqual(noted, [], channel)
    record.end()
    assert.deepEqual(await over(asked), what === 'merge' ? { kind: 'merged', ...MERGED } : { kind: 'undone' }, channel)
    await over(quit)
    assert.deepEqual(noted, ['written down', 'quit'], channel)

    // Asked for once the app is about to quit, it is refused, and nothing is asked of git.
    await assert.rejects(over(ask()), CANCELLED, channel)
    assert.deepEqual(worktrees.asked, [what], channel)
  }
})

test('a merge a model asks for is one piece of work with the telling of it: the app does not quit between the two', async (t) => {
  const work = new GitWork()
  const worktrees = standIn()
  const noted: string[] = []
  const record = held(t)
  const tools = worktreeTools(new ToolRegistry(), {
    info: INFO,
    worktrees,
    work,
    merged: async () => {
      await record.until()
      noted.push('written down')
    }
  })
  const merge = (): Promise<string> => tools.execute('worktree_merge', JSON.stringify({ message: 'the work' }), { workspace: 'D:\\Projects\\App\\.starbench\\worktrees\\1203-1', signal: new AbortController().signal })

  const said = merge()
  await record.begun()
  assert.deepEqual(worktrees.asked, ['merge'])
  const quit = work.finish(WAITED_MS).then((all) => void noted.push(all ? 'quit' : 'gave up'))
  await round()
  assert.deepEqual(noted, [])
  record.end()
  assert.match(await over(said), /^Merged into main: 1 file\(s\), 1 commit\(s\)\./)
  await over(quit)
  assert.deepEqual(noted, ['written down', 'quit'])

  // Asked for once the app is about to quit, the model is told that nothing was done, as after a stop.
  assert.equal(await over(merge()), 'Error: Cancelled.')
  assert.deepEqual(worktrees.asked, ['merge'])

  // Without anything to wait for it, the tools do as they did.
  const told: Merged[] = []
  const plain = worktreeTools(new ToolRegistry(), { info: INFO, worktrees: standIn(), merged: (done) => void told.push(done) })
  assert.match(await over(plain.execute('worktree_merge', JSON.stringify({ message: 'the work' }), { workspace: 'D:\\Projects\\App', signal: new AbortController().signal })), /^Merged into main/)
  assert.deepEqual(told, [{ kind: 'merged', ...MERGED }])
})
