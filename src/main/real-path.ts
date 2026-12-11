// Where a path really lies once the links on its way are followed, found out one link at a time.
//
// The system follows links by itself, whatever is asked of a path (`realpath`, `stat`, reading the
// file), and a link can name a folder on another computer (`\\server\share`). Windows goes there
// at once and signs in as the person, which is all it takes for that computer to learn what
// stands for their password. A link like that comes along with a repository somebody else made,
// and is met by a file a model reads, or by a picture in an answer. What the link itself says can
// be read without going anywhere (`lstat`, `readlink`). So that is looked at first, and nothing is
// asked of the path as a whole until every link on it is known to stay on this computer.
//
// The system can take the same links to somewhere else than they are followed to here: Windows
// does, behind a junction (`follow`). Where that could be, a path is refused. And what is read,
// written or opened after it was looked at is the place that was found, by a path with no links
// in it, and never the path that was asked about: the system would follow that one by itself.
//
// Nothing in this file depends on Electron.

import { readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import type { Dirent, Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

/** Thrown for a path that is not followed to its end. The message goes on from "The path …". */
export class NotFollowed extends Error {}

/** Thrown where one of the names is not that of a file or a folder itself (`wholeNames`). */
export class NotWhole extends NotFollowed {}

const AWAY = 'leads through a link to another computer, outside the workspace'

/** Thrown for a link to a share of another computer, which was not gone to. */
export class LeadsAway extends NotFollowed {
  /** Where the link says that it leads, with the names that come after it in the path. */
  place: string

  constructor(place: string) {
    super(AWAY)
    this.place = place
  }
}

/** As many links as are followed for one path: more than any has, and fewer than a circle of them. */
const MAX_LINKS = 40

/** What stands for a device, and for a name that says nothing: no computer is called that. */
const DEVICE = '?'

/**
 * The computer a path names, in small letters: null for a path on this one. What Windows reads as
 * the name of a device rather than of a file (`\\.\`, `\\?\` with no drive after it, `\??\`) can
 * lead anywhere, another computer among it (`DEVICE`).
 */
export function hostOf(target: string, windows: boolean = process.platform === 'win32'): string | null {
  if (!windows) return null
  const written = target.replace(/\//g, '\\')
  if (/^\\\?\?\\/.test(written)) return DEVICE
  // The long way to write a path that has a drive.
  if (/^\\\\\?\\[A-Za-z]:\\/.test(written)) return null
  const named = /^\\\\(?:[?.]\\UNC\\)?([^\\]*)/i.exec(written)?.[1].toLowerCase()
  if (named === undefined) return null
  return named === '' || named === '.' ? DEVICE : named
}

/** Whether a path stays on this computer, or on `host`. A device is never taken to be on the same one, not even as another is. */
export function staysOn(target: string, host: string | null): boolean {
  const named = hostOf(target)
  return named === null || (named === host && named !== DEVICE)
}

/** The same, for any of the computers that `others` are on. */
export function staysWith(target: string, others: readonly string[], windows?: boolean): boolean {
  const named = hostOf(target, windows)
  return named === null || (named !== DEVICE && others.some((other) => hostOf(other, windows) === named))
}

/** The mark for what cannot be read (U+FFFD), written by its number so that no editor makes something else of it. */
const UNREADABLE = String.fromCharCode(0xfffd)

/**
 * Whether a name that was read, or what a link says, may be another one than it is told as. What
 * is no text is told with the mark for what cannot be read in its place. On Windows that is half
 * a character (a surrogate that stands alone, as git writes one for three bytes), and elsewhere
 * any bytes that are no text. The system goes by the name as it is. By the one it is told as,
 * something else can lie beside it, and that can be a link to anywhere.
 */
export const untold = (text: string): boolean => text.includes(UNREADABLE)

/** A name as git for Windows tells it. Node has the mark for each of the three bytes of half a character. */
export const toldByGit = (name: Buffer): string => name.toString().replaceAll(UNREADABLE.repeat(3), UNREADABLE)

/** What a link says, taken apart into names, `..` among them. */
const namesIn = (named: string): string[] => named.split(process.platform === 'win32' ? /[\\/]/ : '/').filter((name) => name && name !== '.')

/**
 * Whether a path goes down into a folder and then up again. Where that folder is a link, it leads
 * on from wherever the link does, and not every system and program takes it that way.
 */
function turnsBack(named: string): boolean {
  const names = namesIn(named)
  const down = names.findIndex((name) => name !== '..')
  return down >= 0 && names.includes('..', down)
}

/**
 * Whether git goes by a path that is written in one of its files just as Node does, where it starts
 * from the same folder. On Windows, `C:name` starts from the folder that git is started in.
 */
export const readAlike = (named: string): boolean => !turnsBack(named) && !(process.platform === 'win32' && /^[A-Za-z]:$/.test(path.parse(named).root))

/**
 * Whether where a link leads depends on more than what it says and the folder it lies in, as where
 * it turns back (`turnsBack`). On Windows, `\name` and `C:name` hang on a drive, or on the folder the
 * program is in. A link that says where it leads from its own folder is read there just as it is
 * written. The nothing between two separators in a row counts as a name then, which the `..` after
 * it can go back from: `.\\..\x` leads to the `x` beside the link. And `/` separates nothing:
 * such a link leads nowhere. Git writes `\` for each `/`, and so the one after the other as well.
 */
function unclear(named: string): boolean {
  if (untold(named)) return true
  if (process.platform === 'win32') {
    if (/^(?:[\\/]|[A-Za-z]:)$/.test(path.parse(named).root)) return true
    if (!path.isAbsolute(named) && /\/|\\\\/.test(named)) return true
  }
  return turnsBack(named)
}

/**
 * Whether every one of the names is that of a file or a folder itself. On Windows, what comes after
 * a colon in a name is a part of the file (a stream), and written that way, a link can look as if
 * it was not there at all while the system still goes where it leads.
 */
export function wholeNames(names: readonly string[]): boolean {
  return process.platform !== 'win32' || !names.some((name) => name.includes(':'))
}

/**
 * Whether Windows goes by every name in a path just as it is written. Node always does. Handed on
 * in another way, the path can lead somewhere else: Windows takes a dot off the end of a name, and
 * all dots and blanks off the end of the path. Its shell, which opens files and points them out in
 * their folder, takes them off the names before that as well. So the path of a folder called
 * `tool.exe.` is that of the program `tool.exe` beside it, and opening it runs the program. Windows
 * gives nothing such a name by itself, but what unpacks files can, as can Node.
 *
 * Of the other names that were tried, those of devices alone (such as `nul`) are not taken as they
 * are, and these are not opened at all. The name of a computer can end with a dot (`\\nas.lan.\share`).
 *
 * A short name stands for the whole one: `TOOLEX~1` can be short for `tool.exe.`, and shows none
 * of this. Some programs write it out, and so does the shell. For these, it has to be asked of the
 * path as `realpath` writes it. The shell goes by some other names in its own way (shell-path.ts).
 */
export const asWritten = (target: string): boolean => process.platform !== 'win32' || !/[. ](?:[\\/]|$)/.test(target.slice(path.parse(target).root.length))

/**
 * Whether what a link says is plainly a place in a share of another computer, so that it can be
 * shown to a person as it stands, and compared: `\\computer\share`, and whole names after it.
 */
const inShare = (named: string): boolean => /^[\\/]{2}[^\\/?.][^\\/]*[\\/]+[^\\/]/.test(named) && !unclear(named) && wholeNames(namesIn(named))

/** A path written out in full. Windows takes a drive with nothing after it for wherever a program is on that drive. */
export const writtenOut = (target: string): string => path.resolve(process.platform === 'win32' && /^[A-Za-z]:$/.test(target) ? `${target}\\` : target)

/** Whether two paths name the same place, as they are written: to Windows, in letters of either case. */
export function samePlace(a: string, b: string, windows: boolean = process.platform === 'win32'): boolean {
  const [one, other] = [writtenOut(a), writtenOut(b)]
  return windows ? one.toLowerCase() === other.toLowerCase() : one === other
}

// On Windows, a junction does not have to say where it leads from the letter of a drive. One that
// a drive is mounted by has the number of the volume, and another can have the name of a device.
// Node takes none of these for a link: `lstat` tells of the folder that it leads to, or that there
// is nothing where it leads nowhere, or to a pipe. But the folder that it lies in tells of it as of
// a link. None of them was seen to lead to another computer.
//
// This is asked of what is in a repository, as a link leads out of it. On the way to a repository,
// a drive that is mounted there is as good as any folder.

/** What a folder tells as links, by their names in small letters. Files that are kept in the cloud, for one, are told as links, too. Null where it cannot be read. */
export type LinksTold = ReadonlySet<string> | null

/** A name in small letters. At the end of a word, a sigma becomes a letter of its own that way, which it does not to Windows. */
const small = (name: string): string => name.toLowerCase().replaceAll('ς', 'σ')

/** A name by what git for Windows finds by it. It reads half a character as one mark, and Node as three, so any number of them in a row is as good as one. */
export const foundBy = (name: string): string => small(name.replace(new RegExp(`${UNREADABLE}+`, 'g'), UNREADABLE))
const linksAmong = (entries: readonly Dirent[]): LinksTold => new Set(entries.filter((entry) => entry.isSymbolicLink()).map(({ name }) => small(name)))

export function linksToldIn(folder: string): LinksTold {
  try {
    return linksAmong(readdirSync(folder, { withFileTypes: true }))
  } catch {
    return null
  }
}

/** The same, where each folder is asked only once. That is for many places, as a folder can have much in it. */
export function linksOnce(): (folder: string) => LinksTold {
  const told = new Map<string, LinksTold>()
  return (folder) => {
    if (!told.has(folder)) told.set(folder, linksToldIn(folder))
    return told.get(folder) ?? null
  }
}

/**
 * Whether what `lstat` tells as a folder lies there itself. Nothing more is asked where the folder
 * above tells of no such link, which `linksIn` can know: what is asked otherwise goes by way of the
 * folder, and that can be a link by now. Otherwise, it does where it is on the same volume and the
 * system knows no other place for it, or does not tell. A name that is not told there can be the
 * short one of a link, and is asked about where there is any.
 */
export async function isOwnFolder(at: string, stat: Stats, linksIn?: (folder: string) => LinksTold): Promise<boolean> {
  if (!stat.isDirectory()) return false
  if (process.platform !== 'win32') return true
  const above = path.dirname(at)
  const links = linksIn ? linksIn(above) : await fs.readdir(above, { withFileTypes: true }).then(linksAmong, () => null)
  return !canBeLink(at, links) || liesThere(at, stat)
}

/** The same, told at once. */
export function isOwnFolderSync(at: string, stat: Stats, linksIn: (folder: string) => LinksTold): boolean {
  if (!stat.isDirectory()) return false
  if (process.platform !== 'win32' || !canBeLink(at, linksIn(path.dirname(at)))) return true
  try {
    return isPlace(at, stat, realpathSync.native(at), realpathSync.native(path.dirname(at)), statSync(path.dirname(at)))
  } catch {
    return true
  }
}

/** The same of a folder that is told as a link by what it lies in. */
export const liesThere = (at: string, stat: Stats): Promise<boolean> =>
  Promise.all([fs.realpath(at), fs.realpath(path.dirname(at)), fs.stat(path.dirname(at))]).then(
    ([real, above, outer]) => isPlace(at, stat, real, above, outer),
    () => true
  )

/** Short names have a `~` and a number. */
const canBeLink = (at: string, links: LinksTold): boolean => links === null || links.has(small(path.basename(at))) || (links.size > 0 && /~\d/.test(path.basename(at)))
const isPlace = (at: string, stat: Stats, real: string, above: string, outer: Stats): boolean => stat.dev === outer.dev && samePlace(real, path.join(above, path.basename(at)))

/** Whether such a link lies at a path of which `lstat` says that nothing does. What is there cannot be read as a link then, and what is not there cannot be found. */
export async function isHiddenLink(at: string): Promise<boolean> {
  return process.platform === 'win32' && fs.readlink(at).then(() => true, isNoLinkThere)
}

/** The same, told at once. */
export function isHiddenLinkSync(at: string): boolean {
  if (process.platform !== 'win32') return false
  try {
    readlinkSync(at)
    return true
  } catch (err) {
    return isNoLinkThere(err)
  }
}
const isNoLinkThere = (err: unknown): boolean => (err as NodeJS.ErrnoException).code === 'EINVAL'

/** How many names a path written in full has below the top of its drive, or of its share. */
const depthOf = (full: string): number => path.relative(path.parse(full).root, full).split(path.sep).filter(Boolean).length

/** Whether `full` lies in `root`, or is it; both written out in full. */
export function within(root: string, full: string): boolean {
  const rel = path.relative(root, full)
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

/**
 * Where the way to a path written in full is begun, and the names from there. What lies in `home`
 * is begun there: the way to that is known, and may lead through folders that the person is not
 * let look at. Anything else is begun at the top, since a link can be anywhere on the way.
 * Everything that is gone by comes from here, what a path says and what a link does.
 */
function wayTo(target: string, home: string): { from: string; names: string[] } {
  const from = within(home, target) ? home : path.parse(target).root
  const names = path.relative(from, target).split(path.sep).filter(Boolean)
  if (!wholeNames(names)) throw new NotWhole('has a colon in one of its names, or in what a link on the way says, which is not allowed')
  return { from, names }
}

/** How far a path could be followed. */
export interface Followed {
  /** As much of it as is there, with no link left in it. */
  real: string
  /** The names that come after that in the path, and are not there. */
  missing: string[]
  /** They are where a link leads, and not the path's own: the link leads nowhere. */
  broken: boolean
  /** How many links it went by. */
  links: number
  /** The folders that the names on the way were looked for in, each as often as that was. */
  through: string[]
}

/** How the way to a folder itself is followed (`leadsTo`), rather than the way to something in one. */
export interface ToFolder {
  /**
   * One more computer that a link may lead to. From a computer that was got to by way of a link,
   * no link may lead on to another one, or back.
   */
  host: string | null
}

/**
 * Follows a path written in full. `home` is a folder that is where it says it is, with no link on
 * the way to it, as `realpath` gives one: a link may lead anywhere on this computer, or on the one
 * that `home` is on. Throws `NotFollowed` for a link that leads to another computer, without going
 * there. The path itself is taken to be on one of the two.
 *
 * It answers with the place the system goes to as well, or not at all. On Windows, the `..` of a
 * symbolic link count from where the junction before it lies; behind another symbolic link they
 * count from where that one leads. Node does not tell the two apart. As long as the `..` go up no
 * further than the folder that was led to, both come to the same. A link that goes up further is
 * not followed, not even where it comes back into that folder by its name. This is about links
 * behind one that names its place in full, as every junction does. Links on the way to that place
 * count from where they lie themselves.
 *
 * On the way to a folder itself (`to`), what cannot be looked at ends in no error:
 *
 *   - A folder that the person is not let look at is gone through, where more names come after
 *     it, as Windows lets them through to what they may use further in. It is none that a
 *     repository of theirs has made a link of: they could look at that. As it may be a link all
 *     the same, no link behind it may go up out of it.
 *   - Anything else counts as not there: a computer does not answer, for one.
 */
export async function follow(target: string, home: string, to?: ToFolder): Promise<Followed> {
  const host = hostOf(home)
  const hosts = [host, to?.host ?? null]
  const start = wayTo(target, home)
  let at = start.from
  const rest = start.names
  /** As many of the names ahead as come from links. */
  let linked = 0
  /** For each link that names its place in full, until that place is reached: how many names come after its own. */
  const going: number[] = []
  /** The last such place that was reached, or a folder that cannot be looked at: no link behind it may go up out of it. Null while on the way to the next. */
  let ledTo: string | null = null
  let links = 0
  const through: string[] = []
  while (rest.length > 0) {
    through.push(at)
    const next = path.join(at, rest[0])
    const stat = await fs.lstat(next).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null
      if (!to) throw err
      return rest.length > 1 && (err.code === 'EPERM' || err.code === 'EACCES') ? 'unseen' : null
    })
    if (!stat) return { real: at, missing: rest, broken: linked > 0, links, through }
    rest.shift()
    if (linked > 0) linked--
    if (stat === 'unseen') {
      at = next
      ledTo = at
    } else if (!stat.isSymbolicLink()) {
      at = next
    } else {
      if (++links > MAX_LINKS) throw new NotFollowed('goes through more links than can be followed')
      const named = await fs.readlink(next)
      const from = hostOf(next)
      if (to && from !== null && from !== host && path.isAbsolute(named) && hostOf(named) !== from) {
        throw new NotFollowed('goes through a link on another computer that leads out of it')
      }
      if (!hosts.some((allowed) => staysOn(named, allowed))) throw inShare(named) ? new LeadsAway(path.join(named, ...rest)) : new NotFollowed(AWAY)
      if (unclear(named)) throw new NotFollowed('goes through a link that cannot be followed safely')
      // As far up as it goes: any `..` comes before everything else in it.
      const ups = path.isAbsolute(named) ? [] : namesIn(named).filter((name) => name === '..')
      // Windows does not stop at the top of a drive, where `path.resolve` does. Such a link leads
      // nowhere there. Where the letter of the drive stands for a folder, it leads out of that one.
      if (process.platform === 'win32' && ups.length > depthOf(at)) throw new NotFollowed('goes through a link that goes up past the top of the drive')
      if (path.isAbsolute(named)) {
        going.push(rest.length)
        ledTo = null
      } else if (ledTo !== null) {
        if (!within(ledTo, path.resolve(at, ...ups))) {
          throw new NotFollowed('goes through a link and then, by another one, out of the folder the first leads to; use the real path of that folder instead of the first link')
        }
      }
      // The way to where it leads can have links of its own.
      const ahead = wayTo(path.resolve(at, named), home)
      at = ahead.from
      rest.unshift(...ahead.names)
      linked += ahead.names.length
    }
    for (; going.length > 0 && rest.length <= going[going.length - 1]; going.pop()) ledTo = at
  }
  return { real: at, missing: [], broken: false, links, through }
}

/** Where the way to a folder leads, as far as it can be told without going where nobody said yes to. */
export type Way =
  /**
   * To `place`, with every link on the way followed. `linked`: there are some, and so it is another
   * place than the path says. Nothing is there where it is `missing`, or nothing that can be looked
   * at now: a drive was taken out, or a computer does not answer. There could be more links then.
   */
  | { kind: 'there' | 'missing'; place: string; linked: boolean }
  /** To another computer, by way of a link. Nobody went there: `place` is what the link says, with the names after it. */
  | { kind: 'away'; place: string }
  /** Where it leads cannot be told (`NotFollowed`). */
  | { kind: 'unclear' }

/**
 * Whether the system goes by a path to `place`, where it was followed to: `there`, or `missing`
 * where it goes nowhere by it, or `unclear` where it goes somewhere else. Some drives cannot tell
 * where anything on them really lies: for those, it is there. To answer this, the system goes
 * wherever it reads that the links lead (`leadsTo`).
 */
async function goneTo(full: string, place: string): Promise<'there' | 'missing' | 'unclear'> {
  const [way, at] = await Promise.all([full, place].map((one) => fs.realpath(one).catch((err: NodeJS.ErrnoException) => err)))
  // One that may be another than it is told as can be told as the same one.
  if (typeof way === 'string') return typeof at === 'string' && samePlace(way, at) && !untold(way) ? 'there' : 'unclear'
  return typeof at !== 'string' && at.code === way.code ? 'there' : 'missing'
}

/**
 * Finds out where the way to a folder leads. Every folder on it is looked at, from the top of the
 * drive or of the share on, as any of them can have become a link: a pull makes one of any folder
 * that its repository holds, without a word.
 *
 * `known` is where the person was told that the folder leads, and said yes to. No other computer
 * is gone to than the one it is on, and the one that the path of the folder itself names.
 *
 * This is what the links say. It is enough to list a folder, and not to use one (`leadsTo`).
 */
export async function linksLeadTo(folder: string, known?: string): Promise<Way> {
  const full = writtenOut(folder)
  try {
    const { real, missing, links } = await follow(full, path.parse(full).root, { host: known === undefined ? null : hostOf(known) })
    // The top of a drive or of a share is none of the names that were looked at on the way.
    const there = missing.length === 0 && (real !== path.parse(real).root || (await fs.lstat(real).then(() => true, () => false)))
    return { kind: there ? 'there' : 'missing', place: path.join(real, ...missing), linked: links > 0 }
  } catch (err) {
    if (err instanceof LeadsAway) return { kind: 'away', place: err.place }
    if (err instanceof NotFollowed) return { kind: 'unclear' }
    // A link that was there, and could not be read.
    return { kind: 'missing', place: full, linked: true }
  }
}

/**
 * Finds out where a folder leads that is to be used. That is done by its own path, and the system
 * follows the links on it by itself. So where they lead to the place the person said yes to
 * (`linksLeadTo`), the system has the last word: it has to go there as well, however it reads what
 * they say. It is asked nowhere else, as it goes to wherever it reads that they lead, another
 * computer among it. Only there would the folder be used by its path all the same.
 *
 * So this keeps what lies in another folder from being used, and not the system from going to
 * another computer: by the time it has answered, it has been there. That is up to what `follow`
 * refuses, and none of it can be let through because there is this.
 */
export async function leadsTo(folder: string, known?: string): Promise<Way> {
  const way = await linksLeadTo(folder, known)
  if (way.kind !== 'there' || !way.linked || known === undefined || !samePlace(way.place, known)) return way
  const kind = await goneTo(writtenOut(folder), way.place)
  return kind === 'unclear' ? { kind } : { ...way, kind }
}

/**
 * Whether the way to a folder leads to `place`, be something there or not. To lead to its own path,
 * it has to go by no link: where letters of either case make two names, a link can lead to another
 * folder that would be taken for the same one.
 */
export function leadsThere(way: Way, folder: string, place: string): boolean {
  if (way.kind !== 'there' && way.kind !== 'missing') return false
  return samePlace(way.place, place) && !(way.linked && samePlace(place, folder))
}

/**
 * Where a path written in full really lies, for what is read by the app itself and not by a tool:
 * null where nothing is there, or where the way to it leads to another computer than `home` is on
 * (as for `follow`, no link leads to `home` itself). Other failures are thrown.
 */
export async function realPlace(target: string, home: string): Promise<string | null> {
  if (!staysOn(target, hostOf(home))) return null
  try {
    const { real, missing } = await follow(target, home)
    return missing.length > 0 ? null : real
  } catch (err) {
    if (err instanceof NotFollowed) return null
    throw err
  }
}
