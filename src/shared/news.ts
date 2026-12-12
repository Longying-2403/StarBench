// What is new in a build, and where (the person's ask of 12-12): a blue dot on the tab of a new
// feature, and on the way to that tab in the sidebar, until the person has opened it; the build's
// fixes and other changes are listed on the About page, without a dot. Nothing here reads or writes
// a file: which tabs were opened is kept by main/news.ts.

import { buildOfTag, compareBuilds } from './update.ts'
import type { Build } from './update.ts'
import type { UiKey } from './ui-text.ts'

/**
 * The tabs a new feature can be on: those of the settings, and those of the plugins page. A tab that
 * is renamed or taken away is taken out here too (test/news.test.ts sees to that): a dot on a tab
 * that is not there could never be opened, and would stay in the sidebar.
 */
export const NEWS_PLACES = [
  'settings/model',
  'settings/usage',
  'settings/general',
  'settings/appearance',
  'settings/about',
  'plugins/plugins',
  'plugins/connectors',
  'plugins/mcp',
  'plugins/skills'
] as const
export type NewsPlace = (typeof NEWS_PLACES)[number]

export const isNewsPlace = (value: unknown): value is NewsPlace => typeof value === 'string' && (NEWS_PLACES as readonly string[]).includes(value)

/** What is new in one build. */
export interface BuildNews {
  /** The tag of its release: "v0.1.0-r.17". The About page links to the release's page by it. */
  tag: string
  /** The tabs its new features are on: each bears a dot until it is opened. A new feature that is on no tab of its own has none, and is only listed. */
  places: readonly NewsPlace[]
  /** What the About page lists of it, a sentence each: its new features first, then its fixes and other changes. */
  lines: readonly UiKey[]
}

/** Every build that has something to tell, oldest first. One without an entry shows no dot and no list. */
export const NEWS: readonly BuildNews[] = [
  {
    tag: 'v0.1.0-r.17',
    // New on a tab of its own: the list on the About page itself, and the connectors of the plugins page.
    places: ['settings/about', 'plugins/connectors'],
    lines: [
      '更新以后，有新功能的页面会标一个蓝点。修复和其他改动列在这里。',
      '插件页新增“连接器”：连上 GitHub 后，模型可以读你的仓库、Issue 和 Pull Request。',
      '回答里看不见的字符会标出来。',
      '回答里带行号的文件链接能打开了。',
      '合并或撤回时有文件被别的程序占用，会照实告诉你。',
      'Git for Windows 太旧时，会提醒你更新。',
      '简体界面里还是英文的提示，补上了简体。'
    ]
  }
]

/** A tab the person opened, and the build that was running then: the dots of that build and of those before it are gone from it. */
export interface NewsOpened {
  place: NewsPlace
  tag: string
}

/** What is kept of what the person has seen of what is new. */
export interface NewsSeen {
  /**
   * The newest build of which every new feature was opened, or that was running when the app was
   * first started. Absent where nothing is known to have been seen: in a data folder that was used
   * before the app kept this.
   */
  tag?: string
  /** The tabs opened since, of the builds after that one. */
  opened: readonly NewsOpened[]
}

/** What the page is told: the tabs that bear a dot. */
export interface NewsState {
  places: NewsPlace[]
}

const builtOf = (tag: string): Build | undefined => buildOfTag(tag)

/**
 * The tabs that bear a dot: those of the new features of every build after the one seen, up to the
 * one running, less the tabs opened since in a build as new as that feature's or newer. None after
 * going back to an older build than one that was seen.
 */
export function unseenPlaces(running: Build, seen: NewsSeen, news: readonly BuildNews[] = NEWS): NewsPlace[] {
  const after = seen.tag === undefined ? undefined : builtOf(seen.tag)
  const unseen = new Set<NewsPlace>()
  for (const entry of news) {
    const build = builtOf(entry.tag)
    if (!build || compareBuilds(build, running) > 0) continue
    if (after && compareBuilds(build, after) <= 0) continue
    for (const place of entry.places) {
      const opened = seen.opened.some((o) => {
        const when = o.place === place ? builtOf(o.tag) : undefined
        return when !== undefined && compareBuilds(when, build) >= 0
      })
      if (!opened) unseen.add(place)
    }
  }
  return NEWS_PLACES.filter((place) => unseen.has(place))
}

/** What is new in the build that is running, for the About page. */
export function newsOf(running: Build, news: readonly BuildNews[] = NEWS): BuildNews | undefined {
  return news.find((entry) => {
    const build = builtOf(entry.tag)
    return build !== undefined && compareBuilds(build, running) === 0
  })
}
