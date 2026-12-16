import { ui } from './ui-text.ts'
// What the person is told where a file the app keeps its own data in cannot be read for now, or is
// broken (main/json-file.ts): another program holds it, as a virus scanner or a backup does for a
// moment, or the computer lost its power while it was written. Used by the main process, which
// finds that out, and by the page, which shows it. Nothing here reads a file.

/** The app's own files, apart from those of the conversations. */
export type OwnFile = 'settings' | 'plugins' | 'memory' | 'usage' | 'updates' | 'mcp' | 'connectors'

/** A file that was broken, with what came of it. */
export interface BrokenFile {
  /** Not that of MCP: the person edits it as text, and so can put it right. */
  file: Exclude<OwnFile, 'mcp'>
  /** The file beside it in which what it held is kept. */
  kept: string
  /** The app knew what it had held, and wrote that down again: nothing of it was lost. */
  restored?: true
}

/** How it stands with them, as the page is told. */
export interface OwnFilesState {
  /** Conversations whose most recent checkpoint failed, by id and display title. */
  unsaved?: { id: string; title: string }[]
  /** Those that cannot be read for now. */
  unread: OwnFile[]
  /** How many conversations are missing from the list because their files cannot be read for now: all of them where their folder cannot be. */
  sessions: number | 'all'
  /** Those that were found to be broken since the app was started, in that order. */
  broken: BrokenFile[]
}

/** The page's way to it. */
export interface OwnFilesApi {
  state(): Promise<OwnFilesState>
  onState(listener: (state: OwnFilesState) => void): () => void
  /** Points out in its folder what is kept of a broken file. `kept` is as it was told. */
  show(kept: string): Promise<void>
  /** Opens the folder the app keeps its data in. */
  openFolder(): Promise<void>
}

const NAMES: Record<OwnFile, string> = {
  get settings() { return ui('设置文件（settings.json）') },
  get plugins() { return ui('插件的设置文件（plugins.json）') },
  get memory() { return ui('记忆的设置文件（memory 文件夹里的 settings.json）') },
  get usage() { return ui('用量记录（usage.json）') },
  get updates() { return ui('检查更新的记录（updates.json）') },
  get mcp() { return ui('MCP 的设置文件（mcp.json）') },
  get connectors() { return ui('连接器的设置文件（connectors.json）') }
}

/** Who may hold a file. */
export const HELD = "可能正被别的程序占用，比如杀毒、备份或同步软件"

/** What comes before why a change was not saved. The page says that in the corner of the window. */
export const NOT_SAVED = "没有保存："

/** Why a change was not made: the file cannot be read, or not be written, just now. */
export const notSaved = (file: OwnFile): string => ui('{0}{1}现在用不了，{2}。原来的内容没有变，请稍后再试。', NOT_SAVED, NAMES[file], ui(HELD))

/** Why nothing can be told of a file for now. `why` is what the system says. */
export const notRead = (file: OwnFile, why?: string): string => ui('{0}现在读不到，{1}。里面的内容没有变。{2}', NAMES[file], ui(HELD), why ? `
${why}` : '')

/** Why nothing is done with a broken file: what it holds cannot be kept beside it. */
export const notKept = (file: OwnFile, why: string): string => ui('{0}坏了，原来的内容又没能另存，所以没有改动它：{1}', NAMES[file], why)

/** Said of a conversation whose file cannot be read, changed or deleted just now. */
const heldSession = '这个对话还在，只是它的文件暂时打不开，{0}。文件没有改动，请稍后再试。'
export const SESSION_HELD = heldSession.replace('{0}', HELD)
export const sessionHeldText = (): string => ui(heldSession, ui(HELD))

/** Said in place of the conversations while their folder cannot be looked into, rather than that there are none. */
export const NOT_LISTED = "对话暂时读不到，读到后会自动列出来。"

/** What comes before why a message did not go into its conversation. The page gives the message back then. */
export const UNSENT = "消息没有发送。"

/**
 * What comes before why a message did not go where its conversation is at work already: a turn of
 * it had begun, or was about to, that the page had not heard of. The page gives the message back
 * and takes the conversation for at work from then on, as it is.
 */
export const AT_WORK = "对话正在工作。"

/** These IPC prefixes are fixed, even when the explanation following one is localized. */
export const reasonAfter = (message: string, prefix: typeof UNSENT | typeof NOT_SAVED | typeof AT_WORK): string | undefined =>
  message.startsWith(prefix) ? message.slice(prefix.length) : undefined

/**
 * Why a message was turned down before anything of it was saved, with the mark that has the page
 * give it back to the person (A30). One that has a mark of its own keeps that one.
 */
export const unsentWith = (why: string): string => ([UNSENT, AT_WORK, NOT_SAVED].some((mark) => why.startsWith(mark)) ? why : UNSENT + why)

/** Said of one whose file is broken. It is left as it is. */
export const SESSION_BROKEN = "这个对话的文件坏了，读不出里面的内容。文件没有改动，还在应用数据文件夹的 sessions 里。"

/**
 * Why a note of the memory was not made one for this computer only: that it is one from now on is
 * written down before the note is changed, in a file of the memory's own (main/memory-tightened.ts),
 * and that file cannot be read or written just now. It is not one of the `OwnFile`s: the person
 * is told of it only where it matters, here and where a message waits for it (memory-history.ts).
 * A sentence of its own, without `NOT_SAVED` before it: the page shows why a note was not changed
 * as it is told.
 */
export const noteNotKeptBackText = (): string => ui('这条记忆没有改动：要把它改成「仅本地」，应用得先在一个文件里记下来（memory 文件夹里的 tightened.json），这个文件现在用不了，{0}。请稍后再试。', ui(HELD))

/** Said of a note of the memory that cannot be read for now, on its page. */
export const noteHeldText = (): string => ui('这条记忆还在，只是它的文件暂时打不开，{0}。文件没有改动，请稍后再试。', ui(HELD))

/** A move can be requested from the memory page or by a model's tool call. */
export const NOTE_MOVE_ERRORS = {
  page: {
    get occupied() { return ui('要移过去的地方已经有一个同名的文件，这次没有移动。请在记忆页看一下全局和工作区两边的记忆，处理掉重名的再试。') },
    get changed() { return ui('这条记忆刚才又被改过，这次没有移动。请看过现在的内容再试。') }
  },
  model: {
    occupied: 'A file with the same name already exists at the destination. Ask the user to resolve the duplicate before retrying.',
    changed: 'The source note has changed. Read its current version before retrying.'
  }
}

/** What it means until a file can be read, in the order it is said in. Of the others nothing needs to be said until the person wants to change something. */
const UNTIL_READ = {
  get plugins() { return ui('插件还没有启动') },
  get memory() { return ui('记忆按关闭处理') },
  get usage() { return ui('新的用量先记在内存里，之后再和以前的合并') },
  get mcp() { return ui('MCP 服务器还没有连接') },
  get connectors() { return ui('连接器还没有连接') }
} satisfies Partial<Record<OwnFile, string>>

/** The notice of what cannot be read for now. Null where there is nothing to say. */
export function unreadNotice({ unread, sessions }: Pick<OwnFilesState, 'unread' | 'sessions'>): { title: string; text: string } | null {
  const lines: string[] = Object.entries(UNTIL_READ).flatMap(([file, line]) => (unread.includes(file as OwnFile) ? [line] : []))
  if (sessions === 'all') lines.push(ui('对话还没有列出来'))
  else if (sessions > 0) lines.push(ui('列表里少了 {0} 个对话', sessions))
  if (lines.length === 0) return null
  return { title: ui('有文件暂时读不到'), text: ui('{0}。StarBench 会一直重试，读到后自动恢复。在那之前：\n{1}', ui(HELD), lines.map((line) => `· ${line}`).join('\n')) }
}

/** What was lost with a broken file, and what to do about it. */
const AFTER_BROKEN: Record<BrokenFile['file'], string> = {
  get settings() { return ui('设置文件坏了，已经换成默认设置。模型服务、API Key 和信任的文件夹等需要重新设置。') },
  get plugins() { return ui('插件的设置文件坏了，插件已经全部停用。需要的插件请重新启用和设置。') },
  get memory() { return ui('记忆的设置文件坏了，记忆已经关闭，记下的内容还在。重新启用前，请检查每个模型服务能不能用记忆。') },
  get usage() { return ui('用量记录坏了，从现在起重新统计。查询余额的开关和提醒金额需要重新设置。') },
  get updates() { return ui('检查更新的记录坏了，自动检查更新已经关闭。') },
  // The copy that is kept of it is said to hold a token, sealed: the person may want to delete it.
  get connectors() { return ui('连接器的设置文件坏了，连接器已经断开，需要重新连接。另存的那份文件里可能还有加密保存的令牌。') }
}

/** The notice of what was broken. Null where nothing was. */
export function brokenNotice(broken: readonly BrokenFile[]): { title: string; text: string } | null {
  if (broken.length === 0) return null
  const lines = broken.map(({ file, restored }) => (restored ? ui('设置文件坏了，已经用之前读到的设置恢复，没有丢东西。') : AFTER_BROKEN[file]))
  return { title: ui('有文件坏了，原来的内容已另存'), text: [...new Set(lines)].join('\n') }
}
