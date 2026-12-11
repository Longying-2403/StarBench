// Finds plugins on disk and starts or stops them on the kernel.
//
// A plugin is a folder under the plugins directory with a package.json and an
// ES module exporting `apply(ctx, config)` and optionally `inject`. It may also
// ship a `skills/` folder, and a `ui/` folder with an interface that the page
// loads (shared/plugin-ui.ts); it may consist of either of those and nothing
// else. Plugins run inside the main process with its full privileges, so each
// one stays off until the user enables it.

import type { Context, Fiber } from 'cordis'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { notSaved } from '../shared/own-files.ts'
import { PLUGIN_UI_ENTRY, PLUGIN_UI_STYLE } from '../shared/plugin-ui.ts'
import type { PluginInfo } from '../shared/types.ts'
import { ui } from '../shared/ui-text.ts'
import { InterfaceError, forModel } from './interface-language.ts'
import { KeptFile, isHeld, peekJson } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'
import { cutOff, supersede } from './kernel.ts'
import type { SkillStore } from './skills.ts'
import type { ToolRegistry } from './tools.ts'
import { asPlugin, wordsOf, writeDown } from './uncaught.ts'
import type { Uncaught } from './uncaught.ts'

/**
 * How long one plugin is waited for at most, in milliseconds. Plugins are switched one at a time,
 * and applied one after another as the app starts: whatever one of them waits for must not keep
 * the others waiting.
 */
const WAITS = {
  /** For its entry file to load, with all it imports. A plugin that takes longer is not started. */
  load: 10_000,
  /** For it to start, before it is reported as still waiting. */
  start: 2000,
  /** For it to stop. A plugin that takes longer goes on with that by itself. */
  stop: 5000
}
// Values of cordis' FiberState, which is a const enum and so cannot be imported.
const FIBER_LOADING = 1
const FIBER_ACTIVE = 2
const FIBER_FAILED = 3

interface Manifest {
  name?: unknown
  version?: unknown
  description?: unknown
  main?: unknown
}

interface StoredState {
  enabled?: boolean
  /** Passed to the plugin as the second argument of `apply`. */
  config?: unknown
}

interface PluginModule {
  inject?: unknown
  apply(ctx: Context, config: unknown): unknown
}

interface Running {
  /** It has code for the main process, an entry file, and not only skills or an interface. */
  code: boolean
  /** Absent where it has no such code, and until that is loaded. */
  fiber?: Fiber
  inject: string[]
  /** Why its latest start failed. */
  error?: string
  /** Nobody waits for its start any more. From now on, the page is told when one is over (`changed`). */
  unattended?: boolean
  removeSkills?: () => void
  /** It has an interface for the page to load: a `ui/index.js`. */
  ui: boolean
  /** Its interface comes with a style sheet: a `ui/index.css`. */
  uiStyle: boolean
  /** Which start this is, counted over all plugins since the app started. */
  run: number
  /** Where it was started from: the folder it was in at that moment. */
  folder: string
}

/** A plugin as it is found on disk. */
interface Found {
  folder: string
  builtin: boolean
}

/** The most a plugin's config may come to once it is written out. It is read whole at every start and kept in one file with the others. */
const MAX_CONFIG_BYTES = 64 * 1024

export interface PluginManagerOptions {
  root: Context
  tools: ToolRegistry
  /** When given, an enabled plugin's `skills/` folder is added to it. */
  skills?: Pick<SkillStore, 'addRoot' | 'list'>
  /** Folder holding one sub-folder per plugin: the person's own, which the settings page opens. */
  dir: string
  /**
   * A second folder of the same kind, with the plugins that come with the app. They are found
   * and switched on and off like the others, and say that they are built in. A plugin of the
   * person's own with the same folder name takes the place of the built-in one, so that a copy
   * of it can be changed and tried.
   */
  builtinDir?: string
  /**
   * JSON file remembering which plugins are enabled and their config. While it cannot be read, no
   * plugin is started, and nothing is saved. Where it is broken, all of them are off.
   */
  stateFile: string
  /** What of that file there is to tell. */
  kept?: KeptFileTold
  /** When given, it is told which plugins are started and stopped, and what it knows of their failures is listed with them. */
  uncaught?: Pick<Uncaught, 'started' | 'stopped' | 'failureOf'>
  /** Called when what is listed changed without a switch: a plugin that nobody waited for any more has started, has failed to, or has stopped. */
  changed?: () => void
  /** Other times to wait than the usual ones, for tests. */
  waits?: Partial<typeof WAITS>
  /**
   * Plugins are found and listed, and none is started: the app was started without them, as the
   * way out when one of them keeps it from being usable. The switches can still be changed, and
   * count from the next ordinary start.
   */
  held?: boolean
}

/** What a failure says: its own words, or what can be said of it where it has none, as when no address of a host answers. */
function describe(err: unknown): string {
  try {
    const words: unknown = err instanceof Error ? err.message : String(err)
    if (typeof words === 'string' && words.trim()) return words
  } catch {
    // Something that throws when it is looked at.
  }
  return wordsOf(err)
}

/** App-authored load failures can be displayed again after switching language. Keep only the text of a plugin's own errors. */
function loadFailure(err: unknown): string | InterfaceError {
  try {
    if (err instanceof InterfaceError) return err
  } catch {
    // An error supplied by a plugin can throw even when its prototype is inspected.
  }
  return describe(err)
}

/** Accepts `export function apply`, a default-exported function, or a default-exported object. */
function resolveModule(mod: Record<string, unknown>): PluginModule {
  const candidates = [mod, mod.default]
  for (const candidate of candidates) {
    if (typeof candidate === 'function') {
      return { inject: (candidate as { inject?: unknown }).inject, apply: candidate as PluginModule['apply'] }
    }
    if (candidate && typeof (candidate as PluginModule).apply === 'function') return candidate as PluginModule
  }
  throw new InterfaceError(() => ui('The plugin module must export an apply(ctx, config) function'))
}

function injectNames(inject: unknown): string[] {
  if (Array.isArray(inject)) return inject.filter((n): n is string => typeof n === 'string')
  if (inject && typeof inject === 'object') return Object.keys(inject)
  return []
}

export class PluginManager {
  private running = new Map<string, Running>()
  /** Start-up failures of plugins that are enabled but could not be loaded. */
  private loadErrors = new Map<string, string | InterfaceError>()
  private state: Record<string, StoredState> = {}
  private readonly file: KeptFile
  private opts: PluginManagerOptions
  /** Serialises enable/disable so two quick toggles cannot interleave. */
  private queue: Promise<unknown> = Promise.resolve()
  /** Serialises the writes of the state file (`save`). */
  private saves: Promise<unknown> = Promise.resolve()
  /** The runs of plugins that were told to stop and that nobody waits for any more, in the order they were given up on, each with when that was. */
  private unstopped = new Set<{ id: string; at: number }>()
  /** The app is quitting: no plugin is started any more. */
  private closed = false
  /** The latest run of each plugin's code, whether or not it goes on. */
  private latest = new Map<string, Fiber>()
  private waits: typeof WAITS
  /** Counts the starts, so that the page can tell a plugin that was started again from one that kept running. */
  private runs = 0

  constructor(opts: PluginManagerOptions) {
    this.opts = opts
    this.waits = { ...WAITS, ...opts.waits }
    opts.root.on('internal/status', (fiber) => this.follow(fiber))
    this.file = new KeptFile(opts.stateFile, {
      ...opts.kept,
      take: (value) => {
        this.state = (value ?? {}) as Record<string, StoredState>
      },
      text: () => JSON.stringify(this.state, null, 2),
      unread: (on) => {
        opts.kept?.unread?.(on)
        if (!on) this.startLate()
      }
    })
  }

  get dir(): string {
    return this.opts.dir
  }

  /**
   * Creates the plugins folder and starts every plugin the user enabled earlier. Where it cannot be
   * told yet which those are, they are started once it can be.
   */
  async init(): Promise<void> {
    await fs.mkdir(this.opts.dir, { recursive: true })
    if (await this.file.read()) await this.startEnabled()
  }

  /** Starts every plugin that is switched on, as long as it does not run yet. */
  private async startEnabled(): Promise<void> {
    if (this.opts.held) return
    // All are loaded at the same time, so that those that never finish loading are waited for
    // together. Each is applied in its turn after that, and so in the same order as ever.
    const loaded: (() => Promise<void>)[] = []
    for (const id of (await this.discover()).keys()) {
      if (this.state[id]?.enabled && !this.running.has(id)) loaded.push(await this.load(id))
    }
    for (const apply of loaded) await apply()
  }

  /** The state file could be read after all: what is switched on is started, after the switches under way. */
  private startLate(): void {
    this.queue = this.queue
      .then(() => this.startEnabled())
      .finally(() => this.opts.changed?.())
      // Nothing that fails here may keep the switches from working.
      .catch((err: unknown) => writeDown('[plugins] could not be started:', err))
  }

  /** What a plugin has saved as its config: a copy, so that nothing is changed by changing it. Empty when it has saved none. */
  configOf(id: string): Record<string, unknown> {
    const config = this.state[id]?.config
    return typeof config === 'object' && config !== null && !Array.isArray(config) ? (structuredClone(config) as Record<string, unknown>) : {}
  }

  /**
   * Saves a plugin's config in place of what it had: an object of plain data, which is what the
   * file can hold. It counts at once for whoever asks `configOf`, and is handed to the plugin's
   * `apply` at its next start.
   */
  setConfig(id: string, value: unknown): Promise<void> {
    let text: string | undefined
    try {
      text = JSON.stringify(value)
    } catch {
      // A value that turns in on itself, or holds what cannot be written down.
    }
    const plain: unknown = text === undefined ? undefined : JSON.parse(text)
    if (typeof plain !== 'object' || plain === null || Array.isArray(plain)) return Promise.reject(new Error('A plugin config has to be an object of plain data'))
    if (Buffer.byteLength(text!, 'utf8') > MAX_CONFIG_BYTES) return Promise.reject(new Error(`A plugin config can be at most ${MAX_CONFIG_BYTES / 1024} KB`))
    // Counts from now, also for a reader that does not wait for the file.
    this.state[id] = { ...this.state[id], config: plain }
    return this.save()
  }

  /**
   * Writes the state file, one write after another. None waits for a switch: a plugin that is
   * being stopped may wait for its config to be saved, and the switch waits for that plugin.
   */
  private save(): Promise<void> {
    const task = this.saves
      .then(() => this.file.write())
      .catch((err: unknown) => {
        throw isHeld(err) ? new Error(notSaved('plugins')) : err
      })
    this.saves = task.catch(() => {})
    return task
  }

  /** Whether the app was started with every plugin left out. */
  get held(): boolean {
    return Boolean(this.opts.held)
  }

  async list(): Promise<PluginInfo[]> {
    const tools = this.opts.tools.list()
    const skills = (await this.opts.skills?.list()) ?? []
    const infos: PluginInfo[] = []
    for (const [id, found] of await this.discover()) {
      const manifest = (await this.readManifest(found.folder)) ?? {}
      const running = this.running.get(id)
      const failure = this.opts.uncaught?.failureOf(id)
      const unstopped = [...this.unstopped].findLast((run) => run.id === id)
      const info: PluginInfo = {
        id,
        name: typeof manifest.name === 'string' && manifest.name ? manifest.name : id,
        version: typeof manifest.version === 'string' ? manifest.version : '',
        description: typeof manifest.description === 'string' ? manifest.description : '',
        builtin: found.builtin,
        enabled: Boolean(this.state[id]?.enabled),
        status: 'disabled',
        tools: tools.filter((t) => t.source === id).map((t) => t.name),
        skills: skills.filter((s) => s.source === id).map((s) => s.name),
        // Known of a plugin that runs: what it injects is read from its module as it starts.
        chat: Boolean(running?.inject.includes('chat')),
        ui: Boolean(running?.ui),
        uiStyle: Boolean(running?.ui && running.uiStyle),
        run: running?.run ?? 0,
        ...(failure ? { failure } : {}),
        ...(unstopped ? { unstopped: unstopped.at } : {})
      }
      const loadError = this.loadErrors.get(id)
      if (running) {
        const state = running.fiber?.state as number | undefined
        if (!running.code || state === FIBER_ACTIVE) {
          info.status = 'active'
        } else if (state === FIBER_FAILED || running.error) {
          info.status = 'error'
          info.error = running.error ?? ui('The plugin failed to start')
        } else {
          info.status = 'waiting'
          const missing = running.inject.filter((name) => this.opts.root.get(name) === undefined)
          if (missing.length) info.error = ui('Waiting for services: {0}', missing.join(', '))
        }
      } else if (loadError) {
        info.status = 'error'
        info.error = loadError instanceof InterfaceError ? loadError.describe() : loadError
      } else if (this.opts.held && info.enabled) {
        info.status = 'held'
      }
      infos.push(info)
    }
    return infos.sort((a, b) => a.name.localeCompare(b.name))
  }

  setEnabled(id: string, enabled: boolean): Promise<void> {
    const task = this.queue.then(async () => {
      if (!(await this.discover()).has(id)) throw new InterfaceError(() => ui('Unknown plugin: {0}', id))
      // Not before it is known which others are on, and what their configs are: they would be lost.
      if (!(await this.file.read())) throw new Error(notSaved('plugins'))
      const before = this.state[id]?.enabled
      this.state[id] = { ...this.state[id], enabled }
      try {
        await this.save()
      } catch (err) {
        // A switch that is not written down does not count. A config that came meanwhile does.
        this.state[id] = { ...this.state[id], enabled: before }
        throw err
      }
      await this.stop(id)
      if (enabled && !this.opts.held) await this.start(id)
    })
    this.queue = task.catch(() => {})
    return task
  }

  /**
   * Stops a plugin that is switched on and starts it again, to take up what was changed in its
   * folder: its entry for the main process is read anew, and so is its interface in the page.
   * Files that the entry for the main process imports stay as they were read first; those need
   * the app started again.
   */
  reload(id: string): Promise<void> {
    const task = this.queue.then(async () => {
      if (!(await this.discover()).has(id)) throw new InterfaceError(() => ui('Unknown plugin: {0}', id))
      if (!this.state[id]?.enabled) throw new InterfaceError(() => ui('The plugin "{0}" is switched off', id))
      await this.stop(id)
      if (!this.opts.held) await this.start(id)
    })
    this.queue = task.catch(() => {})
    return task
  }

  /**
   * Where a file of a plugin's interface is on disk: `file` within the plugin's `ui/` folder. Null
   * unless the plugin is switched on and the file lies in that folder. The page loads what this
   * names, so it names nothing else: not the plugin's own code for the main process, not its
   * dependencies, and not a plugin that is off.
   */
  uiFile(id: string, file: string): string | null {
    const running = this.running.get(id)
    if (!running) return null
    const root = path.join(running.folder, 'ui')
    const full = path.resolve(root, file)
    const relative = path.relative(root, full)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null
    return full
  }

  /**
   * Stops every running plugin, and starts none any more: all are told at the same time, so that
   * one that takes long, or never comes to its end, takes no time from the others.
   */
  async dispose(): Promise<void> {
    this.closed = true
    await Promise.all([this.queue, ...[...this.running.keys()].map((id) => this.stop(id))])
    // What a plugin saved as it stopped is on disk before this is over.
    await this.saves
  }

  /**
   * The plugins on disk, by id. Plugin ids are folder names; only folders with a package.json
   * count. The person's own folder is looked through first, so that a plugin there stands in
   * front of a built-in one of the same name.
   */
  private async discover(): Promise<Map<string, Found>> {
    const found = new Map<string, Found>()
    const roots = [{ dir: this.opts.dir, builtin: false }, ...(this.opts.builtinDir ? [{ dir: this.opts.builtinDir, builtin: true }] : [])]
    for (const root of roots) {
      const entries = await fs.readdir(root.dir, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'node_modules' || found.has(entry.name)) continue
        const folder = path.join(root.dir, entry.name)
        if (await this.readManifest(folder)) found.set(entry.name, { folder, builtin: root.builtin })
      }
    }
    return found
  }

  private readManifest(folder: string): Promise<Manifest | null> {
    return peekJson<Manifest>(path.join(folder, 'package.json'))
  }

  private async start(id: string): Promise<void> {
    await (await this.load(id))()
  }

  /**
   * The first half of starting a plugin: finds its files, and begins to load its code if it has
   * any. Hands back the other half, which waits for that code and applies it.
   */
  private async load(id: string): Promise<() => Promise<void>> {
    const nothing = async (): Promise<void> => {}
    try {
      const folder = (await this.discover()).get(id)?.folder
      if (!folder) throw new InterfaceError(() => ui('Unknown plugin: {0}', id))
      const manifest = (await this.readManifest(folder)) ?? {}
      const declaredMain = typeof manifest.main === 'string' && manifest.main ? manifest.main : undefined
      const main = declaredMain ?? 'index.js'
      const entry = path.resolve(folder, main)
      const relative = path.relative(folder, entry)
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new InterfaceError(() => ui('"main" points outside the plugin folder: {0}', main))
      }
      const skillsDir = path.join(folder, 'skills')
      const hasSkills = Boolean(this.opts.skills) && (await isDirectory(skillsDir))
      const hasEntry = await isFile(entry)
      const hasUi = await isFile(path.join(folder, 'ui', PLUGIN_UI_ENTRY))
      // A plugin may be skills alone, or an interface alone; one that names an entry has to have it.
      if (!hasEntry && (declaredMain || (!hasSkills && !hasUi))) throw new InterfaceError(() => ui('Entry file not found: {0}', main))

      const uiStyle = hasUi && (await isFile(path.join(folder, 'ui', PLUGIN_UI_STYLE)))
      if (this.closed) return nothing
      const running: Running = { code: hasEntry, inject: [], ui: hasUi, uiStyle, run: ++this.runs, folder }
      if (hasSkills) running.removeSkills = this.opts.skills?.addRoot(skillsDir, id)
      this.running.set(id, running)
      // A plugin without code for the main process contributes its skills, its interface, or both.
      if (!hasEntry) return nothing
      this.opts.uncaught?.started(id, typeof manifest.name === 'string' && manifest.name ? manifest.name : id, folder)

      // The query string makes Node evaluate the entry file again after a disable/enable.
      // Files it imports stay cached, so deeper code changes still need an app restart.
      const url = `${pathToFileURL(entry).href}?v=${Date.now()}`
      // Run as the plugin's (uncaught.ts), here and in `apply`, so that what either sets going is known to be the plugin's when it fails.
      const loading = asPlugin(id, () => import(/* @vite-ignore */ url)) as Promise<Record<string, unknown>>
      // The time counts from here, however long it is until the other half is called.
      const code = doneWithin(loading, this.waits.load).then((done) => {
        if (!done) throw new InterfaceError(() => ui('The plugin did not finish loading within {0} seconds', this.waits.load / 1000))
        return loading
      })
      // Its failing is for the other half to deal with, whenever that is called.
      code.catch(() => {})
      return () => forModel(() => this.apply(id, running, code))
    } catch (err) {
      this.loadErrors.set(id, loadFailure(err))
      return nothing
    }
  }

  /** The other half of starting a plugin: applies its code once that is loaded. */
  private async apply(id: string, running: Running, code: Promise<Record<string, unknown>>): Promise<void> {
    try {
      const plugin = resolveModule(await code)
      // Stopped while it loaded, as the app quit.
      if (this.running.get(id) !== running) return
      running.inject = injectNames(plugin.inject)

      // The wrapper pins the Cordis name to the plugin id, which is how tools are attributed.
      const component = { name: id, inject: running.inject, apply: (ctx: Context, config: unknown) => asPlugin(id, () => plugin.apply(ctx, config)) }
      const earlier = this.latest.get(id)
      if (earlier) supersede(earlier)
      // As the plugin's too: where `apply` finishes after the plugin was stopped, Cordis goes on from here to undo what it handed back.
      const fiber = asPlugin(id, () => this.opts.root.plugin(component, this.configOf(id)))
      this.latest.set(id, fiber)
      running.fiber = fiber

      // Why the plugin fails is kept by `follow`. What goes wrong in Cordis itself comes out only here.
      const started = Promise.resolve(fiber).catch((err: unknown) => {
        running.error = describe(err)
      })
      await doneWithin(started, this.waits.start)
      running.unattended = true
    } catch (err) {
      // The module could not be loaded: undo whatever was set up before the failure.
      await this.stop(id)
      this.loadErrors.set(id, loadFailure(err))
    }
  }

  /**
   * Follows what becomes of a plugin, each time its state changes: a start can end long after it
   * was waited for, and a plugin starts anew when a service it needs comes back. Keeps why it
   * failed. Once nobody waits for it any more, the page is told of every start that is over.
   */
  private follow(fiber: Fiber): void {
    const running = [...this.running.values()].find((one) => one.fiber?.ctx.fiber === fiber)
    if (!running) return
    const before = running.error
    // Cordis knows this before it undoes what the plugin had set up, and that can take long.
    const failure = (fiber as unknown as { _error?: unknown })._error
    running.error = failure === undefined ? undefined : describe(failure)
    const over = (fiber.state as number) === FIBER_ACTIVE || running.error !== before
    // Not right here, in the middle of what Cordis does.
    if (over && running.unattended) queueMicrotask(() => this.tell())
  }

  /** Tells the page that what is listed has changed (`changed`). Never fails at that: the page may be gone, and nothing waits for it. */
  private tell(): void {
    try {
      this.opts.changed?.()
    } catch (err) {
      writeDown('[plugins] the page could not be told of a change:', err)
    }
  }

  /**
   * Stops a plugin, and waits for that for a while. One that takes longer is cut off from the
   * app, and goes on with stopping by itself, while whoever waited goes on.
   */
  private async stop(id: string): Promise<void> {
    this.loadErrors.delete(id)
    const running = this.running.get(id)
    if (!running) return
    this.running.delete(id)
    running.removeSkills?.()
    // Said before and after: what fails while it is being stopped, and right after, comes of that.
    this.opts.uncaught?.stopped(id)
    const { fiber } = running
    // Disposing the fiber undoes every effect the plugin created, including its tools. Cordis does
    // that only once `apply` has finished, and one that waits for something that never comes, such
    // as a connection, never does. So what it has set up so far is undone here, without waiting for that.
    const early = (fiber?.state as number | undefined) === FIBER_LOADING
    const stopped: Promise<unknown> = asPlugin(id, () => Promise.all([fiber?.dispose(), fiber && early && cutOff(fiber)])).catch((err: unknown) =>
      writeDown(`[plugins] ${id} failed while stopping:`, err)
    )
    if (await doneWithin(stopped, this.waits.stop)) {
      this.opts.uncaught?.stopped(id)
      return
    }
    if (fiber) void asPlugin(id, () => cutOff(fiber))
    const late = { id, at: Date.now() }
    this.unstopped.add(late)
    writeDown('[plugins] this one is slow to stop, and is no longer waited for:', id)
    void stopped.then(() => {
      this.unstopped.delete(late)
      // Where it was started again in the meantime, what fails from now on is that run's.
      if (!this.running.has(id)) this.opts.uncaught?.stopped(id)
      this.tell()
    })
  }
}

/** Whether something is done within a time. Rejects where it fails within it. What takes longer goes on all the same. */
async function doneWithin(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLong = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms)
  })
  try {
    return await Promise.race([work.then(() => true), tooLong])
  } finally {
    clearTimeout(timer)
  }
}

function isDirectory(dir: string): Promise<boolean> {
  return fs.stat(dir).then(
    (s) => s.isDirectory(),
    () => false
  )
}

function isFile(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false
  )
}
