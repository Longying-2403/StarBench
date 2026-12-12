// What is told of a merge into the main folder where git did not do all of it: files that another
// program had open by then, and what could not be looked at afterwards. Tried with git itself, and
// with files that are really held. (For a merge that is taken back: worktrees-undo.test.ts.)

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import type { Git, GitAt, GitResult } from '../src/main/git.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { mergeText, worktreeTools } from '../src/main/worktree-tools.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { MergeOutcome, Merged, WorktreeInfo } from '../src/shared/worktree.ts'
import { hold, holdForReading } from './hold.ts'
import { exists, meddling, places, scratch, together, usedBy, whereIs, windowsGit, withGit } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

interface Made {
  s: Scratch
  info: WorktreeInfo
  /** The commit that the main folder is at before the merge, and the one of the worktree. */
  before: string
  tip: string
  /** A file of the main folder. */
  at(name: string): string
  /** The commit that the main folder is at, and what git tells of it as changed. */
  head(): string
  status(): string
  /** What four files of the main folder hold, null for one that is not there. */
  files(): Promise<(string | null)[]>
}

/** What the files of the main folder hold before the merge, and once it is made. */
const BEFORE = ['AAA\n', 'to go\n', 'to go, and ignored\n', null]
const AFTER = ['changed\n', null, null, 'brought\n']

/**
 * A worktree whose commit changes `a.txt`, brings `new.txt`, and deletes two files of the main
 * folder, `gone.txt` and `gone.env`. A rule ignores `gone.env`: once the merge is made, git
 * tells nothing of it where it still lies.
 */
async function aboutToMerge(t: TestContext): Promise<Made> {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => put('gone.txt', 'to go\n').then(() => put('gone.env', 'to go, and ignored\n')))
  await commit(folder, async (put, git) => {
    git('rm', '-q', 'gone.txt', 'gone.env')
    await put('a.txt', 'changed\n')
    await put('new.txt', 'brought\n')
    git('add', '-f', '-A')
  })
  const at = (name: string): string => path.join(s.repo, name)
  const head = (): string => s.raw(s.repo, 'rev-parse', 'HEAD').trim()
  const files = (): Promise<(string | null)[]> => Promise.all(['a.txt', 'gone.txt', 'gone.env', 'new.txt'].map((name) => fs.readFile(at(name), 'utf8').catch(() => null)))
  assert.deepEqual(await files(), BEFORE)
  return { s, info, before: head(), tip: s.raw(folder, 'rev-parse', 'HEAD').trim(), at, head, status: () => s.raw(s.repo, 'status', '--porcelain', '--untracked-files=all').trim(), files }
}

/** Git as it is, but for the commands that `when` holds for, which get an answer here instead: as where git ends badly. */
function answeringWhen(s: Scratch, when: (args: readonly string[]) => boolean, answer: GitResult): Git {
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    return { run: (args, opts) => (when(args) ? Promise.resolve(answer) : real.run(args, opts)), read: (args, opts) => real.read(args, opts) }
  }
  return { at } as unknown as Git
}

const others = (git: Git): Worktrees => new Worktrees({ whereIs, usedBy, git })

test('a merge that is made while another program reads a file that it deletes is told with that file, which stays', windowsGit, async (t) => {
  for (const [name, text, told] of [
    ['gone.txt', 'to go\n', '?? gone.txt'],
    // Git tells nothing of the one that a rule ignores, and it is found all the same.
    ['gone.env', 'to go, and ignored\n', '']
  ]) {
    const h = await aboutToMerge(t)
    const letGo = await holdForReading(h.at(name))
    let outcome: MergeOutcome
    try {
      outcome = await h.s.worktrees.merge(h.info, 'unused')
    } finally {
      await letGo()
    }
    assert.equal(outcome.kind, 'merged', name)
    if (outcome.kind !== 'merged') return
    assert.deepEqual([outcome.before, outcome.after, outcome.left, outcome.unchecked], [h.before, h.tip, [name], undefined], name)
    // The merge is made: the main folder is at its commit, and the other files are as that has them.
    assert.equal(h.head(), h.tip, name)
    assert.deepEqual(await h.files(), AFTER.map((now, i) => (['a.txt', 'gone.txt', 'gone.env', 'new.txt'][i] === name ? text : now)), name)
    // Nothing was done to the file that stayed, even once it is let go of.
    assert.equal(h.status(), told, name)

    // The merge can be taken back as any other. The file lies where that would bring one back, and is nobody's that git
    // knows of, so that this is refused for it as it is for any such file, until the person has seen to it.
    assert.deepEqual(await h.s.worktrees.undo(h.s.repo, outcome), { kind: 'inTheWay', files: [name] }, name)
    assert.deepEqual([h.head(), await fs.readFile(h.at(name), 'utf8')], [h.tip, text], name)
    await fs.rm(h.at(name))
    assert.deepEqual(await h.s.worktrees.undo(h.s.repo, outcome), { kind: 'undone' }, name)
    assert.deepEqual([h.head(), h.status(), await h.files()], [h.before, '', BEFORE], name)
  }
})

test('where git ends half-way through a merge, the files that it had changed by then are told, and nothing is done to them', windowsGit, async (t) => {
  const h = await aboutToMerge(t)
  // Git deletes a file by its name, and writes one anew in its place. Neither is to be had of a file that is held for reading.
  const letGo = await holdForReading(h.at('a.txt'))
  let outcome: MergeOutcome
  try {
    outcome = await h.s.worktrees.merge(h.info, 'unused')
  } finally {
    await letGo()
  }
  assert.equal(outcome.kind, 'failed')
  if (outcome.kind !== 'failed') return
  assert.match(outcome.detail, /unable to unlink old 'a\.txt'/)
  // Git had deleted the two that the merge deletes, and brought the one that it brings, when it could not write this one.
  assert.deepEqual([outcome.left, outcome.unchecked], [['gone.env', 'gone.txt', 'new.txt'], undefined])
  // The main folder is still at the commit it was at, with the file as it was. The others are as the merge has them, and were not put back.
  assert.equal(h.head(), h.before)
  assert.deepEqual(await h.files(), ['AAA\n', null, null, 'brought\n'])
  assert.equal(h.status(), 'D gone.env\n D gone.txt\n?? new.txt')

  // With the file let go of, the merge is not begun as long as the main folder is like that: those files are in its way.
  assert.deepEqual(await h.s.worktrees.merge(h.info, 'unused'), { kind: 'blocked', files: ['gone.env', 'gone.txt', 'new.txt'] })
  assert.deepEqual([h.head(), await h.files()], [h.before, ['AAA\n', null, null, 'brought\n']])
  // The person puts the main folder back as its commit has it, and all of the merge is made.
  h.s.raw(h.s.repo, 'checkout', '-q', '-f')
  await fs.rm(h.at('new.txt'))
  const made = await h.s.worktrees.merge(h.info, 'unused')
  assert.equal(made.kind, 'merged')
  if (made.kind !== 'merged') return
  assert.deepEqual([made.left, made.unchecked, h.head(), h.status(), await h.files()], [undefined, undefined, h.tip, '', AFTER])
})

test('a file of a merge that git cannot even read keeps the merge from being made, and git changes nothing', windowsGit, async (t) => {
  for (const name of ['gone.txt', 'a.txt']) {
    const h = await aboutToMerge(t)
    // Written at another time than git knows it by, git has to read the file to tell that it is the same, and cannot: it is
    // held for nobody else. That is so from right before git is started for the merge, after all that the app looks at itself.
    // (Where git knows the file by its time, it does not read it, and goes on to delete or to write it as in the two tests above.)
    let letGo = (): void => {}
    const merging = meddling(h.s, 'merge --ff-only', 'before', async () => {
      await fs.utimes(h.at(name), 1_600_000_000, 1_600_000_000)
      letGo = hold(h.at(name))
    })
    let outcome: MergeOutcome
    try {
      outcome = await others(merging).merge(h.info, 'unused')
    } finally {
      letGo()
    }
    // Git names the file as one that it keeps, before it has written anything: nothing is told as changed by it, and nothing is.
    assert.deepEqual(outcome, { kind: 'blocked', files: [name] }, name)
    assert.deepEqual([h.head(), h.status(), await h.files()], [h.before, '', BEFORE], name)
    const made = await h.s.worktrees.merge(h.info, 'unused')
    assert.equal(made.kind, 'merged', name)
    if (made.kind !== 'merged') return
    assert.deepEqual([made.left, made.unchecked, h.head(), h.status(), await h.files()], [undefined, undefined, h.tip, '', AFTER], name)
  }
})

test('a merge is made all the same where its files cannot be looked at afterwards, and that is told', withGit, async (t) => {
  const h = await aboutToMerge(t)
  let made = false
  const failing = answeringWhen(
    h.s,
    (args) => {
      if (args[0] === 'merge') made = true
      return made && args[0] === 'status'
    },
    { code: 128, stdout: '', stderr: 'fatal: something else' }
  )
  const outcome = await others(failing).merge(h.info, 'unused')
  assert.equal(outcome.kind, 'merged')
  if (outcome.kind !== 'merged') return
  assert.equal(outcome.left, undefined)
  assert.deepEqual(outcome.unchecked, { said: 'git status failed (exit code 128): fatal: something else', told: 'git status failed (exit code 128): fatal: something else' })
  assert.deepEqual([outcome.before, outcome.after, h.head(), h.status(), await h.files()], [h.before, h.tip, h.tip, '', AFTER])
  // What takes it back was told with it.
  assert.deepEqual(await h.s.worktrees.undo(h.s.repo, outcome), { kind: 'undone' })

  // Before git is asked to merge, it is another matter: nothing is done then.
  const again = await aboutToMerge(t)
  const early = answeringWhen(again.s, (args) => args[0] === 'status', { code: 128, stdout: '', stderr: 'fatal: something else' })
  await assert.rejects(others(early).merge(again.info, 'unused'), /something else/)
  assert.deepEqual([again.head(), again.status(), await again.files()], [again.before, '', BEFORE])
  // Nor where the files that the merge touches cannot be read from the two commits.
  let asked = 0
  const unread = answeringWhen(again.s, (args) => args[0] === 'diff' && args.includes('--raw') && args.includes(again.tip) && ++asked > 0, { code: 128, stdout: '', stderr: 'fatal: no such commit' })
  await assert.rejects(others(unread).merge(again.info, 'unused'), /no such commit/)
  assert.ok(asked > 0)
  assert.deepEqual([again.head(), again.status(), await again.files()], [again.before, '', BEFORE])
})

test('a merge that git made is told as made, whatever git ended with, and one that it did not make is not', withGit, async (t) => {
  // Git makes the merge, and ends as if it had failed: the main folder is at the commit of the merge, and that is gone by.
  const h = await aboutToMerge(t)
  const badly = (make: boolean): Git => {
    const at = (repo: string, cwd: string): GitAt => {
      const real = h.s.git.at(repo, cwd)
      return {
        run: async (args, opts) => {
          if (args[0] !== 'merge') return real.run(args, opts)
          if (make) await real.run(args, opts)
          return { code: 1, stdout: '', stderr: 'error: something else' }
        },
        read: (args, opts) => real.read(args, opts)
      }
    }
    return { at } as unknown as Git
  }
  // Not made, and nothing changed: told as git failing, as it always was.
  await assert.rejects(others(badly(false)).merge(h.info, 'unused'), /^Error: git merge failed \(exit code 1\): error: something else$/)
  assert.deepEqual([h.head(), h.status(), await h.files()], [h.before, '', BEFORE])
  const outcome = await others(badly(true)).merge(h.info, 'unused')
  assert.equal(outcome.kind, 'merged')
  if (outcome.kind !== 'merged') return
  assert.deepEqual([outcome.before, outcome.after, outcome.left, outcome.unchecked], [h.before, h.tip, undefined, undefined])
  assert.deepEqual([h.head(), h.status(), await h.files()], [h.tip, '', AFTER])
})

test('nothing is looked for behind a link once a merge is made, and that is told', withGit, async (t) => {
  // Another program puts a link where a folder was that the merge took away, right after git has made the merge. Where it
  // leads, a file of the same name lies, or none: git tells of the first as a new file, on Windows, and of nothing otherwise.
  for (const lying of [true, false]) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const { info, folder, commit } = await together(s, async (put) => put('sub/deep/x.txt', 'to go\n'))
    await commit(folder, async (_put, git) => git('rm', '-q', '-r', 'sub'))
    const link = path.join(s.repo, 'sub')
    if (lying) await s.put(outside, 'deep/x.txt', 'of another folder\n')
    const meddled = meddling(s, 'merge --ff-only', 'after', () => fs.symlink(outside, link, 'junction'))
    const outcome = await others(meddled).merge(info, 'unused')
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true)
    await fs.unlink(link)
    assert.equal(outcome.kind, 'merged')
    if (outcome.kind !== 'merged') return
    // The file behind the link is none of the merge: it is not told by its name, and the link is.
    assert.equal(outcome.left, undefined, String(lying))
    assert.deepEqual(outcome.unchecked, { said: 'sub is a link or the like by now, and the app does not look for files behind it.', told: 'sub 现在是链接或类似的东西，应用不经过它去看里面的文件。' }, String(lying))
    assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), outcome.after)
    assert.deepEqual(await fs.readdir(outside), lying ? ['deep'] : [])
    if (lying) assert.equal(await fs.readFile(path.join(outside, 'deep', 'x.txt'), 'utf8'), 'of another folder\n')
  }
})

test('a model that merges is told of the files that are not as the merge has them, and the merge is kept to be taken back', withGit, async (t) => {
  // Another program writes a file of the merge anew right after git has made it: held files are for Windows alone, and this is told the same way.
  const h = await aboutToMerge(t)
  const told: Merged[] = []
  const meddled = meddling(h.s, 'merge --ff-only', 'after', () => h.s.put(h.s.repo, 'new.txt', 'written by another program\n'))
  const tools = worktreeTools(new ToolRegistry(), { info: h.info, worktrees: others(meddled), merged: (done) => void told.push(done) })
  const said = await tools.execute('worktree_merge', '{}', { workspace: h.s.worktrees.folderOf(h.info), signal: new AbortController().signal })
  assert.match(said, /^Merged into main: 4 file\(s\), 1 commit\(s\)\. The main folder is now at [0-9a-f]{10}\. The user sees the merge in the conversation and can take it back there\. But these files of the main folder could not be made as the merge has them: new\.txt\. They may be open in another program\. Nothing was done to them\. They are the user's: tell them, and let them close that program and then look at the main folder with git status\.$/)
  assert.deepEqual([told.length, told[0]?.before, told[0]?.after, h.head()], [1, h.before, h.tip, h.tip])
  assert.equal(await fs.readFile(h.at('new.txt'), 'utf8'), 'written by another program\n')
})

test('what a model is told of such a merge is in English, whatever the person is told', () => {
  const merged: Extract<MergeOutcome, { kind: 'merged' }> = { kind: 'merged', before: 'a'.repeat(40), after: 'b'.repeat(40), target: 'main', files: [], commits: 1 }
  const unchecked = { said: 'sub is a link or the like by now, and the app does not look for files behind it.', told: 'sub 现在是链接或类似的东西，应用不经过它去看里面的文件。' }
  const all = [
    mergeText({ ...merged, left: ['x.txt'], unchecked }),
    mergeText({ ...merged, unchecked }),
    mergeText({ kind: 'failed', detail: "error: unable to unlink old 'a.txt': Invalid argument", left: ['gone.txt', 'new.txt'], unchecked }),
    mergeText({ kind: 'failed', detail: '', unchecked })
  ]
  for (const said of all) assert.doesNotMatch(said, /\p{Script=Han}/u)
  // A merge that is made is told as made first, and one that is not as not merged.
  assert.match(all[0], /^Merged into main: .* But these files of the main folder could not be made as the merge has them: x\.txt\. .* The app could not look at how the files of this merge are now, so tell the user to look at the main folder with git status\. Why it could not: sub is a link or the like by now, and the app does not look for files behind it\.$/)
  assert.match(all[1], /^Merged into main: .* can take it back there\. The app could not look at how the files of this merge are now/)
  assert.match(
    all[2],
    /^Not merged: git ended half-way, and the main folder is still at the commit it was at\. But before it ended, git had already changed these files of the main folder \(written them as the merge has them, added them, or deleted them\): gone\.txt, new\.txt\. Nothing more was done to them, so the main folder is not as its commit now\. A file may be open in another program\. They are the user's: tell them, and let them close that program and then look at the main folder with git status first\. What git said: error: unable to unlink old 'a\.txt': Invalid argument The app could not look at/
  )
  assert.match(all[3], /^Not merged: git ended badly, and the main folder is still at the commit it was at\. What git said: \(nothing was said\) The app could not look at/)
  // With nothing seen of its files, a merge is told as it always was.
  assert.equal(mergeText(merged), 'Merged into main: 0 file(s), 1 commit(s). The main folder is now at bbbbbbbbbb. The user sees the merge in the conversation and can take it back there.')
})
