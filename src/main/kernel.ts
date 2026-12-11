// The plugin kernel: a Cordis context plus the services plugins can inject.
// Core features do not run as plugins; this file only exposes them to plugins.

import { Context, Service } from 'cordis'
import type { Fiber } from 'cordis'
import type { PluginContext } from '../../types/starbench-plugin'
import { PluginChannel } from './plugin-channel.ts'
import type { PluginHandler } from './plugin-channel.ts'
import { ChatRegistry } from './plugin-chat.ts'
import type { ChatAppended, ChatObserver } from './plugin-chat.ts'
import { SamplingRegistry } from './sampling.ts'
import type { PlainSource, SamplingSource } from './sampling.ts'
import type { ToolRegistry, ToolSpec } from './tools.ts'
import { TraceRegistry } from './trace.ts'
import type { ExchangeObserver } from './trace.ts'
import { asPlugin, askedBy, ofPlugin, writeDown } from './uncaught.ts'

declare module 'cordis' {
  interface Context {
    tools: ToolsService
    sampling: SamplingService
    ui: UiService
    config: ConfigService
    trace: TraceService
    chat: ChatService
  }
}

// What a plugin hands to a service is run as that plugin's code whenever the app calls it
// (uncaught.ts): what it sets going then, such as a request it does not wait for, is known to be
// the plugin's when it fails. Functions are wrapped for that (`ofPlugin`). A tool is not: the
// registry keeps the plugin's own object, and makes the call of its `run` through `asPlugin`.
// The other way round, what a service does for a plugin and hands it a promise of is done through
// `askedBy`: as the app's work, and refused to that plugin.

/**
 * The run of a plugin that calls a service: the fiber the app started it with. A plugin can start
 * others below that one, under names of their own. They are part of it, and do what it does.
 */
function runOf(owner: Context): Fiber {
  let run = owner.fiber
  for (let up = run.parent.fiber; up !== up.parent.fiber; up = up.parent.fiber) run = up
  return run
}

/** The id of the plugin a run is of: the one the app knows it by, which the plugin cannot choose. */
const idOf = (run: Fiber): string => run.name || 'plugin'

/**
 * What the runs of plugins have in the app: for each thing, the function that takes it away
 * (`cutOff`). Kept here and not on the services, which plugins can read every property of.
 */
const given = new WeakMap<Fiber, Set<() => void>>()

/**
 * Gives the app something of the calling plugin's for as long as that plugin is enabled, and
 * returns the function that takes it away early. `add` is told the plugin's id, and hands back
 * what takes the thing away. That may be called more than once.
 */
function give(owner: Context, what: string, add: (plugin: string) => () => void): () => void {
  const run = runOf(owner)
  return owner.effect(() => {
    // Cordis refuses this to what it has begun to stop. A part of a plugin can come later than the plugin itself.
    if (run.uid === null) throw new Error('The plugin is switched off')
    const remove = add(idOf(run))
    const all = given.get(run) ?? new Set()
    given.set(run, all.add(remove))
    return () => {
      all.delete(remove)
      remove()
    }
  }, what)
}

/**
 * Cuts a plugin that is being stopped off from the app, without waiting for anything: takes away
 * all that it has in the app, and undoes what Cordis holds back. Cordis waits for the plugin's
 * `apply` to finish first, and for other plugins that use what this one provides; and among the
 * steps of one effect, each waits for the one after it. `fiber` is what starting the plugin
 * returned. Resolves once what was held back is undone, whether or not that went well.
 */
export function cutOff(fiber: Fiber): Promise<unknown> {
  const own = fiber.ctx.fiber
  for (const remove of given.get(own) ?? []) remove()
  given.delete(own)
  const held = own._disposables.clear().reverse()
  return Promise.all(
    held.map((undo) => asPlugin(own.name, async () => undo()).catch((err: unknown) => writeDown(`[plugins] ${own.name} failed while stopping:`, err)))
  )
}

/** The runs of plugins that were started again since. */
const superseded = new WeakSet<Fiber>()

/**
 * Says that a plugin is being started again after the run that `fiber` stands for, which is what
 * starting it returned. Something of that run can still be going on: it may not have come to its
 * stop, or have left something behind. From now on it cannot save the plugin's config, where that
 * would take the place of what the new run saved, nor tell the new run's interface anything.
 */
export function supersede(fiber: Fiber): void {
  superseded.add(fiber.ctx.fiber)
}

/**
 * `ctx.tools` as plugins see it.
 *
 * Cordis hands each plugin a view of the service whose `this.ctx` is that
 * plugin's own context, which is how a registration knows who made it.
 */
export class ToolsService extends Service {
  private registry: ToolRegistry

  constructor(ctx: Context, registry: ToolRegistry) {
    super(ctx, 'tools')
    this.registry = registry
  }

  /**
   * Registers a tool for as long as the calling plugin is enabled and returns
   * the function that removes it early. Wrapping the call in `ctx.effect` is
   * allowed but not required.
   */
  register(spec: ToolSpec): () => void {
    return give(this.ctx, `tool: ${String(spec?.name)}`, (id) => this.registry.register(spec, { plugin: id }, (call) => asPlugin(id, call)))
  }
}

/** `ctx.sampling` as plugins see it. */
export class SamplingService extends Service {
  private registry: SamplingRegistry

  constructor(ctx: Context, registry: SamplingRegistry) {
    super(ctx, 'sampling')
    this.registry = registry
  }

  /**
   * Has `source` asked before every model request, for as long as the calling plugin is enabled,
   * and adds the fields it returns to the request: the temperature and the like. Returns the
   * function that stops it early.
   */
  provide(source: SamplingSource): () => void {
    return give(this.ctx, 'sampling source', (name) => this.registry.register(ofPlugin(name, source), name))
  }

  /**
   * Has `source` asked as every turn begins, for as long as the calling plugin is enabled. Where
   * it answers `true`, the turn is a plain chat: the model gets no tools and nothing of the
   * app's beside what was said (`TurnOptions.plain` in agent.ts). That is all a source can do:
   * take things away. Returns the function that stops it early.
   */
  plain(source: PlainSource): () => void {
    return give(this.ctx, 'plain chat source', (name) => this.registry.registerPlain(ofPlugin(name, source), name))
  }
}

/**
 * `ctx.ui` as plugins see it: the line to the plugin's own interface in the page, the one in its
 * `ui/` folder. A plugin without an interface has nobody at the other end, and may use it all
 * the same.
 */
export class UiService extends Service {
  private channel: PluginChannel

  constructor(ctx: Context, channel: PluginChannel) {
    super(ctx, 'ui')
    this.channel = channel
  }

  /**
   * Answers what the plugin's interface asks under `name` (`api.backend.call(name, payload)` in
   * the page), for as long as the calling plugin is enabled. Returns the function that stops it
   * early. What `handler` returns goes back to the page, so it has to be plain data.
   */
  handle(name: string, handler: PluginHandler): () => void {
    return give(this.ctx, `ui handler: ${String(name)}`, (plugin) => this.channel.handle(plugin, name, ofPlugin(plugin, handler)))
  }

  /** Tells the plugin's interface that `event` happened (`api.backend.on(event, listener)` in the page). Plain data only. */
  send(event: string, payload?: unknown): void {
    const run = runOf(this.ctx)
    if (!superseded.has(run)) this.channel.send(idOf(run), event, payload)
  }
}

/** Where the configs of plugins are kept, as the kernel reaches it: by plugin id. */
export interface PluginConfigs {
  /** A copy of what the plugin has saved; empty when it has saved nothing. */
  get(id: string): Record<string, unknown>
  /** Saves it in place of what was there. Rejects what is not an object of plain data. */
  set(id: string, value: unknown): Promise<void>
}

/**
 * `ctx.config` as plugins see it: the plugin's own settings, kept with the app's data from one
 * start to the next (the `config` of the plugin in plugins.json, which is also what `apply` is
 * handed as its second argument).
 */
export class ConfigService extends Service {
  private configs: PluginConfigs

  constructor(ctx: Context, configs: PluginConfigs) {
    super(ctx, 'config')
    this.configs = configs
  }

  /** What the plugin has saved, as it is now: a copy, read anew at every call. */
  get(): Record<string, unknown> {
    return this.configs.get(idOf(runOf(this.ctx)))
  }

  /**
   * Saves `value` in place of what was there: an object of plain data. What `get` returns changes
   * at once. Refused to a run of the plugin after which it was started again.
   */
  set(value: Record<string, unknown>): Promise<void> {
    const run = runOf(this.ctx)
    return askedBy(idOf(run), async () => {
      if (superseded.has(run)) throw new Error('The plugin was started again: an earlier run cannot save its config any more')
      await this.configs.set(idOf(run), value)
    })
  }
}

/** `ctx.trace` as plugins see it: a look at what passes between the app and the models. */
export class TraceService extends Service {
  private registry: TraceRegistry

  constructor(ctx: Context, registry: TraceRegistry) {
    super(ctx, 'trace')
    this.registry = registry
  }

  /**
   * Has `observer` told of every request and its reply, once the reply has ended or failed, for
   * as long as the calling plugin is enabled. Returns the function that stops it early. While any
   * plugin watches, the app makes a record of each request and asks the service for its cost.
   */
  observe(observer: ExchangeObserver): () => void {
    return give(this.ctx, 'trace observer', (name) => this.registry.observe(ofPlugin(name, observer), name))
  }
}

/**
 * `ctx.chat` as plugins see it (plugin-chat.ts, GitHub issue #3): a message written into a
 * conversation under a name of the plugin's own, and what is said in the conversations. What a
 * plugin writes is kept with its id, which it cannot choose: the one the app knows it by. The
 * registry is held in the class's closure and not on the service, which plugins can read every
 * property of: through it, a plugin could write under another plugin's id, or into a conversation
 * as the user.
 */
function chatService(registry: ChatRegistry) {
  return class ChatService extends Service {
    constructor(ctx: Context) {
      super(ctx, 'chat')
    }

    /**
     * Writes a message into a conversation, or the one open on the page; while that conversation is
     * at work, once its turn is over. Refused as soon as the plugin is being stopped: then nothing
     * new is said in its name, whatever of it still goes on.
     */
    append(message: { conversation?: string; name: string; text: string }): Promise<ChatAppended> {
      const run = runOf(this.ctx)
      return askedBy(idOf(run), async () => {
        if (run.uid === null) throw new Error('The plugin is switched off')
        return registry.append(idOf(run), message)
      })
    }

    /** Has `listener` told of every message said in the conversations, and of every turn's end, for as long as the calling plugin is enabled. Returns the function that stops it early. */
    observe(listener: ChatObserver): () => void {
      return give(this.ctx, 'chat listener', (name) => registry.observe(ofPlugin(name, listener), name))
    }
  }
}
export type ChatService = InstanceType<ReturnType<typeof chatService>>

/** For a kernel that was given nowhere to keep configs: they last as long as the kernel does. */
function configsInMemory(): PluginConfigs {
  const kept = new Map<string, Record<string, unknown>>()
  return {
    get: (id) => structuredClone(kept.get(id) ?? {}),
    set: async (id, value) => void kept.set(id, structuredClone(value) as Record<string, unknown>)
  }
}

/**
 * What the people who write plugins are told the services are (types/starbench-plugin.d.ts) has
 * to be what they are. Nothing here runs: a change to a service that breaks the promise makes
 * `Given` stop fitting `Promised`, and the compiler says so.
 */
type Promised = Pick<PluginContext, 'tools' | 'sampling' | 'ui' | 'config' | 'trace' | 'chat'>
type Given = {
  tools: Pick<ToolsService, 'register'>
  sampling: Pick<SamplingService, 'provide' | 'plain'>
  ui: Pick<UiService, 'handle' | 'send'>
  config: Pick<ConfigService, 'get' | 'set'>
  trace: Pick<TraceService, 'observe'>
  chat: Pick<ChatService, 'append' | 'observe'>
}
type Fits<A extends B, B> = A
export type PromisedServices = Fits<Given, Promised>

export interface Kernel {
  root: Context
  /** Stops every plugin and service. */
  dispose(): Promise<void>
}

/**
 * Without a `sampling` registry the service is there all the same, and what plugins give it
 * goes nowhere; the same holds for a `channel` to their interfaces, for a `trace` nobody feeds,
 * for a `chat` that was never told where conversations are, which refuses to write, and for
 * `configs`, which are then kept in memory only.
 */
export async function createKernel(services: {
  tools: ToolRegistry
  sampling?: SamplingRegistry
  channel?: PluginChannel
  configs?: PluginConfigs
  trace?: TraceRegistry
  chat?: ChatRegistry
}): Promise<Kernel> {
  const root = new Context()
  await root.plugin(ToolsService, services.tools)
  await root.plugin(SamplingService, services.sampling ?? new SamplingRegistry())
  await root.plugin(UiService, services.channel ?? new PluginChannel())
  await root.plugin(ConfigService, services.configs ?? configsInMemory())
  await root.plugin(TraceService, services.trace ?? new TraceRegistry())
  await root.plugin(chatService(services.chat ?? new ChatRegistry()))
  return { root, dispose: () => root.fiber.dispose() }
}
