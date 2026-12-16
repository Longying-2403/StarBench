// The worktrees of a repository, as the app makes them, merges them and takes them away
// (shared/worktree.ts says what one is). Everything here runs git through main/git.ts and is
// held to what stands there: only where the person allowed it and the `.git` folder is one that
// git may be run with, with no hooks, and with none of the programs a repository's own settings
// name. That is looked at before every command, so any of them can be refused, also in the middle
// of a piece of work. Each piece of work is left so that nothing is lost then, and it can be
// begun again.
//
// Three things hold throughout:
//
//   - The main folder, the one the person works in, is only ever moved forward to a commit of a
//     worktree's (`merge --ff-only`). Where both have new commits, the main folder's are merged
//     into the worktree first, so a clash shows up there and is solved there. The main folder is
//     never left in the middle of a merge. Nor is git stopped once it has begun to move it, which
//     would leave files half written there: a stop is heard until then (`RunOptions.toTheEnd`).
//     Nor is the app to quit in the middle of the work here: git would end half way, or go on and
//     finish with nothing written down of it. So the app waits for the work here that has begun
//     before it quits, for as long as it gives that, and begins none meanwhile (git-work.ts).
//   - Before anything is written into the main folder, it is looked at: a file there that is
//     changed and not committed, and that the merge would write, stops the merge with the names
//     of such files, and nothing is changed. So does anything that lies where the merge would put
//     a new file, a file git ignores among it: git writes over those without a word unless it is
//     told not to, and it is told (`--no-overwrite-ignore`). So does what git takes away all the
//     same: the folder of a module, and links.
//   - Git cannot delete or write a file that another program has open. Where it only could not
//     delete one, it warns, leaves the file, and ends as if all was done. Where it could not write
//     one, it ends badly, after it has deleted and written others. So the files that a merge into
//     the main folder touches, and those that taking one back touches, are looked at once more
//     after git was asked, whatever it ended with, and those that are not as they should be are
//     told with the outcome (`seenAfter`). Nothing is done to them. The look hears no stop, and
//     where it fails that is told as well: it changes nothing of what git did.
//
// In a worktree, a stop is heard only until git has begun to write there. A commit, an update
// from the main folder and the settling of a file are each carried to their end from the first
// command that writes: a stop keeps that one from being started and does not end it
// (`RunOptions.toTheEnd`), and what follows it in the same step is given no stop to hear. Git
// that is ended in the middle leaves its lock on the index, or files half written, and the next
// commit or update fails on that; and a step that git had just finished would be told as stopped.
// Each command still ends with the time that it is given. A merge into the main folder is three
// such steps: a stop is heard between them, and what was done in the worktree by then is told
// with it (`MergeStopped`).
//
// A worktree is one as long as its folder holds the `.git` file that names its repository. A
// folder without it is what was left of one (git takes a worktree away and leaves a link to
// another folder standing, a junction to `node_modules` for one): git is never run in it, where
// it would find the main folder instead and answer for that.
//
// Git is never told to take away a worktree whose folder is there. Some versions of it delete what
// a junction in there leads to. The app deletes the folder itself (delete-folder.ts), once it has
// looked whether anything would be lost, as git does. Then git only has to forget the worktree.
//
// What lies behind a link in the repository, `.starbench`, the folder in it or the worktree's own,
// is nothing of the app's (`linkAmong` in git.ts): no worktree is made there, none is taken for
// one, and nothing is deleted there, whatever the person says to throwing work away. Nor is
// anything looked at in a repository whose own folder leads somewhere else than where the person
// said yes to it, which is asked before everything else (`WorktreesOptions.whereIs`).
//
// Nothing in this file depends on Electron.

import { isUtf8 } from 'node:buffer'
import { lstatSync, readdirSync } from 'node:fs'
import type { Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { folderKey } from '../shared/folders.ts'
import { ui } from '../shared/ui-text.ts'
import { EXCLUDE_LINE, HISTORY_COMMITS, HISTORY_FILES, LEFT_COUNTED, LINKED_FOLDER, branchOf, hasUnmerged, isWorktreeName, readNameStatus, readRenames, readStatus, readWorktreeList, worktreeFolder, worktreesFolder } from '../shared/worktree.ts'
import type { UndoSeen, Unlooked } from '../shared/worktree.ts'
import type { ChangedFile, ClashHistory, Elsewhere, GoneFolder, Kept, KnownWorktree, MergeOutcome, MergeSide, RemoveOutcome, Renamed, ResolveOutcome, TreeUser, Unchecked, UndoOutcome, UpdateOutcome, WorktreeInfo, WorktreeState } from '../shared/worktree.ts'
import { Replaced, deleteFolder, printOf } from './delete-folder.ts'
import { Explained, GitFailed, GitUnfiltered, foldersTo, isWorktreeOf, lineTold, linkAmong, placeIn, recordOf, recordsAt, saidToPerson, tookTooLong, unreadable, wasHeld } from './git.ts'
import type { Git, GitAt, GitResult, Link, RunOptions } from './git.ts'
import { addFolders, leadsOut, readByWindows } from './git-folder.ts'
import { GitWork } from './git-work.ts'
import { missedFiles } from './missed-files.ts'
import { asWritten, foundBy, isHiddenLink, isHiddenLinkSync, isOwnFolder, isOwnFolderSync, linksOnce, realPlace, samePlace, untold, wholeNames } from './real-path.ts'
import type { LinksTold } from './real-path.ts'

/** For what writes a whole checkout or goes through many files. */
const LONG_MS = 10 * 60_000

/**
 * What a merge into the main folder did in the worktree on its way there: the `commit` that was
 * made of what was changed, with the number of its `files` (null and 0 where nothing was changed),
 * and `updated`, the commit by which the commits of the main folder were merged into the worktree
 * (null where that was not done, as it is not needed where the main folder has no commits of its own).
 */
export interface StepsDone {
  commit: string | null
  files: number
  updated: string | null
}

/** What git.ts says of a stop, and git-work.ts of work that is asked for once the app is about to quit. */
const STOPPED = 'Cancelled.'

/** Whether `err` tells of a stop: one that kept git from being started, or that ended a command which was not to run to its end. */
const isStop = (err: unknown): boolean => err instanceof Error && err.message === STOPPED

/**
 * A merge into the main folder that a stop ended between its steps, once one of them was done in
 * the worktree (`StepsDone`). The main folder was not touched, and what was done stands: asked for
 * again, the merge goes on from there. Its message is that of every stop, which is what it is to
 * whoever asks no further.
 */
export class MergeStopped extends Error implements StepsDone {
  commit: string | null
  files: number
  updated: string | null

  constructor(done: StepsDone) {
    super(STOPPED)
    this.name = 'MergeStopped'
    this.commit = done.commit
    this.files = done.files
    this.updated = done.updated
  }
}

/** As much of the first line of a commit as is told of it. */
const HISTORY_LINE = 120
/** As many files of an open merge as git is asked about at the same time. */
const HISTORY_AT_ONCE = 6
/** As much as is told of where a link leads. */
const LINK_TARGET = 200

/** A commit's short name and first line, as they are told: whoever wrote the commit wrote the line. */
const titleTold = (line: string): string => lineTold(line, HISTORY_LINE)

/** Where a link leads, as it is told: a repository can write there what it likes, and as much of it. */
const targetTold = (to: string): string => (to.length > LINK_TARGET ? `${lineTold(to, LINK_TARGET)}…` : lineTold(to, LINK_TARGET))

/**
 * What a model is told of a worktree that is one no more, wherever it is told: by the tools
 * (main/worktree-tools.ts), and here where a commit is asked for. It is said which of the two it
 * is (`GoneFolder`), and what that means for the work: told only that the folder was gone or no
 * worktree, a model said that the files it had written were lost, while they were all there.
 */
export function goneText(folder: GoneFolder): string {
  return folder === 'missing'
    ? 'The folder of this worktree is no longer there: it was deleted, or moved away, and what was changed in it and not committed went with it.'
    : 'The folder of this worktree is still there, and so are the files in it (the file tools still reach them), but it is no worktree any more: the .git file that git wrote into it is gone, or names no worktree of this repository. Git is not run in such a folder, so nothing in it can be committed, brought in or merged.'
}

/** What lists of changed files are asked for with, so that nothing but git itself works on them. */
const PLAIN = ['--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all']
const STATUS = ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=all']
/** What lists all that differs between two commits, with what each has of it, modules among it. */
const COMPARED = ['diff', '--raw', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--ignore-submodules=none']

/** In what `COMPARED` lists, what is before the path of a module that differs. */
const MODULE_MOVED = /^:(?:160000 \d{6}|\d{6} 160000) /

/** What git writes for the kind of a module, another repository in this one, for that of a symbolic link, and for that of nothing. */
const MODULE = '160000'
const LINK = '120000'
const NOTHING = '000000'

/**
 * In a list of what git knows (`ls-files -v -s`), what begins an entry that git was told not to
 * look at, what begins one that it was told to take for unchanged and not to skip, and the path in
 * any of them.
 */
const MARKED = /^[a-zS] /
const UNCHANGED = /^[a-rt-z] /
const pathIn = (entry: string): string => entry.slice(entry.indexOf('\t') + 1)

/** A file that git was told not to look at. */
interface Unseen {
  name: string
  /** What git keeps of it. */
  id: string
  /** It is in the place of a module, or of a folder above one. Git does not have to be told not to look there. */
  module: boolean
}

/** The folder that a path with `/` in it lies in: empty at the top. */
const aboveOf = (name: string): string => name.slice(0, Math.max(name.lastIndexOf('/'), 0))

/** What lies at a path in a folder: `something` is none of the others, a link for one. */
type Lying = 'nothing' | 'folder' | 'file' | 'something' | 'unknown'

/**
 * Tells what lies at a path in `folder`. It goes by no link, which can lead to another computer:
 * what is behind one does not lie in the folder. Each folder on the way is looked at once, so that
 * many paths are told quickly. Of a name that may be another one than it is told as, it is unknown.
 */
function lyingIn(folder: string): (name: string) => Lying {
  const folders = new Map<string, Lying>([['', 'folder']])
  const linksIn = linksOnce()
  const look = (name: string): Lying => {
    const at = path.join(folder, ...name.split('/'))
    try {
      const stat = lstatSync(at, { throwIfNoEntry: false })
      if (!stat) return isHiddenLinkSync(at) ? 'something' : 'nothing'
      if (stat.isDirectory()) return isOwnFolderSync(at, stat, linksIn) ? 'folder' : 'something'
      return stat.isFile() ? 'file' : 'something'
    } catch {
      return 'unknown'
    }
  }
  const lying = (name: string): Lying => {
    const above = aboveOf(name)
    const way = folders.get(above) ?? lying(above)
    folders.set(above, way)
    if (way === 'unknown') return way
    return way === 'folder' ? look(name) : 'nothing'
  }
  return (name) => (leadsOut(name) || untold(name) ? 'unknown' : lying(name))
}

/**
 * The paths above some files that git tells of in `folder` by which it can look into something else
 * than the folder that it had found, on Windows. So the files may not be there:
 *
 *   - The name ends with a dot or a blank. Windows takes one or all of them off (missed-files.ts),
 *     and looks into what is called so without them. Where it does not, git finds the files, and
 *     still adds none whose path has such a name in it: it would fail.
 *   - Half a character in a name is read as the mark for what cannot be read. Git goes by that
 *     name, and a link beside the folder can be called so.
 */
async function misread(folder: string, files: readonly ChangedFile[]): Promise<string[]> {
  if (process.platform !== 'win32') return []
  const asked = new Set<string>()
  const found: string[] = []
  for (const file of files) {
    for (let name = aboveOf(file.path); name && !asked.has(name); name = aboveOf(name)) {
      asked.add(name)
      const at = path.join(folder, ...name.split('/'))
      if (/[. ]$/.test(name)) found.push(name)
      if (!untold(path.basename(at)) || !(await fs.lstat(at).catch(() => null))?.isSymbolicLink()) continue
      const beside = await fs.readdir(path.dirname(at)).catch(() => null)
      if (!beside || beside.filter((one) => foundBy(one) === foundBy(path.basename(at))).length > 1) found.push(name)
    }
  }
  return found
}

/** The first path on the way to `name` at which no folder lies, or `name` itself where there is none. */
function reachedOn(name: string, lying: (name: string) => Lying): string {
  let end = name.indexOf('/')
  while (end > 0 && lying(name.slice(0, end)) === 'folder') end = name.indexOf('/', end + 1)
  return end > 0 ? name.slice(0, end) : name
}

/**
 * A path where git brings something, takes something away, or changes a module, as it goes from
 * one commit to another, and the kinds of what it keeps there before and after.
 */
interface Moved {
  name: string
  was: string
  is: string
}

/**
 * What git does to the files of the main folder as it goes from one commit to another, by their
 * paths (`touchedBy`): forward for a merge, and back to take one back.
 */
interface Touched {
  /** Every file that differs between the two commits. */
  all: Set<string>
  /** Those that the commit gone to does not have: git deletes them on the way. */
  goes: string[]
  /**
   * The files among them that the commit gone to has, and the folders above these, in small
   * letters: what lies at such a place once git is there, to a system that takes names for one
   * whatever their case, and where a folder comes in the place of a file.
   */
  stays: Set<string>
}

/** A path that differs between two commits, where nobody can tell all the folders that git goes by way of to it. */
interface Odd extends Moved {
  /** The way to it can lead out of the folder, or to what git keeps there (`readByWindows`). */
  out: boolean
}

const notThere = (err: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '')
/**
 * What a look at a folder tells of it, and null where nothing is there. What cannot be looked at is
 * not gone: a worktree would be said to be deleted, and still be there. So that is thrown.
 */
const unlessGone = (folder: string, look: Promise<Stats>): Promise<Stats | null> =>
  look.catch((err: unknown) => {
    if (notThere(err)) return null
    throw unreadable(folder)
  })
/** Whether anything is at a path, a link that leads nowhere among it. */
const lies = (target: string): Promise<boolean> => fs.lstat(target).then(() => true, () => isHiddenLink(target))

/** Where a path really lies, links followed, as far as anything is there: the rest of it is kept as it is written. */
async function reallyAt(target: string): Promise<string> {
  const real = await fs.realpath(target).catch(() => null)
  if (real !== null) return real
  const parent = path.dirname(target)
  return parent === target ? target : path.join(await reallyAt(parent), path.basename(target))
}

/**
 * How many files a folder holds, itself and the folders in it, as far as `LEFT_COUNTED`. A link
 * to another folder is not gone into and is no file: what lies behind it is not the folder's.
 * Whatever cannot be looked at counts as a file: where there is none, the folder goes unasked.
 */
async function filesIn(folder: string, counted = 0): Promise<number> {
  const entries = await fs.readdir(folder, { withFileTypes: true }).catch((err: unknown) => (notThere(err) ? [] : null))
  if (!entries) return counted + 1
  let files = counted
  /** The names that may be others than they are told as, and were gone into: several can be told as the same one. */
  const gone = new Set<string>()
  for (const entry of entries) {
    if (files >= LEFT_COUNTED) break
    const full = path.join(folder, entry.name)
    const named = !untold(entry.name)
    // Windows lists more than links as links (a file kept in the cloud, for one): the file itself
    // says which it is. A name that may be another one than it is told as is looked at too, as it
    // is what the folder is gone into by.
    const asked = entry.isSymbolicLink() || !named
    // There are links that Node does not know (real-path.ts).
    let isLink = false
    const stat = asked
      ? await fs.lstat(full).catch(async (err: unknown) => {
          isLink = notThere(err) && (await isHiddenLink(full))
          return null
        })
      : null
    const kind = asked ? stat : entry
    if (stat) isLink = stat.isSymbolicLink() || (stat.isDirectory() && !(await isOwnFolder(full, stat)))
    // A link by that name is not the entry, where that is no link: it is there, and is not gone into.
    if (isLink && (named || entry.isSymbolicLink())) continue
    if (named && kind?.isDirectory()) {
      files = await filesIn(full, files)
    } else if (kind?.isDirectory() && !gone.has(entry.name)) {
      gone.add(entry.name)
      // That folder can be another than the entry, and empty where the entry is not.
      files = Math.max(await filesIn(full, files), files + 1)
    } else {
      files++
    }
  }
  return files
}

/** As much as is read of the file that git puts branches together in (`packed-refs`), to tell whether one is in it. */
const PACKED_BYTES = 16 * 1024 * 1024

/**
 * What the app reads itself of the git branch that the main folder of a repository is on, once
 * git found no commit there. Git takes a file that it cannot open for one that is not there, and
 * so says of a branch that another program holds what it says of one without a commit.
 *
 *   - `none`: the main folder is on a branch that is nowhere, neither in a file of its own nor in
 *     the one that git puts branches together in. Nothing was committed there yet.
 *   - `held`: a file that tells of it is there, and this could not open it either, as another
 *     program has it open (EBUSY).
 *   - `untold`: anything else, so that it cannot be told here which of the two it is: the branch is
 *     there and can be read by now; git keeps the branches in a table (`REF_TABLE`), which is not
 *     read here; a file cannot be opened for another reason; the main folder is on no branch; or
 *     something there has a name or a place that nothing is read by.
 *
 * Only small files in `.git` are read for it, each asked what it is first, and no link is gone
 * by, `.git` itself among them. The name of the branch is the name of its file: it is read as git
 * writes it (UTF-8), and where it is not written so, nothing is told from it.
 */
async function branchRead(repo: string): Promise<'none' | 'held' | 'untold'> {
  let held = false
  /** What a file in `.git` holds: null where there is none. Throws where that cannot be told. */
  const bytesOf = async (git: string, names: readonly string[]): Promise<Buffer | null> => {
    const full = path.join(git, ...names)
    if (!asWritten(full) || !wholeNames(names)) throw new Error('a name')
    if (await linkAmong([git, ...names.map((_name, depth) => path.join(git, ...names.slice(0, depth + 1)))])) throw new Error('a link')
    const stat = await fs.lstat(full).catch((err: unknown) => {
      if (notThere(err)) return null
      throw err
    })
    if (stat === null) return null
    if (!stat.isFile() || stat.size > PACKED_BYTES) throw new Error('no file to read')
    return fs.readFile(full).catch((err: unknown) => {
      held = (err as NodeJS.ErrnoException).code === 'EBUSY'
      throw err
    })
  }
  try {
    const git = path.join(await fs.realpath(repo), '.git')
    if ((await linkAmong([git])) || (await lies(path.join(git, REF_TABLE)))) return 'untold'
    const head = await bytesOf(git, ['HEAD'])
    const ref = head === null ? undefined : /^ref: (refs\/heads\/\S+)\s*$/.exec(new TextDecoder('utf-8', { fatal: true }).decode(head))?.[1]
    const names = ref?.split('/') ?? []
    if (!ref || !names.every((name) => /^[^.\\:][^\\:]*$/.test(name))) return 'untold'
    if ((await bytesOf(git, names)) !== null) return 'untold'
    const packed = await bytesOf(git, ['packed-refs'])
    return packed !== null && packed.toString('utf8').split(/\r?\n/).some((line) => line.endsWith(` ${ref}`)) ? 'untold' : 'none'
  } catch {
    return held ? 'held' : 'untold'
  }
}

/**
 * Why a repository has no commit that a worktree could start from, told from how git ended when
 * it was asked for one. Asked quietly, it says nothing and ends with 1 where there is none yet;
 * anything else is a failure of its own. (A repository git does not trust never gets this far:
 * main/git.ts says that of every command.)
 *
 * Git ends that way as well where it could not open the file of the branch. So "no commit yet" is
 * said only where the app reads for itself that there is no such branch (`branchRead`), and
 * "cannot be read right now" only where the app could not open a file either. Where neither can
 * be told, both are named. No worktree is made in any of the three.
 */
async function noCommit(repo: string, asked: GitResult): Promise<Error> {
  if (asked.code !== 1 || asked.stderr.trim()) return new GitFailed(['rev-parse'], asked)
  const read = await branchRead(repo)
  if (read === 'none') return new Explained('This repository has no commit yet, and a worktree starts from one. Commit something first.', ui('这个仓库还没有任何提交，而 worktree 要从一个提交出发。先在仓库里提交一次，再试。'))
  if (read === 'held') {
    return new Explained(
      'The git branch that the main folder is on cannot be read right now: another program has a file in the .git folder of this repository open. No worktree was made. Try again in a moment.',
      ui('暂时读不到主文件夹所在的 git 分支，所以没有建 worktree：有别的程序正开着仓库 .git 文件夹里的文件。稍后再试一次。')
    )
  }
  return new Explained(
    'Git found no commit in this repository that a worktree could start from. Either nothing was committed there yet, or git could not read the git branch that the main folder is on: another program can have its file open just now. Commit something first where there is no commit yet, and try again in a moment otherwise.',
    ui('git 在这个仓库里没有找到提交，而 worktree 要从一个提交出发。可能是仓库还没有任何提交，也可能是主文件夹所在的 git 分支暂时读不到，比如有别的程序正开着它的文件。还没有提交的话，先在仓库里提交一次；不是的话，稍后再试一次。')
  )
}

/** A lock of the person's on a worktree (`git worktree lock`): what they wrote, empty where they wrote nothing, and the path git knows it by. */
interface Lock {
  reason: string
  path: string
}

/** Whether there is anything in a folder. There can be in one that cannot be read. */
function holdsAny(folder: string): boolean {
  try {
    return readdirSync(folder).length > 0
  } catch {
    return true
  }
}

/** What a worktree that is to be taken away is found to be, before git is asked anything of it. */
interface Found {
  /** How it is one no more, and null where it is one. */
  gone: GoneFolder | null
  /** What git keeps of the worktree that its folder says it is (`recordOf`). Null where it says none. */
  record: string | null
  /** The paths that git can know it by. */
  paths: readonly string[]
}

/** What can keep a worktree from being taken away besides what its state tells. */
interface Held {
  unseen: readonly Unseen[]
  modules: boolean
  /** Git keeps its refs in a table (`keepsRefTable`): the commits that those of its own name are not counted. */
  uncounted: boolean
  /** Files that git does not find, and folders that cannot be read (`missedFiles`). */
  missed: readonly string[]
  /** Tells what the person wrote as they locked it, or null where they did not, or throws where nobody can tell. */
  lock: () => string | null
}

/** What is asked of a worktree last of all, before it is taken away. */
interface LastLook {
  /** Done right before. */
  before: () => Promise<void>
  /** All of it may go. The person said so. */
  discard: boolean
  /** What git does not find (`missedFiles`), and then also what it only tells of now. */
  missed: readonly string[]
  /** The commit that its git branch was at as its commits were counted. Null where none was found. */
  tip: string | null
  /** Those that it was at itself then, and that were counted as well (`ownCommits`). Null where they were not. */
  own: readonly string[] | null
}

/**
 * Where a commit can be that stays once a worktree is gone, as it is asked for in the main folder:
 * in what that is at, and in any ref. By `--all`, git would look at what each worktree is at as well.
 */
const ANYWHERE = ['HEAD', '--glob=refs/*']

/** What comes before a path that git is to leave out, as it stands there. */
const LEFT_OUT = ':(top,exclude,literal)'

/** What comes before a path that git is to take as it stands there. */
const AS_NAMED = ':(top,literal)'

/** A name as git wrote it, to be compared with others byte for byte: one character for each byte. */
const bytesOf = (bytes: Buffer): string => bytes.toString('latin1')

/** What git says where something that it is named as it adds files lies in a folder that it ignores. Other warnings can come before it. */
const PASSED_OVER = /^The following paths are ignored by one of your \.gitignore files:\r?$/m

/** The longest path of a file that Windows takes unless it is told that it can be longer. */
const MAX_PATH = 259

/** The folders that git says it could not open, as it looked for what has changed. It can give any reason. An empty path is one that cannot be told. */
const notOpened = (said: string): string[] =>
  said
    .split(/\r?\n/)
    .filter((line) => line.includes('could not open directory'))
    .map((line) => (/could not open directory '(.*)'/.exec(line)?.[1] ?? '').replace(/\/+$/, ''))

/** How often something is asked of git in all that can be different in a moment, and how long is waited in between. */
const LOOKS = 4
const LOOK_AGAIN_MS = 50

/**
 * The files called `.gitignore` in a folder that git says it could not read, as it looked for what
 * has changed there. It goes on without them, and ignores what they take back (`!name`) of the
 * rules above them. It says the same of a link and of a folder, which it never reads, and wherever
 * the path is too long for it (`deep`), be there such a file or not. Only what can be one counts.
 * That is so for any other path that nothing is found by: what git wrote may be read as another one.
 */
async function rulesNotRead(folder: string, said: string): Promise<{ held: string[]; deep: string[] }> {
  const rules = { held: new Set<string>(), deep: new Set<string>() }
  for (const line of said.split(/\r?\n/)) {
    const [, name, why] = /unable to access '((?:.*\/)?\.gitignore)'(.*)/.exec(line) ?? []
    if (name === undefined) continue
    const at = path.join(folder, name)
    const isDeep = /too long/i.test(why) || (process.platform === 'win32' && at.length > MAX_PATH)
    const counts = await fs.lstat(at).then((stat) => stat.isFile(), (err: unknown) => !isDeep || !notThere(err))
    if (counts) rules[isDeep ? 'deep' : 'held'].add(name)
  }
  return { held: [...rules.held], deep: [...rules.deep] }
}

/**
 * Has git look for what has changed in a folder (`look`), and again for as long as another program
 * holds rules for what to ignore (`rulesNotRead`): few do so for more than a moment.
 */
async function lookByRules(folder: string, look: () => Promise<GitResult>): Promise<{ listed: GitResult; held: string[]; deep: string[] }> {
  for (let looks = 1; ; looks++) {
    const listed = await look()
    const rules = await rulesNotRead(folder, listed.stderr)
    if (rules.held.length === 0 || looks === LOOKS) return { listed, ...rules }
    await delay(LOOK_AGAIN_MS)
  }
}

/** Where git keeps which commit it put changes into as it began a merge or a rebase with `--autostash`. Until that ends, nothing else names it. */
const PUT_ASIDE = ['MERGE_AUTOSTASH', 'rebase-merge/autostash', 'rebase-apply/autostash']

/** What a small file says that git keeps of a worktree. Null where there is none. Throws where it cannot be told. */
async function saidIn(file: string): Promise<string | null> {
  try {
    // Asked before it is opened: a pipe would be waited for.
    if ((await fs.lstat(file)).isFile()) return (await fs.readFile(file, 'latin1')).trim()
  } catch (err) {
    if (notThere(err)) return null
  }
  throw unreadable(file)
}

/** Whether this names a commit, as git writes it into a file. */
const isCommit = (said: string): boolean => /^[0-9a-f]{40,64}$/.test(said)

/** The commit that such a file names. Null where there is no file. */
async function putAside(file: string): Promise<string | null> {
  const said = await saidIn(file)
  if (said !== null && !isCommit(said)) throw unreadable(file)
  return said
}

/**
 * Where a worktree keeps refs of its own, in what git keeps of it (its record). They are not among
 * the refs of the repository (`ANYWHERE`), and go with the worktree.
 */
const OWN_REFS = ['refs/worktree', 'refs/bisect', 'refs/rewritten']
/**
 * Where git keeps, until a rebase ends, the commit the worktree was at as it began. Counted
 * always: one that a branch has counts for nothing.
 */
const BEGAN_AT = ['rebase-merge/orig-head', 'rebase-apply/orig-head']
/** Where git keeps refs in a table (`reftable`) and not in files, so that those of the worktree alone cannot be read here. */
const REF_TABLE = 'reftable'

/**
 * The commits that the refs in a folder of refs name, however deep they lie. A ref that names
 * another one (`ref: …`) adds none: that one is the repository's, or lies here as well. A lock
 * (`….lock`) is a ref that git is writing: a whole commit in it counts too. What cannot be told
 * throws: a ref that another program holds, one that is half written, a link, or a name that Node
 * could not read as it is. One that is listed and gone just then was deleted by git.
 */
async function refsUnder(folder: string): Promise<string[]> {
  let names: string[]
  try {
    // Every kind of link, those that Node tells as a folder as well.
    if (await linkAmong([folder])) throw unreadable(folder)
    if (!(await fs.lstat(folder)).isDirectory()) throw unreadable(folder)
    names = await fs.readdir(folder)
  } catch (err) {
    if (notThere(err)) return []
    throw err instanceof Explained ? err : unreadable(folder)
  }
  const ids: string[] = []
  for (const name of names) {
    const at = path.join(folder, name)
    // What Node cannot read as text it tells with U+FFFD: by such a name, another file, or none, would be opened.
    if (name.includes(String.fromCharCode(0xfffd))) throw unreadable(at)
    const stat = await fs.lstat(at).catch((err: unknown) => (notThere(err) ? null : Promise.reject(unreadable(at))))
    if (stat === null) continue
    if (stat.isDirectory()) {
      ids.push(...(await refsUnder(at)))
      continue
    }
    if (!stat.isFile()) throw unreadable(at)
    const said = await saidIn(at)
    if (said === null) continue
    if (isCommit(said)) ids.push(said)
    else if (!/^ref:\s*refs\/\S+$/.test(said)) throw unreadable(at)
  }
  return ids
}

/**
 * The commits that a rebase or a bisect of a worktree began at, by its record. They go with the
 * worktree. Throws where one cannot be told.
 */
async function beganAt(record: string): Promise<string[]> {
  const ids: string[] = []
  for (const name of BEGAN_AT) {
    const id = await putAside(path.join(record, ...name.split('/')))
    if (id !== null) ids.push(id)
  }
  // What a bisect began at: a commit where that was at no branch, and the name of a branch otherwise, which keeps it.
  const bisected = await saidIn(path.join(record, 'BISECT_START'))
  if (bisected !== null && isCommit(bisected)) ids.push(bisected)
  return ids
}

/** What the refs of a worktree alone name (`OWN_REFS`), by its record: commits, or anything else. Throws where one cannot be told. */
async function ownRefs(record: string): Promise<string[]> {
  // The folder of all of them as well: one that leads elsewhere would be gone through to every one.
  const refs = path.join(record, 'refs')
  if (await linkAmong([refs]).catch(() => true)) throw unreadable(refs)
  const ids: string[] = []
  for (const name of OWN_REFS) ids.push(...(await refsUnder(path.join(record, ...name.split('/')))))
  return ids
}

/**
 * The commit that what a ref of a worktree names comes to: a tag is gone through. Null for a tree
 * or a blob, or a tag of one, which keeps no commit. Throws where it cannot be read at all.
 */
async function commitNamed(main: GitAt, repo: string, id: string, signal?: AbortSignal): Promise<string | null> {
  const found = await main.run(['rev-parse', '--verify', '--quiet', `${id}^{commit}`], { signal })
  if (found.code === 0) return found.stdout.trim()
  const kept = await Promise.all(['tree', 'blob'].map((kind) => main.run(['rev-parse', '--verify', '--quiet', `${id}^{${kind}}`], { signal })))
  if (kept.some((one) => one.code === 0)) return null
  throw unreadable(path.join(repo, '.git', 'objects'))
}

/**
 * Whether git keeps the refs of a worktree in a table (`REF_TABLE`), by its record. Those that are
 * its alone cannot be counted then: it is asked about before it goes, as one with work of its own.
 * Where that cannot be looked at, it may be so.
 */
const keepsRefTable = (record: string): Promise<boolean> => fs.lstat(path.join(record, REF_TABLE)).then(() => true, (err: unknown) => !notThere(err))

/**
 * The commit that a worktree is at on no git branch, by what git keeps of it (its record). Null
 * where it is on a branch, be that one that git cannot read. Empty where it is not told here: git
 * can keep that in a table, with the branches, and writes one here then that cannot be. Throws
 * where it cannot be read.
 */
async function headIn(record: string): Promise<string | null> {
  const said = (await saidIn(path.join(record, 'HEAD'))) ?? ''
  if (isCommit(said)) return said
  return /^ref:\s*refs\/heads\/(?!\.invalid$)./.test(said) ? null : ''
}

/**
 * Whether there may be repositories of modules in what git keeps of a worktree (its record), with
 * all that was committed there. Git makes them in there as modules are checked out in the worktree.
 */
const keepsModules = (record: string): Promise<boolean> => fs.lstat(path.join(record, 'modules')).then(() => true, (err: unknown) => !notThere(err))

/**
 * The lock in what git keeps of a worktree, null where there is none: git goes by whether there is
 * such a file, and takes what is in it for what the person wrote.
 */
async function lockIn(record: string): Promise<string | null> {
  const file = path.join(record, 'locked')
  const text = await fs.readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
    if (notThere(err)) return null
    throw lockUnknown(`${file} could not be read (${err.code ?? err.message}).`)
  })
  return text === null ? null : text.trim()
}

/**
 * What keeps a worktree from being taken away as it is, unless the person says that it may go:
 * work the main folder does not have, be it in files that git was told not to look at
 * (`Worktrees.unseen`) or does not find (`missedFiles`), or in modules
 * (`Worktrees.holdsModules`), files in what was left of it that git knows nothing of (`left` of
 * them), or their own lock on it (`git worktree lock`, which is their word that it is to stay).
 * That one only counts where nothing would be lost. Null where nothing keeps it.
 */
function keptBy(state: WorktreeState, left: number, { unseen, modules, uncounted, missed, lock }: Held): Kept | null {
  // Told for what they are, files that git cannot tell from changes any more, with what its git branch has beside them.
  if (left > 0) return { kind: 'left', files: left, commits: state.ahead }
  if (hasUnmerged(state) || unseen.length > 0 || modules || uncounted || missed.length > 0) {
    const files = new Set([...state.files.map((file) => file.path), ...unseen.map(({ name }) => name), ...missed])
    return {
      kind: 'unmerged',
      files: files.size,
      commits: state.ahead,
      ...(unseen.length > 0 ? { unseen: unseen.length } : {}),
      ...(modules ? { modules } : {}),
      ...(uncounted ? { uncounted } : {}),
      ...(missed.length > 0 ? { missed: { files: new Set(missed).size, first: lineTold(missed[0], 200) } } : {})
    }
  }
  const reason = lock()
  return reason === null ? null : { kind: 'locked', reason }
}

/** What git said when it ended badly, the end of it where it said much. */
const saidBy = (result: GitResult): string => (result.stderr.trim() || result.stdout.trim()).slice(-1000)

/**
 * Git could not list the worktrees of a repository, so whether one is locked cannot be told: it
 * reads the lock of each, and one that another program holds open is enough. Nothing is deleted
 * then, which would leave half of a worktree.
 */
function lockUnknown(why: string, said = ''): Explained {
  return new Explained(
    `${why} Whether the worktree is locked could not be told, so nothing of it was deleted.`,
    ui('没能确认这个 worktree 有没有被锁住，所以还什么都没删。可能有别的程序正占用着仓库 .git 文件夹里的文件，稍后再试一次。{0}', said ? ui('\ngit 的原话：{0}', said) : '')
  )
}

/** Git would not take a lock away from the worktree it was named by. Nothing is deleted then. */
function notUnlocked(result: GitResult, named: string): Explained {
  const said = saidBy(result)
  return new Explained(
    `${new GitFailed(['worktree', 'unlock'], result).message} The worktree stays locked, and nothing of it was deleted.`,
    ui('没能解开这个 worktree 的锁，所以还什么都没删。稍后再试一次；如果还是不行，在仓库的文件夹里打开终端，运行下面这条命令解锁，再删除这个会话：\ngit worktree unlock "{0}"{1}', named, said ? ui('\ngit 的原话：{0}', said) : '')
  )
}

/**
 * The files, or folders, git names when it stops a merge rather than write over them or lose what
 * lies in them: the lines it sets in after saying so. None where it stopped for another reason.
 */
function keptFromMerge(said: string): string[] {
  const at = said.search(/would be overwritten by merge|would lose untracked files in them/)
  if (at < 0) return []
  return said
    .slice(at)
    .split(/\r?\n/)
    .filter((line) => line.startsWith('\t'))
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * A folder that could not be deleted because something in it is in use, or the app has no right
 * to, or it is another one by now, said so that the way out is plain. Null for any other failure.
 */
function notDeleted(err: unknown, folder: string): Error | null {
  if (err instanceof Replaced) {
    const at = lineTold(err.at, 400)
    return new Explained(
      `The folder of the worktree was not deleted any further: something else lies in the place of ${at} by now, and StarBench did not go into that. Some of the files may be gone already, and what was committed can still be got back from git. Look at what is there, and delete again.`,
      ui('worktree 的文件夹没有删完：删除的时候，{0} 换成了别的文件夹或链接，应用没有进去删。有些文件可能已经删掉了，提交过的内容还能从 git 找回。看一下那里现在是什么，再删除一次。', at)
    )
  }
  const { code, path: named } = err as NodeJS.ErrnoException
  if (!['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(code ?? '')) return null
  const at = lineTold(named ?? folder, 400)
  return new Explained(
    `The folder of the worktree could not be deleted: something in it is open in another program, a program is running there, or StarBench may not delete it (${at}). Some of the files may be gone already, and what was committed can still be got back from git. Close that program, or change the permissions, and delete again.`,
    ui('worktree 的文件夹没有删完：里面有文件被别的程序开着，有程序正在里面运行，或者应用没有权限（{0}）。有些文件可能已经删掉了，提交过的内容还能从 git 找回。关掉那个程序，或者改好权限，再删除一次。', at)
  )
}

/** The folder of a worktree is another one than the one that was looked at. Nothing of it was deleted. */
function otherFolder(folder: string): Explained {
  return new Explained(
    `Nothing was deleted: the folder of the worktree (${folder}) is another one by now than the one that was looked at. Look at what is there, and delete again.`,
    ui('还什么都没删：检查的时候，worktree 的文件夹（{0}）换成了另一个。看一下那里现在是什么，再删除一次。', folder)
  )
}

/** A repository that is not looked at (`Unchecked`). Said as it is at any point of a piece of work: not that nothing was done, only that nothing more is. */
function notLookedAt({ why, repo }: Pick<Unchecked, 'why' | 'repo'>): Explained {
  if (why === 'missing') {
    return new Explained(
      `The folder of the repository is not there: ${repo}. It was deleted, renamed or moved away, or it cannot be reached right now (a drive that is not connected, a computer that does not answer).`,
      ui('找不到这个仓库（{0}）。它可能被删掉、改了名字或者移走了，也可能是所在的磁盘或网络位置连不上。', repo)
    )
  }
  if (why === 'no-repo') {
    return new Explained(
      `The folder ${repo} is not the main folder of a git repository any more: its .git was deleted or moved away, or another folder lies there now. Git is not run there, where it could find another repository around that folder and act on that one.`,
      ui('这个仓库（{0}）已经不是原来的 git 仓库了：里面的 .git 被删掉或移走了，或者那里换成了别的文件夹。所以没有在那里运行 git，以免它找到外层的另一个仓库，动到那个仓库。', repo)
    )
  }
  return new Explained(
    `The folder of the repository (${repo}) does not lead where it did when the user said that models may read it: a link on the way to it was put there or changed. StarBench reads, changes and runs nothing there until the user has seen where it leads now and said yes. It asks them when they send their next message.`,
    ui('去这个仓库（{0}）的路上有链接，而你还没有信任它现在通向的位置（后来加上或改过的链接也算），所以应用不在那里读取、修改或运行任何东西。在这个会话里发一条消息，就会让你看到它的实际位置，再问你是否信任。', repo)
  )
}

/** A worktree is not made where a folder it would lie in is a link: it would lie where that leads. */
function notMadeThere({ at, to }: Link): Explained {
  return new Explained(
    `The worktree was not made: ${at} is a link${to ? ` to ${targetTold(to)}` : ''}, and the worktree would lie where it leads, not in the repository. Rename the link, or delete the link alone and nothing it leads to, and try again.`,
    ui('没有建这个 worktree：{0} 是一个链接{1}。照着建，worktree 会建到它指向的地方，而不是仓库里。把这个链接改名，或者只删链接本身、不要删它指向的内容，再试一次。', at, to ? ui('，指向 {0}', targetTold(to)) : '')
  )
}

/** Nor is it made where git still knows a worktree whose folder is gone: git would refuse that in English, with ways out that fit other cases as well. */
function stillKnown(at: string): Explained {
  return new Explained(
    `The worktree was not made: git still knows one at ${at}, whose folder is gone. Choose another name, or have git forget that one, in the folder of the repository (git worktree remove "${at}"), and try again.`,
    ui('没有建这个 worktree：git 还记着这个位置上以前的一个 worktree（{0}），它的文件夹已经不在了。换一个名字；如果确定不再需要以前那个，在仓库的文件夹里打开终端，运行下面这条命令让 git 忘掉它，再试一次：\ngit worktree remove "{1}"', at, at)
  )
}

/** Nor is it made where one of those folders would have to be and something else lies. */
function notAFolder(at: string): Explained {
  return new Explained(
    `The worktree was not made: ${at} is there already, and is no folder. Delete or rename it, and try again.`,
    ui('没有建这个 worktree：{0} 已经存在，但它不是文件夹。把它删掉或改名，再试一次。', at)
  )
}

/** Nor where git cannot be told to leave the folder of the app alone, as what tells it lies behind a link. */
function notToldByLink({ at, to }: Link): Explained {
  return new Explained(
    `The worktree was not made: ${at} is a link${to ? ` to ${targetTold(to)}` : ''}. The line ${EXCLUDE_LINE} has to be in .git/info/exclude, so that git leaves the folder of the worktrees alone. StarBench does not write by way of a link, as what it leads to can be of something else. Add that line to the file yourself, and try again.`,
    ui('没有建这个 worktree：{0} 是一个链接{1}。.git 里的 info/exclude 要有 {2} 这一行，git 才不会去管放 worktree 的文件夹。应用不会顺着链接去改文件，因为那边的文件可能是别处在用的。请你自己在那个文件里加上这一行，再试一次。', at, to ? ui('，指向 {0}', targetTold(to)) : '', EXCLUDE_LINE)
  )
}

/** What a commit in a worktree came to. `elsewhere`: nothing was committed, as the worktree does not stand where its state is counted. */
export interface Committed {
  commit: string | null
  files: number
  unfinished: string[]
  undecided: string[]
  elsewhere?: Elsewhere
}

/** Where a worktree stands: the git branch it is on, by its whole name, or null on none, and the commit it is at, or null at none. */
interface Place {
  branch: string | null
  commit: string | null
}

/** Where the main folder is (`Worktrees.standing`): the commit it is at, and the git branch it is on by its whole name, or `HEAD` on none. */
interface Standing {
  commit: string
  branch: string
}

/**
 * Whether a git branch told by its whole name is the one that was told by its short one
 * (`targetOf`): that leaves out `refs/heads/`, or only `refs/` where a tag has the same name.
 */
const isNamed = (branch: string, short: string): boolean => branch === `refs/heads/${short}` || branch === `refs/${short}`

/** Nor where the file has another name as well: one file, which is also the file of whoever has the other name. */
function notToldByNames(file: string): Explained {
  return new Explained(
    `The worktree was not made: ${file} has another name as well (a hard link). The line ${EXCLUDE_LINE} has to be in it, so that git leaves the folder of the worktrees alone. StarBench does not add to a file that has other names: it is one file under each of them, and may be used elsewhere under another. Add that line to the file yourself, and try again.`,
    ui('没有建这个 worktree：{0} 还有别的名字（硬链接）。它里面要有 {1} 这一行，git 才不会去管放 worktree 的文件夹。应用不会去改有别的名字的文件：改了它，别的名字下看到的也跟着变，那可能是别处在用的。请你自己在这个文件里加上这一行，再试一次。', file, EXCLUDE_LINE)
  )
}

/** Nor where the file that tells it cannot be read or written. */
function notToldIn(file: string): Explained {
  return new Explained(
    `The worktree was not made: the line ${EXCLUDE_LINE} has to be in ${file}, so that git leaves the folder of the worktrees alone, and StarBench could not read that file or add to it. It may be read-only, in use by another program, or no file. See to that, or add the line yourself, and try again.`,
    ui('没有建这个 worktree：{0} 里要有 {1} 这一行，git 才不会去管放 worktree 的文件夹，但应用没能读取或写入这个文件。它可能是只读的，正被别的程序使用，或者那里不是一个文件。处理好，或者自己加上这一行，再试一次。', file, EXCLUDE_LINE)
  )
}

/** A module is not settled here: git would act in it, by settings of its own that nobody has looked at. */
function moduleInConflict(file: string): Explained {
  const told = lineTold(file, 200)
  return new Explained(
    `Nothing was done: ${told} is a submodule, which is a repository of its own, with settings that StarBench does not look at. The user has to settle it by themselves, with git in a terminal.`,
    ui('这一步没有做：{0} 是子模块，也就是另一个仓库，应用不检查它自己的设置，也就不替你处理它的冲突。请你在终端里用 git 处理。', told)
  )
}

/**
 * A folder without an index, where git keeps what it knows of the files there. Told only where
 * nothing else keeps git from being run: the person is told to run it themselves. `merging`: a
 * merge is open there, and what git knew of its conflicts is gone with the index.
 */
function noIndex(folder: string, merging: boolean): Explained {
  const [open, openTold] = merging
    ? [
        ' A merge is open there as well. git reset ends it, but its conflict marks stay in the files, and StarBench does not find them any more. They have to be taken out before anything is committed, and the merge has to be done again after that.',
        ui('那里还有一次没完成的合并：git reset 会结束这次合并，但文件里的冲突标记还在，应用也不会再提醒。提交之前，先把这些标记处理掉，之后还要再合并一次。')
      ]
    : ['', '']
  return new Explained(
    `Nothing was done: ${folder} has no index, where git keeps what it knows of the files there. Without it, a file that is committed, and that git is told to ignore as well, would be deleted with the next commit. The user can open a terminal in that folder and run git reset, which makes a new index and changes no file, and then try again. What was staged has to be staged again. And any file that they marked with git update-index --assume-unchanged or --skip-worktree has to be marked again before anything is committed, or its changes are committed as well.${open}`,
    ui('这一步没有做：{0} 没有索引，也就是 git 记录那里有哪些文件的地方。这时如果提交，已经提交过、又被 git 忽略的文件会被当成删除。在那个文件夹里打开终端，运行 git reset，就会重新建一个索引，文件本身不会变，然后再试一次。已经暂存的内容要重新暂存。如果你用 git update-index --assume-unchanged 或 --skip-worktree 标记过文件，运行 git reset 之后、提交之前要重新标记，不然它们的改动也会被提交。{1}', folder, openTold)
  )
}

/** As many files as are named in a text, with a word for the others. */
const namedFew = (names: readonly string[], more: (count: number) => string): string =>
  `${names.slice(0, 5).map((name) => lineTold(name, 120)).join(', ')}${names.length > 5 ? more(names.length - 5) : ''}`

/** A merge is not begun where git would put files back that it was told to take for unchanged, as it does where the merge fails. */
function couldBeUndone(names: readonly string[]): Explained {
  return new Explained(
    `Nothing was merged. Git was told not to look for changes in these files (--assume-unchanged, or core.ignoreStat as they were checked out), and they were changed, or may have been: ${namedFew(names, (count) => ` and ${count} more`)}. If the merge fails, git puts them back to how they were committed, and the changes are lost. For changes that are to be committed, the user can take the mark off first (git update-index --no-assume-unchanged FILE), and they are committed then. Other changes can be kept in another place, and the files put back to how they were committed. Then try again.`,
    ui('没有并入主文件夹的提交。这些文件标记成了不让 git 检查改动（assume-unchanged，或者检出时设了 core.ignoreStat），它们改过，或者查不出有没有改过：{0}。如果合并失败，git 会把它们恢复成提交里的内容，改动就没了。想提交的，先取消标记（git update-index --no-assume-unchanged 文件名），再提交。不想提交的，先另外保存一份，再把文件恢复成提交里的内容。然后再试一次。', namedFew(names, (count) => ui(' 等，另外还有 {0} 个', count)))
  )
}

/**
 * A merge is not begun where what is in no commit lies at a place in the worktree that it needs. Git
 * would write over it, or take it away, where it ignores it.
 */
function wouldBeLost(names: readonly string[]): Explained {
  return new Explained(
    `Nothing was merged. The merge needs these places in the worktree, where something lies that was never committed to this repository, or where it cannot be told what lies there: ${namedFew(names, (count) => ` and ${count} more`)}. One that ends with / is a whole folder. Mostly, that is something git ignores, such as a file with settings for this computer. It can be the folder of a submodule as well. Git would write over it or delete it without asking. And where a link is in the way, git can write to the folder it leads to, or delete all that is in there. Move what lies there away or give it another name, and try again.`,
    ui('没有并入主文件夹的提交。合并要用到 worktree 里的这些位置，但那里已经有没提交到这个仓库的内容，或者看不出是什么：{0}。末尾带 / 的是整个文件夹。它们大多是被 git 忽略的内容，例如只在这台电脑上用的配置，也可能是子模块的文件夹。合并的话，git 会直接覆盖或删掉它们，不会提示。如果挡着的是链接，git 还可能在它指向的文件夹里写入文件，甚至清空那个文件夹。先把它们移走或改名，再试一次。', namedFew(names, (count) => ui(' 等，另外还有 {0} 个', count)))
  )
}

/**
 * Nothing is committed where rules for what to ignore could not be read as the changes were staged,
 * and what git took in then could not all be taken out of the index again (`unstageUntold`).
 */
function stagedUnasked(rules: string): Explained {
  return new Explained(
    `Not committed: ${rules} could not be read while the changes were being staged, so files that git should ignore may have been staged as well, and they could not all be taken out of the index again. Look at what is staged (git status) before committing anything yourself.`,
    ui('没有提交：暂存改动时读不到 {0}，本该被 git 忽略的文件可能也被加进了暂存区，而且没能全部拿出来。自己提交之前，先用 git status 看看暂存区里有什么。', rules)
  )
}

/** `LINKED_FOLDER` for a model. */
export const LINKED =
  'Git can write to where such a link leads, and delete the link itself along with a file in it. Without the link, all other files that were committed in that folder count as deleted, and the next commit would delete them. So do not just move the link away. Put a real folder with the same files in its place, and'

/** Nor where a folder that it would bring something to, or take something from, is a link by now. */
function foldersAreLinks(names: readonly string[]): Explained {
  return new Explained(
    `Nothing was merged. The merge would bring files to these folders, or delete some in them, and they are links: ${namedFew(names, (count) => ` and ${count} more`)}. ${LINKED} try again.`,
    ui('没有并入主文件夹的提交。合并要在这些文件夹里新增或删除文件，但它们其实是链接：{0}。{1}再试一次。', namedFew(names, (count) => ui(' 等，另外还有 {0} 个', count)), ui(LINKED_FOLDER))
  )
}

/**
 * A side is not chosen for a file where something else lies in its place, or in that of a folder
 * above it. To put the file there, git takes that away with all that is in it. It goes into a
 * junction for that, as into any folder.
 */
function notAsItWas(file: string, at: string): Explained {
  const [told, other] = [lineTold(file, 200), lineTold(at, 200)]
  return new Explained(
    `Nothing was done: ${other} is not the file or the folder any more that it was. It is a link, or a file or a folder of that name, or it cannot be told what it is. To choose a side for ${told}, git can delete it with all that is in it. Where it is a link, git can delete all that is in the folder it leads to. Move it away or give it another name, and choose again.`,
    ui('这一步没有做：要给 {0} 选定保留哪一边，但 {1} 已经不是原来的文件或文件夹了。它可能是链接、同名的文件或文件夹，也可能看不出是什么。选定的话，git 可能会把它连同里面的内容一起删掉；如果它是链接，还可能清空它指向的文件夹。先把它移走或改名，再选一次。', told, other)
  )
}

/** Nor where the folder that the file is in is a link by now. */
function folderIsLink(file: string, at: string): Explained {
  const [told, folder] = [lineTold(file, 200), lineTold(at, 200)]
  return new Explained(
    `Nothing was done: ${told} is in the folder ${folder}, and that is a link. ${LINKED} choose again.`,
    ui('这一步没有做：{0} 在文件夹 {1} 里，而这个文件夹其实是链接。{2}再选一次。', told, folder, ui(LINKED_FOLDER))
  )
}

/** What a merge of two sides that both moved on would bring cannot be worked out. */
function tooOldToMerge(): Explained {
  return new Explained(
    'Nothing was merged. Before a merge, StarBench has git work out which files it would bring, so that nothing is lost that was never committed. This version of git is too old for that. Install a newer version of Git (2.38 or later), start StarBench again, and try again.',
    ui('没有并入主文件夹的提交。主文件夹和 worktree 都有新的提交，合并之前，应用要先让 git 算出会新增哪些文件，免得覆盖从没提交过的内容，而这个版本的 git 太旧，算不了。安装新版的 Git（2.38 或更新的版本），重新启动应用，再试一次。')
  )
}

/** Git did not begin a merge that would write over what is in no commit. That was looked for before, so it is mostly what git was told to skip. */
function wouldBeWrittenOver(names: readonly string[]): Explained {
  return new Explained(
    `Nothing was merged. The merge would write over changes in the worktree that are in no commit: ${namedFew(names, (count) => ` and ${count} more`)}. Git shows no change in a file that is marked with --skip-worktree, and left it as it is. For changes that are to be committed, the user can take the mark off first (git update-index --no-skip-worktree FILE), and they are committed then. Other changes can be kept in another place, and then the mark taken off and the file put back to how it was committed. Then try again. After that, the file can be marked again, and the changes put back.`,
    ui('没有并入主文件夹的提交。合并会覆盖 worktree 里这些还没提交的改动：{0}。标了 --skip-worktree 的文件，git 不会显示它的改动，也没有动它。想提交的，先取消标记（git update-index --no-skip-worktree 文件名），再提交。不想提交的，先另外保存一份，再取消标记、把文件恢复成提交里的内容。然后再试一次。并入以后，可以重新标记，再把改动放回去。', namedFew(names, (count) => ui(' 等，另外还有 {0} 个', count)))
  )
}

/** Whether git is told to leave the folder of the app alone, in what a file of its kind holds. Git takes off a line only its end, and then the blanks at its end. */
const keepsOut = (bytes: Uint8Array): boolean =>
  Buffer.from(bytes)
    .toString('latin1')
    .split('\n')
    .some((line) => line.replace(/ *\r?$/, '') === EXCLUDE_LINE)

/** Nothing is deleted by way of a link: what lies where it leads need not be anything of the worktree's. */
function notDeletedThere(name: string, { at, to }: Link): Explained {
  return new Explained(
    `Nothing was deleted: ${at} is a link${to ? ` to ${targetTold(to)}` : ''}. StarBench deletes nothing by way of a link, since what lies there need not be of the worktree "${name}". Rename the link, or delete the link alone and nothing it leads to, and delete again.`,
    ui('还什么都没删：{0} 是一个链接{1}。StarBench 不会顺着链接去删除，因为那边的东西不一定是 worktree「{2}」的。先把这个链接改名，或者只删链接本身、不要删它指向的内容，再删除一次。', at, to ? ui('，指向 {0}', targetTold(to)) : '', name)
  )
}

/** A folder or a file of a worktree with a path longer than Windows takes, said so that the ways out are plain. Null for any other failure. */
function pathTooLong(err: unknown, name: string): Error | null {
  const tooLong = err instanceof GitFailed ? /Filename too long/i.test(err.message) : (err as NodeJS.ErrnoException).code === 'ENAMETOOLONG'
  if (!tooLong) return null
  return new Explained(
    `The worktree could not be made: a file in it would have a path longer than Windows takes (260 characters), because the worktree lies inside the repository, under .starbench\\worktrees\\${name}. Give the worktree a shorter name, move the repository to a shorter path, or let git use long paths (git config --global core.longpaths true). What was made of the worktree was taken away again.`,
    ui('建不了这个 worktree：它在仓库里面的 .starbench\\worktrees\\{0} 下，里面有文件的路径会超过 Windows 的上限（260 个字符）。可以给 worktree 起一个短一点的名字，把仓库移到短一点的路径下，或者让 git 使用长路径（git config --global core.longpaths true）。已经建出来的部分清理掉了。', name)
  )
}

/**
 * A path as git writes one from the root of a worktree, made of what a model gave: with forward
 * slashes, and nothing in front of the first name. Null for what is no path inside the worktree:
 * nothing at all, a path from the root of a drive, one with `..` in it.
 */
function pathInTree(given: string): string | null {
  // A slash at the end is how a folder is often written: it is the same name without it.
  const parts = given.trim().replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/\/+$/, '').split('/')
  if (/^[A-Za-z]:/.test(parts[0] ?? '') || parts.some((part) => part === '' || part === '..' || part === '.')) return null
  return parts.join('/')
}

/** The length that is looked through at a time for the marks of a merge, and how much of one piece is looked at again with the next. */
const MARKS_PIECE = 1024 * 1024
const MARKS_OVERLAP = 16
/** A line that begins with seven of one of the two signs, and goes on with a space or ends there. */
const MARK = /\n(?:<{7}|>{7})[ \r\n]/

/**
 * What a folder is to git, read from the folder itself, without running git: the `main` folder
 * of a repository, a folder `linked` to one (a worktree someone made, or a module of another
 * repository), or `none` of it. The app makes worktrees from a main folder only. Read without
 * going to another computer (real-path.ts), which the `.git` of an unpacked folder can lead to.
 */
export async function repoKind(folder: string): Promise<'main' | 'linked' | 'none'> {
  try {
    const home = await fs.realpath(folder)
    const git = await realPlace(path.join(home, '.git'), home)
    if (git === null) return 'none'
    const stat = await fs.stat(git)
    if (stat.isFile()) return 'linked'
    if (!stat.isDirectory()) return 'none'
    return (await realPlace(path.join(git, 'HEAD'), home)) === null ? 'none' : 'main'
  } catch {
    return 'none'
  }
}

/**
 * The names that worktrees of the app's have in a repository, read from its folders: the ones
 * under `.starbench/worktrees`, and the git branches `starbench/…` left of earlier ones. Git is
 * not run, so this can be asked of a repository before the person allowed git there.
 */
export async function takenNames(repo: string, windows: boolean = process.platform === 'win32'): Promise<string[]> {
  const names = new Set<string>()
  const add = (name: string): void => {
    if (isWorktreeName(name)) names.add(name)
  }
  // Whatever lies there, a file or a link as well: no folder can be made in its place. What lies
  // behind a link is not there, and is not looked at (`linkAmong`).
  const holder = worktreesFolder(repo, windows)
  const listed = (await linkAmong([path.dirname(holder), holder]).catch(() => true)) ? [] : await fs.readdir(holder).catch(() => [])
  for (const name of listed) add(name)
  // What git keeps is read without going to another computer, as in `repoKind`.
  const home = await fs.realpath(repo).catch(() => repo)
  const kept = (...names: string[]): Promise<string | null> => realPlace(path.join(home, '.git', ...names), home).catch(() => null)
  const heads = await kept('refs', 'heads', 'starbench')
  for (const name of heads ? await fs.readdir(heads).catch(() => []) : []) add(name)
  // Branches that git has put together into one file.
  const together = await kept('packed-refs')
  const packed = together ? await fs.readFile(together, 'utf8').catch(() => '') : ''
  for (const [, name] of packed.matchAll(/^[0-9a-f]+ refs\/heads\/starbench\/(\S+)$/gm)) add(name)
  return [...names].sort()
}

/**
 * Whether a file of a worktree, named from its root, still holds the marks git writes where two
 * sides of a merge clash. Null where that cannot be told: it is no file, or cannot be read. A
 * merge can put a link in the place of a file. That is no file either, nor is anything behind
 * one: what it leads to is not of the merge, and can lie outside, or on another computer.
 *
 * The file is gone through piece by piece, whatever its size: a file too large to look through
 * would have to be taken either for solved, and be committed with the marks in it, or for one
 * without marks, which is what the model would then be told of it.
 */
async function marksIn(folder: string, file: string): Promise<boolean | null> {
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined
  try {
    const names = file.split('/')
    if (!wholeNames(names)) return null
    if (await linkAmong(names.map((_name, depth) => path.join(folder, ...names.slice(0, depth + 1))))) return null
    const full = path.join(folder, ...names)
    if (!(await fs.lstat(full)).isFile()) return null
    handle = await fs.open(full, 'r')
    const piece = Buffer.alloc(MARKS_PIECE)
    // A line end in front of the first piece and behind the last: a mark is the whole of a line's beginning, wherever the line stands.
    let kept = '\n'
    for (;;) {
      const { bytesRead } = await handle.read(piece, 0, piece.length, null)
      const text = kept + (bytesRead > 0 ? piece.toString('latin1', 0, bytesRead) : '\n')
      if (MARK.test(text)) return true
      if (bytesRead === 0) return false
      // A mark that the edge of a piece cut in two is found with the next piece.
      kept = text.slice(-MARKS_OVERLAP)
    }
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}

export interface WorktreesOptions {
  git: Git
  /**
   * Where the folder of a repository is: `there`, or why it is not looked at (`Unchecked`). Asked
   * before anything in it is looked at, whatever is to be done: with a link to another computer
   * on the way to it, even the look at a name in it goes there.
   */
  whereIs(repo: string): Promise<'there' | 'missing' | 'moved'>
  /**
   * A conversation that works in a worktree, or is about to, other than those that are being
   * deleted (`leaving`, by their ids). Null where there is none; throws where nobody can tell.
   * Asked of a repository that can be looked at, before a worktree is taken away, while every other
   * piece of work there waits: one that is being made is made by then, or will be made after.
   */
  usedBy(info: WorktreeInfo, leaving: readonly string[]): Promise<TreeUser | null>
  /** Folders are told apart as Windows does. The system's way, unless a test says otherwise. */
  windows?: boolean
  /**
   * What the app waits for before it quits (git-work.ts). Each piece of work in a repository is
   * one of those, and none is begun once the app is about to quit. Where none is given, nobody
   * waits, and nothing is refused.
   */
  work?: GitWork
}

export class Worktrees {
  private git: Git
  private whereIs: WorktreesOptions['whereIs']
  private usedBy: WorktreesOptions['usedBy']
  private windows: boolean
  private work: GitWork
  /** One piece of work at a time in a repository: what one changes, the next one reads. */
  private chains = new Map<string, Promise<unknown>>()

  constructor(opts: WorktreesOptions) {
    this.git = opts.git
    this.whereIs = opts.whereIs
    this.usedBy = opts.usedBy
    this.windows = opts.windows ?? process.platform === 'win32'
    this.work = opts.work ?? new GitWork()
  }

  /** Why nobody can tell what the worktrees of a repository hold; null while it can be looked at. */
  async unchecked(repo: string): Promise<Unchecked | null> {
    const where = await this.whereIs(repo)
    if (where !== 'there') return { kind: 'unchecked', why: where, repo }
    // As for the folder of a worktree (`stands`): git is not run in one that is no repository of
    // its own any more. It would find the one around it, where the person never allowed it, and
    // take worktrees and git branches away there.
    return (await repoKind(repo)) === 'main' ? null : { kind: 'unchecked', why: 'no-repo', repo }
  }

  /**
   * What a worktree stays for, whatever there is of it: its repository is not looked at, or another
   * conversation works in it than those that are being deleted (`leaving`). Null where it is neither.
   */
  async stays(info: WorktreeInfo, leaving: readonly string[]): Promise<Extract<RemoveOutcome, { kind: 'unchecked' | 'used' }> | null> {
    const unchecked = await this.unchecked(info.repo)
    if (unchecked) return unchecked
    const by = await this.usedBy(info, leaving)
    return by ? { kind: 'used', by } : null
  }

  /** Refuses to go on in a repository that is not looked at. */
  private async refuseUnchecked(repo: string): Promise<void> {
    const unchecked = await this.unchecked(repo)
    if (unchecked) throw notLookedAt(unchecked)
  }

  /** A piece of work in a repository, begun once those before it are done, and only where the repository can be looked at. */
  private queued<T>(repo: string, work: () => Promise<T>): Promise<T> {
    return this.inTurn(repo, () => this.refuseUnchecked(repo).then(work))
  }

  /**
   * The same without that look, for what answers with it (`Unchecked`). The app waits for a piece
   * that has begun before it quits. One whose turn comes once the app is about to quit is not
   * begun, and is refused as a stop refuses it (git-work.ts).
   */
  private inTurn<T>(repo: string, job: () => Promise<T>): Promise<T> {
    const key = folderKey(repo, this.windows)
    const begin = (): Promise<T> => this.work.run(job)
    const result = (this.chains.get(key) ?? Promise.resolve()).then(begin, begin)
    const tail = result.then(
      () => {},
      () => {}
    )
    this.chains.set(key, tail)
    void tail.then(() => {
      if (this.chains.get(key) === tail) this.chains.delete(key)
    })
    return result
  }

  /** The folder of a worktree. */
  folderOf(info: Pick<WorktreeInfo, 'repo' | 'name'>): string {
    return worktreeFolder(info.repo, info.name, this.windows)
  }

  /** Whether a worktree's folder still holds one, and one of its repository (`isWorktreeOf`). Anything else that lies there is what was left of it. */
  private stands(info: Pick<WorktreeInfo, 'repo' | 'name'>): Promise<boolean> {
    return isWorktreeOf(info.repo, this.folderOf(info), this.windows)
  }

  /**
   * How a worktree is one no more (`GoneFolder`), or null while it is one. A folder still at its
   * place is what was left of it, unless it is reached by way of a link: then it lies somewhere
   * else, and what was at its place is gone. Throws where either cannot be told. Nothing is looked
   * at by way of what may be a link.
   */
  private async howGone(info: Pick<WorktreeInfo, 'repo' | 'name'>): Promise<GoneFolder | null> {
    if (await this.stands(info)) return null
    const folder = this.folderOf(info)
    const link = await linkAmong(foldersTo(folder)).catch((): never => {
      throw unreadable(folder)
    })
    if (link) return 'missing'
    const there = await unlessGone(folder, fs.stat(folder))
    return there?.isDirectory() ? 'left' : 'missing'
  }

  /**
   * Makes a worktree of `repo` under `name`, on a new git branch `starbench/<name>`, from the
   * commit the main folder is at. What is changed there and not committed is not in it.
   */
  create(repo: string, name: string, signal?: AbortSignal): Promise<WorktreeInfo> {
    // What the folder is to git is told below, in words for someone who asks for a worktree there.
    return this.inTurn(repo, async () => {
      const where = await this.whereIs(repo)
      if (where !== 'there') throw notLookedAt({ why: where, repo })
      // What stops a worktree from being made is said to the person alone: a model is never the one that asks for one.
      if (!isWorktreeName(name)) {
        throw new Explained(
          'A worktree is named with small letters, digits and hyphens, at most 40 of them, beginning and ending with a letter or a digit.',
          ui('worktree 的名字只能用小写字母、数字和连字符，最多 40 个字符，开头和结尾要是字母或数字。')
        )
      }
      const kind = await repoKind(repo)
      if (kind === 'linked') {
        throw new Explained(
          "This folder is itself a worktree, or a module of another repository. A worktree is made from a repository's own folder.",
          ui('这个文件夹本身就是一个 worktree，或者是别的仓库里的子模块。worktree 要从仓库自己的文件夹建。')
        )
      }
      if (kind === 'none') throw new Explained('This folder is not a git repository.', ui('这个文件夹不是 git 仓库。'))
      const folder = this.folderOf({ repo, name })
      // Before anything is looked at behind it, or made (`makeFolder` looks again).
      const link = await linkAmong(foldersTo(folder).slice(0, 2))
      if (link) throw notMadeThere(link)
      const taken = (): Error => new Explained(`A worktree named "${name}" is there already.`, ui('已经有一个叫 {0} 的 worktree 了，换一个名字。', name))
      if (await lies(folder)) throw taken()

      const git = this.git.at(repo, repo)
      const head = await git.run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { signal })
      if (head.code !== 0) throw await noCommit(repo, head)
      const base = head.stdout.trim()
      await this.requireRepresentableNames(git, base, signal)
      const branch = branchOf(name)
      if (await this.isThere(repo, git, `refs/heads/${branch}`, signal)) {
        throw new Explained(
          `The git branch ${branch} is there already, left of an earlier worktree. Choose another name.`,
          ui('git 分支 {0} 已经在了，是以前的一个 worktree 留下的。换一个名字。', branch)
        )
      }

      // Git makes none at a place where it still knows one, and what it knows there is none of this call's.
      const before = await this.knownBy(git, await this.pathsOf(folder), signal)
      if (before && before.length > 0) throw stillKnown(before[0].path)

      await this.keepOutOfSight(repo)
      const made = await this.makeFolder(folder).catch(async (err: NodeJS.ErrnoException) => {
        await this.dropEmptyHolders(repo)
        throw err.code === 'EEXIST' ? taken() : (pathTooLong(err, name) ?? err)
      })
      try {
        // Git takes a folder that is there already, as long as it is empty.
        await git.read(['worktree', 'add', '-b', branch, folder, base], { signal, timeoutMs: LONG_MS })
      } catch (err) {
        await this.takeBack(git, { repo, name, base }, made, before !== null, err)
        await this.dropEmptyHolders(repo)
        throw pathTooLong(err, name) ?? err
      }
      return { repo, name, base }
    })
  }

  /**
   * Makes the folder of a new worktree, and the two it lies in where they are not there. One after
   * the other, and each of the two is looked at once it is there: made in one go, they would be
   * made behind a link as well. The worktree's own is made only where nothing lies at its place.
   * Resolves with what tells that folder from any other that comes to lie there later.
   */
  private async makeFolder(folder: string): Promise<string | null> {
    for (const above of foldersTo(folder).slice(0, 2)) {
      await fs.mkdir(above).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'EEXIST') throw err
      })
      const link = await linkAmong([above])
      if (link) throw notMadeThere(link)
      if (!(await fs.lstat(above)).isDirectory()) throw notAFolder(above)
    }
    await fs.mkdir(folder)
    return printOf(folder)
  }

  /** Whether a folder of a worktree is the one that `print` tells of (`printOf`), and no link is on the way to it. */
  private async isStill(folder: string, print: string | null): Promise<boolean> {
    return print !== null && (await printOf(folder)) === print && !(await linkAmong(foldersTo(folder)).catch(() => true))
  }

  /**
   * Takes away again what was made of a worktree that git could not finish, as far as that goes:
   * half a worktree is none. Only what this call made goes, by what git said (`failure`):
   *
   *   - The folder, as long as it is the one that was made (`made`), which is asked before each
   *     step, and its path goes by way of no link. Where a checkout fails, git has taken the folder
   *     away itself, and one that lies there by now is somebody else's, a worktree of theirs among
   *     what it can be. Git looks at what is there before it writes anything: where it says that
   *     something is there already, what is in the folder is somebody else's too, though the folder
   *     is this call's, and only an empty one goes.
   *   - What git knows of the worktree (`forget`), where it was found to know none at that place
   *     before (`knewNone`), or the folder that goes is the worktree: git knows no two at a place.
   *   - The git branch, unless that is what was there already, as long as it is at the commit
   *     that the worktree was to start from. So no commit goes with it, whosever it is.
   */
  private async takeBack(git: GitAt, info: WorktreeInfo & { base: string }, made: string | null, knewNone: boolean, failure: unknown): Promise<void> {
    const [folder, branch] = [this.folderOf(info), branchOf(info.name)]
    const said = failure instanceof GitFailed ? failure.stderr : ''
    if (/already exists/.test(said)) {
      if (await this.isStill(folder, made)) await fs.rmdir(folder).catch(() => {})
    } else {
      const ours = await this.isStill(folder, made)
      const known = knewNone || (ours && (await this.stands(info)))
      if (ours) await deleteFolder(folder, made).catch(() => {})
      if (known) await this.forget(git, folder, await this.pathsOf(folder)).catch(() => {})
    }
    if (/a branch named .* already exists/.test(said)) return
    const found = await git.run(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).catch(() => null)
    if (found?.code === 0 && found.stdout.trim() === info.base) await git.run(['branch', '-D', branch]).catch(() => {})
  }

  /**
   * Has git leave the app's folder alone in this repository (`EXCLUDE_LINE`). The file is the
   * repository's own and is not committed. It is the person's as well: it is only added to, and
   * nothing that is there changes by it, whatever encoding it is written in. It is not written by
   * way of a link, nor where it has another name as well (a hard link): what is added would be
   * added to the file of somebody else. Either way the line can be there already.
   */
  private async keepOutOfSight(repo: string): Promise<void> {
    const home = await fs.realpath(repo)
    const git = await realPlace(path.join(home, '.git'), home)
    if (git === null) throw notLookedAt({ why: 'no-repo', repo })
    const file = path.join(git, 'info', 'exclude')
    const link = await linkAmong([path.dirname(file), file])
    try {
      const place = link ? await realPlace(file, git) : file
      const kind = place === null ? null : await fs.lstat(place).catch((err: unknown) => (notThere(err) ? null : Promise.reject(err)))
      // Asked before it is opened: a pipe would be waited for.
      if (kind && !kind.isFile()) throw notToldIn(file)
      // Where it says it already, nothing is written, and it need not be one that can be written.
      if (place !== null && kind && keepsOut(await fs.readFile(place))) return
      if (link) throw notToldByLink(link)
      await fs.mkdir(path.dirname(file), { recursive: true })
      // Opened once, and read, looked at and added to by what was opened: between a look at a
      // name and a write by that name, something else can come to lie there.
      const handle = await fs.open(file, 'a+')
      try {
        const opened = await handle.stat()
        if (!opened.isFile()) throw notToldIn(file)
        const bytes = await handle.readFile()
        if (keepsOut(bytes)) return
        // Nor by a link that has come to lie there since it was looked for.
        const since = await linkAmong([path.dirname(file), file])
        if (since) throw notToldByLink(since)
        // One file under two names (a hard link) is also the file of whoever has the other name.
        // A drive that tells of no other names is believed.
        if (opened.nlink > 1) throw notToldByNames(file)
        const eol = bytes.includes('\r\n') ? '\r\n' : '\n'
        const gap = bytes.length > 0 && !bytes.subarray(-1).equals(Buffer.from('\n')) ? eol : ''
        await handle.appendFile(`${gap}# Added by StarBench: the worktrees it makes lie in this folder.${eol}${EXCLUDE_LINE}${eol}`, 'utf8')
      } finally {
        await handle.close().catch(() => {})
      }
    } catch (err) {
      throw err instanceof Explained ? err : notToldIn(file)
    }
  }

  /** The git branch the main folder is on; null while it is on none. */
  private async targetOf(main: GitAt, signal?: AbortSignal): Promise<string | null> {
    const named = await main.run(['symbolic-ref', '--quiet', '--short', 'HEAD'], { signal })
    return named.code === 0 ? named.stdout.trim() || null : null
  }

  /**
   * Where the main folder is: the commit it is at, and the git branch it is on by its whole name
   * (`HEAD` on none). Asked of git with one command, so that nothing comes between the two.
   */
  private async standing(main: GitAt, signal?: AbortSignal): Promise<Standing> {
    const [commit, branch] = (await main.read(['rev-parse', 'HEAD^{commit}', '--symbolic-full-name', 'HEAD'], { signal })).split(/\r?\n/)
    return { commit, branch: branch ?? '' }
  }

  /**
   * Whether the main folder is where it was when a merge, or its undoing, was begun. Asked last,
   * with nothing but the start of git between it and the one command that writes. What comes
   * before that takes a while in a large repository, and another program beside the app, such as
   * an editor, can switch the main folder to another git branch meanwhile, which git would move
   * then, or commit there.
   */
  private async stillStands(main: GitAt, stood: Standing, signal?: AbortSignal): Promise<boolean> {
    const now = await this.standing(main, signal)
    return now.commit === stood.commit && now.branch === stood.branch
  }

  /** Check every component in the actual tree or index. A directory in the checkout commit can be absent
   * from the current index. Run the usual index checks as well so their directory diagnostics are preserved. */
  private async requireRepresentableNames(git: GitAt, tree: string | null, signal?: AbortSignal): Promise<void> {
    if (!this.windows) return
    let legacy = false
    const args = tree === null ? ['ls-files', '--cached', '-z'] : ['ls-tree', '-r', '--name-only', '-z', tree]
    const result = await git.run(args, { signal, only: (_name, bytes) => {
      if (!isUtf8(bytes)) legacy = true
      return false
    } })
    if (result.code !== 0) throw new GitFailed(args, result)
    if (legacy) throw new Explained('A tracked file or folder name is not UTF-8. Windows cannot check it out under its original name. Rename it in the main folder and commit the change, then try again.', ui('这个仓库有文件或文件夹的名字不是 UTF-8，Windows 无法按原名检出它。请先在主文件夹改好这个名字并提交，再试一次。'))
  }

  /** What is changed in a folder and not committed. */
  private async changes(git: GitAt, signal?: AbortSignal): Promise<ChangedFile[]> {
    const listed = await git.run(STATUS, { signal })
    if (listed.code !== 0) throw new GitFailed(STATUS, listed)
    return readStatus(listed.stdout)
  }

  /**
   * The same before it is committed, as git sees it while it can read all rules for what to ignore.
   * Where another program holds one, git takes what that ignores for new files, and stages it. So it
   * is looked at again for a moment, and refused where that stays so. Beside the files, each path
   * that git told of, byte for byte (`told`): what was staged before stays staged, even where a rule
   * ignores it.
   */
  private async changesToCommit(git: GitAt, folder: string, signal?: AbortSignal): Promise<{ files: ChangedFile[]; told: Set<string> }> {
    let told = new Set<string>()
    const look = (): Promise<GitResult> => {
      told = new Set()
      const only = (_entry: string, bytes: Buffer): boolean => {
        told.add(bytesOf(bytes.subarray(3)))
        return true
      }
      return git.run(STATUS, { signal, only })
    }
    const { listed, held } = await lookByRules(folder, look)
    if (listed.code !== 0) throw new GitFailed(STATUS, listed)
    if (held.length > 0) throw unreadable(path.join(folder, held[0]))
    return { files: readStatus(listed.stdout), told }
  }

  /**
   * The same before a worktree is taken away, with the files in it that lie too deep for git
   * otherwise. Beside them is what git does not find. That is `last.missed`, but for what it tells
   * of, with the folders and rules that it cannot open, and with what it would not tell of without
   * being told to go so deep. Nothing is lost with a link, so none counts that it cannot open.
   * Where another program holds rules, it cannot be told what has changed, and that is thrown.
   */
  private async allChanges(git: GitAt, folder: string, last: LastLook, signal?: AbortSignal): Promise<[files: ChangedFile[], missed: string[]]> {
    const { listed, held, deep: rules } = await lookByRules(folder, () => git.run(STATUS, { signal, longPaths: this.windows }))
    if (listed.code !== 0) throw new GitFailed(STATUS, listed)
    if (held.length > 0 && !last.discard) throw unreadable(path.join(folder, held[0]))
    const files = readStatus(listed.stdout)
    const told = new Set(files.map((file) => file.path))
    const all = [...new Set([...last.missed, ...rules])].filter((name) => !told.has(name))
    for (const name of notOpened(listed.stderr)) {
      const names = name.split('/')
      const link = name && !untold(name) ? await linkAmong(names.map((_name, depth) => path.join(folder, ...names.slice(0, depth + 1)))).catch(() => null) : null
      if (!link && !all.some((one) => one === name || one.startsWith(`${name}/`))) all.push(name || '.')
    }
    const deep = this.windows ? [...told].filter((name) => path.join(folder, name).length > MAX_PATH) : []
    if (deep.length === 0) return [files, all]
    // Where the person has git use long paths, it finds them anyway. It is not taken away unasked by now.
    const found = new Set((await this.changes(git, signal)).map((file) => file.path))
    return [files, all.concat(deep.filter((name) => !found.has(name)))]
  }

  /**
   * Refuses to go on in a folder without an index. Git makes one with every worktree. Without it, git
   * takes all that it knows for deleted, and takes in again only what it is not told to ignore. Git is
   * asked where the index lies, so by then nothing else keeps git from being run there.
   */
  private async refuseNoIndex(git: GitAt, folder: string, signal?: AbortSignal): Promise<void> {
    const index = await git.read(['rev-parse', '--git-path', 'index'], { signal })
    if (!(await lies(path.resolve(folder, index)))) throw noIndex(folder, await this.merging(git, folder, signal))
  }

  /**
   * Whether a merge is open in a folder. As git does, this goes by whether there is such a file.
   * What is in it cannot be read while another program holds it, and git would not merge then.
   */
  private async merging(git: GitAt, folder: string, signal?: AbortSignal): Promise<boolean> {
    return lies(path.resolve(folder, await git.read(['rev-parse', '--git-path', 'MERGE_HEAD'], { signal })))
  }

  /**
   * Whether there is a git branch, by its whole name. One whose file another program holds is none
   * to git, but for `show-ref --exists`: it ends with 2 where there is none. Git before 2.43 does
   * not know that, and ends with 129. Then, one that is held cannot be told from none. Nor is one
   * there that is broken: git finds no commit by it, and does not delete it. Throws where it cannot
   * be told.
   */
  private async isThere(repo: string, git: GitAt, ref: string, signal?: AbortSignal): Promise<boolean> {
    const asked = await git.run(['show-ref', '--exists', ref], { signal })
    if (asked.code === 0 || asked.code === 2) return asked.code === 0
    // That ends with 1 for none. It also ends otherwise where the commit of one is not there.
    if (asked.code === 129) return (await git.run(['show-ref', '--verify', '--quiet', ref], { signal })).code !== 1
    // Of a table that git keeps branches in, it names no reason.
    if (wasHeld(asked) || /: No error$/m.test(asked.stderr)) {
      const inGit = (name: string): string => path.join(repo, '.git', ...name.split('/'))
      for (const name of [ref, 'reftable']) if (await lies(inGit(name))) throw unreadable(inGit(name))
      throw unreadable(inGit(''))
    }
    if (asked.code !== 1) throw new GitFailed(['show-ref'], asked)
    return false
  }

  /**
   * The commit that a git branch is at, by its whole name, and null where there is none. Null with
   * `lost` where there is one, and git cannot read its commit: that can be in a pack that another
   * program holds, or not there at all. Throws where it cannot be told. The branch can be held just
   * as its commit is asked for, so it is asked for again where there is one.
   */
  private async tipOf(repo: string, git: GitAt, ref: string, signal?: AbortSignal): Promise<{ tip: string | null; lost: boolean }> {
    for (let looks = 1; ; looks++) {
      const found = await git.run(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { signal })
      if (found.code === 0) return { tip: found.stdout.trim(), lost: false }
      if (found.code !== 1) throw new GitFailed(['rev-parse'], found)
      if (!(await this.isThere(repo, git, ref, signal))) return { tip: null, lost: false }
      if (looks === LOOKS) return { tip: null, lost: true }
      await delay(LOOK_AGAIN_MS)
    }
  }

  /**
   * The commits that a worktree has by what git keeps of it (its record), and that no git branch
   * has to have. One is what it is at: it can be on no branch (a detached `HEAD`), and what was
   * committed there would go with it. Others are what was put aside (`PUT_ASIDE`), which are told
   * in `aside` as well, where that is given. Where one cannot be told, that is thrown.
   *
   * It can also be on a branch without a commit, or on one that is broken, or that another program
   * holds. Then git finds no commit. What a branch has is not lost with the worktree.
   */
  private async ownCommits(info: WorktreeInfo, main: GitAt, gone: GoneFolder | null, signal?: AbortSignal, aside?: Set<string>): Promise<string[]> {
    const folder = this.folderOf(info)
    const paths = await this.pathsOf(folder)
    // Git was run in the repository by now, so no link in a record is gone by.
    const head = gone ? null : await this.git.at(info.repo, folder).run(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], { signal })
    const records = gone ? await recordsAt(info.repo, paths, this.windows) : [await this.recordThere(info)]
    let heads: (string | null)[] = head?.code === 0 ? [head.stdout.trim()] : await Promise.all(records.map(headIn))
    if (heads.includes('')) {
      // It looks at every worktree for this, and stops where it cannot read the lock of one.
      const known = await this.knownBy(main, paths, signal)
      if (known?.length === heads.length) heads = known.map((one) => one.head)
    }
    if (heads.includes('')) throw unreadable(path.join(info.repo, '.git', 'worktrees'))
    const own = heads.filter((one) => one !== null)
    for (const record of records) {
      for (const name of PUT_ASIDE) {
        const id = await putAside(path.join(record, ...name.split('/')))
        if (id !== null) own.push(id)
        if (id !== null) aside?.add(id)
      }
      own.push(...(await beganAt(record)))
      // What its refs of its own name: a commit, or the one a tag comes to. A tree or a blob keeps none.
      for (const id of await ownRefs(record)) {
        const commit = await commitNamed(main, info.repo, id, signal)
        if (commit !== null) own.push(commit)
      }
    }
    return own
  }

  /**
   * How many of the commits that are counted for a worktree alone only stand behind changes that
   * git put aside (`aside`), and are no work of their own. Git keeps such changes in one commit
   * that has others behind it: what the changes were made on, then one that holds what was staged,
   * and one more for files that git did not know, where there were any. Those two are counted with
   * it, as nothing else has them, so one piece of work would be told as two commits, or three.
   * They are taken off the number only: what is kept from being lost is all of it, as before. One
   * is taken off only where it stands as git makes it: the commit of what was staged right on what
   * the changes were made on, and the one of the files git did not know on nothing. One that is
   * work of the worktree itself (`own`) is not taken off either.
   */
  private async behindAside(main: GitAt, aside: readonly string[], own: readonly string[], unread: () => Error, signal?: AbortSignal): Promise<number> {
    /** What git answers about one commit. One that cannot be read is told as where all of them are counted, and not passed over. */
    const asked = async (args: string[]): Promise<string> => {
      const told = await main.run(['rev-list', ...args], { signal })
      if (/bad object/.test(told.stderr)) throw unread()
      if (told.code !== 0) throw new GitFailed(['rev-list'], told)
      return told.stdout.trim()
    }
    /** What a commit stands on. */
    const under = async (id: string): Promise<string[]> => (await asked(['--parents', '-n', '1', id, '--'])).split(' ').slice(1)
    const behind = new Set<string>()
    for (const id of aside) {
      const [base, staged, unknown] = await under(id)
      if (staged && !own.includes(staged) && String(await under(staged)) === base) behind.add(staged)
      if (unknown && !own.includes(unknown) && (await under(unknown)).length === 0) behind.add(unknown)
    }
    let counted = 0
    // Only one that was counted: nothing else has it.
    for (const one of behind) counted += Number(await asked(['--count', '-n', '1', one, '--ignore-missing', '--not', ...ANYWHERE])) || 0
    return counted
  }

  /** How a worktree stands against the main folder. */
  async state(info: WorktreeInfo, signal?: AbortSignal): Promise<WorktreeState> {
    await this.refuseUnchecked(info.repo)
    // A folder that is left of a worktree counts as none: asked there, git would answer for the main folder.
    return this.stateOf(info, await this.howGone(info), signal)
  }

  /**
   * The same, where it is known how it is gone, or that it is not. What is changed and not
   * committed is asked for last. Where the worktree is to be taken away, `last` is for that.
   */
  private async stateOf(info: WorktreeInfo, gone: GoneFolder | null, signal?: AbortSignal, last?: LastLook, looks = 1): Promise<WorktreeState> {
    await this.refuseUnchecked(info.repo)
    const main = this.git.at(info.repo, info.repo)
    const branch = `refs/heads/${branchOf(info.name)}`
    const target = await this.targetOf(main, signal)
    const folder = this.folderOf(info)
    // Asked before anything is counted. Should the worktree be moved while it is, what is counted is
    // not all this commit's, and a merge that goes with this commit is not made any more. Not asked
    // for the looks before a worktree is taken away (`last`): nothing is merged by those, and what
    // git is asked there, and in which order, stays as it is.
    const at = gone || last ? null : await this.commitAt(this.git.at(info.repo, folder), signal)

    // Asked of the main folder, so that it is known for a worktree whose folder is gone as well, and
    // all by the commit that was found: the branch can move on meanwhile.
    let ahead = 0
    let behind = 0
    let committed: ChangedFile[] = []
    const { tip, lost } = await this.tipOf(info.repo, main, branch, signal)
    // For as long as that is so, git cannot tell what has changed in the worktree either. Where that
    // is gone, what it keeps of it can go, and the git branch stays.
    if (lost && !gone) throw unreadable(path.join(info.repo, '.git', 'objects'))
    if (last) last.tip = tip
    if (tip !== null) {
      // Each range with `--` after it: git looks for a file by its name too otherwise, and stops
      // where that path is too long for Windows ("Filename too long").
      const counted = await main.read(['rev-list', '--left-right', '--count', `HEAD...${tip}`, '--'], { signal })
      const [left, right] = counted.split(/\s+/).map(Number)
      behind = left || 0
      ahead = right || 0
      // Three dots: what the branch changed since the two parted, whatever the main folder did meanwhile.
      const listed = await main.run(['diff', '--name-status', '-z', ...PLAIN, `HEAD...${tip}`, '--'], { signal, apart: true })
      if (listed.code !== 0) throw new GitFailed(['diff'], listed)
      committed = readNameStatus(listed.stdout)
    }
    if (!last?.discard) {
      const aside = new Set<string>()
      const own = await this.ownCommits(info, main, gone, signal, aside)
      if (last) last.own = own
      // What the branch has is counted by now.
      const others = own.filter((id) => id !== tip)
      for (const id of others) {
        const found = await main.run(['rev-parse', '--verify', '--quiet', `${id}^{commit}`], { signal })
        if (found.code !== 0) throw unreadable(path.join(info.repo, '.git', 'objects'))
      }
      // Any ref of the repository can be broken. Git would stop at that, and not count, but for
      // `--ignore-missing`. It goes by its arguments in turn. After that one, a commit that it cannot
      // read would count for none, such as while another program holds its pack. So they come first.
      const counted = others.length > 0 ? await main.run(['rev-list', '--count', ...others, '--ignore-missing', '--not', ...ANYWHERE], { signal }) : null
      if (counted && /bad object/.test(counted.stderr)) throw unreadable(path.join(info.repo, '.git', 'objects'))
      if (counted && counted.code !== 0) throw new GitFailed(['rev-list'], counted)
      const all = Number(counted?.stdout ?? 0)
      // What was put aside is one piece of work each: the commits that only stand behind it are not told on top of it.
      // Only of what was counted here: the commit the worktree is at was counted with its branch.
      const put = others.filter((id) => aside.has(id))
      const lone = all > 0 && put.length > 0 ? Math.max(0, all - (await this.behindAside(main, put, own, () => unreadable(path.join(info.repo, '.git', 'objects')), signal))) : all
      ahead += lone
      for (const id of lone > 0 ? others : []) {
        // It has nothing in common with the main folder where that fails. It is asked about all the same.
        const listed = await main.run(['diff', '--name-status', '-z', ...PLAIN, `HEAD...${id}`, '--'], { signal, apart: true })
        if (listed.code === 0) committed.push(...readNameStatus(listed.stdout))
      }
    }
    await last?.before()
    const files = new Map(committed.map((file) => [file.path, file]))
    const inOrder = (): ChangedFile[] => [...files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    if (gone) return { gone, uncommitted: 0, ahead, behind, files: inOrder(), target, conflicts: [], at: null }

    const git = this.git.at(info.repo, folder)
    let loose: ChangedFile[]
    if (last) [loose, last.missed] = await this.allChanges(git, folder, last, signal)
    else loose = await this.changes(git, signal)
    // What is committed in between is told by neither. Afterwards, `forget` looks for it.
    const again = last?.own && looks < LOOKS && String(await this.ownCommits(info, main, gone, signal)) !== String(last.own)
    if (again) return this.stateOf(info, gone, signal, last, looks + 1)
    for (const file of loose) files.set(file.path, file)
    return {
      gone: false,
      uncommitted: loose.length,
      ahead,
      behind,
      files: inOrder(),
      target,
      conflicts: loose.filter((file) => file.conflict).map((file) => file.path),
      at
    }
  }

  /**
   * Where a worktree stands: the git branch it is on, by its whole name, or null on none (a
   * detached `HEAD`), and the commit it is at, or null at none. Asked of git as the app runs it
   * (git.ts), which goes by no link.
   */
  private async placeOf(git: GitAt, signal?: AbortSignal): Promise<Place> {
    const named = await git.run(['symbolic-ref', '--quiet', 'HEAD'], { signal })
    // 1: on no branch, which it says without a word when asked to be quiet.
    if (named.code !== 0 && named.code !== 1) throw new GitFailed(['symbolic-ref'], named)
    return { branch: named.code === 0 ? named.stdout.trim() || null : null, commit: await this.commitAt(git, signal) }
  }

  /** The commit that a worktree is at, or that `what` names there. Null where git finds none. */
  private async commitAt(git: GitAt, signal?: AbortSignal, what = 'HEAD'): Promise<string | null> {
    const found = await git.run(['rev-parse', '--verify', '--quiet', `${what}^{commit}`], { signal })
    return found.code === 0 ? found.stdout.trim() || null : null
  }

  /**
   * What is to be said of a worktree that does not stand where its state is counted, and null of
   * one that does: on its own git branch, or on none at commits that are its own (`onlyItsOwn`).
   * Asked before anything is committed in it, brought into it or merged from it.
   */
  private async elsewhere(info: WorktreeInfo, main: GitAt, place: Place, signal?: AbortSignal): Promise<Elsewhere | null> {
    const own = branchOf(info.name)
    if (place.branch !== null) return place.branch === `refs/heads/${own}` ? null : { kind: 'elsewhere', branch: place.branch.replace(/^refs\/heads\//, ''), own }
    return place.commit === null || (await this.onlyItsOwn(info, main, place.commit, signal)) ? null : { kind: 'elsewhere', branch: null, own }
  }

  /**
   * Whether what a worktree on no branch would bring to the main folder is what its state counts:
   * all of its own branch, and on top of that only commits that nothing else has (`ownCommits`).
   * Moved back on its own branch, it would bring less than is shown. Moved to what another branch
   * or a tag has, it would bring that.
   */
  private async onlyItsOwn(info: WorktreeInfo, main: GitAt, commit: string, signal?: AbortSignal): Promise<boolean> {
    const { tip, lost } = await this.tipOf(info.repo, main, `refs/heads/${branchOf(info.name)}`, signal)
    if (lost) throw unreadable(path.join(info.repo, '.git', 'objects'))
    if (tip !== null) {
      const within = await main.run(['merge-base', '--is-ancestor', tip, commit], { signal })
      // 1: it is not. Anything else is no answer.
      if (within.code !== 0 && within.code !== 1) throw new GitFailed(['merge-base'], within)
      if (within.code === 1) return false
    }
    const count = async (args: string[]): Promise<number> => {
      // `--` ends what is asked: git looks for no file by these names then.
      const counted = await main.run(['rev-list', '--count', ...args, '--'], { signal })
      if (/bad object/.test(counted.stderr)) throw unreadable(path.join(info.repo, '.git', 'objects'))
      if (counted.code !== 0) throw new GitFailed(['rev-list'], counted)
      return Number(counted.stdout) || 0
    }
    // Beyond the main folder and its own branch, and of those, the ones that no ref has (as its state counts them).
    const beyond = await count([commit, '--not', 'HEAD', ...(tip === null ? [] : [tip])])
    return beyond === 0 || beyond === (await count([commit, '--ignore-missing', '--not', ...ANYWHERE]))
  }

  /**
   * The files of a merge that is open in a worktree and not solved yet, of those that are changed
   * there (`loose`). A file that holds the marks of the merge is `marked`. One that holds none
   * counts as solved, as whoever edited the marks out of it meant it to, unless it is still as
   * the merge left it; that one is `undecided`:
   *
   *   - A side deleted the file, or moved it. Git wrote no marks, and its list of what is to be
   *     committed still waits for the answer.
   *   - Both changed it and it is, to the byte, the worktree's own side: a file git took for
   *     binary and wrote no marks into. Committed like that, the main folder's change to it would
   *     be dropped without a word.
   *   - It is too large to be searched for marks.
   *
   * Such a file is settled with git itself, by choosing a side and staging it: then git's list
   * holds the answer, and the file is not in conflict any more.
   */
  private async unsolved(git: GitAt, folder: string, loose: readonly ChangedFile[], signal?: AbortSignal): Promise<{ marked: string[]; undecided: string[] }> {
    const marked: string[] = []
    const undecided: string[] = []
    for (const file of loose) {
      if (!file.conflict) continue
      const full = path.join(folder, file.path)
      const marks = await marksIn(folder, file.path)
      if (marks === true) marked.push(file.path)
      else if (await this.asLeft(git, file, full, marks !== null, signal)) undecided.push(file.path)
    }
    return { marked, undecided }
  }

  /** Whether a file in conflict that shows no marks is as the merge left it (`unsolved`). `searched`: it was looked through for marks. */
  private async asLeft(git: GitAt, file: ChangedFile, full: string, searched: boolean, signal?: AbortSignal): Promise<boolean> {
    if (file.sides !== 'UU' && file.sides !== 'AA') return true
    // Taken away since: that is an answer.
    if (!(await lies(full))) return false
    if (!searched) return true
    const ours = await git.run(['rev-parse', '--verify', '--quiet', `:2:${file.path}`], { signal })
    const now = await git.run(['hash-object', '--', file.path], { signal })
    return ours.code !== 0 || now.code !== 0 || ours.stdout.trim() === now.stdout.trim()
  }

  /**
   * Commits everything that is changed in a worktree, with `message`. Resolves with the commit,
   * or with none where nothing was changed. A merge that is open in the worktree is finished by
   * it, unless files of it are not solved (`unsolved`): those are named and nothing is committed.
   * Nor is anything where the worktree does not stand where its state is counted (`elsewhere`).
   *
   * A stop (`signal`) is heard until git is started to stage what is changed, and nothing is
   * changed by then. From there on the commit is made to its end, and told as made.
   */
  commit(info: WorktreeInfo, message: string, signal?: AbortSignal): Promise<Committed> {
    return this.queued(info.repo, () => this.commitNow(info, message, signal))
  }

  /**
   * What `merge` says first of a worktree that does not stand where its state is counted
   * (`elsewhere`); null where it does, or where it is gone. It only looks, as `merge` does before
   * it commits anything. A tool that would refuse for another reason asks it before that: told
   * the other reason first, a model would be refused twice, for one thing after the other (D25).
   */
  elsewhereOf(info: WorktreeInfo, signal?: AbortSignal): Promise<Elsewhere | null> {
    return this.queued(info.repo, async () => {
      if (await this.howGone(info)) return null
      const git = this.git.at(info.repo, this.folderOf(info))
      return this.elsewhere(info, this.git.at(info.repo, info.repo), await this.placeOf(git, signal), signal)
    })
  }

  private async commitNow(info: WorktreeInfo, message: string, signal?: AbortSignal): Promise<Committed> {
    const folder = this.folderOf(info)
    const gone = await this.howGone(info)
    if (gone) throw new Error(`Not committed. ${goneText(gone)}`)
    const git = this.git.at(info.repo, folder)
    // On another git branch than its own, the commit would be made on that one. On none, at commits
    // that are not its own, on top of those. What is shown of the worktree would not be what it has.
    const elsewhere = await this.elsewhere(info, this.git.at(info.repo, info.repo), await this.placeOf(git, signal), signal)
    if (elsewhere) return { commit: null, files: 0, unfinished: [], undecided: [], elsewhere }
    const { files: loose, told } = await this.changesToCommit(git, folder, signal)
    const { marked, undecided } = await this.unsolved(git, folder, loose, signal)
    if (marked.length > 0 || undecided.length > 0) return { commit: null, files: 0, unfinished: marked, undecided }
    if (loose.length === 0 && !(await this.merging(git, folder, signal))) return { commit: null, files: 0, unfinished: [], undecided: [] }

    const text = message.trim()
    if (!text) throw new Error('A commit needs a message.')
    await this.requireRepresentableNames(git, 'HEAD', signal)
    await this.requireRepresentableNames(git, null, signal)
    const said = await this.stage(git, folder, loose, signal)
    // Git has begun to write. Nothing below is given the stop to hear: the commit is made to its end.
    // Where another program held rules for what to ignore as git staged, what git took in then and
    // the look before did not tell of comes out of the index again.
    const { held } = await rulesNotRead(folder, said)
    if (held.length > 0) await this.unstageUntold(git, told, path.join(folder, held[0]))
    // What is changed can come to nothing: line ends, for one. Told to commit that, git would look at
    // all there is once more to say so, and go into the modules for it. Where a module is counts,
    // whatever the settings say of modules: the person can have staged it.
    const staged = await git.run(['diff', '--cached', '--quiet', '--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty'])
    if (staged.code !== 0 && staged.code !== 1) throw new GitFailed(['diff'], staged)
    if (staged.code === 0 && !(await this.merging(git, folder))) return { commit: null, files: 0, unfinished: [], undecided: [] }
    await git.read(['commit', '-q', '-F', '-'], { timeoutMs: LONG_MS, input: `${text}\n` })
    return { commit: await git.read(['rev-parse', 'HEAD']), files: loose.length, unfinished: [], undecided: [] }
  }

  /**
   * Stages all that is changed in a folder, but for its modules. To tell whether one is changed,
   * git would be run in it, by the settings of the module: those can name programs, and nobody
   * has looked at them. Changes of modules are in none of the app's lists either (`STATUS`), and
   * the person commits them by themselves.
   *
   * Nor is what git found in another folder than the one that it tells of (`misread`), of what is
   * changed (`loose`). It would take in what a link leads to, and the link would be gone from the
   * index. Or it would take in nothing at all, as it does not take such a name.
   *
   * This is where a commit begins to write. A stop (`signal`) is heard until git is started for it,
   * and does not end it then: ended as it stages, git leaves its lock on the index, and the next
   * commit fails on that. Where git is started once more, that one hears of no stop.
   *
   * Resolves with what git said as it staged: it only warns where it cannot read rules for what to ignore.
   */
  private async stage(git: GitAt, folder: string, loose: readonly ChangedFile[], signal?: AbortSignal): Promise<string> {
    await this.refuseNoIndex(git, folder, signal)
    const said: string[] = []
    const out = new Set([...(await this.modulesIn(git, signal)), ...(await misread(folder, loose))])
    let heard: RunOptions = { signal, toTheEnd: true }
    if (out.size === 0) {
      await this.add(git, ['-A'], heard, said)
      return said.join('\n')
    }
    for (;;) {
      // Given to git to read, as there can be more of them than fit into a command. Each name is taken as it stands.
      const input = [':(top)', ...[...out].map((name) => `${LEFT_OUT}${name}`)].join('\0')
      const failed = await this.notAdded(git, ['-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { ...heard, input }, said)
      heard = {}
      if (!failed) return said.join('\n')
      // Git goes by no symbolic link, and takes no path that does. It names one at a time. So without
      // that, it does not go there either: what it knew there is gone to it, such as a module.
      const beyond = failed.code === 128 ? (/pathspec '(.*)' is beyond a symbolic link/.exec(failed.stderr)?.[1] ?? '') : ''
      if (!beyond.startsWith(LEFT_OUT) || !out.delete(beyond.slice(LEFT_OUT.length))) throw new GitFailed(['add'], failed)
    }
  }

  /**
   * Takes out of the index again what git staged as new that the look before did not tell of
   * (`told`): where rules for what to ignore were held as git staged, that can be what they ignore.
   * The files themselves stay. Each name goes to git as git wrote it, byte for byte, as git says
   * nothing where it finds none. Looked at once more after that: only where nothing is left can the
   * commit go on. Where anything fails, or the commit is stopped, they are taken out once more
   * before it is thrown, so that the next commit does not take them for staged by somebody. Where
   * that fails as well, the person is told that the index may still hold them.
   */
  private async unstageUntold(git: GitAt, told: ReadonlySet<string>, rules: string, signal?: AbortSignal): Promise<void> {
    const takeOut = async (opts: RunOptions): Promise<boolean> => {
      const untold = await this.stagedUntold(git, told, opts)
      if (untold.length > 0) {
        const input = Buffer.concat(untold.flatMap((name) => [Buffer.from(AS_NAMED), name, Buffer.from([0])]))
        const taken = await git.run(['rm', '--cached', '-f', '-q', '--ignore-unmatch', '--pathspec-from-file=-', '--pathspec-file-nul'], { ...opts, input, timeoutMs: LONG_MS })
        if (taken.code !== 0) throw new GitFailed(['rm'], taken)
      }
      return (await this.stagedUntold(git, told, opts)).length === 0
    }
    let clean: boolean
    try {
      clean = await takeOut({ signal })
    } catch (err) {
      // Once more, without the signal: a commit that was stopped leaves nothing staged that it should not either.
      const again = await takeOut({}).catch(() => false)
      throw again ? err : stagedUnasked(rules)
    }
    if (!clean) throw stagedUnasked(rules)
  }

  /** The paths that are staged as new, but for modules, and that a look before did not tell of (`told`), byte for byte. */
  private async stagedUntold(git: GitAt, told: ReadonlySet<string>, opts: RunOptions): Promise<Buffer[]> {
    const untold: Buffer[] = []
    const only = (_entry: string, bytes: Buffer): boolean => {
      if (!told.has(bytesOf(bytes))) untold.push(Buffer.from(bytes))
      return false
    }
    const args = ['diff', '--cached', '--name-only', '-z', '--no-renames', '--diff-filter=A', '--no-ext-diff', '--ignore-submodules=all']
    const listed = await git.run(args, { ...opts, only })
    if (listed.code !== 0) throw new GitFailed(args, listed)
    return untold
  }

  /** Stages files. What git said on the way goes into `said`, where that is given. */
  private async add(git: GitAt, args: readonly string[], opts: RunOptions, said?: string[]): Promise<void> {
    const failed = await this.notAdded(git, args, opts, said)
    if (failed) throw new GitFailed(['add'], failed)
  }

  /**
   * Stages files. Null, unless git fails. Where something that is named, be it to be left out, lies
   * in a folder that git ignores, git says that it would not be added without being forced to, and
   * ends with 1. By then, it has staged all else, and also that where it knows it. Where it fails,
   * it has staged nothing and ends otherwise, unless the settings have it go on. So it is told not to.
   * What git said goes into `said`, where that is given.
   */
  private async notAdded(git: GitAt, args: readonly string[], opts: RunOptions, said?: string[]): Promise<GitResult | null> {
    const added = await git.run(['add', '--no-ignore-errors', ...args], { ...opts, timeoutMs: LONG_MS })
    said?.push(added.stderr)
    return added.code === 0 || (added.code === 1 && PASSED_OVER.test(added.stderr)) ? null : added
  }

  /**
   * Brings the commits of the main folder into a worktree, by a merge there. Where both changed
   * the same lines, the merge is left open in the worktree with its marks in the files, for
   * whoever works there to solve and commit; with `giveUp` it is taken back instead, and the
   * worktree is as it was.
   *
   * A stop (`signal`) is heard until git is started for the merge, and nothing is changed by
   * then. From there on the update is carried to its end: the merge is made, or left open whole,
   * or taken back whole, and told as that.
   */
  update(info: WorktreeInfo, opts: { giveUp?: boolean } = {}, signal?: AbortSignal): Promise<UpdateOutcome> {
    return this.queued(info.repo, () => this.updateNow(info, opts, signal))
  }

  private async updateNow(info: WorktreeInfo, opts: { giveUp?: boolean }, signal?: AbortSignal): Promise<UpdateOutcome> {
    const folder = this.folderOf(info)
    const gone = await this.howGone(info)
    if (gone) return { kind: 'gone', folder: gone }
    const git = this.git.at(info.repo, folder)
    const main = this.git.at(info.repo, info.repo)
    /** The files of the open merge that both sides have something to say of, and those of them that wait for a side to be chosen. `heard`: the stop that ends the look, which is none once the merge was begun here. */
    const clash = async (heard?: AbortSignal): Promise<{ files: string[]; undecided: string[] }> => {
      const listed = await git.run(['diff', '--name-only', '--diff-filter=U', '-z', ...PLAIN], { signal: heard })
      const { undecided } = await this.unsolved(git, folder, await this.changes(git, heard), heard)
      return { files: listed.stdout.split('\0').filter(Boolean), undecided }
    }
    // Asked before anything else: without an index, all files are changed to git, and none is in conflict.
    await this.refuseNoIndex(git, folder, signal)
    // On another git branch than its own, that branch would take the merge. On none, at commits that are not its own, those would.
    const elsewhere = await this.elsewhere(info, main, await this.placeOf(git, signal), signal)
    if (elsewhere) return elsewhere
    // A merge that was left open before is the one to finish.
    if (await this.merging(git, folder, signal)) return { kind: 'conflict', ...(await clash(signal)), open: true }
    const loose = await this.changes(git, signal)
    if (loose.length > 0) return { kind: 'dirty', files: loose.length }

    const head = await main.read(['rev-parse', '--verify', 'HEAD^{commit}'], { signal })
    if ((await git.run(['merge-base', '--is-ancestor', head, 'HEAD'], { signal })).code === 0) return { kind: 'current' }
    const from = (await this.targetOf(main, signal)) ?? head.slice(0, 10)
    // Where a merge fails, git puts back all that was changed. It keeps what it sees first, and leaves
    // alone what it was told to skip, but not what it was told to take for unchanged.
    const undone = await this.unseen(git, folder, 'put back', signal)
    const files = undone.filter(({ module }) => !module).map(({ name }) => name)
    if (files.length > 0) throw couldBeUndone(files)
    const { moved, ways } = await this.mergeOf(git, head, signal)
    await this.refuseNoIndex(git, folder, signal)
    const { others, links } = await this.inTheWay(git, folder, moved, { signal })
    const lost = new Set([...undone.map(({ name }) => name), ...others])
    if (lost.size > 0) throw wouldBeLost([...lost])
    if (links.length > 0) throw foldersAreLinks(links)
    // Where it only moves forward, git is told as well not to write over what it ignores. It does not go by that otherwise.
    await this.requireRepresentableNames(git, head, signal)
    await this.requireRepresentableNames(git, 'HEAD', signal)
    await this.requireRepresentableNames(git, null, signal)
    // The first command here that writes. A stop keeps it from being started, and does not end it: half of the merge would be left in
    // the worktree, with git's lock on the index. Nothing below is given the stop to hear: the update is carried to its end.
    const merged = await git.run(['merge', '--no-edit', '--no-stat', '--no-overwrite-ignore', '-m', `Merge ${from} into ${branchOf(info.name)}`, head], {
      signal,
      toTheEnd: true,
      timeoutMs: LONG_MS,
      folders: ways
    })
    if (merged.code === 0) return { kind: 'updated', commit: await git.read(['rev-parse', 'HEAD']) }
    if (!(await this.merging(git, folder))) {
      const kept = keptFromMerge(merged.stderr)
      if (kept.length === 0) throw new GitFailed(['merge'], merged)
      throw /Your local changes/.test(merged.stderr) ? wouldBeWrittenOver(kept) : wouldBeLost(kept)
    }
    const found = await clash()
    if (opts.giveUp) await git.read(['merge', '--abort'], { timeoutMs: LONG_MS })
    return { kind: 'conflict', ...found, open: !opts.giveUp }
  }

  /**
   * Brings a worktree's work into the main folder. What is not committed in the worktree is
   * committed first, with `message`. See the top of this file for what is looked at before the
   * main folder is touched. A stop (`signal`) is heard until git is started there. From then on the
   * merge is made, and told as made: what is asked of git after it only looks at the files of the
   * merge (`seenAfter`), hears no stop, and changes nothing of that where it fails. The commit in
   * the worktree and the merge that brings the main folder's commits into it are each carried to
   * their end as well, once git has begun to write for them (`commit`, `update`). Where the stop
   * is heard after one of them was done, this rejects with what was done (`MergeStopped`): the
   * main folder was not touched.
   *
   * What comes over is what the worktree is at. Its state is counted by its own git branch, and by
   * the commits that only the worktree has. So nothing is committed or merged where the person
   * has moved it to another branch, or to no branch at commits that are not all its own
   * (`elsewhere`). With `shown`, the commit its state was shown at, nor where it is at another by
   * now (`moved`). With `onto`, the git branch of the main folder that was shown with it (null for
   * none), nor where the main folder is on another by now; and nothing is merged where it is
   * switched to another at any time until git is asked to merge (`mainMoved`). The worktree is
   * looked at again once what was changed is committed: that commit has to lie on top of the one
   * looked at, as has a merge that brings the main folder's commits in. The merge into the main
   * folder is made by the commit found then, not by a name.
   *
   * Git cannot delete or write a file that another program has open. Where it only could not
   * delete one, it warns, leaves the file, and makes the merge. Where it could not write one, it
   * makes none and ends badly, after it has deleted, brought and written the others. So the files
   * of the merge are looked at once more after the step, whatever git ended with (`seenAfter`),
   * and those that are not as they should be are told with the outcome. Nothing is done to them
   * here.
   */
  merge(info: WorktreeInfo, message: string, signal?: AbortSignal, shown?: string, onto?: string | null): Promise<MergeOutcome> {
    /** What was done in the worktree on the way, for a stop that is heard after it. */
    const done: StepsDone = { commit: null, files: 0, updated: null }
    return this.queued<MergeOutcome>(info.repo, async () => {
      const folder = this.folderOf(info)
      const gone = await this.howGone(info)
      if (gone) return { kind: 'gone', folder: gone }
      const main = this.git.at(info.repo, info.repo)
      const git = this.git.at(info.repo, folder)
      const before = await this.placeOf(git, signal)
      const elsewhere = await this.elsewhere(info, main, before, signal)
      if (elsewhere) return elsewhere
      if (shown !== undefined && before.commit !== shown) return { kind: 'moved' }
      // Looked at before anything is committed, which can take a while as well: the merge is into that branch, or into none.
      const asked = await this.standing(main, signal)
      if (onto !== undefined && !(onto === null ? asked.branch === 'HEAD' : isNamed(asked.branch, onto))) return { kind: 'mainMoved' }
      const pending = await this.commitNow(info, message, signal)
      done.commit = pending.commit
      done.files = pending.files
      if (pending.elsewhere) return pending.elsewhere
      if (pending.unfinished.length > 0 || pending.undecided.length > 0) return { kind: 'unfinished', files: pending.unfinished, undecided: pending.undecided }
      // Looked at again: still on that branch, or on none as before, and at the commit that was made
      // of what was changed, on top of the one it was at, or at that one where nothing was changed.
      const after = await this.placeOf(git, signal)
      if (after.branch !== before.branch || after.commit !== (pending.commit ?? before.commit)) return { kind: 'moved' }
      if (pending.commit !== null && (await this.commitAt(git, signal, `${pending.commit}^1`)) !== before.commit) return { kind: 'moved' }
      if (after.commit === null) {
        // At no commit that git can tell, as before: asked the way it always was here, for what git says of that.
        await git.read(['rev-parse', '--verify', 'HEAD^{commit}'], { signal })
        return { kind: 'moved' }
      }

      const target = await this.targetOf(main, signal)
      if (!target) return { kind: 'detached' }
      if (await this.busy(info.repo)) return { kind: 'busy' }
      const stood = await this.standing(main, signal)
      if (stood.branch !== asked.branch || !isNamed(stood.branch, target)) return { kind: 'mainMoved' }
      const head = stood.commit
      let tip: string = after.commit
      const within = async (older: string, newer: string): Promise<boolean> => (await main.run(['merge-base', '--is-ancestor', older, newer], { signal })).code === 0
      if (await within(tip, head)) return { kind: 'nothing' }

      if (!(await within(head, tip))) {
        // Both have moved on: the main folder's commits go into the worktree first, and a clash is found there.
        const updated = await this.updateNow(info, { giveUp: true }, signal)
        if (updated.kind === 'conflict') return { kind: 'conflict', files: updated.files }
        if (updated.kind === 'elsewhere') return updated
        if (updated.kind !== 'updated') throw new Error(`The worktree could not take the commits of the main folder (${updated.kind}).`)
        done.updated = updated.commit
        // Made on top of the commit that was looked at, and of no other.
        if ((await this.commitAt(git, signal, `${updated.commit}^1`)) !== tip) return { kind: 'moved' }
        tip = updated.commit
      }
      // Counted before the main folder is touched: what fails after the merge, or is stopped then,
      // would have a merge that was made told as an error. `--` ends what is asked: otherwise git
      // looks for a file by the name of the range as well, and fails where the path to that is longer
      // than Windows takes.
      const commits = Number(await main.read(['rev-list', '--count', `${head}..${tip}`, '--'], { signal })) || 0

      // Told as that, and not by the files: all of them are changed to git then.
      await this.refuseNoIndex(main, info.repo, signal)
      const incoming = await main.run(['diff', '--name-status', '-z', ...PLAIN, head, tip], { signal, apart: true })
      if (incoming.code !== 0) throw new GitFailed(['diff'], incoming)
      const files = readNameStatus(incoming.stdout)
      // Names are one to Windows whatever their case.
      const key = (name: string): string => (this.windows ? name.toLowerCase() : name)
      const loose = new Set((await this.changes(main, signal)).map((file) => key(file.path)))
      const inTheWay = new Set(files.filter((file) => loose.has(key(file.path))).map((file) => file.path))
      // A file git ignores is in no list of changes: looked for where the merge would put a new file.
      const linksIn = linksOnce()
      for (const file of files) {
        const lying = file.change === 'added' ? await this.lyingAt(main, info.repo, file.path, linksIn, signal) : null
        if (lying) inTheWay.add(lying)
      }
      const { others, links } = await this.inTheWay(main, info.repo, await this.between(main, head, tip, signal), { guarded: true, signal })
      for (const other of others) inTheWay.add(other)
      if (inTheWay.size > 0) return { kind: 'blocked', files: [...inTheWay].sort() }
      if (links.length > 0) return { kind: 'linked', folders: links }

      // Git is told as well not to write over what it ignores, which it does unasked: what the look above missed stops the merge here.
      // A stop keeps it from being started, and does not break it off: half of the merge would be left in the main folder.
      await this.requireRepresentableNames(main, tip, signal)
      await this.requireRepresentableNames(main, head, signal)
      await this.requireRepresentableNames(main, null, signal)
      // What the merge does to the files, and which of them are not as committed by now, is read before anything is done:
      // they are looked at again once git was asked to make it.
      const touched = await this.touchedBy(main, head, tip, signal)
      const was = await this.notAsCommitted(main, touched.all, signal)
      if (!(await this.stillStands(main, stood, signal))) return { kind: 'mainMoved' }
      const moved = await main.run(['merge', '--ff-only', '--no-stat', '--no-overwrite-ignore', tip], { signal, toTheEnd: true, timeoutMs: LONG_MS })
      // What git keeps, it names before it writes anything: nothing was touched then.
      const kept = moved.code === 0 ? [] : keptFromMerge(moved.stderr)
      if (kept.length > 0) return { kind: 'blocked', files: kept }
      // From here on no stop is heard, and nothing is done but to look: whatever fails in it changes nothing of what git did.
      // Where git ended badly, the commit that the main folder is at tells whether the merge was made all the same.
      const now = moved.code === 0 ? tip : await main.read(['rev-parse', '--verify', 'HEAD^{commit}']).catch(() => null)
      if (now !== tip && now !== head) throw new GitFailed(['merge'], moved)
      const seen = await this.seenAfter(main, info.repo, touched, was, now === tip)
      // The merge is made: whoever asked is told of it, and keeps what takes it back.
      if (now === tip) return { kind: 'merged', before: head, after: tip, target, files, commits, ...seen }
      // Git made none. Where it had changed files by then, or that cannot be told, it is said with them.
      if (seen.left === undefined && seen.unchecked === undefined) throw new GitFailed(['merge'], moved)
      return { kind: 'failed', detail: (moved.stderr.trim() || moved.stdout.trim()).slice(-1000), ...seen }
    }).catch((err: unknown) => {
      // A stop is told as that only where it kept git from being started, or ended a command that reads. So the main folder was not
      // touched, and each step in the worktree was either not begun or carried to its end.
      throw signal?.aborted && isStop(err) && (done.commit !== null || done.updated !== null) ? new MergeStopped(done) : err
    })
  }

  /**
   * What lies in the main folder where a merge would put the new file `file` and is none of
   * git's: a file, or a link, at the path itself or where a folder above it would have to be.
   * Null where the way is free; where git keeps what lies there (a file that is moved, or renamed
   * in nothing but the case of its letters); and where a folder lies at the path, which is left
   * for git to judge.
   */
  private async lyingAt(main: GitAt, repo: string, file: string, linksIn: (folder: string) => LinksTold, signal?: AbortSignal): Promise<string | null> {
    const parts = file.split('/')
    for (let depth = 1; depth <= parts.length; depth++) {
      const at = path.join(repo, ...parts.slice(0, depth))
      const stat = await fs.lstat(at).catch(() => null)
      if (!stat && !(await isHiddenLink(at))) return null
      if (stat && (await isOwnFolder(at, stat, linksIn))) continue
      const found = parts.slice(0, depth).join('/')
      const kept = await main.run(['ls-files', '-z', '--', `:(literal${this.windows ? ',icase' : ''})${found}`], { signal })
      return kept.code === 0 && kept.stdout === '' ? found : null
    }
    return null
  }

  /** Whether the main folder is in the middle of something of its own that a merge must not walk into. */
  private async busy(repo: string): Promise<boolean> {
    const marks = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply']
    for (const mark of marks) if (await lies(path.join(repo, '.git', mark))) return true
    return false
  }

  /**
   * Takes a merge back: the main folder goes back to the commit it was at before. Only while it
   * is still where the merge left it: at that commit, and on the git branch that took the merge.
   * On another branch that stands at the same commit, the step back would move that branch and
   * leave the merge where it is. That is looked at first, and once more just before git is asked
   * to go back (`stillStands`). What is changed in the main folder and not committed stays, and
   * stops the step where it is in the way. So does what git ignores there, which git would write
   * over, or delete. The worktree keeps its commits.
   *
   * Git cannot delete or write a file that another program has open. Where it only could not
   * delete one, it warns, leaves the file, and ends as if all was done. Where it could not write
   * one, it ends badly, after it has deleted and written others. So the files of the merge are
   * looked at once more after the step, whatever git ended with (`seenAfter`), and those that
   * are not as they should be are told with the outcome. Nothing is done to them here.
   */
  undo(repo: string, merged: { before: string; after: string; target: string }, signal?: AbortSignal): Promise<UndoOutcome> {
    return this.queued(repo, async () => {
      const main = this.git.at(repo, repo)
      if ((await this.targetOf(main, signal)) !== merged.target) return { kind: 'moved' }
      const stood = await this.standing(main, signal)
      if (stood.commit !== merged.after || !isNamed(stood.branch, merged.target)) return { kind: 'moved' }
      // For this, git takes a file for changed as soon as it was written anew, whatever is in it, unless
      // it has looked at it before. It ends with 1 where one has changed: that stops it below where it
      // is in the way. Where there is no index, it makes none.
      const looked = await main.run(['update-index', '--refresh', '--ignore-submodules'], { signal, timeoutMs: LONG_MS })
      if (looked.code !== 0 && looked.code !== 1) throw new GitFailed(['update-index'], looked)
      const moved = await this.between(main, merged.after, merged.before, signal)
      await this.refuseNoIndex(main, repo, signal)
      const { others, links } = await this.inTheWay(main, repo, moved, { signal })
      if (others.length > 0) return { kind: 'inTheWay', files: others }
      if (links.length > 0) return { kind: 'linked', folders: links }
      await this.requireRepresentableNames(main, merged.before, signal)
      // What going back does to the files, and which of them are not as committed by now, is read before anything is done:
      // they are looked at again once git was asked to go back.
      const touched = await this.touchedBy(main, merged.after, merged.before, signal)
      const was = await this.notAsCommitted(main, touched.all, signal)
      if (!(await this.stillStands(main, stood, signal))) return { kind: 'moved' }
      // The one command here that writes. A stop keeps it from being started, and does not end it: half of the step back
      // would be left in the main folder. Nothing after it is given the stop to hear.
      const back = await main.run(['reset', '--keep', merged.before], { signal, toTheEnd: true, timeoutMs: LONG_MS })
      const seen = await this.seenAfter(main, repo, touched, was, back.code === 0)
      if (back.code !== 0) return { kind: 'blocked', detail: (back.stderr.trim() || back.stdout.trim()).slice(-1000), ...seen }
      return { kind: 'undone', ...seen }
    })
  }

  /** What git does to the files as it goes from the commit `from` to the commit `to`: read from the two. Modules are no files of the main folder. */
  private async touchedBy(git: GitAt, from: string, to: string, signal?: AbortSignal): Promise<Touched> {
    const listed = await git.run([...COMPARED, from, to, '--'], { signal, apart: true })
    if (listed.code !== 0) throw new GitFailed(['diff'], listed)
    const touched: Touched = { all: new Set(), goes: [], stays: new Set() }
    // For each: a colon and the two kinds, the two objects, and a letter. After that, the path.
    const told = listed.stdout.split('\0')
    for (let i = 1; i < told.length; i += 2) {
      const [was, is] = told[i - 1].slice(1).split(' ')
      if (was === MODULE || is === MODULE) continue
      const name = told[i]
      touched.all.add(name)
      if (is === NOTHING) touched.goes.push(name)
      else for (let at = name.toLowerCase(); at; at = aboveOf(at)) touched.stays.add(at)
    }
    return touched
  }

  /** The paths among some that are not as the last commit has them, each with the two letters that `git status` has for it. */
  private async notAsCommitted(git: GitAt, among: ReadonlySet<string>, signal?: AbortSignal): Promise<Map<string, string>> {
    const listed = await git.run(STATUS, { signal, only: (_entry, bytes) => among.has(bytes.subarray(3).toString('utf8')) })
    if (listed.code !== 0) throw new GitFailed(STATUS, listed)
    const found = new Map<string, string>()
    for (const entry of listed.stdout.split('\0')) if (entry.length >= 4) found.set(entry.slice(3), entry.slice(0, 2))
    return found
  }

  /**
   * What is seen of the files that a step of the main folder touches (`touched`), once git was
   * asked to make it: a merge, or the going back that takes one away. They are only looked at:
   * nothing is done to any, and no stop is heard, as this belongs to the step that git has just
   * made.
   *
   * Where git made the step (`done`), every file of it that git tells as changed, or as not its
   * own, is not as the commit gone to has it. Nor is what that commit does not have and still
   * lies there: git tells nothing of it where a rule ignores it, so that each such place is
   * looked at. Not where that commit has something at the place, a file whose name differs in the
   * case of its letters alone, or a folder: that is what lies there. Nor by a name that Windows
   * reads in a way of its own, by which git wrote nothing (`core.protectNTFS`, which every
   * command is given). Only what is plainly not there is taken for gone.
   *
   * Where git did not make it, it had touched nothing, or it ended half-way: the files that it
   * tells of otherwise than before the step (`was`) are those that it had changed by then.
   *
   * Nothing is looked for behind a link, and nothing that git tells of behind one is told as a
   * file of the step: it lies in another folder, and somebody who is told its name could delete
   * it there. The folders on the way are asked now what they are, not as they were before the
   * step. Where it cannot be looked, that is told instead of nothing (`unchecked`), in English
   * for a model that asked for the step and in the language of the app for the person.
   */
  private async seenAfter(main: GitAt, repo: string, touched: Touched, was: ReadonlyMap<string, string>, done: boolean): Promise<UndoSeen> {
    const left = new Set<string>()
    let unchecked: Unlooked | undefined
    const lying = lyingIn(repo)
    let looks = 0
    /** Each look holds everything else up. */
    const pause = async (): Promise<void> => {
      if (++looks % 200 === 0) await new Promise((resolve) => setImmediate(resolve))
    }
    /** What is said of a place on the way to a file that is no folder of the main folder, or cannot be told. */
    const unseen = (at: string, what: Lying): void => {
      const place = lineTold(at, 200)
      unchecked ??=
        what === 'unknown'
          ? { said: `It cannot be told what ${place} is by now.`, told: ui('看不出 {0} 现在是什么。', place) }
          : { said: `${place} is a link or the like by now, and the app does not look for files behind it.`, told: ui('{0} 现在是链接或类似的东西，应用不经过它去看里面的文件。', place) }
    }
    try {
      for (const [name, letters] of await this.notAsCommitted(main, touched.all)) {
        if (!done && was.get(name) === letters) continue
        await pause()
        const at = reachedOn(name, lying)
        const what = at === name ? null : lying(at)
        if (what === 'something' || what === 'unknown') unseen(at, what)
        else left.add(name)
      }
    } catch (err) {
      // In English for a model that asked for the step, and in the error's own words for the person, where it has some.
      const words = (said: unknown): string => lineTold(said instanceof Error ? said.message : String(said), 400)
      unchecked = { said: words(err), told: words(saidToPerson(err)) }
    }
    if (done) {
      for (const name of touched.goes) {
        if (left.has(name) || leadsOut(name) || touched.stays.has(name.toLowerCase())) continue
        await pause()
        const at = reachedOn(name, lying)
        const what = lying(at)
        if (what === 'nothing' || (at !== name && what === 'file')) continue
        if (at === name && what !== 'unknown') left.add(name)
        else unseen(at, what)
      }
    }
    return {
      ...(left.size > 0 ? { left: [...left].sort().map((name) => lineTold(name, 200)) } : {}),
      ...(unchecked === undefined ? {} : { unchecked })
    }
  }

  /**
   * Takes a worktree away: its folder, and its git branch. One that holds work the main folder
   * does not have is left alone and told of, unless `discard` says to throw that work away.
   *
   * The app deletes the folder itself. A link in it goes as a link, such as a junction to
   * `node_modules`: nothing behind it is touched (delete-folder.ts). A folder that was left of a
   * worktree earlier goes the same way, unless it holds files, which are then nobody's that git
   * knows of: those go only on a yes as well, and are told as files left in it (`left`), not as
   * changes. On the person's yes a lock of theirs goes first, from a worktree that stands or one
   * that is one no more alike (`unlockFirst`). Where something cannot be deleted, what is left is
   * the worktree still, and the files that are gone are changes to git.
   *
   * Then git is made to forget this worktree, and no other (`forget`).
   *
   * Where the path of the worktree goes by way of a link, nothing is done at all (`refuseLinked`).
   * Nor is anything where the repository is not looked at, or another conversation works in the
   * worktree than those that are being deleted (`leaving`), whatever `discard` says: that is told
   * (`stays`). A new worktree can have been given the name of an old one that is gone, and nothing
   * tells for which of their conversations it was made (worktree-users.ts).
   */
  remove(info: WorktreeInfo, opts: { discard?: boolean; leaving?: readonly string[] } = {}, signal?: AbortSignal): Promise<RemoveOutcome> {
    return this.inTurn(info.repo, async () => {
      const leaving = opts.leaving ?? []
      const stays = await this.stays(info, leaving)
      if (stays) return stays
      await this.refuseLinked(info)
      const main = this.git.at(info.repo, info.repo)
      const folder = this.folderOf(info)
      const print = await printOf(folder)
      const found = await this.find(info)
      const { gone } = found
      // The changes come last of all that is asked for, as git has them before it deletes a worktree:
      // a file can be saved at any moment, and is not seen any more after that. Who works in it is
      // asked again right before, as all else can have taken seconds. Nothing has been touched yet.
      const held = opts.discard ? null : await this.held(info, found, signal)
      const working: { by: TreeUser | null } = { by: null }
      const before = async (): Promise<void> => {
        working.by = await this.usedBy(info, leaving)
      }
      const last: LastLook = { before, discard: held === null, missed: held?.missed ?? [], tip: null, own: null }
      const state = await this.stateUnlessBare(info, gone, signal, last)
      if (working.by) return { kind: 'used', by: working.by }
      if (!state) {
        await this.dropEmptyHolders(info.repo)
        return { kind: 'removed' }
      }
      const kept = held && keptBy(state, await this.filesLeft(folder, gone, print), { ...held, missed: last.missed })
      if (kept) return kept
      if (opts.discard) {
        // Their yes to throwing the work away is their word for a worktree they locked as well.
        await this.unlockFirst(main, found.paths, signal)
        const by = await this.usedBy(info, leaving)
        if (by) return { kind: 'used', by }
      }
      await this.refuseUnchecked(info.repo)
      if (gone !== 'missing') await this.refuseLinked(info)
      // Only a folder goes: what a worktree was is one, and a file by its name is somebody's. So is a
      // folder where there was none before, or another one was. That is asked right before it goes.
      const isFolder = gone !== 'missing' && (await unlessGone(folder, fs.lstat(folder)))?.isDirectory() === true
      if (isFolder && !(await this.isStill(folder, print))) throw otherFolder(folder)
      if (isFolder) {
        // Git finds out what is gone as long as its own file is there, so that one goes last.
        await deleteFolder(folder, print, '.git').catch((err: unknown) => {
          throw notDeleted(err, folder) ?? err
        })
      }
      // That can have taken minutes: nothing more is done where the repository is not looked at by now.
      await this.refuseUnchecked(info.repo)
      // Git deletes no branch that a worktree it knows is on. That can be another one, such as a
      // copy of this one. Then the branch stays. It is told with the place of that worktree. And it
      // goes only with the commits that were counted: somebody can have committed there since then.
      const branch = branchOf(info.name)
      if ((await this.forget(main, folder, found.paths, signal, last.own)) && last.tip !== null) {
        const told = await main.read(['for-each-ref', '--format=%(refname) %(objectname) %(worktreepath)', `refs/heads/${branch}`], { signal })
        if (told.split(/\r?\n/).includes(`refs/heads/${branch} ${last.tip} `)) await main.read(['branch', '-D', branch], { signal })
      }
      await this.dropEmptyHolders(info.repo)
      return { kind: 'removed' }
    })
  }

  /**
   * Refuses to take a worktree away where its path goes by way of a link, whatever is left of it
   * and whatever the person said to throwing work away. Asked before anything is looked at there,
   * or unlocked: nothing has been touched yet, and that is what is said. The way out is in the
   * person's hands, and once the link is gone the worktree goes as one whose folder is missing.
   */
  private async refuseLinked(info: WorktreeInfo): Promise<void> {
    const link = await linkAmong(foldersTo(this.folderOf(info)))
    if (link) throw notDeletedThere(info.name, link)
  }

  /**
   * What a worktree that is to be taken away is found to be (`Found`). Git deletes no worktree
   * where what it keeps of one does not name that folder as its place: it is not that one. Nor can
   * it be told which one it is where git keeps two of that place (`placeIn`). So its folder is
   * taken for what was left of one, and git is not asked what has changed there. Where what it
   * keeps of one is not there at all, git refuses to be run in the folder, and that is said
   * (`Git.at`): it can come back.
   */
  private async find(info: WorktreeInfo): Promise<Found> {
    const folder = this.folderOf(info)
    const gone = await this.howGone(info)
    const paths = await this.pathsOf(folder)
    const record = gone === null ? await this.recordThere(info) : gone === 'left' ? await recordOf(info.repo, folder, this.windows) : null
    const place = record && (await placeIn(record, info.repo, folder))
    if (place) return { gone, record, paths: [...paths, place] }
    return { gone: gone ?? (record && (await lies(record)) ? 'left' : null), record, paths }
  }

  /**
   * What git keeps of a worktree (its record), where its folder was just found to be one. Its
   * `.git` file names that, and can be held by now. Nothing that only the record tells of would
   * count without it. So that is thrown.
   */
  private async recordThere(info: WorktreeInfo): Promise<string> {
    const folder = this.folderOf(info)
    const record = await recordOf(info.repo, folder, this.windows)
    if (record === null) throw unreadable(path.join(folder, '.git'))
    return record
  }

  /**
   * What can keep a worktree from being taken away besides what its state tells (`keptBy`). The
   * lock is asked for of one that is one no more as well: git keeps a locked one, and its git
   * branch, until it is unlocked. So is the one in what the folder itself names. And so are modules
   * in what git keeps of it, which goes with it.
   */
  private async held(info: WorktreeInfo, { gone, record, paths }: Found, signal?: AbortSignal): Promise<Held> {
    const folder = this.folderOf(info)
    const git = this.git.at(info.repo, folder)
    const unseen = gone ? [] : await this.unseen(git, folder, 'taken away', signal)
    const known = gone ? [] : await this.modulesIn(git, signal)
    const records = gone ? await recordsAt(info.repo, paths, this.windows) : null
    const modules = records ? (await Promise.all(records.map(keepsModules))).includes(true) : await this.holdsModules(folder, record, known, git, signal)
    const uncounted = (await Promise.all((records ?? (record === null ? [] : [record])).map(keepsRefTable))).includes(true)
    const missed = gone ? [] : await this.missed(folder, known, git, signal)
    const locked = async (): Promise<string | null> => {
      const listed = await this.lockOf(this.git.at(info.repo, info.repo), paths, signal)
      return listed?.reason ?? (record === null ? null : lockIn(record))
    }
    const lock = await locked().then(
      (reason) => () => reason,
      (err: unknown) => () => {
        throw err
      }
    )
    return { unseen, modules, uncounted, missed, lock }
  }

  /**
   * What git for Windows does not find in a worktree (missed-files.ts). Elsewhere, it finds nearly
   * all. It is asked first which folders it ignores by a rule for them: what is in those goes
   * unasked. Those with another repository in them, which it tells as changed, and modules are
   * asked about anyway. So none of them is gone into. Where rules cannot be read, such as while
   * another program holds them, nobody knows which ones that are, and that is thrown.
   */
  private async missed(folder: string, modules: readonly string[], git: GitAt, signal?: AbortSignal): Promise<string[]> {
    if (process.platform !== 'win32') return []
    let passed = new Set<string>()
    const only = (_entry: string, bytes: Buffer): boolean => {
      const entry = bytes.toString('latin1')
      if (/^(?:!!|\?\?) /.test(entry) && entry.endsWith('/')) passed.add(entry.slice('!! '.length, -1))
      return false
    }
    const args = [...STATUS, '--ignored=matching']
    const look = (): Promise<GitResult> => {
      // Without some of the rules, git can ignore more. So none of that is kept for the next look.
      passed = new Set(modules.map((name) => Buffer.from(name).toString('latin1')))
      return git.run(args, { signal, only, longPaths: true })
    }
    const { listed, held } = await lookByRules(folder, look)
    if (listed.code !== 0) throw new GitFailed(args, listed)
    if (held.length > 0) throw unreadable(path.join(folder, held[0]))
    return missedFiles(folder, passed, LEFT_COUNTED)
  }

  /** The modules that git knows in a folder, by their paths. */
  private async modulesIn(git: GitAt, signal?: AbortSignal): Promise<string[]> {
    const listed = await git.run(['ls-files', '-s', '-z'], { signal, only: (entry) => entry.startsWith(`${MODULE} `) })
    if (listed.code !== 0) throw new GitFailed(['ls-files'], listed)
    return [...new Set(listed.stdout.split('\0').filter(Boolean).map(pathIn))]
  }

  /**
   * The files of a worktree that git was told not to look at, and that are changed, or may be. Git
   * tells of no change in them, commits none, and takes a worktree away with them, unasked
   * (`taken away`). It can be told so of a file (`git update-index --assume-unchanged` or
   * `--skip-worktree`), and by `core.ignoreStat` of every file that is checked out; that stays so
   * when the setting is gone. It is left as it is: that can be the person's way to keep something
   * out of every commit.
   *
   * Where a merge fails, git puts them back, but for those it was told to skip (`put back`,
   * `couldBeUndone`). It takes away whatever else is in their place, or in that of a folder above
   * them, with all that is in there, and all that a junction leads to. It goes by a junction above
   * them as well. So anything there counts for this. For a module, marked or not, only a file
   * counts: the folder there is left as it is, and so is a junction.
   *
   * What lies there is compared with what git keeps, as git would take it in, and as it is: some
   * files are kept with line ends that git would change. No filter is started for that, so one
   * that has a filter may be changed. So may one that cannot be read. Nothing is lost with a file
   * that is not there, as most are not where only some folders are checked out.
   */
  private async unseen(git: GitAt, folder: string, as: 'taken away' | 'put back', signal?: AbortSignal): Promise<Unseen[]> {
    const lying = lyingIn(folder)
    // Each entry: the mark, the kind, the object, which version it is, a tab, the path.
    const only = (entry: string): boolean => {
      const name = pathIn(entry)
      if (as === 'taken away') return MARKED.test(entry) && !['nothing', 'folder'].includes(lying(name))
      const module = entry.split(' ')[1] === MODULE
      const what = module || UNCHANGED.test(entry) ? lying(reachedOn(name, lying)) : 'nothing'
      return module ? what === 'file' : what !== 'nothing'
    }
    const listed = await git.run(['ls-files', '-v', '-s', '-z'], { signal, only })
    if (listed.code !== 0) throw new GitFailed(['ls-files'], listed)
    const marked = listed.stdout
      .split('\0')
      .filter(Boolean)
      .map((entry) => {
        const [, kind, id] = entry.split(' ')
        const module = as === 'put back' && kind === MODULE
        return { name: module ? reachedOn(pathIn(entry), lying) : pathIn(entry), id, module }
      })
    // Git is given the names line by line. It would take a quote at the beginning for the first of
    // two, and what comes before a line end for a part of that.
    const files = marked.filter(({ name }) => lying(name) === 'file' && !/^"|\n|\r$/.test(name))
    if (files.length === 0) return marked
    const told = await git.run(['check-attr', '-z', '--stdin', 'filter'], { signal, input: files.map(({ name }) => `${name}\0`).join('') })
    if (told.code !== 0) throw new GitFailed(['check-attr'], told)
    // For each: the path, the attribute, and what it is.
    const attributes = told.stdout.split('\0')
    const unfiltered = files.filter((_file, i) => ['unspecified', 'unset'].includes(attributes[i * 3 + 2]))
    const same = new Set(unfiltered.map(({ name }) => name))
    for (const { name } of await this.differing(git, await this.differing(git, unfiltered, [], signal), ['--no-filters'], signal)) same.delete(name)
    return marked.filter(({ name }) => !same.has(name))
  }

  /**
   * How many files are in what was left of a worktree. Nothing else tells of them, so they are
   * counted last, as the changes are otherwise. What else lies there by then is not gone into.
   */
  private async filesLeft(folder: string, gone: GoneFolder | null, print: string | null): Promise<number> {
    if (gone !== 'left') return 0
    if (!(await this.isStill(folder, print))) throw otherFolder(folder)
    return filesIn(folder)
  }

  /**
   * Whether a worktree holds anything of modules that would be lost with it. They have settings of
   * their own, so git is not run in them, and their changes are in none of the lists. So whatever
   * lies in the place of one counts, but for an empty folder, and for a link, which goes by itself.
   * So does what git keeps of them with the worktree (`keepsModules`). Git itself does not take
   * away such a worktree unasked. Nor one where another commit of a module, or none any more, is to
   * go into the next commit.
   */
  private async holdsModules(folder: string, record: string | null, modules: readonly string[], git: GitAt, signal?: AbortSignal): Promise<boolean> {
    if (record !== null && (await keepsModules(record))) return true
    const lying = lyingIn(folder)
    const holds = (name: string): boolean => {
      const what = lying(name)
      if (what !== 'folder') return what === 'file' || what === 'unknown'
      return holdsAny(path.join(folder, ...name.split('/')))
    }
    if (modules.some(holds)) return true
    // Asked of the index and the last commit alone, so that no module is looked into. Where no
    // commit is named, git takes a branch that has none yet for one with nothing in it.
    const args = [...COMPARED, '--cached', '--']
    const staged = await git.run(args, { signal, only: (entry) => MODULE_MOVED.test(entry) })
    if (staged.code !== 0) throw new GitFailed(args, staged)
    return staged.stdout !== ''
  }

  /**
   * What a merge of `head` does to the paths in a worktree, and the folders that git can go by way
   * of for it (`waysOfMerge`). Git works out the merge for that, and touches no file. What the
   * main folder has added does not tell it all. What one side adds to a folder comes into another
   * one where the other side has renamed it. What only the worktree has deleted can come back. And
   * a file and a folder that clash by their name are put beside each other by another.
   */
  private async mergeOf(git: GitAt, head: string, signal?: AbortSignal): Promise<{ moved: Moved[]; ways: string[] }> {
    // Where it only moves forward, git compares nothing.
    if ((await git.run(['merge-base', '--is-ancestor', 'HEAD', head], { signal })).code === 0) return { moved: await this.between(git, 'HEAD', head, signal), ways: [] }
    const ways = await this.waysOfMerge(git, head, signal)
    const merged = await git.run(['merge-tree', '--write-tree', '--no-messages', '--name-only', '-z', 'HEAD', head], { signal, timeoutMs: LONG_MS, folders: ways })
    // Git ends so where it does not know how to, as before 2.38. With 1, it ends where something clashes.
    if (merged.code === 129) throw tooOldToMerge()
    if (merged.code !== 0 && merged.code !== 1) throw new GitFailed(['merge-tree'], merged)
    return { moved: await this.between(git, 'HEAD', merged.stdout.split('\0')[0], signal), ways }
  }

  /**
   * The folders that git can go by way of in a worktree as it merges `head` there (`waysBetween`).
   *
   * Git compares both sides with their merge base. Where there are several, it first merges those
   * one after the other, each by the merge bases that it has with what came of the ones before.
   * Those are among the merge bases of any two of them, and git can have to merge them first in
   * the same way. What is the same in all of these commits is also the same in what came of some
   * of them, so git compares nothing of it. And what is not the same in all of them differs
   * between `HEAD` and one of the others. So `HEAD` is compared with each.
   *
   * A path can have folders that Windows takes for others, or of which nobody can tell which ones
   * git goes by. Nothing is merged where one of the two sides has it, or where it can lead out of
   * the worktree. Of one that only older commits have, as much is looked at as can be told. Those
   * commits stay as they are, and otherwise nothing could be merged once such folders were renamed,
   * as the person is told to do (`saidOfCoding`).
   *
   * Where a side has renamed a folder, git puts what the other adds to that into the new one, and
   * makes more folders there that are in none of the commits. What lies there is looked at once
   * git has worked out the merge (`inTheWay`), and not before that.
   */
  private async waysOfMerge(git: GitAt, head: string, signal?: AbortSignal): Promise<string[]> {
    if (!this.windows) return []
    const until = Date.now() + LONG_MS
    /** There can be any number of commits to go through. */
    const inTime = (): void => {
      if (Date.now() > until) throw tookTooLong(LONG_MS)
    }
    const commits = new Set([head])
    let level = ['HEAD', head]
    while (level.length > 1) {
      const bases = new Set<string>()
      for (const [i, one] of level.entries()) {
        for (const other of level.slice(i + 1)) {
          inTime()
          const listed = await git.run(['merge-base', '--all', one, other], { signal })
          // It ends with 1 where they have none.
          if (listed.code !== 0 && listed.code !== 1) throw new GitFailed(['merge-base'], listed)
          for (const base of listed.stdout.split(/\r?\n/).filter(Boolean)) bases.add(base)
        }
      }
      for (const base of bases) commits.add(base)
      level = [...bases]
    }
    const folders = new Set<string>()
    const lost = new Set<string>()
    for (const commit of commits) {
      inTime()
      const { folders: found, odd } = await this.waysBetween(git, ['HEAD', commit], signal)
      for (const folder of found) folders.add(folder)
      for (const { name, was, out } of odd) if (out || was !== NOTHING || commit === head) lost.add(name)
    }
    if (lost.size > 0) throw wouldBeLost([...lost])
    return [...folders]
  }

  /**
   * The folders that git can go by way of in a worktree as it compares two commits, which
   * `compared` names as `git diff` takes them. Where it compares what is in two files, it looks
   * for attributes (`.gitattributes`) in all the folders on the way to each, whatever lies there by
   * now, and goes by any link there. No index has to tell of them. It compares nothing that is the
   * same in both commits. So these are the folders on the way to all that differs. A module is one
   * itself, as git can look into it.
   *
   * `odd` are the paths that git goes to by way of other folders than those in them, or may do so.
   * Git takes no path from a commit into an index that leads out of the folder, or that Windows
   * takes for another one (`leadsOut`), but compares what is there. Of such a path, these are the
   * folders that Windows takes its own for (`readByWindows`). And it cannot be told which folder
   * git goes by for a name that is not in UTF-8 (`foldersTold`): these are the folders up to that.
   *
   * On anything but Windows, there are none of all these: no path leads to another computer there.
   */
  private async waysBetween(git: GitAt, compared: readonly string[], signal?: AbortSignal): Promise<{ folders: string[]; odd: Odd[] }> {
    if (!this.windows) return { folders: [], odd: [] }
    const folders = new Set<string>()
    const odd: Odd[] = []
    let kinds: string[] = []
    // For each, a colon and the two kinds, and more. After that, the path.
    const only = (entry: string, bytes: Buffer, before: number): boolean => {
      if (before % 2 === 0) {
        kinds = entry.slice(1).split(' ')
        return false
      }
      const [was, is] = kinds
      const way = was === MODULE || is === MODULE ? bytes : bytes.subarray(0, Math.max(bytes.lastIndexOf('/'), 0))
      let told = way
      while (!isUtf8(told)) told = told.subarray(0, Math.max(told.lastIndexOf('/'), 0))
      const leads = way.length > 0 && leadsOut(way.toString('utf8'))
      addFolders(folders, leads ? (readByWindows(told.toString('utf8')) ?? '') : told.toString('utf8'), true)
      if (leads || told.length < way.length) odd.push({ name: entry, was, is, out: leads && readByWindows(way.toString('utf8')) === null })
      return false
    }
    const listed = await git.run([...COMPARED, ...compared, '--'], { signal, apart: true, only })
    if (listed.code !== 0) throw new GitFailed(['diff'], listed)
    return { folders: [...folders], odd }
  }

  /** The paths that only one of two commits has, and the modules that changed. */
  private async between(git: GitAt, from: string, to: string, signal?: AbortSignal): Promise<Moved[]> {
    const listed = await git.run([...COMPARED, '--diff-filter=ADMT', from, to], { signal, apart: true })
    if (listed.code !== 0) throw new GitFailed(['diff'], listed)
    const moved: Moved[] = []
    // For each: a colon and the two kinds, the two objects, and a letter. After that, the path.
    const told = listed.stdout.split('\0')
    for (let i = 1; i < told.length; i += 2) {
      const [was, is] = told[i - 1].slice(1).split(' ')
      if (was === MODULE || was === NOTHING || is === NOTHING) moved.push({ name: told[i], was, is })
    }
    return moved
  }

  /**
   * What would be lost in a folder as git goes from one commit to another there.
   *
   * `others` is what lies where something would come, or where a folder on the way there would have
   * to be, and is none of git's. Git stops for what it does not know. What it ignores, it writes
   * over, or takes away with all that is in it. A folder that git keeps nothing in is told as a
   * whole, with `/` at its end. In any other one, git's own files have to stay. Something is git's
   * own by the name that git keeps, as git finds it: whatever the case of its letters, and by its
   * short name on Windows.
   *
   * The folder of a module holds another repository, and nothing in it is git's own. Git leaves it
   * as it is where a module comes, changes or goes. Where anything else comes in its place, git
   * takes it away with all that is in there. What is no folder, it takes away for a module.
   *
   * A link is told in any case. Git takes a junction for a folder. It writes to where that leads, and
   * as it takes one away, it deletes all that is in there first. It can be told from a symbolic link
   * by nothing here, so none on Windows is git's own. Elsewhere, there are only symbolic links, and
   * git takes away the link alone. No link is gone by for this (`lyingIn`), and what cannot be told
   * is told as well.
   *
   * `links` are those in the place of a folder that git keeps files in: a person can have put it
   * elsewhere, with a junction there. What is only changed in it is changed there. Where something
   * would come, git does not see all that it would write over. And with a file that goes, git tries
   * to take the folder away, which on Windows takes a junction whatever it leads to. These are told
   * by themselves: it is of no use to move one out of the way.
   *
   * `guarded`: git only moves forward, and is told not to write over what it ignores. So it looks
   * at each place where something new would come, and at what is in a folder there. It does so by
   * way of any junction, and where it finds no file, it still takes the junction away. Nor does it
   * look at what is in the place of a module.
   */
  private async inTheWay(
    git: GitAt,
    folder: string,
    moved: readonly Moved[],
    { guarded = false, signal }: { guarded?: boolean; signal?: AbortSignal }
  ): Promise<{ others: string[]; links: string[] }> {
    const lying = lyingIn(folder)
    const places = new Map<string, Lying>()
    const lies = (name: string): Lying => {
      const known = places.get(name) ?? lying(name)
      places.set(name, known)
      return known
    }
    let looks = 0
    /** Each look holds everything else up. */
    const pause = async (): Promise<void> => {
      if (++looks % 200 === 0) await new Promise((resolve) => setImmediate(resolve))
    }
    const found = new Set<string>()
    const others = new Set<string>()
    const links = new Set<string>()
    for (const { name, was, is } of moved) {
      await pause()
      const at = reachedOn(name, lies)
      if (is !== NOTHING) {
        const what = lies(at)
        if (guarded && was !== MODULE && what !== 'folder') continue
        if (what !== 'nothing' && (what !== 'folder' || is !== MODULE)) found.add(at)
      } else if (this.windows && (at !== name || was === MODULE) && lies(at) === 'something') {
        // Only a junction would go with it: the one above it, or the one in the place of a module.
        if (at === name) others.add(at)
        else links.add(at)
      }
    }
    const told = (): { others: string[]; links: string[] } => ({ others: [...others].sort(), links: [...links].sort() })
    if (found.size === 0) return told()

    const key = (name: string): string => name.toLowerCase()
    const wanted = new Set([...found].map(key))
    /** What git keeps at these places, and in these folders, and the folders that it keeps something in. To some systems, names are one whatever their case. */
    const kept = new Map<string, string[]>()
    const holders = new Set<string>()
    // Each entry: the kind, the object, which version it is, a tab, the path.
    const only = (entry: string): boolean => {
      const name = pathIn(entry)
      let at = name
      while (at && !wanted.has(key(at))) at = aboveOf(at)
      if (at && !entry.startsWith(MODULE)) kept.set(key(name), [...(kept.get(key(name)) ?? []), name])
      if (at) for (let one = aboveOf(name); one && !holders.has(key(one)); one = aboveOf(one)) holders.add(key(one))
      return false
    }
    const listed = await git.run(['ls-files', '-s', '-z'], { signal, only })
    if (listed.code !== 0) throw new GitFailed(['ls-files'], listed)
    /** What tells what lies at a path apart from anything else. */
    const identityOf = (name: string): Promise<string | null> =>
      fs.lstat(path.join(folder, ...name.split('/')), { bigint: true }).then(({ dev, ino }) => `${dev} ${ino}`, () => null)
    const isKept = async (name: string): Promise<boolean> => {
      const names = kept.get(key(name)) ?? []
      if (names.includes(name)) return true
      const identity = await identityOf(name)
      const same = await Promise.all(names.map(identityOf))
      return identity !== null && same.includes(identity)
    }
    /** What lies at a path, or in the folder there, and is none of git's. */
    const othersAt = async (at: string): Promise<string[]> => {
      await pause()
      const what = lying(at)
      if (what === 'nothing') return []
      if ((what === 'file' || (what === 'something' && !this.windows)) && (await isKept(at))) return []
      if (what === 'something' && holders.has(key(at))) {
        links.add(at)
        return []
      }
      if (what !== 'folder') return [at]
      const names = await fs.readdir(path.join(folder, ...at.split('/'))).catch(() => null)
      if (names === null) return [`${at}/`]
      const all: string[] = []
      for (const name of names) {
        all.push(...(await othersAt(`${at}/${name}`)))
        if (all.length > 0 && !holders.has(key(at))) return [`${at}/`]
      }
      return all
    }
    for (const at of found) for (const other of await othersAt(at)) others.add(other)
    return told()
  }

  /** Those of some files that differ from what git keeps of them (`id`): all of them, where one cannot be read. */
  private async differing(git: GitAt, files: readonly Unseen[], how: readonly string[], signal?: AbortSignal): Promise<Unseen[]> {
    if (files.length === 0) return []
    const hashed = await git.run(['hash-object', ...how, '--stdin-paths'], { signal, timeoutMs: LONG_MS, input: files.map(({ name }) => `${name}\n`).join('') })
    const ids = hashed.code === 0 ? hashed.stdout.split(/\r?\n/) : []
    return files.filter(({ id }, i) => id !== ids[i])
  }

  /**
   * On the person's yes to throwing a worktree away: a lock of theirs on it goes before anything
   * is deleted. Git does not forget a locked worktree, its folder gone or not, and its git branch
   * could then not be deleted; where git will not say whether there is a lock, or will not take it
   * away, nothing has been touched yet, and that is said. The lock is
   * taken away by the path git knows the worktree by, which git finds it by where its folder, and
   * the folders above that, are gone as well.
   */
  private async unlockFirst(main: GitAt, paths: readonly string[], signal?: AbortSignal): Promise<void> {
    const lock = await this.lockOf(main, paths, signal)
    if (lock === null) return
    const unlocked = await main.run(['worktree', 'unlock', lock.path], { signal })
    if (unlocked.code !== 0) throw notUnlocked(unlocked, lock.path)
  }

  /**
   * The state of a worktree that is to go: null where its folder is gone, and git is not run in its
   * repository for as long as that has its filter (`GitUnfiltered`). That can be for good, and the
   * conversation could never go. What git keeps of it stays, its git branch with its commits too.
   */
  private async stateUnlessBare(info: WorktreeInfo, gone: GoneFolder | null, signal: AbortSignal | undefined, last: LastLook): Promise<WorktreeState | null> {
    return this.stateOf(info, gone, signal, last).catch((err: unknown) => {
      if (err instanceof GitUnfiltered && gone === 'missing') return null
      throw err
    })
  }

  /**
   * What `remove` would answer where nothing is to be thrown away, without anything being done:
   * asked before several conversations are deleted at once, so that all of them go or none.
   */
  removable(info: WorktreeInfo, opts: { leaving?: readonly string[] } = {}, signal?: AbortSignal): Promise<RemoveOutcome> {
    return this.inTurn(info.repo, async () => {
      const stays = await this.stays(info, opts.leaving ?? [])
      if (stays) return stays
      await this.refuseLinked(info)
      const folder = this.folderOf(info)
      const print = await printOf(folder)
      const found = await this.find(info)
      const { gone } = found
      const held = await this.held(info, found, signal)
      const last: LastLook = { before: async () => {}, discard: false, missed: held.missed, tip: null, own: null }
      const state = await this.stateUnlessBare(info, gone, signal, last)
      return (state && keptBy(state, await this.filesLeft(folder, gone, print), { ...held, missed: last.missed })) ?? { kind: 'removed' }
    })
  }

  /**
   * Whether the worktree that git knows by one of `paths` is locked (`Lock`), and null where it is
   * not. One whose folder is gone is found as well. Where git cannot list its worktrees, such as
   * for a lock it cannot read, that is thrown (`lockUnknown`).
   */
  private async lockOf(main: GitAt, paths: readonly string[], signal?: AbortSignal): Promise<Lock | null> {
    // This comes before the folder is deleted. Git is not to be refused only after that, as it is to forget the worktree.
    const { listed, end } = await this.listed(main, { signal, modules: true })
    if (listed.code !== 0) throw lockUnknown(new GitFailed(['worktree', 'list'], listed).message, saidBy(listed))
    const locked = this.among(readWorktreeList(listed.stdout, end), paths).find((one) => one.lock !== null)
    return locked ? { reason: locked.lock ?? '', path: locked.path } : null
  }

  /** The list of worktrees as git tells it, and what each line of it ends with. Git before 2.36 does not know of `-z`, and says so by ending with 129. */
  private async listed(main: GitAt, opts: RunOptions): Promise<{ listed: GitResult; end: '\0' | '\n' }> {
    const args = ['worktree', 'list', '--porcelain']
    const listed = await main.run([...args, '-z'], opts)
    return listed.code === 129 ? { listed: await main.run(args, opts), end: '\n' } : { listed, end: '\0' }
  }

  /**
   * The paths that git can know a worktree at `folder` by, be there one or not. Git names one by
   * where it really lies, which is another path where the repository was opened through a link.
   * Only the way to the repository is followed for that: in it, the folder of a worktree lies
   * behind no link, and one that comes to lie there can lead anywhere.
   */
  private async pathsOf(folder: string): Promise<string[]> {
    const repo = path.dirname(foldersTo(folder)[0])
    return [folder, path.join(await reallyAt(repo), path.relative(repo, folder))]
  }

  /** Of the worktrees git knows, those by one of `paths`. They are compared as they are written, a blank at the end of one included. */
  private among(known: readonly KnownWorktree[], paths: readonly string[]): KnownWorktree[] {
    return known.filter((one) => paths.some((own) => samePlace(own, one.path, this.windows)))
  }

  /**
   * The worktrees git knows by one of `paths`. Null where it cannot list them. Git looks at the
   * place of each one it knows, and one on a drive that is not connected can take as long as
   * `worktree add`, which looks at them as well, is given.
   */
  private async knownBy(main: GitAt, paths: readonly string[], signal?: AbortSignal): Promise<KnownWorktree[] | null> {
    const { listed, end } = await this.listed(main, { signal, timeoutMs: LONG_MS })
    return listed.code === 0 ? this.among(readWorktreeList(listed.stdout, end), paths) : null
  }

  /**
   * Has git forget the worktree that was at `folder`, which it knows by one of `paths`, once that
   * is gone, and no other. Never by `git worktree prune`, whatever it would seem to do: that
   * deletes all that git keeps of worktrees and finds amiss, also what it does not list. So it
   * forgets one that the person made on a drive that is not connected: with the drive back, git
   * does not know that one, and `git worktree repair` does not change that.
   *
   * Git forgets a single one where nothing lies at its place. It is not told to do so by force: so
   * it leaves alone a worktree that somebody has made there by then and has work in. Where something
   * else lies there, such as a file of somebody's, it does not do it at all. Then what git knows
   * stays, and so does the git branch, which it takes to be in use. So it does where git knows two
   * at that place, as either can be this one, and where the way there goes by way of a link: git
   * would follow it, and forget, or take away, a worktree of somebody's. And it stays where that is
   * on no git branch, and at a commit that was not `counted`, or where nobody can tell: somebody
   * can have committed there since then, and nothing else names that commit. So it does where the
   * one that git knows is not the one that is found among what it keeps (`recordsAt`). What only
   * that tells of was not looked for there.
   *
   * Where git cannot list its worktrees, it is asked by the path the app has, and can take that
   * for no worktree of its own while it keeps one by another spelling of the same place: with the
   * folders above it gone, it has only the letters to compare, and a repository that was opened
   * by a short name or through a link is written otherwise there. So what git keeps is looked at
   * once more then (`recordsAt`, which knows both spellings): the worktree is forgotten only where
   * nothing of it is left. Git is not asked a second time by the other spelling: it would take
   * away by a path that nobody chose.
   *
   * Resolves with whether git does not know it any more.
   */
  private async forget(main: GitAt, folder: string, paths: readonly string[], signal?: AbortSignal, counted: readonly string[] | null = null): Promise<boolean> {
    const records = (): Promise<string[]> => recordsAt(path.dirname(foldersTo(folder)[0]), paths, this.windows)
    let known = await this.knownBy(main, paths, signal)
    // Git does not list one whose place it cannot read, such as while another program holds that.
    for (let looks = 1; known?.length === 0 && looks < LOOKS && (await records()).length > 0; looks++) {
      await delay(LOOK_AGAIN_MS)
      known = await this.knownBy(main, paths, signal)
    }
    if (known && known.length !== 1) return known.length === 0
    if (counted) {
      const found = await records().catch(() => null)
      if (found?.length !== 1 && !(known === null && found?.length === 0)) return false
      const listed = known ? known[0].head : ''
      const heads = listed === '' ? await Promise.all((found ?? []).map(headIn)).catch(() => ['']) : [listed]
      if (heads.some((head) => head !== null && !counted.includes(head))) return false
    }
    if ((await linkAmong(foldersTo(folder)).catch(() => true)) || (await lies(folder))) return false
    // By the path git knows it by, it is found where the folders above it are gone as well.
    const gone = await main.run(['worktree', 'remove', known?.[0].path ?? folder], { signal })
    if (gone.code === 0) return true
    if (!(known === null && /is not a working tree/.test(gone.stderr))) throw new GitFailed(['worktree', 'remove'], gone)
    // Git knows none by this path. Whether it keeps one of this place all the same is read, not asked: where that cannot be read, nobody says that it is gone.
    return records().then(
      (left) => left.length === 0,
      () => false
    )
  }

  /**
   * For files of the merge that is open in a worktree: which commits of each side changed them
   * since the two parted (`ClashHistory`), under whatever name a side knows them by. A model that
   * has to ask the person which side a file keeps would otherwise go and ask git, by a command,
   * what each side did. None where no merge is open; the first few files where there are many.
   */
  history(info: WorktreeInfo, files: readonly string[], signal?: AbortSignal): Promise<ClashHistory[]> {
    return this.queued(info.repo, async () => {
      if (!(await this.stands(info))) return []
      const folder = this.folderOf(info)
      const git = this.git.at(info.repo, folder)
      if (!(await this.merging(git, folder, signal))) return []
      // A file that one side renamed is in conflict under its new name, while the other side changed
      // it under the old one: asked by the one name alone, that side would seem to have left the
      // file as it was. So the renames of each side since the two parted are read (three dots: from
      // where they parted), and a file is asked for by every name it goes by. Where git cannot say,
      // or cannot be asked as it compares what is in files for this, files are asked for by the name
      // they are in conflict under.
      const renamedOn = async (since: string): Promise<Renamed[]> => {
        const ways = await this.waysBetween(git, [since], signal).catch((err: unknown) => (err instanceof GitFailed ? null : Promise.reject(err)))
        if (!ways || ways.odd.length > 0) return []
        const listed = await git.run(['diff', '-M', '--name-status', '-z', '--diff-filter=R', '--no-ext-diff', '--no-textconv', '--ignore-submodules=all', since, '--'], {
          signal,
          folders: ways.folders
        })
        return listed.code === 0 ? readRenames(listed.stdout) : []
      }
      const renames = (await Promise.all([renamedOn('MERGE_HEAD...HEAD'), renamedOn('HEAD...MERGE_HEAD')])).flat()
      const alsoNamed = (file: string): string[] => {
        const names = new Set<string>()
        for (const { from, to } of renames) {
          if (to === file) names.add(from)
          if (from === file) names.add(to)
        }
        names.delete(file)
        return [...names].sort()
      }
      // The worktree's commits are those the main folder's side lacks, and the other way round.
      // Merges are left out: one that brought the main folder's commits in did nothing to the file
      // of its own, and would take the place of a commit that did. A signature is not looked at:
      // that would start the program the settings name for it. Each name is taken as it stands, and
      // not as a pattern.
      const changedBy = async (range: string, names: readonly string[]): Promise<string[]> => {
        const listed = await git.run(
          ['log', '--no-merges', '--no-follow', '--no-show-signature', '--format=%h %s', `-n${HISTORY_COMMITS}`, range, '--', ...names.map((name) => `:(literal)${name}`)],
          { signal }
        )
        if (listed.code !== 0) return []
        return listed.stdout.split(/\r?\n/).map(titleTold).filter(Boolean)
      }
      const of = async (file: string): Promise<ClashHistory> => {
        const also = alsoNamed(file)
        const names = [file, ...also]
        const [worktree, main] = await Promise.all([changedBy('MERGE_HEAD..HEAD', names), changedBy('HEAD..MERGE_HEAD', names)])
        return { file, worktree, main, ...(also.length > 0 ? { also } : {}) }
      }
      // These only read, so a few files are asked for at once: one after the other, a merge with a
      // dozen files in conflict took seconds to tell.
      const asked = files.slice(0, HISTORY_FILES)
      const told: ClashHistory[] = []
      for (let from = 0; from < asked.length; from += HISTORY_AT_ONCE) told.push(...(await Promise.all(asked.slice(from, from + HISTORY_AT_ONCE).map(of))))
      return told
    })
  }

  /**
   * Settles a file of the merge that is open in a worktree by what one side has of it: the
   * worktree's own commits, or the main folder's. A side that has no such file, because it
   * deleted it, is kept by deleting the file. Git is given the answer, so the file is in conflict
   * no more; nothing is committed. This is how a file is settled that holds no marks to edit
   * away, and it is done here, by the app's own git, so that no program the repository's
   * settings name is started on the way (a filter runs when a file is checked out or added).
   *
   * A stop (`signal`) is heard until git is started to write the file, or to delete it. From there
   * on the file is settled to the end: one that is written and not given to git as the answer
   * would look like one that somebody edited into its result.
   */
  resolve(info: WorktreeInfo, file: string, keep: MergeSide, signal?: AbortSignal): Promise<ResolveOutcome> {
    return this.queued(info.repo, async () => {
      const folder = this.folderOf(info)
      const gone = await this.howGone(info)
      if (gone) return { kind: 'gone', folder: gone }
      const git = this.git.at(info.repo, folder)
      if (!(await this.merging(git, folder, signal))) return { kind: 'no-merge' }
      const named = pathInTree(file)
      if (!named) throw new Error('Name the file by its path from the root of the worktree, without ".." in it.')
      // The name as it stands, and not as a pattern: a file can be called `*.png`.
      const spec = `:(literal)${named}`
      // Each line: the mode, the object, which of the three versions it is (1 before both, 2 the worktree's, 3 the main folder's), a tab, the path.
      const listed = await git.read(['ls-files', '-u', '-z', '--', spec], { signal })
      const entries = listed
        .split('\0')
        .filter(Boolean)
        .map((entry) => {
          const [kind, , version] = entry.slice(0, entry.indexOf('\t')).split(' ')
          return { kind, version, path: entry.slice(entry.indexOf('\t') + 1) }
        })
      if (entries.length === 0) return { kind: 'not-in-conflict', file: named }
      // Taken as it stands, the name of a folder still fits every file under it, and the two commands
      // below would go through all of them: a text already edited into its result would be put back
      // to one side's version. So one file is settled at a time, and it has to be named itself.
      const files = [...new Set(entries.map((entry) => entry.path))].sort()
      if (files.some((path) => path !== named)) return { kind: 'folder', file: named, files }
      if (entries.some(({ kind }) => kind === MODULE)) throw moduleInConflict(named)
      const versions = new Set(entries.map((entry) => entry.version))
      const has = versions.has(keep === 'worktree' ? '2' : '3')

      const lying = lyingIn(folder)
      const at = reachedOn(named, lying)
      const what = lying(at)
      // A junction can go along with a file that is deleted, and a symbolic link where one is put there.
      if (at !== named && what === 'something') throw folderIsLink(named, at)
      // A symbolic link can be the file itself. Git takes away no more than the link then, but on Windows, it could be a junction.
      const own = what === 'something' && !this.windows && entries.some(({ kind }) => kind === LINK)
      // Where a file lies above it, none is left to be deleted.
      if (what !== 'nothing' && !own && (what !== 'file' || (at !== named && has))) throw notAsItWas(named, what === 'folder' ? `${at}/` : at)
      if (has) {
        await git.read(['checkout', keep === 'worktree' ? '--ours' : '--theirs', '--', spec], { signal, toTheEnd: true, timeoutMs: LONG_MS })
        await this.add(git, ['--', spec], {})
      } else {
        await git.read(['rm', '-q', '-f', '--', spec], { signal, toTheEnd: true, timeoutMs: LONG_MS })
      }
      return { kind: 'settled', file: named, keep, deleted: !has }
    })
  }

  /**
   * Takes the folders that hold the worktrees away, once they hold nothing: a repository with no
   * worktree of the app's has nothing of the app's in it. Not where one is a link, which would go
   * whatever lies behind it: that is not the app's.
   */
  private async dropEmptyHolders(repo: string): Promise<void> {
    const holder = worktreesFolder(repo, this.windows)
    if (await linkAmong([path.dirname(holder), holder]).catch(() => true)) return
    await fs.rmdir(holder).catch(() => {})
    await fs.rmdir(path.dirname(holder)).catch(() => {})
  }
}
