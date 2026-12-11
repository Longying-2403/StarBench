// The `.git` folder of a repository, looked at as plain data before git is run there (git.ts).
//
// What lies in `.git` tells git where to go: which settings it goes by, which repository a worktree
// is of, where the rest of its files are. And git goes through the links it meets there as it
// writes and deletes. A `.git` that somebody else made, or can change, can lead git to a
// repository nobody allowed it in, or have it write over and delete what is none of the
// repository's. Nothing that git is started with keeps it from that. So it is started only where
// `.git` looks like one that git itself makes, and the person is told what does not (`OddFolder`):
//
//   - `.git` is a folder, and a whole one. Where it is not, git takes the folder it lies in, or one
//     around that, for the repository, and goes by settings that nobody has looked at.
//   - It says nowhere that its things are somewhere else: there is no `commondir` in it, and no
//     repository that it borrows from (`objects/info/alternates`). What git keeps of a worktree
//     (its record, a folder in `.git/worktrees`) belongs to this `.git`.
//   - There is no link where git makes none. Some tools make links of the names in `SHARED`, so
//     that several folders share what is there. Those are let be as long as they stay on this
//     computer, or on the one that `.git` is on. Anything else by way of which git, or Git LFS,
//     has deleted or written over something elsewhere has no such name. Nor is there one
//     anywhere in a folder that git deletes whole: git before 2.54 goes by a junction there, too.
//     No link anywhere else in `.git` leads to another computer either (`lookForLinks`).
//   - Its lists of files that git reads have nothing in them but names. Git puts each line into a
//     path, so that one can lead anywhere. An index has whole paths in it, and git looks wherever
//     they lead: those are read by git itself (git.ts), by the rules in here (`leadsOut`,
//     `foldersTold`). Two more kinds of files that name others are not read at all (`fixedFlags`
//     in git.ts).
//
// The files that settings name are looked for here as well (`astray`), and the one that tells of
// modules, which git reads from among the person's files. So are the folders that those files lie
// in (`lookAtFolders`), as git goes by way of one that is a link.
//
// Git is given its paths by way of Windows, which takes some names for others (`asWritten`). Node
// does not. So a path that git goes by is refused where it has such a name in it, be it only once
// its short names are written out, as git does (`writtenWhole`).
//
// This tells how things are as they are looked at. What another program changes after that, before
// git has read it, goes unseen, and so does a link that comes to lie there while git is at work.
//
// Nothing is followed to another computer for this (real-path.ts), and git is not run.
//
// Nothing in this file depends on Electron.

import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import type { Dirent, Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { NotFollowed, asWritten, follow, hostOf, isHiddenLink, liesThere, readAlike, samePlace, staysOn, untold } from './real-path.ts'

/** What is amiss in a `.git` folder. `at` is the place it is said of. */
export type Amiss =
  /** It is no folder, or not a whole one. */
  | 'part'
  /** It says that it is a part of another repository. */
  | 'commondir'
  /** It borrows from another repository. */
  | 'alternates'
  /** What git keeps of a worktree belongs to another repository, or is one of its own. */
  | 'record'
  /** A link lies where git makes none. */
  | 'link'
  /** The way there goes by a link to another computer, or by one that leads where it cannot be told. */
  | 'away'
  /** Something has a name that is no text. */
  | 'name'
  /** Something that has to be a file is none. */
  | 'no-file'
  /** A file is larger than is read. */
  | 'large'
  /** There is more in a file with settings than git is let tell (told by git.ts). */
  | 'long'
  /** There are more folders behind links than are gone through. */
  | 'many'
  /** Git cannot read a file with settings (told by git.ts). */
  | 'broken'
  /** It cannot be looked at. */
  | 'unread'
  /** Something in there is another one each time that it was looked at (told by git.ts). */
  | 'changing'
  /** A name in the path is one that Windows takes for another. */
  | 'path'
  /** A list of the parts of a commit graph has something else in it than their names. */
  | 'graphs'
  /** So has a list of the files that git keeps the branches in (`reftable`). */
  | 'tables'

/** A `.git` folder that git is not run with. */
export class OddFolder extends Error {
  amiss: Amiss
  /** The place, by the path that the person knows it by. */
  at: string
  /** It may be different in a moment, where another program is at work there. */
  passing: boolean
  /** The line of the file that it is in, where that is known. */
  line?: string

  constructor(amiss: Amiss, at: string, passing = false, line?: string) {
    super(`${amiss}: ${at}`)
    this.amiss = amiss
    this.at = at
    this.passing = passing
    this.line = line
  }
}

/** An index of git's: what git knows of the files in a folder. */
export interface IndexFile {
  /** Where it lies: in `.git`, or with what git keeps of a worktree. */
  folder: string
  /** Its path, as the person knows it. */
  at: string
  /** What tells it apart from what was there before, with what it can be put together from (`sharedindex`). */
  print: string
}

/** A file with settings that git goes by in a repository, as it is now. */
export interface SettingsFile {
  /** Its path, as the person knows it. */
  at: string
  bytes: Buffer
}

/** The largest file that is read, the same for each. Settings are a few lines. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024

/**
 * The names right in `.git`, in small letters, that some tools make links of. Git adds to what is
 * there, and takes away only what it made itself. It is not so for any other: git deletes the
 * folders of its work in progress whole, also by way of a link. Nor for `lfs`: Git LFS clears up in
 * there.
 */
const SHARED = new Set(['annex', 'branches', 'config', 'description', 'head', 'hooks', 'info', 'logs', 'modules', 'objects', 'packed-refs', 'refs', 'remotes', 'rr-cache', 'shallow', 'svn'])

/** Where git keeps its work in progress, and what it deletes whole once that is done. */
const IN_PROGRESS = ['sequencer', 'rebase-merge', 'rebase-apply']

/** Those of them that nothing the app runs looks at, wherever they lead: hooks are looked for elsewhere (git.ts). */
const UNUSED = new Set(['annex', 'description', 'hooks'])

/** The files in `.git/info` that git reads. */
const INFO = ['attributes', 'exclude', 'grafts', 'sparse-checkout']

/** What is not gone into as links are looked for (`lookForLinks`): nothing the app runs looks at the first few, what is kept of modules is theirs (git.ts), and Git LFS alone looks at the last. */
const LEFT_OUT = /^(?:annex|description|hooks|modules|worktrees\/[^/]+\/modules|lfs\/objects)$/

/** As many folders behind links as are gone through: more than any `.git` has, and fewer than a disk. */
const MAX_BEHIND_LINKS = 20_000

/** Something in the `.git` folder: the real path, which is what is looked at, and the one it is told by. */
interface Spot {
  real: string
  told: string
}

const inside = (spot: Spot, ...names: string[]): Spot => ({ real: path.join(spot.real, ...names), told: path.join(spot.told, ...names) })

/**
 * What all of them come to, once none of them is at work any more. Where some fail, that is told
 * which is sure, before what can be different in a moment.
 */
async function all<T>(work: readonly Promise<T>[]): Promise<T[]> {
  const ends = await Promise.allSettled(work)
  const failures = ends.flatMap((end) => (end.status === 'rejected' ? [end.reason as unknown] : []))
  if (failures.length > 0) throw failures.find((err) => !(err instanceof OddFolder && err.passing)) ?? failures[0]
  return ends.flatMap((end) => (end.status === 'fulfilled' ? [end.value] : []))
}

/** Nothing for what is not there. What cannot be looked at for another reason may be let go in a moment. */
function unlessGone(err: unknown, spot: Spot): null {
  if (['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '')) return null
  throw new OddFolder('unread', spot.told, true)
}

/** What lies at a place itself, be it a link: null where nothing does. */
const lyingAt = (spot: Spot): Promise<Stats | null> => fs.lstat(spot.real).catch((err: unknown) => unlessGone(err, spot))

/** What a folder holds: nothing where it is none. */
const entriesOf = async (spot: Spot): Promise<Dirent[]> => (await fs.readdir(spot.real, { withFileTypes: true }).catch((err: unknown) => unlessGone(err, spot))) ?? []

/** Where a place in `home` leads, with every link on the way followed: null where nothing is there. */
async function ledTo(spot: Spot, home: string): Promise<string | null> {
  try {
    const { real, missing } = await follow(spot.real, home)
    return missing.length > 0 ? null : real
  } catch (err) {
    throw err instanceof NotFollowed ? new OddFolder('away', spot.told) : new OddFolder('unread', spot.told, true)
  }
}

/**
 * What an entry of a folder is. Windows lists more than links as links (a file kept in the cloud,
 * for one): the entry itself says which it is, but for links that Node does not know
 * (real-path.ts). By a name that is no text, something else can be found than the entry. Git
 * gives nothing such a name.
 */
async function kindOf(entry: Dirent, spot: Spot): Promise<'link' | 'folder' | 'other'> {
  if (untold(entry.name)) throw new OddFolder('name', spot.told)
  if (!entry.isSymbolicLink()) return entry.isDirectory() ? 'folder' : 'other'
  const stat = await lyingAt(spot)
  if (!stat) return (await isHiddenLink(spot.real)) ? 'link' : 'other'
  if (stat.isSymbolicLink()) return 'link'
  if (!stat.isDirectory()) return 'other'
  return (await liesThere(spot.real, stat)) ? 'folder' : 'link'
}

/** Refuses any link in a folder. `deep`: in the folders in it as well, but for the one of the name `but`, which is right in it. */
async function noLinkIn(folder: Spot, deep: boolean, but = ''): Promise<void> {
  const look = async (entry: Dirent): Promise<void> => {
    const spot = inside(folder, entry.name)
    const kind = await kindOf(entry, spot)
    if (kind === 'link') throw new OddFolder('link', spot.told)
    if (deep && kind === 'folder' && entry.name.toLowerCase() !== but) await noLinkIn(spot, true)
  }
  await all((await entriesOf(folder)).map(look))
}

/** The same right in `.git` itself, but for what is shared (`SHARED`). */
async function onlySharedIn(git: Spot): Promise<void> {
  const look = async (entry: Dirent): Promise<void> => {
    const spot = inside(git, entry.name)
    if ((await kindOf(entry, spot)) !== 'link') return
    const name = entry.name.toLowerCase()
    if (!SHARED.has(name)) throw new OddFolder('link', spot.told)
    if (!UNUSED.has(name)) await ledTo(spot, git.real)
  }
  await all((await entriesOf(git)).map(look))
}

/** What a file holds: null where there is none. It lies behind no link, and is asked what it is before it is opened: a pipe would be waited for. */
async function bytesOf(spot: Spot): Promise<Buffer | null> {
  const stat = await lyingAt(spot)
  if (!stat) return null
  if (!stat.isFile()) throw new OddFolder('no-file', spot.told)
  if (stat.size > MAX_FILE_BYTES) throw new OddFolder('large', spot.told)
  const bytes = await fs.readFile(spot.real).catch((err: unknown) => unlessGone(err, spot))
  if (bytes && bytes.length > MAX_FILE_BYTES) throw new OddFolder('large', spot.told)
  return bytes
}

/** What tells a file apart from any other that has been there: null where there is none. */
async function printOf(spot: Spot): Promise<string | null> {
  const stat = await fs.lstat(spot.real, { bigint: true }).catch((err: unknown) => unlessGone(err, spot))
  if (stat && !stat.isFile()) throw new OddFolder('no-file', spot.told)
  return stat && [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(' ')
}

/** What stands for what is in a file: null where there is none. */
async function hashOf(spot: Spot): Promise<string | null> {
  if ((await printOf(spot)) === null) return null
  const hash = createHash('sha256')
  return pipeline(createReadStream(spot.real), hash).then(() => hash.digest('hex'), (err: unknown) => unlessGone(err, spot))
}

/**
 * The index in a folder: null where there is none. An index can lack what is in another file beside
 * it (`core.splitIndex`). Git sets the time of that one as it reads it, so it is told by what is in it.
 */
async function indexIn(folder: Spot): Promise<IndexFile | null> {
  const index = inside(folder, 'index')
  const print = await printOf(index)
  if (print === null) return null
  const shared = (await entriesOf(folder)).filter(({ name }) => /^sharedindex\./i.test(name))
  const parts = await all(shared.map(({ name }) => hashOf(inside(folder, name))))
  return { folder: folder.real, at: index.told, print: [print, ...parts].join('\n') }
}

/**
 * Whether a path in an index leads out of the folder that the index is of, or to what git keeps
 * there. Git takes no such path from a commit, and looks wherever one leads that it finds in an
 * index. On Windows, that can be another computer as well, and a name can be taken for another.
 */
export const leadsOut = (name: string): boolean => name === '' || OUT.test(name)
const OUT = process.platform === 'win32' ? /^\/|\/\/|[\\:]|[. ](?:\/|$)|(?:^|\/)(?:\.git|git~1)(?:\/|$)/i : /^\/|\/\/|(?:^|\/)(?:\.{1,2}|\.git)(?:\/|$)/i

/**
 * The folder that Windows takes a path in a commit for, where something is looked for in there.
 * `\` stands between two names as well. One dot is taken off the end of a name, unless there are
 * more. After a colon comes something that is kept with a file, and some names for that are the
 * folder itself (`::$INDEX_ALLOCATION`). Git opens nothing by such a name (`core.protectNTFS`),
 * and still looks at what is there before that.
 *
 * Null where this can lead out, or to what git keeps there. That counts for what git takes for a
 * drive as well: one sign of ASCII, or up to four bytes that are none, and a colon.
 */
export function readByWindows(way: string): string | null {
  if (/^(?:[\0-\x7f]|[^\0-\x7f]{1,2}):/.test(way)) return null
  const names = way.split(/[\\/]/).map((name) => (name.includes(':') ? name.slice(0, name.indexOf(':')) : name.replace(/(?<!\.)\.$/, '')))
  return names.some((name) => /^(?:\.{0,2}|\.git|git~1)$/i.test(name)) ? null : names.join('/')
}

/** Adds the folders that lie above a path in an index to `folders`, and the path itself where that is a `folder`. */
export function addFolders(folders: Set<string>, name: string, folder: boolean): void {
  let at = folder ? name.replace(/\/$/, '') : name.slice(0, Math.max(name.lastIndexOf('/'), 0))
  for (; at && !folders.has(at); at = at.slice(0, Math.max(at.lastIndexOf('/'), 0))) folders.add(at)
}

/**
 * Whether it can be told which folders git goes by for a path in an index, byte for byte, or for one
 * that is a `folder` itself. Git for Windows makes another name of one that is not in UTF-8, by a
 * rule of its own. Node reads it as something that is not there, whatever lies where git goes. One
 * in UTF-8 is the same to both. The name of a file does not matter: git goes no further than that.
 */
export const foldersTold = (name: Buffer, folder: boolean): boolean => isUtf8(folder ? name : name.subarray(0, Math.max(name.lastIndexOf('/'), 0)))

/** As many folders as are looked at at the same time (`lookAtFolders`). */
const FOLDERS_AT_ONCE = 64

/**
 * Looks at some folders in `tree`, where git is run, each by its path with `/` in it, and none
 * without those above it (`addFolders`). Those are the ones that an index tells of files in, and
 * those on the way to what git compares (`RunOptions.folders` in git.ts). To see whether a file is
 * there, git goes by way of its folder before it sees whether that is a link. So this throws
 * `OddFolder` where one of them is a link to another computer, or one that leads where it cannot be
 * told. The others are let be, and what lies behind them is looked at as well.
 */
export async function lookAtFolders(tree: string, folders: readonly string[]): Promise<void> {
  const home = await fs.realpath(tree)
  /** Those that are there, and whether a link is on the way to them, or is one of them. */
  const linked = new Map<string, boolean>([['', false]])
  const look = async (name: string): Promise<void> => {
    const behind = linked.get(name.slice(0, Math.max(name.lastIndexOf('/'), 0)))
    // What is above it is not there, or is no folder.
    if (behind === undefined) return
    const spot = inside({ real: home, told: tree }, ...name.split('/'))
    if (!behind) {
      const stat = await lyingAt(spot)
      if (stat?.isDirectory()) linked.set(name, false)
      if (!stat?.isSymbolicLink()) return
    }
    if ((await ledTo(spot, home)) !== null) linked.set(name, true)
  }
  // Those at the top come first, and then those right in them.
  const levels: string[][] = []
  for (const name of folders) (levels[name.split('/').length - 1] ??= []).push(name)
  for (const level of levels) {
    for (let from = 0; from < (level?.length ?? 0); from += FOLDERS_AT_ONCE) await all(level.slice(from, from + FOLDERS_AT_ONCE).map(look))
  }
}

/** What the lines are in the lists of files that git reads: the names of reftables, and those of the parts of a commit graph. */
const TABLE = /^[\w-]+\.(?:ref|log)$/
const GRAPH = /^(?:[0-9A-Fa-f]{40}|[0-9A-Fa-f]{64})$/

/** Refuses a list of files that git reads where it has anything else in it than their names. */
async function onlyNames(spot: Spot, home: string, name: RegExp, amiss: Amiss): Promise<void> {
  const place = await ledTo(spot, home)
  const bytes = place === null ? null : await bytesOf({ real: place, told: spot.told })
  const lines = bytes?.toString('latin1').split('\n') ?? []
  if (lines.some((line) => line !== '' && !name.test(line))) throw new OddFolder(amiss, spot.told)
}

/** A file with settings: null where there is none. */
async function settingsAt(spot: Spot): Promise<SettingsFile | null> {
  const bytes = await bytesOf(spot)
  return bytes && { at: spot.told, bytes }
}

/**
 * Whether what a record names as the `.git` it is of is this one. Git writes `../..` there, and
 * other tools the whole path. What is named from the record has to come to it both from where that
 * really is, and from where it is as the person knows it: `.git` can be a link of theirs, and git
 * can count from either side of that.
 */
async function isOf(git: Spot, record: Spot, named: string): Promise<boolean> {
  // On Windows, `\name` and `C:name` hang on where git is started.
  if (!readAlike(named) || (process.platform === 'win32' && /^[\\/]$/.test(path.parse(named).root))) return false
  const targets = [record.real, record.told].map((from) => path.resolve(from, named))
  if (targets.every((one) => samePlace(one, git.real) || samePlace(one, git.told))) return true
  // Written out in full, it is the same from both.
  if (!path.isAbsolute(named) || !staysOn(named, hostOf(git.real)) || !asWritten(targets[0])) return false
  const place = await ledTo({ real: targets[0], told: record.told }, git.real)
  // With every link on the way known to stay, this writes out what the system knows by another name.
  const [one, other] = await Promise.all([place, git.real].map((each) => (each === null ? null : fs.realpath(each).catch(() => null))))
  return one !== null && other !== null && samePlace(one, other)
}

/**
 * Refuses a record that is not of this `.git`. Git reads in the record's `commondir` where the
 * repository is that the worktree is of, with its settings. It does so for one worktree as it is
 * asked about another, too. A record without that file is a repository of its own to git, with
 * settings of its own, if it is whole. It is none without a `HEAD`, or where nothing is called
 * `objects`, which git makes in no record. Then it was deleted only in part, such as where another
 * program held `HEAD`, or git is about to make it. Git still reads refs in there. So anything else
 * that is looked at in a record is in this one, too.
 */
async function belongs(git: Spot, record: Spot): Promise<void> {
  const bytes = await bytesOf(inside(record, 'commondir'))
  if (!bytes && (await all(['HEAD', 'objects'].map((name) => lyingAt(inside(record, name))))).includes(null)) return
  const named = bytes?.toString('utf8').replace(/[\r\n]+$/, '') ?? ''
  if (!bytes || !named) throw new OddFolder('record', record.told, true)
  if (!isUtf8(bytes) || /[\0\r\n]/.test(named) || !(await isOf(git, record, named))) throw new OddFolder('record', record.told)
}

/** Looks at one record, and gives the settings that are only for its worktree. */
async function recordAt(git: Spot, record: Spot, modules: boolean): Promise<SettingsFile | null> {
  // What is kept of the modules of a worktree can be large, and is theirs.
  await noLinkIn(record, true, modules ? '' : 'modules')
  await belongs(git, record)
  await onlyNames(inside(record, 'reftable', 'tables.list'), git.real, TABLE, 'tables')
  return settingsAt(inside(record, 'config.worktree'))
}

/** Looks at what git keeps of every worktree, and with `modules` at what it keeps of their modules as well. */
async function recordsIn(git: Spot, modules: boolean): Promise<(SettingsFile | null)[]> {
  const records = inside(git, 'worktrees')
  const look = async (entry: Dirent): Promise<SettingsFile | null> => {
    const record = inside(records, entry.name)
    const kind = await kindOf(entry, record)
    if (kind === 'link') throw new OddFolder('link', record.told)
    return kind === 'folder' ? recordAt(git, record, modules) : null
  }
  return all((await entriesOf(records)).map(look))
}

/** What `HEAD` has to begin with: a branch, or the name of a commit. Git reads as much of it as this. These four are all the blanks there are to git. */
const HEAD = /^(?:ref:[ \t\n\r]*refs\/|[0-9A-Fa-f]{40})/
const HEAD_READ = 255

/** Refuses a `.git` that git takes for no repository. This is what git itself asks of one. */
async function whole(git: Spot): Promise<void> {
  const isFolder = async (name: string): Promise<boolean> => {
    const spot = inside(git, name)
    const place = await ledTo(spot, git.real)
    if (place === null || !(await lyingAt({ real: place, told: spot.told }))?.isDirectory()) return false
    return fs.access(place, fs.constants.X_OK).then(() => true, () => false)
  }
  const hasHead = async (): Promise<boolean> => {
    const spot = inside(git, 'HEAD')
    // Git once wrote `HEAD` as a link to the branch, and still reads it. It goes by what the link says alone.
    if ((await lyingAt(spot))?.isSymbolicLink()) {
      const named = await fs.readlink(spot.real).catch((err: unknown) => unlessGone(err, spot))
      return named !== null && (process.platform === 'win32' ? named.replace(/\\/g, '/') : named).startsWith('refs/')
    }
    return HEAD.test((await bytesOf(spot))?.toString('latin1', 0, HEAD_READ) ?? '')
  }
  const there = await all([isFolder('objects'), isFolder('refs'), hasHead()])
  if (there.includes(false)) throw new OddFolder('part', git.told, true)
}

/** Refuses anything in the place of a file that git reads, where there is something, and no file. A pipe would be waited for. */
async function aFile(git: Spot, ...names: string[]): Promise<void> {
  const spot = inside(git, ...names)
  const place = await ledTo(spot, git.real)
  const stat = place === null ? null : await lyingAt({ real: place, told: spot.told })
  if (stat && !stat.isFile()) throw new OddFolder('no-file', spot.told)
}

/**
 * A path with no link on the way, as the system itself writes it: with the whole of each name that
 * it has by a short one (`DOCS~1`), which tells nothing of what the whole name ends with. Git
 * writes out some of its paths like that, and then goes by those. What is not there stays as it is.
 */
export const writtenWhole = (place: string): Promise<string> => fs.realpath(place).catch(() => place)

/** Whether a place is a folder, or lies in it, by whole names. Both are real ones. */
const isIn = (place: string, folder: string): boolean => samePlace(place, folder) || (path.dirname(place) !== place && isIn(path.dirname(place), folder))

/** What is amiss with where a file lies that a setting names. */
export type Astray =
  /** It is on another computer, or where it is cannot be told. */
  | 'away'
  /** It is named from the folder of the repository, or lies in there, or the way to it goes through there. */
  | 'inside'

/**
 * What is amiss with where a file lies that a setting names: null where nothing is. It lies on this
 * computer, or on the one that the place is on that its name starts from, with every link on the
 * way followed. It does not have to be there. The name starts from `cwd`, where git is run, or from
 * the person's own folder where it begins with `~/`: that is one of `homes`, and all has to be well
 * with each of them. Git knows more ways to begin one, with the name of somebody or the place it is
 * installed at, which nobody has in a repository.
 *
 * `outOf` is the folder of the repository, where nothing on the way to the file must be in there,
 * and null otherwise: that can be something else by the time that the file is read. So it must not
 * be named from `cwd` then.
 *
 * This is found out each time, as links come and go while the setting stays as it is.
 */
export async function astray(name: string, cwd: string, homes: readonly string[], outOf: string | null): Promise<Astray | null> {
  // That stands for nothing to git on Windows as well.
  if (!name || name === '/dev/null') return null
  const ofHome = name === '~' || name.startsWith('~/')
  if (untold(name) || (name.startsWith('~') && !ofHome) || name.startsWith('%(prefix)')) return 'away'
  // On Windows, `C:name` hangs on where a program is on that drive. `/name` hangs on the drive it is
  // on, and is something else again to the programs that come with git.
  if (process.platform === 'win32' && /^(?:[\\/]|[A-Za-z]:)$/.test(path.parse(name).root)) return 'away'
  if (outOf !== null && !ofHome && !path.isAbsolute(name)) return 'inside'
  const look = async (from: string): Promise<Astray | null> => {
    const base = await fs.realpath(from)
    const target = path.resolve(base, ofHome ? `.${name.slice(1)}` : name)
    if (!staysOn(target, hostOf(base)) || !asWritten(target)) return 'away'
    const { real, through } = await follow(target, base)
    if (outOf === null) return null
    // With every link on the way known to stay, this writes out what the system knows by another
    // name. It cannot always tell that of a folder that the person is not let look at.
    const [folder, place, ...others] = await Promise.all([fs.realpath(outOf), fs.realpath(real), ...[...new Set(through)].map((one) => fs.realpath(one).catch(() => one))])
    return [place, ...others].some((one) => isIn(one, folder)) ? 'inside' : null
  }
  const found = await Promise.all((ofHome ? homes : [cwd]).map((from) => look(from).catch((): Astray => 'away')))
  return found.find((one) => one !== null) ?? null
}

/**
 * Refuses a file that tells of modules, in the folder where git is run, by way of a link to another
 * computer. Git reads it where both sides of a merge have moved a module, by way of any link. No
 * commit can hold a link by that name, so none comes to lie there while git is at work.
 */
async function modulesTold(cwd: string): Promise<void> {
  const told = path.join(cwd, '.gitmodules')
  const home = await fs.realpath(cwd).catch((err: unknown) => unlessGone(err, { real: cwd, told }))
  if (home !== null) await ledTo({ real: path.join(home, '.gitmodules'), told }, home)
}

/** Refuses a `.git` that borrows from another repository. An empty file names none. */
async function borrowsNothing(git: Spot): Promise<void> {
  const spot = inside(git, 'objects', 'info', 'alternates')
  const place = await ledTo(spot, git.real)
  const stat = place === null ? null : await lyingAt({ real: place, told: spot.told })
  if (stat && !(stat.isFile() && stat.size === 0)) throw new OddFolder('alternates', spot.told)
}

/** What a record of a worktree says of where that lies (`gitdir`), byte for byte. Null where it lacks that file. */
async function gitdirOf(git: Spot, record: Spot): Promise<Buffer | null> {
  const file = inside(record, 'gitdir')
  const at = await ledTo(file, git.real)
  return at === null ? null : bytesOf({ real: at, told: file.told })
}

/** The same of the record of that name, and null as well where there is none. Throws `OddFolder` where it cannot be read. */
export async function recordedBy(repo: string, name: string): Promise<Buffer | null> {
  const git = await gitIn(repo)
  const records = inside(git, 'worktrees')
  const place = await ledTo(records, git.real)
  return place === null ? null : gitdirOf(git, inside({ real: place, told: records.told }, name))
}

/**
 * The same of each record that has that file. Git looks at each of the places that they name. Where
 * one cannot be read, git may be let read it all the same.
 */
export async function recordedIn(repo: string): Promise<{ record: Spot; bytes: Buffer }[]> {
  const git = await gitIn(repo)
  const records = inside(git, 'worktrees')
  const place = await ledTo(records, git.real)
  if (place === null) return []
  const read = async (entry: Dirent): Promise<{ record: Spot; bytes: Buffer } | null> => {
    const record = inside({ real: place, told: records.told }, entry.name)
    const bytes = await gitdirOf(git, record)
    return bytes && { record, bytes }
  }
  return (await all((await entriesOf({ real: place, told: records.told })).map(read))).filter((one) => one !== null)
}

/** What git goes by in a `.git` folder. */
export interface Contents {
  /** Its file with settings. */
  own: SettingsFile | null
  /** Those that are only for the main folder, and only for each worktree. Git goes by them where that is switched on. */
  ofTrees: SettingsFile[]
  /** Those of the indexes that were asked for that are there. */
  indexes: IndexFile[]
}

/**
 * The `.git` folder of a repository, which has to be one. It can be a link of the person's own
 * making. Git would take both for others where a name on the way there is one that Windows does.
 */
async function gitIn(repo: string): Promise<Spot> {
  const told = path.join(repo, '.git')
  const home = await fs.realpath(repo).catch(() => null)
  const real = home === null ? null : await ledTo({ real: path.join(home, '.git'), told }, home)
  for (const one of [repo, home, real, real && (await writtenWhole(real))]) if (one !== null && !asWritten(one)) throw new OddFolder('path', one)
  if (real === null || !(await lyingAt({ real, told }))?.isDirectory()) throw new OddFolder('part', told, true)
  return { real, told }
}

/**
 * Looks through the `.git` folder of `repo`, and gives what git goes by there. Throws `OddFolder`
 * where git is not to be run. This is done before every command, and is quick. `cwd` is where git
 * is run: the repository itself, or a worktree of it. `holders` are the folders whose index is
 * looked for: null for `.git` itself, and what git keeps of a worktree by the path that git goes
 * by. Any other record is looked at as well, but not its index: others can be at work there.
 * `modules` is for what has git delete a record, with what it keeps there of modules.
 */
export async function lookInto(repo: string, cwd: string = repo, holders: readonly (string | null)[] = [], modules = false): Promise<Contents> {
  const git = await gitIn(repo)
  // Links come first: what lies behind one is not looked at.
  await onlySharedIn(git)
  const alone = async (): Promise<void> => {
    const common = inside(git, 'commondir')
    if (await lyingAt(common)) throw new OddFolder('commondir', common.told)
  }
  const lfs = async (): Promise<void> => {
    const folder = inside(git, 'lfs')
    await noLinkIn(folder, false)
    await noLinkIn(inside(folder, 'tmp'), true)
  }
  const settings = async (): Promise<SettingsFile | null> => {
    const config = inside(git, 'config')
    const place = await ledTo(config, git.real)
    return place === null ? null : settingsAt({ real: place, told: config.told })
  }
  const lists = [
    onlyNames(inside(git, 'reftable', 'tables.list'), git.real, TABLE, 'tables'),
    onlyNames(inside(git, 'objects', 'info', 'commit-graphs', 'commit-graph-chain'), git.real, GRAPH, 'graphs')
  ]
  const [own, ofMain, ofOthers] = [settings(), settingsAt(inside(git, 'config.worktree')), recordsIn(git, modules)]
  // None is looked for behind a link, which is refused as a record.
  const indexes = holders.map(async (holder) => {
    const spot = holder === null ? git : { real: holder, told: holder }
    return holder === null || (await lyingAt(spot))?.isDirectory() ? indexIn(spot) : null
  })
  await all<unknown>([own, ofMain, ofOthers, ...indexes, whole(git), alone(), lfs(), borrowsNothing(git), modulesTold(cwd), ...lists, ...INFO.map((name) => aFile(git, 'info', name)), ...IN_PROGRESS.map((name) => noLinkIn(inside(git, name), true))])
  return {
    own: await own,
    ofTrees: [await ofMain, ...(await ofOthers)].filter((file) => file !== null),
    indexes: (await Promise.all(indexes)).filter((file) => file !== null)
  }
}

/**
 * Looks for links anywhere in the `.git` folder of `repo`, and in the folders that they lead to, as
 * git can go by any of them. Throws `OddFolder` where one leads to another computer. This goes
 * through every folder in there, and is done once for each piece of work.
 */
export async function lookForLinks(repo: string): Promise<void> {
  const git = await gitIn(repo)
  const seen = new Set<string>()
  let behind = 0
  // Many folders are looked at at the same time. As soon as one of them is refused, all the others
  // are left: behind a link there can be a whole disk.
  let over = false
  const look = async (folder: Spot, names: string[], linked: boolean): Promise<void> => {
    if (over || seen.has(folder.real)) return
    seen.add(folder.real)
    try {
      if (linked && ++behind > MAX_BEHIND_LINKS) throw new OddFolder('many', folder.told)
      const entries = await entriesOf(folder)
      if (!over) await all(entries.map((entry) => each(entry, folder, names, linked)))
    } catch (err) {
      over = true
      throw err
    }
  }
  const each = async (entry: Dirent, folder: Spot, names: string[], linked: boolean): Promise<void> => {
    const at = [...names, entry.name]
    if (over || LEFT_OUT.test(at.join('/').toLowerCase())) return
    const spot = inside(folder, entry.name)
    // A branch can have a name that is no text, from a time when names were written otherwise. By
    // that name, something else can be found than the folder, so it is not gone into.
    if (untold(entry.name) && !entry.isSymbolicLink()) return
    const kind = await kindOf(entry, spot)
    if (kind === 'folder') return look(spot, at, linked)
    if (kind === 'other') return
    const place = await ledTo(spot, git.real)
    const led = place === null ? null : { real: place, told: spot.told }
    if (led && (await lyingAt(led))?.isDirectory()) await look(led, at, true)
  }
  await look(git, [], false)
}
