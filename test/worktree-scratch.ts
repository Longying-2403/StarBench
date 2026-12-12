// What the tests of worktrees have in common (test/worktrees*.test.ts): a repository made for each
// test, and what is done there with git itself.
//
// The person's own settings of git are not read: each repository there gets a settings file of
// its own in their place, so that the tests go the same way on every computer.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'
import { Explained, Git, GitRefused, gitEnv, gitProgram } from '../src/main/git.ts'
import type { GitAt, GitResult } from '../src/main/git.ts'
import { Worktrees } from '../src/main/worktrees.ts'
import { branchOf } from '../src/shared/worktree.ts'
import type { WorktreeInfo } from '../src/shared/worktree.ts'
import { hold } from './hold.ts'
import { clear } from './links.ts'
import { shareConsole, windowsHide } from './shared-console.ts'

shareConsole()

export const program = gitProgram()
export const withGit = { skip: program ? false : 'git is not installed' }
export const windowsGit = { skip: withGit.skip || (process.platform === 'win32' ? false : 'Windows only') }

export const exists = (target: string): Promise<boolean> => fs.stat(target).then(() => true, () => false)

/**
 * That a rebase which a test began in the worktree `one` has stopped where it was to (`done`),
 * or that a bisect has begun (`BISECT_START`). Otherwise the test stops here and says why: in a
 * temporary folder whose path is long, git cannot begin either, as it looks for a file by the
 * name of a range as well ("Filename too long"). The tests are run with a short TEMP, as in CI.
 */
export async function began(s: Scratch, what: 'rebase' | 'bisect'): Promise<void> {
  const record = path.join(s.repo, '.git', 'worktrees', 'one')
  const file = what === 'rebase' ? path.join(record, 'rebase-merge', 'done') : path.join(record, 'BISECT_START')
  assert.equal(await exists(file), true, `git began no ${what} in ${s.root} (${s.root.length} letters): in a folder this deep it may not; run the tests with a short TEMP`)
}
/** Where a repository is, as far as its being there tells. What the app goes by besides is its own (main/folder-trust.ts). */
export const whereIs = async (repo: string): Promise<'there' | 'missing'> => ((await exists(repo)) ? 'there' : 'missing')
/** Nobody works in a worktree but the conversation it goes with. */
export const usedBy = async (): Promise<null> => null
/** A path as the shell that git starts programs with reads it. */
export const forShell = (file: string): string => file.replace(/\\/g, '/')

export interface Scratch {
  root: string
  /** The main folder of a repository with one commit, on the git branch `main`. */
  repo: string
  git: Git
  worktrees: Worktrees
  /** Git left to itself, with the settings of the repository as they are: what a person at a terminal gets. */
  raw(cwd: string, ...args: string[]): string
  /** The repositories the person allowed git in. */
  allowed: Set<string>
  /** Writes a file and resolves with its path. */
  put(dir: string, name: string, text: string): Promise<string>
  /** What has to hold once the test has ended. */
  checks: (() => void)[]
  /** A file that a planted program writes when it runs, and whether it did since this was last asked. */
  marker: string
  ran(): Promise<boolean>
}

/**
 * What stands for the person's own settings of git. Files are as they were written, whatever the
 * system would make of their line ends. Git does not look after each commit whether there is
 * something to tidy up, which is another git each time. On Windows, it keeps what it has read of
 * folders, as its installer sets it, where it is left to itself. The app does not let it.
 */
const SETTINGS = '[user]\n\tname = Scratch\n\temail = scratch@example.invalid\n[core]\n\tautocrlf = false\n\tfscache = true\n[maintenance]\n\tauto = false\n'

export async function scratch(t: TestContext): Promise<Scratch> {
  // A space in the path, as the folders of people have. It is named by the whole names of its
  // folders, as git tells them. In CI, the temporary folder is named by a short one (`byShortName`).
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench wt ')))
  t.after(() => clear(root))
  const checks: (() => void)[] = []
  t.after(() => {
    for (const check of checks) check()
  })
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig') }
  const raw = (cwd: string, ...args: string[]): string =>
    execFileSync(program!, args, { cwd, env: gitEnv(process.env, own), encoding: 'utf8', windowsHide, stdio: ['ignore', 'pipe', 'pipe'] })
  const put = async (dir: string, name: string, text: string): Promise<string> => {
    const file = path.join(dir, name)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, text, 'utf8')
    return file
  }
  const repo = path.join(root, 'repo')
  await fs.mkdir(repo)
  await fs.writeFile(own.GIT_CONFIG_GLOBAL, SETTINGS)
  raw(repo, 'init', '-q', '-b', 'main', '.')
  await put(repo, 'a.txt', 'AAA\n')
  raw(repo, 'add', '.')
  raw(repo, 'commit', '-q', '-m', 'first')

  const allowed = new Set([repo])
  const git = new Git({ noHooksDir: path.join(root, 'no hooks'), allowed: (folder) => allowed.has(folder), extraEnv: own })
  const marker = path.join(root, 'ran.txt')
  const ran = async (): Promise<boolean> => {
    const did = await exists(marker)
    await fs.rm(marker, { force: true })
    return did
  }
  return { root, repo, git, worktrees: new Worktrees({ whereIs, usedBy, git }), raw, allowed, put, checks, marker, ran }
}

/**
 * The same, with a repository that is opened by a short name: Windows gives one to each folder
 * whose name is longer. Git tells where the repository and its worktrees lie by the whole names.
 * Null where the drive keeps no short ones.
 */
export async function byShortName(t: TestContext): Promise<Scratch | null> {
  const s = await scratch(t)
  const whole = path.join(s.root, 'a longer name', 'repo')
  await fs.mkdir(path.dirname(whole))
  await fs.rename(s.repo, whole)
  const repo = path.join(s.root, 'ALONGE~1', 'repo')
  if (!(await exists(repo))) return null
  assert.equal(await fs.realpath(repo), whole)
  s.allowed.clear()
  s.allowed.add(repo)
  return { ...s, repo }
}

/** Has git keep the branches of a repository in a table, where that has no worktrees yet. False where this git cannot. */
export function inTable(s: Scratch): boolean {
  try {
    s.raw(s.repo, 'refs', 'migrate', '--ref-format=reftable')
    return true
  } catch {
    return false
  }
}

/** Git left to itself, given something to read. */
export function feed(s: Scratch, cwd: string, input: Buffer, ...args: string[]): void {
  execFileSync(program!, args, { cwd, env: gitEnv(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(s.root, 'gitconfig') }), windowsHide, input })
}

/** The git branches of the app's worktrees that a repository has, by name, with a space between them. */
export const appBranches = (s: Scratch): string => s.raw(s.repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/starbench').trim().split(/\s+/).filter(Boolean).join(' ')

/** The worktrees git knows, each by the name of its folder, with a word at those it does not find there. */
export function worktreesOf(s: Scratch): string[] {
  const names: string[] = []
  for (const line of s.raw(s.repo, 'worktree', 'list', '--porcelain').split(/\r?\n/)) {
    if (line.startsWith('worktree ')) names.push(path.basename(line))
    else if (line.startsWith('prunable')) names.push(`${names.pop()}, not found`)
  }
  return names.sort()
}

/**
 * A worktree the person made on a drive, with a file in it that is not committed. From here on the
 * drive is not connected. Connects it again when it is called, and tells the worktree's state as git does.
 */
export async function onADrive(s: Scratch): Promise<() => Promise<string>> {
  const [drive, away] = [path.join(s.root, 'drive'), path.join(s.root, 'not connected')]
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', 'mine', path.join(drive, 'mine'))
  await s.put(path.join(drive, 'mine'), 'theirs.txt', 'not committed')
  await fs.rename(drive, away)
  return async () => {
    await fs.rename(away, drive)
    return s.raw(path.join(drive, 'mine'), 'status', '--porcelain', '--branch').trim()
  }
}

/** The state of that one, where git has not forgotten it. */
export const AS_IT_WAS = '## mine\n?? theirs.txt'

/** Git as it is, but for the commands given an answer here, known by their first words: as where git ends badly. */
export function answering(s: Scratch, answers: Readonly<Record<string, GitResult>>): Git {
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const given = (args: readonly string[]): GitResult | undefined => Object.entries(answers).find(([words]) => args.join(' ').startsWith(words))?.[1]
    return {
      run: (args, opts) => {
        const answer = given(args)
        return answer ? Promise.resolve(answer) : real.run(args, opts)
      },
      read: (args, opts) => real.read(args, opts)
    }
  }
  return { at } as unknown as Git
}

/** How often git is asked what has changed before a worktree is taken away. On Windows, that is once more, for what it ignores. */
export const STATUSES = process.platform === 'win32' ? 2 : 1

/** Git before 2.36, which can list the worktrees, and does not know `-z` for it. */
export const oldGit = (s: Scratch): Git => answering(s, { 'worktree list --porcelain -z': { code: 129, stdout: '', stderr: "error: unknown switch `z'" } })

/**
 * Git as it is, with something else done right before or after the first command that begins with
 * `words`, or the one of that number: as another program would. The test fails where there is no
 * such command, as it would not try anything then.
 */
export function meddling(s: Scratch, words: string, when: 'before' | 'after', act: () => Promise<unknown>, number = 1): Git {
  let count = 0
  s.checks.push(() => assert.ok(count >= number, `git was asked ${count} times, and not ${number} times: ${words}`))
  const at = (repo: string, cwd: string): GitAt => {
    const real = s.git.at(repo, cwd)
    const around = async <T>(args: readonly string[], call: () => Promise<T>): Promise<T> => {
      const now = args.join(' ').startsWith(words) && ++count === number
      if (now && when === 'before') await act()
      try {
        return await call()
      } finally {
        if (now && when === 'after') await act()
      }
    }
    return { run: (args, opts) => around(args, () => real.run(args, opts)), read: (args, opts) => around(args, () => real.read(args, opts)) }
  }
  return { at } as unknown as Git
}

/**
 * Holds a file (`hold`) just while git is at work for the first command that begins with `words`,
 * or for the one of that number, or for each. What the app looks at itself before that is not held.
 * Stops that once it is called. The test fails where there is no such command.
 */
export function heldWhile(s: Scratch, words: string, file: () => string, number: number | 'each' = 1): () => void {
  let count = 0
  s.checks.push(() => assert.ok(count >= (number === 'each' ? 1 : number), `git was started ${count} times: ${words}`))
  const start = s.git['start']
  s.git['start'] = async (...args) => {
    const command = args[2].slice(args[2].lastIndexOf('-c') + 2).join(' ')
    const letGo = command.startsWith(words) && (++count === number || number === 'each') ? hold(file()) : null
    try {
      return await start.apply(s.git, args)
    } finally {
      letGo?.()
    }
  }
  return () => void (s.git['start'] = start)
}

/** Something told to a model in English and to the person in the language of the app. */
export const explained = (said: RegExp) => (err: unknown): boolean => {
  assert.ok(err instanceof Explained, String(err))
  assert.match(err.message, said)
  assert.doesNotMatch(err.message, /\p{Script=Han}/u)
  assert.match(err.told, /\p{Script=Han}/u)
  return true
}

/** The folders that the worktrees of a repository lie in, and a folder that is outside of it. */
export async function places(s: Scratch): Promise<{ app: string; holder: string; outside: string }> {
  const app = path.join(s.repo, '.starbench')
  const outside = path.join(s.root, 'outside')
  await fs.mkdir(outside)
  return { app, holder: path.join(app, 'worktrees'), outside }
}

/** A refusal of git, said in English for a model and in the language of the app for the person, who is told the second (`saidToPerson`). */
export const refused = (said: RegExp) => (err: unknown): boolean => {
  assert.ok(err instanceof GitRefused && err instanceof Explained, String(err))
  assert.match(err.message, said)
  assert.doesNotMatch(err.message, /\p{Script=Han}/u)
  assert.match(err.told, /\p{Script=Han}/u)
  return true
}

/**
 * A worktree as the app makes one, made by git alone. The app first asks git for all that could be
 * in the way, which takes longer. Both are tried in test/worktrees.test.ts.
 */
export async function worktree(s: Scratch, name: string): Promise<WorktreeInfo> {
  await s.worktrees['keepOutOfSight'](s.repo)
  s.raw(s.repo, 'worktree', 'add', '-q', '-b', branchOf(name), s.worktrees.folderOf({ repo: s.repo, name }))
  return { repo: s.repo, name, base: (await fs.readFile(path.join(s.repo, '.git', 'refs', 'heads', branchOf(name)), 'utf8')).trim() }
}

/** How many changes git tells of in a folder, asked just as the app asks it. `Worktrees.state` asks for a lot more. */
export const changesIn = (s: Scratch, dir: string): number =>
  s.raw(dir, 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=all').split('\0').filter(Boolean).length

/** A change in the main folder, or in a worktree, that is committed there. */
export type Change = (put: (name: string, text: string) => Promise<string>, git: (...args: string[]) => string, dir: string) => Promise<unknown>

/** A repository with some files in it, and a worktree of it. `commit` makes a change in one of the two, and commits it, with what git ignores. */
export async function together(s: Scratch, first: Change): Promise<{ info: WorktreeInfo; folder: string; commit(dir: string, change: Change): Promise<void> }> {
  const commit = async (dir: string, change: Change): Promise<void> => {
    const git = (...args: string[]): string => s.raw(dir, ...args)
    await change((name, text) => s.put(dir, name, text), git, dir)
    s.raw(dir, 'commit', '-q', '--allow-empty', '-m', 'changed')
  }
  await commit(s.repo, async (put, git, dir) => {
    await put('.gitignore', '*.env\nbuild/\nnotes\n*~*\nlinked\n')
    await first(put, git, dir)
    git('add', '-f', '-A')
  })
  const info = await worktree(s, 'one')
  return { info, folder: s.worktrees.folderOf(info), commit }
}

export const LINES = Array.from({ length: 12 }, (_one, i) => `line ${i}\n`).join('')
export const nothing: Change = async () => {}
export const add =
  (...names: string[]): Change =>
  async (put, git) => {
    for (const name of names) await put(name, 'committed\n')
    git('add', '-f', ...names)
  }

/**
 * A commit with a file that git does not write: its name is one Windows takes for `.git`. A
 * checkout fails on it. It is not left in the index, as git is not run then.
 */
export function commitUnwritable(s: Scratch): void {
  const raw = (...args: string[]): string => s.raw(s.repo, '-c', 'core.protectNTFS=false', ...args)
  raw('update-index', '--add', '--cacheinfo', `100644,${raw('hash-object', '-w', 'a.txt').trim()},git~1/x.txt`)
  raw('commit', '-q', '-m', 'a name git does not write')
  raw('update-index', '--force-remove', 'git~1/x.txt')
}
