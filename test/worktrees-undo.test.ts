// What is told of a merge that was taken back, or was not, where git did not do all of it: files
// that another program had open by then, and what could not be looked at afterwards. Tried with
// git itself, and with files that are really held.

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import type { Git, GitAt, GitResult } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import type { Merged, UndoOutcome } from '../src/shared/worktree.ts'
import { hold, holdForReading } from './hold.ts'
import { add, exists, meddling, places, scratch, together, usedBy, whereIs, windowsGit, withGit } from './worktree-scratch.ts'
import type { Scratch } from './worktree-scratch.ts'

interface Made {
  s: Scratch
  merged: Merged
  /** A file of the main folder. */
  at(name: string): string
  /** The commit that the main folder is at, and what git tells of it as changed. */
  head(): string
  status(): string
}

/**
 * A merge into the main folder that brought two files, `x.txt` and `out.env`, and changed `a.txt`.
 * A rule of the commit before ignores `out.env`: once the merge is taken back, git tells nothing of it.
 */
async function mergedInto(t: TestContext): Promise<Made> {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => put('b.txt', 'BBB\n'))
  await commit(folder, async (put, git) => {
    await put('x.txt', 'brought\n')
    await put('out.env', 'brought, and ignored\n')
    await put('a.txt', 'changed\n')
    git('add', '-f', '-A')
  })
  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') throw new Error('not merged')
  const at = (name: string): string => path.join(s.repo, name)
  assert.deepEqual([await fs.readFile(at('x.txt'), 'utf8'), await fs.readFile(at('out.env'), 'utf8'), await fs.readFile(at('a.txt'), 'utf8')], ['brought\n', 'brought, and ignored\n', 'changed\n'])
  return { s, merged, at, head: () => s.raw(s.repo, 'rev-parse', 'HEAD').trim(), status: () => s.raw(s.repo, 'status', '--porcelain', '--untracked-files=all').trim() }
}

/** Git as it is, but for the commands that `when` holds for, which get an answer here instead: as where git ends badly. */
function answeringWhen(s: Scratch, when: (args: readonly string[]) => boolean, answer: GitResult): Git {
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    return { run: (args, opts) => (when(args) ? Promise.resolve(answer) : real.run(args, opts)), read: (args, opts) => real.read(args, opts) }
  }
  return { at } as unknown as Git
}

test('a merge that is taken back while another program reads a file that it brought is told with that file, which stays', windowsGit, async (t) => {
  for (const [name, text, told] of [
    ['x.txt', 'brought\n', '?? x.txt'],
    // Git tells nothing of the one that a rule ignores, and it is found all the same.
    ['out.env', 'brought, and ignored\n', '']
  ]) {
    const h = await mergedInto(t)
    const letGo = await holdForReading(h.at(name))
    let outcome: UndoOutcome
    try {
      outcome = await h.s.worktrees.undo(h.s.repo, h.merged)
    } finally {
      await letGo()
    }
    assert.deepEqual(outcome, { kind: 'undone', left: [name] }, name)
    // The merge is taken back: the main folder is at the commit before it, and the other files are as they were then.
    assert.equal(h.head(), h.merged.before, name)
    assert.equal(await fs.readFile(h.at('a.txt'), 'utf8'), 'AAA\n', name)
    assert.equal(await exists(h.at(name === 'x.txt' ? 'out.env' : 'x.txt')), false, name)
    // Nothing was done to the file that stayed, even once it is let go of.
    assert.equal(await fs.readFile(h.at(name), 'utf8'), text, name)
    assert.equal(h.status(), told, name)
  }
})

test('where git stops half-way through taking a merge back, the files that it had changed by then are told, and nothing is done to them', windowsGit, async (t) => {
  const h = await mergedInto(t)
  // Git deletes a file by its name, and writes one anew in its place. Neither is to be had of a file that is held for reading.
  const letGo = await holdForReading(h.at('a.txt'))
  let outcome: UndoOutcome
  try {
    outcome = await h.s.worktrees.undo(h.s.repo, h.merged)
  } finally {
    await letGo()
  }
  assert.equal(outcome.kind, 'blocked')
  if (outcome.kind !== 'blocked') return
  assert.match(outcome.detail, /unable to unlink old 'a\.txt'/)
  // Git had deleted the two that the merge brought before it came to the one it could not write.
  assert.deepEqual([outcome.left, outcome.unchecked], [['out.env', 'x.txt'], undefined])
  // The main folder is still at the merge, with the file as the merge left it. The two are gone, and were not brought back.
  assert.equal(h.head(), h.merged.after)
  assert.equal(await fs.readFile(h.at('a.txt'), 'utf8'), 'changed\n')
  assert.deepEqual([await exists(h.at('x.txt')), await exists(h.at('out.env'))], [false, false])
  assert.equal(h.status(), 'D out.env\n D x.txt')

  // With the file let go of, the merge is taken back, and all of it.
  assert.deepEqual(await h.s.worktrees.undo(h.s.repo, h.merged), { kind: 'undone' })
  assert.deepEqual([h.head(), h.status(), await fs.readFile(h.at('a.txt'), 'utf8')], [h.merged.before, '', 'AAA\n'])
})

test('a file of a merge that git cannot even read keeps the merge from being taken back, and git changes nothing', windowsGit, async (t) => {
  for (const name of ['x.txt', 'a.txt']) {
    const h = await mergedInto(t)
    // Written at another time than git knows it by, git has to read the file to tell that it is the same, and cannot: it is
    // held for nobody else. (Where git knows the file by its time, it does not read it, and goes on to delete or to write it as
    // in the two tests above. Which of the two it is depends on when the file was written, so that it is settled here.)
    await fs.utimes(h.at(name), 1_600_000_000, 1_600_000_000)
    const letGo = hold(h.at(name))
    let outcome: UndoOutcome
    try {
      outcome = await h.s.worktrees.undo(h.s.repo, h.merged)
    } finally {
      letGo()
    }
    assert.equal(outcome.kind, 'blocked', name)
    if (outcome.kind !== 'blocked') return
    assert.match(outcome.detail, /not uptodate/, name)
    // Git had not begun: nothing is told as changed by it, and nothing is.
    assert.deepEqual([outcome.left, outcome.unchecked], [undefined, undefined], name)
    assert.deepEqual([h.head(), h.status()], [h.merged.after, ''], name)
    assert.deepEqual([await fs.readFile(h.at('x.txt'), 'utf8'), await fs.readFile(h.at('out.env'), 'utf8'), await fs.readFile(h.at('a.txt'), 'utf8')], ['brought\n', 'brought, and ignored\n', 'changed\n'], name)
    assert.deepEqual(await h.s.worktrees.undo(h.s.repo, h.merged), { kind: 'undone' }, name)
    assert.deepEqual([h.head(), h.status()], [h.merged.before, ''], name)
  }
})

test('a merge is taken back all the same where its files cannot be looked at afterwards, and that is told', withGit, async (t) => {
  const h = await mergedInto(t)
  let gone = false
  const failing = answeringWhen(
    h.s,
    (args) => {
      if (args[0] === 'reset') gone = true
      return gone && args[0] === 'status'
    },
    { code: 128, stdout: '', stderr: 'fatal: something else' }
  )
  const outcome = await new Worktrees({ whereIs, usedBy, git: failing }).undo(h.s.repo, h.merged)
  assert.equal(outcome.kind, 'undone')
  if (outcome.kind !== 'undone') return
  assert.equal(outcome.left, undefined)
  // Said in English for a model, and in its own words for the person, where it has some: this one has none.
  assert.deepEqual(outcome.unchecked, { said: 'git status failed (exit code 128): fatal: something else', told: 'git status failed (exit code 128): fatal: something else' })
  assert.deepEqual([h.head(), h.status(), await fs.readFile(h.at('a.txt'), 'utf8')], [h.merged.before, '', 'AAA\n'])

  // Before git is asked to go back, it is another matter: nothing is done then.
  const again = await mergedInto(t)
  const early = answeringWhen(again.s, (args) => args[0] === 'status', { code: 128, stdout: '', stderr: 'fatal: something else' })
  await assert.rejects(new Worktrees({ whereIs, usedBy, git: early }).undo(again.s.repo, again.merged), /something else/)
  assert.deepEqual([again.head(), again.status()], [again.merged.after, ''])
})

test('nothing is looked for behind a link once a merge is taken back, and that is told', withGit, async (t) => {
  // Another program puts a link where a folder of the merge was, right after git has gone back and taken that folder away. Where
  // it leads, a file of the same name lies, or none: git tells of the first as a new file, on Windows, and of nothing otherwise.
  for (const lying of [true, false]) {
    const s = await scratch(t)
    const { outside } = await places(s)
    const { info, folder, commit } = await together(s, async (put) => put('b.txt', 'BBB\n'))
    await commit(folder, add('sub/deep/x.txt'))
    const merged = await s.worktrees.merge(info, 'unused')
    assert.equal(merged.kind, 'merged')
    if (merged.kind !== 'merged') return
    const link = path.join(s.repo, 'sub')
    if (lying) await s.put(outside, 'deep/x.txt', 'of another folder\n')
    const meddled = meddling(s, 'reset --keep', 'after', () => fs.symlink(outside, link, 'junction'))
    const outcome = await new Worktrees({ whereIs, usedBy, git: meddled }).undo(s.repo, merged)
    assert.equal((await fs.lstat(link)).isSymbolicLink(), true)
    await fs.unlink(link)
    assert.equal(outcome.kind, 'undone')
    if (outcome.kind !== 'undone') return
    // The file behind the link is none of the merge: it is not told by its name, and the link is.
    assert.equal(outcome.left, undefined, String(lying))
    assert.deepEqual(outcome.unchecked, { said: 'sub is a link or the like by now, and the app does not look for files behind it.', told: 'sub 现在是链接或类似的东西，应用不经过它去看里面的文件。' }, String(lying))
    assert.equal(s.raw(s.repo, 'rev-parse', 'HEAD').trim(), merged.before)
    assert.deepEqual(await fs.readdir(outside), lying ? ['deep'] : [])
    if (lying) assert.equal(await fs.readFile(path.join(outside, 'deep', 'x.txt'), 'utf8'), 'of another folder\n')
  }
})

test('what comes back in the place of a file that a merge brought is not taken for that file', withGit, async (t) => {
  const s = await scratch(t)
  const { info, folder, commit } = await together(s, async (put) => put('Case.txt', 'one\n').then(() => put('turned/x.txt', 'two\n')).then(() => put('becomes', 'three\n')))
  await commit(folder, async (put, git, dir) => {
    // A file whose name differs in the case of a letter alone; a file where a folder was; a folder where a file was.
    git('mv', 'Case.txt', 'case.txt')
    git('rm', '-q', '-r', 'turned', 'becomes')
    await add('turned', 'becomes/now.txt')(put, git, dir)
  })
  const merged = await s.worktrees.merge(info, 'unused')
  assert.equal(merged.kind, 'merged')
  if (merged.kind !== 'merged') return
  // Nor is what the merge deleted taken to lie there still, where what it brought lies in its place.
  assert.deepEqual([merged.left, merged.unchecked], [undefined, undefined])
  assert.deepEqual(await s.worktrees.undo(s.repo, merged), { kind: 'undone' })
  assert.deepEqual((await fs.readdir(s.repo)).filter((name) => /^(case|turned|becomes)/i.test(name)).sort(), ['Case.txt', 'becomes', 'turned'])
  assert.equal(await fs.readFile(path.join(s.repo, 'turned', 'x.txt'), 'utf8'), 'two\n')
})
