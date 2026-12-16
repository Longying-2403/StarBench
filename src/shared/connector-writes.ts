// What a connector may write, and how each such call is looked at: before the person is asked
// about it, once more before it is sent (main/mcp.ts), and by the page, which says in the app's
// own words what a call would do (PermissionBar). The three go by the functions of this file, so
// what is asked about, what is described and what is sent are judged the same way.
// A call that merges a pull request is looked into further: the app reads the pull request by
// itself, and what it read is judged here too (`mergeLook`), from the answer it is handed. So is
// a call that writes files: the app reads the branches of the repository by itself, and whether
// the branch the files go to is there is judged here, page by page of what it read (`branchPage`).
// Nothing in this file depends on Electron, and nothing in it looks at anything but what it is
// given: no file, no setting, no network.

import type { ConnectorId } from './connectors.ts'

/**
 * The tools of GitHub's server that are offered through the write connection, by the names the
 * server gives them. Whatever else that server lists there is not registered: the tools that
 * read (the read connection has those), and the other tools that write. Not offered on purpose:
 * changing a pull request or updating its branch, reviews, changing or deleting comments, the
 * state of an issue, sub-issues, and creating, forking or deleting repositories.
 */
export const WRITE_TOOLS = ['issue_write', 'add_issue_comment', 'create_pull_request', 'create_branch', 'create_or_update_file', 'push_files', 'delete_file', 'merge_pull_request'] as const
export type WriteTool = (typeof WRITE_TOOLS)[number]
export const isWriteTool = (value: unknown): value is WriteTool => (WRITE_TOOLS as readonly unknown[]).includes(value)

/**
 * The tools that are offered once writing is switched on: all of them where the person allowed
 * merging as well, which is asked by itself and is off until then, and all but the one that
 * merges otherwise.
 */
export const writeToolsOffered = (merging: boolean): readonly WriteTool[] => (merging ? WRITE_TOOLS : WRITE_TOOLS.filter((tool) => tool !== 'merge_pull_request'))

/**
 * Whether the app looks into a call of this tool by itself before the person is asked about it,
 * and once more before the call is sent. Merging, where what is merged is not in the call. And
 * the tools that write or delete files: GitHub's server would do more than the call says (given a
 * branch that is not there it makes one from the default branch, and given a repository without
 * any commit it makes the first one, on the default branch), and a branch named starbench/<name>
 * can be the default branch of its repository, which nothing is written to or deleted from
 * (`defaultBranchJudged`). A call that the app could not look into is neither asked about nor sent.
 */
export const looksFirst = (tool: WriteTool): boolean => tool === 'merge_pull_request' || tool === 'push_files' || tool === 'create_or_update_file' || tool === 'delete_file'

/**
 * Whether what the app found when it looked into a call is what the question shows, and what the
 * yes is given for (`MergeLook`): merging. Such a call is not asked about without it, and is sent
 * only if the same is found once more. For a call that writes files the look only decides whether
 * it is made at all: the card is drawn from the call itself.
 */
export const showsLook = (tool: WriteTool): boolean => tool === 'merge_pull_request'

/** How a pull request is merged. */
export const MERGE_METHODS = ['merge', 'squash', 'rebase'] as const
export type MergeMethod = (typeof MERGE_METHODS)[number]
const isMergeMethod = (value: unknown): value is MergeMethod => (MERGE_METHODS as readonly unknown[]).includes(value)

/**
 * What GitHub says of whether a pull request can be merged as it stands, as far as a call goes on
 * with it: `clean` (it can, and its checks passed), `unstable` (it can, and checks that are not
 * required did not pass) and `has_hooks` (it can, and the repository has hooks that run first).
 * With anything else GitHub says (conflicts, behind, held back by the repository's rules, not
 * worked out yet), and where it says nothing, no call is made: what the repository's rules hold
 * back is not let through here, whatever the token could do.
 */
export const MERGEABLE = ['clean', 'unstable', 'has_hooks'] as const
export type Mergeable = (typeof MERGEABLE)[number]
const isMergeable = (value: unknown): value is Mergeable => (MERGEABLE as readonly unknown[]).includes(value)

/**
 * What the app itself read of a pull request before a call that merges it is asked about
 * (main/connectors.ts, through the connection that reads). Every part is GitHub's answer, taken
 * only in the form it is known to have. The card for merging is drawn from this, and the call is
 * sent only if the pull request is still this when it is read once more.
 */
export interface MergeLook {
  /** `owner/repo` as GitHub writes it: the repository of the branch that is merged and of the one it goes into. */
  repository: string
  number: number
  /** Who opened it: the account the connector's tokens are of. */
  author: string
  /** The branch that is merged, one named `starbench/<name>`. */
  head: string
  /** Its last commit: the one the call names, and the one GitHub is told to merge and no other. */
  sha: string
  /** The branch it is merged into. */
  base: string
  mergeable: Mergeable
  /** As whoever opened it wrote it. */
  title?: string
  commits?: number
  files?: number
  additions?: number
  deletions?: number
}

/** What a question about a call that writes is marked with by the main process. The page draws the card for writing by this, and never by a tool's name. */
export interface WriteMark {
  connector: ConnectorId
  tool: WriteTool
  /** The how-manieth question about a write this is in the turn, from 1. */
  nth: number
  /** With a question about a call that merges: what the app itself read of the pull request. There is no such question without it. */
  merge?: MergeLook
}

/**
 * The arguments of each tool that this version knows, and so can check and describe. A call that
 * holds any other is not made, and the tool is offered to a model with these alone
 * (`offeredSchema`). Left out on purpose: what changes the state of an issue (`state`,
 * `state_reason`, `duplicate_of`), what ties it to another issue or repository (`parent_*`),
 * project fields (`issue_fields`, `status`), reactions (`reaction`, `comment_id`), what lets
 * others push to the branch of a pull request (`maintainer_can_modify`), and writing a symbolic
 * link (`allow_symlink_write`). Of merging, every argument the server lists is known.
 */
const KNOWN: Readonly<Record<WriteTool, readonly string[]>> = {
  issue_write: ['method', 'owner', 'repo', 'issue_number', 'title', 'body', 'labels', 'assignees', 'milestone', 'type'],
  add_issue_comment: ['owner', 'repo', 'issue_number', 'body'],
  create_pull_request: ['owner', 'repo', 'title', 'body', 'head', 'base', 'draft', 'reviewers'],
  create_branch: ['owner', 'repo', 'branch', 'from_branch'],
  create_or_update_file: ['owner', 'repo', 'path', 'content', 'message', 'branch', 'sha'],
  push_files: ['owner', 'repo', 'branch', 'files', 'message'],
  delete_file: ['owner', 'repo', 'path', 'message', 'branch'],
  merge_pull_request: ['owner', 'repo', 'pullNumber', 'merge_method', 'commit_title', 'commit_message', 'expectedHeadSha']
}

/** The arguments a call of each cannot do without. A server that does not list one of them for a tool has changed the tool: it is not offered then. */
const NEEDED: Readonly<Record<WriteTool, readonly string[]>> = {
  issue_write: ['method', 'owner', 'repo'],
  add_issue_comment: ['owner', 'repo', 'issue_number', 'body'],
  create_pull_request: ['owner', 'repo', 'title', 'head', 'base'],
  create_branch: ['owner', 'repo', 'branch'],
  create_or_update_file: ['owner', 'repo', 'path', 'content', 'message', 'branch'],
  push_files: ['owner', 'repo', 'branch', 'files', 'message'],
  delete_file: ['owner', 'repo', 'path', 'message', 'branch'],
  merge_pull_request: ['owner', 'repo', 'pullNumber', 'expectedHeadSha']
}

/**
 * The arguments this app asks for although the server does not: a model is offered the tool with
 * these as required. The last commit of the pull request has to be named in a call that merges,
 * so that what is merged is what was read.
 */
const REQUIRED_HERE: Readonly<Partial<Record<WriteTool, readonly string[]>>> = { merge_pull_request: ['expectedHeadSha'] }

/** The branches a model's files go to: `starbench/` in small letters, as written, and a name after it. */
export const WRITE_BRANCH_PREFIX = 'starbench/'
/** How many files one call may push. */
export const MAX_WRITE_FILES = 20
/** How many characters the files of one call may hold together. */
export const MAX_WRITE_CHARS = 200_000
const MAX_TITLE_CHARS = 256
const MAX_BODY_CHARS = 65_536
const MAX_MESSAGE_CHARS = 5000
/** The message of the commit a merge makes. */
const MAX_MERGE_MESSAGE_CHARS = 10_000
const MAX_PATH_CHARS = 1024
const MAX_LIST = 100

/** Folders no file is written into, where they are the first part of a path. Compared without regard to capitals. */
const REFUSED_FOLDERS: readonly string[] = ['.github', '.git', 'git~1', '.vscode', '.idea', '.devcontainer', '.circleci', '.buildkite', '.husky']
/** Files that are not written where they lie at the top of the repository. Compared without regard to capitals. */
const REFUSED_AT_TOP: readonly string[] = [
  '.gitlab-ci.yml',
  '.travis.yml',
  'azure-pipelines.yml',
  'bitbucket-pipelines.yml',
  '.drone.yml',
  'appveyor.yml',
  '.appveyor.yml',
  'jenkinsfile',
  '.gitmodules',
  'codeowners',
  '.pre-commit-config.yaml',
  'renovate.json',
  'renovate.json5',
  '.renovaterc',
  '.renovaterc.json',
  '.renovaterc.json5',
  '.lfsconfig',
  '.devcontainer.json',
  '.gitpod.yml'
]
/** Whole paths that are not written. Compared without regard to capitals. */
const REFUSED_PATHS: readonly string[] = ['docs/codeowners']
/** Files that are not written wherever they lie. Compared without regard to capitals. */
const REFUSED_ANYWHERE: readonly string[] = ['action.yml', 'action.yaml', '.npmrc', '.yarnrc', '.yarnrc.yml', 'netlify.toml', 'vercel.json']

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
// Controls, and the characters that are drawn as nothing or turn the order of what is drawn around.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
const UNSEEN_EACH = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu
/** A character as JSON writes one that cannot be seen: `\u202e`, and two of those for one beyond the sixteen bits. */
const escapeOf = (char: string): string => Array.from({ length: char.length }, (_, at) => `\\u${char.charCodeAt(at).toString(16).padStart(4, '0')}`).join('')
/**
 * A text with every character that cannot be seen written as its escape, so that what is said
 * back of a call shows what the call holds: nothing in it turns the order of what is drawn
 * around, and nothing in it is drawn as nothing. `lines`: tabs and line ends stay, where the text
 * is one of several lines, such as the arguments of a call as they were written.
 */
export const unseenEscaped = (text: string, lines = false): string =>
  text.replace(UNSEEN_EACH, (char) => (lines && (char === '\t' || char === '\n' || char === '\r') ? char : escapeOf(char)))
/** A value as it is said back to a model: in quotation marks, cut where it is long, and with nothing in it that cannot be seen. */
const quoted = (value: unknown): string => {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value))
  return unseenEscaped(JSON.stringify(text.length > 80 ? `${text.slice(0, 80)}…` : text))
}
// What a part of a path may hold: of the characters of ASCII, letters, digits, a blank and the
// marks named here; and every character outside ASCII, which are names in other scripts. The
// other marks of ASCII are not written. An address reads "%", "?", "#" and ";" as something other
// than part of a name (an escape, what is asked, a place in the page, parameters that some
// servers drop), so a path that holds one can end up at another path than the one that was
// checked; the rest ('"', "*", "<", ">", "|", "^", "`") is in no name that every system can hold.
// Half of a character of two halves is no character.
const PATH_PART = /^[A-Za-z0-9 ._+@()[\]{}!,=~'&$\-\u0080-\uD7FF\uE000-\u{10FFFF}]+$/u
/** The short name Windows gives a file beside its own (`GITHUB~1`, `WORKFL~1.YML`): `~` and digits at the end of a part, or before a dot. */
const SHORT_NAME = /~\d+(?:\.|$)/
/**
 * A path as it is compared with the names that are never written, the way a file system that
 * does not tell capitals apart takes it: forms that stand for another character are made that
 * character first (a full-width letter, a long s), then everything is made capitals and then
 * small letters, so that a dotless i is an i.
 */
const folded = (path: string): string => path.normalize('NFKC').toUpperCase().toLowerCase()
const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/
const TEAM = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/
/**
 * The SHA of a file or a commit as GitHub gives it, whole and in small letters: forty characters,
 * or sixty-four in a repository that uses SHA-256.
 */
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const FULL_NAME = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/

/** What is wrong with the name of a branch that is only read from or merged into: null where nothing is. */
function branchProblem(value: unknown, what: string): string | null {
  if (typeof value !== 'string' || value === '') return `"${what}" must be the name of a branch`
  if (value.length > 255) return `"${what}" is too long for the name of a branch`
  if (value.startsWith('refs/')) return `"${what}" must be the plain name of a branch, without "refs/"`
  if (UNSEEN.test(value) || /[\s~^:?*[\\]/.test(value) || value.includes('..') || value.includes('@{') || value.includes('//')) {
    return `"${what}" holds characters the name of a branch cannot have (blanks, "..", ":", "~", "^", "?", "*", "[", "\\")`
  }
  if (/^[-/.]/.test(value) || /(?:\/|\.|\.lock)$/.test(value)) return `"${what}" is not a name a branch can have`
  return null
}

/** The whole rule for the name of a branch that files are written to, as a model is told it. */
const WRITE_BRANCH_NAME = `small letters "${WRITE_BRANCH_PREFIX}", then a name of 1 to 100 characters that begins with an ASCII letter or a digit (a-z, A-Z, 0-9) and holds only ASCII letters, digits, ".", "_" or "-", with no ".." in it and not ending in "." or ".lock"`

/**
 * Why files may not be written to a branch of this name, by the first rule it breaks: null where
 * they may (`starbench/` and one name after it). A model that is turned down is told which rule,
 * and the whole of it (`WRITE_BRANCH_NAME`), so that it can name the branch anew.
 */
export function writeBranchProblem(value: unknown): string | null {
  if (typeof value !== 'string') return 'the name of the branch must be a string'
  if (!value.startsWith(WRITE_BRANCH_PREFIX)) return `the name of the branch must begin with "${WRITE_BRANCH_PREFIX}", in small letters`
  const name = value.slice(WRITE_BRANCH_PREFIX.length)
  const after = `the name after "${WRITE_BRANCH_PREFIX}"`
  if (name.length < 1 || name.length > 100) return `${after} must be 1 to 100 characters long`
  if (!/^[A-Za-z0-9]/.test(name)) return `${after} must begin with an ASCII letter or a digit (a-z, A-Z, 0-9)`
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return `${after} may hold only ASCII letters (a-z, A-Z), digits, ".", "_" and "-"`
  if (name.includes('..')) return `${after} must not hold ".."`
  if (/(?:\.|\.lock)$/.test(name)) return `${after} must not end in "." or ".lock"`
  return null
}

/** Whether files may be written to a branch of this name: `starbench/` and one name after it. */
export function isWriteBranch(value: unknown): value is string {
  return writeBranchProblem(value) === null
}

const WRITE_BRANCH_RULE = `files are written only to a branch named ${WRITE_BRANCH_PREFIX}<name> (${WRITE_BRANCH_NAME}), never to the default branch or any other; create one with create_branch, and open a pull request from it with create_pull_request for the user to merge`

/** Why a file is not written to this path: null where it may be. */
export function pathProblem(value: unknown): string | null {
  if (typeof value !== 'string' || value === '') return 'the path of a file must be a string that is not empty'
  if (value.length > MAX_PATH_CHARS) return `a path of more than ${MAX_PATH_CHARS} characters is not written`
  if (UNSEEN.test(value)) return `the path ${quoted(value)} holds characters that cannot be seen`
  if (value.startsWith('/') || value.includes('\\') || value.includes(':')) return `the path ${quoted(value)} must be relative to the top of the repository, with "/" between its parts and no "\\" or ":"`
  for (const part of value.split('/')) {
    if (part === '') return `the path ${quoted(value)} has an empty part`
    if (part === '.' || part === '..') return `the path ${quoted(value)} must not hold "." or ".." as a part`
    if (/^\s|[\s.]$/.test(part)) return `the path ${quoted(value)} has a part that begins with a blank or ends with a blank or a dot`
    if (!PATH_PART.test(part)) {
      return `the path ${quoted(value)} holds a character that no path is written with here: besides letters, digits and blanks, a part of a path may hold . _ - + @ ( ) [ ] { } ! , = ~ ' & $ and characters outside ASCII (so no "%", "?", "#", ";", "*", "<", ">", "|", "^", quotation mark or backtick)`
    }
  }
  // Compared as a file system that does not tell capitals apart takes the path, and cut into its
  // parts only then: what becomes a "/" that way is taken as one.
  const lower = folded(value).split('/')
  const last = lower[lower.length - 1] as string
  const first = lower[0] as string
  const never = 'this app never writes there: such files are changed by the user themself'
  if (REFUSED_FOLDERS.includes(first)) return `the path ${quoted(value)} is in the folder "${first}", which holds what runs by itself or settings of tools; ${never}`
  if (lower.includes('.git')) return `the path ${quoted(value)} goes through a folder named ".git"; ${never}`
  if (lower.length === 1 && REFUSED_AT_TOP.includes(first)) return `the file ${quoted(value)} at the top of a repository decides what runs by itself, who reviews or where git fetches from; ${never}`
  if (REFUSED_PATHS.includes(lower.join('/'))) return `the file ${quoted(value)} decides who reviews; ${never}`
  if (REFUSED_ANYWHERE.includes(last)) return `a file named "${last}" decides what is run or where packages come from; ${never}`
  // On a computer with Windows such a name can stand for another file or folder, one of those above among them.
  if (lower.some((part) => SHORT_NAME.test(part))) {
    return `the path ${quoted(value)} has a part with "~" and digits at its end or before a dot, as the short names have that Windows gives files (GITHUB~1): there such a name can stand for another file or folder, so none is written; name it otherwise`
  }
  return null
}

/** What is wrong with a list of names: null where nothing is. */
function listProblem(value: unknown, what: string, fits: (one: string) => boolean): string | null {
  if (!Array.isArray(value)) return `"${what}" must be a list`
  if (value.length > MAX_LIST) return `"${what}" holds more than ${MAX_LIST} entries`
  for (const one of value) if (typeof one !== 'string' || !fits(one)) return `"${what}" holds ${quoted(one)}, which is not a name of the kind expected there`
  return null
}

const isLabel = (one: string): boolean => one.length >= 1 && one.length <= 100 && !UNSEEN.test(one)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0

function textProblem(value: unknown, what: string, most: number, needed: boolean): string | null {
  if (value === undefined && !needed) return null
  if (typeof value !== 'string') return `"${what}" must be a string`
  if (needed && value.trim() === '') return `"${what}" must not be empty`
  if (value.length > most) return `"${what}" is longer than ${most} characters`
  return null
}

/**
 * Why a call of a tool that writes is not made, said to the model: null where it can be made.
 * A call that is not made is neither asked about nor sent. Only `args` is looked at.
 */
export function writeRefusal(tool: WriteTool, args: Record<string, unknown>): string | null {
  const problem = problemOf(tool, args)
  return problem === null ? null : `${NOT_ASKED}: ${problem}.`
}

function problemOf(tool: WriteTool, args: Record<string, unknown>): string | null {
  const known = KNOWN[tool]
  for (const name of Object.keys(args)) {
    if (!known.includes(name)) return `the argument ${quoted(name)} is not available in this app; leave it out (available: ${known.join(', ')})`
  }
  if (typeof args.owner !== 'string' || !OWNER.test(args.owner)) return '"owner" must be the name of a GitHub account or organization'
  if (typeof args.repo !== 'string' || !REPO.test(args.repo) || args.repo === '.' || args.repo === '..') return '"repo" must be the name of a repository'
  switch (tool) {
    case 'issue_write': {
      if (args.method !== 'create' && args.method !== 'update') return '"method" must be "create" or "update"'
      if (args.method === 'create') {
        if (args.issue_number !== undefined) return 'a new issue has no "issue_number"; leave it out, or use the method "update"'
        const title = textProblem(args.title, 'title', MAX_TITLE_CHARS, true)
        if (title) return title
      } else {
        if (!isNumber(args.issue_number)) return '"issue_number" must be the number of the issue to update'
        const title = textProblem(args.title, 'title', MAX_TITLE_CHARS, args.title !== undefined)
        if (title) return title
        if (!['title', 'body', 'labels', 'assignees', 'milestone', 'type'].some((name) => args[name] !== undefined)) return 'an update must change something: give "title", "body", "labels", "assignees", "milestone" or "type"'
      }
      const body = textProblem(args.body, 'body', MAX_BODY_CHARS, false)
      if (body) return body
      if (args.labels !== undefined) {
        const labels = listProblem(args.labels, 'labels', isLabel)
        if (labels) return labels
      }
      if (args.assignees !== undefined) {
        const assignees = listProblem(args.assignees, 'assignees', (one) => OWNER.test(one))
        if (assignees) return assignees
      }
      if (args.milestone !== undefined && !isNumber(args.milestone)) return '"milestone" must be the number of a milestone'
      if (args.type !== undefined && args.type !== null && (typeof args.type !== 'string' || !isLabel(args.type))) return '"type" must be the name of an issue type, or null to remove it'
      return null
    }
    case 'add_issue_comment': {
      if (!isNumber(args.issue_number)) return '"issue_number" must be the number of the issue or pull request to comment on'
      return textProblem(args.body, 'body', MAX_BODY_CHARS, true)
    }
    case 'create_pull_request': {
      const title = textProblem(args.title, 'title', MAX_TITLE_CHARS, true)
      if (title) return title
      const body = textProblem(args.body, 'body', MAX_BODY_CHARS, false)
      if (body) return body
      // A head of another repository ("account:branch") holds a colon, which no branch name has.
      const head = branchProblem(args.head, 'head')
      if (head) return `${head}; the branch must be one of this repository`
      const base = branchProblem(args.base, 'base')
      if (base) return base
      if (args.head === args.base) return '"head" and "base" are the same branch'
      if (args.draft !== undefined && typeof args.draft !== 'boolean') return '"draft" must be true or false'
      if (args.reviewers !== undefined) {
        const reviewers = listProblem(args.reviewers, 'reviewers', (one) => OWNER.test(one) || TEAM.test(one))
        if (reviewers) return reviewers
      }
      return null
    }
    case 'create_branch': {
      if (!isWriteBranch(args.branch)) return `the new branch must be named ${WRITE_BRANCH_PREFIX}<name>, and "branch" is ${quoted(args.branch)}: ${writeBranchProblem(args.branch)}. In full: ${WRITE_BRANCH_RULE}`
      return args.from_branch === undefined ? null : branchProblem(args.from_branch, 'from_branch')
    }
    case 'create_or_update_file': {
      if (!isWriteBranch(args.branch)) return `"branch" is ${quoted(args.branch)}: ${writeBranchProblem(args.branch)}. In full: ${WRITE_BRANCH_RULE}`
      const path = pathProblem(args.path)
      if (path) return path
      if (typeof args.content !== 'string') return '"content" must be a string'
      if (args.content.length > MAX_WRITE_CHARS) return `the file holds more than ${MAX_WRITE_CHARS} characters, which is the most one call writes`
      const message = textProblem(args.message, 'message', MAX_MESSAGE_CHARS, true)
      if (message) return message
      if (args.sha !== undefined && (typeof args.sha !== 'string' || !SHA.test(args.sha))) return '"sha" must be the blob SHA of the file that is replaced'
      return null
    }
    case 'push_files': {
      if (!isWriteBranch(args.branch)) return `"branch" is ${quoted(args.branch)}: ${writeBranchProblem(args.branch)}. In full: ${WRITE_BRANCH_RULE}`
      const message = textProblem(args.message, 'message', MAX_MESSAGE_CHARS, true)
      if (message) return message
      const { files } = args
      if (!Array.isArray(files) || files.length === 0) return '"files" must be a list of files that is not empty'
      if (files.length > MAX_WRITE_FILES) return `one call pushes ${MAX_WRITE_FILES} files at most, and this one holds ${files.length}; push them in several calls`
      const seen = new Set<string>()
      let chars = 0
      for (const file of files) {
        if (!isRecord(file)) return 'each entry of "files" must be an object with "path" and "content"'
        for (const name of Object.keys(file)) if (name !== 'path' && name !== 'content') return `an entry of "files" holds ${quoted(name)}; only "path" and "content" are available`
        const path = pathProblem(file.path)
        if (path) return path
        if (typeof file.content !== 'string') return `the "content" of ${quoted(file.path)} must be a string`
        if (seen.has(file.path as string)) return `the path ${quoted(file.path)} is there twice`
        seen.add(file.path as string)
        chars += file.content.length
      }
      if (chars > MAX_WRITE_CHARS) return `the files hold ${chars} characters together, and one call writes ${MAX_WRITE_CHARS} at most; push them in several calls`
      return null
    }
    case 'delete_file': {
      // Held to what a file that is written is held to: the branch, and the paths nothing is written to.
      if (!isWriteBranch(args.branch)) return `"branch" is ${quoted(args.branch)}: ${writeBranchProblem(args.branch)}. In full: ${WRITE_BRANCH_RULE}`
      const path = pathProblem(args.path)
      if (path) return path
      return textProblem(args.message, 'message', MAX_MESSAGE_CHARS, true)
    }
    case 'merge_pull_request': {
      if (!isNumber(args.pullNumber)) return '"pullNumber" must be the number of the pull request: a whole number above 0'
      const sha = args.expectedHeadSha
      if (typeof sha !== 'string' || sha === '') return '"expectedHeadSha" is needed: the SHA of the last commit of the pull request as you read it (pull_request_read gives it as head.sha), the whole of it: 40 characters, or 64 where the repository uses SHA-256'
      if (!SHA.test(sha)) {
        return SHA.test(sha.toLowerCase())
          ? '"expectedHeadSha" must be written in small letters, as GitHub gives it'
          : '"expectedHeadSha" must be a whole commit SHA in small letters: 40 hexadecimal characters, or 64 where the repository uses SHA-256'
      }
      if (args.merge_method !== undefined && !isMergeMethod(args.merge_method)) return '"merge_method" must be "merge", "squash" or "rebase", or be left out'
      const title = textProblem(args.commit_title, 'commit_title', MAX_TITLE_CHARS, false)
      if (title) return title
      return textProblem(args.commit_message, 'commit_message', MAX_MERGE_MESSAGE_CHARS, false)
    }
  }
}

/**
 * The parameters a tool is offered to a model with: those of the server's own schema that this
 * version knows, and no others. Null where the tool is not as this version knows it, so that it
 * is not offered at all: the server asks for an argument that is not known here, does not list
 * one that a call cannot do without, or describes its arguments in a way that is not read here.
 */
export function offeredSchema(tool: WriteTool, schema: unknown): Record<string, unknown> | null {
  if (!isRecord(schema) || !isRecord(schema.properties)) return null
  const known = KNOWN[tool]
  const required = Array.isArray(schema.required) ? schema.required : []
  if (required.some((name) => typeof name !== 'string' || !known.includes(name))) return null
  const properties = Object.entries(schema.properties).filter(([name]) => known.includes(name))
  if (NEEDED[tool].some((name) => !properties.some(([listed]) => listed === name))) return null
  // What points elsewhere in the schema would point at nothing once the rest is left out.
  if (JSON.stringify(properties).includes('"$ref"')) return null
  const here = (REQUIRED_HERE[tool] ?? []).filter((name) => !required.includes(name))
  return { type: 'object', properties: Object.fromEntries(properties), required: [...(required as string[]), ...here] }
}

const fileRules = (merging: boolean): string => `Files go only to a branch named ${WRITE_BRANCH_PREFIX}<name> (create it with create_branch), never to the default branch or any other: StarBench checks which branch is the default before it asks, and nothing goes there, whatever its name. Not written at all: anything under .github, .git, .vscode, .idea, .devcontainer, .circleci, .buildkite or .husky; CI configuration at the top of the repository (.gitlab-ci.yml, .travis.yml, azure-pipelines.yml, bitbucket-pipelines.yml, .drone.yml, appveyor.yml, Jenkinsfile), .gitmodules, .lfsconfig, .devcontainer.json, .gitpod.yml, CODEOWNERS, .pre-commit-config.yaml and Renovate's configuration; and action.yml, action.yaml, .npmrc, .yarnrc, .yarnrc.yml, netlify.toml and vercel.json anywhere. The branch has to be there already: where it is not, or the repository has no commit yet, the call is not made. One call writes ${MAX_WRITE_FILES} files and ${MAX_WRITE_CHARS} characters at most. When the work is done, open a pull request with create_pull_request; ${merging ? 'merge it only where the user asked for that' : "merging is the user's"}.`

const DELETE_RULES = `It deletes one file, as one commit: give the path of a file, never of a folder, and one file for each call. Only on a branch named ${WRITE_BRANCH_PREFIX}<name> that is there, never on the default branch or any other (StarBench reads the branches and which of them is the default before it asks, as for files that are written), and nothing under the paths that are not written either (.github and the other folders of tools, CI configuration, .gitmodules, .lfsconfig, CODEOWNERS, action.yml, .npmrc, netlify.toml, vercel.json and the like).`

const MERGE_RULES = `Before the user is asked, StarBench reads the pull request itself, and the call is not made unless all of this holds: the pull request is open and not a draft; its branch belongs to the same repository and is named ${WRITE_BRANCH_PREFIX}<name>; it was opened by the account the connector's tokens belong to; GitHub says it can be merged as it stands (no conflicts, not behind where the repository asks for an update, nothing the repository requires still missing); and "expectedHeadSha" is the SHA of its last commit, the whole of it in small letters (40 characters, or 64 where the repository uses SHA-256), as pull_request_read gives it (head.sha). So read the pull request first and pass that SHA. Do not repeat a call that was turned down unless what it was turned down for has changed. Merge only where the user asked for that.`

/** How what a model is told begins where a call is neither asked about nor sent. */
const NOT_ASKED = 'Not sent, and the user was not asked'

/**
 * Where merging is not allowed, what the tool that opens a pull request says of merging: whose it
 * is, and that it is not done in another way either. A model that found no tool that merges once
 * went to the command line instead, and merged with what was signed in there.
 */
const MERGING_IS_THE_USERS = "Merging the pull request is the user's: they have not allowed merging in StarBench and merge pull requests on GitHub themselves. Do not merge it in another way, such as with gh, git or curl in run_command."

/**
 * What a model is told where it calls a connector's tool that merges and that tool is not offered
 * (tools.ts `execute`). Why it is not offered is not said: merging not allowed or taken back,
 * writing switched off, a server whose tool changed, all come to the same.
 */
export const MERGE_NOT_OFFERED = "The connector's tool that merges pull requests is not offered in this conversation, so merging is the user's: they merge pull requests on GitHub themselves. Do not merge in another way, such as with gh, git or curl in run_command."

/**
 * What the app adds to the description a model gets of each tool, in front of the server's own:
 * that every call is asked about, and what is not sent at all, so that a model does not propose
 * calls that are bound to be turned down.
 */
export function writeNote(tool: WriteTool, merging = false): string {
  const asked = 'StarBench: the user is shown every call of this tool and must allow it, each time and in every permission mode. Arguments other than the ones listed here are not available.'
  switch (tool) {
    case 'issue_write':
      return `${asked} It creates an issue, or changes the title, body, labels, assignees, milestone or type of one; it cannot close, reopen or lock an issue.`
    case 'add_issue_comment':
      return `${asked} It adds a comment to an issue or pull request; a comment cannot be changed or taken back with these tools.`
    case 'create_pull_request':
      // Where the person allowed merging, it is still theirs to ask for.
      return `${asked} "head" must be a branch of the same repository. ${merging ? 'Merge the pull request only where the user asked for that.' : MERGING_IS_THE_USERS}`
    case 'create_branch':
      return `${asked} The new branch must be named ${WRITE_BRANCH_PREFIX}<name>: ${WRITE_BRANCH_NAME}.`
    case 'delete_file':
      return `${asked} ${DELETE_RULES}`
    case 'merge_pull_request':
      return `${asked} ${MERGE_RULES}`
    default:
      return `${asked} ${fileRules(merging)}`
  }
}

/** What one call that writes would do, in parts the page puts into the app's own words. */
export interface WriteSummary {
  /** `owner/repo`. */
  repository: string
  action:
    | { kind: 'issue-create'; title: string }
    | { kind: 'issue-update'; number: number; changes: ('title' | 'body' | 'labels' | 'assignees' | 'milestone' | 'type')[] }
    | { kind: 'comment'; number: number }
    | { kind: 'pull-request'; title: string; head: string; base: string; draft: boolean }
    | { kind: 'branch'; branch: string; from?: string }
    | { kind: 'file'; branch: string; message: string; replaces: boolean }
    | { kind: 'push'; branch: string; message: string }
    /** Whether the path is a file or a folder cannot be told from a call. */
    | { kind: 'delete'; branch: string; message: string; path: string }
    /** `given`: whether the call names the method; where it does not, GitHub makes a merge commit. What is merged is not in the call (`MergeLook`). */
    | { kind: 'merge'; number: number; method: MergeMethod; given: boolean; commitTitle?: string; commitMessage?: string }
  /** The files that are written, with how many characters each holds. */
  files: { path: string; chars: number }[]
  labels?: string[]
  /** Who the issue is assigned to from then on, where the call says: an empty list takes everyone off. */
  assignees?: string[]
  milestone?: number
  /** The type the issue is given; null where the one it has is taken off. */
  type?: string | null
  /**
   * Who is sent a notification: whoever is assigned or asked to review, and every `@name` and
   * `@organization/team` in a title, a body or a commit message. Each once, as it was written first.
   */
  notified: string[]
}

/**
 * The files of a call that pushes several, for the card: each by itself, so that what a file is to
 * say is read line by line as it would stand in the file, and not as one line of JSON. Null where
 * the list is not of the form that is sent (entries that hold a path and a content, both strings,
 * and nothing else): the card then shows the list as it is written, and leaves nothing out.
 */
export function filesShown(value: unknown): { path: string; content: string }[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const files: { path: string; content: string }[] = []
  for (const one of value) {
    if (!isRecord(one)) return null
    const names = Object.keys(one)
    if (names.length !== 2 || !names.includes('path') || !names.includes('content')) return null
    if (typeof one.path !== 'string' || typeof one.content !== 'string') return null
    files.push({ path: one.path, content: one.content })
  }
  return files
}

/** The names that are mentioned in a text: `@name` and `@organization/team`, not inside a word. */
export function mentionsIn(text: string): string[] {
  const found: string[] = []
  // Only a letter, a digit or "_" right before the "@" makes it part of a word (an e-mail address).
  // After anything else it is listed, also where GitHub would not take it for a mention (inside
  // code, say): better one name too many under "notifies" than one that is missing.
  for (const match of text.matchAll(/(?<![A-Za-z0-9_])@([A-Za-z0-9][A-Za-z0-9-]{0,38}(?:\/[A-Za-z0-9._-]{1,100})?)/g)) found.push(match[1] as string)
  return found
}

function once(names: string[]): string[] {
  const seen = new Set<string>()
  return names.filter((name) => {
    const key = name.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * What a call would do, for the card that asks about it. Null where the call is not of a tool
 * that writes or is not one that would be sent (`writeRefusal`): the card then says that it is
 * not of the form expected, shows the arguments as they are, and guesses at nothing.
 */
export function writeSummary(tool: unknown, args: unknown): WriteSummary | null {
  if (!isWriteTool(tool) || !isRecord(args) || problemOf(tool, args) !== null) return null
  const repository = `${args.owner as string}/${args.repo as string}`
  const texts = [args.title, args.body, args.message, args.commit_title, args.commit_message].filter((text): text is string => typeof text === 'string')
  const named = [...((args.assignees as string[] | undefined) ?? []), ...((args.reviewers as string[] | undefined) ?? [])]
  const notified = once([...named, ...texts.flatMap(mentionsIn)])
  const rest = { files: [] as { path: string; chars: number }[], notified }
  switch (tool) {
    case 'issue_write': {
      const extras = {
        // Of a new issue an empty list, or no type, says nothing; of one that is there it takes them off.
        ...(args.labels !== undefined && (args.method !== 'create' || (args.labels as string[]).length > 0) ? { labels: args.labels as string[] } : {}),
        ...(args.assignees !== undefined && (args.method !== 'create' || (args.assignees as string[]).length > 0) ? { assignees: args.assignees as string[] } : {}),
        ...(args.milestone !== undefined ? { milestone: args.milestone as number } : {}),
        ...(args.type !== undefined && (args.method !== 'create' || args.type !== null) ? { type: args.type as string | null } : {})
      }
      if (args.method === 'create') return { repository, action: { kind: 'issue-create', title: args.title as string }, ...rest, ...extras }
      const changes = (['title', 'body', 'labels', 'assignees', 'milestone', 'type'] as const).filter((name) => args[name] !== undefined)
      return { repository, action: { kind: 'issue-update', number: args.issue_number as number, changes }, ...rest, ...extras }
    }
    case 'add_issue_comment':
      return { repository, action: { kind: 'comment', number: args.issue_number as number }, ...rest }
    case 'create_pull_request':
      return { repository, action: { kind: 'pull-request', title: args.title as string, head: args.head as string, base: args.base as string, draft: args.draft === true }, ...rest }
    case 'create_branch':
      return { repository, action: { kind: 'branch', branch: args.branch as string, ...(args.from_branch !== undefined ? { from: args.from_branch as string } : {}) }, ...rest }
    case 'create_or_update_file':
      return {
        repository,
        action: { kind: 'file', branch: args.branch as string, message: args.message as string, replaces: args.sha !== undefined },
        files: [{ path: args.path as string, chars: (args.content as string).length }],
        notified
      }
    case 'push_files':
      return {
        repository,
        action: { kind: 'push', branch: args.branch as string, message: args.message as string },
        files: (args.files as { path: string; content: string }[]).map((file) => ({ path: file.path, chars: file.content.length })),
        notified
      }
    case 'delete_file':
      return { repository, action: { kind: 'delete', branch: args.branch as string, message: args.message as string, path: args.path as string }, ...rest }
    case 'merge_pull_request':
      return {
        repository,
        action: {
          kind: 'merge',
          number: args.pullNumber as number,
          method: isMergeMethod(args.merge_method) ? args.merge_method : 'merge',
          given: args.merge_method !== undefined,
          ...(typeof args.commit_title === 'string' && args.commit_title !== '' ? { commitTitle: args.commit_title } : {}),
          ...(typeof args.commit_message === 'string' && args.commit_message !== '' ? { commitMessage: args.commit_message } : {})
        },
        ...rest
      }
  }
}

/**
 * Where the changes of a pull request are read on GitHub, for the link on the card: put together
 * here from the repository and the number of a call that passed the checks, never taken from
 * anything a server said. Null where they are not of the form such names and numbers have.
 */
export function pullChangesPage(owner: unknown, repo: unknown, number: unknown): string | null {
  if (typeof owner !== 'string' || !OWNER.test(owner) || typeof repo !== 'string' || !REPO.test(repo) || repo === '.' || repo === '..' || !isNumber(number)) return null
  return `https://github.com/${owner}/${repo}/pull/${number}/files`
}

/** Why a pull request is not merged, as far as the app found out by reading it. */
export type MergeProblem =
  | 'unread'
  | 'account'
  | 'closed'
  | 'merged'
  | 'draft'
  | 'elsewhere'
  | 'branch'
  | 'author'
  | 'moved'
  | 'undecided'
  | 'conflicts'
  | 'behind'
  | 'blocked'
  | 'not-mergeable'

/**
 * What a model is told of each: the app's own words, the same every time. Nothing of what was
 * read is in them: no title, no name of a branch or an account. A model that wants to know more
 * of the pull request reads it with the tools for reading.
 */
const MERGE_SAID: Readonly<Record<MergeProblem, string>> = {
  unread:
    'StarBench reads the pull request itself before it asks about merging it, and it got no answer it can use (the connection for reading may be gone, the pull request may not exist, or the answer was not of the form this version knows). Check "owner", "repo" and "pullNumber" with pull_request_read',
  account: 'StarBench does not know which account the tokens of this connector belong to, so it cannot tell whose pull request this is',
  closed: 'the pull request is not open',
  merged: 'the pull request is merged already',
  draft: 'the pull request is a draft, and a draft is not merged here',
  elsewhere: 'the branch of the pull request, or the branch it goes into, is not of the repository the call names; a pull request from a fork is not merged here',
  branch: `the branch of the pull request is not named ${WRITE_BRANCH_PREFIX}<name>, and only a pull request from such a branch is merged here`,
  author: 'the pull request was not opened by the account the tokens of this connector belong to, and only that account\'s own pull requests are merged here',
  moved: '"expectedHeadSha" is not the last commit of the pull request as it stands now. Read the pull request again with pull_request_read, and look at what is new in it before proposing to merge it',
  undecided: 'GitHub has not worked out yet whether this pull request can be merged. That takes a moment after a pull request is opened or pushed to; try once more a little later',
  conflicts: 'GitHub says the pull request has conflicts with the branch it goes into',
  behind: 'GitHub says the branch of the pull request is behind the branch it goes into and has to be brought up to date first',
  blocked: 'GitHub says merging this pull request is held back by the rules of the repository (a review or a check that is required is missing). What those rules hold back is not merged here',
  'not-mergeable': 'GitHub does not say that this pull request can be merged as it stands'
}

/** What a model is told where a pull request is not merged. `again`: found when it was read once more, after the person said yes. */
export function mergeRefusal(problem: MergeProblem, again: boolean): string {
  return again
    ? `Not sent: ${MERGE_SAID[problem]}. StarBench read the pull request once more after the user said yes, and that is how it stands now; the yes was given for the pull request as it was shown.`
    : `${NOT_ASKED}: ${MERGE_SAID[problem]}.`
}

/** What a model is told where a pull request is no longer what the person was shown of it. */
export const MERGE_CHANGED =
  'Not sent: the pull request is not what the user was shown any more (its last commit, its branches, who opened it, its title, or the numbers of its commits, files and changed lines that were shown changed while the question was open, or GitHub now says less of whether it can be merged). Read it again, and ask again if it is still to be merged.'

/** What a model is told where a call that the app has to look into first could not be looked into at all. */
export const LOOK_NOT_DONE = `${NOT_ASKED}: StarBench has to look into this call itself before it asks about it (it reads the pull request before a merge, and the branches of the repository and which of them is the default before files are written or deleted), and that cannot be done for this call.`

/**
 * What a model is told where a call that writes was under way and no answer to it came back: the
 * request may have reached the service, so what it asked for may have been done. `label` is the
 * connector's name. In these words alone: the card for the same write says by them that the last
 * one may have been done (`unknownBefore`).
 */
export const resultNotKnown = (label: string): string =>
  `The result is not known: the request may have reached ${label}, but no answer came back. Check whether it was done before trying again.`

/** The arguments of a call written one way, whatever the order of their names: null where they are no object. */
function writtenOneWay(raw: string): string | null {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sorted)
    if (!isRecord(value)) return value
    return Object.fromEntries(Object.keys(value).sort().map((name) => [name, sorted(value[name])]))
  }
  try {
    const parsed: unknown = JSON.parse(raw || '{}')
    return isRecord(parsed) ? JSON.stringify(sorted(parsed)) : null
  } catch {
    return null
  }
}

/**
 * Whether a call of the same tool with the same arguments was made before in the conversation and
 * no answer to it came back, so that what this call asks for may have been done already.
 * `earlier`: the calls of the conversation before this one, each with what came of it. Whatever
 * came of the same call after that, it is still said: better said once too often.
 */
export function unknownBefore(earlier: readonly { name: string; arguments: string; output?: string }[], call: { name: string; arguments: string }, label: string): boolean {
  const told = `Error: ${resultNotKnown(label)}`
  if (!earlier.some((one) => one.name === call.name && one.output === told)) return false
  const same = writtenOneWay(call.arguments)
  return same !== null && earlier.some((one) => one.name === call.name && one.output === told && writtenOneWay(one.arguments) === same)
}

/** The tool of the connection that reads which lists the branches of a repository, and how many it is asked for at a time (the most GitHub gives). */
export const BRANCHES_TOOL = 'list_branches'
export const BRANCHES_PER_PAGE = 100
/**
 * How many pages of that list one look reads at most. Where the branch was not found on them and
 * the list has not ended, the branches count as not read: never as a branch that is not there.
 */
export const MAX_BRANCH_PAGES = 10

/**
 * Why files are not written or deleted: the branches could not be read (`unread`), there are more
 * of them than one look reads (`too-many`), the repository has none (`empty`), it has others and
 * not the one the call names (`missing`), which branch is its default could not be read
 * (`default-unread`), or the call names that branch (`default`).
 */
export type BranchProblem = 'unread' | 'too-many' | 'empty' | 'missing' | 'default-unread' | 'default'

/** What a model is told where files are not written for what the app found of the branches. `again`: found when they were read once more, after the person said yes. */
export function branchRefusal(problem: BranchProblem, args: Record<string, unknown>, again: boolean): string {
  // Both passed the checks of the arguments: names of the plain form such names have.
  const repository = `${String(args.owner)}/${String(args.repo)}`
  const branch = String(args.branch)
  const said = {
    unread: `StarBench could not read the branches of ${repository} itself, through the connection that reads, and no file is written to a repository it could not look at`,
    'too-many': `${repository} has more branches than StarBench reads for one call (${MAX_BRANCH_PAGES} pages of the list), so it could not make sure that the branch "${branch}" is there, and no file is written without that`,
    empty: `${repository} has no branch yet: it is empty, and StarBench does not make the first commit of a repository. Ask the user to make it themself, then create the branch with create_branch`,
    missing: `${repository} has no branch named "${branch}". Create it with create_branch first, which the user is asked about, then write the files`,
    'default-unread': `StarBench could not read which branch is the default of ${repository} itself, through the connection that reads: GitHub's search may not have taken in this repository yet, or could not be asked just now. Nothing was sent this time, and no file is written to or deleted from a repository whose default branch could not be read`,
    default: `"${branch}" is the default branch of ${repository}. Nothing is written to or deleted from the default branch, whatever its name: create a branch of your own named ${WRITE_BRANCH_PREFIX}<name> with create_branch, which the user is asked about, and write there`
  }[problem]
  const read = problem === 'default' || problem === 'default-unread' ? 'which branch is the default' : 'the branches'
  return again ? `Not sent: ${said}. StarBench read ${read} once more after the user said yes, and that is how it stands now.` : `${NOT_ASKED}: ${said}.`
}

/** The tool of the connection that reads which tells which branch is the default of a repository: its search, asked for that one repository (`defaultBranchQuery`). */
export const REPOS_TOOL = 'search_repositories'

/** What that search is asked: the one repository, forks among them, in the short form of the answer, which names the default branch. */
export const defaultBranchQuery = (owner: string, repo: string): Record<string, unknown> => ({ query: `repo:${owner}/${repo} fork:true`, minimal_output: true, perPage: 5 })

/**
 * The default branch of a repository as the search answers about it: of the one item whose
 * `full_name` is the repository (GitHub tells no capitals apart in it), a name of the form a branch
 * has. Null where nothing could be read, the answer is not of the known form, it names the
 * repository not once or more than once, or it names no branch of that form.
 */
export function defaultBranchOf(answer: string | null, owner: string, repo: string): string | null {
  if (answer === null) return null
  let said: unknown
  try {
    said = JSON.parse(answer)
  } catch {
    return null
  }
  if (!isRecord(said) || !Array.isArray(said.items)) return null
  const wanted = `${owner}/${repo}`.toLowerCase()
  const these = said.items.filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.full_name === 'string' && item.full_name.toLowerCase() === wanted)
  if (these.length !== 1) return null
  const branch = these[0]?.default_branch
  return typeof branch === 'string' && branchProblem(branch, 'default_branch') === null ? branch : null
}

/**
 * Judges a call that writes or deletes files by the default branch of its repository, as the
 * search answered (`answer`, null where nothing could be read): the call is not made where that
 * branch could not be read, or where it is the branch the call names. Read anew before the
 * question and once more after the yes, as the branches are: never kept.
 */
export function defaultBranchJudged(args: Record<string, unknown>, answer: string | null, again: boolean): { refusal: string } | null {
  const named = defaultBranchOf(answer, String(args.owner), String(args.repo))
  if (named === null) return { refusal: branchRefusal('default-unread', args, again) }
  // To the letter, as GitHub tells the names of branches apart.
  if (named === args.branch) return { refusal: branchRefusal('default', args, again) }
  return null
}

/** The names on one page of the list of branches as `list_branches` answers it: null where the answer is not of the form it is known to have. */
export function branchNamesOn(answer: string): string[] | null {
  let said: unknown
  try {
    said = JSON.parse(answer)
  } catch {
    return null
  }
  if (!Array.isArray(said)) return null
  const names: string[] = []
  for (const one of said) {
    if (!isRecord(one) || typeof one.name !== 'string' || one.name === '') return null
    names.push(one.name)
  }
  return names
}

/** How far a look at the branches of a repository has come: which page was asked for last, from 1, and the names the pages before it held. */
export interface BranchesRead {
  page: number
  listed: ReadonlySet<string>
}

/** Where every look at the branches begins: at the first page, with nothing read. */
export const NO_BRANCHES_READ: BranchesRead = { page: 1, listed: new Set() }

/**
 * Judges one page of the list of a repository's branches for a call that writes files: whether
 * the branch the files are to go to is there. `args` is the call as it passed `writeRefusal`;
 * `read` says which page this is and what the pages before held; `answer` is what `list_branches`
 * answered for that page, or null where it could not be read. Either the branch is there
 * (`found`), or the call is not made (`refusal`), or the next page is to be read (`read`).
 * The pages are read one after another until the branch is found or a page is empty, which is
 * where the list ends: a page that is only short does not end it, whatever the server made of how
 * many were asked for. Where a page could not be read, is not of the known form or says again
 * what an earlier one said, or where the list has not ended after `MAX_BRANCH_PAGES` pages, the
 * branches were not read, and the call is not made: a branch is taken to be missing only where
 * the whole list was read and it is not on it.
 */
export function branchPage(args: Record<string, unknown>, read: BranchesRead, answer: string | null, again: boolean): { found: true } | { refusal: string } | { read: BranchesRead } {
  const no = (problem: BranchProblem): { refusal: string } => ({ refusal: branchRefusal(problem, args, again) })
  const names = answer === null ? null : branchNamesOn(answer)
  if (names === null) return no('unread')
  // To the letter: the names of branches tell capitals apart.
  if (names.includes(args.branch as string)) return { found: true }
  if (names.length === 0) return no(read.listed.size === 0 ? 'empty' : 'missing')
  // A page that says again what was said is no next page: the list is not read the way it is known to be.
  if (names.some((name) => read.listed.has(name))) return no('unread')
  if (read.page >= MAX_BRANCH_PAGES) return no('too-many')
  return { read: { page: read.page + 1, listed: new Set([...read.listed, ...names]) } }
}

const countOf = (value: unknown): number | undefined => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined)

/** The repository and the name of one end of a pull request, where the answer gives both in the form they have. */
function endOf(value: unknown): { ref: string; sha: string; repository: string } | null {
  if (!isRecord(value) || !isRecord(value.repo)) return null
  const { ref, sha } = value
  const repository = value.repo.full_name
  if (typeof ref !== 'string' || branchProblem(ref, 'ref') !== null) return null
  if (typeof sha !== 'string' || !SHA.test(sha)) return null
  if (typeof repository !== 'string' || !FULL_NAME.test(repository)) return null
  return { ref, sha, repository }
}

/**
 * Judges what the app read of a pull request for a call that merges it. `args` is the call as it
 * passed `writeRefusal`; `answer` is what `pull_request_read` (method `get`) answered for the
 * repository and the number of that call; `account` is whose tokens the connector has. Either why
 * the call is not made (`mergeRefusal`), or what the pull request is, for the card. Where the
 * answer does not say one of the things that decide in the form it is known to have, the call is
 * not made: nothing is guessed, and nothing is taken to be fine because it is missing.
 */
export function mergeLook(args: Record<string, unknown>, answer: string, account: string | undefined, again: boolean): { refusal: string } | { seen: MergeLook } {
  const no = (problem: MergeProblem): { refusal: string } => ({ refusal: mergeRefusal(problem, again) })
  let said: unknown
  try {
    said = JSON.parse(answer)
  } catch {
    return no('unread')
  }
  if (!isRecord(said) || said.number !== args.pullNumber) return no('unread')
  const { state, merged, draft } = said
  const head = endOf(said.head)
  const base = endOf(said.base)
  const author = isRecord(said.user) ? said.user.login : undefined
  if (typeof state !== 'string' || typeof merged !== 'boolean' || typeof draft !== 'boolean' || !head || !base || typeof author !== 'string' || author === '') return no('unread')
  if (account === undefined) return no('account')
  if (merged) return no('merged')
  if (state !== 'open') return no('closed')
  if (draft) return no('draft')
  const named = `${String(args.owner)}/${String(args.repo)}`.toLowerCase()
  if (head.repository.toLowerCase() !== named || base.repository.toLowerCase() !== named) return no('elsewhere')
  if (!isWriteBranch(head.ref)) return no('branch')
  if (author.toLowerCase() !== account.toLowerCase()) return no('author')
  // To the letter: the call names the commit in small letters, and so does GitHub.
  if (head.sha !== args.expectedHeadSha) return no('moved')
  const mergeable = said.mergeable_state
  if (!isMergeable(mergeable)) {
    if (mergeable === undefined || mergeable === 'unknown') return no('undecided')
    if (mergeable === 'dirty') return no('conflicts')
    if (mergeable === 'behind') return no('behind')
    if (mergeable === 'blocked') return no('blocked')
    return no(mergeable === 'draft' ? 'draft' : 'not-mergeable')
  }
  const title = typeof said.title === 'string' && said.title !== '' && said.title.length <= 1024 ? said.title : undefined
  const commits = countOf(said.commits)
  const files = countOf(said.changed_files)
  const additions = countOf(said.additions)
  const deletions = countOf(said.deletions)
  return {
    seen: {
      repository: base.repository,
      number: args.pullNumber as number,
      author,
      head: head.ref,
      sha: head.sha,
      base: base.ref,
      mergeable,
      ...(title !== undefined ? { title } : {}),
      ...(commits !== undefined ? { commits } : {}),
      ...(files !== undefined ? { files } : {}),
      ...(additions !== undefined ? { additions } : {}),
      ...(deletions !== undefined ? { deletions } : {})
    }
  }
}

/** Whether a pull request that passes its checks stands no worse than one of which GitHub says `unstable`. */
const passes = (mergeable: Mergeable): boolean => mergeable !== 'unstable'

/**
 * Whether a pull request, read once more after the person said yes, is still what they were
 * shown: the same repository, number, branches, last commit, author and title, the same numbers of
 * commits, files and changed lines on the card (where neither read has one it is not held against
 * anything; where one has it and the other not, it changed), and nothing worse said of whether it
 * can be merged (checks that did not pass, where they were shown as passed).
 */
export function sameLook(shown: MergeLook, now: MergeLook): boolean {
  return (
    shown.repository === now.repository &&
    shown.number === now.number &&
    shown.author === now.author &&
    shown.head === now.head &&
    shown.sha === now.sha &&
    shown.base === now.base &&
    shown.title === now.title &&
    shown.commits === now.commits &&
    shown.files === now.files &&
    shown.additions === now.additions &&
    shown.deletions === now.deletions &&
    (passes(now.mergeable) || !passes(shown.mergeable))
  )
}
