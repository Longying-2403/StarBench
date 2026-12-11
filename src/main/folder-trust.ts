// Whether a model may read a folder. The person was asked about it (TrustDialog.tsx) and said yes,
// to the folder by its path and to the place that path led to. A path is no more than a name: a
// folder of a repository can become a link with the next pull, which says nothing about it, and
// the same path then leads to somewhere nobody said yes to. So where it led is written down with
// the yes (`trustedPlaces` in the settings), and looked at again each time the folder is to be
// used. Where it has changed, the person is asked again, and shown where it leads now.
//
// What is compared is the place as it is written once every link is followed (`leadsTo`), and not
// what the system makes of it: a drive letter that stands for a share, or a share that goes by
// another name by now, is the person's own way to the same place. And no computer is gone to that
// they did not say yes to. This comes before anything in the folder is looked at, its `.git` or
// its `.starbench` among it: behind a link to another computer, even that goes there. A folder
// that is not there for now, as its drive was taken out or its computer does not answer, has not
// changed.
//
// Nothing in this file depends on Electron.

import fs from 'node:fs/promises'
import type { FolderTrust } from '../shared/types.ts'
import { ui } from '../shared/ui-text.ts'
import { worktreeFolder, worktreeOfFolder } from '../shared/worktree.ts'
import { leadsThere, leadsTo, linksLeadTo, samePlace, staysWith, untold, writtenOut } from './real-path.ts'
import type { Way } from './real-path.ts'
import { isTrusted, placeNoted } from './settings-model.ts'
import type { StoredSettings } from './settings-model.ts'

type TrustSettings = Pick<StoredSettings, 'trustedFolders' | 'trustedPlaces'>

/** Said to the person of a folder that cannot be used because of a link on the way to it (`Way`, `unclear`). */
export const UNCLEAR = "去这个文件夹的路上有一个链接，看不出它通向哪里，所以不能用。请直接选择它真正所在的文件夹。"

/** How it stands with a folder. */
export interface FolderStanding {
  /** The person said that a model may read it, wherever it led then. */
  said: boolean
  /** Where it led then, where that was written down. */
  noted?: string
  /** Where it is to lead: there, or to its own path where nothing was written down, and then with no link on the way. */
  due: string
  /** Where it leads now. */
  way: Way
  /** It is there, and leads where it is to. */
  holds: boolean
}

/** Looks how it stands with a folder. Nothing in it is looked at, and nobody is asked. */
export async function standingOf(settings: TrustSettings, folder: string, windows: boolean): Promise<FolderStanding> {
  const noted = placeNoted(settings, folder, windows)
  const due = noted ?? writtenOut(folder)
  const way = await leadsTo(folder, noted)
  return { said: isTrusted(settings, folder, windows), ...(noted === undefined ? {} : { noted }), due, way, holds: way.kind === 'there' && leadsThere(way, folder, due) }
}

/** Whether a model may read a folder as it is now. */
export const mayRead = ({ said, holds }: FolderStanding): boolean => said && holds

/**
 * Where a folder is, whatever the person said to a model reading it: `there`, where it is to be;
 * `missing`, be it only for now; or `moved`: it leads somewhere else, or where cannot be told.
 */
export const whereIs = ({ holds, way }: FolderStanding): 'there' | 'missing' | 'moved' => (holds ? 'there' : way.kind === 'missing' ? 'missing' : 'moved')

/**
 * The folder whose yes counts for the folder of a conversation: itself, and the repository for a
 * worktree of the app's, which is asked about no second time.
 */
export function folderAsked(settings: TrustSettings, folder: string, windows: boolean): string {
  const tree = isTrusted(settings, folder, windows) ? null : worktreeOfFolder(folder, windows)
  return tree ? writtenOut(tree.repo) : folder
}

/**
 * Where the folder of a conversation is to lead, for holding what is done there to it (tools.ts).
 * A worktree lies in its repository, wherever that is to lead, with no link on the way from there
 * (`linkAmong` in git.ts). Told from the settings: nothing is looked at.
 */
export function placeDue(settings: TrustSettings, folder: string, windows: boolean): string {
  const asked = folderAsked(settings, folder, windows)
  const due = placeNoted(settings, asked, windows) ?? writtenOut(asked)
  const tree = asked === folder ? null : worktreeOfFolder(folder, windows)
  return tree ? worktreeFolder(due, tree.name, windows) : due
}

/**
 * Every path that a folder goes by, as far as can be told: its own, where it led as the person said
 * yes to it, and where it leads now, also as the system writes that (a drive letter can stand for
 * a folder, and a name can be a short one). Null where nobody can tell where it leads.
 *
 * Nobody goes to another computer for this than its own path names, or they said yes to. Where it
 * is only asked whether the folder is the one that goes by the paths of `near`, nobody goes to one
 * they said yes to either, unless one of those is on it: otherwise it is another folder there.
 */
export async function pathsOf(settings: TrustSettings, folder: string, windows: boolean, near?: readonly string[]): Promise<string[] | null> {
  const noted = placeNoted(settings, folder, windows)
  const way = await linksLeadTo(folder, noted !== undefined && near && !staysWith(noted, near, windows) ? undefined : noted)
  if (way.kind === 'unclear') return null
  // No link is left on the way to that place, which the system would follow by itself.
  const real = way.kind === 'there' ? await fs.realpath(way.place).catch(() => way.place) : way.place
  return untold(real) ? null : [...new Set([writtenOut(folder), noted ?? way.place, way.place, real])]
}

/** How it stands with a folder, as the page is told. One that is not there is told of by its path alone. */
export function trustTold({ said, noted, way, holds }: FolderStanding): FolderTrust {
  if (way.kind === 'unclear') return { kind: 'unclear' }
  if (said && (holds || way.kind === 'missing')) return { kind: 'trusted' }
  return {
    kind: 'ask',
    ...(way.kind === 'away' || (way.kind === 'there' && way.linked) ? { leads: way.place } : {}),
    ...(way.kind === 'away' ? { away: true as const } : {}),
    ...(said ? { said: true as const } : {}),
    ...(noted === undefined ? {} : { before: noted })
  }
}

/**
 * The place that is written down with the person's yes to a folder: where it leads now, as long as
 * that is what they were shown. `shown` arrives from the page, and is left out where they were
 * shown the folder alone: then there may be no link on the way. Undefined for a folder that is not
 * there.
 *
 * A place on another computer, where nobody went yet, is written down by what the link says. Once
 * it is, that computer may be gone to, and where it turns out to lead further there, the person is
 * asked once more.
 */
export function placeAgreed({ way }: FolderStanding, shown: unknown): string | undefined {
  if (way.kind === 'missing') return undefined
  if (way.kind === 'unclear') throw new Error(ui(UNCLEAR))
  const same = typeof shown === 'string' ? samePlace(way.place, shown) : way.kind === 'there' && !way.linked
  if (!same) throw new Error(ui('这个文件夹的实际位置刚刚又变了，所以没有记下来。先点“取消”，再重新选择它，看清楚现在的位置再决定。'))
  return way.place
}
