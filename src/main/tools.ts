// The tool registry and the built-in tools. Nothing in this file depends on
// Electron or the plugin kernel, so it can be exercised from a plain Node script.

import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { RESULT_BYTES } from './result-store.ts'
import { TOOL_REGISTRATION_CHANGED, runsOnItsOwnPart } from '../shared/permissions.ts'
import { isConnectorMergeName, isReservedToolName } from '../shared/connectors.ts'
import { MERGE_CHANGED, MERGE_NOT_OFFERED, looksFirst, sameLook, showsLook, unseenEscaped } from '../shared/connector-writes.ts'
import type { MergeLook, WriteMark } from '../shared/connector-writes.ts'
import type { Written } from '../shared/changed-lines.ts'
import { cutAt, whole } from '../shared/well-formed.ts'
import { APP_FOLDER, worktreeOfFolder } from '../shared/worktree.ts'
import type { ToolAccess } from '../shared/permissions.ts'
import type { MemoryEntry } from '../shared/memory.ts'
import { decodeOutput } from './decode.ts'
import { foldersTo, linkAmong, withGitSetting } from './git.ts'
import type { Link } from './git.ts'
import { LOOKED_AT_BYTES, notTextKind, notTextResult } from './not-text.ts'
import { PATH_ONLY, system32, windowsPowerShell } from './program-path.ts'
import { readFilePage, utf16Text } from './read-file.ts'
import { writeWorkspaceFile } from './workspace-write.ts'
import { NotFollowed, NotWhole, asWritten, follow, leadsThere, leadsTo, within } from './real-path.ts'

const MAX_OUTPUT_CHARS = 30_000
/** Command output beyond this is dropped while it is still being read. */
const MAX_OUTPUT_BYTES = 400_000
/** On its own line, so PowerShell's error messages quote only the command the model wrote. */
const POWERSHELL_UTF8 = '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n'
const MAX_FILE_BYTES = 1_000_000
const MAX_SEARCH_HITS = 200
const COMMAND_TIMEOUT_MS = 120_000
/** How long what a stopped command has written may take to come, once its shell has ended. */
const LET_GO_MS = 500
/**
 * Folders a search does not go into: dependencies, build output, and the folder of the app's own
 * in a repository, where the worktrees lie. Each of those is a second copy of the repository, and
 * would be found again for every word in it. A search that starts inside one is not held back.
 */
const SKIPPED_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.next', '__pycache__', '.venv', APP_FOLDER])

export interface ToolContext {
  workspace: string
  signal: AbortSignal
}

/**
 * The folder a conversation works in, and where that is to lead (folder-trust.ts). It is found
 * out again before each call that works there: a pull can make a link of any folder on the way,
 * also in the middle of a turn.
 */
export interface HeldFolder {
  workspace: string
  /**
   * The place. Null where the person did not say yes to the folder, which was not there as the turn
   * began: should something come to be there, nothing is done in it.
   */
  place: string | null
}

/**
 * What a call is made with. A tool of a plugin's, or of an MCP server's, is handed no more of it
 * than a `ToolContext`. Where `place` is left out, the folder is to lead to its own path.
 */
export type CallContext = ToolContext & Partial<Pick<HeldFolder, 'place'>> & {
  capture?: (result: import('./active-context.ts').Capture) => void
  /** Estimated tokens available for this result, so a file read can keep its continuation note. */
  resultTokens?: number
  /**
   * Whether commands can run in the conversation (not where it is view-only), so that read_file,
   * of a file that is no text, suggests none where none can run. Taken as yes where not told.
   */
  commandsRun?: boolean
  confirmMemory?(current: MemoryEntry, sensitive: boolean): Promise<boolean>
  /** Told of each file that write_file or edit_file wrote, for the count of its lines (shared/changed-lines.ts). Handed on to no tool but those two. */
  wrote?(write: Written): void
  /** Told what a file says now that write_file or edit_file wrote, for telling a change that is made over and over (repeats.ts). Handed to no other tool. */
  nowSays?(text: string): void
  /**
   * That the person was asked about this very call as a write through a connector, and said yes.
   * Set by the one place that asks (agent.ts, `runToolCall`). A tool that writes through a connector
   * is run only with it (`execute`): whoever runs calls without asking runs none of those. It is not
   * handed on to any tool.
   *
   * What it is for is the app's own code: a way of running calls that is written without the
   * question runs no write. It is a plain value, no proof of a yes, and it keeps out nothing that
   * runs in this process. A plugin is code the person chose to run and is trusted as the app's
   * own is: one in the main process reaches the registry as the app does, and could set this.
   */
  allowedWrite?: boolean
  /**
   * What the person was shown of the call in that question, for a tool whose question shows what
   * the app found when it looked into the call (`lookOf`, `showsLook`). Such a tool is run only
   * with it, and only if what the app finds when it looks once more is still this. Set by the one
   * place that asks; handed on to no tool.
   */
  shown?: MergeLook
}

/** The folder a call works in, as it is held. */
const heldIn = ({ workspace, place }: CallContext): HeldFolder => ({ workspace, place: place === undefined ? workspace : place })

/** What a tool author provides. This shape is the public contract for plugins. */
export interface ToolSpec {
  /** Unique name the model calls the tool by: letters, digits, "_" and "-", at most 64 characters. */
  name: string
  description: string
  /** JSON Schema of the arguments object. Defaults to an object with no properties. */
  parameters?: Record<string, unknown>
  /** Whether the user is asked before each call. Defaults to true; set false only for read-only tools. */
  needsPermission?: boolean
  /** Returns the text shown to the model. Throwing reports the error to the model instead. */
  run(args: Record<string, unknown>, ctx: ToolContext): unknown
}

/**
 * What only the app itself gives with a tool, and only with one that writes through a connector
 * (mcp.ts, shared/connector-writes.ts). No plugin can give it: a plugin hands over a `ToolSpec`
 * and nothing else. A tool that has one is asked about at every call, in every mode that runs
 * calls, and a call it finds fault with is neither asked about nor run.
 */
export interface ToolGate {
  /** What a question about a call is marked with for the card. */
  writes: Pick<WriteMark, 'connector' | 'tool'>
  /** Why a call cannot be made, said to the model: null where it can. It looks at the arguments and at nothing else. */
  refusal(args: Record<string, unknown>): string | null
  /**
   * Given with a tool that the app looks into by itself (`looksFirst`), and with no other: what
   * the app finds out about a call from outside the call, asked once before the person is asked
   * and once before the call is sent (`again`), and never a third time. Either why the call is not
   * made, said to the model in the app's own words alone, or that it can be: with what was found
   * where the question shows that (`showsLook`), and with nothing where the look only decides
   * whether the call is made. It is handed the arguments that passed `refusal`, the very object.
   */
  look?(args: Record<string, unknown>, when: { again: boolean; signal: AbortSignal }): Promise<{ refusal: string } | { seen?: MergeLook }>
}

/** What a model is told where a tool that writes through a connector was to run without the person's yes to that very call. */
export const WRITE_NOT_ALLOWED = 'Not sent: a tool that writes through a connector is run only after the user allowed that very call, and the user was not asked about this one.'

export interface ToolInfo {
  name: string
  description: string
  /** Who registered it: "builtin", a plugin id, or "mcp:<server>". */
  source: string
  needsPermission: boolean
}

/** A tool as the model is told about it, independent of any provider's format. */
export interface ToolDefinition {
  name: string
  description: string
  /** JSON Schema of the arguments object. */
  parameters: Record<string, unknown>
}

const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/

const TYPE_CHECKS: Record<string, (value: unknown) => boolean> = {
  string: (v) => typeof v === 'string',
  boolean: (v) => typeof v === 'boolean',
  array: (v) => Array.isArray(v),
  object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  null: (v) => v === null,
  // Models now and then send a number as text; tools read numbers leniently, so that passes.
  number: (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))),
  integer: (v) => typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))
}

/**
 * Checks arguments against the parts of a tool's JSON Schema that show an input is incomplete or
 * of the wrong kind: required properties, and the basic type of each value given. It is not a
 * full schema validator; nested schemas, formats and limits are left to the tool.
 * Returns what is wrong, or null.
 */
export function checkArguments(schema: Record<string, unknown>, args: Record<string, unknown>): string | null {
  const properties = typeof schema.properties === 'object' && schema.properties !== null ? (schema.properties as Record<string, unknown>) : {}
  /** The basic types a property may have, as far as the schema names ones this check knows. */
  const typesOf = (key: string): string[] => {
    const declared = properties[key]
    if (typeof declared !== 'object' || declared === null) return []
    const type = (declared as { type?: unknown }).type
    return (Array.isArray(type) ? type : [type]).filter((t): t is string => typeof t === 'string' && t in TYPE_CHECKS)
  }

  const required = Array.isArray(schema.required) ? schema.required.filter((k): k is string => typeof k === 'string') : []
  const missing = required.filter((key) => args[key] === undefined || (args[key] === null && !typesOf(key).includes('null')))
  if (missing.length > 0) return `missing ${missing.map((k) => JSON.stringify(k)).join(', ')}`

  for (const [key, value] of Object.entries(args)) {
    // Models often write null for an optional argument they do not use.
    if (value === null || value === undefined) continue
    const allowed = typesOf(key)
    if (allowed.length > 0 && !allowed.some((t) => TYPE_CHECKS[t](value))) {
      return `${JSON.stringify(key)} must be ${allowed.join(' or ')}`
    }
  }
  return null
}

/**
 * Room for the note of how much was cut. A result is looked at twice, by the tool that made it and
 * once more when it is handed back: were it cut to the full length the first time, it would be
 * over the length again with its note, and the second cut would take the note away and count
 * nothing but the note.
 */
const CUT_NOTE_ROOM = 48

function truncate(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text
  // Cut between characters: half of one, left at the end, is nothing a request can carry (shared/well-formed.ts).
  const kept = cutAt(text, MAX_OUTPUT_CHARS - CUT_NOTE_ROOM)
  return `${kept}\n… [truncated ${text.length - kept.length} characters]`
}

function str(args: Record<string, unknown>, key: string): string {
  const value = args[key]
  if (typeof value !== 'string') throw new Error(`Missing string argument "${key}"`)
  return value
}

/** Thrown for a path outside the workspace: as it is written, or by way of a link in it. */
export class OutsideWorkspace extends Error {}

/** Thrown for any path, where the workspace itself leads somewhere else than it is to (`HeldFolder`). */
export class StrayedWorkspace extends OutsideWorkspace {}

/**
 * Thrown for a path in the workspace with a name on it that nothing goes by (`wholeNames`,
 * real-path.ts), or with a new one that most programs would not find it by (`asWritten`).
 */
export class UnusableName extends Error {}

/**
 * Resolves a model-supplied path and refuses anything outside the workspace, as far as the path
 * as it is written tells. Links are not looked at: nothing is to be read or written by the path
 * this gives, and the tools go by `workspacePath`.
 */
export function resolveInWorkspace(workspace: string, target: string): string {
  const root = path.resolve(workspace)
  const full = path.resolve(root, target)
  if (!within(root, full)) throw new OutsideWorkspace(`Path is outside the workspace: ${target}`)
  return full
}

/**
 * The link that one of the folders which lead from a repository to its worktree has become, or the
 * worktree's own (`linkAmong`, git.ts). They are looked at only where the repository leads where
 * it is to: behind a link to another computer, that alone would go there. Null for any other folder.
 */
async function linkToWorktree({ workspace, place }: HeldFolder): Promise<Link | null> {
  const windows = process.platform === 'win32'
  const folder = path.resolve(workspace)
  const tree = worktreeOfFolder(folder, windows)
  const due = place === null ? null : worktreeOfFolder(place, windows)
  if (!tree || !due || !leadsThere(await leadsTo(tree.repo, due.repo), tree.repo, due.repo)) return null
  return linkAmong(foldersTo(folder))
}

/**
 * Whether the folder of a conversation is there. Throws where it leads somewhere else than it is
 * to. What lies there is not what the person said yes to: they never said that a model may read
 * it, let alone work in it. Nothing in the folder is looked at for this. Nor is it told where it
 * leads: what a link says is for a repository to write.
 */
async function isThereStill(folder: HeldFolder): Promise<boolean> {
  const { workspace, place } = folder
  const way = await leadsTo(workspace, place ?? undefined)
  if (place !== null && leadsThere(way, workspace, place)) return way.kind === 'there'
  if (way.kind === 'missing' && !way.linked) return false
  if (place === null) {
    throw new StrayedWorkspace('The user has not said that a model may read the folder of this conversation, which was not there when this turn began. Nothing is read, written or run there. StarBench asks them when they send their next message.')
  }
  const link = await linkToWorktree(folder)
  throw new StrayedWorkspace(
    link
      ? `This folder is not the worktree of the conversation any more: ${link.at} has become a link, which leads outside the workspace. Nothing is read, written or run there.`
      : 'This folder does not lead where it did when the user said that a model may read it: a link on the way to it was put there or changed, or where one leads cannot be told. Nothing is read, written or run there. StarBench shows the user where it leads now, and asks them about it, when they send their next message.'
  )
}

/** `isThereStill` for what cannot do without the folder. */
async function mustBeThere(folder: HeldFolder): Promise<void> {
  if (!(await isThereStill(folder))) throw new Error(`The folder of this conversation is not there, or cannot be reached at the moment: ${folder.workspace}`)
}

/** Whether something is at a path, as the system sees it: it goes by every link on the way. */
async function isThere(full: string): Promise<boolean> {
  return fs.realpath(full).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false
      throw err
    }
  )
}

/** Where a path a model gave lies in the workspace. */
interface Place {
  /** The path as it is written, from the workspace: what it is called, and nothing to go by. */
  named: string
  /**
   * The place it leads to, by a path that has no link in it, seen from the workspace as it was
   * opened. This is what was looked at, and so it alone is read, written and opened: by the path
   * as it is written, Windows can go somewhere else than it was followed to (real-path.ts).
   */
  at: string
  /** The names at the end of it that nothing is there by yet. */
  missing: string[]
  /** The same place and the workspace, as the system itself writes them: what they are judged by. */
  real: string
  root: string
}

/**
 * Finds where a model-supplied path lies, and refuses one that leads out of the workspace, as
 * `resolveInWorkspace` does, or through a link: a symbolic link or a junction in it may point
 * anywhere, and what is read or written through it is read or written there. The workspace itself
 * can have become such a link, which is found out before anything in it is looked at
 * (`isThereStill`). A path to something not made yet is judged by the deepest folder of it that
 * exists. A link that leads nowhere is refused as well: writing through it would make the file it
 * points to, wherever that is. And one that leads to another computer is refused before anything
 * goes there (real-path.ts).
 *
 * Once the links are known to stay on this computer, the system has the last word, on the very
 * path that is used: where it goes by that is in the workspace, and what was found missing is
 * missing for it as well.
 */
async function placeOf(folder: HeldFolder, target: string): Promise<Place> {
  const opened = path.resolve(folder.workspace)
  const named = path.relative(opened, resolveInWorkspace(folder.workspace, target))
  await mustBeThere(folder)
  const root = await fs.realpath(opened)
  const found = await follow(path.join(root, named), root).catch((err: unknown) => {
    if (!(err instanceof NotFollowed)) throw err
    const why = `Path ${err.message}: ${target}`
    throw err instanceof NotWhole ? new UnusableName(why) : new OutsideWorkspace(why)
  })
  if (found.broken) throw new OutsideWorkspace(`Path goes through a link that leads nowhere: ${target}`)
  // The links on the way to the workspace are the person's own, and it goes on by the way they
  // opened it. A link can also have named a place in it in a way that only `realpath` sees through.
  const at = within(root, found.real) ? path.join(opened, path.relative(root, found.real)) : found.real
  // This also writes out what the system knows by another name (a short name, a drive letter that
  // stands for a folder); the promise form of realpath is the system's own, as `fs.realpath.native` is.
  const real = await fs.realpath(at)
  if (!within(root, real)) throw new OutsideWorkspace(`Path leads outside the workspace through a link: ${target}`)
  const { missing } = found
  for (let count = missing.length; count > 0; count--) {
    if (await isThere(path.join(at, ...missing.slice(0, count)))) throw new OutsideWorkspace(`Path cannot be followed safely: ${target}`)
  }
  return { named, at: path.join(at, ...missing), missing, real: path.join(real, ...missing), root }
}

/**
 * Resolves a model-supplied path to the place it leads to, and refuses one that leads out of the
 * workspace (`placeOf`). What comes back has no link in it, and is what to read, write or open.
 * `place` is where the workspace itself is to lead (`HeldFolder`).
 */
export async function workspacePath(workspace: string, target: string, place: string | null = workspace): Promise<string> {
  return (await placeOf({ workspace, place }, target)).at
}

/**
 * `workspacePath` for what is handed on to another program, with every name below the workspace as
 * it stands on the disk (`full`): some programs write out short names themselves (`asWritten`,
 * real-path.ts). The workspace stays as it was opened. `real` is the same place as the system
 * itself writes it, with no link and no short name at all.
 */
export async function wholePath(workspace: string, target: string, place: string | null = workspace): Promise<{ full: string; real: string }> {
  const { real, root } = await placeOf({ workspace, place }, target)
  return { full: path.join(path.resolve(workspace), path.relative(root, real)), real }
}

/**
 * Whether a path the model wants to write goes into a folder whose files other programs run
 * commands from (`RUNS_ON_ITS_OWN`, shared/permissions.ts): as it is written, by way of a link or
 * a short name (`GIT~1`) in the workspace, or as a second name of a file there (a hard link). What
 * cannot be told is taken to go there: all that hangs on it is that the call is asked about.
 * `place` is where the workspace itself is to lead, as for the call (`HeldFolder`).
 */
export async function runsOnItsOwn(workspace: string, target: string, place: string | null = workspace): Promise<boolean> {
  if (runsOnItsOwnPart(workspace, target) !== null) return true
  try {
    const { at, missing, real, root } = await placeOf({ workspace, place }, target)
    if (runsOnItsOwnPart(root, real) !== null) return true
    if (missing.length > 0) return false
    // A file with a second name may be one of those files under another name.
    const stat = await fs.stat(at).catch(() => null)
    return stat !== null && stat.isFile() && stat.nlink > 1
  } catch (err) {
    // Such a path is refused by the tool anyway.
    return !(err instanceof OutsideWorkspace || err instanceof UnusableName)
  }
}

/** The "path" argument of a call, where it has one that is a string. */
function pathOf(rawArgs: string): string | null {
  try {
    const args: unknown = JSON.parse(rawArgs || '{}')
    const value = typeof args === 'object' && args !== null ? (args as Record<string, unknown>).path : undefined
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

/** Reads bytes as UTF-8 only where every one of them is. A byte order mark stays in the text, so it is written back with it. */
const UTF8_ONLY = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/**
 * What a file of the workspace says. `utf8` is false where the file is not UTF-8 throughout (GBK,
 * Big5 or UTF-16, say): `text` then has U+FFFD for each piece that could not be read, and nothing
 * is to be written back from it. A file in UTF-16 that says so by its mark is read as it reads
 * (`utf16`, D23); it is no UTF-8 file all the same, and nothing is written back from it either.
 */
async function readTextFile(full: string): Promise<{ text: string; utf8: boolean; utf16: boolean }> {
  const stat = await fs.stat(full)
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(`File is too large to read (${stat.size} bytes, limit ${MAX_FILE_BYTES})`)
  }
  return textOf(await fs.readFile(full))
}

/** `readTextFile` for bytes that were read already. */
function textOf(bytes: Buffer): { text: string; utf8: boolean; utf16: boolean } {
  const utf16 = utf16Text(bytes)
  if (utf16 !== null) return { text: utf16, utf8: false, utf16: true }
  try {
    return { text: UTF8_ONLY.decode(bytes), utf8: true, utf16: false }
  } catch {
    return { text: bytes.toString('utf8'), utf8: false, utf16: false }
  }
}

/**
 * The beginning of a file, as far as `notTextKind` looks at it: a file is judged by it whichever part
 * of it is read, and one of any size is told of without reading the rest.
 */
async function headOf(full: string): Promise<Uint8Array> {
  const file = await fs.open(full, 'r')
  try {
    const head = new Uint8Array(LOOKED_AT_BYTES)
    const { bytesRead } = await file.read(head, 0, LOOKED_AT_BYTES, 0)
    return head.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}

/** How long one search may run. It runs beside the app, which stays usable meanwhile. */
const SEARCH_TIMEOUT_MS = 30_000

/** A search as `searchInWorker` is asked for it. */
export interface SearchJob {
  /** The file or folder to search, already found to lie in the workspace, by a path with no link in it. */
  start: string
  directory: boolean
  /** What that is called in the result: its path from the workspace, as it was asked for. */
  named: string
  pattern: string
  flags: string
}

/**
 * The search itself, as a worker thread runs it: plain JavaScript, so that it loads the same in the
 * built app and in the tests. Links are not followed, and the folders of dependencies and build
 * output are left out. What an entry is, is told of the entry itself, and it is opened by its name.
 * Where that may be another one than it is told as (`untold` in real-path.ts), what it is is told
 * of what the name leads to: that can be a link.
 */
const SEARCH_WORKER = `
const { parentPort, workerData } = require('node:worker_threads')
const fs = require('node:fs')
const path = require('node:path')
const { start, directory, named, pattern, flags, maxBytes, maxHits, skipped } = workerData
const regex = new RegExp(pattern, flags)
const skip = new Set(skipped)
const unreadable = String.fromCharCode(0xfffd)
// The beginning of a line, cut between characters: a line that ends with the first half of one is shorter by that half.
function cut(line, max) {
  if (line.length <= max) return line
  const last = line.charCodeAt(max - 1)
  return line.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max)
}
function* walk(dir) {
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {}
  const seen = new Set()
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    let kind = entry
    if (entry.name.includes(unreadable)) {
      // Several can be told as the same one, which is gone by once.
      if (seen.has(entry.name)) continue
      seen.add(entry.name)
      try {
        kind = fs.lstatSync(full)
      } catch {
        continue
      }
    }
    if (kind.isDirectory()) {
      if (!skip.has(entry.name)) yield* walk(full)
    } else if (kind.isFile()) {
      yield full
    }
  }
}
function search() {
  const hits = []
  for (const file of directory ? walk(start) : [start]) {
    let text
    try {
      if (fs.statSync(file).size > maxBytes) continue
      text = fs.readFileSync(file, 'utf8')
    } catch {
      continue
    }
    if (text.includes('\\u0000')) continue
    const rel = path.join(named, path.relative(start, file)).split(path.sep).join('/')
    const lines = text.split('\\n')
    for (let i = 0; i < lines.length; i++) {
      if (!regex.test(lines[i])) continue
      hits.push(rel + ':' + (i + 1) + ': ' + cut(lines[i].trim(), 300))
      if (hits.length >= maxHits) return { hits, stopped: true }
    }
  }
  return { hits, stopped: false }
}
parentPort.postMessage(search())
`

/**
 * Runs a search in a worker thread. A pattern with nested repetition can take longer than any file
 * is worth, and in this process, which also answers the window, it would hold up the whole app.
 * There it holds up nothing, and it is stopped when its time is up or the turn is stopped.
 */
export function searchInWorker(job: SearchJob, signal: AbortSignal, timeoutMs = SEARCH_TIMEOUT_MS): Promise<{ hits: string[]; stopped: boolean } | 'cancelled'> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return resolve('cancelled')
    const worker = new Worker(SEARCH_WORKER, {
      eval: true,
      workerData: { ...job, maxBytes: MAX_FILE_BYTES, maxHits: MAX_SEARCH_HITS, skipped: [...SKIPPED_DIRS] }
    })
    let settled = false
    const finish = (settle: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      void worker.terminate()
      settle()
    }
    const onAbort = (): void => finish(() => resolve('cancelled'))
    const timer = setTimeout(
      () => finish(() => reject(new Error(`The search took longer than ${timeoutMs / 1000} seconds and was stopped. A simpler pattern or a narrower path may help.`))),
      timeoutMs
    )
    signal.addEventListener('abort', onAbort, { once: true })
    worker.once('message', (result: { hits: string[]; stopped: boolean }) => finish(() => resolve(result)))
    worker.once('error', (err) => finish(() => reject(err)))
    worker.once('exit', (code) => finish(() => reject(new Error(`The search ended without a result (exit code ${code}).`))))
  })
}

function runCommand(command: string, ctx: CallContext): Promise<string> {
  const started = performance.now()
  return new Promise((resolve) => {
    // A stop can have come while the workspace was looked at. It stops nothing that is started after it.
    if (ctx.signal.aborted) return resolve('Cancelled by user')
    const isWindows = process.platform === 'win32'
    const child = isWindows
      ? // Without this prefix PowerShell and the programs it starts write in the system code page. By
        // its full path: by name alone, a powershell.exe in the workspace would be started. What it
        // starts finds programs in PATH alone for the same reason: `eslint` may be one of npm's
        // .cmd files, which start `node` by its name (program-path.ts). A git that it starts is
        // given one of the settings of the app's own git (`withGitSetting`).
        spawn(windowsPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', `${POWERSHELL_UTF8}${command}`], {
          cwd: ctx.workspace,
          env: withGitSetting({ ...process.env, ...PATH_ONLY }),
          windowsHide: true
        })
      : spawn('/bin/sh', ['-c', command], { cwd: ctx.workspace })

    // Kept as bytes until the end: decoding chunk by chunk would break characters split across chunks.
    const chunks: Buffer[] = []
    const raw: Buffer[] = []
    const cap = RESULT_BYTES
    let bytes = 0
    let note = ''
    const collect = (chunk: Buffer): void => {
      if (bytes < MAX_OUTPUT_BYTES) chunks.push(chunk)
      if (ctx.capture && bytes < cap) raw.push(chunk.subarray(0, cap - bytes))
      bytes += chunk.length
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)

    /** What the shell has started may go on, and hold the pipes open: nothing more is read from them. */
    const letGo = (): void => {
      child.stdout.destroy()
      child.stderr.destroy()
    }
    /** What stops the command by its number, once that was begun. */
    let killer: ChildProcess | undefined
    const kill = (reason: string): void => {
      if (note) return
      note = reason
      if (child.exitCode !== null || child.signalCode !== null) {
        // The number of a shell that has ended can be that of another program by now.
        letGo()
      } else if (isWindows && child.pid) {
        // Kill the whole process tree, the shell last; child.kill() only stops the shell.
        killer = spawn(system32('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () => child.kill())
      } else {
        child.kill('SIGKILL')
      }
    }
    child.on('exit', () => {
      killer?.kill()
      if (note) setTimeout(letGo, LET_GO_MS)
    })
    const timer = setTimeout(() => kill(`Timed out after ${COMMAND_TIMEOUT_MS / 1000}s`), COMMAND_TIMEOUT_MS)
    const onAbort = (): void => kill('Cancelled by user')
    ctx.signal.addEventListener('abort', onAbort, { once: true })

    let finished = false
    const finish = (tail: string, code?: number | null): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      ctx.signal.removeEventListener('abort', onAbort)
      // Some programs ignore the console code page, so the decoder still falls back to it.
      const output = decodeOutput(Buffer.concat(chunks))
      if (ctx.capture) {
        const text = decodeOutput(Buffer.concat(raw))
        ctx.capture({
          kind: 'log',
          raw: text,
          command,
          exitCode: code ?? undefined,
          ms: Math.round(performance.now() - started),
          reason: note || (bytes > cap ? 'quota' : code == null ? 'interrupted' : undefined)
        })
      }
      resolve(truncate(`${output}${output && !output.endsWith('\n') ? '\n' : ''}${tail}`))
    }
    child.on('error', (err) => finish(`Failed to start command: ${err.message}`))
    child.on('close', (code) => finish(note ? `[${note}]` : `[exit code ${code}]`, note ? null : code))
  })
}

/** `workspacePath` for a call of one of the tools below. */
const pathIn = async (ctx: CallContext, target: string): Promise<string> => (await placeOf(heldIn(ctx), target)).at

/**
 * Tells whoever keeps count of lines of a file that was written, by its name in the workspace as
 * the system has it: what it said before, as far as that was handed over, and what it says now. The
 * file is as the model wanted it by then: what becomes of the counting changes nothing about that,
 * and nothing about what the model is told. What it says now is told where no lines are counted, too.
 */
function tellWritten(ctx: CallContext, { real, root }: Place, over: Buffer | null | undefined, after: string): void {
  ctx.nowSays?.(after)
  if (!ctx.wrote) return
  try {
    const said = over ? textOf(over) : undefined
    // A picture or a database, or a text in GBK: what is made of its bytes counts lines, and is not what the file said.
    // And of half a character the disk has the mark for what cannot be read.
    const odd = over && said ? notTextKind(over.subarray(0, LOOKED_AT_BYTES)) !== null || !(said.utf8 || said.utf16) || said.text.includes('\0') : false
    ctx.wrote({ file: path.join(path.resolve(ctx.workspace), path.relative(root, real)), before: said ? said.text : over === null ? null : undefined, ...(odd ? { odd: true } : {}), after: whole(after) })
  } catch (err) {
    console.error('[tools] the lines of a write could not be counted:', err instanceof Error ? err.message : err)
  }
}

const BUILTIN_TOOLS: Record<string, Omit<ToolSpec, 'name'>> = {
  read_file: {
    description: 'Read a UTF-8 text file from the workspace with 1-based line numbers. A file too long for one result comes in parts. The last line of a result is a note in square brackets and not part of the file: [EOF] where the file ends, otherwise where the result stopped and how to read on. Read on when you need the rest.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root' },
        offset: { type: 'integer', description: 'First line to return, 1-based (default 1)' },
        limit: { type: 'integer', description: 'Maximum number of lines to return (default 2000)' }
      },
      required: ['path']
    },
    needsPermission: false,
    async run(args, ctx: CallContext) {
      const full = await pathIn(ctx, str(args, 'path'))
      // A PDF, a Word file, an archive or a picture comes back as what it is, and none of its bytes (GitHub issue #5).
      const kind = notTextKind(await headOf(full))
      if (kind) throw new Error(notTextResult(str(args, 'path'), kind, ctx.commandsRun !== false))
      const { text, utf8, utf16 } = await readTextFile(full)
      const offset = Math.max(1, Math.trunc(Number(args.offset) || 1))
      const limit = Math.max(1, Math.trunc(Number(args.limit) || 2000))
      const page = readFilePage(text, utf16 ? 'utf-16' : utf8, offset, limit, MAX_OUTPUT_CHARS, ctx.resultTokens)
      if (ctx.capture) {
        const lines = text.split(/\r?\n/)
        if (lines.at(-1) === '') lines.pop()
        const end = Math.min(lines.length, offset + limit - 1)
        const startAt = (line: number) => {
          let at = 0
          for (let n = 1; n < line; n++) {
            const newline = text.indexOf('\n', at)
            if (newline < 0) return text.length
            at = newline + 1
          }
          return at
        }
        const raw = text.slice(startAt(offset), startAt(end + 1))
        ctx.capture({
          kind: 'page',
          raw,
          source: text,
          path: full,
          range: [offset, end],
          force: args.force === true,
          whole: offset === 1 && end === lines.length,
          encoding: utf16 ? 'utf16' : utf8 ? 'utf8' : 'other'
        })
      }
      return page
    }
  },

  write_file: {
    description: 'Create a file or overwrite it completely. Parent directories are created as needed.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root' },
        content: { type: 'string', description: 'The full new content of the file' }
      },
      required: ['path', 'content']
    },
    needsPermission: true,
    async run(args, ctx: CallContext) {
      const place = await placeOf(heldIn(ctx), str(args, 'path'))
      const { at: full, missing } = place
      const content = str(args, 'content')
      // What has such a name already can be changed. Nothing new is given one: most programs would find something else by it.
      if (!asWritten(missing.join(path.sep))) {
        throw new UnusableName(`Path has a new name in it that ends with a dot or a blank, which is not allowed: ${str(args, 'path')}. Windows takes such a name for another one. Nothing was written.`)
      }
      await fs.mkdir(path.dirname(full), { recursive: true })
      const over = await writeWorkspaceFile(full, content, () => pathIn(ctx, str(args, 'path')), undefined, ctx.wrote ? MAX_FILE_BYTES : undefined)
      tellWritten(ctx, place, over, content)
      return `Wrote ${content.length} characters to ${str(args, 'path')}`
    }
  },

  edit_file: {
    description:
      'Replace an exact string in a file. old_string must match the file exactly (including whitespace) and must be unique unless replace_all is true. Read the file first.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root' },
        old_string: { type: 'string', description: 'Exact text to replace' },
        new_string: { type: 'string', description: 'Replacement text' },
        replace_all: { type: 'boolean', description: 'Replace every occurrence (default false)' }
      },
      required: ['path', 'old_string', 'new_string']
    },
    needsPermission: true,
    async run(args, ctx: CallContext) {
      const place = await placeOf(heldIn(ctx), str(args, 'path'))
      const full = place.at
      const oldString = str(args, 'old_string')
      const newString = str(args, 'new_string')
      if (!oldString) throw new Error('old_string must not be empty')
      if (oldString === newString) throw new Error('old_string and new_string are identical')

      const { text: original, utf8 } = await readTextFile(full)
      // The whole file is written back as UTF-8: what was not UTF-8 would come back as U+FFFD, on every line.
      if (!utf8) {
        throw new Error(`Not UTF-8 text: ${str(args, 'path')}. edit_file writes the whole file back as UTF-8, which would spoil every character it cannot read. Nothing was changed.`)
      }
      // Models usually emit \n; match the file's own line endings so CRLF files still work.
      const crlf = original.includes('\r\n')
      const adapt = (s: string): string => (crlf ? s.replace(/\r?\n/g, '\r\n') : s)
      const needle = adapt(oldString)
      const count = original.split(needle).length - 1
      if (count === 0) throw new Error('old_string was not found in the file')
      if (count > 1 && args.replace_all !== true) {
        throw new Error(`old_string matches ${count} places; add more context or set replace_all`)
      }
      // split/join avoids the special meaning of "$" in String.replace replacements.
      const updated = original.split(needle).join(adapt(newString))
      const over = await writeWorkspaceFile(full, updated, () => pathIn(ctx, str(args, 'path')), original, ctx.wrote ? MAX_FILE_BYTES : undefined)
      tellWritten(ctx, place, over, updated)
      return `Replaced ${count} occurrence${count === 1 ? '' : 's'} in ${str(args, 'path')}`
    }
  },

  list_dir: {
    description: 'List the entries of a directory in the workspace. Directories end with "/".',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory path relative to the workspace root (default ".")' }
      }
    },
    needsPermission: false,
    async run(args, ctx: CallContext) {
      const target = typeof args.path === 'string' && args.path ? args.path : '.'
      const entries = await fs.readdir(await pathIn(ctx, target), { withFileTypes: true })
      if (entries.length === 0) return '(empty directory)'
      return truncate(
        entries
          .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
          .sort()
          .join('\n')
      )
    }
  },

  search: {
    description:
      'Search file contents in the workspace with a JavaScript regular expression. Returns matching lines as path:line: text. Skips node_modules, .git and build output.',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Regular expression to search for' },
        path: { type: 'string', description: 'Directory or file to search, relative to the workspace root (default ".")' },
        case_insensitive: { type: 'boolean', description: 'Ignore case (default false)' }
      },
      required: ['pattern']
    },
    needsPermission: false,
    async run(args, ctx: CallContext) {
      const pattern = str(args, 'pattern')
      const flags = args.case_insensitive === true ? 'i' : ''
      // Made here as well, so that what is no pattern is reported at once.
      new RegExp(pattern, flags)
      const target = typeof args.path === 'string' && args.path ? args.path : '.'
      const { at: start, named } = await placeOf(heldIn(ctx), target)
      const stat = await fs.stat(start)
      const found = await searchInWorker({ start, directory: stat.isDirectory(), named, pattern, flags }, ctx.signal)
      if (found === 'cancelled') return 'Cancelled by user'
      ctx.capture?.({ kind: 'search', raw: found.hits.join('\n') || 'No matches', reason: found.stopped ? 'search limit' : undefined })
      if (found.stopped) return truncate(`${found.hits.join('\n')}\n… [stopped at ${MAX_SEARCH_HITS} matches]`)
      return found.hits.length ? truncate(found.hits.join('\n')) : 'No matches'
    }
  },

  run_command: {
    description:
      'Run a shell command in the workspace root and return its combined output and exit code. On Windows the shell is PowerShell, and StarBench has its commands find programs in PATH only, by cmd.exe as well: one in the current folder is started as .\\name, in batch files and npm scripts too. It does so with the variable NoDefaultCurrentDirectoryInExePath, which StarBench sets for these commands and for the MCP servers it starts, so finding it there says nothing about the user\'s computer or terminals. It also hands git one setting for them, with the variables GIT_CONFIG_COUNT, GIT_CONFIG_KEY_n and GIT_CONFIG_VALUE_n, which git shows as coming from the command line: that is StarBench\'s as well, and says nothing about the user\'s own git settings. On other systems the shell is /bin/sh. Commands time out after 120 seconds and cannot read interactive input. Commands run with the accounts that are signed in on this computer (gh and git, for example). Where a connector\'s tool turned something down, or the user refused it, do not do the same with a command such as gh, git or curl: tell the user instead.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The command line to run' }
      },
      required: ['command']
    },
    needsPermission: true,
    async run(args, ctx: CallContext) {
      const command = str(args, 'command')
      // Windows starts a command also where the folder is a link that leads nowhere.
      await mustBeThere(heldIn(ctx))
      // And where it takes a name on the way to the folder for another one, it starts the command in
      // another folder. By a short name it starts in the right one, and many programs go to the other.
      const opened = path.resolve(ctx.workspace)
      // Some drives cannot tell where anything on them really is.
      const odd = [opened, await fs.realpath(opened).catch(() => opened)].find((folder) => !asWritten(folder))
      if (odd !== undefined) {
        throw new Error(`The command was not run: in the path of the workspace (${odd === opened ? odd : `${opened}, which is ${odd}`}), a name ends with a dot or a blank. Windows takes such a name for another one, and the command would work in another folder. The user can give that folder another name, and choose it as the workspace again.`)
      }
      return runCommand(command, ctx)
    }
  }
}

/**
 * What is said back of a call to a tool that writes through a connector: the arguments as they
 * were written are part of it, and so can be whatever a model wrote. Every character in it that
 * cannot be seen is written as its escape, so that the person who reads the result reads what is
 * there (shared/connector-writes.ts, `unseenEscaped`).
 */
const saidOfGated = (text: string): string => unseenEscaped(text, true)

/** The arguments of a call as an object, or what the model is told is wrong with them. Every look at a call's arguments parses them here. */
function parsedArguments(rawArgs: string): { args: Record<string, unknown> } | { error: string } {
  try {
    const parsed: unknown = JSON.parse(rawArgs || '{}')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('arguments must be a JSON object')
    }
    return { args: parsed as Record<string, unknown> }
  } catch (err) {
    return { error: `Error: invalid tool arguments: ${(err as Error).message}` }
  }
}

interface RegisteredTool {
  permissionKey: string
  kind: 'builtin' | 'mcp' | 'plugin'
  spec: ToolSpec
  parameters: Record<string, unknown>
  source: string
  needsPermission: boolean
  /** What each call of its `run` is made through (`register`). */
  around?: (call: () => unknown) => unknown
  /** Given with a tool that writes through a connector (`ToolGate`). */
  gate?: ToolGate
}

/**
 * The tools of the app's own that change files of the workspace and do nothing else: what they
 * write is held to the workspace (`workspacePath`). A conversation set to let files be changed
 * without asking runs these unasked, and still asks about everything else.
 */
const EDITS_WORKSPACE: ReadonlySet<string> = new Set(['write_file', 'edit_file'])

/** Every tool the model can call, whoever provided it. */
export class ToolRegistry {
  private tools = new Map<string, RegisteredTool>()
  private revoke?: (key: string) => void

  constructor(revoke?: (key: string) => void) {
    this.revoke = revoke
  }

  /**
   * Adds a tool and returns the function that removes it again.
   * Throws on an invalid spec or a name that is already taken.
   * `around` makes each call of the tool's `run` and hands back what comes of it. The tool itself
   * is kept as it is: it can be any kind of object, such as one of a class whose private fields
   * no other object has, not even one made from it.
   * `gate` is given by the app alone, with a tool that writes through a connector, and such a
   * tool's name is one nobody else can register (`isReservedToolName`): the two go together.
   */
  register(spec: ToolSpec, owner: string | { plugin: string }, around?: (call: () => unknown) => unknown, gate?: ToolGate): () => void {
    if (typeof spec !== 'object' || spec === null) throw new Error('Tool spec must be an object')
    const { name } = spec
    if (typeof name !== 'string' || !TOOL_NAME.test(name)) {
      throw new Error(`Invalid tool name ${JSON.stringify(name)}: use letters, digits, "_" and "-", at most 64 characters`)
    }
    if (typeof spec.description !== 'string' || !spec.description.trim()) {
      throw new Error(`Tool "${name}" needs a description`)
    }
    if (typeof spec.run !== 'function') throw new Error(`Tool "${name}" needs a run function`)
    const parameters = spec.parameters ?? { type: 'object', properties: {} }
    if (typeof parameters !== 'object' || parameters === null || Array.isArray(parameters)) {
      throw new Error(`Tool "${name}": parameters must be a JSON Schema object`)
    }
    // The names of the tools that write through a connector are the app's to give: whoever else
    // asks for one is turned down, whether or not such a tool is there just now.
    if (isReservedToolName(name) !== (gate !== undefined)) {
      throw new Error(gate ? `Tool "${name}" cannot be registered this way` : `The tool name "${name}" is kept for the app's own connectors`)
    }
    if (gate && !(typeof owner === 'string' && owner.startsWith('mcp:'))) throw new Error(`Tool "${name}" cannot be registered this way`)
    // A tool whose calls have to be looked into comes with the look, and no other tool does.
    if (gate && looksFirst(gate.writes.tool) !== (gate.look !== undefined)) throw new Error(`Tool "${name}" cannot be registered this way`)
    const existing = this.tools.get(name)
    if (existing) throw new Error(`Tool "${name}" is already registered by ${existing.source}`)

    // A plugin folder can itself be named "builtin" or look like an MCP source.
    const source = typeof owner === 'string' ? owner : owner.plugin
    // Only MCP grants expire with the registration. A JSON pair identifies a plugin's tool
    // across reloads and cannot be a tool name or the name:UUID of an MCP registration.
    let kind: RegisteredTool['kind'] = 'plugin'
    let permissionKey = JSON.stringify([source, name])
    if (owner === 'builtin') {
      kind = 'builtin'
      permissionKey = name
    } else if (typeof owner === 'string' && owner.startsWith('mcp:')) {
      kind = 'mcp'
      permissionKey = `${name}:${randomUUID()}`
    }
    const entry: RegisteredTool = {
      spec,
      parameters,
      source,
      kind,
      permissionKey,
      // One that writes through a connector asks, whatever its spec says.
      needsPermission: gate ? true : spec.needsPermission !== false,
      ...(around ? { around } : {}),
      ...(gate ? { gate } : {})
    }
    this.tools.set(name, entry)
    return () => {
      // Only remove our own entry: the name may have been re-registered since.
      if (this.tools.get(name) === entry) {
        this.tools.delete(name)
        if (kind === 'mcp') this.revoke?.(permissionKey)
      }
    }
  }

  list(): ToolInfo[] {
    return [...this.tools.entries()].map(([name, t]) => ({
      name,
      description: t.spec.description,
      source: t.source,
      needsPermission: t.needsPermission
    }))
  }

  /** What the model is told about each tool. Each provider turns this into its own request format. */
  specs(): ToolDefinition[] {
    return [...this.tools.entries()].map(([name, t]) => ({ name, description: t.spec.description, parameters: t.parameters }))
  }

  /** Unknown tools need no prompt: running them only reports the error to the model. */
  needsPermission(name: string): boolean {
    return this.tools.get(name)?.needsPermission ?? false
  }

  permissionKey(name: string): string {
    return this.tools.get(name)?.permissionKey ?? `missing:${name}`
  }

  /**
   * Whether a call of the tool is asked about whatever the conversation would let run, and each
   * time anew (agent.ts): the tools that write through a connector.
   */
  mustAsk(name: string): boolean {
    return this.tools.get(name)?.gate !== undefined
  }

  /** What a question about a call of the tool is marked with: which connector it writes through, and with which of its tools. */
  writesOf(name: string): ToolGate['writes'] | undefined {
    return this.tools.get(name)?.gate?.writes
  }

  /**
   * Why a call is not made at all, as the model is told: null where it can be made, and for every
   * tool that has no check of its own. Asked before the person is, so that nobody is asked about a
   * call that would not be sent. Only the call's arguments are looked at, parsed as `execute`
   * parses them; `execute` looks once more, at the very arguments it hands to the tool.
   */
  refusalOf(name: string, rawArgs: string): string | null {
    const tool = this.tools.get(name)
    if (!tool?.gate) return null
    const parsed = parsedArguments(rawArgs)
    if ('error' in parsed) return saidOfGated(parsed.error)
    const { args } = parsed
    const problem = checkArguments(tool.parameters, args)
    if (problem) return saidOfGated(`Error: invalid arguments for ${name}: ${problem}. Received: ${cutAt(rawArgs, 2000)}`)
    const refusal = tool.gate.refusal(args)
    return refusal === null ? null : `Error: ${refusal}`
  }

  /**
   * What the app itself finds out about a call before the person is asked, for a tool it looks
   * into by itself (`ToolGate.look`): why the call is not made, as the model is told, or that it
   * can be asked about, with what the question is to show where it shows what was found. Null for
   * every other tool. The arguments are parsed once, looked at as `refusalOf` looks at them, and
   * the object that passed is the one the look goes by: nothing is asked of anyone for a call
   * that would not be sent whatever the answer.
   */
  async lookOf(name: string, rawArgs: string, signal: AbortSignal): Promise<{ refusal: string } | { seen?: MergeLook } | null> {
    const tool = this.tools.get(name)
    if (!tool?.gate?.look) return null
    const parsed = parsedArguments(rawArgs)
    if ('error' in parsed) return { refusal: saidOfGated(parsed.error) }
    const { args } = parsed
    const problem = checkArguments(tool.parameters, args)
    if (problem) return { refusal: saidOfGated(`Error: invalid arguments for ${name}: ${problem}. Received: ${cutAt(rawArgs, 2000)}`) }
    const refusal = tool.gate.refusal(args)
    if (refusal !== null) return { refusal: `Error: ${refusal}` }
    const looked = await tool.gate.look(args, { again: false, signal })
    return 'refusal' in looked ? { refusal: `Error: ${looked.refusal}` } : looked
  }

  /**
   * What a tool does, as far as the permission modes tell tools apart (shared/permissions.ts). A
   * tool that never asks only reads; of those that ask, the app's own tools for writing and
   * editing files are the ones held to the workspace. A plugin's tool of the same name could not
   * be registered, and one of another name is not taken at its word.
   */
  accessOf(name: string): ToolAccess {
    const tool = this.tools.get(name)
    if (!tool || !tool.needsPermission) return 'read'
    return tool.kind === 'builtin' && EDITS_WORKSPACE.has(name) ? 'edit' : 'other'
  }

  /**
   * `accessOf` for one call. A write of the app's own into a folder whose files other programs run
   * commands from (`runsOnItsOwn`) is more than an edit: it is asked about as any other call is,
   * also where files may be changed without asking. The folder is held as it is for the call: held
   * to another place, it would be refused here, and the write would then go ahead as an edit.
   */
  async accessFor(name: string, rawArgs: string, { workspace, place }: HeldFolder): Promise<ToolAccess> {
    const access = this.accessOf(name)
    if (access !== 'edit') return access
    const target = pathOf(rawArgs)
    return target !== null && (await runsOnItsOwn(workspace, target, place)) ? 'other' : 'edit'
  }

  /** Runs a tool and always resolves with text; failures become an error message for the model. */
  async execute(name: string, rawArgs: string, ctx: CallContext): Promise<string> {
    const tool = this.tools.get(name)
    // A connector's tool that merges, where it is not offered: whose merging is, and that it is not
    // done in another way either. Any other name is told no more than that it is not known.
    if (!tool) return isConnectorMergeName(name) ? `Error: unknown tool "${name}". ${MERGE_NOT_OFFERED}` : `Error: unknown tool "${name}"`
    const parsed = parsedArguments(rawArgs)
    if ('error' in parsed) return tool.gate ? saidOfGated(parsed.error) : parsed.error
    const { args } = parsed
    // A model can send arguments that parse but are incomplete, for instance when its output was
    // cut short. Saying exactly what is wrong lets it send the call again, instead of the tool
    // running on half an input.
    const problem = checkArguments(tool.parameters, args)
    if (problem) {
      const said = `Error: invalid arguments for ${name}: ${problem}. Received: ${cutAt(rawArgs, 2000)}`
      return tool.gate ? saidOfGated(said) : said
    }
    // Looked at once more here, whoever asked before or did not: these are the arguments the tool is handed.
    const refusal = tool.gate?.refusal(args) ?? null
    if (refusal !== null) return `Error: ${refusal}`
    // And it is run only once the person said yes to this very call: a runner of calls that does not ask runs none of these.
    if (tool.gate && ctx.allowedWrite !== true) return `Error: ${WRITE_NOT_ALLOWED}`
    if (tool.gate?.look) {
      // A call whose question shows what the app found is run only for what the person was shown
      // of it: without that, nobody was asked about it as it is.
      const shown = showsLook(tool.gate.writes.tool)
      if (shown && ctx.shown === undefined) return `Error: ${WRITE_NOT_ALLOWED}`
      // Looked into once more, with the same arguments, whoever looked before or did not: a call
      // that is found not fit now is not sent. Where the question showed what was found, that is
      // held against it. Nothing is waited for from here to the call but this one look: whether
      // the tool is still the one that was asked about is looked at below, right where it is run.
      const again = await tool.gate.look(args, { again: true, signal: ctx.signal })
      if (ctx.signal.aborted) return 'Cancelled by user'
      if ('refusal' in again) return `Error: ${again.refusal}`
      if (shown && (ctx.shown === undefined || again.seen === undefined || !sameLook(ctx.shown, again.seen))) return `Error: ${MERGE_CHANGED}`
    }
    try {
      // A plugin's tool is handed the folder as well, and reads and writes there by itself. It is
      // still run where the folder is not there: it may have nothing to do with it. The tools of
      // MCP are not told of the folder, and the app's own look by themselves, where they use it.
      const own = tool.kind === 'builtin'
      if (tool.kind === 'plugin') await isThereStill(heldIn(ctx))
      // The stop can have come by now, and many tools only hear of one that comes while they run.
      if (ctx.signal.aborted) return 'Cancelled by user'
      const given: ToolContext = own ? ctx : { workspace: ctx.workspace, signal: ctx.signal }
      const call = (): unknown => {
        if (this.tools.get(name) !== tool) throw new Error(TOOL_REGISTRATION_CHANGED)
        return tool.spec.run(args, given)
      }
      const result: unknown = await (tool.around ? tool.around(call) : call())
      if (typeof result === 'string') return truncate(result)
      if (result === undefined || result === null) return '(no output)'
      return truncate(JSON.stringify(result, null, 2) ?? String(result))
    } catch (err) {
      return `Error: ${err instanceof Error ? err.message : String(err)}`
    }
  }
}

export function registerBuiltinTools(registry: ToolRegistry): void {
  for (const [name, spec] of Object.entries(BUILTIN_TOOLS)) registry.register({ name, ...spec }, 'builtin')
}
