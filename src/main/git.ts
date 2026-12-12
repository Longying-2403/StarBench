// Git, as the app runs it. The app runs git for one thing, the worktrees of a repository
// (worktrees.ts), and this is the only place git is started from.
//
// Git does what a repository's own settings tell it: they can name programs, and git starts them
// in the middle of a checkout, a commit or a merge. Other things in `.git` lead it to other
// repositories and to files elsewhere. A folder that was downloaded or unpacked can bring all that
// along, and whoever can change a `.git` can put it there. So:
//
//   - Git is run only in a repository the person said it may be run in (`GitOptions.allowed`),
//     and only in that repository's folder or in one of the app's worktrees of it. A folder where
//     a worktree was, and which holds no `.git` file any more, is none: from in there git would
//     find the main folder. Nor is one that is reached by way of a link in the repository: it
//     lies somewhere else, and is somebody else's (`linkAmong`).
//   - Before each command, the `.git` folder is looked at as plain data, and git is not run where
//     it differs from what git itself makes (git-folder.ts), nor where its settings hold anything
//     that is not listed (git-settings.ts). They are read by git, in a folder of the app's own,
//     from its input: so git goes by no file for it, and reads just what was looked at. Each
//     command goes by what was found right before it (`Git.check`).
//   - Git looks wherever the paths in an index lead. So it is asked to list them first, which it
//     does without looking, and is not run where one leads out of its folder (`Git.lookThrough`).
//     Nor is it where a folder on the way to one is a link to another computer (`Git.lookAround`).
//     That is done for the index that a command reads (`treesRead`), and not for any other.
//   - As it compares what is in two commits, git looks for attributes in the folders that lead to
//     that, whatever lies there by now, and no index has to tell of those. Whoever has it compare
//     some says which folders these are, and they are looked at as well (`RunOptions.folders`).
//   - A program that the repository's own settings name is not started: a filter, a merge driver,
//     a program that compares or signs, the watcher of files. Where the person's own settings,
//     outside the repository, name one for the same thing, theirs is used; otherwise none is. Not so
//     with a filter: where all of it cannot be theirs, git is not run, as files would be committed
//     without it. And git is asked what it goes by then: where anything of the repository's is left
//     that should not be, or anything that was given is not taken, nothing is run.
//   - No hook runs. Every call is told that the hooks are in a file of the app's own, where git
//     finds none. As it is no folder, nothing can put one there, as Git LFS would otherwise.
//   - Git looks at where every worktree it keeps a record of lies, whichever it is asked about.
//     Where the way to one goes through a link to another computer, or its record names one
//     itself, git is not run, as it would go there (`recordNotFollowed`).
//   - Git takes no other repository than the one that was looked at: neither one around it, nor the
//     folder itself as one without files of its own (`ceilingOver`, `safe.bareRepository`).
//   - Git decides for itself whether it trusts a repository (whose folder it is, or what the
//     person named as `safe.directory`), and the app goes by that: where git turns the repository
//     down, nothing is run there, and the person is told how they say that it is theirs
//     (`GitUntrusted`). A worktree the app made is trusted as far as its repository is, and no
//     further: it is named to git with the command only after git worked in the repository itself.
//   - Others are at work in the same repository: the person's own git, an editor, another
//     conversation. What they change is looked at again, for a while (`PATIENCE_MS`), and what
//     fails only for a moment is not told as if something was wrong with the repository.
//   - Git is found in PATH and started by its full path. Started by name, a `git.exe` lying in
//     the working folder would run in its place (program-path.ts).
//   - Nothing here reaches the network: the app fetches, pulls and pushes nothing. Git is kept from
//     doing so by itself, as it would for what is missing from a partial clone, and so is Git LFS
//     (`OFFLINE`, `fixedFlags`).
//   - A module in a repository is a repository of its own, with settings that nobody looked at.
//     Nothing that is run here starts a program that those name, and this has to stay so: `git add`
//     of everything starts another git in each module, for one, and so does a commit of nothing
//     (worktrees.ts). Git still looks into each module that lies where it is run, to tell which
//     commit that is at, and as it merges, which of two is ahead. By what it finds there, it can
//     read files elsewhere. Nobody looks at that before.
//
// Some of this keeps git from what the looks should already have found. That is on purpose: each of
// the two has had gaps that the other did not.
//
// Nothing in this file depends on Electron.

import { ui } from '../shared/ui-text.ts'
import { isUtf8 } from 'node:buffer'
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { folderKey } from '../shared/folders.ts'
import { cutAt } from '../shared/well-formed.ts'
import { oldGitForWindows } from '../shared/git-version.ts'
import { GIT_MISSING, worktreeOfFolder } from '../shared/worktree.ts'
import { decodeOutput } from './decode.ts'
import { OddFolder, addFolders, astray, foldersTold, leadsOut, lookAtFolders, lookForLinks, lookInto, recordedBy, recordedIn, writtenWhole } from './git-folder.ts'
import type { Amiss, IndexFile, SettingsFile } from './git-folder.ts'
import { saidOfAway, saidOfCoding, saidOfFolder, saidOfIndex, saidOfMany, saidOfMissing, saidOfNone, saidOfOld, saidOfSetting } from './git-refusals.ts'
import { NO_SERVER, deciding, fileNamed, formatIn, hangsOnGit, isPartial, notTaken, ofPerson, overridesFor, readConfigList, readKnown, readSettings, signingAs, stillCounts, unfiltered, verdictOn, whyRefused } from './git-settings.ts'
import type { ConfigEntry, Known, Setting, Why } from './git-settings.ts'
import { envValue, onPath, system32 } from './program-path.ts'
import { NotFollowed, asWritten, follow, isHiddenLink, isOwnFolder, readAlike, realPlace, samePlace, staysWith, untold } from './real-path.ts'

/** What git wrote, and how it ended. */
export interface GitResult {
  code: number
  stdout: string
  stderr: string
}

/**
 * An error that is said in two ways: `message` in English, for a model that asked for what
 * failed, and for the log; `told` in the language of the app, for the person. Where an error
 * goes to the person, the second is put in place of the first (`saidToPerson`).
 */
export class Explained extends Error {
  told: string

  constructor(message: string, told: string) {
    super(message)
    this.told = told
  }
}

/** An error as the person is told it: in its own words for them, where it has some. */
export const saidToPerson = (err: unknown): unknown => (err instanceof Explained ? new Error(err.told) : err)

/**
 * Git was not started: there is none, the repository was not allowed, or its settings are ones the
 * app does not run git with. Said in the language of the app as well, for the person (`Explained`).
 */
export class GitRefused extends Explained {}

/**
 * The repository has a filter of its own, which the person has not got. It can be one that its files
 * need, so that this stays so for good.
 */
export class GitUnfiltered extends GitRefused {}

/** Git was given as long as this, and was stopped. */
export const tookTooLong = (ms: number): Error => new Error(`Git took longer than ${Math.round(ms / 1000)} seconds and was stopped.`)

/** What git says of a repository it will not work in because of whose it is. */
const NOT_TRUSTED = /dubious ownership/i
/**
 * What it says where it takes a folder for no repository, or for one without files of its own. From
 * 2.56 on, it says it in other words where a `.git` file names none.
 */
const NO_REPOSITORY = /not a git repository|gitfile does not point to a valid repository|cannot use bare repository/i
/**
 * What it says where it needs something that is not there. Of a partial clone, that was not
 * downloaded, and git is kept from doing so. It does not always say that as well.
 */
const NOT_THERE = /lazy fetching disabled|from promisor remote|transport '[^']*' not allowed|(?:unable|failed) to (?:read|parse)|could not (?:read|parse)|bad (?:tree |blob )?(?:object|file)|missing (?:blob|tree|object)/i

/**
 * Git would not work in the repository: it does not take it for the person's own. Its folder
 * belongs to another user of the computer, or lies on a drive that keeps no owners. Said the
 * same way whatever was asked of git, with the command that tells git the repository is theirs.
 */
export class GitUntrusted extends Explained {
  constructor(repo: string) {
    const command = `git config --global --add safe.directory "${repo.replace(/\\/g, '/')}"`
    super(
      `Git does not trust this repository: its folder belongs to another user of this computer, or lies on a drive that keeps no owners (exFAT, a network share). If the repository is the user's own, they say so to git by running this in a terminal, and then try again: ${command}`,
      ui("git 不信任这个仓库：它的文件夹属于这台电脑的另一个用户，或者在不记录所有者的磁盘上（exFAT、网络盘）。如果这个仓库确实是你的，在终端里运行下面这条命令，然后再试一次：\n{0}", command)
    )
  }
}

/** Git ran and ended with an error. The message holds what it wrote. */
export class GitFailed extends Error {
  code: number
  stderr: string

  constructor(args: readonly string[], result: GitResult) {
    const said = (result.stderr.trim() || result.stdout.trim()).slice(-2000)
    super(`git ${args[0] ?? ''} failed (exit code ${result.code})${said ? `: ${said}` : '.'}`)
    this.code = result.code
    this.stderr = result.stderr
  }
}

export interface GitOptions {
  /**
   * A folder of the app's own, made when it is not there. In it are an empty file, which every
   * call is told that git's hooks are in (`NO_HOOKS`), and an empty folder, where git is started to
   * read settings (`NOWHERE`). Nothing else in it is looked at or changed.
   */
  noHooksDir: string
  /** Whether the person said git may be run in a repository, named by its folder. */
  allowed(repo: string): boolean | Promise<boolean>
  /** The variables git is started with, before this module's own: those of the app, unless a test says otherwise. */
  env?: NodeJS.ProcessEnv
  /** Set on top of everything else, for tests: where the person's own settings are read from. */
  extraEnv?: Record<string, string>
  platform?: NodeJS.Platform
  /** For tests: in the place of `PATIENCE_MS`. */
  patienceMs?: number
}

export interface RunOptions {
  signal?: AbortSignal
  /** More for what writes many files: a checkout, a merge. */
  timeoutMs?: number
  /** What git is given to read: the message of a commit, or the text of some settings, byte for byte. */
  input?: string | Uint8Array
  /** Of a list that ends each entry with a NUL, only those are read for which this holds. It can be as long as it likes. Each is told as text, byte for byte, and by how many come before it. */
  only?: (entry: string, bytes: Buffer, before: number) => boolean
  /** The command looks at commits alone, and at no file in the folder. That is known of some commands (`APART`). */
  apart?: boolean
  /**
   * Folders that git can go by way of for this, whatever an index tells of: each by its path with
   * `/` in it, and none without those above it. They are looked at before it is run, as late as
   * that can be (`lookAtFolders`).
   */
  folders?: readonly string[]
  /**
   * What git keeps of the modules of worktrees is looked through for links as well. It is before
   * `worktree remove`, which deletes that, and has to be before anything else is deleted first.
   */
  modules?: boolean
  /** Git also goes where a path is longer than Windows takes otherwise. */
  longPaths?: boolean
  /**
   * The signal stops this only until git is started, and not once it runs: stopped in the middle
   * of its writing, git leaves files half written, and its lock on the index. It still ends with
   * the time that it is given.
   */
  toTheEnd?: boolean
}

const DEFAULT_TIMEOUT_MS = 60_000
/** What git writes is a list of names or a number. More than this is not read. */
const MAX_OUTPUT_BYTES = 16 * 1024 * 1024

/** In the app's own folder (`GitOptions.noHooksDir`): the file that stands in for git's hooks, and the folder where git is started to read settings. */
const NO_HOOKS = 'no-hooks'
const NOWHERE = 'nowhere'

/** How often something is looked at in all where it may be different in a moment, and how long is waited in between. */
const LOOKS = 6
const LOOK_AGAIN_MS = 50
/**
 * How often settings are looked at in all where they are others each time, and git had to be waited
 * for to read them. What was found last counts then. All of it was looked at, as ever. Git only
 * comes to read it a moment later than otherwise, and what is changed in between goes unseen anyway.
 */
const LOOKS_ANEW = 3
/** How often a command that only reads is run in all, where git was not let open a file. */
const RUNS = 3
/**
 * For how long a repository is looked at again before a command, where an index is another one
 * each time that it was looked through, or so are settings that decide what is given. An index is
 * one, for a moment, whenever somebody commits something or changes to another branch, and for
 * longer while many commits are put in another place.
 */
const PATIENCE_MS = 10_000
/** Commands that look at no file in the folder where git is run, but for two of their kinds (`isApart`). */
const APART = new Set(['branch', 'config', 'for-each-ref', 'log', 'merge-base', 'rev-list', 'rev-parse', 'show-ref', 'symbolic-ref', 'worktree'])

/**
 * Whether a command looks at no file in the folder where git is run. Any that is not known is taken
 * to. `rev-parse` can be asked for what is in an index (`:2:name`), and may then look for a folder
 * that is kept as one there. And `worktree add` is for a worktree that has the same folders in it,
 * which nothing could be done with afterwards, were git not run in it for that.
 */
function isApart([command = '', ...rest]: readonly string[]): boolean {
  if (command === 'rev-parse') return !rest.some((arg) => arg.startsWith(':'))
  return APART.has(command) && !(command === 'worktree' && rest[0] === 'add')
}

/**
 * The folders whose index git reads for a command in `cwd`: that one itself, unless the command is
 * `apart`. Before git takes a worktree away, it has another git look at what has changed there.
 */
function treesRead(cwd: string, args: readonly string[], apart: boolean): string[] {
  if (!apart) return [cwd]
  return isRemoval(args) ? args.slice(-1) : []
}
const isRemoval = ([command, kind]: readonly string[]): boolean => command === 'worktree' && kind === 'remove'

/** What git says where it was not let open a file. On Windows, it is not for a moment, while another one is put in its place. */
const HELD = /permission denied|resource busy/i
/**
 * What in a `.git` folder git says it was not let read, where any command can end by that: the file
 * with many branches, or what is in files of its own. From 2.56 on, it also says that the second is corrupt.
 */
function heldIn(said: string): string | null {
  if (/couldn't read .*packed-refs: /.test(said)) return 'packed-refs'
  return /unable to open loose object \w+: (?:permission denied|resource busy)/i.test(said) ? 'objects' : null
}

/**
 * Commands that only read, as they are run here. Where git was not let open a file, they are run
 * again. Any other may have done a part of its work by then. `merge-tree` keeps what it worked out
 * among git's own objects, which is the same the second time.
 */
const READS = new Set(['check-attr', 'diff', 'for-each-ref', 'hash-object', 'log', 'ls-files', 'merge-base', 'merge-tree', 'rev-list', 'rev-parse', 'show-ref', 'status', 'symbolic-ref'])
const onlyReads = ([command = '', what]: readonly string[]): boolean => READS.has(command) || (command === 'worktree' && what === 'list')

/** As many texts as it is kept of what git reads in them. */
const TEXTS_KEPT = 200
/** As many characters as are given with a command to set settings aside. Windows takes no more than 32,767 in all. */
const MAX_OVERRIDES = 24_000
/** How long a part of a command can get as it is given to Windows: in quotes, with a mark before each quote and each backslash. */
const lengthOf = (part: string): number => part.length + part.replace(/[^"\\]/g, '').length + 3

/** Git wrote more than is read of it, and was stopped. */
class NotRead extends Error {}
class TooMuch extends NotRead {}

/**
 * What keeps git, and Git LFS, off the network, whatever the settings say. Git would go there by
 * itself for what is missing from a partial clone, and Git LFS for a file that is missing, by way
 * of programs that a repository can name. Git LFS does not go by the first two. It is kept from
 * reaching a server by what it is given with the command (`fixedFlags`), and here from what it
 * would start on the way there: a program for SSH, and one that asks for a password.
 *
 * The settings that are only for the network are let be because of all this together (`LET` in
 * git-settings.ts). Whoever changes any of it has to go through those again.
 */
const OFFLINE: Readonly<Record<string, string>> = { GIT_ALLOW_PROTOCOL: 'none', GIT_NO_LAZY_FETCH: '1', GIT_SSH_COMMAND: 'exit 1 #', GIT_ASKPASS: '' }

/**
 * Keeps git from taking a repository around a folder for the one that is meant (a value for
 * `GIT_CEILING_DIRECTORIES`). The folder above is named twice: as it really lies, which git finds
 * out, and after an empty name as it is written, for where git cannot find that out.
 */
function ceilingOver(cwd: string): string {
  const above = path.dirname(cwd).replace(/\\/g, '/')
  return [above, '', above].join(path.delimiter)
}

/**
 * Git, by its full path, as found in the PATH of `env`: null where there is none. On Windows only
 * a `git.exe` counts: a `git.cmd` would be run by a shell, and a name alone would be looked for
 * in the working folder first. Elsewhere a program named without a folder is never looked for in
 * the working folder, and the name will do.
 */
export function gitProgram(env: Readonly<Record<string, string | undefined>> = process.env, platform: string = process.platform): string | null {
  if (platform !== 'win32') return 'git'
  return onPath('git', envValue(env, 'PATH'), '.EXE', platform)
}

/** The variables git is started with. */
export function gitEnv(base: NodeJS.ProcessEnv, extra: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(base)) {
    // What was set for another git does not reach this one: a hook that started the app, a
    // terminal with GIT_DIR in it. Nor does a program that would ask for a password.
    if (/^(?:GIT_|GCM_|SSH_ASKPASS)/i.test(key)) continue
    env[key] = value
  }
  return {
    ...env,
    // Nothing is asked of the person, and nothing opens an editor.
    GIT_TERMINAL_PROMPT: '0',
    GIT_EDITOR: ':',
    GIT_SEQUENCE_EDITOR: ':',
    // A look at the state of a folder does not hold up a command the person runs there themselves.
    GIT_OPTIONAL_LOCKS: '0',
    // Git's own words in one language, whatever the system is set to.
    LC_ALL: 'C',
    ...extra
  }
}

/**
 * The one of the settings every call is given (`fixedFlags`) that also goes to a git which the app
 * does not start itself (`withGitSetting`).
 */
const FOR_ANY_GIT = { name: 'core.fscache', value: 'false' } as const

/**
 * The number git reads in `GIT_CONFIG_COUNT`: nought where the variable is not there or is empty,
 * and null where git takes what is there for no number, or for too large a one, and stops. Git
 * reads it as C does: blanks may come first, then a sign. After a minus, C counts back from one
 * more than the largest number it holds, which is 2^32 - 1 for git on Windows and 2^64 - 1
 * elsewhere: so a very large number after a minus is a small one to git. One that is too large
 * even for that is 1 to the older gits for Windows, and the newer ones stop at it. It is read as
 * 1 there: the number is written anew, and both go on from it.
 */
function countRead(text: string | undefined, platform: string): number | null {
  if (!text) return 0
  const read = /^[\t\n\v\f\r ]*([+-]?)([0-9]+)$/.exec(text)
  if (!read) return null
  const written = BigInt(read[2])
  const most = (1n << (platform === 'win32' ? 32n : 64n)) - 1n
  const count = read[1] !== '-' || written === 0n ? written : written <= most ? most + 1n - written : platform === 'win32' ? 1n : most
  return count <= 0x7fffffffn ? Number(count) : null
}

/**
 * The variables for a program that may run a git of its own, which is given nothing of what the
 * app's git is: a command that a model runs, for one. They are those of `env`, and with them one
 * setting, the same that the app's own git is given (`FOR_ANY_GIT`). Git reads it from them,
 * whoever starts it and in whichever folder. To git it counts for more than the settings in any
 * file, those of a repository among them, and for less than what a command names with `-c`.
 * A git that git starts itself is handed it too, in a module as well. Only the one that serves
 * another repository on this computer to a fetch or a push is not: git starts that without them.
 *
 * Settings that `env` hands to git in this way already are kept, and this one comes after them.
 * Where git does not take their number for one, it stops there before it does anything in a
 * repository: nothing is added then.
 */
export function withGitSetting<Value extends string | undefined>(env: Readonly<Record<string, Value>>, platform: string = process.platform): Record<string, Value | string> {
  // To Windows a name is the same however its letters are written. Of several that differ in
  // nothing else, a program is started with the first as they are sorted, so that one is read.
  const called = (name: string) => (key: string): boolean => (platform === 'win32' ? key.toUpperCase() : key) === name
  const [counted] = Object.keys(env).filter(called('GIT_CONFIG_COUNT')).sort()
  const count = countRead(counted === undefined ? undefined : env[counted], platform)
  if (count === null) return { ...env }
  const added = { GIT_CONFIG_COUNT: String(count + 1), [`GIT_CONFIG_KEY_${count}`]: FOR_ANY_GIT.name, [`GIT_CONFIG_VALUE_${count}`]: FOR_ANY_GIT.value }
  const kept = Object.entries(env).filter(([key]) => !Object.keys(added).some((name) => called(name)(key)))
  return { ...Object.fromEntries(kept), ...added }
}

/** A link found on the way to a folder, and where it says that it leads: empty where that cannot be read. */
export interface Link {
  at: string
  to: string
}

/** The folders in a repository that lead to a worktree of the app's, outermost first: `.starbench`, `worktrees` in it, and the worktree's own. */
export const foldersTo = (worktree: string): [string, string, string] => [path.dirname(path.dirname(worktree)), path.dirname(worktree), worktree]

/**
 * The first of `folders`, which are named outermost first, that is a link: a symbolic link or a
 * junction. What is made, changed or deleted by way of one is so wherever it leads. A repository
 * somebody else made can bring such a link along, and so can a pull: git makes the links a commit
 * holds where its settings say so, and puts them in the place of a folder it ignores, as it does
 * the app's, without a word. Links that lead to the repository, or lie above it, are the person's
 * own way to it, and are not looked for.
 *
 * No link is followed for this, not even to tell where it leads: it can name a folder on another
 * computer, and Windows would go there, and sign in as the person, as soon as that is looked at.
 * Those that Node does not know (real-path.ts) name none. Where one leads is told by the system.
 */
export async function linkAmong(folders: readonly string[]): Promise<Link | null> {
  for (const folder of folders) {
    const stat = await fs.lstat(folder).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null
      throw err
    })
    // Where there is nothing, there is nothing further in either.
    if (!stat) return (await isHiddenLink(folder)) ? { at: folder, to: '' } : null
    if (stat.isSymbolicLink()) {
      const named = await fs.readlink(folder).catch(() => '')
      return { at: folder, to: named && path.resolve(path.dirname(folder), named) }
    }
    if (stat.isDirectory() && !(await isOwnFolder(folder, stat))) return { at: folder, to: await fs.realpath(folder).catch(() => '') }
  }
  return null
}

/** What such a file names, or null where that is nothing that is told as it is, or that git may not go by as Node does (`readAlike`). */
const aPath = (named: string): string | null => (!named || /[\0\r\n]/.test(named) || untold(named) || !readAlike(named) ? null : named)

/**
 * What the `.git` file of a folder names, as it stands there (`aPath`): null where there is no such
 * file. It is read just as git reads it: all that comes after its first word is one path, with
 * nothing taken off but line ends at the end.
 */
async function namedBy(folder: string): Promise<string | null> {
  // Where `.git` is a folder, the folder is a repository of its own. Git never makes it a link.
  const file = path.join(folder, '.git')
  const own = await fs.lstat(file).catch(() => null)
  const text = own?.isFile() ? await fs.readFile(file, 'utf8').catch(() => null) : null
  return aPath(text?.startsWith('gitdir: ') ? text.slice('gitdir: '.length).replace(/[\r\n]+$/, '') : '')
}

/**
 * Whether a folder is a worktree of the repository `repo`: it holds the `.git` file that git
 * writes into one, and that file names a folder under the repository's own `.git/worktrees`. A
 * folder where a worktree was is none, and neither is one whose `.git` file names a folder of
 * another repository. One that is reached by way of a link in the repository (`linkAmong`) is
 * none of the app's, whatever its `.git` file names: it can be a worktree the person made of the
 * same repository, which nothing tells apart from the app's.
 *
 * Git writes that folder as it finds it: by its real path where the repository was opened through
 * a link (a junction, a drive letter that stands for a folder), and from the worktree itself
 * where the person's settings ask for that (`worktree.useRelativePaths`). So the two are compared
 * by where they really lie. The folder's own `.git` file can name any place, and is followed only
 * as far as it stays on the computer the repository is on (real-path.ts). Where it names one from
 * the worktree, git can count from where that is as it was opened, and from where it really lies.
 * It has to come to the same by both.
 *
 * Where the file was read in another way than git reads it (`namedBy`), git would go to another
 * place than the one that is looked at here. It would as well by a name that Windows takes for
 * another (`asWritten`), be that only what is called so by a short name (`writtenWhole`).
 */
export const isWorktreeOf = async (repo: string, folder: string, windows?: boolean): Promise<boolean> => (await recordOf(repo, folder, windows)) !== null

/**
 * Where a folder really lies, with every name written out. The way there is followed only as far as
 * it stays on the computer that `home` is on. Null where it does not, or nothing is there.
 */
async function realFrom(home: string, dir: string): Promise<string | null> {
  // With every link on the way known to stay, this writes out what the system knows by another name.
  const place = await realPlace(dir, home).catch(() => null)
  return place === null ? null : fs.realpath(place).catch(() => null)
}

/** A refusal for what is amiss in a `.git` folder. */
const refusal = (amiss: Amiss, at: string, line?: string): GitRefused => new GitRefused(...saidOfFolder(amiss, lineTold(at, 400), line))

/** Says that something cannot be read, as it is said before a command. */
export const unreadable = (at: string): GitRefused => refusal('unread', at)

/** Whether git says that it was not let open a file (`HELD`). */
export const wasHeld = ({ stderr }: GitResult): boolean => HELD.test(stderr)

/**
 * Looks at something in the `.git` folder of a repository. Another program can be at work there:
 * so what may be different in a moment is looked at a few times before it is refused, and so
 * is what a look cannot be sure of yet (null).
 */
async function patiently<T>(repo: string, look: () => Promise<T | null>, signal?: AbortSignal): Promise<T> {
  for (let looks = 1; looks <= LOOKS; looks++) {
    if (signal?.aborted) throw new Error('Cancelled.')
    if (looks > 1) await delay(LOOK_AGAIN_MS)
    try {
      const found = await look()
      if (found !== null) return found
    } catch (err) {
      if (!(err instanceof OddFolder)) throw err
      if (!err.passing || looks === LOOKS) throw refusal(err.amiss, err.at, err.line)
    }
  }
  throw refusal('unread', path.join(repo, '.git', 'config'))
}

/**
 * The folder that a record of a worktree names as its place, by what its `gitdir` holds. That is read
 * as git reads it: blanks and line ends are taken off at the end, and then `/.git`, and it can be
 * counted from where the record lies. Null where it names none.
 */
function placeNamed(record: string, bytes: Buffer | null): string | null {
  const named = aPath(bytes && isUtf8(bytes) ? bytes.toString('utf8').replace(/[ \t\n\r]+$/, '') : '')
  return named === null ? null : path.resolve(record, named.replace(/\/\.git$/, ''))
}

/**
 * The path by which what git keeps of a worktree (`recordOf`) names `folder` as its place, which is
 * what git knows the worktree by. Null where it names another place, or none. Git deletes no
 * worktree then. That can be where the worktree was copied or moved, or where the `.git` file in
 * the folder is that of another worktree. Null as well where another record names that folder, too:
 * git goes by the first one, and deletes nothing where the folder names the other. Git compares
 * them by where they really lie. Where one cannot be read, or lies behind a link that leads
 * elsewhere, that is told as it is before a command.
 */
export async function placeIn(record: string, repo: string, folder: string): Promise<string | null> {
  const { bytes, all } = await patiently(repo, async () => ({ bytes: await recordedBy(repo, path.basename(record)), all: await recordedIn(repo) }))
  const [home, own] = await Promise.all([repo, folder].map((one) => fs.realpath(one).catch(() => null)))
  const isOwn = async (place: string | null): Promise<boolean> => {
    const real = place && home && (await realFrom(home, place))
    return Boolean(real && own && samePlace(real, own))
  }
  const place = placeNamed(record, bytes)
  const same = await Promise.all(all.map((one) => isOwn(placeNamed(one.record.real, one.bytes))))
  return (await isOwn(place)) && same.filter(Boolean).length === 1 ? place : null
}

/**
 * What git keeps of the worktrees of `repo` that it knows by one of `paths`, be there a folder or
 * not. They are compared as they are written. What cannot be read is told as in `placeIn`.
 */
export async function recordsAt(repo: string, paths: readonly string[], windows: boolean): Promise<string[]> {
  const all = await patiently(repo, () => recordedIn(repo))
  return all.flatMap(({ record, bytes }) => {
    const place = placeNamed(record.real, bytes)
    return place !== null && paths.some((own) => samePlace(own, place, windows)) ? record.real : []
  })
}

/** What git keeps of a worktree of `repo` (`isWorktreeOf`), by the path that git comes to by its `.git` file. Null where the folder is none. */
export async function recordOf(repo: string, folder: string, windows: boolean = process.platform === 'win32'): Promise<string | null> {
  if (await linkAmong(foldersTo(folder)).catch(() => true)) return null
  const named = await namedBy(folder)
  const [home, own] = await Promise.all([repo, folder].map((one) => fs.realpath(one).catch(() => null)))
  if (named === null || home === null || own === null) return null
  const real = (dir: string): Promise<string | null> => realFrom(home, dir)
  const targets = [...new Set([folder, own].map((from) => path.resolve(from, named)))]
  const records = await real(path.join(home, '.git', 'worktrees'))
  const holders = await Promise.all(targets.map((target) => (asWritten(target) ? real(path.dirname(target)) : null)))
  if (records === null || holders.some((holder) => holder === null || folderKey(holder, windows) !== folderKey(records, windows))) return null
  const record = path.join(records, path.basename(targets[0]))
  // One that is a link is not followed. It is refused with what git keeps of every worktree.
  const whole = (await fs.lstat(record).catch(() => null))?.isDirectory() ? await writtenWhole(record) : record
  return asWritten(whole) && asWritten(path.relative(home, await writtenWhole(folder))) ? whole : null
}

/**
 * Text somebody else wrote, as it is told: on one line, and with a blank for everything that does
 * not show or that moves the text about where it is shown (control characters, the marks that
 * turn the direction of writing or join and part characters unseen, the separators of lines and
 * of paragraphs). It is read by a model and shown to a person. Cut between characters, never
 * inside one.
 */
export function lineTold(text: string, max: number): string {
  return cutAt(text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim(), max)
}

/**
 * The folder of a worktree that git keeps a record of, where the way to it is not followed to its
 * end (real-path.ts): a link on it leads to another computer, or where it leads cannot be told.
 * Nor can it where the record is no text, or holds a NUL, which git takes for its end, or a name that
 * Windows takes for another, or the short name of one (`writtenWhole`): git goes by it as it is, and
 * not by what it is told as.
 * Null where there is none. A record can also name another computer than the one the repository
 * is on itself, or a device, or be written so that git may go by it in another way than Node
 * (`readAlike`). Then it is told as well (`record`), by what it says alone. That is looked at as
 * it is written, too: Node makes a place on this computer of `//name`, where git goes to another.
 *
 * A record can name a place from where it lies itself. Git can count from where that is as the
 * repository was opened, and from where it really is. Each of the two has to be fine.
 *
 * Only Windows goes to another computer for a path.
 */
async function recordNotFollowed(repo: string): Promise<{ place: string; record?: string } | null> {
  if (process.platform !== 'win32') return null
  const home = await fs.realpath(repo).catch(() => repo)
  for (const { record, bytes } of await recordedIn(repo)) {
    // Git takes off just these, and only at the end.
    const named = bytes.toString('utf8').replace(/[ \t\n\r]+$/, '')
    // The `.git` file of the worktree, written out in full or from where the record lies. One that
    // only begins with a separator, as git in WSL writes it, is on the drive that git is run on.
    const targets = [...new Set([record.real, record.told].map((from) => path.resolve(from, named)))]
    if (!isUtf8(bytes) || named.includes('\0')) return { place: path.dirname(targets[0]) }
    if (!named) continue
    const away = targets.find((target) => !staysWith(target, [home, repo]))
    if (away !== undefined) return { place: path.dirname(away), record: record.told }
    if (!readAlike(named) || !staysWith(named, [home, repo])) return { place: named, record: record.told }
    for (const target of targets) {
      const place = path.dirname(target)
      if (!asWritten(target)) return { place }
      // Where the record names a folder instead, git looks for the `.git` file in that.
      for (const one of [target, path.join(target, '.git')]) {
        const lost = await follow(one, home).then(
          async ({ real }) => !asWritten(await writtenWhole(real)),
          (err: unknown) => err instanceof NotFollowed
        )
        if (lost) return { place }
      }
    }
  }
  return null
}

/** Hands on, of a list that comes in pieces and ends each entry with a NUL, the entries that are wanted, and one that has no end. */
function entriesWith(wanted: (entry: string, bytes: Buffer, before: number) => boolean, hand: (entry: Buffer) => void): (piece: Buffer) => void {
  let kept = Buffer.alloc(0)
  let before = 0
  return (piece) => {
    const list = Buffer.concat([kept, piece])
    let from = 0
    for (let end = list.indexOf(0); end >= 0; end = list.indexOf(0, from)) {
      if (wanted(list.toString('utf8', from, end), list.subarray(from, end), before++)) hand(list.subarray(from, end + 1))
      from = end + 1
    }
    kept = list.subarray(from)
    if (kept.length > MAX_OUTPUT_BYTES) hand(kept)
  }
}

/** What stands for just these texts, in this order. */
function printOf(texts: readonly Buffer[]): string {
  const hash = createHash('sha256')
  for (const text of texts) hash.update(`${text.length}\n`).update(text)
  return hash.digest('hex')
}

/** What tells a git apart from one that comes to lie at the same place: an update, for one. */
async function tellingApart(program: string): Promise<string> {
  const stat = await fs.stat(program).catch(() => null)
  return stat ? `${program} ${stat.size} ${stat.mtimeMs}` : program
}

/** What every call is given, whatever the repository. */
function fixedFlags(noHooks: string): string[] {
  // A name that nobody knows before: a repository could name a program for one that it knows.
  const agent = `starbench-${randomUUID()}`
  const settings = [
    // No hook is found there.
    `core.hooksPath=${noHooks}`,
    // Git would take variables away from the programs it starts, those among them by which they are given all this.
    'core.unsetenvvars=',
    // Git takes no folder itself for a repository, only the `.git` in it.
    'safe.bareRepository=explicit',
    // Git LFS asks no server for a file that is missing, and leaves in its place what stands for it.
    // Its server is at an address where none can be. And it would be asked by way of a program
    // that is not there, so it is not asked at all: otherwise the settings of the repository could
    // have Git LFS start a program for a password, or put another address in that one's place.
    `lfs.url=${NO_SERVER}`,
    `lfs.standalonetransferagent=${agent}`,
    `lfs.${NO_SERVER}.standalonetransferagent=${agent}`,
    'lfs.skipdownloaderrors=true',
    // Nor does it look for another server, among the remotes.
    'lfs.remote.searchall=false',
    'lfs.remote.autodetect=false',
    // Nobody is asked for a password. An empty name takes back all that were named before.
    'credential.helper=',
    'core.askPass=',
    // Git reads the file that `mailmap.file` names for a log, also where no names are told.
    'log.mailmap=false',
    // And a file with the order that files are listed in, which makes no difference here. It stops where that is not there.
    'diff.orderFile=/dev/null',
    // Where git does not look for files that it does not know, it takes a worktree away with them,
    // unasked. Never without `core.untrackedCache` below: the app and git look for them in the same
    // way by this, so what git has kept of it could keep one from both.
    'status.showUntrackedFiles=all',
    // And where it takes files for unchanged without a look, what was changed in them is neither told nor committed.
    'core.ignoreStat=false',
    // It is so with files outside of the folders that are checked out, where those are there.
    'sparse.expectFilesOutsideOfPatterns=false',
    // Git keeps notes of which files it has seen solved how. It goes by the paths in them, reads what
    // is there as something is committed, and can write to it.
    'rerere.enabled=false',
    // It goes by the names of packs in a list of them, and here finds them by itself.
    'core.multiPackIndex=false',
    // And by the names of folders that it kept in an index, with the files in each that it does
    // not know. They are none of the paths that an index is looked through for (`Git.lookThrough`).
    'core.untrackedCache=false',
    `${FOR_ANY_GIT.name}=${FOR_ANY_GIT.value}`,
    // It would be started in each module for this.
    'status.submoduleSummary=false',
    // Where both sides have moved on, they are merged: told to do no more than move forward, a
    // worktree would never get what is new in the main folder.
    'merge.ff=true',
    // What is in the way of a merge stops it, and is not put aside, to come back as a clash.
    'merge.autoStash=false',
    // The watcher of files can be a program, and git would ask it at every look at the folder.
    'core.fsmonitor=false',
    // Names of files as they are, not written out in numbers where they are not ASCII.
    'core.quotePath=false',
    // What git writes is read as UTF-8, and the messages the app gives it are UTF-8: so both are
    // said to be that, whatever the person's own settings name (`gbk` is a common advice for a
    // Chinese Windows). Otherwise the title of a commit comes out as characters that mean nothing,
    // and a commit of the app's is marked with an encoding its message is not written in.
    'i18n.logOutputEncoding=UTF-8',
    'i18n.commitEncoding=UTF-8',
    // No tidying up in the background after a commit: it would hold files open in the repository.
    'gc.auto=0',
    'maintenance.auto=false',
    // A checkout or a merge stays in this repository, and goes into none that lies in it.
    'submodule.recurse=false',
    // As they are unless a repository says otherwise: paths that Windows or macOS would read as `.git` are not written.
    'core.protectNTFS=true',
    'core.protectHFS=true',
    'advice.detachedHead=false'
  ]
  return ['--no-pager', ...settings.flatMap((setting) => ['-c', setting])]
}

/**
 * Git in one folder, for the length of one piece of work. Whether it may be run there, and the
 * person's own settings, are found out once, for the first command. What the repository holds
 * is looked at before every one (`Git.check`).
 */
export interface GitAt {
  /** Runs a command. Resolves with what it wrote and how it ended, whatever that was. */
  run(args: readonly string[], opts?: RunOptions): Promise<GitResult>
  /** Runs a command that has to end well: resolves with what it wrote, without the line end, and throws `GitFailed` otherwise. */
  read(args: readonly string[], opts?: RunOptions): Promise<string>
}

/** The repository that git is about to be run in, the folder there, and the git. */
interface Place {
  repo: string
  cwd: string
  /** What git keeps of the folder, where that is a worktree in the repository: null for the repository itself. */
  record: string | null
  program: string
}

/** What commands are given for the settings of a repository, and how git signs by all that it goes by (`formatIn`). */
interface Given {
  flags: string[]
  format: string
}

/** How a repository is looked at before a command. */
interface Looking {
  signal?: AbortSignal
  /** What is given for the settings that were found so far, by what stands for those (`Checked.print`). */
  known?: ReadonlyMap<string, Given>
  /** The folders whose index git reads (`treesRead`). */
  trees?: readonly string[]
  /** As in `RunOptions`. */
  modules?: boolean
}

/** The settings of a repository as they were found. */
interface Checked {
  settings: Setting[]
  /** What stands for those of them that decide what is given for all (`deciding`). */
  print: string
  /** What is given for them, where that was known as they were looked at. */
  given?: Given
  /** The indexes that were asked for (`Looking.trees`) and are there. Each has to be looked through (`Git.lookThrough`). */
  indexes: IndexFile[]
}

const noWorktree = (): GitRefused =>
  new GitRefused(
    'This folder is no worktree of this repository: it holds no .git file that names a folder under the .git/worktrees of the repository, or it is reached by way of a link. Git is not run in it.',
    ui("这个文件夹不是这个仓库的 worktree：里面没有 git 写的那个 .git 文件，或者这个文件指向的不是本仓库，或者要经过一个链接才能到它那里，所以不在里面运行 git。")
  )

/** What git reads in a text: settings, or that there is something wrong with it, and in which line. */
type Reading = { settings: Setting[] } | { settings: null; amiss: 'broken' | 'long'; line?: string }

export class Git {
  private opts: GitOptions
  /** What each git reads in a text, the latest last, and whether it has been done with that. The same git always reads the same in it. */
  private readings = new Map<string, { reading: Promise<Reading>; done: boolean }>()
  /** What each git knows, by what tells it apart (`tellingApart`). */
  private known = new Map<string, Known>()
  /** Texts without what git writes in all of its settings, that were found to stay as they are. */
  private settled = new Set<string>()
  /**
   * The indexes that were looked through last, each by its folder: which one it was, with which git
   * did that, and the folders that it tells of files in. `odd`: a path in it of whose folders
   * nobody can tell which ones they are (`foldersTold`).
   */
  private plain = new Map<string, { found: string; folders: readonly string[]; odd: string | null }>()
  /** The repositories that kept changing for a whole while, each with until when none is waited for so long again (`patience`). */
  private restless = new Map<string, number>()
  /** Whether each program is a Git for Windows that is too old, and which (`outdated`). */
  private old = new Map<string, Promise<string | null>>()

  constructor(opts: GitOptions) {
    this.opts = opts
  }

  private get windows(): boolean {
    return (this.opts.platform ?? process.platform) === 'win32'
  }

  /** The program, by its full path; null when PATH has none. */
  program(): string | null {
    return gitProgram(this.opts.env ?? process.env, this.opts.platform ?? process.platform)
  }

  /**
   * The version of the git that would be run, where it is a Git for Windows with the security
   * problems told of in November 2026 (shared/git-version.ts), as it names itself; null for any
   * other, where there is no git, and where it does not say. It is asked for its version in the
   * app's own empty folder, as it is for what it knows (`knownTo`): no repository is gone by,
   * and none has to be allowed for this. Each program is asked once.
   */
  outdated(): Promise<string | null> {
    if (!this.windows) return Promise.resolve(null)
    const program = this.program()
    if (!program) return Promise.resolve(null)
    let asked = this.old.get(program)
    if (!asked) {
      asked = this.startNowhere(program, ['version']).then(
        (said) => (said.code === 0 ? oldGitForWindows(said.stdout) : null),
        () => null
      )
      this.old.set(program, asked)
    }
    return asked
  }

  /**
   * Git in `cwd`, which is the repository `repo` itself or one of the app's worktrees of it.
   * Nothing is started yet. A command is refused, with `GitRefused`, where the person did not
   * allow git in the repository, where the folder is neither of the two, where there is no git,
   * and where something in the `.git` folder, or in the settings there, keeps git from being run.
   */
  at(repo: string, cwd: string): GitAt {
    let ready: Promise<{ place: Place; fixed: string[] }> | undefined
    /** What commands are given on top, by the settings that it is for. Commands that are run at the same time may find different ones. */
    const given = new Map<string, Given>()
    /** The folders that git can go by way of were looked at (`lookAround`). */
    let around = false
    const run = async (args: readonly string[], opts: RunOptions = {}): Promise<GitResult> => {
      const { place, fixed } = await (ready ??= this.prepare(repo, cwd, opts.signal).catch((err: unknown) => {
        // It can be otherwise for the next command, for which nobody may have stopped this.
        ready = undefined
        throw err
      }))
      const apart = opts.apart || isApart(args)
      const how = { signal: opts.signal, known: given, trees: treesRead(cwd, args, apart), modules: opts.modules || isRemoval(args) }
      const until = this.patience(repo)
      /** How often git could not read an index, by which one it was then. */
      const unread = new Map<string, number>()
      /** Those of the folders that came with the command that are still to be looked at. */
      let folders = opts.folders ?? []
      let runs = 0
      for (let tries = 1; tries <= LOOKS || Date.now() < until; tries++) {
        const checked = await this.check(place, how)
        const flags = checked.given && [...fixed, ...checked.given.flags]
        if (!flags) {
          const found = await this.setAside(place, fixed, checked, opts.signal)
          if (found) given.set(checked.print, found)
        } else if ((await this.lookThrough(place, checked.indexes, flags, unread, opts.signal)) || (tries > LOOKS && (await this.catchUp(place, how, flags, unread)))) {
          if (!apart && !around) {
            await this.lookAround(place, checked.indexes, opts.signal)
            around = true
          } else if (folders.length > 0) {
            const left = folders
            await patiently(repo, () => lookAtFolders(cwd, left).then(() => true), opts.signal)
            folders = []
          } else {
            const result = await this.start(place.program, cwd, [...flags, ...(opts.longPaths ? ['-c', 'core.longpaths=true'] : []), ...args], opts)
            const again = result.code !== 0 && HELD.test(result.stderr) && onlyReads(args) && ++runs < RUNS
            if (!again) {
              const held = result.code !== 0 && onlyReads(args) ? heldIn(result.stderr) : null
              if (held) throw unreadable(path.join(repo, '.git', held))
              return this.unlessSaid(place, result, isPartial(checked.settings))
            }
            await delay(LOOK_AGAIN_MS)
          }
        }
        // Each of these takes a while, so what is there is looked at once more before the command, and by what was found.
      }
      this.restless.set(folderKey(repo, this.windows), Date.now() + (this.opts.patienceMs ?? PATIENCE_MS))
      throw refusal('changing', path.join(repo, '.git'))
    }
    return {
      run,
      read: async (args, opts) => {
        const result = await run(args, opts)
        if (result.code !== 0) throw new GitFailed(args, result)
        return result.stdout.replace(/\r?\n$/, '')
      }
    }
  }

  /**
   * Until when a repository is looked at again, from now on. Work waits its turn in a repository
   * (worktrees.ts). Where it was waited for in vain just before, it is not waited for as long
   * again: each piece of work would hold up the next one.
   */
  private patience(repo: string): number {
    const now = Date.now()
    return now < (this.restless.get(folderKey(repo, this.windows)) ?? 0) ? now : now + (this.opts.patienceMs ?? PATIENCE_MS)
  }

  /** Starts a git that only reads, as often as it is not let open a file, up to a few times: `start` looks at the repository as well. */
  private async toRead(start: () => Promise<GitResult>): Promise<GitResult> {
    for (let tries = 1; ; tries++) {
      const result = await start()
      if (result.code === 0 || tries === LOOKS || !HELD.test(result.stderr)) return result
      await delay(LOOK_AGAIN_MS)
    }
  }

  /** What has to hold once before git is started in a folder, and what every command there is given. */
  private async prepare(repo: string, cwd: string, signal?: AbortSignal): Promise<{ place: Place; fixed: string[] }> {
    const windows = this.windows
    const inRepo = folderKey(cwd, windows) === folderKey(repo, windows)
    const worktree = inRepo ? null : worktreeOfFolder(cwd, windows)
    if (!inRepo && !(worktree && folderKey(worktree.repo, windows) === folderKey(repo, windows))) {
      throw new GitRefused(
        'Git is run only in the folder of a repository or in one of its worktrees that StarBench made.',
        ui("git 只在仓库自己的文件夹里，或者 StarBench 在它里面建的 worktree 里运行。")
      )
    }
    if (!(await this.opts.allowed(repo))) {
      throw new GitRefused(
        'Git may not be run in this repository: it has not been allowed there.',
        ui("这个仓库里现在不能运行 git：你还没有允许，或者在设置里收回了允许。在输入框上面那条栏里重新允许运行 git，再试一次。")
      )
    }
    if (worktree) await this.refuseNoWorktree(repo, cwd)
    const program = this.program()
    if (!program) {
      throw new GitRefused('Git was not found. Install Git and make sure the folder of git.exe is in PATH, then start StarBench again.', ui(GIT_MISSING))
    }

    const { lost } = await patiently(repo, async () => ({ lost: await recordNotFollowed(repo) }), signal)
    if (lost?.record) throw new GitRefused(...saidOfAway(lineTold(lost.record, 400), lineTold(lost.place, 400)))
    if (lost !== null) {
      const told = lineTold(lost.place, 400)
      throw new GitRefused(
        `Git was not run: the way to one of the worktrees of this repository (${told}) goes through a link to another computer, or through one that leads where it cannot be told. Git looks at where each worktree lies, and would go there. Rename the link, or delete the link alone and nothing it leads to, and try again.`,
        ui("没有运行 git：这个仓库有一个 worktree，去它那里（{0}）的路上有一个链接，指向别的电脑，或者看不出指向哪里。git 会去看每个 worktree 的位置，也就会连过去。把这个链接改名，或者只删链接本身、不要删它指向的内容，再试一次。", told)
      )
    }

    await patiently(repo, () => lookForLinks(repo).then(() => true), signal)

    const place = { repo, cwd, record: worktree && ((await recordOf(repo, cwd, windows)) ?? cwd), program }
    const fixed = fixedFlags(await this.noHooks())
    if (worktree) {
      // Git asks of every folder whose it is, and on a drive that keeps no owners it trusts only
      // what the person named to it (`safe.directory`). They name the repository; the worktree in
      // it is a folder of its own to git, and would be turned down at every command. So where git
      // works in the repository itself, the worktree the app made in it is named along with the
      // command. Only then: a repository git does not trust stays untrusted, worktree and all.
      const inMain = { ...place, cwd: repo, record: null }
      const asked = await this.toRead(async () => {
        await this.check(inMain, { signal })
        return this.start(program, repo, [...fixed, 'rev-parse', '--git-dir'], { signal })
      })
      const main = this.unlessSaid(inMain, asked)
      if (main.code !== 0) throw new GitFailed(['rev-parse'], main)
      // By the path the app knows it by and by the one it really lies at: git goes by the second
      // where the repository was opened through a link, and older versions compare the two as written.
      const real = await fs.realpath(cwd).catch(() => cwd)
      for (const dir of new Set([cwd, real])) fixed.push('-c', `safe.directory=${dir.replace(/\\/g, '/')}`)
    }
    return { place, fixed }
  }

  /**
   * A folder that was a worktree and is none any more lies inside the repository: started there,
   * git would find the main folder, and answer and act for that one. And one whose `.git` file
   * names a folder elsewhere, or that lies behind a link, is a worktree of something else.
   */
  private async refuseNoWorktree(repo: string, cwd: string): Promise<void> {
    if (!(await isWorktreeOf(repo, cwd, this.windows))) throw noWorktree()
  }

  /** The file that every call is told git's hooks are in. Git finds none there, and nothing can be put into a file. */
  private async noHooks(): Promise<string> {
    const file = path.join(this.opts.noHooksDir, NO_HOOKS)
    await fs.mkdir(this.opts.noHooksDir, { recursive: true })
    await fs.writeFile(file, '', { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'EEXIST') throw err
    })
    const stat = await fs.lstat(file)
    if (!stat.isFile() || stat.size > 0) {
      throw new GitRefused(
        `What stands in for git's hooks has to be an empty file, and is not: ${file}. Delete it once nothing in it is needed, and try again.`,
        ui("应用会告诉 git，钩子在一个空文件里，这样仓库自己的钩子就不会运行。现在那里不是空文件，所以没有运行 git。看一下里面是什么，不需要就删掉，再试一次：{0}", file)
      )
    }
    return file
  }

  /**
   * What has to hold right before every command: the folder is what it was found to be, the `.git`
   * folder is one that git may be run with, and so are its settings, which this resolves with.
   *
   * Git writes one setting in all of its own files. Where that is missing, another program may be
   * in the middle of writing them, and they count once they stay as they are.
   *
   * Where what is given for the settings is not known yet (`Looking.known`), git is run for nothing
   * but to list them.
   */
  private async check(place: Place, how: Looking): Promise<Checked> {
    const { repo, cwd, record, program } = place
    let before: string | null = null
    /** Git had to be waited for, to read settings that were not there before. */
    let waited = false
    const look = async (): Promise<Checked | null> => {
      const { own, ofTrees, indexes } = await lookInto(repo, cwd, await this.holdersOf(place, how.trees ?? []), how.modules)
      const files = [...(own ? [own] : []), ...ofTrees]
      const readings = await Promise.all(files.map((file) => this.settingsIn(file, program)))
      waited = readings.some(({ anew }) => anew)
      const settings = readings.flatMap((reading) => reading.settings)
      const print = printOf([Buffer.from(JSON.stringify(deciding(settings).map(({ key, value }) => [key, value])))])
      const given = how.known?.get(print)
      await Promise.all(files.map((file, i) => this.refuseAmong(readings[i].settings, file.at, place, given?.format ?? null)))
      const checked = { settings, print, given, indexes }
      const now = printOf(own ? [own.bytes] : [])
      const ofOwn = own ? readings[0].settings : []
      if (ofOwn.some(({ key }) => key === 'core.repositoryformatversion') || this.settled.has(now)) return checked
      const same = now === before
      before = now
      // Not kept where there is nothing in it: that is just how it looks while it is being written.
      if (same && ofOwn.length > 0) this.settled.add(now)
      return same ? checked : null
    }
    for (let looks = 1; ; looks++) {
      if (record !== null) await this.refuseNoWorktree(repo, cwd)
      const checked = await patiently(repo, look, how.signal)
      // Otherwise it can be another one by now. The next look is quick, where it is still the same.
      if (!waited || looks === LOOKS_ANEW) return checked
    }
  }

  /**
   * Where the indexes of some folders lie (`lookInto`). A folder where git is not run, and which is
   * no worktree (any more), has none: git would not look at it either.
   */
  private async holdersOf({ repo, cwd }: Place, trees: readonly string[]): Promise<(string | null)[]> {
    const main = folderKey(repo, this.windows)
    const holders = await Promise.all(
      trees.map(async (tree) => {
        if (folderKey(tree, this.windows) === main) return null
        const record = await recordOf(repo, tree, this.windows)
        if (record === null && tree === cwd) throw noWorktree()
        return record ?? undefined
      })
    )
    return holders.filter((holder) => holder !== undefined)
  }

  /** The settings in a file, and whether git had to be waited for to read them. */
  private async settingsIn(file: SettingsFile, program: string): Promise<{ settings: Setting[]; anew: boolean }> {
    const { reading, anew } = await this.reading(file.bytes, program)
    // What is wrong in there can be half of what is right. It is not so where there is too much.
    if (!reading.settings) throw new OddFolder(reading.amiss, file.at, reading.amiss === 'broken', reading.line)
    return { settings: reading.settings, anew }
  }

  /** Refuses the settings in a file where a repository may not have one of them, with git run in this place, and signing as `format` says (`fileNamed`). */
  private async refuseAmong(settings: readonly Setting[], at: string, { repo, cwd, program }: Place, format: string | null): Promise<void> {
    const known = settings.some(hangsOnGit) ? await this.knownTo(program) : null
    const refused = settings.find((setting) => verdictOn(setting, known) === 'refused')
    if (refused) throw this.settingRefusal(refused, at)
    for (const setting of settings) {
      const named = fileNamed(setting, format)
      const amiss = named && (await astray(named.name, cwd, await this.homes(), named.outside ? repo : null))
      if (amiss) throw this.settingRefusal(setting, at, amiss)
    }
  }

  /**
   * Where the person's own folder can be for git: where it is told, and otherwise the first of these
   * that is there, on Windows. Node gives a program there what it has itself of these, where it is
   * given none.
   */
  private async homes(): Promise<string[]> {
    const env = { ...(this.opts.env ?? process.env), ...this.opts.extraEnv }
    const told = envValue(env, 'HOME')
    if (told || !this.windows) return told ? [told] : []
    const [drive, rest, profile] = ['HOMEDRIVE', 'HOMEPATH', 'USERPROFILE'].map((name) => envValue(env, name) ?? envValue(process.env, name))
    const places = [drive && rest ? `${drive}${rest}` : '', profile ?? ''].filter(Boolean)
    const there = await Promise.all(places.map((place) => fs.stat(place).then((stat) => stat.isDirectory(), () => false)))
    return places.filter((_place, i) => there[i])
  }

  private settingRefusal(setting: Setting, at: string, why: Why | 'counts' = whyRefused(setting)): GitRefused {
    const said = saidOfSetting(lineTold(setting.key, 200), lineTold(at, 400), why)
    return why === 'filter' ? new GitUnfiltered(...said) : new GitRefused(...said)
  }

  /** What git reads in the text of some settings, and whether it had to be waited for. It is kept by what is in the text, and not by where that came from. */
  private async reading(text: Buffer, program: string): Promise<{ reading: Reading; anew: boolean }> {
    const key = `${await tellingApart(program)} ${printOf([text])}`
    const kept = this.readings.get(key) ?? { reading: this.readIn(text, program), done: false }
    const anew = !kept.done
    // The latest comes last, and what was asked about the longest ago goes.
    this.readings.delete(key)
    this.readings.set(key, kept)
    for (const oldest of this.readings.keys()) {
      if (this.readings.size <= TEXTS_KEPT) break
      this.readings.delete(oldest)
    }
    try {
      const reading = await kept.reading
      kept.done = true
      return { reading, anew }
    } catch (err) {
      // A failure says nothing about the text.
      this.readings.delete(key)
      throw err
    }
  }

  private async readIn(text: Buffer, program: string): Promise<Reading> {
    const args = ['config', '--file', '-', '--no-includes', '--list', '-z']
    const listed = await this.startNowhere(program, args, { input: text }).catch((err: unknown) => (err instanceof TooMuch ? null : Promise.reject(err)))
    // Each one is told with its whole name, and all in a section can share a very long one.
    if (!listed) return { settings: null, amiss: 'long' }
    if (listed.code === 0) return { settings: readSettings(listed.stdout) }
    // That is how git ends where it cannot read them.
    if (listed.code === 128) return { settings: null, amiss: 'broken', line: /\bline (\d+)/.exec(listed.stderr)?.[1] }
    throw new GitFailed(args, listed)
  }

  /** What a git says that it knows. It is kept only where it said so. */
  private async knownTo(program: string): Promise<Known> {
    const key = await tellingApart(program)
    const kept = this.known.get(key)
    if (kept) return kept
    const [version, help] = await Promise.all([['version'], ['help', '--config']].map((args) => this.startNowhere(program, args)))
    const known = readKnown(version.stdout, help.code === 0 ? help.stdout : '')
    if (known.all) this.known.set(key, known)
    return known
  }

  /**
   * Starts git in an empty folder, for what is of no folder. It is told which `.git` to go by, and
   * looks for none: that is one that is not there, unless another is named.
   */
  private async startNowhere(program: string, args: readonly string[], opts: RunOptions = {}, gitFolder?: string): Promise<GitResult> {
    const nowhere = await this.nowhere()
    return this.start(program, nowhere, ['--no-pager', ...args], opts, { GIT_DIR: gitFolder ?? path.join(nowhere, 'none') })
  }

  /**
   * The folder that git is started in for what is of no folder (`startNowhere`). It is made where it
   * is not there, and gone by only while it is a folder of its own with nothing in it: from a link
   * git would start elsewhere, and a `none` in it would be a repository that git went by. Nothing in
   * it is deleted: what is there is said, as of the file for the hooks (`noHooks`).
   */
  private async nowhere(): Promise<string> {
    const folder = path.join(this.opts.noHooksDir, NOWHERE)
    const refused = (): GitRefused =>
      new GitRefused(
        `Where git is started to read settings has to be an empty folder of the app's own, and is not: ${folder}. Look at what is there, delete it once nothing in it is needed, and try again.`,
        ui('应用会让 git 在一个空文件夹里读设置。现在那里不是空的普通文件夹（可能是链接，或者里面放了东西），所以没有运行 git。看一下里面是什么，不需要就删掉，再试一次：{0}', folder)
      )
    try {
      // Asked before it is made, too: one that leads where nothing is can be told as nothing there, and be made at its other end.
      if (await linkAmong([folder])) throw refused()
      await fs.mkdir(folder, { recursive: true })
      // Every kind of link, those that Node tells as a folder as well (`linkAmong`).
      const stat = await fs.lstat(folder)
      if (!stat.isDirectory() || (await linkAmong([folder])) || (await fs.readdir(folder)).length > 0) throw refused()
    } catch (err) {
      throw err instanceof GitRefused ? err : refused()
    }
    return folder
  }

  /**
   * Looks for paths in some indexes that lead out of the folder that each is of (`leadsOut`). Git
   * looks at all that an index tells of, wherever it says that is. It is asked to list them, as it
   * reads them just as for any command then, and looks at none of it. That is done once for an
   * index, for as long as it stays as it is. Resolves with whether it was done for all of them
   * before: otherwise, git was run by now.
   *
   * Git goes by the folder that each one lies in for this (`GIT_DIR`), and so by the settings that
   * are only for the worktree it is of. Whether a folder is kept as one, and is looked for, can hang
   * on those alone: `git worktree remove` has another git look at the index there, by those.
   *
   * That git could not read one says nothing by itself: just then, another one can have been put in
   * its place, or all that git keeps of a worktree been deleted. So the repository is looked at
   * again, and it is told only of an index that has stayed the same each time. `unread` counts that.
   */
  private async lookThrough(place: Place, indexes: readonly IndexFile[], flags: readonly string[], unread: Map<string, number>, signal?: AbortSignal): Promise<boolean> {
    const { program } = place
    const by = await tellingApart(program)
    const found = ({ print }: IndexFile): string => `${by}\n${print}`
    const anew = indexes.filter((index) => this.plain.get(index.folder)?.found !== found(index))
    const look = async (index: IndexFile): Promise<void> => {
      // With only some folders checked out, git looks for what is in the others as it reads an
      // index, unless it is told to expect that. A folder that is kept as one is told as that, and
      // would be missing here where nothing is in it. Whether git keeps it as one, and looks for it,
      // hangs on the settings for that. So they have to be here as they are for any other command,
      // and none of them can be switched on or off for this.
      const args = [...flags, '-c', 'sparse.expectFilesOutsideOfPatterns=true', 'ls-files', '--sparse', '-s', '-z']
      const folders = new Set<string>()
      let odd: string | null = null
      // Each entry: the kind, the object, which version it is, a tab, the path. A module is a folder, and so is one that is kept as one.
      const only = (entry: string, bytes: Buffer): boolean => {
        const name = entry.slice(entry.indexOf('\t') + 1)
        if (leadsOut(name)) return true
        const folder = /^(?:16|04)0000 /.test(entry)
        addFolders(folders, name, folder)
        if (untold(name) && !foldersTold(bytes.subarray(bytes.indexOf('\t') + 1), folder)) odd ??= name
        return false
      }
      const listed = await this.startNowhere(program, args, { signal, only }, index.folder)
      const at = lineTold(index.at, 400)
      // Git ends so where it does not know one of the words.
      if (listed.code === 129) throw new GitRefused(...saidOfOld())
      if (listed.code !== 0) {
        const which = `${index.folder}\n${found(index)}`
        const times = (unread.get(which) ?? 0) + 1
        unread.set(which, times)
        if (times === LOOKS) throw this.unreadIndex(place, index, listed)
        await delay(LOOK_AGAIN_MS)
        return
      }
      if (listed.stdout !== '') throw new GitRefused(...saidOfIndex(at, lineTold(listed.stdout.slice(listed.stdout.indexOf('\t') + 1, listed.stdout.indexOf('\0')), 200)))
      this.plain.set(index.folder, { found: found(index), folders: [...folders], odd })
    }
    await Promise.all(anew.map(look))
    return anew.length === 0
  }

  /**
   * The same for the indexes as they are by now, up to a few times, with a look at all of `.git` but
   * its settings. It takes git a while to read settings that keep changing. An index that does so as
   * well is another one each time by then, and none would ever be the one that was looked through.
   * So this comes in where that has been so for long enough. The settings were looked at just before.
   */
  private async catchUp(place: Place, how: Looking, flags: readonly string[], unread: Map<string, number>): Promise<boolean> {
    const { repo, cwd } = place
    for (let looks = 1; looks <= LOOKS_ANEW; looks++) {
      const { indexes } = await patiently(repo, async () => lookInto(repo, cwd, await this.holdersOf(place, how.trees ?? []), how.modules), how.signal)
      if (await this.lookThrough(place, indexes, flags, unread, how.signal)) return true
    }
    return false
  }

  /** A refusal for an index that git could not read, however often it was asked, by what it said. */
  private unreadIndex({ cwd, record }: Place, { folder, at }: IndexFile, { stderr }: GitResult): GitRefused {
    if (HELD.test(stderr)) return refusal('unread', at)
    if (folder === record && NO_REPOSITORY.test(stderr)) return new GitRefused(...saidOfNone(lineTold(cwd, 400), lineTold(record, 400)))
    return new GitRefused(...saidOfIndex(lineTold(at, 400)))
  }

  /**
   * Looks at the folders that git can go by way of where it is run: those that the index of that
   * folder tells of files in (`lookAtFolders`). A link can come to lie there while the index stays as
   * it is, so this is done for each piece of work, before the first command that looks at files.
   */
  private async lookAround({ repo, cwd }: Place, indexes: readonly IndexFile[], signal?: AbortSignal): Promise<void> {
    for (const { at, folder } of indexes) {
      const { folders, odd } = this.plain.get(folder) ?? { folders: [], odd: null }
      if (odd !== null && this.windows) throw new GitRefused(...saidOfCoding(lineTold(at, 400), lineTold(odd, 200)))
      await patiently(repo, () => lookAtFolders(cwd, folders).then(() => true), signal)
    }
  }

  /**
   * What commands are given to set settings of the repository aside. Git is then asked what it goes
   * by: none of the repository's may be left that is neither let be nor set aside (`stillCounts`).
   * How it signs is found out on the way, and given as well, so that it is as it was found. That is
   * asked in the repository, as the person's own settings can be others there (`includeIf`).
   * Null where others decide that by now: what git went by were those then.
   */
  private async setAside(place: Place, fixed: readonly string[], checked: Checked, signal?: AbortSignal): Promise<Given | null> {
    const list = async (flags: readonly string[]): Promise<ConfigEntry[]> => {
      const asked = await this.toRead(async () => {
        await this.check(place, { signal })
        return this.start(place.program, place.cwd, [...fixed, ...flags, 'config', '--show-scope', '--list', '-z'], { signal })
      })
      const listed = this.unlessSaid(place, asked)
      if (listed.code !== 0) throw new GitFailed(['config'], listed)
      return readConfigList(listed.stdout)
    }
    const file = path.join(place.repo, '.git', 'config')
    const first = await list([])
    const theirs = ofPerson(first)
    const lone = unfiltered(checked.settings, theirs)
    if (lone) throw this.settingRefusal(lone.setting, file, lone.why)
    const flags = overridesFor(checked.settings, theirs)
    if (flags.reduce((sum, flag) => sum + lengthOf(flag), 0) > MAX_OVERRIDES) throw new GitRefused(...saidOfMany(lineTold(file, 400)))
    const entries = flags.length > 0 ? await list(flags) : first
    const left = stillCounts(entries, entries.some(hangsOnGit) ? await this.knownTo(place.program) : null) ?? notTaken(flags, entries)
    if (left) {
      if ((await this.check(place, { signal })).print !== checked.print) return null
      throw this.settingRefusal(left, file, 'counts')
    }
    const format = formatIn(entries)
    return { flags: [...flags, ...signingAs(format)], format }
  }

  /** What git answered, unless it said something that is told as itself, whatever was asked. `partial`: the repository is a partial clone. */
  private unlessSaid({ repo, cwd, record }: Place, result: GitResult, partial = false): GitResult {
    if (result.code === 0) return result
    if (NOT_TRUSTED.test(result.stderr)) throw new GitUntrusted(repo)
    if (NO_REPOSITORY.test(result.stderr)) throw new GitRefused(...saidOfNone(lineTold(cwd, 400), record === null ? undefined : lineTold(record, 400)))
    if (partial && NOT_THERE.test(result.stderr)) throw new Explained(...saidOfMissing())
    return result
  }

  /**
   * Starts git and waits for it. Rejects only where it could not be started, took too long, or was
   * stopped. One that is to run to its end (`RunOptions.toTheEnd`) is stopped by the signal only
   * before it is started.
   *
   * On Windows, git and all that it has started are stopped by the number of git, which another
   * program can get as soon as git has ended. So that is not begun once git has ended by itself,
   * and is broken off as soon as it does. What git has started is left to itself then. Between
   * the two, there is still a moment in which it can be another program's number.
   */
  private start(program: string, cwd: string, args: readonly string[], opts: RunOptions, env: Readonly<Record<string, string>> = {}): Promise<GitResult> {
    return new Promise((resolve, reject) => {
      if (opts.signal?.aborted) {
        reject(new Error('Cancelled.'))
        return
      }
      const child = spawn(program, [...args], {
        cwd,
        env: gitEnv(this.opts.env ?? process.env, { ...OFFLINE, GIT_CEILING_DIRECTORIES: ceilingOver(cwd), ...env, ...this.opts.extraEnv }),
        windowsHide: true,
        stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe']
      })
      const out: Buffer[] = []
      const err: Buffer[] = []
      let bytes = 0
      let stopped: Error | null = null
      /** What stops git by its number, once that was begun. */
      let killer: ChildProcess | undefined
      const kill = (reason: Error): void => {
        if (stopped) return
        stopped = reason
        const ended = child.exitCode !== null || child.signalCode !== null
        const unread = reason instanceof NotRead
        if (this.windows && child.pid && !ended && !unread) {
          // The whole tree: git starts programs of its own, and child.kill() would stop git alone.
          killer = spawn(system32('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () => child.kill())
          return
        }
        // A git that writes a lot is about to end by itself. So it is stopped by itself, and not by its
        // number. Nothing is read any more: that ends the git that this one can have started in its place.
        if (ended || unread) letGo()
        if (!ended) child.kill('SIGKILL')
      }
      /** Whatever git has started may go on, and hold the pipes open. */
      const letGo = (): void => {
        for (const pipe of [child.stdin, child.stdout, child.stderr]) pipe?.destroy()
      }
      child.on('exit', () => {
        killer?.kill()
        if (stopped) letGo()
      })
      const collect = (into: Buffer[]) => (chunk: Buffer): void => {
        bytes += chunk.length
        if (bytes > MAX_OUTPUT_BYTES) kill(new TooMuch('Git wrote more than is read of it.'))
        else into.push(chunk)
      }
      /** Where going through a list fails, it has not been read. What was found by then is not all there is. */
      const through = (read: (piece: Buffer) => void) => (piece: Buffer): void => {
        try {
          read(piece)
        } catch (cause) {
          kill(new NotRead(`What git wrote could not be gone through: ${cause instanceof Error ? cause.message : cause}`, { cause }))
        }
      }
      child.stdout!.on('data', opts.only === undefined ? collect(out) : through(entriesWith(opts.only, collect(out))))
      child.stderr!.on('data', collect(err))
      if (opts.input !== undefined) {
        // Git may end before it has read everything; that is told by how it ended, not by the pipe.
        child.stdin!.on('error', () => {})
        child.stdin!.end(opts.input)
      }

      const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
      const timer = setTimeout(() => kill(tookTooLong(timeoutMs)), timeoutMs)
      const onAbort = (): void => kill(new Error('Cancelled.'))
      if (!opts.toTheEnd) opts.signal?.addEventListener('abort', onAbort, { once: true })
      const done = (): void => {
        clearTimeout(timer)
        opts.signal?.removeEventListener('abort', onAbort)
      }
      child.on('error', (cause) => {
        done()
        reject(new Error(`Git could not be started: ${cause.message}`))
      })
      child.on('close', (code) => {
        done()
        if (stopped) reject(stopped)
        // Names of files and what was committed are UTF-8; what a program started by git complains of may be in the system's code page.
        else resolve({ code: code ?? -1, stdout: Buffer.concat(out).toString('utf8'), stderr: decodeOutput(Buffer.concat(err)) })
      })
    })
  }
}
