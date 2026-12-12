// What nobody caught. Plugins run in the main process, and much of what they set going the app
// never calls: a timer of their own, the handler of a server they run, a connection nobody listens
// to for errors, a promise nobody handles. Node hands what fails there to the whole process. Left
// to Electron, an error opens a box that holds the whole app still until somebody closes it, and
// nobody hears of a promise. Here a failure is traced to the plugin it came from, and kept for the
// page to tell the person (index.ts).
// Nothing in this file depends on Electron or the plugin kernel.

import { AsyncLocalStorage } from 'node:async_hooks'
import { realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { inspect } from 'node:util'
import type { PluginFailure, UncaughtNotice } from '../shared/types.ts'
import { cutAt, whole } from '../shared/well-formed.ts'
import { forModel } from './interface-language.ts'

/** The plugin whose code is running. Node carries it along into whatever that code sets going: its timers, its servers and what they answer, its promises. */
const running = new AsyncLocalStorage<string | undefined>()

/** Runs code of a plugin, so that what fails in it, and in whatever it sets going, can be traced to that plugin. */
export function asPlugin<T>(id: string, run: () => T): T {
  // Plugins and the asynchronous work they start receive the same wording however they were started.
  return forModel(() => running.run(id, run))
}

/**
 * A function a plugin handed to the app, as one that runs as that plugin's code whenever the app
 * calls it: what it sets going is then the plugin's, like what `apply` sets going. What is no
 * function is handed back as it is, for whoever takes it to refuse.
 */
export function ofPlugin<F>(id: string, run: F): F {
  if (typeof run !== 'function') return run
  return function (this: unknown, ...args: unknown[]): unknown {
    return asPlugin(id, () => Reflect.apply(run, this, args))
  } as F
}

/** What the app refused plugins, by the error it did that with: which plugin, and where that plugin asked (`askedBy`). */
const refusals = new WeakMap<object, { plugin: string; asked: Error }>()

/**
 * Does for a plugin what it asked of the app, and hands it the promise of that. The work is the
 * app's, and does not run as the plugin's code: what goes wrong in it by itself is the app's. What
 * the app refuses, though, the plugin has to deal with. Where it does not, that failure is the
 * plugin's, at the place where it asked: by then, the stack has only the app's files.
 */
export function askedBy<T>(plugin: string, work: () => Promise<T>): Promise<T> {
  const asked = new Error('asked here')
  // The plugin gets this promise and not the one of the work, which would count as handled here.
  return forModel(() => running.run(undefined, work)).catch((err: unknown) => {
    if (typeof err === 'object' && err !== null) refusals.set(err, { plugin, asked })
    throw err
  })
}

/** How long what a failure says may be, in characters. */
const MESSAGE_LIMIT = 300
/** How long after the person was told of a failure they are told of another kind from the same source. */
export const TOLD_APART_MS = 60_000
/** How long a source has to have been quiet for a kind of failure to be told again. */
export const QUIET_MS = 10 * 60_000
/** How long after a plugin was stopped its failures are taken to come of that: a connection it closed says so, a request it called off fails. */
export const CLOSING_MS = 5000
/** How often at most the page is told that there is something new. */
export const TELL_EVERY_MS = 1000

/** What the person was told of one source of failures: a plugin, or the app itself. */
interface Told {
  /** The kinds of failure they were told of. */
  kinds: Set<string>
  /** When they were last told of one. */
  at: number
  /** When there last was a failure, told or not. */
  failedAt: number
}

/** A plugin as failures are traced to it. */
interface Traced {
  id: string
  name: string
  /** How a file in its folder begins, in every way a stack may write it. */
  marks: string[]
  /** When it was stopped; absent while it runs. It can still fail then: what it set going and did not stop goes on. */
  stoppedAt?: number
  /** What it failed at since it was started, or since it was stopped. */
  failure?: PluginFailure
  told: Told
}

export interface UncaughtOptions {
  /** The folder of the app's own code. A failure that leads to no plugin, with a file from there in its stack, is surely the app's own. */
  appDir: string
  /** Called when there is something new for the page to ask for: once a second at most. */
  emit: () => void
}

const nothingTold = (): Told => ({ kinds: new Set(), at: -Infinity, failedAt: -Infinity })

/** A path as it is compared: without regard to case on Windows. Only the letters A to Z change, so that every character keeps its place. */
const folded = (text: string): string => (process.platform === 'win32' ? text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase()) : text)

/**
 * How a file in `dir` begins in a stack: as an address, the way modules are named there, or as a
 * path, the way CommonJS files are. By the name the folder goes by, and by where it really is,
 * which is what Node names where the two differ.
 */
function marksOf(dir: string): string[] {
  const dirs = [path.resolve(dir)]
  try {
    dirs.push(realpathSync.native(dir))
  } catch {
    // Gone, or not to be read: the name has to do.
  }
  return [...new Set(dirs.flatMap((d) => [`${pathToFileURL(d).href}/`, `${d}${path.sep}`]).map(folded))]
}

/**
 * The lines of a failure's stack that say where it was thrown, innermost first; none where it has
 * no stack to be read. Never a line of its message, which may name any file.
 */
function framesOf(err: unknown): string[] {
  try {
    const { stack, message } = Object(err) as { stack?: unknown; message?: unknown }
    if (typeof stack !== 'string') return []
    // The stack begins with the message. One of several lines, as of an error that quotes another, can hold lines that look like these.
    const quoted = typeof message === 'string' && message.includes('\n') ? stack.indexOf(message) : -1
    return stack
      .slice(quoted < 0 ? 0 : quoted + (message as string).length)
      .split('\n')
      .filter((line) => /^\s+at /.test(line))
  } catch {
    return []
  }
}

/** What follows the folder in a line of a stack: a file of it, with its line and column. Null where the line names no file of the folder. */
function afterFolder(line: string, marks: readonly string[]): string | null {
  const text = folded(line)
  for (const mark of marks) {
    const at = text.indexOf(mark)
    if (at >= 0) return line.slice(at + mark.length)
  }
  return null
}

/** The file and line from what follows the folder in a line of a stack: `index.js:20` from `index.js?v=17:20:13)`. */
function placeOf(rest: string): string | undefined {
  const found = /^([^?#:]+)(?:[?#][^:]*)?:(\d+)/.exec(rest)
  if (!found) return undefined
  let file = found[1]!
  try {
    file = decodeURIComponent(file)
  } catch {
    // A path and not an address, with a percent sign in it: as it is written.
  }
  return `${file.replaceAll('\\', '/')}:${found[2]}`
}

/**
 * What a failure says, on one line and within its length: its own words and those of its cause, or
 * whatever else was thrown. A plugin words what it throws: so nothing of it that steers a terminal
 * or turns the direction of text around is kept, and the page shows the rest as text.
 */
export function wordsOf(err: unknown): string {
  const say = (value: unknown, depth: number): string => {
    if (typeof value === 'string') return value
    if (typeof value !== 'object' || value === null) return inspect(value)
    const { message, name, code, cause, errors } = value as Record<string, unknown>
    if (typeof message !== 'string') return inspect(value, { depth: 1, breakLength: Infinity })
    // Several failures in one, as when no address of a host can be reached, have no words of their own.
    const several = !message && Array.isArray(errors) && depth < 2 ? errors.map((one) => say(one, depth + 1)).join('; ') : ''
    const own = message || several || String(code || name || 'Error')
    const why = cause !== undefined && cause !== null && depth < 2 ? say(cause, depth + 1) : ''
    return why && !own.includes(why) ? `${own}: ${why}` : own
  }
  try {
    const text = whole(cutAt(say(err, 0), MESSAGE_LIMIT * 4)).replace(/[\p{Cc}\p{Bidi_Control}]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'Error'
    return text.length > MESSAGE_LIMIT ? `${cutAt(text, MESSAGE_LIMIT - 1)}…` : text
  } catch {
    // Something thrown that cannot even be written down.
    return 'Error'
  }
}

/** A failure written out in full, with its stack; of something that throws when it is looked at, as much as can be said. */
export function inFull(err: unknown): string {
  try {
    return inspect(err)
  } catch {
    return wordsOf(err)
  }
}

/**
 * Writes a failure down, whatever it is, and never fails at that itself: not with something that
 * throws when it is looked at, and not with a console that fails, as one can that a plugin put in
 * the place of the app's. Where nobody caught a failure, one more would end the process.
 */
export function writeDown(what: string, err: unknown): void {
  try {
    console.error(what, inFull(err))
  } catch {
    // There is nowhere to write it. The person is told of it all the same.
  }
}

/**
 * Keeps what nobody caught: traces each failure to the plugin it came from, counts what each plugin
 * failed at since it was started, and decides when the person is told of it.
 */
export class Uncaught {
  private plugins = new Map<string, Traced>()
  /** What was told of the app's own failures. */
  private own = nothingTold()
  /** What the person is still to be told, by the plugin it came from; the app's own under null. */
  private waiting = new Map<string | null, UncaughtNotice>()
  private appMarks: string[]
  private emit: () => void
  /** Runs for a second after the page was told that there is something new; `more` says whether there has been more since. */
  private pause: ReturnType<typeof setTimeout> | undefined
  private more = false

  constructor({ appDir, emit }: UncaughtOptions) {
    this.appMarks = marksOf(appDir)
    this.emit = emit
  }

  /** A plugin's code is about to be run from `folder`. From now on its failures are traced by that folder, and those of an earlier run no longer count. */
  started(id: string, name: string, folder: string): void {
    this.plugins.set(id, { id, name, marks: marksOf(folder), told: nothingTold() })
    this.waiting.delete(id)
  }

  /**
   * A plugin is being stopped, or was: its failures no longer count. Those that still come at
   * first come of its stopping; later ones are of what it set going and did not stop.
   */
  stopped(id: string, now = Date.now()): void {
    const plugin = this.plugins.get(id)
    if (!plugin) return
    this.plugins.set(id, { id, name: plugin.name, marks: plugin.marks, stoppedAt: now, told: nothingTold() })
    this.waiting.delete(id)
  }

  /** What a plugin failed at since it was started, or since it was stopped, if anything. */
  failureOf(id: string): PluginFailure | undefined {
    const failure = this.plugins.get(id)?.failure
    return failure && { ...failure }
  }

  /** Takes note of a failure that came from a plugin, unless it comes of its stopping (`CLOSING_MS`), and returns that plugin's id. Null for any other, of which nothing is kept (`recordOwn`). */
  record(err: unknown, now = Date.now()): string | null {
    const found = this.trace(err)
    if (!found) return null
    const { plugin, where } = found
    if (plugin.stoppedAt !== undefined && now - plugin.stoppedAt < CLOSING_MS) return plugin.id
    const message = wordsOf(err)
    const place = where ? { where } : {}
    plugin.failure = { message, ...place, at: now, count: (plugin.failure?.count ?? 0) + 1 }
    this.note(plugin.id, plugin.told, { message, plugin: { id: plugin.id, name: plugin.name, running: plugin.stoppedAt === undefined, ...place } }, now)
    return plugin.id
  }

  /**
   * Has the person told of a failure that came from no plugin as far as anything says. That it is
   * the app's own is sure where a file of it is in the stack. Elsewhere a plugin can be behind it,
   * if any has run: what fails inside Electron itself, such as a request made with its `net` that
   * nobody listens to, has neither a plugin's file in its stack nor the plugin's code running.
   */
  recordOwn(err: unknown, now = Date.now()): void {
    const unsure = this.plugins.size > 0 && !this.inApp(framesOf(err))
    this.note(null, this.own, { message: wordsOf(err), ...(unsure ? { unsure } : {}) }, now)
  }

  /** What the person is to be told and was not told yet; what is handed out counts as told. The page asks as it comes up, and whenever there is something new (`emit`). */
  take(): UncaughtNotice[] {
    const notices = [...this.waiting.values()]
    this.waiting.clear()
    return notices
  }

  /**
   * Where a failure came from. The innermost file of a plugin's in its stack says so; for what the
   * app refused a plugin, the stack of when that plugin asked does too (`askedBy`). Where neither
   * names one, as for a connection nobody listens to for errors, or something thrown that has no
   * stack, it came from the plugin that was refused, or else from the one whose code was running.
   * The app's own work for a plugin does not run as the plugin's code. So what runs as a plugin's
   * code is its doing even where the app's files are all the stack has, such as a function of a
   * service that was handed to a timer without the service.
   */
  private trace(err: unknown): { plugin: Traced; where?: string } | null {
    const refusal = typeof err === 'object' && err !== null ? refusals.get(err) : undefined
    const found = this.inPlugin(framesOf(err)) ?? (refusal ? this.inPlugin(framesOf(refusal.asked)) : null)
    if (found) return found
    const id = refusal?.plugin ?? running.getStore()
    const plugin = id === undefined ? undefined : this.plugins.get(id)
    return plugin ? { plugin } : null
  }

  /** The innermost file of a plugin's that these lines of a stack name, and whose it is. */
  private inPlugin(frames: readonly string[]): { plugin: Traced; where?: string } | null {
    for (const line of frames) {
      for (const plugin of this.plugins.values()) {
        const rest = afterFolder(line, plugin.marks)
        if (rest !== null) return { plugin, where: placeOf(rest) }
      }
    }
    return null
  }

  /** Whether any of these lines of a stack names a file of the app's. */
  private inApp(frames: readonly string[]): boolean {
    return frames.some((line) => afterFolder(line, this.appMarks) !== null)
  }

  /**
   * Decides whether the person is told of a failure, and says that there is something new. They
   * are told of each kind of failure once, and of another kind from the same source a minute later
   * at the earliest: of several at once, the first says most. After a while of quiet, they are told
   * again. What fails in the same place is of one kind, whatever it says; where the place is not
   * known, what says the same is, whatever numbers are in it.
   */
  private note(from: string | null, told: Told, notice: UncaughtNotice, now: number): void {
    const quiet = now - told.failedAt >= QUIET_MS
    told.failedAt = now
    if (quiet) told.kinds.clear()
    const kind = notice.plugin?.where ?? notice.message.replace(/\d+/g, '0')
    if (!told.kinds.has(kind) && (quiet || now - told.at >= TOLD_APART_MS)) {
      told.kinds.add(kind)
      told.at = now
      this.waiting.set(from, notice)
    }
    this.tell()
  }

  /** Says that there is something new: at once, and while more goes wrong, once a second. */
  private tell(): void {
    if (this.pause) {
      this.more = true
      return
    }
    this.pause = setTimeout(() => {
      this.pause = undefined
      if (!this.more) return
      this.more = false
      this.tell()
    }, TELL_EVERY_MS)
    this.pause.unref()
    try {
      this.emit()
    } catch {
      // The window went away that very moment. What is new waits for the page to ask.
    }
  }
}

/**
 * Has `heard` told of every failure nobody caught: an error, or a promise nobody handled. The
 * process goes on, whatever becomes of that: Node ends it where a handler of these throws.
 */
export function onUncaught(target: Pick<NodeJS.Process, 'on'>, heard: (err: unknown, kind: 'error' | 'rejection') => void): void {
  const hear = (err: unknown, kind: 'error' | 'rejection'): void => {
    try {
      heard(err, kind)
    } catch (failed) {
      writeDown('[main] what nobody caught could not be dealt with:', failed)
    }
  }
  target.on('uncaughtException', (err) => hear(err, 'error'))
  target.on('unhandledRejection', (reason) => hear(reason, 'rejection'))
}
