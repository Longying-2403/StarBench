import { Fragment, useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ABOUT } from '../../shared/about.ts'
import type { Again } from '../../shared/again.ts'
import type { Attachment, ImageAttachment, TextAttachment } from '../../shared/attachments.ts'
import { keptModel, modelNotResumed, modelToResume } from '../../shared/conversation-model.ts'
import { isReservedToolName } from '../../shared/connectors.ts'
import { folderKey, workspaceName } from '../../shared/folders.ts'
import { hasHidden } from '../../shared/hidden-chars.ts'
import { DEFAULT_PERMISSION_MODE, VIEW_ONLY_RESULT, runsOnItsOwnPart } from '../../shared/permissions.ts'
import type { PermissionMode } from '../../shared/permissions.ts'
import type { EnterKey } from '../../shared/shortcuts.ts'
import { formatShare, formatTokens } from '../../shared/stats.ts'
import { CHATGPT_USAGE_URL, isLocalAddress, notReadyText } from '../../shared/types.ts'
import type {
  AskFirst,
  CompactionMark,
  FolderTrust,
  ModelInfo,
  PermissionDecision,
  PermissionCall,
  ProviderInfo,
  ReasoningEffort,
  Sent,
  Session,
  SessionIcon,
  SessionSummary,
  Settings,
  ToolCall,
  WaitingMessage,
  WorkspaceRemoval
} from '../../shared/types.ts'
import { selectUiLanguage, ui } from '../../shared/ui-text.ts'
import { AnswerText, problemWith } from './AnswerText.tsx'
import { AttachmentRow } from './Attachments.tsx'
import { AttachmentViewer } from './AttachmentViewer.tsx'
import { backWhy } from './box-back.ts'
import { CitedList } from './Cited.tsx'
import { Composer } from './Composer.tsx'
import type { Returned } from './Composer.tsx'
import { FolderMenu } from './FolderMenu.tsx'
import { ChevronRightIcon, FolderIcon, PromptIcon, StarIcon, WarningIcon } from './icons.tsx'
import { AT_WORK, UNSENT, reasonAfter } from '../../shared/own-files.ts'
import { whenExact, whenText } from '../../shared/when.ts'
import { answerOf, hasAnswer, itemsFromSession, lastSummaryAt, turnEnds } from './items.ts'
import { groupSummary, grouped, opensByItself, runKind, toolRuns } from './tool-groups.ts'
import type { Item } from './items.ts'
import { leftGoes, saidTogether } from '../../shared/interject.ts'
import { LongMessage } from './LongMessage.tsx'
import { AskAgain, EditMessage, ReplyActions, SentActions } from './MessageActions.tsx'
import { ChangesPage } from './ChangesPage.tsx'
import { ChatTitle } from './ChatTitle.tsx'
import { MEMORY_DENIED_LABEL, MEMORY_TOOL_LABELS, MemoryNotice, MemorySensitiveBar, isSensitiveMemoryCall, memoryCallSummary } from './MemoryNotice.tsx'
import { MemoryPage } from './MemoryPage.tsx'
import type { MemoryScope } from '../../shared/memory.ts'
import { filesShown } from '../../shared/connector-writes.ts'
import { Notice } from './Notice.tsx'
import { WriteAskHead } from './WriteAsk.tsx'
import { PluginPanel, PluginRow, useAnnouncePlace } from './PluginUi.tsx'
import { PluginsPage } from './PluginsPage.tsx'
import { PromptDialog } from './PromptDialog.tsx'
import { SettingsPage } from './Settings.tsx'
import { useOldGitNotice } from './OldGit.tsx'
import type { SettingsTab } from './Settings.tsx'
import { Sidebar } from './Sidebar.tsx'
import { StatusRow } from './StatusRow.tsx'
import { TipLayer } from './Tips.tsx'
import { ToastStack, notify, toasts } from './Toasts.tsx'
import type { ToastInput } from '../../shared/toasts.ts'
import { BalanceNotices } from './Balance.tsx'
import { balanceServiceOf } from '../../shared/usage.ts'
import { newerBuild, useUpdateNotice, useUpdates } from './UpdateCheck.tsx'
import { LinkAsk } from './LinkAsk.tsx'
import { Shown } from './Shown.tsx'
import { useTextLook } from './TextLook.tsx'
import { TrustDialog } from './TrustDialog.tsx'
import { folderTrusted, useTrustCount } from './trust-count.ts'
import { TurnRail } from './TurnRail.tsx'
import { useUncaught } from './Uncaught.tsx'
import { uiNodes, useUiLanguage } from './ui-nodes.tsx'
import { EMPTY_VIEW, draftKey, goingOf, unseenIds, viewsReducer, workingIds } from './views.ts'
import { SettingsUnread, sayFailure, useFirstSettings, useOwnFileNotices } from './OwnFiles.tsx'
import { errorText, isWindows, useNow } from './util.ts'
import { leftNotice, notAllowedText, suggestWorktreeName, uncheckedWords, worktreeOfFolder } from '../../shared/worktree.ts'
import type { Kept, MergeRecord, RepoInfo, WorktreeInfo, WorktreeState } from '../../shared/worktree.ts'
import { DiscardDialog, GitDialog, MergeLine, WorktreePlace, WorktreeSwitch, discardWords, mergeNotice, nameIsFree, undoNotice } from './Worktree.tsx'
import { worktreesApi } from './worktree-api.ts'

const api = window.harness
const LAST_WORKSPACE_KEY = 'lastWorkspace'
/** What the notice about the ChatGPT plan is known by, so that there is one of it at most. */
const PLAN_NOTICE = 'chatgpt-plan'
/** And the one about a conversation that could not be opened. */
const NOT_OPENED = 'not-opened'
/** And the one about a conversation that does not go on with its own model. */
const NOT_RESUMED = 'model-not-resumed'
/**
 * While the app is asked for the model of a conversation that was just opened, or of a new chat,
 * the page shows the one from before. The answer takes a moment as a rule. Where it takes longer
 * than the first of these, the message box is held, so that nothing is written for a model that
 * is not the one shown; after the second the box is let go whatever came of it, so that it is
 * never held for good.
 */
const MODEL_ASKED_MS = 300
const MODEL_HELD_MS = 10_000

function readLastWorkspace(): string {
  try {
    return localStorage.getItem(LAST_WORKSPACE_KEY) ?? ''
  } catch {
    return ''
  }
}

function parseArgs(call: ToolCall): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(call.arguments || '{}')
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** The one argument that best identifies a tool call at a glance. */
function callSummary(call: ToolCall): string {
  // A note of the memory reads as where it goes, its kind and what it says.
  const memory = memoryCallSummary(call)
  if (memory !== null) return memory
  const args = parseArgs(call)
  // Of a commit, the words it is made under.
  const value = args.command ?? args.path ?? args.pattern ?? args.name ?? args.message ?? ''
  return typeof value === 'string' ? value : ''
}

const TOOL_LABELS: Record<string, string> = {
  get load_skill() { return ui('加载 Skill') },
  get read_file() { return ui('读取文件') },
  get write_file() { return ui('写入文件') },
  get edit_file() { return ui('编辑文件') },
  get list_dir() { return ui('列出目录') },
  get search() { return ui('搜索') },
  get run_command() { return ui('执行命令') },
  // What a model has in a conversation that works in a worktree (main/worktree-tools.ts).
  get worktree_status() { return ui('查看 worktree 的状态') },
  get worktree_commit() { return ui('提交 worktree 里的改动') },
  get worktree_update() { return ui('把主文件夹的提交并进 worktree') },
  get worktree_resolve() { return ui('给冲突的文件选定保留哪一边') },
  get worktree_merge() { return ui('把 worktree 合并到主文件夹') }
}

/** Whether a call was given no argument at all: no text, or an object with nothing in it. */
function noArgs(text: string): boolean {
  if (!text.trim()) return true
  try {
    const parsed: unknown = JSON.parse(text)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) && Object.keys(parsed).length === 0
  } catch {
    return false
  }
}

/**
 * What is shown of a call's arguments: each by its name, the value as written or as JSON; with
 * none to name, the raw text, so that what cannot be read is still seen as it is. A call that was
 * given none has neither.
 * `files`: for a write through a connector, the files of a list are shown each by itself, the
 * path and then what the file is to say as text, so that it is read line by line and not as one
 * line of JSON (shared/connector-writes.ts, `filesShown`). A list of any other form stays as JSON.
 */
function shownArgs(call: ToolCall, files = false): { entries: [string, string][]; raw: string | null } {
  const entries = Object.entries(parseArgs(call))
  if (entries.length === 0) return { entries: [], raw: noArgs(call.arguments) ? null : call.arguments }
  return {
    entries: entries.flatMap(([key, value]): [string, string][] => {
      if (typeof value === 'string') return [[key, value]]
      const each = files && key === 'files' ? filesShown(value) : null
      if (each) return each.flatMap((file, at): [string, string][] => [[`files[${at}].path`, file.path], [`files[${at}].content`, file.content]])
      return [[key, JSON.stringify(value, null, 2)]]
    }),
    raw: null
  }
}

/** Whether what is shown of a call holds a character that would not show (shared/hidden-chars.ts). */
function hidesCharacters(call: ToolCall, files = false): boolean {
  const { entries, raw } = shownArgs(call, files)
  return [raw ?? '', ...entries.flat()].some(hasHidden)
}

/**
 * The folder a write of the app's own goes into where git or an editor runs commands from its
 * files by itself (shared/permissions.ts), for saying why such a write is asked about; null for
 * any other call. The main process also follows links, which the page cannot: there it may ask
 * without this to say why.
 */
function runsOnItsOwnTarget(call: ToolCall, workspace: string): string | null {
  if (call.name !== 'write_file' && call.name !== 'edit_file') return null
  const target = parseArgs(call).path
  return typeof target === 'string' ? runsOnItsOwnPart(workspace, target) : null
}

function ToolDetails({ call, files = false }: { call: ToolCall; files?: boolean }) {
  const { entries, raw } = shownArgs(call, files)
  if (raw !== null) {
    return (
      <pre className="code">
        <Shown text={raw} />
      </pre>
    )
  }
  // Said in words: an empty pair of braces reads as if something were missing.
  if (entries.length === 0) return <div className="hint">{ui('这次调用不带参数。')}</div>
  return (
    <>
      {entries.map(([key, value]) => (
        <div key={key} className="arg">
          <div className="arg-name">
            <Shown text={key} />
          </div>
          <pre className="code">
            <Shown text={value} />
          </pre>
        </div>
      ))}
    </>
  )
}

/**
 * How a tool call ended, judged from the result text the agent loop recorded for it. `held`: it
 * was kept from running, or stopped, by the person: their no, their stop, or the conversation
 * being set to view-only. That is their decision at work and not a failure, so it is shown as a
 * warning and not as an error.
 */
function toolStatus(output: string | undefined): { label: string; how: 'fine' | 'held' | 'failed'; cancelled?: true } {
  if (output === undefined) return { label: ui('运行中…'), how: 'fine' }
  if (output === 'The user denied this tool call.') return { label: ui('存取被拒'), how: 'held' }
  // Not run, and nobody was asked: the conversation is set to view-only.
  if (output === VIEW_ONLY_RESULT) return { label: ui('存取被拒（仅可查看）'), how: 'held' }
  // A command stopped part-way keeps the output it had and ends with the reason in brackets.
  if (output === 'Cancelled by user' || output.endsWith('[Cancelled by user]')) return { label: ui('已取消'), how: 'held', cancelled: true }
  if (/\[Timed out after \d+s\]$/.test(output)) return { label: ui('超时'), how: 'failed' }
  if (output.startsWith('Error:')) return { label: ui('失败'), how: 'failed' }
  return { label: ui('完成'), how: 'fine' }
}

function OriginalOutput({ view }: { view: import('../../shared/tool-view.ts').ToolView }) {
  const [page, setPage] = useState<import('../../shared/tool-view.ts').ResultPage | null>()
  const [busy, setBusy] = useState(false)
  const load = async () => {
    setBusy(true)
    try {
      setPage(await api.resultPage(view.sessionId, view.resultId, page?.next?.offset ?? 1, page?.next?.charOffset ?? 0))
    } catch {
      setPage(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="hint">
        {view.kind} · {view.bytes.toLocaleString()} B {!view.complete && ui('原文未完整保存')} {view.reason}
      </div>
      {view.digest && (!page || page.next) && (
        <button type="button" className="status-link" disabled={busy} onClick={load}>
          {page ? ui('继续查看原文') : ui('工具原文')}
        </button>
      )}
      {page && (
        <button type="button" disabled={busy} className="status-link" onClick={() => setPage(undefined)}>
          {ui('收起原文')}
        </button>
      )}
      {page === null && <div className="hint">{ui('无法读取已保存的原文')}</div>}
      {page && <pre className="code">{page.text}</pre>}
    </>
  )
}

function ToolCard({ item, faded }: { item: Extract<Item, { kind: 'tool' }>; faded: boolean }) {
  const told = toolStatus(item.output)
  const { how } = told
  // A note the person did not let the memory keep was not kept: their decision, said in those words.
  const status = how === 'held' && item.call.name === 'remember' && item.output === 'The user denied this tool call.' ? ui(MEMORY_DENIED_LABEL) : told.label
  return (
    <details className={`tool${how === 'failed' ? ' tool-failed' : how === 'held' ? ' tool-held' : ''}${faded ? ' faded' : ''}`}>
      <summary>
        <span className="tool-name">{TOOL_LABELS[item.call.name] ?? MEMORY_TOOL_LABELS[item.call.name] ?? item.call.name}</span>
        <span className="tool-summary">
          <Shown text={callSummary(item.call)} />
        </span>
        {/* Still shown here in full; the model is sent a line in its place. */}
        {item.cleared && <span className="tool-cleared">{ui('结果已清理')}</span>}
        <span className="tool-status">
          {how === 'held' && <WarningIcon />}
          {status}
        </span>
      </summary>
      <ToolDetails call={item.call} />
      {item.output !== undefined && (
        <div className="arg">
          <div className="arg-name">{ui('结果')}</div>
          {/* What came of a write through a connector can say back what a model wrote and what a
              server answered: shown with every character that would not show marked where it is. */}
          {item.viewV1?.kind!=='summary' && <pre className="code">{isReservedToolName(item.call.name) ? <Shown text={item.output} /> : item.output}</pre>}
          {item.viewV1 && <>
            {item.viewV1.text!==item.output && <details open={item.viewV1.kind==='summary'}><summary>{ui('模型输入内容')}</summary><pre className="code">{item.viewV1.text}</pre></details>}
            <OriginalOutput key={item.viewV1.resultId} view={item.viewV1}/>
          </>}
          {item.cleared && <div className="hint">{ui('为了给上下文腾出空间，这个结果已经不再发给模型；模型需要时会重新读取或执行。')}</div>}
        </div>
      )}
    </details>
  )
}

/**
 * The thinking of a reply, folded under 「思考过程」. It is open for a reply that came in while the
 * conversation was on screen, until the reply has words.
 */
function Reasoning({ item }: { item: Extract<Item, { kind: 'assistant' }> }) {
  return (
    <details className="reasoning" open={item.open && !item.text}>
      <summary>{ui('思考过程')}</summary>
      <div className="reasoning-body">{item.reasoning}</div>
    </details>
  )
}

/** What a run is made of: calls, and replies that are only thinking between them (`runKind`). */
type RunItem = Extract<Item, { kind: 'tool' | 'assistant' }>

/**
 * A run of calls of tools next to each other (tool-groups.ts). From three calls on it is one line:
 * how many calls, of which kinds, and how they ended; pressed, it shows the calls one under the
 * other, each its own line that opens as ever, with the thinking that came between them in its
 * place. Open by itself while its turn runs and where something in it failed or was held; once
 * the person opens or closes it, it stays as they left it. A shorter run shows its items as they
 * always were. The items keep their place among this component's children whichever it is (the
 * head's place is held even while there is none), so a call the person has opened stays open when
 * the run grows into a group.
 */
function ToolGroup({ items, faded, live }: { items: RunItem[]; faded: boolean; live: boolean }) {
  const [chosen, setChosen] = useState<boolean | null>(null)
  const calls = items.filter((item): item is Extract<Item, { kind: 'tool' }> => item.kind === 'tool')
  const isGroup = grouped(calls.length)
  const summary = groupSummary(
    calls.map((item) => {
      const told = toolStatus(item.output)
      return { label: TOOL_LABELS[item.call.name] ?? MEMORY_TOOL_LABELS[item.call.name] ?? item.call.name, how: told.how, cancelled: told.cancelled, running: item.output === undefined }
    })
  )
  const open = chosen ?? opensByItself(summary, live)
  // How the calls ended, where any did not end well: each count in the colour of its kind.
  const ended: ReactNode[] = []
  const tell = (className: string, text: string): void => {
    ended.push(
      <span key={className + ended.length} className={className}>
        {ended.length > 0 ? ' · ' : ''}
        {text}
      </span>
    )
  }
  if (summary.failed > 0) tell('tool-group-failed', ui('{0} 个失败', summary.failed))
  if (summary.denied > 0) tell('tool-group-held', ui('{0} 个存取被拒', summary.denied))
  if (summary.cancelled > 0) tell('tool-group-held', ui('{0} 个已取消', summary.cancelled))
  return (
    <div className={`tool-group${faded ? ' faded' : ''}`}>
      {isGroup && (
        <button type="button" className="tool-group-head" aria-expanded={open} onClick={() => setChosen(!open)}>
          <ChevronRightIcon />
          <span className="tool-name">{ui('{0} 个操作', calls.length)}</span>
          <span className="tool-summary">{summary.kinds.map(([label, n]) => `${label} ${n}`).join(' · ')}</span>
          <span className="tool-status">{live || summary.running ? ui('进行中…') : ended.length > 0 ? ended : ui('完成')}</span>
        </button>
      )}
      {(!isGroup || open) && (
        <div className={`tool-group-calls${isGroup ? ' tool-group-inside' : ''}`}>
          {items.map((item, i) =>
            item.kind === 'tool' ? (
              <ToolCard key={i} item={item} faded={false} />
            ) : (
              <div key={i} className="msg msg-assistant">
                <Reasoning item={item} />
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}

/** What the services' error codes for a search or page read mean; one not listed is shown as it came. */
const WEB_ERRORS: Record<string, string> = {
  get max_uses_exceeded() { return ui('这一步能用的搜索次数用完了') },
  get too_many_requests() { return ui('请求太频繁，服务暂时拒绝了') },
  get query_too_long() { return ui('搜索词太长') },
  get invalid_input() { return ui('服务认为输入无效') },
  get invalid_tool_input() { return ui('服务认为输入无效') },
  get unavailable() { return ui('搜索服务暂时不可用') },
  get url_not_accessible() { return ui('打不开这个网址') },
  get url_not_allowed() { return ui('这个网址不允许读取') },
  get url_too_long() { return ui('网址太长') },
  get unsupported_content_type() { return ui('不支持这种网页内容') }
}

/** A link in Markdown that shows `title` and leads to `url`, whatever either holds. */
const linkTo = (title: string, url: string): string => `[${title.replace(/[\\[\]]/g, '\\$&')}](<${url.replace(/[<>\s]/g, encodeURIComponent)}>)`

/**
 * Google's Search Suggestions for an answer that its search went into: a row of links to the same
 * searches on Google. Google's terms want them shown with the answer, as they came and with nothing
 * put between them and where they lead (Gemini API Additional Terms, "Grounding with Google
 * Search"), so they are not folded away with the search. The HTML is Google's and is drawn
 * unchanged, in a frame of its own that runs no script and cannot reach the page: all it can do
 * is ask for a link to be opened, which the app does in the browser. It follows the app's light
 * or dark look (设置 → 外观), as the page does.
 */
function SearchSuggestions({ html, faded }: { html: string; faded: boolean }) {
  // Google's suggestions are styles, drawings of their own and links. The frame fetches nothing:
  // a picture from the web would tell its server each time the conversation is opened, past the
  // rule that web pictures load only when pressed.
  const page = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="color-scheme" content="light dark"><base target="_blank"><style>html,body{margin:0;padding:1px;background:transparent;overflow:hidden}</style></head><body>${html}</body></html>`
  return <iframe className={`search-suggestions${faded ? ' faded' : ''}`} title={ui('Google 搜索建议')} sandbox="allow-popups" srcDoc={page} />
}

/**
 * A web search or page read that the model's service did by itself. Nothing ran on this
 * computer and nothing was asked: it says what the service told, and links the pages it found.
 * Its turn over (not `live`), one that never came to its end was cut off.
 */
function WebCard({ item, live, faded, workspace }: { item: Extract<Item, { kind: 'web' }>; live: boolean; faded: boolean; workspace: string }) {
  const { activity } = item
  const reading = activity.kind === 'open'
  const sources = activity.sources ?? []
  const underWay = reading ? ui('读取中…') : ui('搜索中…')
  const status = activity.status === 'running' ? (live ? underWay : ui('已中断')) : activity.status === 'failed' ? ui('失败') : ui('完成')
  const summary = reading ? (activity.url ?? activity.queries?.join(' · ') ?? '') : (activity.queries?.join(' · ') ?? '')
  return (
    <>
      <details className={`tool tool-web${activity.status === 'failed' ? ' tool-failed' : ''}${faded ? ' faded' : ''}`}>
        <summary>
          <span className="tool-name">{reading ? ui('读取网页') : ui('搜索网页')}</span>
          <span className="tool-summary">
            <Shown text={summary} />
          </span>
          <span className="tool-status">{status}</span>
        </summary>
        {activity.error && (
          <div className="arg">
            <div className="arg-name">{ui('原因')}</div>
            {/* A name of the service's choosing finds only the table's own entries, never what every object inherits. */}
            <div className="hint">{(Object.hasOwn(WEB_ERRORS, activity.error) ? WEB_ERRORS[activity.error] : undefined) ?? String(activity.error)}</div>
          </div>
        )}
        {sources.length > 0 && (
          <div className="arg web-sources">
            <div className="arg-name">{reading ? ui('读到的网页') : ui('找到 {0} 个网页', sources.length)}</div>
            <AnswerText text={sources.map((s) => `1. ${linkTo(s.title ?? s.url, s.url)}`).join('\n')} workspace={workspace} />
          </div>
        )}
        {activity.status !== 'running' && sources.length === 0 && !activity.error && <div className="hint">{ui('服务没有列出找到的网页。')}</div>}
      </details>
      {/* Not folded away with the search: Google wants these seen with the answer. */}
      {activity.suggestions && <SearchSuggestions html={activity.suggestions} faded={faded} />}
    </>
  )
}

/**
 * Whether the size of a compacted conversation is said as a share of the model's room: where
 * that room was known, and the conversation took a part of it worth naming. A conversation kept
 * small by a limit of the person's, in a model with room for a hundred times as much, is said in tokens.
 */
const inShares = (mark: CompactionMark): boolean => mark.window !== undefined && mark.before / mark.window >= 0.1

/**
 * A place where the conversation was compacted, or older pictures of it left out of what is sent:
 * a line across it that says what was done, and what a compaction saved. Where a summary was put
 * in the place of what stands above, the summary can be read.
 */
function MarkLine({ mark, workspace, faded }: { mark: CompactionMark; workspace: string; faded: boolean }) {
  const [open, setOpen] = useState(false)
  const { summary } = mark
  const history = summary?.decisionHistory
  const decisionStatus = (status?:string) => status==='withdrawn' ? ui('决定已撤销') :
    status==='pending' ? ui('待确认') : status==='confirmed' ? ui('已确认') :
    status==='historical' ? ui('历史版本') : ''
  const what = summary
    ? ui('以上 {0} 条消息已压缩为摘要', summary.covers)
    : mark.pictures
      ? ui('图片太多，较早的 {0} 张不再发给模型', mark.pictures)
      : ui('已清理 {0} 个较早的工具结果', mark.cleared ?? 0)
  const full = (tokens: number): string => (inShares(mark) && mark.window ? formatShare(Math.min(1, tokens / mark.window)) : formatTokens(tokens))
  // What is left is the app's guess until the service has counted it. Pictures are left out for what
  // one request may carry, not for room in the context, and what they weighed there is a poor guess: no numbers.
  const saved = mark.pictures ? undefined : `${full(mark.before)} → ${mark.rough ? ui('约 ') : ''}${full(mark.after)}${inShares(mark) ? '' : ui(' token')}`
  return (
    <div className={`compact${faded ? ' faded' : ''}`}>
      <div className="compact-line" role="separator" aria-label={saved ? ui('{0}，上下文占用 {1}', what, saved) : what}>
        <span className="compact-text">
          {what}
          {/* The numbers stay together where the line has to break. */}
          {saved && <> · <span className="compact-saved">{saved}</span></>}
          {mark.trigger && ' · ' + ({ auto: ui('自动压缩触发'), manual: ui('手动压缩触发'), retry: ui('超长重试触发') })[mark.trigger]}
          {mark.aboveTarget && ' · ' + ui('未达到压缩目标')}
        </span>
        {summary && (
          <button type="button" className="status-link" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
            {open ? ui('收起摘要') : ui('查看摘要')}
          </button>
        )}
      </div>
      {summary && open && (
        <div className="compact-summary">
          {summary.card ? <pre className="code">{JSON.stringify(summary.card,null,2)}</pre> : <AnswerText text={summary.text} workspace={workspace} />}
          {history && (
            <details className="decision-history">
              <summary>{ui('决策历史')} · {history.fields.length}</summary>
              <p className="hint">{ui('未解析 {0} · 省略字段 {1} · 交接约 {2} token', history.unresolved, history.omittedFields, history.tokens)}</p>
              {history.fields.map(field => (
                <details key={field.key}>
                  <summary>
                    {field.key} = {field.versions.at(-1)?.value ?? (decisionStatus(field.versions.at(-1)?.status) || ui('未解析'))}
                    {!field.sent && ' · '+ui('仅本机')}
                    {!!field.omitted && ' · '+ui('省略 {0} 版', field.omitted)}
                  </summary>
                  {field.versions.map(v => (
                    <pre key={v.version} className="code">
                      {v.previous && 'v'+v.previous+' → '}v{v.version} = {v.value ?? ui('未解析')}
                      {v.kind==='cancel' && ' · '+ui('已取消')}
                      {v.status && ' · '+decisionStatus(v.status)}
                      {v.from && ' · '+ui('引用 v{0}',v.from)}
                      {' · m'+v.source+'.'+v.line+'\n'+v.quote}
                    </pre>
                  ))}
                </details>
              ))}
            </details>
          )}
          <p className="hint">
            {uiNodes('这是模型现在看到的摘要，代替上面的消息。{0}{1}{2}{3}{4}', summary.said > 0 && ui('摘要后面还附有你说过的 {0} 条原话', summary.said), summary.said > 0 && summary.files > 0 && ui('，以及'), summary.said === 0 && summary.files > 0 && ui('摘要后面还附有'), summary.files > 0 && ui('读过、改过的 {0} 个文件的清单', summary.files), (summary.said > 0 || summary.files > 0) && ui('。'))}
          </p>
        </div>
      )}
    </div>
  )
}

/**
 * An error that comes with something to do about it. `detail` is what the service said, kept
 * small underneath for looking the problem up.
 */
function ErrorNotice({ title, text, detail, children }: { title: string; text: string; detail: string; children: ReactNode }) {
  return (
    <div className="msg error-notice" role="alert">
      <div className="error-notice-title">{title}</div>
      <div>{text}</div>
      <div className="error-notice-actions">{children}</div>
      <div className="error-notice-detail">{detail}</div>
    </div>
  )
}

/** When something in the conversation happened, under it: said from now, with the exact moment for whoever asks. */
function MessageTime({
  at,
  now,
  sent,
  plain,
  interjected,
  written,
  done,
  faded,
  actions
}: {
  /** None for a message kept before the app wrote times down: its row then holds only its buttons. */
  at: number | undefined
  now: number
  /** Under a message of the person, at the right like the message. */
  sent?: boolean
  /** The message went out as a plain chat, which is said in front of its time. */
  plain?: boolean
  /** The person sent it while the conversation was at work (插话), which is said in front of its time. */
  interjected?: boolean
  /** Under a message a plugin wrote into the conversation, which was written then, not sent or finished. */
  written?: boolean
  /** Where a turn ended, under the last thing of it: the row reaches up to that, for its button. */
  done?: boolean
  faded: boolean
  /**
   * Before the time of a message of the person: 重新发送, 修改 and 复制. After the time where a turn
   * ended: 复制 of what the model wrote in it. MessageActions.tsx; shown while what they are of is pointed at.
   */
  actions?: ReactNode
}) {
  return (
    <div className={`msg-time${sent ? ' msg-time-sent' : ''}${done ? ' msg-time-done' : ''}${faded ? ' faded' : ''}`}>
      {sent && actions}
      {plain && (
        <span className="badge msg-plain" data-tip={ui('这条消息是以纯对话发出的：没有给模型任何工具，也没有带 StarBench 的提示词、Skills 列表和记忆。')}>
          {ui('纯对话')}
        </span>
      )}
      {interjected && (
        <span className="badge msg-plain" data-tip={ui('这条是在模型工作途中发的，已经加进对话：模型的下一次请求就会读到它。')}>
          {ui('插话')}
        </span>
      )}
      {at !== undefined && <span data-tip={`${sent ? ui('发送于') : written ? ui('写入于') : ui('完成于')} ${whenExact(at)}`}>{whenText(at, now)}</span>}
      {!sent && actions}
    </div>
  )
}

function Transcript({
  items,
  workspace,
  running,
  providers,
  mergeFocus,
  onUndoMerge,
  onOpenSettings,
  enterKey,
  busy,
  onAgain,
  onOpenFile
}: {
  items: Item[]
  workspace: string
  /** A turn is under way: what the model has written of it so far is not finished, and has no time yet. */
  running: boolean
  /** The model services as they are set up: an error of a ChatGPT sign-in says which account it is of. */
  providers: readonly ProviderInfo[]
  /** The merge the person asked to see from its notice: its record opens and comes into view. `n` counts the askings. */
  mergeFocus: { id: string; n: number } | null
  /** Takes a merge of the conversation's worktree back. */
  onUndoMerge: (record: MergeRecord) => Promise<void>
  onOpenSettings: () => void
  /** What the Enter key does in the message box, and so where a message is changed (shared/shortcuts.ts). */
  enterKey: EnterKey
  /**
   * The conversation is at work: a turn, or a compaction the person asked for between turns (which
   * `running` leaves out, the last turn being over). Nothing is sent again until it is done.
   */
  busy: boolean
  /**
   * 重新发送 and 修改: the person's message of turn `again.turn`, which shows `again.said`, goes again as
   * `text` (shared/again.ts). False where it could not go then, and nothing was done.
   */
  onAgain: (again: Again, text: string, item: Extract<Item, { kind: 'user' }>) => boolean
  /** A file the person put with one of their messages, pressed there: to look at it, or to open it. */
  onOpenFile: (file: Attachment) => void
}) {
  // What stands above the last summary is no longer sent to the model. It stays, paler, for the person to read.
  const from = lastSummaryAt(items)
  // Under each message of the person, when it was sent; under the last thing of each turn, when the model had finished.
  const ends = turnEnds(items, running)
  const now = useNow(30_000)
  /** The turn of the message being changed (修改), and of the one whose 重新发送 waits for a yes. */
  const [editing, setEditing] = useState<number | null>(null)
  const [asking, setAsking] = useState<number | null>(null)
  /** The button the keyboard goes back to once the box or the question is given up; 复制 where that one is gone (above a summary). */
  const [backTo, setBackTo] = useState<{ turn: number; act: 'edit' | 'again' } | null>(null)
  useEffect(() => {
    if (!backTo) return
    const acts = document.querySelector(`.transcript .msg-acts[data-acts="${backTo.turn}"]`)
    const button = acts?.querySelector<HTMLButtonElement>(`[data-act="${backTo.act}"]`) ?? acts?.querySelector<HTMLButtonElement>('[data-act="copy"]')
    button?.focus()
    setBackTo(null)
  }, [backTo])
  // The turn of each message of the person, counted from 1 as the main process counts them.
  let counted = 0
  const turnAt = items.map((item) => (item.kind === 'user' ? ++counted : 0))
  const turns = counted
  // The turn each item belongs to: while `running`, the last one is under way.
  let seen = 0
  const turnOf = items.map((item) => (item.kind === 'user' ? ++seen : seen))
  // Calls of tools next to each other, with the thinking between them, are drawn by one ToolGroup
  // (tool-groups.ts), from three calls on as a group: its first item stands for the whole run, and
  // the others are drawn inside it. It goes by its turn and by its place among the runs of that
  // turn, as a message of the person goes by its turn, and by its first call: a summary put in
  // above it, or a cut by 重新发送 below it, does not draw it anew, and a run that is new in its
  // place starts as new.
  const runs = toolRuns(items.map(runKind))
  const runAt = new Map(runs.map((run) => [run.start, run]))
  const inRun = new Set(runs.flatMap((run) => Array.from({ length: run.end - run.start - 1 }, (_, k) => run.start + 1 + k)))
  const runKey = new Map<number, string>()
  const runsInTurn = new Map<number, number>()
  for (const run of runs) {
    const turn = turnOf[run.start]
    const place = runsInTurn.get(turn) ?? 0
    runsInTurn.set(turn, place + 1)
    const first = items[run.start]
    runKey.set(run.start, `tools-${turn}-${place}-${first.kind === 'tool' ? first.call.id : ''}`)
  }

  /** One item as it is drawn, with the moment a message of the person was sent under it. */
  const draw = (item: Item, faded: boolean, index: number): ReactNode => {
    const pale = faded ? ' faded' : ''
    if (item.kind === 'mark') return <MarkLine mark={item.mark} workspace={workspace} faded={faded} />
    if (item.kind === 'merge') return <MergeLine record={item.record} now={now} focus={mergeFocus?.id === item.record.id ? mergeFocus.n : 0} faded={faded} onUndo={onUndoMerge} />
    if (item.kind === 'user') {
      const turn = turnAt[index]
      const later = turns - turn
      const head = (
        <>
          {item.skill && <span className="chip chip-block">Skill · {item.skill}</span>}
          {item.attachments && <AttachmentRow files={item.attachments} sent onOpen={onOpenFile} />}
        </>
      )
      // The box and the question go once the message went; a message that could not go keeps what was written.
      const again = (text: string): void => {
        if (!onAgain({ turn, said: item.text }, text, item)) return
        setEditing(null)
        setAsking(null)
      }
      // A message that went into a summary while it was being changed keeps its box, with what was written, to be given up.
      if (editing === turn) {
        return (
          <EditMessage
            text={item.text}
            head={head}
            hasFiles={Boolean(item.attachments?.length)}
            later={later}
            enter={enterKey}
            busy={busy}
            summed={faded}
            onCancel={() => {
              setEditing(null)
              setBackTo({ turn, act: 'edit' })
            }}
            onSend={again}
          />
        )
      }
      return (
        <>
          {/* `data-turn`: where a turn begins, for the rail of the turns (TurnRail.tsx). */}
          <div className={`msg msg-user${pale}`} data-turn="">
            {head}
            {item.text && <LongMessage text={item.text} />}
          </div>
          {/* A message kept before times were written down has the row all the same, for its buttons. */}
          <MessageTime
            at={item.at}
            now={now}
            sent
            plain={item.plain}
            interjected={item.interjected}
            faded={faded}
            actions={
              <SentActions
                turn={turn}
                text={item.text}
                // Not while the conversation is at work, nor above a summary, which would have to go with it.
                mayAgain={!busy && !faded}
                onAgain={() => (later > 0 ? setAsking(turn) : again(item.text))}
                onEdit={() => {
                  setAsking(null)
                  setEditing(turn)
                }}
              />
            }
          />
          {asking === turn && !busy && !faded && (
            <AskAgain
              later={later}
              onGo={() => again(item.text)}
              onCancel={() => {
                setAsking(null)
                setBackTo({ turn, act: 'again' })
              }}
            />
          )}
        </>
      )
    }
    if (item.kind === 'assistant') {
      return (
        <div className={`msg msg-assistant${pale}`}>
          {item.reasoning && <Reasoning item={item} />}
          {item.text && <AnswerText text={item.text} workspace={workspace} cited={item.cited} />}
          {/* Once it is written: under words that still come it would move with every line. */}
          {item.cited && !item.open && <CitedList cited={item.cited} />}
        </div>
      )
    }
    if (item.kind === 'tool') return <ToolCard item={item} faded={faded} />
    if (item.kind === 'web') return <WebCard item={item} live={running && turnOf[index] === turns} faded={faded} workspace={workspace} />
    // What a plugin wrote (GitHub issue #3): under its name and the plugin's, never in the person's place.
    if (item.kind === 'plugin') {
      return (
        <>
          <div className={`msg msg-plugin${pale}`}>
            <div className="msg-plugin-who">
              <span className="msg-plugin-name">{item.name}</span>
              <span className="msg-plugin-from" data-tip={ui('这条消息是插件写进对话的，不是你发的，也不是模型的回答')}>
                {uiNodes('插件：{0}', item.plugin)}
              </span>
            </div>
            <AnswerText text={item.text} workspace={workspace} />
          </div>
          <MessageTime at={item.at} now={now} written faded={faded} />
        </>
      )
    }
    if (item.kind === 'notice') {
      return (
        <Notice className={`msg${pale}`} role="status">
          {item.text}
        </Notice>
      )
    }
    // Whose request it was: several ChatGPT accounts can be signed in, and the way out is that account's.
    const account = item.provider ? providers.find((p) => p.id === item.provider)?.account?.email : undefined
    const whose = account ? ui('账号 {0}：', account) : ''
    if (item.hint === 'chatgpt-usage') {
      return (
        <ErrorNotice title={ui('ChatGPT 套餐：已达到用量上限')} text={ui('{0}请到 ChatGPT 的设置里查看你的套餐用量，或者给这个应用设置的用量上限。', whose)} detail={item.message}>
          <a className="btn btn-primary" href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">
            {ui('管理用量')}
          </a>
        </ErrorNotice>
      )
    }
    if (item.hint === 'chatgpt-sign-in') {
      return (
        <ErrorNotice title={ui('ChatGPT 登录已失效')} text={ui('{0}需要重新用 ChatGPT 登录，才能继续使用套餐额度。', whose)} detail={item.message}>
          <button className="btn btn-primary" onClick={onOpenSettings}>
            {ui('打开设置重新登录')}
          </button>
        </ErrorNotice>
      )
    }
    return (
      <div className="msg msg-error" role="alert">
        {item.message}
      </div>
    )
  }

  return (
    <>
      {items.map((item, index) => {
        if (inRun.has(index)) return null
        const faded = index < from
        const run = runAt.get(index)
        if (run) {
          const members = items.slice(run.start, run.end).filter((one): one is RunItem => one.kind === 'tool' || one.kind === 'assistant')
          // A turn that ends on a call of the group has its time after the whole group.
          let ended: number | undefined
          for (let at = run.start; at < run.end && ended === undefined; at++) ended = ends.get(at)
          // Where in the group that turn ends: its 复制 takes what the model wrote in it up to there, as below.
          let endAt = run.start
          while (endAt < run.end - 1 && !ends.has(endAt)) endAt++
          return (
            <Fragment key={runKey.get(run.start)}>
              <ToolGroup items={members} faded={faded} live={running && turnOf[index] === turns} />
              {ended !== undefined && (
                <MessageTime at={ended} now={now} done faded={faded} actions={hasAnswer(items, endAt) ? <ReplyActions answer={() => answerOf(items, endAt)} /> : undefined} />
              )}
            </Fragment>
          )
        }
        const finished = ends.get(index)
        return (
          // A message of the person goes by its turn: a summary put in above it (a compaction) does
          // not draw it anew, and the box it is being changed in keeps what was written there.
          <Fragment key={item.kind === 'user' ? `turn-${turnAt[index]}` : index}>
            {draw(item, faded, index)}
            {/* Where a turn ends: when the model had finished the last thing it wrote in it. */}
            {/* With 复制 of what the model wrote in the turn, where it wrote words: put together when pressed. */}
            {finished !== undefined && (
              <MessageTime at={finished} now={now} done faded={faded} actions={hasAnswer(items, index) ? <ReplyActions answer={() => answerOf(items, index)} /> : undefined} />
            )}
          </Fragment>
        )
      })}
    </>
  )
}

function PermissionBar({
  call,
  earlier,
  workspace,
  onDecide
}: {
  call: PermissionCall
  /** What the conversation holds so far: the card for a write through a connector looks there for the same write. */
  earlier: readonly Item[]
  /** The folder of the conversation that asks: where its files are, and where a command runs. */
  workspace: string
  onDecide: (decision: PermissionDecision) => void
}) {
  // A write through a connector is asked about in its own way (WriteAsk.tsx): where it goes and what
  // it does stand above the arguments, and there is no answer that stands for the calls after it.
  // Drawn for a question the main process marked as one, whatever the tool is called.
  if (call.write) {
    return (
      <div className="permission permission-write" role="alertdialog" aria-label={ui('权限确认')}>
        <WriteAskHead call={call} mark={call.write} earlier={earlier.flatMap((item) => (item.kind === 'tool' ? [{ name: item.call.name, arguments: item.call.arguments, output: item.output }] : []))} />
        {hidesCharacters(call, true) && (
          <Notice role="alert">{ui('这次调用里有看不见的字符，已用红框标出。显示出来的内容可能和实际执行的不一样，看清楚再决定。')}</Notice>
        )}
        {/* The arguments as they are sent; of a list of files, each file by itself, to be read as text. */}
        <div className="permission-body">
          <ToolDetails call={call} files />
        </div>
        <div className="permission-actions">
          <button className="btn btn-primary" onClick={() => onDecide('allow')}>
            {ui('允许')}
          </button>
          <button className="btn" onClick={() => onDecide('deny')}>
            {ui('拒绝')}
          </button>
        </div>
      </div>
    )
  }
  // A note that looks sensitive is asked about in the memory's own words (MemoryNotice.tsx).
  if (isSensitiveMemoryCall(call)) return <MemorySensitiveBar call={call} onDecide={onDecide} />
  const label = TOOL_LABELS[call.name] ?? MEMORY_TOOL_LABELS[call.name]
  const runsCommands = runsOnItsOwnTarget(call, workspace)
  return (
    <div className="permission" role="alertdialog" aria-label={ui('权限确认')}>
      <div className="permission-title">{label ? ui('允许{0}？', label) : ui('允许调用工具 {0}？', call.name)}</div>
      <div className="hint" data-tip={workspace}>
        {uiNodes('工作文件夹：{0}', workspace || ui('（未选择）'))}
      </div>
      {hidesCharacters(call) && (
        <Notice role="alert">{ui('这次调用里有看不见的字符，已用红框标出。显示出来的内容可能和实际执行的不一样，看清楚再决定。')}</Notice>
      )}
      {runsCommands && (
        <Notice role="status">
          {uiNodes('要改的文件在 {0} 文件夹里。git 和编辑器会自己运行这类文件夹里写的命令（编辑器打开文件夹时就会运行 git），所以这类改动在“工作区内修改”模式下也会先问你。', runsCommands)}
        </Notice>
      )}
      <div className="permission-body">
        <ToolDetails call={call} />
      </div>
      <div className="permission-actions">
        <button className="btn btn-primary" onClick={() => onDecide('allow')}>
          {ui('允许')}
        </button>
        {/* What it lets through is said on it: every later call of this kind in this conversation, until the app starts again. */}
        <button className="btn" onClick={() => onDecide('always')} data-tip={ui('这个对话里之后同类的调用都直接放行，重启应用后恢复询问。')}>
          {ui('本次会话不再询问「{0}」', label ?? call.name)}
        </button>
        <button className="btn" onClick={() => onDecide('deny')}>
          {ui('拒绝')}
        </button>
      </div>
    </div>
  )
}

/**
 * The button for the person's own prompt, at the right end of the bar above the message box: it
 * is about every message to the models of the provider in use, not about the one being written.
 * Lit when a prompt is set, which changes every answer.
 */
function PromptButton({ settings, onOpen }: { settings: Settings | null; onOpen: () => void }) {
  /** What the person wrote for the models of the provider in use, if anything. */
  const prompt = settings?.providers.find((p) => p.id === settings.activeProviderId)?.prompt
  const text = !prompt ? ui('提示词：给当前模型服务写一段固定的要求') : prompt.replace ? ui('提示词：已设置，替换了内置提示') : ui('提示词：已设置，加在内置提示后面')
  return (
    // Does not wait for a folder or a model: what it sets counts from the next message, whenever that is.
    <button type="button" className="btn btn-small" aria-haspopup="dialog" aria-label={text} data-tip={text} data-set={prompt ? '' : undefined} disabled={!settings} onClick={onOpen}>
      <PromptIcon />
      <span>{ui('提示词')}</span>
    </button>
  )
}

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const uiLanguage = settings?.uiLanguage ?? api.openedIn
  useUiLanguage()
  useLayoutEffect(() => {
    selectUiLanguage(uiLanguage)
    document.documentElement.lang = uiLanguage
  }, [uiLanguage])
  useTextLook(settings?.textLook)
  /** The settings as they are now, for what reads them after waiting on something (`openSession`). */
  const settingsRef = useRef<Settings | null>(null)
  settingsRef.current = settings
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null)
  /** Counts saves made on the settings page. */
  const [saves, setSaves] = useState(0)
  /** What the main part of the window shows: the conversation, or a page lying over it: the plugins, the settings, the memory, or what the conversation has changed. */
  const [page, setPage] = useState<'chat' | 'plugins' | 'settings' | 'memory' | 'changes'>('chat')
  /** The file whose lines were asked for, on the page of the changes. */
  const [changesFocus, setChangesFocus] = useState<string | null>(null)
  /** The note the memory's page shows first: the one a notice above the message box was about. */
  const [memoryFocus, setMemoryFocus] = useState<{ id: string; scope: MemoryScope; workspace?: string } | null>(null)
  /** The person's own prompt for the provider in use is being edited. */
  const [showPrompt, setShowPrompt] = useState(false)
  /** A picture or a text file of a message of the person's, looked at in the window (AttachmentViewer.tsx). */
  const [viewing, setViewing] = useState<ImageAttachment | TextAttachment | null>(null)
  const closeViewer = useCallback(() => setViewing(null), [])
  /** The note shown once, after the first sign-in with ChatGPT plan usage. */
  const [welcome, setWelcome] = useState(false)
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [workspace, setWorkspace] = useState(readLastWorkspace)
  /** What the model may do without asking in the conversation on the page. A new chat starts by asking. */
  const [mode, setMode] = useState<PermissionMode>(DEFAULT_PERMISSION_MODE)
  /** The mode as the person set it last, for a message whose sending began before they changed it (`send`). */
  const modeRef = useRef(mode)
  modeRef.current = mode
  /**
   * The folder the person is asked about: may a model read it, where it leads now (`askTrust`)?
   * `told` is how it stands with the folder. `sending`: a message waits for the answer, in a
   * conversation with that permission mode.
   */
  const [trust, setTrust] = useState<{ folder: string; told: FolderTrust; sending?: PermissionMode; answer: (yes: boolean) => void } | null>(null)
  /** That question, until it is answered: the next one waits for it. */
  const asking = useRef<Promise<unknown> | null>(null)
  /** Counts the folders chosen for a new chat: of two chosen one right after the other, only the last is entered (`chooseWorkspace`). */
  const choices = useRef(0)
  /** How often the person said yes to a folder: what was turned down before is asked again then. */
  const trustCount = useTrustCount()
  /**
   * The messages that go back into the message box and are not in it yet, oldest first: one that
   * was not sent after all, one taken back while it waited, what was left when the work ended.
   * A list, and each is added to it: two can come back in the same moment (two are taken back,
   * or one comes back as another is turned down), and one place for the last of them lost the
   * first. The box takes them in (`returnedTaken`).
   */
  const [returned, setReturnedAll] = useState<readonly Returned[]>([])
  /** Gives a message back to the person, in the box: after those on their way there, never in place of one. */
  const setReturned = useCallback((message: Returned): void => setReturnedAll((now) => [...now, message]), [])
  /** The box holds these now. By what they are, not by how many: others can have come back since. */
  const returnedTaken = useCallback((taken: readonly Returned[]): void => setReturnedAll((now) => now.filter((one) => !taken.includes(one))), [])
  /**
   * The worktree the conversation on the page works in (shared/worktree.ts), and how it stands
   * against the main folder: asked for when the conversation is opened, when a turn of it ends,
   * and when its work is merged or a merge is taken back. No worktree for most conversations.
   */
  const [worktree, setWorktree] = useState<WorktreeInfo | null>(null)
  const [treeState, setTreeState] = useState<WorktreeState | null>(null)
  /** Why the state could not be asked for, in the words of whoever refused. */
  const [treeProblem, setTreeProblem] = useState('')
  /** What the folder of a new chat is to git: in a repository the chat can work in a worktree. Null until it is known, and once the conversation has begun. */
  const [repo, setRepo] = useState<RepoInfo | null>(null)
  /** Whether the new chat on the page is to work in a worktree, and the name the person gave it, if they gave one. */
  const [tree, setTree] = useState<{ on: boolean; name: string }>({ on: false, name: '' })
  /** The repository the person is being asked about: may git be run in it? */
  const [gitAsk, setGitAsk] = useState<string | null>(null)
  /** A merge the person asked for is under way. */
  const [merging, setMerging] = useState(false)
  /** The merge whose record is to open and come into view; `n` counts the askings, so that asking for the same one again counts. */
  const [mergeFocus, setMergeFocus] = useState<{ id: string; n: number } | null>(null)
  /**
   * The conversation being deleted whose worktree keeps it from going unasked, while the person is
   * asked about that: work that was not merged, files left in what was a worktree, their own lock,
   * or that nobody can tell what it holds. For that last one, also a whole workspace, with the
   * conversations that go with it.
   */
  const [discard, setDiscard] = useState<{ id: string; name: string; kept: Kept } | { folder: string; ids: string[]; kept: Exclude<WorkspaceRemoval, { kind: 'removed' }> } | null>(null)
  /**
   * What the page holds of each conversation: the one on show, and every other that is at work
   * (views.ts). Several can be at work at once, and each goes on being followed while another is
   * on show.
   */
  const [views, dispatchViews] = useReducer(viewsReducer, { [draftKey(0)]: EMPTY_VIEW })
  /** The chat on the page while it has no id yet. Each new chat gets a key of its own, so that one being sent stays apart from the next. */
  const [draft, setDraft] = useState(draftKey(0))
  const drafts = useRef(0)
  /** Which view is on show: that of the session on the page, or of the chat that has no id yet. */
  const pageKey = sessionId ?? draft
  const { items, running, compacting, betweenTurns, stats, changes, waiting, canSayNow, saidLater, left } = views[pageKey] ?? EMPTY_VIEW
  /** Both again for what runs later than this drawing of the page: an answer of the main process, an event. */
  const pageKeyRef = useRef(pageKey)
  pageKeyRef.current = pageKey
  const viewsRef = useRef(views)
  viewsRef.current = views
  /** Which page of the app is in front, for what hears of a conversation outside a drawing of the page. */
  const pageRef = useRef(page)
  pageRef.current = page
  /**
   * The conversations a message of this page is on its way to, by the key each had as it was sent:
   * known at once, where `running` is only what was last drawn (`send`).
   */
  const sending = useRef(new Set<string>())
  /** Counts the messages the page itself keeps, for names of their own (`interject`). */
  const keptCount = useRef(0)
  /** The names of what the page took of what was left: taken once, whatever is drawn just then (`takeLeft`). */
  const takenLeft = useRef(new Set<string>())
  /** Says in the conversation on show that something went wrong. */
  const complain = (message: string): void => dispatchViews({ type: 'event', key: pageKeyRef.current, event: { type: 'error', message }, onPage: true })
  /** The modes set here for conversations that are at work: their files hold them only once the turn is over. */
  const modesAtWork = useRef(new Map<string, PermissionMode>())
  /**
   * The questions waiting for an answer, by the session that asked. A question waits with its
   * session whether that is on the page or not: going back to the session shows it again, and a
   * question is never shown with another session's conversation.
   */
  const [prompts, setPrompts] = useState<Record<string, { id: string; call: PermissionCall }>>({})
  const permission = sessionId ? (prompts[sessionId] ?? null) : null

  // The components of plugins are told which conversation is on the page, and which model it talks to.
  useAnnouncePlace(sessionId, workspace, running, settings)
  // A newer build that a look of the app's own finds is said in the corner of the window.
  useUpdateNotice()
  // So is a Git for Windows on this computer that is older than the one with the security fixes.
  useOldGitNotice()
  // So is what failed in the main process where nobody caught it, in a plugin or in the app itself.
  useUncaught(() => setPage('plugins'))
  // And which of the app's own files cannot be read for now, or were broken.
  useOwnFileNotices()
  /** What is known about newer builds: while one is out, the way to it stands beside the settings at the foot of the sidebar. */
  const updates = useUpdates()
  /** The section of the settings the person was sent to. Forgotten when they leave the settings, so that the next visit starts where it always does. */
  const [settingsFocus, setSettingsFocus] = useState<{ tab: SettingsTab } | null>(null)
  useEffect(() => {
    if (page !== 'settings') setSettingsFocus(null)
  }, [page])

  // The event listener is registered once, so it reads the current session through a ref.
  const sessionRef = useRef<string | null>(null)
  /** Counts the conversations asked to be opened: of two pressed one right after the other, only the last is opened (`openSession`). */
  const openings = useRef(0)
  /** The app was asked for the model of what is on show, and has not answered for a while (`MODEL_ASKED_MS`). */
  const [modelAsked, setModelAsked] = useState(false)
  const modelTimers = useRef<number[]>([])
  /** Ends the wait for the model: the app has answered, or something else is opened. */
  const modelKnown = (): void => {
    for (const timer of modelTimers.current.splice(0)) window.clearTimeout(timer)
    setModelAsked(false)
  }
  /** Begins it. */
  const modelAwaited = (): void => {
    modelKnown()
    modelTimers.current = [window.setTimeout(() => setModelAsked(true), MODEL_ASKED_MS), window.setTimeout(modelKnown, MODEL_HELD_MS)]
  }
  /** The sessions other than the one on the page that were heard to be at work, until their turn ends. */
  const elsewhere = useRef(new Set<string>())
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  /** Where the conversation was scrolled to when last looked at, to tell the person moving up from the conversation growing. */
  const lastTop = useRef(0)
  // Which saved conversation is open, for the plugins that write into the one open (plugin-chat.ts).
  useEffect(() => {
    api.pageConversation(sessionId)
  }, [sessionId])

  /** Brings the end of the conversation into view, unless the person has moved away from it. */
  const keepEndInView = useCallback((): void => {
    const el = scrollRef.current
    if (!el || !stickToBottom.current) return
    el.scrollTop = el.scrollHeight
    lastTop.current = el.scrollTop
  }, [])

  const refreshSessions = useCallback(() => {
    // Where it cannot be had, the list on the page stays.
    api.listSessions().then(setSessions, (err: unknown) => console.error('[sessions]', errorText(err)))
  }, [])
  useEffect(() => api.onSessionsChanged(refreshSessions), [refreshSessions])
  // Where the app gave the settings of a first start, as their file was not there for a moment, the
  // page shows the real ones once it is (D16). Where they cannot be had, the page stays as it is.
  useEffect(() => api.onSettingsRead(() => void api.getSettings().then(setSettings, (err: unknown) => console.error('[settings]', errorText(err)))), [])

  /** Asks how the worktree of a conversation stands. What comes back for a conversation the page has left by then is dropped. */
  const refreshTree = useCallback((id: string): void => {
    const here = (): boolean => sessionRef.current === id
    worktreesApi.state(id).then(
      (state) => {
        if (!here()) return
        setTreeState(state)
        setTreeProblem('')
      },
      (err: unknown) => {
        if (!here()) return
        setTreeState(null)
        setTreeProblem(errorText(err))
      }
    )
  }, [])
  /** What the event listener, registered once, calls of what is defined anew at every drawing of the page. */
  const showMergeRef = useRef<(id: string, mergeId: string) => void>(() => {})
  const undoMergeRef = useRef<(id: string, record: MergeRecord) => Promise<void>>(async () => {})

  const first = useFirstSettings((s) => {
    setSettings(s)
    // Nothing can be sent yet: the settings are where that is put right.
    if (!s.ready) setPage('settings')
  })

  useEffect(() => {
    refreshSessions()
    return api.onEvent(({ sessionId: id, event }) => {
      // A conversation was given the name the model wrote for it: nothing of a turn, and the list is all that shows it.
      if (event.type === 'titled') return refreshSessions()
      // A plugin wrote into a conversation (GitHub issue #3), which is nothing of a turn either: the
      // list puts it among the latest, and a view the page holds of it shows the message (views.ts).
      if (event.type === 'plugin_message') {
        refreshSessions()
        dispatchViews({ type: 'event', key: id, event, onPage: id === sessionRef.current })
        return
      }
      // The switch was taken back for the model, whichever session found out; the page shows it at once.
      if (event.type === 'notice' && event.code === 'fast-mode-refused') setSettings((s) => (s ? { ...s, fastMode: false } : s))
      // So was a level of thinking the service would not take. What the model is at now depends on
      // the model, and it may not be the one in use any more: the settings are read again.
      if (event.type === 'notice' && event.code === 'effort-refused') void api.getSettings().then(setSettings)
      // A question is kept with the session that asked it, and goes when that session's turn ends.
      // Where it is not on show, a notice in the corner names it (the effect after `openSession`).
      if (event.type === 'permission_request') {
        setPrompts((all) => ({ ...all, [id]: { id: event.id, call: event.call } }))
        // A session started elsewhere than on this page is put in the list, if it is not there yet, so that the notice can name it.
        if (id !== sessionRef.current) refreshSessions()
      }
      if (event.type === 'turn_end') {
        setPrompts(({ [id]: _ended, ...rest }) => rest)
        toasts.dismissKey(`permission:${id}`)
        modesAtWork.current.delete(id)
      }
      // The work of a worktree went into the main folder, by the person's press or by the model:
      // said in the corner whichever conversation is on show, with the way to look at it and to take it back.
      if (event.type === 'merged') {
        const { record } = event
        notify(() => ({
          kind: 'success',
          title: ui('已合并到 {0}', record.target),
          text: ui('来自 worktree {0}：{1} 个文件，{2} 个提交', event.name, record.fileCount, record.commits),
          actions: [
            { label: ui('查看'), run: () => showMergeRef.current(id, record.id) },
            { label: ui('撤回'), run: () => void undoMergeRef.current(id, record) }
          ]
        }))
      }
      // How the worktree of the conversation on show stands may have changed with any of these.
      if ((event.type === 'turn_end' || event.type === 'merged' || event.type === 'merge_undone') && id === sessionRef.current) refreshTree(id)
      // A session at work elsewhere than on this page is shown as such in the list, which is
      // asked for anew when the first word of its turn comes and when the turn ends.
      if (id !== sessionRef.current) {
        if (event.type === 'turn_end') {
          elsewhere.current.delete(id)
          refreshSessions()
        } else if (!elsewhere.current.has(id)) {
          elsewhere.current.add(id)
          refreshSessions()
        }
      }
      const onPage = id === sessionRef.current
      if (event.type === 'turn_end' && onPage) {
        refreshSessions()
        // A turn the page did not follow from its start may show with gaps: the conversation is
        // read from its file, now that it is whole there. Not if the person has sent again meanwhile.
        if (viewsRef.current[id]?.partial) {
          api.loadSession(id).then(
            (session) => {
              if (!session || sessionRef.current !== id || viewsRef.current[id]?.running) return
              dispatchViews({ type: 'opened', id, items: itemsFromSession(session), stats: session.stats ?? null, changes: session.changes, running: false })
            },
            // It shows as it was followed, then.
            () => {}
          )
        }
      }
      // The sign-in was given up behind the page's back; what it shows about it is out of date.
      if (event.type === 'error' && event.hint === 'chatgpt-sign-in') void api.getSettings().then(setSettings)
      // Every conversation keeps what happens in it, on show or not (views.ts). With the time, for
      // what the event finishes: the conversation says under a reply when it was done.
      dispatchViews({ type: 'event', key: id, event, at: Date.now(), onPage, ...(onPage && pageRef.current !== 'chat' ? { away: true } : {}) })
    })
  }, [refreshSessions, refreshTree])

  // What the folder of a new chat is to git: asked when the folder changes, and when the person's
  // yes to a folder, or to git in a repository, does. Not for a conversation that has begun: where
  // it works is settled.
  const gitRepos = settings?.gitRepos
  useEffect(() => {
    if (sessionId || !workspace) {
      setRepo(null)
      return
    }
    let current = true
    worktreesApi.repo(workspace).then(
      (told) => current && setRepo(told),
      () => current && setRepo(null)
    )
    return () => {
      current = false
    }
  }, [sessionId, workspace, gitRepos, trustCount])
  // A new chat, or another folder for it, starts with the switch off.
  useEffect(() => setTree({ on: false, name: '' }), [draft, workspace])

  // How the worktree of the conversation on show stands. Asked again once the person has said yes to a folder, which may be its repository.
  useEffect(() => {
    setTreeState(null)
    setTreeProblem('')
    if (sessionId && worktree) refreshTree(sessionId)
  }, [sessionId, worktree, refreshTree, trustCount])

  // The welcome note sits on top of everything, so Escape closes it and nothing underneath.
  useEffect(() => {
    if (!welcome) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setWelcome(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [welcome])

  // The service is asked again when the connection changes; an older answer must not overwrite a newer one.
  // `saves` covers a corrected API key, which changes none of the three values the page can see.
  const { activeProviderId, model, ready } = settings ?? {}
  useEffect(() => {
    let current = true
    setModelInfo(null)
    if (ready && model) {
      api.getModelInfo().then(
        (info) => current && setModelInfo(info),
        () => {}
      )
    }
    return () => {
      current = false
    }
  }, [activeProviderId, model, ready, saves])

  // What waits above the message box takes its room from the conversation, and so does what was
  // left unsent: the end is brought back into view as they come, grow and go, and not only with
  // the next piece of the reply, which a model that runs a tool does not send for a while.
  useEffect(keepEndInView, [items, permission, waiting, left, keepEndInView])

  /**
   * Lets go of the conversation on show as another takes its place. One that is at work is kept:
   * it goes on being followed, and shows as it stands by then when it is gone back to. What the
   * person sent into it and was handed to nobody stays with it too (插话): it is in no file.
   */
  const leave = (next: string): void => {
    const from = pageKeyRef.current
    if (from !== next && !viewsRef.current[from]?.running) dispatchViews({ type: 'dropped', key: from, keep: 'left' })
  }

  /**
   * Has the conversation that was just opened go on with the model it was last sent to, or picked
   * in since (GitHub issue #2), where that is still to be had. Where it is not, its messages go to
   * the model in use, which can be of another service: that is said in the corner, by what the
   * app has in use once it has answered.
   */
  const giveModelBack = async (opened: Session, opening: number): Promise<void> => {
    const known = settingsRef.current
    const resume = known ? modelToResume(opened, known) : null
    // It never had one, as far as the page can tell: the model in use stays, and there is nothing to say.
    if (!resume && !(known && keptModel(opened))) return
    modelAwaited()
    let now: Settings | null
    try {
      // Asked for even where it is in use: the switch of a conversation opened a moment before may be
      // on its way. Where it is not to be had, the settings are asked for, which come once that switch is made.
      now = await (resume ? api.resumeModel(resume) : api.getSettings())
    } catch {
      // Gone just then (removed), or the settings cannot be read: the model in use stays, whichever the app has by now.
      now = await api.getSettings().catch(() => null)
    }
    if (now) setSettings(now)
    // Another conversation was opened meanwhile, which sees to itself.
    if (opening !== openings.current) return
    modelKnown()
    const told = modelNotResumed(opened, now ?? settingsRef.current ?? { providers: [], activeProviderId: '', model: '', ready: false })
    if (!told) return
    notify(() => ({
      kind: 'warning',
      sticky: true,
      key: NOT_RESUMED,
      title: ui('这个对话原来的模型现在用不了'),
      text: ui('原来是 {0}。接下来的消息会发给 {1}。', told.was, told.now)
    }))
  }

  const openSession = async (id: string): Promise<void> => {
    // A question this session asked is answered on its page, which is about to show.
    toasts.dismissKey(`permission:${id}`)
    toasts.dismissKey(NOT_OPENED)
    const opening = ++openings.current
    let session: Session | null
    try {
      session = await api.loadSession(id)
    } catch (err) {
      // It is there, and what is on the page stays.
      if (opening === openings.current) notify(() => ({ kind: 'error', key: NOT_OPENED, title: ui('没有打开这个对话'), text: errorText(err) }))
      return
    }
    // Another conversation was asked for while this one was read: that one is opened, and nothing of this one is.
    if (opening !== openings.current) return
    if (!session) return refreshSessions()
    // What was said of the model of the conversation before this one, and waited for, is not about this one.
    toasts.dismissKey(NOT_RESUMED)
    modelKnown()
    leave(id)
    sessionRef.current = id
    setPage('chat')
    setSessionId(id)
    setWorkspace(session.workspace)
    setWorktree(session.worktree ?? null)
    setMode(modesAtWork.current.get(id) ?? session.permissionMode ?? DEFAULT_PERMISSION_MODE)
    void giveModelBack(session, opening)
    stickToBottom.current = true
    // Where the conversation before this one was scrolled to says nothing about this one.
    lastTop.current = 0
    const held = viewsRef.current[id]
    // A conversation the page has followed since its turn began shows as the page has it. While
    // the turn runs its file is behind; and of a turn that ended while another conversation was on
    // show the page may hold a notice, which no file does. Any other is shown as its file has it,
    // with the errors that ended its turns in their places (shared/failures.ts).
    if (held && !held.partial && (held.running || held.unseen)) dispatchViews({ type: 'seen', key: id })
    else {
      const atWork = held?.running ?? sessions.find((s) => s.id === id)?.running === true
      dispatchViews({ type: 'opened', id, items: itemsFromSession(session), stats: session.stats ?? null, changes: session.changes, running: atWork })
      // What the person sent into it meanwhile and still waits (插话) is in no file: the main process
      // says, and whether another model was picked for it than the one at work.
      if (atWork) {
        void api.waiting(id).then(
          ({ messages, now, later }) => {
            if ((messages.length > 0 || later) && viewsRef.current[id]?.running) dispatchViews({ type: 'event', key: id, event: { type: 'waiting', messages, now, later }, onPage: sessionRef.current === id })
          },
          () => {}
        )
      }
    }
  }

  /**
   * A question of the model's is shown in its own conversation only. Wherever else the person is,
   * in another conversation or on a page such as 设置, a notice in the corner names each conversation
   * that waits: in the blue of something to know (the person's choice), staying until that
   * conversation is opened or its question is gone, and opening it with one press. One closed by
   * hand comes back only once the person has been to that conversation and left it again while it
   * still waits.
   */
  const toldWaiting = useRef(new Map<string, string | undefined>())
  const openSessionRef = useRef(openSession)
  openSessionRef.current = openSession
  useEffect(() => {
    const onShow = page === 'chat' ? sessionId : null
    const waiting = new Map<string, string | undefined>()
    for (const id of Object.keys(prompts)) if (id !== onShow) waiting.set(id, sessions.find((s) => s.id === id)?.title)
    for (const [id, title] of waiting) {
      // Told already, by the name it has: nothing new to say. A name learnt since is said anew in its place.
      if (toldWaiting.current.has(id) && toldWaiting.current.get(id) === title) continue
      toldWaiting.current.set(id, title)
      notify(() => ({
        kind: 'info',
        sticky: true,
        key: `permission:${id}`,
        title: ui('有对话在等你确认'),
        text: ui('{0}要调用一个需要你允许的工具，打开它就能看到。', title ? ui('「{0}」', title) : ui('另一个对话')),
        // The conversation on show before a page was opened is gone back to as it is; another one is opened.
        actions: [{ label: ui('打开对话'), run: () => (id === sessionRef.current ? setPage('chat') : void openSessionRef.current(id)) }]
      }))
    }
    for (const id of [...toldWaiting.current.keys()]) {
      if (waiting.has(id)) continue
      toldWaiting.current.delete(id)
      toasts.dismissKey(`permission:${id}`)
    }
  }, [prompts, sessionId, page, sessions])

  /**
   * What the person sent into a conversation at work and was handed to nobody (插话) is shown
   * above the message box of that conversation only (Waiting.tsx). Where the person is elsewhere
   * when the work ends, a notice in the corner names the conversation, staying until it is
   * opened or nothing is left there. It opens the conversation and does no more: whether those
   * words are sent or taken back is said there, by the person.
   */
  const toldLeft = useRef(new Map<string, string | undefined>())
  const heldLeft = Object.entries(views)
    .filter(([, view]) => view.left?.how === 'held')
    .map(([id]) => id)
    .join('\n')
  useEffect(() => {
    const onShow = page === 'chat' ? sessionId : null
    const kept = new Map<string, string | undefined>()
    for (const id of heldLeft ? heldLeft.split('\n') : []) if (id !== onShow) kept.set(id, sessions.find((s) => s.id === id)?.title)
    for (const [id, title] of kept) {
      // Told already, by the name it has: nothing new to say. A name learnt since is said anew in its place.
      if (toldLeft.current.has(id) && toldLeft.current.get(id) === title) continue
      toldLeft.current.set(id, title)
      notify(() => ({
        kind: 'info',
        sticky: true,
        key: `left:${id}`,
        title: ui('有几句话还没有发出'),
        text: ui('{0}的工作结束了，你途中发的话还没有交给模型。打开它，可以发送或收回。', title ? ui('「{0}」', title) : ui('另一个对话')),
        actions: [{ label: ui('打开对话'), run: () => (id === sessionRef.current ? setPage('chat') : void openSessionRef.current(id)) }]
      }))
    }
    for (const id of [...toldLeft.current.keys()]) {
      if (kept.has(id)) continue
      toldLeft.current.delete(id)
      toasts.dismissKey(`left:${id}`)
    }
  }, [heldLeft, sessionId, page, sessions])

  /**
   * Whether the person said a model may read a folder, as far as its path tells. Where it leads now
   * is for the main process to say (`askTrust`). Unknown, and taken for yes, until the settings
   * have been read.
   */
  const trusted = (dir: string): boolean => !settings || settings.trustedFolders.some((known) => folderKey(known, isWindows) === folderKey(dir, isWindows))

  /**
   * Has the person say whether a model may read a folder, unless they said yes to it and it leads
   * where it did then. Resolves with whether they say yes, once that is written down. `sending` is
   * for a message that waits for it. `wanted` says whether the answer is still of use: where it is
   * not by the time they would be asked, they are not.
   */
  const askTrust = async (folder: string, { sending, wanted }: { sending?: PermissionMode; wanted?: () => boolean } = {}): Promise<boolean> => {
    let told = await api.folderTrust(folder)
    // One question at a time. What they say to the one that is up may be the answer to this one.
    while (asking.current) {
      await asking.current
      told = await api.folderTrust(folder)
    }
    if (told.kind === 'trusted') return true
    if (wanted && !wanted()) return false
    const answered = new Promise<boolean>((resolve) => {
      setTrust({
        folder,
        told,
        ...(sending ? { sending } : {}),
        answer: (yes) => {
          // Only the first answer counts. A later one would close the question that came up since, which nobody could answer then.
          if (asking.current !== answered) return
          asking.current = null
          setTrust(null)
          resolve(yes)
        }
      })
    })
    asking.current = answered
    return answered
  }

  /** Makes a folder the one the chat on the page is in, and the one a new chat starts in. */
  const enterWorkspace = (dir: string): void => {
    setWorkspace(dir)
    try {
      localStorage.setItem(LAST_WORKSPACE_KEY, dir)
    } catch {
      // Remembering the folder is a convenience; the app works without it.
    }
  }

  /** Takes the new chat on the page out of its folder, which the person said no to. */
  const leaveWorkspace = (): void => {
    setWorkspace('')
    try {
      localStorage.removeItem(LAST_WORKSPACE_KEY)
    } catch {
      // Nothing else depends on it.
    }
  }

  /**
   * A folder was chosen for a new chat. It goes in there once it is sure that the person says yes
   * to it, where it leads now; on their no it stays where it was. `key` is the chat it is chosen for.
   */
  const chooseWorkspace = (dir: string, key: string = pageKeyRef.current): void => {
    const choice = ++choices.current
    const wanted = (): boolean => choice === choices.current && key === pageKeyRef.current
    askTrust(dir, { wanted }).then(
      (yes) => {
        if (yes && wanted()) enterWorkspace(dir)
      },
      (err: unknown) => notify(() => ({ kind: 'error', title: ui('没有选择这个文件夹'), text: errorText(err) }))
    )
  }

  // A new chat starts in the folder used last, or in that of the workspace it was started in. Should
  // that be one the person never said yes to (the settings were changed by hand, or the workspace
  // was taken out of the app), or one that leads somewhere else by now, it is asked about like any
  // other, and a no leaves the chat without a folder.
  // It is looked at when the chat begins, and when it goes into another folder. The main process
  // looks at it again with every message.
  const known = Boolean(settings)
  useEffect(() => {
    if (sessionId || !workspace || !known) return
    let current = true
    const wanted = (): boolean => current
    askTrust(workspace, { wanted }).then(
      (yes) => {
        if (!yes && current) leaveWorkspace()
      },
      // It is asked about again as the first message is sent.
      () => {}
    )
    return () => {
      current = false
    }
  }, [sessionId, draft, workspace, known])

  /** The person's yes to the folder they are asked about, where they were shown that it leads. */
  const trustFolder = async (): Promise<void> => {
    if (!trust) return
    const { folder, told, answer } = trust
    setSettings(await api.trustFolder(folder, told.kind === 'ask' ? told.leads : undefined))
    folderTrusted()
    answer(true)
  }

  /** Starts an empty chat: in the given folder, or else in the one used last. */
  const newChat = (dir?: string): void => {
    // A conversation asked for a moment before, and still being read, is not opened over the new chat.
    openings.current += 1
    const key = draftKey(++drafts.current)
    leave(key)
    dispatchViews({ type: 'draft', key })
    setDraft(key)
    sessionRef.current = null
    setPage('chat')
    setSessionId(null)
    // Nor is the worktree the conversation before it worked in: a new chat is in the folder itself until the person says otherwise.
    setWorktree(null)
    // What a conversation was allowed is not carried over to the next one.
    setMode(DEFAULT_PERMISSION_MODE)
    // Nor is the model it went on with: a new chat has the one picked last.
    const opening = openings.current
    toasts.dismissKey(NOT_RESUMED)
    modelAwaited()
    api
      .resumeModel(null)
      .then(setSettings, (err) => {
        sayFailure(err, complain)
      })
      .finally(() => {
        if (opening === openings.current) modelKnown()
      })
    if (dir && trusted(dir)) enterWorkspace(dir)
    else {
      // Not the folder of the conversation that was on the page: a new chat is in the one used last, until another is said yes to.
      setWorkspace(readLastWorkspace())
      if (dir) chooseWorkspace(dir, key)
    }
  }

  /**
   * Deletes a conversation whose worktree, if it had one, is gone or has nothing of its own. With
   * `leaveWorktree`, the person said yes to deleting it alone, as its worktree cannot be looked at.
   */
  const finishRemove = async (id: string, leaveWorktree = false): Promise<void> => {
    const left = await api.deleteSession(id, { leaveWorktree })
    if (id === sessionId) newChat()
    dispatchViews({ type: 'dropped', key: id })
    refreshSessions()
    // Not what is expected of a deletion: it stays until it has been read.
    if (left) notify(() => ({ sticky: true, ...leftNotice([left]) }))
  }

  /**
   * Said when a conversation was not deleted because its worktree cannot be taken away: git may
   * not be run in its repository any more. The bar above the message box of that conversation is
   * where the person gives their yes again.
   */
  const notAllowedNotice = (id: string, name: string): ToastInput => ({
    kind: 'warning',
    sticky: true,
    title: ui('没有删除：这个仓库里现在不能运行 git'),
    text: notAllowedText(name),
    actions: [{ label: ui('打开会话'), run: () => void openSession(id) }]
  })

  const removeSession = async (id: string): Promise<void> => {
    // The worktree a conversation works in goes with it. One that holds work the main folder
    // does not have is asked about first: deleting it throws that work away.
    const tree = sessions.find((s) => s.id === id)?.worktree
    if (!tree) return finishRemove(id)
    try {
      const gone = await worktreesApi.remove(id)
      if (gone.kind === 'not-allowed') return void notify(() => notAllowedNotice(id, tree.name))
      // Whatever else keeps it is asked about (`Kept`): work in it, the person's own lock, or that
      // nobody can tell. Not that another conversation works in it: it stays then, and that is said
      // once the conversation is deleted.
      if (gone.kind !== 'removed' && gone.kind !== 'used') return setDiscard({ id, name: tree.name, kept: gone })
      await finishRemove(id)
    } catch (err) {
      // What git said can be long, a whole path among it: it is said in the corner, where there is room for it.
      notify(() => ({ kind: 'error', title: ui('没有删除这个会话'), text: errorText(err) }))
    }
  }

  /**
   * The person's yes to that question. The question stays open until what they were asked about is
   * gone: what goes wrong on the way is said in it (`DiscardDialog`).
   */
  const discardAndRemove = async (): Promise<void> => {
    if (!discard) return
    if ('folder' in discard) await removeWorkspace(discard.folder, discard.ids, true)
    // Their yes is to deleting the conversation alone: it is not passed on as one to throwing work away.
    else if (discard.kept.kind === 'unchecked') await finishRemove(discard.id, true)
    else {
      const { id, name } = discard
      const gone = await worktreesApi.remove(id, { discard: true })
      if (gone.kind === 'not-allowed') {
        setDiscard(null)
        notify(() => notAllowedNotice(id, name))
        return
      }
      // It could be looked at when they were asked, and now it cannot. That is another question.
      if (gone.kind === 'unchecked') return setDiscard({ id, name, kept: gone })
      await finishRemove(id)
    }
    setDiscard(null)
  }

  const renameSession = async (id: string, title: string): Promise<void> => {
    await api.renameSession(id, title)
    refreshSessions()
  }

  const markSession = async (id: string, icon: SessionIcon | null): Promise<void> => {
    await api.setSessionIcon(id, icon)
    refreshSessions()
  }

  const archiveSession = async (id: string, archived: boolean, category?: string | null): Promise<void> => {
    // One that was archived before only goes into another category (GitHub issue #6): it stays where it is on show.
    const leaves = archived && !sessions.some((s) => s.id === id && s.archived)
    await api.setSessionArchived(id, archived, category ?? null)
    // The session leaves the list, so the window moves on from it too.
    if (leaves && id === sessionId) newChat()
    refreshSessions()
  }

  /** A category of the archived conversations gets another name, or, with null, is taken away; its conversations stay archived. */
  const renameArchiveCategory = async (from: string, to: string | null): Promise<void> => {
    try {
      await api.renameArchiveCategory(from, to)
    } finally {
      // Also when it failed: the list then shows how far it came.
      refreshSessions()
    }
  }

  const renameWorkspace = async (folder: string, name: string): Promise<void> => {
    setSettings(await api.renameWorkspace(folder, name))
  }

  const archiveWorkspace = async (folder: string): Promise<void> => {
    try {
      const archived = await api.archiveWorkspace(folder)
      if (sessionId && archived.includes(sessionId)) newChat()
    } finally {
      // Also when it failed: the list then shows how far it came.
      refreshSessions()
    }
  }

  /**
   * Deletes the sessions the person was shown under a workspace, and takes the workspace out of the
   * list and out of the folders on offer. Where worktrees of theirs cannot be looked at, they are
   * asked first; `leaveWorktrees` is their yes to leaving those.
   */
  const removeWorkspace = async (folder: string, ids: string[], leaveWorktrees = false): Promise<void> => {
    try {
      const done = await api.removeWorkspace(folder, ids, { leaveWorktrees })
      if (done.kind === 'unchecked') return setDiscard({ folder, ids, kept: done })
      setSettings(done.settings)
      if (done.left.length > 0) notify(() => ({ sticky: true, ...leftNotice(done.left) }))
      const same = (dir: string): boolean => folderKey(dir, isWindows) === folderKey(folder, isWindows)
      // A new chat no longer starts in the folder by itself.
      if (same(readLastWorkspace())) {
        try {
          localStorage.removeItem(LAST_WORKSPACE_KEY)
        } catch {
          // Without it the folder is remembered until another one is used; nothing else depends on it.
        }
      }
      if (sessionId ? ids.includes(sessionId) : same(workspace)) newChat()
      // What the page shows of the conversations deleted with it goes too, as where one is deleted by
      // itself: what was left unsent in one, and with that the notice that names it (`toldLeft`).
      for (const id of done.ids) dispatchViews({ type: 'dropped', key: id })
    } finally {
      refreshSessions()
    }
  }

  const pickWorkspace = async (): Promise<void> => {
    const picked = await api.pickWorkspace()
    if (picked) chooseWorkspace(picked)
  }

  /**
   * The + beside 工作区: a folder picked in the system dialog goes into the list as a workspace,
   * before any conversation is in it, once it is sure that the person says yes to it. The chat on
   * the page stays in its own.
   */
  const addWorkspace = async (): Promise<void> => {
    const picked = await api.pickWorkspace()
    if (!picked) return
    // Said before the question about the folder, which a worktree's would not need: it is no workspace of its own.
    if (worktreeOfFolder(picked, isWindows)) throw new Error(ui('这是 StarBench 为一个对话建的 worktree 的文件夹，它属于所在的仓库，不能单独作为工作区。'))
    if (await askTrust(picked)) setSettings(await api.addWorkspace(picked))
  }

  /** Puts a conversation in the workspace of `folder` and the page after it; the one on show then works there. */
  const placeSession = async (id: string, folder: string): Promise<void> => {
    setSettings(await api.moveSession(id, folder))
    refreshSessions()
    if (sessionRef.current === id) setWorkspace(folder)
  }

  /**
   * A conversation dragged onto another workspace, or moved there from its menu: from its next
   * message it works in that folder (the model is told it moved), as long as the person says yes to
   * where that leads now. Said in the corner, with the way back while the notice lasts.
   */
  const moveSession = async (id: string, folder: string): Promise<void> => {
    const from = sessions.find((s) => s.id === id)?.workspace
    if (!(await askTrust(folder))) return
    await placeSession(id, folder)
    if (!from) return
    notify(() => ({
      kind: 'success',
      title: ui('已移到“{0}”', workspaceName(folder, settings?.workspaceNames, isWindows)),
      text: ui('之后的消息在这个文件夹里进行：{0}', folder),
      actions: [
        {
          label: ui('撤销'),
          run: () =>
            void askTrust(from)
              .then((yes) => (yes ? placeSession(id, from) : undefined))
              .catch((err: unknown) => notify(() => ({ kind: 'error', title: ui('没有撤销'), text: errorText(err) })))
        }
      ]
    }))
  }

  /** Sets what the model may do without asking in the conversation on the page. A saved one keeps it; in one at work it counts from the next tool call. */
  const changeMode = (next: PermissionMode): void => {
    setMode(next)
    modeRef.current = next
    if (!sessionId) return
    if (running) modesAtWork.current.set(sessionId, next)
    saveMode(sessionId, next)
  }
  const saveMode = (id: string, next: PermissionMode): void => {
    api.setPermissionMode(id, next).catch((err: unknown) => notify(() => ({ kind: 'error', title: ui('权限设置没有保存'), text: errorText(err) })))
  }

  /**
   * Sends what was left, at a press: into the turn where the conversation is at work again, and as
   * any message otherwise. As one message, unless it holds more files than one carries
   * (`leftGoes`): then as much as goes now, and the rest stays left. What does not go after all is
   * left again.
   */
  const sendLeft = (): void => sendThese(leftNow())
  /** What goes by itself as the work ended (below), and only that (`goingOf`): what is held beside it waits for a press. */
  const sendGoing = (): void => sendThese(goingNow())
  const sendThese = (left: readonly WaitingMessage[]): void => {
    // Taken out of its view only where it can go: `send` does nothing without a folder.
    if (!workspace) return
    const goes = leftGoes(left, running)
    if (goes.send) {
      const { text, attachments } = takeLeft(goes.send)
      void send(text, undefined, attachments, undefined, goes.send)
    }
    if (goes.say) {
      const { text, attachments } = takeLeft(goes.say)
      if (!interject(text, attachments, goes.say)) leaveAgain(pageKey, goes.say)
    }
  }
  // Where the work ended by itself while the person was looking at the conversation, what was
  // left goes at once, as they meant it to: to the model in use, which is this conversation's, by
  // the same way as any message (the folder is looked at, the model has to be ready). Once the
  // page has heard the turn end, and only then and there: after a stop or an error, or with the
  // person elsewhere, nothing goes by itself (views.ts). Where it cannot go just now (no folder,
  // another page of the app in front), it is held from here on, and does not go by itself later,
  // when they have long stopped expecting it. Before the page is painted (a layout effect): what
  // goes is never drawn among what is left, where it would show for a frame and be gone.
  useLayoutEffect(() => {
    if (left?.how !== 'send' || running) return
    if (!sessionId || !workspace || page !== 'chat') {
      dispatchViews({ type: 'left', key: pageKey, messages: [], how: 'held' })
      return
    }
    sendGoing()
  }, [left, running, sessionId, workspace, page])

  /**
   * Takes back a message that was not sent: it is gone from the conversation and back in the
   * message box, which is the same one for all of them. Left under its conversation, it would be
   * lost: a conversation is read from its file again, and a new chat cannot be gone back to.
   * Says whether that conversation is still on show. A person who is in another one by now (a
   * notice in the corner can take them there) is told, and `why` it was not sent. So are they
   * where nothing else shows them why (`tell`). What had been left in the conversation and was to
   * go as that message (`wasLeft`) is left there again: the box may hold files of its own by now,
   * and has no room for more than one message carries.
   */
  const takeBack = (key: string, at: number, message: Returned, why: string, tell = false, working = false, wasLeft?: WaitingMessage[]): boolean => {
    const onPage = pageKeyRef.current === key
    dispatchViews({ type: 'unsent', key, at, ...(working ? { working: true } : {}) })
    if (wasLeft) leaveAgain(key, wasLeft)
    else setReturned(message)
    if (!onPage || tell) notify(() => ({
      kind: 'warning',
      title: ui('刚才的消息没有发送'),
      text: wasLeft ? stillLeft(why, onPage) : backWhy(why)
    }))
    return onPage
  }

  /**
   * Shows a conversation as its file has it once more. A message sent again (重新发送, 修改) that
   * did not go: the page had taken the conversation back to that message, and the file, which the
   * main process changes only once the message goes, still holds all of it.
   */
  const showAsKept = async (id: string, working = false): Promise<void> => {
    const kept = await api.loadSession(id).catch(() => null)
    if (kept) dispatchViews({ type: 'opened', id, items: itemsFromSession(kept), stats: kept.stats ?? null, changes: kept.changes, running: working })
  }

  /**
   * 插话: sends a message into the conversation on show while it is at work. It waits in the main
   * process, which hands it to the model once that has finished the step it is at (Waiting.tsx).
   * False where there is nothing to send into yet: a new chat whose first message is on its way.
   * `wasLeft`: it is what was left there before (`sendLeft`), and where it is not taken it is left again.
   */
  const interject = (text: string, attachments: Attachment[], wasLeft?: WaitingMessage[]): boolean => {
    if (!sessionId) return false
    const key = sessionId
    api.interject(key, text, { ...(attachments.length ? { attachments } : {}), ...(wasLeft ? { at: wasLeft[0].at } : {}) }).then(
      (taken) => {
        // Not at work, as the main process found it: the turn ended a moment ago, by itself or by
        // a stop or an error, which is not known here. The page keeps the words, held: the person
        // says what becomes of them, and nothing begins a turn by itself after a stop.
        if ('idle' in taken) {
          if (wasLeft) return leaveAgain(key, wasLeft)
          const kept = { id: `page-${Date.now()}-${++keptCount.current}`, text, ...(attachments.length ? { attachments } : {}), at: Date.now() }
          dispatchViews({ type: 'left', key, messages: [kept], how: 'held' })
        }
      },
      (err: unknown) => {
        const onPage = pageKeyRef.current === key
        if (wasLeft) leaveAgain(key, wasLeft)
        else setReturned({ text, attachments })
        notify(() => ({ kind: 'error', title: ui('这句话没有排上'), text: wasLeft ? stillLeft(errorText(err), onPage) : ui('{0} 你写的内容放回输入框了。', errorText(err)) }))
      }
    )
    return true
  }
  /** Takes back a message that still waits: it is in the box again. One the model has by now stays where it is. */
  const withdraw = (id: string): void => {
    if (!sessionId) return
    api.withdraw(sessionId, id).then(
      (back) => {
        if (back) setReturned({ text: back.text, attachments: back.attachments ?? [] })
      },
      () => {}
    )
  }
  /**
   * 立即发送: what waits goes to the model at once. The main process cuts short the request the
   * model is at and makes it again with these words at the end; what the model had written by
   * then stays in the conversation (Waiting.tsx). Where that cannot be done just now they wait
   * on, and the person is told, since the button they pressed did nothing.
   */
  const sayNow = (): void => {
    if (!sessionId) return
    const told = (): void => {
      notify(() => ({ kind: 'warning', title: ui('没能立即发送'), text: ui('模型这会儿没有在想或在写，或者这个对话换了模型。这些话仍然排着。') }))
    }
    api.sayNow(sessionId).then((went) => {
      if (!went) told()
    }, told)
  }
  /**
   * What is left of the conversation on show: as it was last drawn, less what was taken since.
   * Asked for twice before the page is drawn again (it goes by itself, and the person presses a
   * button of it), it goes once.
   */
  const leftNow = (): WaitingMessage[] => (viewsRef.current[pageKeyRef.current]?.left?.messages ?? []).filter((message) => !takenLeft.current.has(message.id))
  /** What of that goes by itself (`goingOf`), less what was taken since. */
  const goingNow = (): WaitingMessage[] => {
    const left = viewsRef.current[pageKeyRef.current]?.left
    return left ? goingOf(left).filter((message) => !takenLeft.current.has(message.id)) : []
  }
  /** Takes these of what is left (`leftNow`) out of the view, as they go in one message. */
  const takeLeft = (kept: readonly WaitingMessage[]): { text: string; attachments: Attachment[] } => {
    for (const message of kept) takenLeft.current.add(message.id)
    // By name, and no more than was seen here: one left a moment later stays in its view.
    dispatchViews({ type: 'left_gone', key: pageKeyRef.current, ids: kept.map((message) => message.id) })
    return saidTogether(kept)
  }
  /**
   * Puts back what was taken of what was left (`takeLeft`) and did not go after all: it is left
   * where it was, whole and in its place, and the person says what becomes of it. Never into the
   * box, whose files it may not fit beside, and never nowhere: it is in no file.
   */
  const leaveAgain = (key: string, messages: WaitingMessage[]): void => {
    for (const message of messages) takenLeft.current.delete(message.id)
    dispatchViews({ type: 'left', key, messages, how: 'held' })
  }
  /** What is said of that: where it is, and why it did not go. */
  const stillLeft = (why: string, onPage: boolean): string => (onPage ? ui('这些话还留在输入框上面。{0}', why) : ui('这些话还留在那个对话里。{0}', why))
  /** Gives what was left back to the person, in the box: the message of this name, or all of it. */
  const backLeft = (id?: string): void => {
    const kept = leftNow().filter((message) => id === undefined || message.id === id)
    if (kept.length > 0) setReturned(takeLeft(kept))
  }
  /**
   * `again`: the message is one of the conversation's, sent once more as `text` (MessageActions.tsx,
   * shared/again.ts). `wasLeft`: it is what was left in the conversation (`sendLeft`), and where it
   * does not go, whatever the reason, it is left there again.
   */
  const send = async (text: string, skill: string | undefined, attachments: Attachment[], again?: Again, wasLeft?: WaitingMessage[]): Promise<void> => {
    // Of the conversation on show: others may be at work at the same time.
    if (running || !workspace) return
    if (again && !sessionId) return
    const message: Returned = { text, skill, attachments }
    // One message at a time is on its way to a conversation, and that is known here at once:
    // `running` is the page as it was last drawn, and two can be sent before it is drawn again
    // (what was left goes by itself, and the person presses Enter in the same moment). The main
    // process turns the second down. It is said into the turn that is about to begin instead,
    // where it waits like any other (插话); with a skill, or in a chat that has no id yet, the
    // person has it back in the box.
    if (sending.current.has(pageKey)) {
      if (again) return
      if (skill || !interject(text, attachments, wasLeft)) setReturned(message)
      return
    }
    // A new chat that is to work in a worktree, where git may not be run any more: without one it
    // would work in the main folder, so the person is asked first, and has the message back.
    if (!sessionId && tree.on && repo?.kind === 'main' && !repo.allowed) {
      setReturned(message)
      setGitAsk(workspace)
      return
    }
    const key = pageKey
    // Sent, the conversation keeps the model it goes to: what was said of the one it had is over.
    toasts.dismissKey(NOT_RESUMED)
    stickToBottom.current = true
    lastTop.current = 0
    const sentAt = Date.now()
    // Sent again, the conversation shows itself taken back to that message, as it will be kept.
    if (again) dispatchViews({ type: 'cut', key, turn: again.turn })
    sending.current.add(key)
    dispatchViews({ type: 'user', key, text, skill, attachments, at: sentAt })
    /** Not sent after all: the person has it back in the box, and a conversation that was taken back is shown whole again. `working`: because it is at work already. */
    const back = (why: string, tell = false, working = false): boolean => {
      const onPage = takeBack(key, sentAt, message, why, tell, working, wasLeft)
      if (again && sessionId) void showAsKept(sessionId, working)
      return onPage
    }
    const sentMode = mode
    // A new chat that is to work in a worktree: made under the name on the switch, or, where that
    // one has been taken meanwhile, under the next free one. The message is sent either way.
    const askedName = tree.name
    const treeName = !sessionId && tree.on && repo?.kind === 'main' && repo.allowed ? (nameIsFree(repo, askedName) ? askedName : suggestWorktreeName(repo.taken)) : ''
    /** Sends the message as it was pressed, also where that has to be done more than once. */
    const deliver = (): Promise<Sent | AskFirst> =>
      api.send(sessionId, workspace, text, again ? undefined : skill, {
        mode: sentMode,
        // Sent again, it goes with the files and the skill it had, which the main process keeps.
        ...(attachments.length && !again ? { attachments } : {}),
        ...(treeName ? { worktree: { name: treeName } } : {}),
        ...(again ? { again } : {})
      })
    try {
      let sent = await deliver()
      // The person has to say yes to its folder first, and is asked where they still are in that
      // conversation. Nothing was done yet, and the message is sent again on their yes. One yes is
      // enough, unless the folder leads somewhere else again by then.
      for (let asked = 0; 'ask' in sent; asked++) {
        if (asked === 3 || !(await askTrust(sent.ask, { sending: sentMode, wanted: () => pageKeyRef.current === key }))) {
          const onPage = back(ui('那个对话的工作文件夹还没有得到你的信任。'))
          // A new chat is taken out of the folder as well, which they said no to.
          if (onPage && !sessionId) leaveWorkspace()
          return
        }
        // In another conversation by now, they have its model in use (GitHub issue #2), of another
        // service maybe. Sent now, the message would go there, and not where it was to go.
        if (pageKeyRef.current !== key) {
          back(ui('文件夹已经信任了，但你已经切换到别的对话，正在使用的模型可能不同，所以没有自动发送。'))
          return
        }
        // Their yes to git was for where the folder led before. They are asked for it anew, where
        // the chat is to work in a worktree: without one it would work in the main folder. Not
        // where their yes turns out not to be enough: then they are asked about the folder again.
        if (treeName && (await api.folderTrust(workspace)).kind === 'trusted') {
          const now = await worktreesApi.repo(workspace)
          if (now.kind !== 'main') {
            back(ui('工作文件夹现在不是 git 仓库的主文件夹，建不了 worktree。'), true)
            return
          }
          if (!now.allowed) {
            if (back(ui('要先允许在那个仓库里运行 git，才能建 worktree。'))) setGitAsk(workspace)
            return
          }
        }
        sent = await deliver()
      }
      const { id, plain, worktree: made } = sent
      // Made under another name than the one on the switch: said, so that the name in the bar is no surprise.
      if (made && askedName && made.name !== askedName) {
        notify(() => ({ title: ui('这个 worktree 改叫 {0}', made.name), text: ui('名字 {0} 已经被占用（有同名的 worktree 或 git 分支），换成了下一个空闲的名字。', askedName) }))
      }
      // The person may have gone to another conversation while the message was on its way: the
      // page stays where they are, and this one goes on in the list.
      const onPage = pageKeyRef.current === key
      // A new chat has its id from here on, and what the page held of it goes by that.
      if (key !== id) dispatchViews({ type: 'bound', key, id, onPage })
      // Whether it went out as a plain chat is for the main process to say: the message gets its mark from that.
      if (plain) dispatchViews({ type: 'plain', key: id, at: sentAt })
      if (onPage) {
        sessionRef.current = id
        setSessionId(id)
        // A worktree was made for it: its files are there from here on.
        if (made) {
          setWorkspace(made.folder)
          setWorktree({ repo: made.repo, name: made.name, base: made.base })
        }
        // Changed while the message was on its way: a new chat had no id to send the change with
        // then, and the turn began with the mode it was sent with. It goes by the button from here on.
        if (modeRef.current !== sentMode) {
          modesAtWork.current.set(id, modeRef.current)
          saveMode(id, modeRef.current)
        }
      }
      refreshSessions()
    } catch (err) {
      const why = errorText(err)
      // Its conversation could not be read, or the main process turned it down before anything of it
      // was saved (A30): it is in no file, so they have it back, and why is said in the corner. Drawn
      // as a message that failed, it was gone once the conversation was read again.
      const unsent = reasonAfter(why, UNSENT)
      if (unsent !== undefined) {
        back(unsent, true)
        // A sign-in that turned out to be over is the usual reason: the page goes by it from here on.
        void api.getSettings().then(setSettings)
        return
      }
      // The conversation is at work already, as the main process says: a turn of it the page had
      // not heard of. They have the message back, and the conversation counts as at work here from
      // now on, as it is: taken for idle, everything sent next would be turned down the same way.
      if (reasonAfter(why, AT_WORK) !== undefined) {
        back(ui('这个对话正在工作。'), true, true)
        return
      }
      // Sent again, nothing of the conversation was changed: it shows whole again, and why the message did not go is said in the corner.
      if (again && sessionId) {
        void showAsKept(sessionId)
        notify(() => ({ kind: 'error', title: ui('这条消息没有重新发送'), text: why }))
        void api.getSettings().then(setSettings)
        return
      }
      // What was left there is in no file, and no turn has begun with it: it is left again, and why is said in the corner.
      if (wasLeft) {
        back(why, true)
        void api.getSettings().then(setSettings)
        return
      }
      // Turned down after it was saved, as its turn began: it is in its conversation, and why is said under it.
      dispatchViews({ type: 'failed', key, message: why })
      void api.getSettings().then(setSettings)
    } finally {
      // Sent or not, it is on its way no longer: the page has been drawn at work since, or the message is back.
      sending.current.delete(key)
    }
  }

  /** The switch that puts a new chat into a worktree. Turned on for the first time in a repository, the person is asked about git there first. */
  const toggleTree = (on: boolean): void => {
    if (!on) return setTree((now) => ({ ...now, on: false }))
    if (repo?.kind !== 'main') return
    if (!repo.allowed) return setGitAsk(workspace)
    setTree((now) => ({ on: true, name: now.name || repo.suggested }))
  }
  /**
   * Their yes to git in that repository, which is kept. Asked from the switch of a new chat, the
   * switch is on with it; asked from a conversation whose worktree could not be looked at any
   * more, that worktree is looked at again.
   */
  const allowGit = async (): Promise<void> => {
    if (!gitAsk) return
    setSettings(await worktreesApi.allow(gitAsk))
    setGitAsk(null)
    if (sessionId) refreshTree(sessionId)
    else setTree((now) => ({ on: true, name: now.name || repo?.suggested || '' }))
  }

  /** Brings the work of the worktree of the conversation on show into the main folder. What comes of it that the conversation does not show itself is said in the corner. */
  const mergeTree = async (): Promise<void> => {
    if (!sessionId || merging) return
    const id = sessionId
    setMerging(true)
    try {
      // With the commit the worktree is shown at, and the git branch the button names: what comes over, and where to, is what the person has before them.
      const outcome = await worktreesApi.merge(id, treeState?.at ?? null, treeState?.target ?? null)
      if (mergeNotice(outcome)) notify(() => mergeNotice(outcome)!)
    } catch (err) {
      notify(() => ({ kind: 'error', title: ui('没有合并'), text: errorText(err) }))
    } finally {
      setMerging(false)
      if (sessionRef.current === id) refreshTree(id)
    }
  }

  /** Takes a merge back. */
  const undoMerge = async (id: string, record: MergeRecord): Promise<void> => {
    try {
      const outcome = await worktreesApi.undo(id, record.id)
      notify(() => undoNotice(outcome, record.target) ?? { kind: 'success', title: ui('已撤回这次合并'), text: ui('主文件夹的 {0} 回到了合并之前，worktree 里的提交没有动。', record.target) })
    } catch (err) {
      notify(() => ({ kind: 'error', title: ui('没有撤回'), text: errorText(err) }))
    }
  }
  undoMergeRef.current = undoMerge
  /** Shows the record of a merge: in its conversation, opened and in view. */
  showMergeRef.current = (id, mergeId) => {
    void (async () => {
      if (sessionRef.current !== id) await openSession(id)
      setPage('chat')
      setMergeFocus((now) => ({ id: mergeId, n: (now?.n ?? 0) + 1 }))
    })()
  }

  const changeEffort = (effort: ReasoningEffort): void => {
    // Shown at once; the saved settings replace it when they come back.
    setSettings((s) => (s ? { ...s, reasoningEffort: effort } : s))
    api.setReasoningEffort(effort).then(setSettings, (err) => {
      sayFailure(err, complain)
      void api.getSettings().then(setSettings)
    })
  }

  const changeFast = (on: boolean): void => {
    // Shown at once, like the effort; the saved settings replace it when they come back.
    setSettings((s) => (s ? { ...s, fastMode: on } : s))
    api.setFastMode(on).then(setSettings, (err) => {
      sayFailure(err, complain)
      void api.getSettings().then(setSettings)
    })
  }

  const changeWebSearch = (on: boolean): void => {
    // Like Fast Mode: shown at once, replaced by the saved settings when they come back.
    setSettings((s) => (s ? { ...s, webSearch: on } : s))
    api.setWebSearch(on).then(setSettings, (err) => {
      sayFailure(err, complain)
      void api.getSettings().then(setSettings)
    })
  }

  /** The model picked in the message box. A saved conversation on the page keeps it as the one it goes on with (GitHub issue #2). */
  const selectModel = (providerId: string, modelId: string): void => {
    // What was said of the model this conversation goes on with is over once another is picked.
    toasts.dismissKey(NOT_RESUMED)
    api.selectModel(providerId, modelId, sessionRef.current ?? undefined).then(setSettings, (err) => {
      sayFailure(err, complain)
    })
  }

  /** Says how many tokens the context of the model in use holds, and has the page ask anew what is known of the model. */
  const setContextWindow = async (tokens: number | null): Promise<void> => {
    if (!settings?.model) return
    setSettings(await api.setContextWindow(settings.activeProviderId, settings.model, tokens))
    setSaves((n) => n + 1)
  }

  /** Has the conversation on the page compacted now, and says what came of it where the conversation itself does not show it. */
  const compactNow = async (): Promise<void> => {
    if (!sessionId || running) return
    const id = sessionId
    dispatchViews({ type: 'work', key: id, on: true })
    try {
      const report = await api.compactSession(id)
      if (report.problem) {
        notify(() => ({ kind: 'error', title: ui('没能写出摘要'), text: report.done ? ui('较早的工具结果已经清理。服务返回：{0}', report.problem) : ui('服务返回：{0}', report.problem) }))
      } else if (!report.done) {
        const text = () => report.withheldFor
          ? ui('为了保护记忆，前面的对话不交给「{0}」压缩；能交给它的部分还不长，或者已经压缩过了。', report.withheldFor)
          : ui('对话还不长，或者较早的部分已经压缩过了。')
        notify(() => ({ title: ui('没有可以压缩的内容'), text: text() }))
      }
    } catch (err) {
      notify(() => ({ kind: 'error', title: ui('压缩没有完成'), text: errorText(err) }))
    } finally {
      dispatchViews({ type: 'work', key: id, on: false })
      refreshSessions()
    }
  }

  const decide = (decision: PermissionDecision): void => {
    if (!permission || !sessionId) return
    void api.respondPermission(permission.id, decision)
    setPrompts(({ [sessionId]: _answered, ...rest }) => rest)
  }

  const active = settings?.providers.find((p) => p.id === settings.activeProviderId)
  /** Requests go to a signed-in ChatGPT account and count against its plan. */
  const onPlan = active?.auth === 'chatgpt' && active.ready
  // The same words the main process uses where it is asked for something the page did not stop (`notReadyText`).
  const blocked = notReadyText(settings) || (!workspace ? ui('请先选择工作文件夹') : '') || (modelAsked ? ui('正在切换模型…') : '')
  /** A new chat with nothing in it: the message box sits in the middle of the window. */
  const empty = items.length === 0
  /** The conversation on show as the list has it, for its name at the top. */
  const current = sessionId ? sessions.find((s) => s.id === sessionId) : undefined

  // Whose quota a message uses is said when that becomes the plan: as the app starts with it in
  // use, and when a model of it is picked. The note of the very first sign-in says the same at
  // length, so the notice is left out beside it.
  const planTold = useRef(false)
  useEffect(() => {
    if (!onPlan) {
      planTold.current = false
      toasts.dismissKey(PLAN_NOTICE)
      return
    }
    if (planTold.current) return
    planTold.current = true
    if (welcome) return
    notify(() => ({
      key: PLAN_NOTICE,
      title: ui('正在使用 ChatGPT 套餐'),
      text: ui('消息会计入你的套餐额度。'),
      link: { label: ui('管理用量'), href: CHATGPT_USAGE_URL }
    }))
  }, [onPlan, welcome])

  if (!settings && first.problem !== null) {
    return (
      <div className="app">
        <SettingsUnread problem={first.problem} onRetry={first.retry} />
        <ToastStack />
      </div>
    )
  }

  return (
    <div className="app">
      <Sidebar
        sessions={sessions}
        uiLanguage={uiLanguage}
        names={settings?.workspaceNames}
        listed={settings?.listedWorkspaces}
        // While another page lies over the conversation, the list points at none of them. The page of what it has changed is its own.
        activeId={page === 'chat' || page === 'changes' ? sessionId : null}
        // The conversations the page knows to be at work: its own at once, and those it has heard of. Of the rest the list says so.
        workingIds={workingIds(views)}
        // Those in which a turn ended while another conversation was on show.
        unseenIds={unseenIds(views)}
        // The sessions whose turn stands still until the person has answered a question of theirs.
        waitingIds={Object.keys(prompts)}
        page={page}
        // Until the settings are read, as the app comes: with them.
        showTimes={settings?.sessionTimes !== false}
        onNewChat={newChat}
        onOpen={(id) => void openSession(id)}
        onRename={renameSession}
        onArchive={archiveSession}
        onIcon={markSession}
        onDelete={removeSession}
        onMove={moveSession}
        onAddWorkspace={addWorkspace}
        onRenameWorkspace={renameWorkspace}
        onArchiveWorkspace={archiveWorkspace}
        onRemoveWorkspace={removeWorkspace}
        onRenameCategory={renameArchiveCategory}
        onSearch={api.searchSessions}
        onPlugins={() => setPage((now) => (now === 'plugins' ? 'chat' : 'plugins'))}
        onMemory={() => {
          setMemoryFocus(null)
          setPage((now) => (now === 'memory' ? 'chat' : 'memory'))
        }}
        onSettings={() => setPage((now) => (now === 'settings' ? 'chat' : 'settings'))}
        update={newerBuild(updates.state)}
        onUpgrade={() => {
          // To the About page of the settings, where the newer build is named and the page of its files is linked.
          setSettingsFocus({ tab: 'about' })
          setPage('settings')
        }}
      />

      <div className="stage">
        {/* The conversation stays as it is under a page that lies over it: what was typed, and where it was scrolled to. */}
        <main className={`main ${empty ? 'main-empty' : ''}`} inert={page !== 'chat'}>
          {empty ? (
            <h1 className="hero" aria-label={`StarBench ${ABOUT.stage}`}>
              {/* The name as typed at a prompt, the cursor behind it. The star and the mark hang at its upper right and take no room, so the name stays in the middle. */}
              <span className="hero-name" aria-hidden="true">
                <span className="hero-text">
                  <span className="hero-prompt">&gt;</span>StarBench<span className="hero-cursor">_</span>
                </span>
                <span className="hero-marks">
                  <StarIcon />
                  <span className="hero-badge">{ABOUT.stage}</span>
                </span>
              </span>
            </h1>
          ) : (
            <>
              {/* The conversation's name (ChatTitle.tsx), and not its folder's whole path, which is in the
                  tip of the folder above the message box: a path under the person's own folder put the
                  name of their account into every picture taken of the window. Before the conversation
                  has a name of its own, its folder by name, and a way to choose another. */}
              <header className="header">
                {sessionId ? (
                  current && (
                    <ChatTitle
                      key={current.id}
                      title={current.title}
                      busy={running}
                      onRename={(title) => void renameSession(current.id, title).catch((err: unknown) => notify(() => ({ kind: 'error', title: ui('没有改名'), text: errorText(err) })))}
                    />
                  )
                ) : (
                  <>
                    <span className="workspace" data-tip={workspace}>
                      {workspace ? workspaceName(workspace, settings?.workspaceNames, isWindows) : ui('未选择工作文件夹')}
                    </span>
                    {/* A session is tied to the folder it started in. */}
                    <button className="btn" onClick={() => void pickWorkspace()}>
                      {ui('选择文件夹')}
                    </button>
                  </>
                )}
              </header>

              {/* The conversation, and over its left edge the rail of its turns, which stays where it is while the conversation moves. A rail is there from the second turn on, and the conversation leaves it room. */}
              <div className="transcript-frame" data-rail={items.filter((item) => item.kind === 'user').length >= 2 ? '' : undefined}>
                <div
                  className="transcript"
                  ref={scrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget
                    // Only the person moving up, away from the end, lets go of it. A picture that takes
                    // its room further down leaves the end out of view too, with nobody having moved:
                    // this is told of only after the room is taken, and must not count as letting go.
                    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) stickToBottom.current = true
                    else if (el.scrollTop < lastTop.current) stickToBottom.current = false
                    lastTop.current = el.scrollTop
                  }}
                  // A picture takes its room only once it is read, after the answer it belongs to was drawn.
                  onLoadCapture={keepEndInView}
                >
                  {/* Drawn anew for each conversation: what was opened or folded in one, at some place, is not so in the next. */}
                  <Transcript
                    key={sessionId ?? ''}
                    items={items}
                    workspace={workspace}
                    running={running && !betweenTurns}
                    providers={settings?.providers ?? []}
                    mergeFocus={mergeFocus}
                    onUndoMerge={(record) => (sessionId ? undoMerge(sessionId, record) : Promise.resolve())}
                    onOpenSettings={() => setPage('settings')}
                    enterKey={settings?.enterKey ?? 'send'}
                    busy={running}
                    onAgain={(again, text, item) => {
                      // What `send` would turn back without a word: the box stays open then, with what was written in it.
                      if (running || !workspace || !sessionId) return false
                      void send(text, item.skill, item.attachments ?? [], again)
                      return true
                    }}
                    onOpenFile={(file) => {
                      // A picture or a text file is what the message kept, and is looked at here.
                      if (file.kind === 'image' || file.kind === 'text') return setViewing(file)
                      // Any other is opened, or pointed out in its folder, by the main process, and only as one of this conversation's.
                      if (!sessionId || !file.path) return
                      const said = (text: string): void => {
                        notify(() => ({ kind: 'error', title: ui('没有打开 {0}', file.name), text }))
                      }
                      api.openAttachment(sessionId, file.path).then(
                        (outcome) => {
                          if (!outcome.ok) said(problemWith(outcome))
                        },
                        () => said(problemWith({ ok: false, reason: 'failed' }))
                      )
                    }}
                  />
                  {running && !permission && (
                    <div className="working">
                      {/* A slash that turns in four steps, as a terminal shows that it is busy, and the cursor behind it. */}
                      <span className="working-mark" aria-hidden="true">
                        <span className="working-slash" />
                        <span className="working-cursor" />
                      </span>
                      {compacting ? ui('正在压缩上下文…') : ui('工作中…')}
                    </div>
                  )}
                </div>
                <TurnRail items={items} scroller={scrollRef} />
              </div>
            </>
          )}

          {permission && <PermissionBar call={permission.call} earlier={items} workspace={workspace} onDecide={decide} />}
          {/* A note a model kept, changed or removed in this conversation: told where a question would be asked, for a while. */}
          <MemoryNotice
            sessionId={sessionId}
            onOpen={(change) => {
              setMemoryFocus(change.action === 'deleted' ? null : { id: change.entry.id, scope: change.entry.scope, ...(change.entry.workspace ? { workspace: change.entry.workspace } : {}) })
              setPage('memory')
            }}
          />

          <div className="dock">
            {/* The box stands in a frame with a bar on top of it, for what the chat is set in. That is
                its folder: chosen there before the first message, and only said once the conversation
                has begun. It then changes only where the conversation is moved to another workspace
                (the sidebar: dragged there, or 移到… in its menu). */}
            <div className="composer-frame">
              <div className="composer-top">
                {sessionId ? (
                  worktree ? (
                    // A conversation in a worktree: the repository and the worktree, how its work stands, and the way to merge it.
                    <WorktreePlace
                      repoName={workspaceName(worktree.repo, settings?.workspaceNames, isWindows)}
                      folder={workspace}
                      info={worktree}
                      state={treeState}
                      problem={treeProblem}
                      running={running}
                      merging={merging}
                      onMerge={() => void mergeTree()}
                      // The person took their yes to git in this repository back: asked for again from here.
                      onAllow={settings && !settings.gitRepos.some((dir) => folderKey(dir, isWindows) === folderKey(worktree.repo, isWindows)) ? () => setGitAsk(worktree.repo) : undefined}
                    />
                  ) : (
                    <span className="composer-place" data-tip={ui('工作文件夹：{0}', workspace)}>
                      <FolderIcon />
                      <span>{workspaceName(workspace, settings?.workspaceNames, isWindows)}</span>
                    </span>
                  )
                ) : (
                  <>
                    <FolderMenu workspace={workspace} names={settings?.workspaceNames} onChoose={chooseWorkspace} />
                    {/* In a repository, the chat can work in a worktree of it: chosen here, before its first message. */}
                    {repo?.kind === 'main' && <WorktreeSwitch repo={repo} on={tree.on} name={tree.name || repo.suggested} onToggle={toggleTree} onName={(name) => setTree({ on: true, name })} />}
                  </>
                )}
                {/* At the right end of the bar: what is not about the message being written (the person's own prompt, what plugins add). */}
                <div className="dock-tools">
                  <PromptButton settings={settings} onOpen={() => setShowPrompt(true)} />
                  <PluginRow />
                </div>
              </div>
              <Composer
                blocked={blocked}
                running={running}
                settings={settings}
                modelInfo={modelInfo}
                mode={mode}
                conversation={sessionId ?? ''}
                onModeChange={changeMode}
                onEffortChange={changeEffort}
                onFastChange={changeFast}
                onWebSearchChange={changeWebSearch}
                onSelectModel={selectModel}
                onOpenSettings={() => setPage('settings')}
                returned={returned}
                onReturnedTaken={returnedTaken}
                waiting={waiting}
                canSayNow={canSayNow}
                saidLater={saidLater}
                left={left}
                onSend={(text, skill, attachments) => void send(text, skill, attachments)}
                onInterject={interject}
                onWithdraw={withdraw}
                onSayNow={sayNow}
                onSendLeft={sendLeft}
                onBackLeft={backLeft}
                onStop={() => {
                  // Noted here as it is pressed: the stop can reach the main process a moment after the
                  // work ended by itself, where it stops nothing, and what was left must not go by
                  // itself after a press of 停止 (views.ts).
                  dispatchViews({ type: 'stop', key: pageKey })
                  if (sessionId) void api.stop(sessionId)
                }}
              />
            </div>
            {/* Under the box, in the middle: what the conversation has cost, once there is a reply to count. */}
            {settings?.stats && stats && stats.steps > 0 && !empty && (
              <div className="dock-row">
                <StatusRow
                  stats={stats}
                  changes={changes}
                  workspace={workspace}
                  modelInfo={modelInfo}
                  local={Boolean(active && isLocalAddress(active.baseURL))}
                  compaction={settings.compaction}
                  busy={running}
                  onSetWindow={setContextWindow}
                  onCompact={() => void compactNow()}
                  onOpenChanges={(file) => {
                    setChangesFocus(file)
                    setPage('changes')
                  }}
                  onOpenMemory={() => {
                    setMemoryFocus(null)
                    setPage('memory')
                  }}
                  // What is left on the account, where the service in use tells it (DeepSeek).
                  balance={active && active.hasApiKey && balanceServiceOf(active) ? { provider: active.id, name: active.name } : undefined}
                  onOpenUsage={() => {
                    setSettingsFocus({ tab: 'usage' })
                    setPage('settings')
                  }}
                />
              </div>
            )}
          </div>
        </main>
        {page === 'plugins' && (
          <section className="page" aria-labelledby="plugins-title">
            <PluginsPage
              uiLanguage={uiLanguage}
              onBack={() => setPage('chat')}
              onOpenMemory={() => {
                setMemoryFocus(null)
                setPage('memory')
              }}
            />
          </section>
        )}
        {page === 'settings' && settings && (
          <section className="page" aria-labelledby="settings-title">
            <SettingsPage
              settings={settings}
              focus={settingsFocus}
              onBack={() => setPage('chat')}
              onSaved={(saved) => {
                setSettings(saved)
                setSaves((n) => n + 1)
              }}
              onWelcome={() => setWelcome(true)}
            />
          </section>
        )}
        {page === 'changes' && (
          <section className="page" aria-labelledby="changes-title">
            <ChangesPage changes={changes} workspace={workspace} focus={changesFocus} uiLanguage={uiLanguage} onBack={() => setPage('chat')} />
          </section>
        )}
        {page === 'memory' && (
          <section className="page" aria-labelledby="memory-title">
            {/* The notes of a workspace are those of the repository, also for a conversation in a worktree of it. */}
            <MemoryPage
              workspace={worktree?.repo ?? workspace}
              names={settings?.workspaceNames}
              providers={settings?.providers ?? []}
              uiLanguage={uiLanguage}
              focus={memoryFocus}
              onBack={() => setPage('chat')}
            />
          </section>
        )}
      </div>

      {/* A plugin's panel, when one is open: a third column, to the right of the conversation. */}
      <PluginPanel />

      {showPrompt && active && <PromptDialog provider={active} onClose={() => setShowPrompt(false)} onSaved={setSettings} />}
      {viewing && <AttachmentViewer file={viewing} onClose={closeViewer} />}

      {/* Asked before a model reads a folder for the first time, and again where it leads somewhere else by now. */}
      {trust && <TrustDialog key={trust.folder} folder={trust.folder} told={trust.told} sending={trust.sending} onTrust={trustFolder} onCancel={() => trust.answer(false)} />}
      {/* Before git is run in a repository for the first time: asked as the switch for a worktree is turned on there. */}
      {gitAsk && <GitDialog key={gitAsk} folder={gitAsk} onAllow={allowGit} onCancel={() => setGitAsk(null)} />}
      {/* Before a conversation is deleted whose worktree holds work that was not merged, or cannot be looked at. Another question begins anew. */}
      {discard && (
        <DiscardDialog
          key={`${'folder' in discard ? discard.folder : discard.id} ${discard.kept.kind}`}
          words={'folder' in discard ? uncheckedWords(discard.kept, discard.kept.names, discard.ids.length) : discardWords(discard.name, discard.kept)}
          onDiscard={discardAndRemove}
          onCancel={() => setDiscard(null)}
        />
      )}
      {/* The question before a link of an answer is followed to the web; a site kept as one not to ask about again shows in the settings at once. */}
      <LinkAsk onSettings={setSettings} />

      {welcome && (
        <div className="overlay">
          <div className="dialog dialog-small" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
            <h2 id="welcome-title">{ui('你正在使用 ChatGPT 套餐')}</h2>
            <p className="plan-text">
              {ui('在 StarBench 里用这个 ChatGPT 账号发出的请求，会计入你的 ChatGPT 套餐额度。用量可以在 ChatGPT 的设置里查看和管理。')}
            </p>
            <div className="dialog-actions">
              <a className="btn" href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">
                {ui('管理用量')}
              </a>
              <button className="btn btn-primary" autoFocus onClick={() => setWelcome(false)}>
                {ui('知道了')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* The notices of the app, in the corner of the window over everything else. The conversation keeps clear of those that stay (D27). */}
      <ToastStack roomIn={scrollRef} />
      <BalanceNotices />
      {/* What an element says of itself while the pointer rests on it (`data-tip`), in the app's own look. */}
      <TipLayer />
    </div>
  )
}
