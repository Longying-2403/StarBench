// Which tabs with a new feature the person has opened (shared/news.ts says which there are): kept in
// news.json in the app's data folder, so that a dot stays until its tab is opened, and does not come
// back after that. No dot after a first start, where everything is new; none either after going back
// to an older build.

import syncFs from 'node:fs'
import path from 'node:path'
import { KeptFile } from './json-file.ts'
import type { KeptFileTold } from './json-file.ts'
import { NEWS, isNewsPlace, unseenPlaces } from '../shared/news.ts'
import type { BuildNews, NewsOpened, NewsPlace, NewsSeen, NewsState } from '../shared/news.ts'
import { buildName, buildOfTag } from '../shared/update.ts'
import type { Build } from '../shared/update.ts'

/**
 * Whether the app was used in this data folder before it was started this time: its settings are
 * there, or a saved conversation. Undefined where that cannot be told. Asked before anything of this
 * start can write either, so that a first start is not taken for an update.
 */
export function usedBefore(dataFolder: string): boolean | undefined {
  try {
    syncFs.lstatSync(path.join(dataFolder, 'settings.json'))
    return true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return undefined
  }
  try {
    return syncFs.readdirSync(path.join(dataFolder, 'sessions')).some((name) => name.endsWith('.json'))
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? false : undefined
  }
}

/** What the file says, as far as it says it in the way this app writes it. Anything else in it is passed over. */
function seenIn(value: Record<string, unknown>): NewsSeen {
  const tag = typeof value.tag === 'string' && buildOfTag(value.tag) ? value.tag : undefined
  const opened: NewsOpened[] = []
  if (Array.isArray(value.opened)) {
    for (const item of value.opened as unknown[]) {
      if (typeof item !== 'object' || item === null) continue
      const { place, tag: when } = item as { place?: unknown; tag?: unknown }
      if (isNewsPlace(place) && typeof when === 'string' && buildOfTag(when)) opened.push({ place, tag: when })
    }
  }
  return tag ? { tag, opened } : { opened }
}

export interface NewsKeeperOptions {
  /** news.json in the app's data folder. */
  file: string
  /** The build that is running. Undefined for a version that is not three numbers: nothing is new then. */
  running: Build | undefined
  /** Whether the app was used in this data folder before (`usedBefore`), as it started. */
  usedBefore: boolean | undefined
  /** What is new in each build; tests give their own. */
  news?: readonly BuildNews[]
  /** Other times to wait for the file, for tests. */
  kept?: KeptFileTold
}

/** Which tabs bear a dot for a new feature, and the person's opening of them. */
export class NewsKeeper {
  private readonly file: KeptFile
  private readonly running: Build | undefined
  /** The tag of the running build: "v0.1.0-r.17". */
  private readonly tag: string | undefined
  private readonly usedBefore: boolean | undefined
  private readonly news: readonly BuildNews[]
  /** What was read of the file. Null where there is none: until it is known whether the app was used before. */
  private kept: NewsSeen | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(opts: NewsKeeperOptions) {
    this.running = opts.running
    this.tag = opts.running ? `v${buildName(opts.running)}` : undefined
    this.usedBefore = opts.usedBefore
    this.news = opts.news ?? NEWS
    this.file = new KeptFile(opts.file, {
      ...opts.kept,
      // A broken file is kept beside it, and then written over at once (KeptFile): as if all had been seen, so that no dot comes of it.
      take: (value, broken) => {
        this.kept = broken ? this.allSeen() : value === undefined ? null : seenIn(value)
      },
      text: () => JSON.stringify(this.kept ?? this.allSeen(), null, 2)
    })
  }

  /** The tabs that bear a dot. None while the file cannot be read. */
  state(): Promise<NewsState> {
    return this.inLine(async () => ({ places: await this.unseen() }))
  }

  /** The person opened a tab: its dot goes. Resolves with the tabs that still bear one. */
  seen(place: unknown): Promise<NewsState> {
    return this.inLine(async () => {
      const before = await this.unseen()
      if (!isNewsPlace(place) || !before.includes(place) || !this.kept || !this.tag) return { places: before }
      const left = before.filter((p) => p !== place)
      // Once nothing is left, all of it counts as seen, up to the running build.
      this.kept = left.length > 0 ? { ...this.kept, opened: [...this.kept.opened.filter((o) => o.place !== place), { place, tag: this.tag }] } : this.allSeen()
      await this.write()
      return { places: left }
    })
  }

  private async unseen(): Promise<NewsPlace[]> {
    if (!this.running || !(await this.file.read())) return []
    if (this.kept === null) {
      // No file: a first start in this data folder, or a folder used before the app kept this.
      if (this.usedBefore === undefined) return []
      if (!this.usedBefore) {
        this.kept = this.allSeen()
        await this.write()
        return []
      }
      // Nothing of what is new was seen. Written down once a tab is opened.
      this.kept = { opened: [] }
    }
    return unseenPlaces(this.running, this.kept, this.news)
  }

  private allSeen(): NewsSeen {
    return this.tag ? { tag: this.tag, opened: [] } : { opened: [] }
  }

  /** Where it cannot be written, the log says so: what was opened counts for as long as the app runs, all the same. */
  private async write(): Promise<void> {
    try {
      await this.file.write()
    } catch (err) {
      console.error('[news] news.json was not written:', err instanceof Error ? err.message : err)
    }
  }

  /** One at a time: what was opened is written before the next is asked. */
  private inLine<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work)
    this.queue = next.catch(() => undefined)
    return next
  }
}

/** What the main process's IPC needs of `ipcMain`. */
interface Handles {
  handle(channel: string, listener: (event: unknown, ...args: any[]) => unknown): void
}

/** The page's way to the dots: which tabs bear one, and that one was opened. */
export function registerNewsIpc(ipc: Handles, news: NewsKeeper): void {
  ipc.handle('news:state', () => news.state())
  ipc.handle('news:seen', (_e, place: unknown) => news.seen(place))
}
