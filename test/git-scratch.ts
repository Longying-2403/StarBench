// What the tests of how git is run have in common (test/git-check.test.ts, test/git-index.test.ts
// and test/git-asked.test.ts): a repository made for each test, and what is done there with git.
//
// Programs that a repository names there only leave a mark. The person's own settings of git are
// not read: each repository gets a settings file of its own in their place.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { TestContext } from 'node:test'
import { Explained, Git, GitRefused, gitEnv, gitProgram } from '../src/main/git.ts'
import type { GitAt, GitOptions } from '../src/main/git.ts'
import { clear } from './links.ts'
import { windowsHide } from './shared-console.ts'

export const program = gitProgram()
export const withGit = { skip: program ? false : 'git is not installed' }

export const exists = (target: string): Promise<boolean> => fs.stat(target).then(() => true, () => false)
/** A path as the shell that git starts programs with reads it, and as settings have it. */
export const forShell = (file: string): string => file.replace(/\\/g, '/')

export interface Scratch {
  root: string
  /** A repository with one commit, on the git branch `main`. */
  repo: string
  git: Git
  at: GitAt
  /** Another one for the same repository. */
  anew(opts?: Partial<GitOptions>): Git
  /** Git left to itself, given something to read. */
  feed(cwd: string, input: string | Buffer, ...args: string[]): void
  /** Git left to itself. */
  raw(cwd: string, ...args: string[]): string
  /** A path in the `.git` folder, and text that is added to its settings. */
  inGit(...names: string[]): string
  set(text: string): Promise<void>
  /** A command that leaves a mark, as settings name it, and whether it ran since this was last asked. */
  planted: string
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
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench check ')))
  t.after(() => clear(root))
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig') }
  const raw = (cwd: string, ...args: string[]): string =>
    execFileSync(program!, args, { cwd, env: gitEnv(process.env, own), encoding: 'utf8', windowsHide, stdio: ['ignore', 'pipe', 'pipe'] })
  const feed = (cwd: string, input: string | Buffer, ...args: string[]): void => {
    execFileSync(program!, args, { cwd, env: gitEnv(process.env, own), windowsHide, input })
  }
  await fs.writeFile(own.GIT_CONFIG_GLOBAL, SETTINGS)
  const repo = await repository(raw, root, 'repo')
  const anew = (opts: Partial<GitOptions> = {}): Git => new Git({ noHooksDir: path.join(root, 'own'), allowed: () => true, extraEnv: own, ...opts })
  const marker = path.join(root, 'ran.txt')
  const git = anew()
  const inGit = (...names: string[]): string => path.join(repo, '.git', ...names)
  return {
    root,
    repo,
    git,
    at: git.at(repo, repo),
    anew,
    feed,
    raw,
    inGit,
    set: (text) => fs.appendFile(inGit('config'), text),
    planted: `"echo ran >> '${forShell(marker)}'"`,
    ran: async () => {
      const did = await exists(marker)
      await fs.rm(marker, { force: true })
      return did
    }
  }
}

export async function repository(raw: Scratch['raw'], root: string, name: string): Promise<string> {
  const repo = path.join(root, name)
  await fs.mkdir(repo, { recursive: true })
  raw(repo, 'init', '-q', '-b', 'main', '.')
  await fs.writeFile(path.join(repo, 'a.txt'), 'AAA\n')
  raw(repo, 'add', '.')
  raw(repo, 'commit', '-q', '-m', 'first')
  return repo
}

/**
 * Two git branches that change a file each in its own way, so that git merges it as the settings
 * say: a command that has git do so, and that touches no file.
 */
export async function twoSides(s: Scratch): Promise<string[]> {
  const { stdout } = await s.git.at(s.repo, s.repo).run(['rev-parse', '--verify', 'HEAD'])
  for (const side of ['left', 'right']) {
    s.raw(s.repo, 'checkout', '-q', '-b', side, stdout.trim())
    await fs.writeFile(path.join(s.repo, 'a.txt'), `${side}\n`)
    s.raw(s.repo, 'commit', '-q', '-am', side)
  }
  s.raw(s.repo, 'checkout', '-q', 'main')
  return ['merge-tree', '--write-tree', 'left', 'right']
}

/** Has something be done right before git is started for what begins with `words`, as another program would in that moment. */
export function beforeStart(git: Git, words: string, act: (args: string[]) => unknown): void {
  const start = git['start'].bind(git)
  git['start'] = async (program, cwd, args, ...rest) => {
    const command = args.slice(args.findLastIndex((arg) => arg === '-c') + 2)
    const given = [...args]
    if (command.join(' ').startsWith(words)) await act(given)
    return start(program, cwd, given, ...rest)
  }
}

/**
 * A clock that only goes on by what the test says. What keeps changing is looked at again for a
 * while (`GitOptions.patienceMs`). How often that is would hang on how fast the computer is.
 */
export function stoppedClock(t: TestContext): { pass(ms: number): void } {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  return { pass: (ms) => void (now += ms) }
}

/** A refusal, said in English for a model and in the language of the app for the person. */
export const refused = (said: RegExp, kind: typeof Explained = GitRefused) => (err: unknown): boolean => {
  assert.ok(err instanceof kind && err instanceof Explained, String(err))
  assert.match(err.message, said)
  assert.doesNotMatch(err.message, /\p{Script=Han}/u)
  assert.match(err.told, /\p{Script=Han}/u)
  return true
}

/** Git left to itself runs the hooks that settings name, as it does from 2.54 on. It tells of them among the settings that it knows. */
export const runsHooks = (): boolean => /^hook\./m.test(execFileSync(program!, ['help', '--config'], { encoding: 'utf8', windowsHide }))
export const HOOK = (planted: string): string => `[hook "x"]\n\tcommand = ${planted}\n\tevent = reference-transaction\n\tevent = post-index-change\n\tevent = post-checkout\n`

/** Has an index tell of a file by another path, as git itself would not. The path that is there for it is of the same length. */
export async function rename(index: string, from: string | Buffer, to: string | Buffer): Promise<void> {
  const bytes = await fs.readFile(index)
  const at = bytes.indexOf(from)
  assert.ok(at > 0 && Buffer.byteLength(from) === Buffer.byteLength(to), String(to))
  bytes.fill(to, at, at + Buffer.byteLength(to))
  const body = bytes.subarray(0, -20)
  await fs.writeFile(index, Buffer.concat([body, createHash('sha1').update(body).digest()]))
}

/** Has a file be another one each time that it is read, so many times: `textOf` tells what is in it then. */
export function changing(t: TestContext, file: string, times: number, textOf: (read: number) => string): { read(): number; end(): void } {
  const real = fs.readFile as unknown as (...args: unknown[]) => Promise<Buffer>
  let read = 0
  const mocked = t.mock.method(fs, 'readFile', async (...args: unknown[]) => (String(args[0]) === file && read < times ? Buffer.from(textOf(read++)) : real.apply(fs, args)))
  return { read: () => read, end: () => mocked.mock.restore() }
}
