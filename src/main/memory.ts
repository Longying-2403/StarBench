// The memory: notes the model keeps from one conversation to the next. Each note is a Markdown
// file in the app's data folder, those that hold everywhere in `memory/global/`, those of a
// workspace in a folder of their own under `memory/workspaces/`. Nothing of it lies in the
// workspace itself: a repository that was cloned cannot bring notes along, and nothing is written
// into the person's project.
//
// A conversation takes in the notes at its first turn and goes on with those (shared/memory.ts,
// `refreshSnapshot`), so that the start of its requests stays the same and the services can read
// it from their caches. The model reads and writes notes through three tools that the memory adds
// to each turn, as far as the person lets the service in use.
//
// Nothing in this file depends on Electron.

import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import type { Dirent } from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { folderKey, folderName } from '../shared/folders.ts'
import {
  DETAILS_MAX,
  MEMORY_DEFAULTS,
  TEXT_MAX,
  argsSensitive,
  cleanMemorySettings,
  serviceMemoryMode,
  cleanText,
  defaultScope,
  holdsIn,
  isMemoryCommand,
  isMemoryKind,
  isProviderMode,
  listLimit,
  memoryIdOf,
  memoryPrompt,
  newMemoryId,
  readEntryFile,
  refreshSnapshot,
  toSnapshotEntry,
  writeEntryFile
} from '../shared/memory.ts'
import type { MemoryHistorySetting } from '../shared/memory-history.ts'
import type {
  MemoryChange,
  MemoryCommand,
  MemoryEntry,
  MemoryEvent,
  MemoryInput,
  MemoryKind,
  MemoryListing,
  MemoryScope,
  MemorySettings,
  MemorySnapshot,
  MemorySource,
  MemoryState,
  MemoryUse,
  ProviderMemoryMode
} from '../shared/memory.ts'
import { noteHeldText, noteNotKeptBackText, NOTE_MOVE_ERRORS, notSaved } from '../shared/own-files.ts'
import { ui } from '../shared/ui-text.ts'
import type { TurnOptions } from './agent.ts'
import { KeptFile, isHeld, look, lookAtJson, writeJson, writeTextFile } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'
import { Tightenings } from './memory-tightened.ts'
import type { KeptBackNow, NotePlace, TightenedNotes } from './memory-tightened.ts'
import type { SkillStore } from './skills.ts'
import { ToolRegistry } from './tools.ts'
import type { CallContext, ToolSpec } from './tools.ts'

/** What a turn hands the model as tools, and what the memory hands it back with its own put in. */
export type TurnTools = TurnOptions['tools']

export interface MemoryServiceOptions {
  /** The folder the memory keeps everything in: `<userData>/memory`. */
  dir: string
  /** What of the file of its settings there is to tell. While that cannot be read, or where it is broken, the memory is off. */
  kept?: KeptFileTold
  /** The commands that come with the memory (memory-commands/), offered while the memory is on. */
  commandsDir?: string
  skills?: Pick<SkillStore, 'addRoot'>
  /** Folders are told apart as Windows does: without regard to letter case or to which separator is used. */
  windows: boolean
  /** The folders of the workspaces in the list, for telling which notes belong to one that was taken out of it. */
  workspaces?: () => Promise<string[]>
  /** Tells the page of a change. */
  emit(event: MemoryEvent): void
  /** The clock, for tests. */
  now?: () => number
  /** How many notes that were made private are kept by name (memory-tightened.ts); for tests. */
  tightenedMax?: number
}

/** The model a turn talks to, as far as the memory needs to know it. */
export interface MemoryTurn {
  /** The id of the conversation. */
  session: string
  workspace: string
  provider: { id: string; name?: string; local: boolean }
  model: string
  /** How many tokens the model's context holds, where that is known. */
  window?: number
  /**
   * The command of the memory's own that the person picked for this message, where they picked
   * one. What the model does to the notes in such a turn is what they asked for, as far as the
   * command goes. /memory only looks: the model is given nothing to change a note with. With the
   * others it need not ask before it changes or removes a note the person wrote, as it stood when
   * the message was sent; and what it keeps holds everywhere at once with /memory-add and
   * /memory-edit, the two that are for keeping something.
   */
  command?: MemoryCommand
  /** Mark the current turn before a note reaches a model request or a stored tool result. `ids` are the notes that reach it. */
  onMemoryRead?(visibility: 'shared' | 'local', ids: readonly string[]): void
}

/** The model a list is drawn up for on the page. */
export interface MemoryUseOf {
  provider: { id: string; name: string; local: boolean }
  window?: number
}

type ModelTurn = MemoryTurn & { requested?: ReadonlyMap<string, MemoryEntry> }

/** A change kept for a while, so that it can be undone. */
interface Done {
  action: MemoryChange['action']
  before?: MemoryEntry
  after?: MemoryEntry
}

/** How many changes are kept for undoing. */
const KEEP_DONE = 100
/** How long, and how many, notes of a conversation are read on into the next one it keeps, for a key split between notes. */
const RECENT_MS = 10 * 60_000
const RECENT_NOTES = 5
const NOTE_FILE = /^([a-z0-9]{1,16})\.md$/
const SESSION_ID = /^[\w-]{1,100}$/
/** For how long a file beside the settings is waited for at most, in milliseconds: a turn waits for all of them. */
const NOTE_WAIT_MS = 500

/** The notes of a folder that could be read, and the ids of those that cannot be for now: they are there all the same. */
interface Notes {
  entries: MemoryEntry[]
  unread: string[]
}

/** What a model is told of a note that it cannot make private just now: that could not be written down (memory-tightened.ts). */
const NOT_KEPT_BACK = 'The note was not changed: what the app keeps of the notes that were made private cannot be read right now; another program may be holding its file. Try again later.'

/** What a model is told of a note that cannot be read for now. */
const cannotRead = (id: string): Error => new Error(`Note #${id} is there, but its file cannot be read right now: another program may be holding it. Try again later.`)

/** A folder's name as part of the name of another folder: what Windows does not allow in a name taken out. */
const safeName = (name: string): string => name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/, '').slice(0, 40) || 'workspace'

const str = (args: Record<string, unknown>, key: string): string => (typeof args[key] === 'string' ? (args[key] as string) : '')

/** A day as it stands on the person's calendar, as the instructions give today's date (agent.ts), and not as it is in Greenwich. */
function dayOf(ms: number): string {
  const d = new Date(ms)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** An empty installation may use the defaults. Evidence of earlier notes means service choices were lost. */
async function firstSettings(dir: string): Promise<Record<string, unknown>> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  for (const entry of entries) {
    if (!(entry.name.startsWith('settings.broken-') && entry.name.endsWith('.json'))) {
      if (entry.name !== 'global' && entry.name !== 'workspaces' && entry.name !== 'snapshots') continue
      if (entry.isDirectory() && (await fs.readdir(path.join(dir, entry.name))).length === 0) continue
    }
    return { ...MEMORY_DEFAULTS, enabled: false, defaultProviderOff: true }
  }
  return { ...MEMORY_DEFAULTS }
}

/**
 * How the folder of a workspace's notes is named where it is written down which notes were kept
 * back (memory-tightened.ts): by the end of its name alone, which comes from the folder of the
 * workspace. What stands before that is how that folder is written, which can differ for the same
 * one, and is not to be in yet another file.
 */
const workspacePlace = (dir: string): NotePlace => `workspace-${(/-([0-9a-f]{10})$/i.exec(dir)?.[1] ?? dir).toLowerCase()}`

export class MemoryService {
  private opts: MemoryServiceOptions
  /** Off until it is known what the person chose. */
  private settings: MemorySettings = { ...MEMORY_DEFAULTS, enabled: false, providers: {} }
  private readonly file: KeptFile
  /** Which notes could be shared once and are kept to this computer now (memory-tightened.ts). */
  private readonly tightenings: Tightenings
  private removeCommands: (() => void) | undefined
  private done = new Map<string, Done>()
  /** A destination we created but could not roll back, e.g. while both files were locked. */
  private pendingMoves = new Map<string, { source: string; before: string; written: string }>()
  private count = 0
  /** Changes to the notes, one after another, so that two never write over each other. */
  private queue: Promise<unknown> = Promise.resolve()
  /** What models kept in each conversation a moment ago (`argsSensitive`): kept in memory only. */
  private recent = new Map<string, { parts: string[]; at: number }[]>()

  constructor(opts: MemoryServiceOptions) {
    this.opts = opts
    this.tightenings = new Tightenings({
      file: path.join(opts.dir, 'tightened.json'),
      now: () => this.now(),
      unwritten: async () => {
        const now = await this.keptBackNow()
        return !now.whole || now.places.size > 0
      },
      places: () => this.keptBackNow(),
      ...(opts.tightenedMax === undefined ? {} : { max: opts.tightenedMax })
    })
    this.file = new KeptFile(path.join(opts.dir, 'settings.json'), {
      ...opts.kept,
      initial: () => firstSettings(opts.dir),
      take: (value, broken) => {
        // Nobody can tell whether it was on, nor for which services: so it is not.
        this.settings = { ...cleanMemorySettings(value), ...(broken ? { enabled: false } : {}) }
        this.syncCommands()
      },
      text: () => JSON.stringify(this.settings, null, 2),
      unread: (on) => {
        opts.kept?.unread?.(on)
        if (!on) this.opts.emit({ type: 'changed' })
      }
    })
  }

  get folder(): string {
    return this.opts.dir
  }

  /** The notes that were kept to this computer after turns may have read them; 'unknown' while that cannot be told. */
  tightened(): Promise<TightenedNotes | 'unknown'> {
    return this.tightenings.told()
  }

  /**
   * The notes that are kept to this computer now, everywhere and in the folder of every
   * workspace, by name, and whether each note could be read: one that cannot be may be such a one.
   * Asked where what is written down of the notes that were kept back does not tell enough
   * (memory-tightened.ts): where nothing is yet, as one of these may have been shared before, and
   * where it is not told where they are.
   */
  private async keptBackNow(): Promise<KeptBackNow> {
    const folders: [dir: string, scope: MemoryScope, place: NotePlace][] = [[this.globalDir(), 'global', 'global']]
    const root = path.join(this.opts.dir, 'workspaces')
    for (const dir of await this.listDir(root)) if (dir.isDirectory()) folders.push([path.join(root, dir.name), 'workspace', workspacePlace(dir.name)])
    const places = new Map<string, NotePlace[]>()
    let whole = true
    for (const [dir, scope, place] of folders) {
      const notes = await this.readNotes(dir, scope)
      if (notes.unread.length > 0) whole = false
      for (const entry of notes.entries) if (entry.localOnly) places.set(entry.id, [...(places.get(entry.id) ?? []), place])
    }
    return { places, whole }
  }

  private now(): number {
    return this.opts.now?.() ?? Date.now()
  }

  /**
   * Reads the settings, unless that has been done, and offers the commands, if the memory is on.
   * Called at start; everything else waits for it. Where they cannot be read, the memory is off
   * until they can be.
   */
  async init(): Promise<void> {
    await this.file.read()
  }

  /**
   * Whether the skill of that name that was found in that folder is one of the memory's own
   * commands (memory-commands/). One of the person's or of a plugin can have the same name and
   * is taken first then (skills.ts): told apart by where it is, as a plugin can call itself anything.
   */
  ownsCommand(name: string, dir: string): boolean {
    return isMemoryCommand(name) && this.opts.commandsDir !== undefined && path.dirname(path.resolve(dir)) === path.resolve(this.opts.commandsDir)
  }

  /** The commands go with the memory: offered while it is on, gone while it is off. */
  private syncCommands(): void {
    if (this.settings.enabled && !this.removeCommands && this.opts.commandsDir && this.opts.skills) {
      this.removeCommands = this.opts.skills.addRoot(this.opts.commandsDir, 'memory')
    } else if (!this.settings.enabled && this.removeCommands) {
      this.removeCommands()
      this.removeCommands = undefined
    }
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task)
    this.queue = result.catch(() => {})
    return result
  }

  // ───────────────────────── Files ─────────────────────────

  private globalDir(): string {
    return path.join(this.opts.dir, 'global')
  }

  private workspaceDir(folder: string): string {
    const key = folderKey(folder, this.opts.windows)
    const hash = createHash('sha256').update(key).digest('hex').slice(0, 10)
    return path.join(this.opts.dir, 'workspaces', `${safeName(folderName(folder))}-${hash}`)
  }

  /** Where a note is, as it is named where it is written down which notes were kept back (memory-tightened.ts). */
  private placeOf(entry: Pick<MemoryEntry, 'scope' | 'workspace'>): NotePlace {
    return entry.scope === 'global' ? 'global' : workspacePlace(path.basename(this.workspaceDir(entry.workspace ?? '')))
  }

  private fileOf(entry: Pick<MemoryEntry, 'id' | 'scope' | 'workspace'>): string {
    return path.join(entry.scope === 'global' ? this.globalDir() : this.workspaceDir(entry.workspace ?? ''), `${entry.id}.md`)
  }

  /** What lies in a folder. Nothing where there is none; rejects where it cannot be looked into, which is not the same. */
  private listDir(dir: string): Promise<Dirent[]> {
    return fs.readdir(dir, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err
      return []
    })
  }

  /** The notes in one folder. A file that is not a note is passed over. */
  private async readNotes(dir: string, scope: MemoryScope, workspace?: string): Promise<Notes> {
    const ids = (await this.listDir(dir)).flatMap((item) => (item.isDirectory() ? [] : (NOTE_FILE.exec(item.name)?.[1] ?? []))).sort()
    const unread: string[] = []
    const entries = await Promise.all(
      ids.map((id) =>
        this.readFile(path.join(dir, `${id}.md`), { id, scope, ...(workspace ? { workspace } : {}) }).catch(() => {
          unread.push(id)
          return null
        })
      )
    )
    return { entries: entries.filter((entry) => entry !== null), unread }
  }

  /** One note as its file holds it now; null when it is not there. Rejects where it cannot be read for now. */
  private readOne(entry: Pick<MemoryEntry, 'id' | 'scope' | 'workspace'>): Promise<MemoryEntry | null> {
    return this.readFile(this.fileOf(entry), { id: entry.id, scope: entry.scope, ...(entry.workspace ? { workspace: entry.workspace } : {}) })
  }

  private async readFile(file: string, note: Pick<MemoryEntry, 'id' | 'scope' | 'workspace'>): Promise<MemoryEntry | null> {
    const [found, stat] = await Promise.all([look(file, NOTE_WAIT_MS), fs.stat(file).catch(() => null)])
    if (found.kind === 'missing') return null
    if (found.kind === 'unread') throw new Error(noteHeldText())
    return readEntryFile(found.bytes.toString('utf8'), { ...note, ...(stat ? { modified: stat.mtimeMs } : {}) })
  }

  /** Every workspace that has a folder of notes, with the folder it is of. `unread` says that some of it cannot be read for now. */
  private async readWorkspaces(): Promise<{ workspaces: { folder: string; entries: MemoryEntry[] }[]; unread: boolean }> {
    const root = path.join(this.opts.dir, 'workspaces')
    const workspaces: { folder: string; entries: MemoryEntry[] }[] = []
    let unread = false
    for (const dir of await this.listDir(root)) {
      if (!dir.isDirectory()) continue
      const told = await lookAtJson(path.join(root, dir.name, 'workspace.json'), NOTE_WAIT_MS, 0)
      if (told.kind === 'unread') unread = true
      const folder = told.kind === 'read' && typeof told.value.folder === 'string' ? told.value.folder : ''
      if (!folder) continue
      const notes = await this.readNotes(path.join(root, dir.name), 'workspace', folder)
      if (notes.unread.length) unread = true
      if (notes.entries.length) workspaces.push({ folder, entries: notes.entries })
    }
    return { workspaces, unread }
  }

  /**
   * The notes a conversation in `workspace` may see: those that hold everywhere, and the
   * workspace's own. A global note still waiting for the person holds only where it was kept.
   */
  private async notesFor(workspace: string): Promise<Notes> {
    const [global, own] = await Promise.all([
      this.readNotes(this.globalDir(), 'global'),
      workspace ? this.readNotes(this.workspaceDir(workspace), 'workspace', workspace) : { entries: [], unread: [] }
    ])
    const listed = [...global.entries.filter((entry) => holdsIn(entry, workspace, this.opts.windows)), ...own.entries]
    const entries = listed.filter((entry) => {
      const pending = this.pendingMoves.get(this.fileOf(entry))
      return !pending || pending.written !== writeEntryFile(entry)
    })
    // Tools address notes by id. If two complete files claim one id, only the page can disambiguate by scope.
    const seen = new Set<string>()
    const unread = new Set([...global.unread, ...own.unread])
    for (const entry of entries) {
      if (seen.has(entry.id)) unread.add(entry.id)
      seen.add(entry.id)
    }
    return { entries: entries.filter((entry) => !unread.has(entry.id)), unread: [...unread] }
  }

  /** What models kept in a conversation a moment ago, each line and each details on its own. */
  private recentOf(session: string): string[] {
    const now = this.now()
    return (this.recent.get(session) ?? []).filter((note) => now - note.at < RECENT_MS).flatMap((note) => note.parts)
  }

  private keepRecent(session: string, text: string, details: string): void {
    const now = this.now()
    const kept = (this.recent.get(session) ?? []).filter((note) => now - note.at < RECENT_MS)
    this.recent.set(session, [...kept, { parts: details ? [text, details] : [text], at: now }].slice(-RECENT_NOTES))
  }

  private async write(entry: MemoryEntry, createOnly = false, audience: keyof typeof NOTE_MOVE_ERRORS = 'page'): Promise<void> {
    if (entry.scope === 'workspace') {
      const told = path.join(this.workspaceDir(entry.workspace ?? ''), 'workspace.json')
      const found = await lookAtJson(told, NOTE_WAIT_MS)
      // One that cannot be read for now is there. A broken one held this and nothing else.
      if (found.kind === 'missing' || found.kind === 'broken') await writeJson(told, { folder: entry.workspace })
    }
    try {
      await writeTextFile(this.fileOf(entry), writeEntryFile(entry), createOnly)
    } catch (err) {
      if (createOnly && (err as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(NOTE_MOVE_ERRORS[audience].occupied)
      throw err
    }
  }

  private async unlink(entry: Pick<MemoryEntry, 'id' | 'scope' | 'workspace'>): Promise<void> {
    await fs.rm(this.fileOf(entry), { force: true })
  }

  private async revision(entry: MemoryEntry): Promise<string | null> {
    const current = await this.readOne(entry)
    return current ? writeEntryFile(current) : null
  }

  /**
   * Puts a note in the place of what it was. Where it could be shared and is kept to this computer
   * from now on, that is written down first (memory-tightened.ts): turns that read it while it
   * could be shared count by that. Where it cannot be written down, the note stays as it is. Where
   * it is written down and the note cannot be changed after all, it stays written down: nobody can
   * tell then how far the change got. The turns that read the note count for longer than they may
   * have to then, until the note is let be shared again.
   */
  private async replace(before: MemoryEntry, after: MemoryEntry, audience: keyof typeof NOTE_MOVE_ERRORS = 'page'): Promise<void> {
    const [from, to] = [this.placeOf(before), this.placeOf(after)]
    if (!before.localOnly && after.localOnly === true) {
      await this.tightenings.note(after.id, to).catch((err: unknown) => {
        console.error('[memory] a note was not made private, as that could not be written down:', err instanceof Error ? err.message : err)
        throw new Error(audience === 'model' ? NOT_KEPT_BACK : noteNotKeptBackText())
      })
    } else if (before.localOnly) await this.tightenings.settle()
    await this.replaceNow(before, after, audience)
    if (!before.localOnly) return
    // Shared again: nothing of it has to be kept back any more. Another note of its name, in another workspace, is as it was.
    if (!after.localOnly) await this.tightenings.lift(after.id, from)
    // Kept to this computer as before, but with other notes now: what was written down of it goes along.
    else if (from !== to) await this.tightenings.move(after.id, from, to)
  }

  private async replaceNow(before: MemoryEntry, after: MemoryEntry, audience: keyof typeof NOTE_MOVE_ERRORS): Promise<void> {
    const source = this.fileOf(before)
    const target = this.fileOf(after)
    if (folderKey(source, this.opts.windows) === folderKey(target, this.opts.windows)) return this.write(after)

    const original = writeEntryFile(before)
    const written = writeEntryFile(after)
    const pending = this.pendingMoves.get(target)
    const ours = pending?.source === source && pending.before === original && (await this.revision(after)) === pending.written
    await this.write(after, !ours, audience)
    try {
      if ((await this.revision(before)) !== original) throw new Error(NOTE_MOVE_ERRORS[audience].changed)
      await this.unlink(before)
    } catch (err) {
      // Only remove our new copy if the source is still readable. Keep the identity for a retry if both files are held.
      this.pendingMoves.set(target, { source, before: original, written })
      if (await this.revision(before).catch(() => null)) {
        if ((await this.revision(after).catch(() => null)) === written) {
          await this.unlink(after)
          this.pendingMoves.delete(target)
        }
      }
      throw err
    }
    this.pendingMoves.delete(target)
  }

  private remember(done: Done): string {
    const id = `c${++this.count}-${this.now().toString(36)}`
    this.done.set(id, done)
    while (this.done.size > KEEP_DONE) this.done.delete(this.done.keys().next().value!)
    return id
  }

  // ───────────────────────── A turn ─────────────────────────

  private snapshotFile(session: string): string | null {
    return SESSION_ID.test(session) ? path.join(this.opts.dir, 'snapshots', `${session}.json`) : null
  }

  /** What a service may do with the memory, as the person set it. */
  modeOf(providerId: string): ProviderMemoryMode {
    return this.settings.enabled ? serviceMemoryMode(this.settings, providerId) : 'off'
  }

  historySetting(providerId: string): MemoryHistorySetting {
    if (!this.file.isRead) return 'unknown'
    return serviceMemoryMode(this.settings, providerId) === 'off' ? 'off' : 'allowed'
  }

  /** History follows the settings we could read, even if preparing the notes themselves failed. */
  async forRequest(
    turn: MemoryTurn, base: TurnTools, plain = false
  ): Promise<{ tools: TurnTools; prompt?: string; memoryHistory: MemoryHistorySetting; memoryTightened: TightenedNotes | 'unknown' }> {
    // Whatever becomes of the notes for this turn: earlier turns read theirs, and count by this.
    const memoryTightened = await this.tightened()
    try {
      if (plain) await this.init()
      else {
        const prepared = await this.forTurn(turn, base)
        return { ...prepared, memoryHistory: this.historySetting(turn.provider.id), memoryTightened }
      }
    } catch (err) {
      console.error('[memory] left out of this request:', err instanceof Error ? err.message : err)
      if (plain) return { tools: base, memoryHistory: 'unknown', memoryTightened }
    }
    return { tools: base, memoryHistory: this.historySetting(turn.provider.id), memoryTightened }
  }

  /**
   * What a turn adds to the instructions, and the tools it gives the model with the memory's put
   * in. Takes in what changed of the notes since the conversation began, as far as that counts in
   * it now (`refreshSnapshot`), and keeps that with the conversation.
   */
  async forTurn(turn: MemoryTurn, base: TurnTools): Promise<{ prompt?: string; tools: TurnTools }> {
    await this.init()
    const mode = this.modeOf(turn.provider.id)
    if (mode === 'off') return { tools: base }
    const file = this.snapshotFile(turn.session)
    const found = file ? await lookAtJson(file, NOTE_WAIT_MS, 0) : undefined
    const kept = found?.kind === 'read' && Array.isArray(found.value.entries) ? (found.value as unknown as MemorySnapshot) : null
    const { entries: notes, unread } = await this.notesFor(turn.workspace)
    const { snapshot, changed } = refreshSnapshot(kept, notes, this.now(), unread)
    // Where what the conversation saw cannot be read for now, this turn sees the notes as they are, and that is not kept.
    if (changed && file && found?.kind !== 'unread') await writeJson(file, snapshot)
    // A note that cannot be read for now is left out of this turn, and stays with the conversation:
    // the person may have changed it since, so that this service is not to see it any more.
    const shown = snapshot.entries.filter((entry) => !unread.includes(entry.id))
    const prompt = memoryPrompt(shown, { mode, local: turn.provider.local, limit: listLimit(this.settings.budget, turn.window, turn.provider.local) })
    if (prompt.listed.length) {
      const local = shown.some((entry) => entry.localOnly && prompt.listed.includes(entry.id))
      turn.onMemoryRead?.(local ? 'local' : 'shared', prompt.listed)
    }
    // The notes the person wrote or changed on the page: theirs, which a model asks before it changes
    // or removes. One that cannot be read now may be theirs, and may be there to change in a moment.
    // A memory command authorizes the version present when the person sent it. The one that only
    // looks does not: the person asked for nothing to be changed, so the model is given nothing to
    // change a note with, whatever a file, a page or a note it reads meanwhile tells it to do.
    const looks = turn.command === 'memory'
    const requested = turn.command && !looks ? new Map(notes.map((entry) => [entry.id, entry])) : undefined
    return { ...(prompt.text ? { prompt: prompt.text } : {}), tools: this.toolsFor({ ...turn, requested }, looks ? 'ro' : mode, base) }
  }

  /** Forgets what was kept of a conversation that was deleted. */
  async dropSession(session: string): Promise<void> {
    const file = this.snapshotFile(session)
    if (file) await fs.rm(file, { force: true })
  }

  /**
   * The tools of a turn: those the app has, and the memory's. A model that may only read the notes
   * gets recall alone. The memory's tools never ask, whatever the conversation is set to: keeping a
   * note is no change to the workspace, and the person sees each one and can undo it. Two things
   * are asked about first: sensitive content, and edits to notes the person wrote or changed.
   * An edit is checked inside the write queue against the version shown in its dialog.
   */
  private toolsFor(turn: ModelTurn, mode: 'rw' | 'ro', base: TurnTools): TurnTools {
    const own = new ToolRegistry()
    for (const spec of this.toolSpecs(turn, mode)) own.register(spec, 'builtin')
    const ours = new Set(own.list().map((tool) => tool.name))
    return {
      // A tool of another's with one of these names gives way to the memory's in this turn.
      specs: () => [...base.specs().filter((tool) => !ours.has(tool.name)), ...own.specs()],
      needsPermission: (name) => (ours.has(name) ? false : base.needsPermission(name)),
      permissionKey: (name) => (ours.has(name) ? own.permissionKey(name) : (base.permissionKey?.(name) ?? name)),
      execute: (name, rawArgs, ctx) => (ours.has(name) ? own.execute(name, rawArgs, ctx) : base.execute(name, rawArgs, ctx)),
      list: () => [...(base.list?.() ?? []).filter((tool) => !ours.has(tool.name)), ...own.list()],
      accessOf: (name) => (ours.has(name) ? 'read' : (base.accessOf?.(name) ?? (base.needsPermission(name) ? 'other' : 'read'))),
      accessFor: async (name, rawArgs, folder) =>
        ours.has(name) ? 'read' : ((await base.accessFor?.(name, rawArgs, folder)) ?? base.accessOf?.(name) ?? (base.needsPermission(name) ? 'other' : 'read')),
      // The memory's own tools write through no connector: what is asked of those of the others is handed on.
      refusalOf: (name, rawArgs) => (ours.has(name) ? null : (base.refusalOf?.(name, rawArgs) ?? null)),
      writesOf: (name) => (ours.has(name) ? undefined : base.writesOf?.(name)),
      lookOf: async (name, rawArgs, signal) => (ours.has(name) ? null : ((await base.lookOf?.(name, rawArgs, signal)) ?? null)),
      mustAsk: (name, rawArgs) => {
        if (!ours.has(name)) return base.mustAsk?.(name, rawArgs) ?? false
        if (name !== 'remember') return false
        let args: Record<string, unknown>
        try {
          const parsed: unknown = JSON.parse(rawArgs || '{}')
          args = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
        } catch {
          return false
        }
        // What looks sensitive, also where a key was cut in two between this note and one kept a moment ago.
        // Edits are asked about with the current note by changeFromModel.
        return !memoryIdOf(args.replaces) && argsSensitive(args, this.recentOf(turn.session))
      }
    }
  }

  private toolSpecs(turn: ModelTurn, mode: 'rw' | 'ro'): ToolSpec[] {
    const recall: ToolSpec = {
      name: 'recall',
      description: 'Read the details of a note, or search the notes, those the list had no room for as well. Give the name of a note, or a query.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'The name of a note as listed, such as k3f9' },
          query: { type: 'string', description: 'Words to look for in the notes' }
        }
      },
      needsPermission: false,
      run: (args) => this.recall(turn, args)
    }
    if (mode === 'ro') return [recall]
    const remember: ToolSpec = {
      name: 'remember',
      description: `Save a note for later conversations, or update one with replaces. One fact per note, in the user's language, at most ${TEXT_MAX} characters; the why and the how go in details. The user sees every note you save and can undo it. Never save secrets such as keys or passwords.`,
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The fact, on one line' },
          kind: { type: 'string', enum: ['user', 'feedback', 'project', 'reference'] },
          scope: {
            type: 'string',
            enum: ['global', 'workspace'],
            description: 'Where it holds: global (every conversation) or workspace (this workspace). By default user and feedback are global, project and reference workspace.'
          },
          details: { type: 'string', description: 'Optional: why it holds and how to apply it' },
          replaces: { type: 'string', description: 'The name of the note this one updates' }
        },
        required: ['text', 'kind']
      },
      needsPermission: false,
      run: (args, ctx) => this.saveFromModel(turn, args, ctx)
    }
    const forget: ToolSpec = {
      name: 'forget',
      description: 'Remove a note that turned out wrong, or that the user asked you to drop.',
      parameters: { type: 'object', properties: { name: { type: 'string', description: 'The name of the note as listed, such as k3f9' } }, required: ['name'] },
      needsPermission: false,
      run: (args, ctx) => this.forgetFromModel(turn, args, ctx)
    }
    return [remember, forget, recall]
  }

  /** Who is writing, as the note keeps it. */
  private sourceOf(turn: MemoryTurn): MemorySource {
    return {
      conversation: turn.session,
      provider: turn.provider.id,
      ...(turn.provider.name ? { providerName: turn.provider.name } : {}),
      model: turn.model,
      ...(turn.provider.local ? { local: true } : {})
    }
  }

  /** The notes a model of this turn may see: a service elsewhere does not see what was kept for models of one's own. */
  private async visibleTo(turn: MemoryTurn): Promise<Notes> {
    const { entries, unread } = await this.notesFor(turn.workspace)
    return { entries: entries.filter((entry) => turn.provider.local || !entry.localOnly), unread }
  }

  private tell(turn: MemoryTurn, changeId: string, action: MemoryChange['action'], entry: MemoryEntry): void {
    const shown = { id: entry.id, scope: entry.scope, ...(entry.workspace ? { workspace: entry.workspace } : {}), kind: entry.kind, text: entry.text, ...(entry.pending ? { pending: true } : {}) }
    this.opts.emit({ type: 'notice', sessionId: turn.session, change: { id: changeId, action, entry: shown } })
    this.opts.emit({ type: 'changed' })
  }

  /** Wait for the person outside the queue so they can keep editing. Re-read under the same lock as the mutation. */
  private async changeFromModel(turn: ModelTurn, id: string, ctx: CallContext, sensitive: boolean, change: (before: MemoryEntry) => Promise<string>): Promise<string> {
    let approved: MemoryEntry | undefined
    for (;;) {
      const result = await this.serial(async () => {
        if (ctx.signal.aborted) return 'Cancelled by user'
        const { entries, unread } = await this.visibleTo(turn)
        const current = entries.find((entry) => entry.id === id)
        if (!current) throw unread.includes(id) ? cannotRead(id) : new Error(`There is no note named ${id || '(none given)'}.`)
        const personal = current.byUser !== undefined || current.source?.user
        const needsReview = personal && !isDeepStrictEqual(current, turn.requested?.get(id))
        if ((approved || sensitive || needsReview) && !isDeepStrictEqual(current, approved)) return current
        if (ctx.signal.aborted) return 'Cancelled by user'
        return change(current)
      })
      if (typeof result === 'string') return result
      if (!(await ctx.confirmMemory?.(result, sensitive))) return ctx.signal.aborted ? 'Cancelled by user' : 'The user denied this tool call.'
      approved = result
    }
  }

  private saveFromModel(turn: ModelTurn, args: Record<string, unknown>, ctx: CallContext): Promise<string> {
    const save = async (before?: MemoryEntry): Promise<string> => {
      const text = cleanText(str(args, 'text'))
      if (!text) throw new Error('The note is empty.')
      if (text.length > TEXT_MAX) throw new Error(`The note is ${text.length} characters long. Keep it to one fact of at most ${TEXT_MAX} characters, and put the rest in details.`)
      const details = str(args, 'details').trim()
      if (details.length > DETAILS_MAX) throw new Error(`The details are ${details.length} characters long; at most ${DETAILS_MAX} fit.`)
      const kind = args.kind as MemoryKind
      if (!isMemoryKind(kind)) throw new Error('kind has to be one of user, feedback, project, reference.')
      const scope: MemoryScope = args.scope === 'global' || args.scope === 'workspace' ? args.scope : defaultScope(kind)
      if (scope === 'workspace' && !turn.workspace) throw new Error('This conversation has no workspace; save the note with scope global.')
      const now = this.now()
      // A global note a model keeps or changes holds where it was kept until the person lets it
      // hold everywhere: a file or a page it read may have asked for it. Kept at the person's
      // own asking, with the command that keeps a note or the one that changes one, it holds
      // everywhere at once. Not with the command that removes notes: nothing was to be kept then.
      const asked = turn.command === 'memory-add' || turn.command === 'memory-edit'
      const waits = scope === 'global' && !asked ? { pending: true, origin: turn.workspace } : {}
      const where = (entry: { pending?: boolean }): string => (entry.pending ? 'global once the user confirms it; until then only in this workspace' : scope)
      if (before) {
        const after: MemoryEntry = {
          id: before.id,
          scope,
          ...(scope === 'workspace' ? { workspace: turn.workspace } : {}),
          kind,
          text,
          ...(details ? { details } : {}),
          // What a model of one's own wrote into a note may be what it was kept from the others for.
          ...(before.localOnly || turn.provider.local ? { localOnly: true } : {}),
          created: before.created,
          updated: now,
          ...(before.byUser ? { byUser: before.byUser } : {}),
          source: this.sourceOf(turn),
          ...waits
        }
        await this.replace(before, after, 'model')
        this.keepRecent(turn.session, text, details)
        this.tell(turn, this.remember({ action: 'updated', before, after }), 'updated', after)
        return `Updated note #${after.id} (${where(after)}, ${kind}).`
      }
      const { entries: visible } = await this.visibleTo(turn)
      const same = visible.find((entry) => entry.scope === scope && entry.text === text)
      if (same) return `This is already note #${same.id}; nothing was changed.`
      const entry: MemoryEntry = {
        // Taken among all global notes, those waiting elsewhere as well, so that no two share a name.
        id: newMemoryId(await this.takenIds(turn.workspace)),
        scope,
        ...(scope === 'workspace' ? { workspace: turn.workspace } : {}),
        kind,
        text,
        ...(details ? { details } : {}),
        ...(turn.provider.local ? { localOnly: true } : {}),
        created: now,
        updated: now,
        source: this.sourceOf(turn),
        ...waits
      }
      await this.write(entry)
      this.keepRecent(turn.session, text, details)
      this.tell(turn, this.remember({ action: 'saved', after: entry }), 'saved', entry)
      return `Saved as note #${entry.id} (${where(entry)}, ${kind}). It is listed from the next conversation on.`
    }
    const replaces = memoryIdOf(args.replaces)
    return replaces ? this.changeFromModel(turn, replaces, ctx, argsSensitive(args, this.recentOf(turn.session)), save) : this.serial(() => save())
  }

  /** The names that notes of a workspace, and global ones, have: those that cannot be read for now among them, which would be written over otherwise. */
  private async takenIds(workspace: string): Promise<Set<string>> {
    const [global, own] = await Promise.all([this.readNotes(this.globalDir(), 'global'), this.notesFor(workspace)])
    return new Set([global, own].flatMap(({ entries, unread }) => [...entries.map((entry) => entry.id), ...unread]))
  }

  private forgetFromModel(turn: ModelTurn, args: Record<string, unknown>, ctx: CallContext): Promise<string> {
    const id = memoryIdOf(args.name)
    return this.changeFromModel(turn, id, ctx, false, async (before) => {
      await this.unlink(before)
      this.tell(turn, this.remember({ action: 'deleted', before }), 'deleted', before)
      return `Removed note #${id}.`
    })
  }

  private async recall(turn: MemoryTurn, args: Record<string, unknown>): Promise<string> {
    const { entries: visible, unread } = await this.visibleTo(turn)
    const id = memoryIdOf(args.name)
    const describe = (entry: MemoryEntry): string => {
      turn.onMemoryRead?.(entry.localOnly ? 'local' : 'shared', [entry.id])
      return [
        `#${entry.id} [${entry.kind}] (${entry.scope === 'global' ? 'holds everywhere' : 'this workspace'}), saved ${dayOf(entry.created)}${entry.updated !== entry.created ? `, changed ${dayOf(entry.updated)}` : ''}`,
        entry.text,
        ...(entry.details ? ['', entry.details] : [])
      ].join('\n')
    }
    if (id) {
      const entry = visible.find((note) => note.id === id)
      if (!entry) throw unread.includes(id) ? cannotRead(id) : new Error(`There is no note named ${id}.`)
      return describe(entry)
    }
    const words = str(args, 'query').toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) throw new Error('Give the name of a note, or a query.')
    const found = visible.filter((entry) => words.every((word) => `${entry.text}\n${entry.details ?? ''}`.toLowerCase().includes(word))).slice(0, 20)
    return found.length ? found.map(describe).join('\n\n') : 'No note matches.'
  }

  // ───────────────────────── The page ─────────────────────────

  async state(): Promise<MemoryState> {
    await this.init()
    const { enabled, budget, providers } = this.settings
    return { enabled, budget, providers: { ...providers }, ...(this.settings.defaultProviderOff ? { defaultProviderOff: true } : {}), folder: this.opts.dir, ...(this.file.isRead ? {} : { unread: true }) }
  }

  /**
   * Changes the settings, one change after another. Not before it is known what they are: the rest
   * of them would be lost. A change counts once it is written down.
   */
  private change(make: (now: MemorySettings) => MemorySettings): Promise<MemoryState> {
    return this.serial(async () => {
      if (!(await this.file.read())) throw new Error(notSaved('memory'))
      const next = make(this.settings)
      await this.file.write(JSON.stringify(next, null, 2)).catch((err: unknown) => {
        throw isHeld(err) ? new Error(notSaved('memory')) : err
      })
      this.settings = next
      this.syncCommands()
      this.opts.emit({ type: 'changed' })
      return this.state()
    })
  }

  async setEnabled(on: boolean): Promise<MemoryState> {
    return this.change((now) => ({ ...now, enabled: on }))
  }

  async setBudget(tokens: number): Promise<MemoryState> {
    return this.change((now) => cleanMemorySettings({ ...now, budget: tokens }))
  }

  async setProviderMode(providerId: string, mode: unknown): Promise<MemoryState> {
    if (!providerId || !isProviderMode(mode)) throw new Error(ui('This is not one of the ways a service can use the memory.'))
    return this.change((now) => {
      const providers = { ...now.providers }
      if (mode === (now.defaultProviderOff ? 'off' : 'rw')) delete providers[providerId]
      else providers[providerId] = mode
      return { ...now, providers }
    })
  }

  /**
   * Every note, those of each workspace with it, and for the workspace and model asked about,
   * which notes a new conversation would be shown and what that weighs.
   */
  async list(workspace: string, use: MemoryUseOf | null): Promise<MemoryListing> {
    await this.init()
    const [{ entries: global, unread }, { workspaces, unread: unreadOwn }, known] = await Promise.all([
      this.readNotes(this.globalDir(), 'global'),
      this.readWorkspaces(),
      this.opts.workspaces?.().catch(() => null) ?? null
    ])
    const keys = known ? new Set(known.map((folder) => folderKey(folder, this.opts.windows))) : null
    const sortNew = (entries: MemoryEntry[]): MemoryEntry[] => [...entries].sort((a, b) => b.updated - a.updated)
    const listing: MemoryListing = {
      global: sortNew(global),
      workspaces: workspaces.map(({ folder, entries }) => ({ folder, present: keys ? keys.has(folderKey(folder, this.opts.windows)) : true, entries: sortNew(entries) })),
      ...(unread.length > 0 || unreadOwn ? { unread: true } : {})
    }
    if (use) {
      const mode = this.modeOf(use.provider.id)
      const own = workspace ? (workspaces.find((w) => folderKey(w.folder, this.opts.windows) === folderKey(workspace, this.opts.windows))?.entries ?? []) : []
      const limit = listLimit(this.settings.budget, use.window, use.provider.local)
      const holding = global.filter((entry) => holdsIn(entry, workspace, this.opts.windows))
      const prompt = mode === 'off' ? null : memoryPrompt([...holding, ...own].map(toSnapshotEntry), { mode, local: use.provider.local, limit })
      const told: MemoryUse = {
        provider: use.provider,
        ...(use.window ? { window: use.window } : {}),
        mode,
        listed: prompt?.listed ?? [],
        left: prompt?.left ?? 0,
        tokens: prompt?.tokens ?? 0,
        limit
      }
      listing.use = told
    }
    return listing
  }

  /** The note the page names, among those of a folder. */
  private named({ entries, unread }: Notes, id: unknown): MemoryEntry {
    const note = entries.find((entry) => entry.id === id)
    if (!note) throw new Error(unread.some((one) => one === id) ? noteHeldText() : ui('This note is no longer there.'))
    return note
  }

  /** A note the person wrote or changed on the page. */
  save(raw: unknown): Promise<MemoryEntry> {
    return this.serial(async () => {
      if (!(await this.file.read())) throw new Error(notSaved('memory'))
      const input = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<MemoryInput>
      const text = cleanText(typeof input.text === 'string' ? input.text : '')
      if (!text) throw new Error(ui('A note needs a line.'))
      if (text.length > TEXT_MAX) throw new Error(ui("A note's line can be at most {0} characters.", TEXT_MAX))
      const details = typeof input.details === 'string' ? input.details.trim() : ''
      if (details.length > DETAILS_MAX) throw new Error(ui('The details can be at most {0} characters.', DETAILS_MAX))
      if (!isMemoryKind(input.kind)) throw new Error(ui('This is not one of the kinds of notes.'))
      const scope: MemoryScope = input.scope === 'workspace' ? 'workspace' : 'global'
      const workspace = typeof input.workspace === 'string' ? input.workspace : ''
      if (scope === 'workspace' && !workspace) throw new Error(ui('A note of a workspace needs its folder.'))
      const now = this.now()
      const placed = { scope, ...(scope === 'workspace' ? { workspace } : {}) }
      if (typeof input.id === 'string' && input.id) {
        const from = input.from && (input.from.scope === 'global' || input.from.scope === 'workspace') ? input.from : placed
        const where = from.scope === 'global' ? this.globalDir() : this.workspaceDir(from.workspace ?? '')
        const before = this.named(await this.readNotes(where, from.scope, from.workspace), input.id)
        const after: MemoryEntry = {
          ...before,
          ...placed,
          kind: input.kind,
          text,
          updated: now,
          byUser: now
        }
        if (scope === 'global') delete after.workspace
        // The person has seen the note as they saved it: a global one holds everywhere from then on.
        delete after.pending
        delete after.origin
        if (details) after.details = details
        else delete after.details
        if (input.localOnly === true) after.localOnly = true
        else delete after.localOnly
        await this.replace(before, after)
        this.remember({ action: 'updated', before, after })
        this.opts.emit({ type: 'changed' })
        return after
      }
      const entry: MemoryEntry = {
        id: newMemoryId(await this.takenIds(workspace)),
        ...placed,
        kind: input.kind,
        text,
        ...(details ? { details } : {}),
        ...(input.localOnly === true ? { localOnly: true } : {}),
        created: now,
        updated: now,
        byUser: now,
        source: { user: true }
      }
      await this.write(entry)
      this.opts.emit({ type: 'changed' })
      return entry
    })
  }

  /**
   * Lets a global note that waits for the person hold in every workspace (`MemoryEntry.pending`),
   * from the next turn of each conversation on. Resolves with the note as it is then.
   */
  confirm(raw: unknown): Promise<MemoryEntry> {
    return this.serial(async () => {
      const id = memoryIdOf(raw)
      const before = id ? await this.readOne({ id, scope: 'global' }) : null
      if (!before) throw new Error(ui('This note is no longer there.'))
      if (!before.pending) return before
      const after: MemoryEntry = { ...before, byUser: this.now() }
      delete after.pending
      delete after.origin
      await this.write(after)
      this.remember({ action: 'updated', before, after })
      this.opts.emit({ type: 'changed' })
      return after
    })
  }

  /** A note the person deleted on the page. Resolves with the id of the change, for undoing it. */
  remove(raw: unknown): Promise<string> {
    return this.serial(async () => {
      const ref = (typeof raw === 'object' && raw !== null ? raw : {}) as { id?: unknown; scope?: unknown; workspace?: unknown }
      const scope: MemoryScope = ref.scope === 'workspace' ? 'workspace' : 'global'
      const workspace = typeof ref.workspace === 'string' ? ref.workspace : undefined
      const where = scope === 'global' ? this.globalDir() : this.workspaceDir(workspace ?? '')
      const before = this.named(await this.readNotes(where, scope, workspace), ref.id)
      await this.unlink(before)
      const id = this.remember({ action: 'deleted', before })
      this.opts.emit({ type: 'changed' })
      return id
    })
  }

  /**
   * Undoes a change, by the model or on the page: a note that was saved goes, one that was changed
   * is as it was, one that was deleted is back. Counts as the person's doing: conversations under
   * way take it in at their next turn. Resolves with whether there was anything to undo.
   */
  undo(changeId: string): Promise<boolean> {
    return this.serial(async () => {
      const done = this.done.get(changeId)
      if (!done) return false
      // Only a note that is still as the change left it is put back. A later change to it would
      // otherwise be lost with it, or an earlier version come back after the note was taken away:
      // undoing a note's keeping before its later change would leave its first version there.
      let current: MemoryEntry | undefined
      if (done.after) {
        const now = await this.readOne(done.after)
        if (!now) return false
        // Confirmation and undo can change these fields without editing the note's contents or update time.
        const { byUser, pending, origin } = done.after
        const comparable = { ...now, byUser, pending, origin }
        if (writeEntryFile(comparable) !== writeEntryFile(done.after)) return false
        current = now
      } else if (done.before && (await this.readOne(done.before))) {
        // A deletion is undone while no note of that name has come in its place.
        return false
      }
      if (done.before) {
        const restored = { ...done.before, byUser: this.now() }
        if (current) await this.replace(current, restored)
        else await this.write(restored, true)
      } else if (done.after) {
        await this.unlink(done.after)
      }
      this.done.delete(changeId)
      this.opts.emit({ type: 'changed' })
      return true
    })
  }
}

/** What the main process's IPC needs of `ipcMain`. */
interface Handles {
  handle(channel: string, listener: (event: unknown, ...args: any[]) => unknown): void
}

/** The page's way to the memory (window.memory). */
export function registerMemoryIpc(ipc: Handles, memory: MemoryService, deps: { use(): Promise<MemoryUseOf | null>; openFolder(dir: string): Promise<void> }): void {
  ipc.handle('memory:state', () => memory.state())
  ipc.handle('memory:list', async (_e, workspace: unknown) => memory.list(typeof workspace === 'string' ? workspace : '', await deps.use().catch(() => null)))
  ipc.handle('memory:save', (_e, input: unknown) => memory.save(input))
  ipc.handle('memory:remove', (_e, ref: unknown) => memory.remove(ref))
  ipc.handle('memory:undo', (_e, id: unknown) => memory.undo(String(id ?? '')))
  ipc.handle('memory:confirm', (_e, id: unknown) => memory.confirm(id))
  ipc.handle('memory:setEnabled', (_e, on: unknown) => memory.setEnabled(on === true))
  ipc.handle('memory:setBudget', (_e, tokens: unknown) => memory.setBudget(Number(tokens)))
  ipc.handle('memory:setProviderMode', (_e, providerId: unknown, mode: unknown) => memory.setProviderMode(String(providerId ?? ''), mode))
  ipc.handle('memory:openFolder', async () => {
    await fs.mkdir(memory.folder, { recursive: true })
    await deps.openFolder(memory.folder)
  })
}
