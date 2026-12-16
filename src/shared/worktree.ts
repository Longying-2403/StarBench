import { currentUiLanguage, ui } from './ui-text.ts'
// A worktree of the app's making: a second checkout of a repository, in a folder of its own
// inside the repository, on a git branch of its own. A conversation that works in one changes
// that copy and not the folder the person works in, until its work is merged back.
//
// Here is what the page and the main process both go by: how a worktree is named, where it lies,
// and how what git tells of it is read. Git itself is run in the main process only (main/git.ts,
// main/worktrees.ts).

/** The folder of the app's own in a repository. Git is told to leave it alone (`EXCLUDE_LINE`). */
export const APP_FOLDER = '.starbench'
/** The folder in it that holds the worktrees, one folder each. */
export const WORKTREES_FOLDER = 'worktrees'
/** What the name of a worktree's git branch begins with: `starbench/<name>`. */
export const BRANCH_PREFIX = 'starbench/'
/**
 * The line in `.git/info/exclude` that keeps the app's folder out of `git status` and out of
 * `git add`. Without it a `git add -A` in the repository would take every worktree in as a
 * repository of its own.
 */
export const EXCLUDE_LINE = `/${APP_FOLDER}/`

/** What a conversation keeps of the worktree it works in. The worktree's folder is the conversation's `workspace`. */
export interface WorktreeInfo {
  /** The repository it is a worktree of: the folder the person chose for the conversation. */
  repo: string
  /** Its name: the folder under `.starbench/worktrees`, and what follows `starbench/` in the name of its git branch. */
  name: string
  /** The commit it was started from. */
  base: string
}

/** Whether a path names a folder in full, as Windows or any other system writes one. */
const inFull = (folder: string): boolean => /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(folder)
/** The name git gives a commit, whole or shortened. */
const COMMIT = /^[0-9a-f]{7,64}$/

/**
 * The worktree a conversation's file says it works in, where what the file says reads like one.
 * A file can be changed by hand, and the app runs git in the folder that is named here: so the
 * repository has to be named in full, the name has to be one a worktree can have, and nothing
 * else of what the file says is taken along.
 */
export function readWorktree(value: unknown): WorktreeInfo | undefined {
  const told = typeof value === 'object' && value !== null ? (value as Partial<WorktreeInfo>) : null
  if (!told || typeof told.repo !== 'string' || !inFull(told.repo) || !isWorktreeName(told.name) || typeof told.base !== 'string' || !COMMIT.test(told.base)) return undefined
  return { repo: told.repo, name: told.name, base: told.base }
}

/** How long the name of a worktree may be. */
export const WORKTREE_NAME_LIMIT = 40

const NAME = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
/** The names Windows keeps for its devices: no folder can have one. */
const DEVICE = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/

/**
 * Whether a text can name a worktree: small letters, digits and hyphens, beginning and ending
 * with a letter or a digit. The same text names a folder and a git branch, and is typed into
 * commands, so it is kept to what all of them take as it is written.
 */
export function isWorktreeName(value: unknown): value is string {
  return typeof value === 'string' && NAME.test(value) && !DEVICE.test(value)
}

/** What the person typed, made into a name as far as that can be done: empty when nothing of it can stand in one. */
export function tidyWorktreeName(text: string): string {
  const tidy = text
    .toLowerCase()
    .replace(/[\s_./\\]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, WORKTREE_NAME_LIMIT)
    .replace(/-+$/, '')
  return isWorktreeName(tidy) ? tidy : ''
}

/**
 * A name for a new worktree where the person gave none: the day, and a number that no worktree
 * of that day has yet (`1125-1`, `1125-2`). `taken` holds the names in use.
 */
export function suggestWorktreeName(taken: readonly string[], now: Date = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, '0')
  const day = `${two(now.getMonth() + 1)}${two(now.getDate())}`
  const used = new Set(taken)
  for (let n = 1; ; n++) {
    const name = `${day}-${n}`
    if (!used.has(name)) return name
  }
}

/** The name of the git branch a worktree is on. */
export const branchOf = (name: string): string => `${BRANCH_PREFIX}${name}`

/** A folder path without separators at its end, and the separator its system writes. */
function rooted(folder: string, windows: boolean): { root: string; sep: string } {
  return { root: folder.replace(/[\\/]+$/, ''), sep: windows ? '\\' : '/' }
}

/** Where the worktrees of a repository lie. */
export function worktreesFolder(repo: string, windows: boolean): string {
  const { root, sep } = rooted(repo, windows)
  return [root, APP_FOLDER, WORKTREES_FOLDER].join(sep)
}

/** The folder of one worktree. */
export function worktreeFolder(repo: string, name: string, windows: boolean): string {
  return `${worktreesFolder(repo, windows)}${windows ? '\\' : '/'}${name}`
}

/**
 * Which repository a folder is a worktree of, and under what name, as far as its path tells:
 * the reverse of `worktreeFolder`. Null for any other folder.
 */
export function worktreeOfFolder(folder: string, windows: boolean): { repo: string; name: string } | null {
  const parts = folder.replace(/[\\/]+$/, '').split(windows ? /[\\/]/ : /\//)
  if (parts.length < 4) return null
  const [app, holder, name] = parts.slice(-3)
  const same = (a: string, b: string): boolean => (windows ? a.toLowerCase() === b.toLowerCase() : a === b)
  if (!same(app, APP_FOLDER) || !same(holder, WORKTREES_FOLDER) || !isWorktreeName(name)) return null
  const repo = parts.slice(0, -3).join(windows ? '\\' : '/')
  return repo ? { repo, name } : null
}

/**
 * The folder a conversation belongs to in the list: the repository, for one that works in a
 * worktree, and its own folder otherwise. Trust, the notes of the workspace and its place in the
 * sidebar go by this folder, so that a worktree is not a workspace of its own.
 */
export function projectFolder(session: { workspace: string; worktree?: Pick<WorktreeInfo, 'repo'> }): string {
  return session.worktree?.repo || session.workspace
}

/** A file that is not as it was, and how it differs. */
export interface ChangedFile {
  /** From the root of the repository, with forward slashes, as git writes it. */
  path: string
  change: 'added' | 'modified' | 'deleted'
  /** Both sides of a merge changed it, and the merge is not finished. */
  conflict?: true
  /**
   * For such a file, how the two sides stand, in git's two letters: `UU` where both changed it,
   * `AA` where both added it, and others (`UD`, `DU`, …) where a side deleted or moved it. Only
   * in the first two can git have written the marks of a conflict into the file.
   */
  sides?: string
}

/**
 * Reads `git status --porcelain=v1 -z --no-renames`: one entry for each path that is not as the
 * last commit has it. An entry is two letters, a space and the path, and ends with a NUL.
 */
export function readStatus(text: string): ChangedFile[] {
  const files: ChangedFile[] = []
  for (const entry of text.split('\0')) {
    if (entry.length < 4) continue
    const [x, y] = entry
    const path = entry.slice(3)
    // Both sides of a merge have something to say of the path: U on either side, or added or deleted by both.
    const conflict = x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')
    const change = x === '?' || x === 'A' ? 'added' : x === 'D' || y === 'D' ? 'deleted' : 'modified'
    files.push(conflict ? { path, change: 'modified', conflict: true, sides: `${x}${y}` } : { path, change })
  }
  return files
}

/**
 * Reads `git diff --name-status -z --no-renames`: a letter, a NUL, the path, a NUL, and so on.
 */
export function readNameStatus(text: string): ChangedFile[] {
  const parts = text.split('\0')
  const files: ChangedFile[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const letter = parts[i][0]
    const path = parts[i + 1]
    if (!letter || !path) continue
    files.push({ path, change: letter === 'A' ? 'added' : letter === 'D' ? 'deleted' : 'modified' })
  }
  return files
}

/** A worktree as git knows it. The main folder of the repository is the first of them. */
export interface KnownWorktree {
  /** Its folder, as git names it: where it really lies, and with forward slashes on Windows as well. */
  path: string
  /** Locked (`git worktree lock`): what was written then, empty where nothing was. Null where it is not, as far as git tells. */
  lock: string | null
  /** The commit that it is at, where it is on no git branch. Null where it is on one, and empty where git could not tell. */
  head: string | null
}

/** What git writes a letter or a sign for, after a backslash. It writes any other that does not show by its number, in three digits from 0 to 7. */
const WRITTEN: Readonly<Record<string, string>> = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' }
/** Text as git writes it on one line: in quotes where something in it could be taken for something else, and as it is otherwise. */
const unquoted = (text: string): string =>
  /^".*"$/.test(text) ? text.slice(1, -1).replace(/\\([0-7]{3}|.)/g, (_all, code: string) => WRITTEN[code] ?? (code.length > 1 ? String.fromCharCode(parseInt(code, 8)) : code)) : text

/**
 * Reads `git worktree list --porcelain`: some lines for each worktree, the first of which names its
 * folder. With `-z` each line ends with a NUL. Git before 2.36 only ends them as lines, and writes
 * in quotes what a person wrote as they locked one, where that takes more than one line, for one.
 */
export function readWorktreeList(text: string, end: '\0' | '\n'): KnownWorktree[] {
  const known: KnownWorktree[] = []
  let at = ''
  for (const line of text.split(end)) {
    const last = known.at(-1)
    if (line.startsWith('worktree ')) {
      known.push({ path: line.slice('worktree '.length), lock: null, head: '' })
      at = ''
    } else if (last && (line === 'locked' || line.startsWith('locked '))) {
      last.lock = (end === '\n' ? unquoted : String)(line.slice('locked '.length)).trim()
    } else if (/^HEAD [0-9a-f]+$/.test(line)) {
      // There are only zeros where git could not read it.
      at = line.slice('HEAD '.length).replace(/^0+$/, '')
    } else if (last && line === 'detached') {
      last.head = at
    } else if (last && (line === 'bare' || line.startsWith('branch '))) {
      last.head = null
    }
  }
  return known
}

/**
 * How a worktree is one no more. Its folder is `missing`: deleted by hand, or moved away, and
 * what was changed in it and not committed went with it. Or the folder is `left`: it is still
 * there, and so are the files in it, but the `.git` file that git wrote into it is gone, or names
 * no worktree of this repository, so git takes it for no worktree and is not run in it. Which of
 * the two it is matters to whoever is told: in the second, nothing written in it was lost.
 */
export type GoneFolder = 'missing' | 'left'

/** How a worktree stands against the folder its work is merged into. */
export interface WorktreeState {
  /** The worktree is one no more (`GoneFolder`); false while it is. What it had committed is still told, by its git branch. */
  gone: false | GoneFolder
  /** Paths changed in the worktree and not committed. */
  uncommitted: number
  /** Commits the worktree has that the main folder does not. */
  ahead: number
  /** Commits the main folder has that the worktree does not. */
  behind: number
  /** Every file the worktree has changed since the two parted, committed or not. */
  files: ChangedFile[]
  /**
   * The git branch the main folder is on, which a merge goes into. Null while it is on none. A
   * merge that the person asks for goes with it as well, and is made only while the main folder is
   * still on it.
   */
  target: string | null
  /** A merge begun in the worktree is not finished: the files both sides changed. */
  conflicts: string[]
  /**
   * The commit the worktree is at, as the page is told it; null where it is gone, or at none. A
   * merge that the person asks for goes with it, and is made only while the worktree is still at
   * it: what would come over is then what was counted here.
   */
  at: string | null
}

/** Whether a worktree holds work that the main folder does not have: deleting it would lose that. */
export const hasUnmerged = (state: Pick<WorktreeState, 'uncommitted' | 'ahead'>): boolean => state.uncommitted > 0 || state.ahead > 0

/** What a merge that went through left: enough to show it, and to take it back. */
export interface Merged {
  /** The commit the main folder was at before, and the one it is at now. */
  before: string
  after: string
  /** The git branch of the main folder that took the work. */
  target: string
  files: ChangedFile[]
  /** How many commits came with it. */
  commits: number
}

/**
 * Why the files of a step in the main folder could not all be looked at afterwards, said in two
 * ways as an error of the main process is: `said` in English, for a model that asked for the
 * step, and `told` in the language of the app, for the person.
 */
export interface Unlooked {
  said: string
  told: string
}

/**
 * What was seen of the files of a merge once git was asked to make it in the main folder. Git
 * cannot delete or write a file that another program has open, and where it only could not delete
 * one it says so in a warning, and ends as if all was done.
 */
export interface MergeSeen {
  /**
   * Files of the merge that are not as they should be by now. Where the merge was made: those
   * that are not as its commit has them, one that it deletes and that still lies there among
   * them. Where it was not: those that git had written, brought or deleted all the same before it
   * ended. Nothing was done to any of them.
   */
  left?: string[]
  /** Why it could not be looked at all of them. */
  unchecked?: Unlooked
}

/**
 * How bringing a worktree's work into the main folder ended. The main folder is only ever moved
 * forward to a commit of the worktree's: where the two have both moved on, the main folder's
 * commits are merged into the worktree first, so a clash is found and solved there.
 */
export type MergeOutcome =
  /** The merge is made, whatever was seen of the files of the main folder then. */
  | ({ kind: 'merged' } & Merged & MergeSeen)
  /** The worktree has nothing the main folder lacks. */
  | { kind: 'nothing' }
  /** The main folder has moved on, and what it changed clashes with the worktree's changes in these files. Nothing was changed. */
  | { kind: 'conflict'; files: string[] }
  /**
   * These files of the main folder are changed and not committed, or lie where the merge would
   * put something else (also ones git ignores, which it would write over without a word), and the
   * merge would write over them, or delete them. One that ends with `/` is a whole folder. Nothing
   * was changed.
   */
  | { kind: 'blocked'; files: string[] }
  /**
   * Git ended badly and made no merge: the main folder is still at the commit it was at, and
   * `detail` is what git said. Mostly it could not write a file, and has written, brought and
   * deleted others before (`left`), so that the main folder is not as its commit any more.
   */
  | ({ kind: 'failed'; detail: string } & MergeSeen)
  /** Files would go in folders of the main folder that are links (`LINKED_FOLDER`). Nothing was changed. */
  | { kind: 'linked'; folders: string[] }
  /**
   * A merge begun in the worktree is not finished: `files` still hold its marks, and `undecided`
   * are in conflict without marks to go by (a binary file, a file one side deleted) and are as the
   * merge left them, so that nobody has said which side they keep.
   */
  | { kind: 'unfinished'; files: string[]; undecided: string[] }
  /** The main folder is on no git branch. */
  | { kind: 'detached' }
  /** The main folder is in the middle of a merge or the like of its own. */
  | { kind: 'busy' }
  /** The worktree is one no more (`GoneFolder`). */
  | { kind: 'gone'; folder: GoneFolder }
  | Elsewhere
  /**
   * The worktree is at another commit than the one it was shown at (`WorktreeState.at`): another
   * program committed there, or moved it. Nothing was merged, and what is shown is to be looked at again.
   */
  | { kind: 'moved' }
  /**
   * The main folder is on another git branch than the one the merge was asked for into, or at
   * another commit than when it was made ready: another program moved it or committed there
   * meanwhile, such as an editor. It was left as it is.
   */
  | { kind: 'mainMoved' }

/**
 * The worktree is not on its own git branch (`own`), which is what its state is counted by: the
 * person moved it to another (`branch`), or to no branch at commits that are not those of its
 * own branch with nothing but its own on top (`branch` null). What would be committed, brought
 * in or merged is not what is shown. Nothing was changed.
 */
export interface Elsewhere {
  kind: 'elsewhere'
  branch: string | null
  own: string
}

/** How bringing the main folder's commits into a worktree ended. */
export type UpdateOutcome =
  /** The worktree had them all. */
  | { kind: 'current' }
  | { kind: 'updated'; commit: string }
  /**
   * Both changed these files. Unless it was asked to be given up, the merge is left open in the
   * worktree, with its marks in the files. `undecided` are those of them that took no marks: a
   * binary file, or a file one side deleted. For those a side has to be chosen with git.
   */
  | { kind: 'conflict'; files: string[]; undecided: string[]; open: boolean }
  /** The worktree has changes that are not committed: they are committed first. */
  | { kind: 'dirty'; files: number }
  /** The worktree is one no more (`GoneFolder`). */
  | { kind: 'gone'; folder: GoneFolder }
  /** The worktree is on another git branch than its own: the merge would be made on that one. */
  | Elsewhere

/** At most this many files are kept with the record of a merge; `fileCount` says how many there were. */
export const MERGE_FILES_KEPT = 200

/** A merge as a conversation keeps it: enough to show it where it was made, and to take it back. */
export interface MergeRecord extends Merged {
  /** Tells it from the other merges of the conversation. */
  id: string
  /** When it was made, in milliseconds since 1970. */
  at: number
  /** How many messages of the person the conversation held by then: the record is shown at the end of that turn. */
  turn: number
  /** How many files it changed. `files` holds the first of them (`MERGE_FILES_KEPT`). */
  fileCount: number
  /** When it was taken back, where it was. */
  undone?: number
}

/** A merge as it is written down with its conversation. */
export function mergeRecord(merged: Merged, id: string, at: number, turn: number): MergeRecord {
  const { before, after, target, files, commits } = merged
  return { id, at, turn, before, after, target, commits, fileCount: files.length, files: files.slice(0, MERGE_FILES_KEPT) }
}

/** How many merges a conversation keeps of its worktree: the oldest give way. */
export const MERGES_KEPT = 100

/**
 * The merges a conversation's file holds, each as the app writes it; what does not read like one
 * is left out. Taking a merge back moves the main folder to the commit named in it, so the two
 * commits have to read like commits.
 */
export function readMerges(value: unknown): MergeRecord[] {
  const text = (part: unknown): part is string => typeof part === 'string' && part !== ''
  const count = (part: unknown): number => (typeof part === 'number' && Number.isFinite(part) && part >= 0 ? Math.floor(part) : 0)
  const merges: MergeRecord[] = []
  for (const entry of Array.isArray(value) ? value : []) {
    const told = typeof entry === 'object' && entry !== null ? (entry as Partial<MergeRecord>) : null
    if (!told || !text(told.id) || !text(told.target) || !COMMIT.test(String(told.before)) || !COMMIT.test(String(told.after)) || typeof told.at !== 'number') continue
    const files = (Array.isArray(told.files) ? told.files : []).filter(
      (file): file is ChangedFile => typeof file === 'object' && file !== null && text(file.path) && (file.change === 'added' || file.change === 'modified' || file.change === 'deleted')
    )
    merges.push({
      id: told.id,
      at: told.at,
      turn: count(told.turn),
      before: String(told.before),
      after: String(told.after),
      target: told.target,
      commits: count(told.commits),
      fileCount: Math.max(count(told.fileCount), files.length),
      files: files.slice(0, MERGE_FILES_KEPT).map((file) => ({ path: file.path, change: file.change })),
      ...(typeof told.undone === 'number' ? { undone: told.undone } : {})
    })
  }
  return merges.slice(-MERGES_KEPT)
}

/**
 * What was seen of the files of a merge once git was asked to go back to the commit before it.
 * Git cannot delete or write a file that another program has open, and where it only could not
 * delete one it says so in a warning, and ends as if all was done.
 */
export interface UndoSeen {
  /**
   * Files of the merge that are not as they should be by now. Where the merge was taken back:
   * those that are not as they were before it. Where it was not: those that git had changed or
   * deleted all the same before it stopped. Nothing was done to any of them.
   */
  left?: string[]
  /** Why it could not be looked at all of them. */
  unchecked?: Unlooked
}

/** How taking a merge back ended. */
export type UndoOutcome =
  /** The main folder is back at the commit before the merge, whatever was seen of its files then. */
  | ({ kind: 'undone' } & UndoSeen)
  /**
   * The main folder is no longer where the merge left it: something was committed since, or it
   * is on another git branch now (or on none), and that one is not the merge's to move.
   */
  | { kind: 'moved' }
  /**
   * Git did not go back, and the main folder is still at the commit of the merge; `detail` is what
   * git said. Mostly changes of the main folder that are not committed are in the way, and git has
   * touched nothing then. Where it could not write a file, it has changed others before (`left`).
   */
  | ({ kind: 'blocked'; detail: string } & UndoSeen)
  /**
   * What was never committed there, or cannot be told, lies at places that this needs: git would
   * write over it, or delete it. One that ends with `/` is a whole folder.
   */
  | { kind: 'inTheWay'; files: string[] }
  /** Files would come back or go in folders that are links (`LINKED_FOLDER`). */
  | { kind: 'linked'; folders: string[] }

/**
 * What is said of folders that git keeps files in and that are links, where a file in one of them
 * would come or go. What to do then comes after it. To move the link out of the way would not do:
 * to git, all files in the folder would be deleted.
 */
export const LINKED_FOLDER =
  "git 可能会把文件写到链接指向的位置，也可能在删掉里面的文件时，把链接也一起删掉。链接没了以后，文件夹里其他提交过的文件会显示为“已删除”，下一次提交就会把它们也删掉，所以不要只移走链接。先把链接换成真正的文件夹，里面放上同样的文件，"

/** How removing a worktree ended. */
export type RemoveOutcome =
  | { kind: 'removed' }
  /**
   * It holds work the main folder does not have, and was not told to throw that away. `unseen`:
   * so many of the files are ones that git was told not to look at, and that are changed or may
   * be. They are in no list of changes, and are not merged. Left out where there are none.
   * `modules`: it holds something of modules, which are not looked into. It can be all there is.
   * `missed`: so many of the files are ones that git does not find, or folders that cannot be
   * looked into, and `first` is one of them. They are in no list of changes, and are not merged
   * either. Left out where there are none. `uncounted`: git keeps the refs of its repository in a
   * table (reftable), so the commits that refs of the worktree alone name were not counted; there
   * may be some that are only there. It can be all there is.
   */
  | { kind: 'unmerged'; files: number; commits: number; unseen?: number; modules?: true; uncounted?: true; missed?: Missed }
  /**
   * Its folder is what was left of it (`GoneFolder`), and still holds files: git knows nothing of
   * them, so which of them are changes nobody can tell, and they go only on the person's yes.
   * `files` is how many there are, as far as `LEFT_COUNTED`; `commits`, what its git branch has
   * that the main folder does not. Nothing was changed.
   */
  | { kind: 'left'; files: number; commits: number }
  /**
   * Git may not be run in its repository: the person took their yes back. A worktree is not taken
   * away without git, so nothing was changed. Told by the page's way in (main/worktree-ipc.ts).
   */
  | { kind: 'not-allowed' }
  /**
   * The person locked it themselves (`git worktree lock`), which is their word that it is to
   * stay: it goes only once they say so. `reason` is what they wrote when they locked it, empty
   * where they wrote nothing. Nothing was changed.
   */
  | { kind: 'locked'; reason: string }
  /**
   * Another conversation, `by`, works in it too, as far as anybody can tell (main/worktree-users.ts).
   * So it stays, its git branch included, whatever was said to throwing work away, and goes with
   * the last of them. Nothing of it was looked at or changed.
   */
  | { kind: 'used'; by: TreeUser }
  /**
   * Nobody can tell what it holds (`Unchecked`). Nothing was looked at or changed, also where it
   * was told to throw work away: that was said of a worktree that could be looked at. On the
   * person's yes to this, the conversation alone is deleted, and the worktree stays wherever it is.
   */
  | Unchecked

/** A repository that is not looked at, so that nobody can tell what its worktrees hold. */
export interface Unchecked {
  kind: 'unchecked'
  /**
   * `missing`: its folder is not there. It was deleted, renamed or moved away, or it cannot be
   * reached right now: a drive that is not connected, a computer that does not answer.
   * `moved`: the folder leads somewhere else than where the person said yes to it
   * (main/folder-trust.ts), and nothing is to be looked at there.
   * `no-repo`: the folder is there, and is no main folder of a repository any more. Its `.git` was
   * deleted or moved away, or another folder lies there by now. Git, run there, would find a
   * repository around it, if there is one, and answer and act for that one.
   */
  why: 'missing' | 'moved' | 'no-repo'
  /** Its folder, as it was chosen. */
  repo: string
}

/** A conversation that works in a worktree, as the person is told of it. */
export interface TreeUser {
  id: string
  /** What it is called. Empty for a new one whose worktree is being made, and which has no name yet. */
  title: string
  archived?: true
  /** It does not say that the folder it works in is a worktree, which does not go with it then. */
  folderOnly?: true
}

/** Which conversation that is, in the words the person is told. */
export const userText = ({ title, archived }: { title: string; archived?: boolean }): string => (title ? ui('会话“{0}”{1}', title, archived ? ui('（已归档）') : '') : ui('一个正在新建的会话'))

/** A worktree that stayed as its conversation was deleted, and another conversation that works in it. */
export interface LeftTree {
  name: string
  by: TreeUser
}

/** What keeps a worktree from going with its conversation unasked: the person is asked first. */
export type Kept = Extract<RemoveOutcome, { kind: 'unmerged' | 'left' | 'locked' | 'unchecked' }>

/** What the person is told of files that git was told not to look at: nothing where there are none. */
export const unseenText = (unseen: number | undefined): string =>
  unseen ? ui('其中 {0} 个文件已标记为不让 git 检查改动（assume-unchanged 或 skip-worktree）：它们改过，或者查不出有没有改过。应用的状态里看不到它们，合并也不会带上。', unseen) : ''

/** Files that git does not find, or folders that cannot be looked into: how many, and the path of one of them. */
export interface Missed {
  files: number
  first: string
}

/** What else the person is told where some of the files are such (`missed`). Empty where none are. */
export const missedText = (missed: Missed | undefined): string =>
  missed
    ? ui('其中 {0} 个 git 看不到，比如「{1}」。可能是路径太长、文件夹名以点或空格结尾、名字里有坏掉的字符、文件夹打不开，或者它就叫 .git。应用的状态里没有它们，合并也不会带上。', missed.files, missed.first)
    : ''

/** What the person is told of modules in a worktree, which are not looked into. */
export const MODULES_HELD = "子模块的内容，或者已经暂存的子模块改动。应用不检查子模块，里面可能有还没提交或推送的改动。"

/**
 * What the person is told where git keeps refs in a table (`uncounted`): right after the name of
 * the worktree, and after what else is said of it.
 */
export const REFS_UNCOUNTED = "所在的仓库用 reftable 保存 git 引用，应用数不到只属于这个 worktree 的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交。"
export const REFS_UNCOUNTED_TOO = "它所在的仓库用 reftable 保存 git 引用，应用数不到只属于这个 worktree 的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交。"

/** As many files as are counted in what was left of a worktree: enough to say that there are some. */
export const LEFT_COUNTED = 1000

/** How many files are left in such a folder, in words: where the count stopped (`LEFT_COUNTED`), at least that many. */
export const leftFiles = (files: number): string => {
  if (files >= LEFT_COUNTED) return ui('{0} 个以上的文件', LEFT_COUNTED)
  return files === 1 ? ui('1 个文件') : ui('{0} 个文件', files)
}

/**
 * What the person is told where a conversation is not deleted because its worktree is still there
 * and git may not be run in its repository (`not-allowed`), in the language of the app: git itself
 * would refuse in English, without saying where the yes is given again. That is the bar above the
 * message box of the conversation. `title`: the conversation is named, as it is where a whole
 * workspace was to be deleted, which is then what is deleted after.
 */
export function notAllowedText(name: string, title?: string): string {
  const who = title === undefined ? ui('这个会话') : ui('会话“{0}”', title)
  const then = title === undefined ? ui('再删除') : ui('再删除这个工作区')
  return ui('{0}在 worktree「{1}」里进行，删掉它要运行 git，而你在设置里收回了对这个仓库的允许。打开这个会话，在输入框上面那条栏里点“允许运行 git…”，{2}。', who, name, then)
}

/** As many worktrees as are named in the question before a workspace goes. */
const NAMED_IN_QUESTION = 5

/** Quote each name intact and keep the original Chinese list punctuation. */
function namedWorktrees(names: readonly string[]): string {
  const quoted = names.slice(0, NAMED_IN_QUESTION).map((name) => ui('「{0}」', name))
  return quoted.join(currentUiLanguage() === 'en' ? ', ' : '') + (names.length > NAMED_IN_QUESTION ? ui(' 等') : '')
}

/**
 * What the person is asked before a conversation is deleted while nobody can tell what its
 * worktree holds (`Unchecked`): its title, its text, what a yes does and what then stays where,
 * what to do instead, and the yes. Asked once for all the conversations that go with a workspace as well: `names` are then
 * their worktrees, and `sessions` is how many conversations go with it in all.
 */
export function uncheckedWords(
  { why, repo }: Unchecked,
  names: readonly string[],
  sessions?: number
): { title: string; text: string; note: string; hint: string; yes: string } {
  const one = sessions === undefined
  const named = namedWorktrees(names)
  const whose = one ? ui('这个会话在 worktree{0}里进行', named)
    : names.length === 1 ? ui('这个工作区里有 1 个会话在 worktree 里进行（{0}）', named)
    : ui('这个工作区里有 {0} 个会话在 worktree 里进行（{1}）', names.length, named)
  // A workspace can contain just one worktree. English agrees with its count here.
  const singular = one || (names.length === 1 && currentUiLanguage() === 'en')
  const its = singular ? ui('它的') : ui('它们的')
  const held = ui('{0} 里有没有还没合并的改动', singular ? ui(' worktree') : ui('这些 worktree'))
  const said: Record<Unchecked['why'], { text: string; hint: string }> = {
    missing: {
      text: ui('{0}，但现在找不到{1}仓库：{2}。仓库可能被删掉、改了名字或者移走了，也可能是所在的磁盘或网络位置连不上，所以没法检查{3}。', whose, its, repo, held),
      hint: ui('如果只是磁盘或网络位置没连上，先取消，连上以后再删除，应用就会照常检查。')
    },
    moved: {
      text: ui('{0}，但去{1}仓库（{2}）的路上有链接，而你还没有信任它现在通向的位置。应用没有去看那里，所以不知道{3}。', whose, its, repo, held),
      hint: ui('如果是你自己移动了仓库，先取消，在{0}里发一条消息，看过现在的位置并选择信任，再删除，应用就会照常检查。', one ? ui('这个会话') : ui('其中一个会话'))
    },
    'no-repo': {
      text: ui('{0}，但{1}仓库（{2}）已经不是原来的 git 仓库了：里面的 .git 被删掉或移走了，或者那里换成了别的文件夹。所以没法检查{3}。', whose, its, repo, held),
      hint: ui('如果只是暂时移走了 .git 或这个文件夹，先取消，放回去以后再删除，应用就会照常检查。')
    }
  }
  // Where they lie in the repository, wherever that is by now.
  const stays = singular
    ? ui('worktree 要是还在，会留在仓库里的 .starbench/worktrees/{0}，它的 git 分支是 {1}', names[0], branchOf(names[0]))
    : ui('这些 worktree 要是还在，会留在仓库里的 .starbench/worktrees，它们的 git 分支叫 {0}', branchOf(ui('名字')))
  return {
    title: one ? ui('只删除这个会话吗？') : ui('删除工作区和里面的会话吗？'),
    ...said[why],
    note: ui('确认后只删除{0}，不能恢复。磁盘上的文件都不会动：{1}，以后要你自己用 git 处理。', one ? ui('这个会话') : ui('工作区和它列出的 {0} 个会话', sessions), stays),
    yes: one ? ui('只删除会话') : ui('删除工作区和会话')
  }
}

/**
 * What the person is told where a conversation is not deleted because nobody can tell what its
 * worktree holds (`Unchecked`), and they were not asked about that yet.
 */
export function uncheckedText({ why, repo }: Unchecked, name: string): string {
  const held = ui(' worktree「{0}」里有没有还没合并的改动', name)
  const said: Record<Unchecked['why'], string> = {
    missing: ui('现在找不到这个会话的仓库（{0}），没法检查{1}。', repo, held),
    moved: ui('去这个会话的仓库（{0}）的路上有链接，而你还没有信任它现在通向的位置，所以没有检查{1}。', repo, held),
    'no-repo': ui('这个会话的仓库（{0}）已经不是原来的 git 仓库了，没法检查{1}。', repo, held)
  }
  return ui('{0}从这个会话自己的菜单里删除它：那里会问你要不要只删除会话。', said[why])
}

/**
 * What they are told where they said yes to deleting a conversation and leaving its worktree, and
 * that can be looked at again by now: what it holds is theirs to know before it stays behind.
 * `title` is as for `notAllowedText`.
 */
export function checkedAgainText(name: string, title?: string): string {
  const whose = title === undefined ? ui('这个会话') : ui('会话“{0}”', title)
  return ui('{0}的仓库现在又能检查了，所以什么都没有删除。先取消，再删除一次，应用会照常检查 worktree「{1}」。', whose, name)
}

/**
 * What the person is told once conversations were deleted and worktrees of theirs stayed, since
 * other conversations work in them too (`used`). `left` has one or more of them. It names one of
 * the conversations, and one that its worktree will not go with (`folderOnly`).
 */
export function leftNotice(left: readonly LeftTree[]): { title: string; text: string } {
  const names = namedWorktrees(left.map(({ name }) => name))
  const [first] = left
  const why = left.length === 1 ? ui('{0}也在用它', userText(first.by)) : ui('还有别的会话在用它们，例如{0}在用「{1}」', userText(first.by), first.name)
  const its = left.length === 1 ? ui('它') : ui('它们')
  const goes = left.some(({ by }) => !by.folderOnly) ? ui('用{0}的会话都删除之后，worktree 才会一起删掉，里面有还没合并的改动时会先问你。', its) : ''
  const alone = left.find(({ by }) => by.folderOnly)
  const stays = alone
    ? ui('{0}里没有记下「{1}」是 worktree（旧版本的应用保存会话时会漏掉），所以删除那个会话时不会一起删掉它。不再需要它时，在仓库的文件夹里打开终端，用 git worktree remove 删除。', userText(alone.by), alone.name)
    : ''
  return {
    title: ui('worktree{0}还留着', names),
    text: ui('{0}，所以这次只删除了会话，没有动 worktree 和{1}的 git 分支。{2}{3}', why, its, goes, stays)
  }
}

/**
 * What the person is told where git was not found on this computer, in the language of the app:
 * the same wherever it is said, when git is refused (main/git.ts) and on the Worktree switch.
 */
export const GIT_MISSING = "没有找到 git。安装 Git，并确认 git.exe 所在的文件夹在 PATH 里，然后重新启动 StarBench。"

/** Which side of a merge a file keeps: the worktree's own commits, or the main folder's. */
export type MergeSide = 'worktree' | 'main'

/**
 * For a file of the merge that is open in a worktree: the commits of each side that changed it
 * since the two parted, the newest first, each as its short name and its first line. A few of
 * them, so that whoever has to say which side the file keeps can be told what each side did.
 * Commits that are themselves merges are not among them: one that brought the main folder's
 * commits into the worktree changed the file by what the main folder did, not by work of its own.
 */
export interface ClashHistory {
  file: string
  worktree: string[]
  main: string[]
  /**
   * The other names the file goes by, where a side renamed or moved it since the two parted. It
   * is in conflict under one name, and the side that did not move it changed it under the other:
   * the commits are those that changed it under any of them.
   */
  also?: string[]
}

/** As many files as that is told of at once, and as many commits of each side for a file. */
export const HISTORY_FILES = 12
export const HISTORY_COMMITS = 2

/** A file that was renamed or moved: its name before, and its name after. */
export interface Renamed {
  from: string
  to: string
}

/**
 * Reads `git diff --name-status -z` where renames are looked for: a rename is its letter with how
 * alike the two files are (`R087`), a NUL, the name before, a NUL, the name after, a NUL. Every
 * other change is a letter, a NUL and one path, and is passed over.
 */
export function readRenames(text: string): Renamed[] {
  const parts = text.split('\0')
  const renames: Renamed[] = []
  for (let i = 0; i < parts.length; ) {
    const letter = parts[i][0]
    // A rename and a copy name two paths.
    const paths = letter === 'R' || letter === 'C' ? 2 : 1
    if (letter === 'R' && parts[i + 1] && parts[i + 2]) renames.push({ from: parts[i + 1], to: parts[i + 2] })
    i += letter ? 1 + paths : 1
  }
  return renames
}

/** How settling a file of the merge that is open in a worktree ended (`Worktrees.resolve`). */
export type ResolveOutcome =
  /** Git has the answer, and the file is in conflict no more. `deleted`: the side that was kept has no such file, so there is none now. */
  | { kind: 'settled'; file: string; keep: MergeSide; deleted: boolean }
  /** The file is not in conflict: it never was, or was settled before. */
  | { kind: 'not-in-conflict'; file: string }
  /**
   * What was named is a folder, and one file is settled at a time: settling a folder would put
   * one side's version over every file in it, one that was edited into its result among them.
   * `files` are the files in conflict under it. Nothing was changed.
   */
  | { kind: 'folder'; file: string; files: string[] }
  /** No merge is open in the worktree. */
  | { kind: 'no-merge' }
  /** The worktree is one no more (`GoneFolder`). */
  | { kind: 'gone'; folder: GoneFolder }

/** What a folder is to git, as far as a new chat in it needs to know. Told without running git. */
export interface RepoInfo {
  /**
   * The `main` folder of a repository, a folder `linked` to one (a worktree someone made, or a
   * module of another repository), or `none` of it. The app makes worktrees from a main folder.
   */
  kind: 'main' | 'linked' | 'none'
  /** Git is installed where the app finds it. */
  git: boolean
  /** The person said git may be run in this repository. */
  allowed: boolean
  /** The names that worktrees of the app's have there. */
  taken: string[]
  /** A name for a new one, where the person gives none. */
  suggested: string
}

/**
 * The page's way to the worktrees (main/worktree-ipc.ts). What changes the settings resolves with
 * them as they are then; `Told` stands for the settings as the page holds them, so that this file
 * needs to know nothing of the rest of the app.
 */
export interface WorktreeApi<Told = unknown> {
  /** What a folder is to git. Asked of a folder a new chat is about to be in. */
  repo(folder: string): Promise<RepoInfo>
  /** The person's yes to git being run in a repository, which is a folder they trusted before. */
  allow(folder: string): Promise<Told>
  /** Takes that back: the next worktree there asks again. Worktrees that are there stay. */
  forget(folder: string): Promise<Told>
  /** How the worktree of a conversation stands against the main folder. Null for a conversation that works in none. */
  state(sessionId: string): Promise<WorktreeState | null>
  /**
   * Brings the work of a conversation's worktree into the main folder. Not while a turn of the
   * conversation is under way. `shown` is the commit the worktree was shown at (`WorktreeState.at`),
   * and `onto` the git branch of the main folder that was shown with it (`WorktreeState.target`).
   */
  merge(sessionId: string, shown: string | null, onto: string | null): Promise<MergeOutcome>
  /** Takes one merge of a conversation back. */
  undo(sessionId: string, mergeId: string): Promise<UndoOutcome>
  /**
   * Takes the worktree of a conversation away, before the conversation itself is deleted. One that
   * holds work the main folder does not have is left alone and told of, unless `discard` says to
   * throw that work away. So is one that another conversation works in, whatever `discard` says.
   * Resolves with `removed` for a conversation that works in none.
   */
  remove(sessionId: string, opts?: { discard?: boolean }): Promise<RemoveOutcome>
}
