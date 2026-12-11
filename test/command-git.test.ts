// Run with: node --test test/command-git.test.ts
//
// A git that the app does not start itself: one that a command of the model's runs. It is given
// one of the settings that the app's own git gets, by way of the variables the command is started
// with (`withGitSetting` in src/main/git.ts). Git itself is asked here what it reads then.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { gitEnv, withGitSetting } from '../src/main/git.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { program, withGit } from './git-scratch.ts'
import { clear } from './links.ts'
import { windowsHide } from './shared-console.ts'

/** The setting, as git is handed it after `before` others. */
const handedAt = (before: number): Record<string, string> => ({ GIT_CONFIG_COUNT: String(before + 1), [`GIT_CONFIG_KEY_${before}`]: 'core.fscache', [`GIT_CONFIG_VALUE_${before}`]: 'false' })

/**
 * A repository in a folder of the test, and git left to itself there. In the place of the person's
 * own settings is a file that turns the setting on, as the installer of git for Windows does.
 */
async function place(t: TestContext): Promise<{ repo: string; own: Record<string, string>; plain: NodeJS.ProcessEnv; git(env: NodeJS.ProcessEnv, ...args: string[]): SpawnSyncReturns<string> }> {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench handed ')))
  t.after(() => clear(root))
  const own = { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(root, 'gitconfig') }
  await fs.writeFile(own.GIT_CONFIG_GLOBAL, '[core]\n\tfscache = true\n')
  const repo = path.join(root, 'repo')
  await fs.mkdir(repo)
  const git = (env: NodeJS.ProcessEnv, ...args: string[]): SpawnSyncReturns<string> => spawnSync(program!, args, { cwd: repo, env, encoding: 'utf8', windowsHide })
  const plain = gitEnv(process.env, own)
  assert.equal(git(plain, 'init', '-q', '.').status, 0)
  return { repo, own, plain, git }
}

test('the variables of a command hand git one setting, after those that are handed on already', () => {
  assert.deepEqual(withGitSetting({ PATH: 'C:\\bin' }), { PATH: 'C:\\bin', ...handedAt(0) })
  assert.deepEqual(withGitSetting({ PATH: 'C:\\bin', GIT_CONFIG_COUNT: undefined }), { PATH: 'C:\\bin', ...handedAt(0) })
  // What the person hands on comes first and stays as it is, the same setting among it.
  const theirs = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Somebody', GIT_CONFIG_KEY_1: 'core.fscache', GIT_CONFIG_VALUE_1: 'true' }
  assert.deepEqual(withGitSetting(theirs), { ...theirs, ...handedAt(2) })
  assert.equal(theirs.GIT_CONFIG_COUNT, '2')
  // What is left there beyond their number is not read by git, and makes way.
  assert.deepEqual(withGitSetting({ GIT_CONFIG_COUNT: '0', GIT_CONFIG_KEY_0: 'left.over', GIT_CONFIG_VALUE_0: 'x', GIT_CONFIG_KEY_1: 'left.too' }), { GIT_CONFIG_KEY_1: 'left.too', ...handedAt(0) })
  // To Windows a name is the same in other letters: there is one of each afterwards.
  const mixed = { Git_Config_Count: '1', git_config_key_0: 'a.b', git_config_value_0: 'c', Git_Config_Key_1: 'left.over', git_config_value_1: 'x', Path: 'C:\\bin' }
  assert.deepEqual(withGitSetting(mixed, 'win32'), { git_config_key_0: 'a.b', git_config_value_0: 'c', Path: 'C:\\bin', ...handedAt(1) })
  // Elsewhere it is another variable, which git does not read.
  assert.deepEqual(withGitSetting(mixed, 'linux'), { ...mixed, ...handedAt(0) })
  // A number that git does not take: nothing is added.
  const theirPair = { GIT_CONFIG_KEY_0: 'a.b', GIT_CONFIG_VALUE_0: 'c' }
  for (const platform of ['win32', 'linux']) {
    for (const count of ['two', '1 ', '1.0', '-1', '+', ' ', '2147483648', '-2147483648']) {
      assert.deepEqual(withGitSetting({ GIT_CONFIG_COUNT: count, ...theirPair }, platform), { GIT_CONFIG_COUNT: count, ...theirPair }, count)
    }
  }
  // A very large number after a minus is a small one to git, by how large a number it holds, and
  // one that is too large even for that is 1 to the older gits for Windows. It is written anew as
  // the number that it is read as. Elsewhere, git stops at what is small on Windows.
  const small: [count: string, onWindows: number | null, elsewhere: number | null][] = [
    ['-4294967295', 1, null],
    ['-4294967294', 2, null],
    ['-2147483649', 2147483647, null],
    ['-4294967296', 1, null],
    ['-18446744073709551615', 1, 1],
    ['-18446744073709551614', 1, 2],
    ['-18446744073709551616', 1, null]
  ]
  for (const [count, onWindows, elsewhere] of small) {
    for (const [platform, read] of [['win32', onWindows], ['linux', elsewhere]] as const) {
      const expected = read === null ? { GIT_CONFIG_COUNT: count, ...theirPair } : { ...theirPair, ...handedAt(read) }
      assert.deepEqual(withGitSetting({ GIT_CONFIG_COUNT: count, ...theirPair }, platform), expected, `${count} ${platform}`)
    }
  }
})

test('git goes by the setting that is handed on, whatever its files say, and by a command line before that', withGit, async (t) => {
  const { plain, git } = await place(t)
  const read = (env: NodeJS.ProcessEnv, ...first: string[]): string => git(env, ...first, 'config', '--get', 'core.fscache').stdout.trim()
  const handed = withGitSetting(plain)
  assert.equal(read(plain), 'true')
  assert.equal(read(handed), 'false')
  // The repository's own settings have no more of a say.
  assert.equal(git(plain, 'config', 'core.fscache', 'true').status, 0)
  assert.equal(git(plain, 'config', '--local', '--get', 'core.fscache').stdout.trim(), 'true')
  assert.equal(read(handed), 'false')
  // What a command names itself has the last word.
  assert.equal(read(handed, '-c', 'core.fscache=true'), 'true')
  // A git that git starts itself reads it as well.
  assert.equal(git(handed, '-c', 'alias.asks=!git config --get core.fscache', 'asks').stdout.trim(), 'false')
  // The person's own that are handed on in the same way are still read, and come before it.
  const theirs = { ...plain, GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Somebody', GIT_CONFIG_KEY_1: 'core.fscache', GIT_CONFIG_VALUE_1: 'true' }
  assert.equal(read(theirs), 'true')
  assert.equal(read(withGitSetting(theirs)), 'false')
  assert.equal(git(withGitSetting(theirs), 'config', '--get', 'user.name').stdout.trim(), 'Somebody')
})

test('whatever is there for the number of settings, a git that runs has read this one', withGit, async (t) => {
  const { plain, git } = await place(t)
  // As every git reads a number, and as none does.
  const plainly = ['0', '1', '01', ' 1', '\t1', '+1', '-0', '']
  const never = ['1 ', '1x', 'x', '-1', '+', ' ', '1.0', '0x1', '2147483647', '2147483648', '4294967296', '99999999999999999999', '-2147483648']
  // A very large number after a minus is a small one to some git, by how large a number it
  // holds and by how old it is.
  const wrapped = ['-4294967295', '-4294967294', '-2147483649', '-4294967296', '-18446744073709551615', '-18446744073709551616']
  const taken: string[] = []
  for (const count of [...plainly, ...never, ...wrapped]) {
    const said = JSON.stringify(count)
    const theirs = { ...plain, GIT_CONFIG_COUNT: count, GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Somebody' }
    const handed = withGitSetting(theirs)
    // Found, or not there: git has read all of it. Anything else, and it stopped.
    const before = git(theirs, 'config', '--get', 'user.name')
    const after = git(handed, 'config', '--get', 'user.name')
    const setting = git(handed, 'config', '--get', 'core.fscache')
    if (before.status === 0 || before.status === 1) {
      taken.push(count)
      assert.deepEqual([setting.status, setting.stdout.trim()], [0, 'false'], said)
      assert.deepEqual([after.status, after.stdout], [before.status, before.stdout], said)
    } else if (setting.status === 0) {
      // It stopped at what only another git takes for a number, and runs with the number written anew.
      assert.ok(wrapped.includes(count), said)
      assert.equal(setting.stdout.trim(), 'false', said)
    } else {
      assert.deepEqual([setting.status, setting.stdout], [before.status, ''], said)
      // Where it is the number that every git stops at, nothing was added.
      if (never.includes(count) && /GIT_CONFIG_COUNT/.test(before.stderr)) assert.deepEqual(handed, theirs, said)
    }
  }
  // Every git takes the plain ones, and the git of each system the first of the others that is small to it.
  assert.deepEqual(taken.filter((count) => !wrapped.includes(count)), plainly)
  assert.ok(taken.includes(process.platform === 'win32' ? '-4294967295' : '-18446744073709551615'), taken.join(' '))
})

test('a git that a command of the model runs is given the setting, and so is one that this starts', { skip: process.platform !== 'win32' ? 'Windows only' : withGit.skip }, async (t) => {
  const { repo, own, git, plain } = await place(t)
  assert.equal(git(plain, 'config', 'core.fscache', 'true').status, 0)
  // A command is started with what the app was started with. For this test that is the settings
  // file from above in the place of the person's, and nothing that is handed to git already.
  const handing = (): string[] => Object.keys(process.env).filter((name) => /^GIT_CONFIG_/i.test(name))
  const before = Object.fromEntries(handing().map((name) => [name, process.env[name]]))
  t.after(() => {
    for (const name of handing()) delete process.env[name]
    Object.assign(process.env, before)
  })
  for (const name of handing()) delete process.env[name]
  Object.assign(process.env, own)
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (command: string): Promise<string> => tools.execute('run_command', JSON.stringify({ command }), { workspace: repo, signal: new AbortController().signal })

  assert.match(await run('git config --get core.fscache'), /^false\r?\n\[exit code 0\]$/)
  assert.match(await run('cmd /d /c git config --get core.fscache'), /^false\r?\n\[exit code 0\]$/)
  // What the command names itself has the last word.
  assert.match(await run('git -c core.fscache=true config --get core.fscache'), /^true\r?\n\[exit code 0\]$/)
  // The app itself is started with nothing of it, and what it was started with is handed on.
  assert.deepEqual(handing().sort(), Object.keys(own).sort())
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Somebody' })
  const told = await run('$env:GIT_CONFIG_COUNT; $env:GIT_CONFIG_KEY_1; git config --get user.name; git config --get core.fscache')
  assert.match(told, /^2\r?\ncore\.fscache\r?\nSomebody\r?\nfalse\r?\n\[exit code 0\]$/)
  assert.equal(process.env.GIT_CONFIG_COUNT, '1')
})

test('the model is told whose the settings are that a command hands to git', () => {
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  // Otherwise a model that comes upon them tells the person that their git is set up that way, and remembers it.
  const described = tools.specs().find((tool) => tool.name === 'run_command')?.description ?? ''
  assert.match(described, /GIT_CONFIG_COUNT, GIT_CONFIG_KEY_n and GIT_CONFIG_VALUE_n, which git shows as coming from the command line: that is StarBench's as well, and says nothing about the user's own git settings/)
})
