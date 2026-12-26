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
  },
  {
    tag: 'v0.1.0-r.18',
    // New on a tab: what the connector of the plugins page may write. Sending while the model works is on no tab, and is only listed.
    places: ['plugins/connectors'],
    lines: [
      '模型工作时也能发消息：它做完这一步就会看到；等不了可以点“立即发送”。',
      'GitHub 连接器可以写入了：要另外开启，每一次写入都会先问你。',
      '再另外允许以后，模型还可以用连接器合并 Pull Request，每一次合并也都会先问你。',
      '选“完全权限”的确认框开着时换了对话，不会再把另一个对话设成完全权限。',
      '合并 worktree 或撤回时，主文件夹被别的程序动过，会先停下来告诉你。',
      'DeepSeek 开着联网搜索时，模型以前常常只用搜索；现在应用会告诉它，连接器和别的工具也都能用。',
      '消息在发出前就被拒（例如模型服务用不了）时，写的字和附件会放回输入框，不会再丢。',
      '粘贴或拖进来的文件还没添加好就发送时，消息先不发，不会再丢下文件先发出去。'
    ]
  },
  {
    tag: 'v0.1.0-r.19',
    // None is on a tab of its own: what is new stands in the conversation and under the message box, or is gone by at a first start.
    places: [],
    lines: [
      'Claude 联网搜索的回答会标出来源，点开能看到是哪些网页。',
      '输入框下面会显示这个对话改动了多少行，点开能看改了哪几行。',
      '模型反复做同一件事、结果也一样时，会提醒它换个做法；读写文件还是一样就停下来，写明卡在哪里。',
      '第一次打开时，界面跟着系统的语言；已经在用的不变。',
      '一个对话里图片太多时，会少发较早的图片，自动再试，不再每发一句都报错。',
      'Claude 搜索网页很久时，回答不再停在一半：会自动接着写，还写不完就写明原因。',
      '界面用英文或繁体的，打开窗口时不会再先闪一下简体。',
      'Claude 和 Grok 联网搜索以后，上下文占用不再算得太高，对话不会太早被压缩。',
      '回答里直接写出的网址，后面紧跟中文时很少再连错。',
      'Opus 5.6 和 Sonnet 5.6 拒绝回答时，也可以由别的 Claude 模型接着答。'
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
