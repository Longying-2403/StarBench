// What the person is asked about a connector's writing, in three places.
// `WriteEnableAsk`: the question before writing is switched on for a connector at all, on the
// connectors tab: what a model can then do, that every write is asked about, and what cannot be
// kept out. The no has the keyboard, Escape is a no, and so is a press beside the question.
// `MergeEnableAsk`: the same before merging is allowed, which is asked by itself.
// Both say, as the row of merging on the tab does, that this is so of the connector's own tools
// only: a command the model runs goes by what is signed in on this computer (`connectorScope`).
// `WriteAskHead`: the top of the card that asks about one call that writes (App.tsx,
// `PermissionBar`): where it goes and what it does, in the app's own words, before the arguments
// as they are. It is drawn for a question the main process marked as a write (`WriteMark`), never
// by a tool's name, and what it says is read from the same arguments that are sent, by the same
// functions that decide whether they are sent at all (shared/connector-writes.ts). Of a call that
// merges, what is merged is not in the arguments: it is what the app itself read of the pull
// request, which the main process put into the mark, and the card is drawn from that or not at all.
// Where the same write was made before in the conversation and no answer to it came back, the
// card says first that it may have been done already.

import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { pullChangesPage, unknownBefore, writeSummary } from '../../shared/connector-writes.ts'
import type { MergeLook, WriteMark, WriteSummary } from '../../shared/connector-writes.ts'
import { CONNECTORS } from '../../shared/connectors.ts'
import type { ConnectorId } from '../../shared/connectors.ts'
import type { ToolCall } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { BranchIcon, FileIcon, GitHubIcon, IssueIcon, WarningIcon } from './icons.tsx'
import { Notice } from './Notice.tsx'
import { Shown } from './Shown.tsx'

/**
 * What sits under both questions of the connectors tab: the button that says no, and the keys.
 * The no has the keyboard as the question comes up: an Enter meant for something else switches
 * nothing on. It takes it without scrolling: where the window is lower than the question, the
 * question is read from its top, and its buttons are reached after what it says.
 */
function useNo(onCancel: () => void) {
  const noRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    noRef.current?.focus({ preventScroll: true })
  }, [])
  // The question sits on top of everything, so Escape answers it with a no and reaches nothing underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      onCancel()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return noRef
}

/**
 * How far the questions about a connector's writing and merging, and the row of merging on the
 * connectors tab, reach: the connector's own tools. A command the model runs goes by the accounts
 * signed in on this computer and by the permission mode of the conversation.
 */
export const connectorScope = (): string =>
  ui('这里说的写入、合并和询问，只管连接器自己的工具。模型运行的命令用的是这台电脑上已经登录的账号（比如 gh、git），也可能写入 GitHub、合并 Pull Request；这些命令照这个对话的权限模式处理，在“完全权限”模式下不先问你。')

/** What is said of merging wherever it is asked about, the same in each place: what it sets going, what cannot be seen here, and that it cannot be taken back. */
const mergeWarnings = (): string[] => [
  ui('合并以后，Pull Request 的改动就进了目标分支；目标分支上要是有自动流程（比如发布、部署），就会运行，能用到仓库的 secrets。'),
  ui('这里看不到改了什么：请先在 GitHub 上看过 Pull Request 的改动，再点允许。'),
  ui('分支上的提交不一定都是在这里确认过的：别人、你自己、仓库的自动流程都可以往它上面推送，也可以改到 .github 这类 StarBench 自己不写的文件。'),
  ui('合并撤不回，之后只能再提交一次把它改回去。')
]

/** The question before a model may ask to merge pull requests at all. Only a yes allows it. */
export function MergeEnableAsk({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  const noRef = useNo(onCancel)
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        // A press beside the question is a no.
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="dialog dialog-small full-ask write-ask merge-ask" role="alertdialog" aria-modal="true" aria-labelledby="merge-ask-title" aria-describedby="merge-ask-text merge-ask-scope merge-ask-which merge-ask-looked merge-ask-risk">
        <h2 id="merge-ask-title">
          <WarningIcon />
          {ui('要允许模型合并 Pull Request 吗？')}
        </h2>
        <p id="merge-ask-text">{ui('允许后，模型可以请求把 Pull Request 合并进它的目标分支，包括默认分支。每一次都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。')}</p>
        <p id="merge-ask-scope">{connectorScope()}</p>
        <p id="merge-ask-which">{ui('只合并这样的 Pull Request：开着，不是草稿；是这个账号开的；从同一个仓库里名字以 starbench/ 开头的分支开的；GitHub 说可以直接合并（没有冲突，也没有被仓库的规则挡住）。')}</p>
        <p id="merge-ask-looked">{ui('问你之前，StarBench 会自己向 GitHub 查一遍这个 Pull Request；查不到，或者不符合这些条件，就不问你，也不合并。')}</p>
        <div id="merge-ask-risk" className="full-ask-risk">
          {mergeWarnings().map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <p className="hint">{ui('这一项对写入令牌能用到的所有仓库都有效：只在这些仓库目标分支上的自动流程会做什么你都清楚时才允许。随时可以在这里取消。')}</p>
        <div className="dialog-actions">
          <button ref={noRef} type="button" className="btn" onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn full-ask-yes" onClick={onConfirm}>
            {ui('允许合并')}
          </button>
        </div>
      </div>
    </div>
  )
}

export function WriteEnableAsk({ id, onConfirm, onCancel }: { id: ConnectorId; onConfirm: () => void; onCancel: () => void }) {
  const { label } = CONNECTORS[id]
  const noRef = useNo(onCancel)

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        // A press beside the question is a no.
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="dialog dialog-small full-ask write-ask" role="alertdialog" aria-modal="true" aria-labelledby="write-ask-title" aria-describedby="write-ask-text write-ask-asked write-ask-scope write-ask-risk">
        <h2 id="write-ask-title">
          <WarningIcon />
          {ui('要开启 {0} 写入吗？', label)}
        </h2>
        <p id="write-ask-text">{ui('开启后，模型可以在写入令牌勾选的仓库里做这些事：')}</p>
        <ul className="full-ask-list">
          <li>
            <IssueIcon />
            <span>
              <strong>{ui('Issue 和评论')}</strong>
              <span>{ui('新建和修改 Issue，在 Issue 和 Pull Request 下发表评论')}</span>
            </span>
          </li>
          <li>
            <FileIcon />
            <span>
              <strong>{ui('分支和文件')}</strong>
              <span>
                {ui('新建分支，新建、修改和删除文件，推送提交。只能在名字以 starbench/ 开头的分支上做，改不到默认分支和别的分支；.github 文件夹和常见的自动流程配置文件不会写，也不会删')}
              </span>
            </span>
          </li>
          <li>
            <BranchIcon />
            <span>
              <strong>Pull Request</strong>
              <span>{ui('从已有的分支新建 Pull Request。合并不包括在内：要另外允许，默认不允许')}</span>
            </span>
          </li>
        </ul>
        <p id="write-ask-asked">{ui('每一次写入都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。请看清确认框里的仓库和内容再点允许。')}</p>
        <p id="write-ask-scope">{connectorScope()}</p>
        <p id="write-ask-risk" className="full-ask-risk">
          {ui(
            '仓库、Issue 和 Pull Request 里别人写的文字，可能让模型去写你没让它写的东西。还有一种情况拦不住：如果仓库的自动流程（比如 GitHub Actions）在任何分支有推送时或者有 Pull Request 时都会运行，模型推上去的代码就会被它运行，流程能用到的 secrets 也可能被带走。'
          )}
        </p>
        <p className="hint">{ui('只勾要让模型写的仓库，并且只在你清楚自动流程怎么设置的仓库上开启。随时可以在这里关闭写入。')}</p>
        <div className="dialog-actions">
          <button ref={noRef} type="button" className="btn" onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn full-ask-yes" onClick={onConfirm}>
            {ui('继续')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The arguments of a call as they are sent: parsed the way the call is run with them. Undefined where they are no object. */
function argumentsOf(call: ToolCall): unknown {
  try {
    return JSON.parse(call.arguments || '{}')
  } catch {
    return undefined
  }
}

const CHANGES: Record<'title' | 'body' | 'labels' | 'assignees' | 'milestone' | 'type', () => string> = {
  title: () => ui('标题'),
  body: () => ui('正文'),
  labels: () => ui('标签'),
  assignees: () => ui('指派'),
  milestone: () => ui('里程碑'),
  type: () => ui('类型')
}

/** What the call does, in a line. Every value of the call in it is drawn as text. */
function doingOf(action: WriteSummary['action'], files: number): ReactNode {
  switch (action.kind) {
    case 'issue-create':
      return ui('新建 Issue')
    case 'issue-update':
      return ui('修改 Issue 或 Pull Request #{0}：{1}', action.number, action.changes.map((change) => CHANGES[change]()).join(ui('、')))
    case 'comment':
      return ui('在 Issue 或 Pull Request #{0} 下发表评论', action.number)
    case 'pull-request':
      return action.draft ? ui('新建 Pull Request（草稿）') : ui('新建 Pull Request')
    case 'branch':
      return ui('新建分支')
    case 'file':
      // Without the SHA of a file that is there, the call does not say whether one is: where one
      // is, some versions of GitHub's server write over it all the same.
      return action.replaces ? ui('修改 1 个文件，作为 1 个提交') : ui('新建或替换 1 个文件，作为 1 个提交')
    case 'push':
      return ui('推送 1 个提交，{0} 个文件', files)
    case 'delete':
      return ui('删除这个路径，作为 1 个提交')
    case 'merge':
      return ui('合并 Pull Request #{0}', action.number)
  }
}

const METHODS: Record<Extract<WriteSummary['action'], { kind: 'merge' }>['method'], () => string> = {
  merge: () => ui('合并提交'),
  squash: () => ui('压缩成一个提交'),
  rebase: () => ui('变基：把提交逐个接到目标分支上')
}

/** What GitHub says of whether the pull request can be merged, in plain words. */
const MERGEABLE: Record<MergeLook['mergeable'], () => string> = {
  clean: () => ui('可以直接合并'),
  unstable: () => ui('可以合并，但有不是必需的检查没通过'),
  has_hooks: () => ui('可以合并，仓库另外设了接收前的钩子')
}

/**
 * The rows of a call that merges: what the app read of the pull request, and how the call would
 * merge it. Every value that somebody wrote is drawn as text.
 */
function MergeRows({ action, look, page }: { action: Extract<WriteSummary['action'], { kind: 'merge' }>; look: MergeLook; page: string | null }) {
  // How large it is, as far as the answer said: a count that is not there is not shown as none.
  const size = [
    look.commits !== undefined ? ui('提交 {0} 个', look.commits) : null,
    look.files !== undefined ? ui('文件 {0} 个', look.files) : null,
    look.additions !== undefined ? `+${look.additions}` : null,
    look.deletions !== undefined ? `−${look.deletions}` : null
  ].filter((part): part is string => part !== null)
  return (
    <>
      {look.title !== undefined && (
        <Row name={ui('标题')}>
          <Shown text={look.title} />
        </Row>
      )}
      <Row name={ui('分支')}>
        <Shown text={look.head} />
        {' → '}
        <Shown text={look.base} />
      </Row>
      <Row name={ui('最新提交')}>
        <code>{look.sha.slice(0, 7)}</code>
        {size.length > 0 && <span className="hint">{ui('（{0}）', size.join(ui('、')))}</span>}
      </Row>
      <Row name={ui('发起人')}>
        <Shown text={`@${look.author}`} />
      </Row>
      <Row name={ui('GitHub 的判断')}>{MERGEABLE[look.mergeable]()}</Row>
      <Row name={ui('方式')}>{action.given ? METHODS[action.method]() : ui('合并提交（调用里没有指定，GitHub 默认用这种）')}</Row>
      {action.commitTitle !== undefined && (
        <Row name={ui('合并提交的标题')}>
          <Shown text={action.commitTitle} />
        </Row>
      )}
      {action.commitMessage !== undefined && (
        <Row name={ui('合并提交的说明')}>
          <Shown text={action.commitMessage} />
        </Row>
      )}
      {/* Where the changes are read: the address is the app's own, put together from the repository and the number of the call. */}
      {page !== null && (
        <Row name={ui('改动')}>
          <a className="about-link" href={page} target="_blank" rel="noreferrer" data-tip={page}>
            <GitHubIcon />
            {ui('在 GitHub 上看改动')}
            {' ↗'}
          </a>
        </Row>
      )}
    </>
  )
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  )
}

/** The rows that say where a call goes and what it does. `look`: with a call that merges, what the app read of the pull request. */
function SummaryRows({ summary, look, page }: { summary: WriteSummary; look?: MergeLook; page: string | null }) {
  const { action, files } = summary
  const title = action.kind === 'issue-create' || action.kind === 'pull-request' ? action.title : undefined
  const branch = action.kind === 'branch' || action.kind === 'file' || action.kind === 'push' || action.kind === 'delete' ? action.branch : undefined
  const message = action.kind === 'file' || action.kind === 'push' || action.kind === 'delete' ? action.message : undefined
  return (
    <dl className="write-summary">
      <Row name={ui('仓库')}>
        <strong>
          <Shown text={summary.repository} />
        </strong>
      </Row>
      <Row name={ui('操作')}>{doingOf(action, files.length)}</Row>
      {title !== undefined && (
        <Row name={ui('标题')}>
          <Shown text={title} />
        </Row>
      )}
      {action.kind === 'pull-request' && (
        <Row name={ui('分支')}>
          <Shown text={action.head} />
          {' → '}
          <Shown text={action.base} />
        </Row>
      )}
      {branch !== undefined && (
        <Row name={ui('分支')}>
          <Shown text={branch} />
          {action.kind === 'branch' && (action.from !== undefined ? <>{ui('，从这个分支分出：')}<Shown text={action.from} /></> : ui('，从默认分支分出'))}
        </Row>
      )}
      {message !== undefined && (
        <Row name={ui('提交说明')}>
          <Shown text={message} />
        </Row>
      )}
      {action.kind === 'delete' && (
        <Row name={ui('路径')}>
          <Shown text={action.path} />
        </Row>
      )}
      {action.kind === 'merge' && look && <MergeRows action={action} look={look} page={page} />}
      {files.length > 0 && (
        <Row name={ui('文件')}>
          <ul className="write-files">
            {files.map((file) => (
              <li key={file.path}>
                <Shown text={file.path} />
                <span className="hint">{ui('（{0} 个字符）', file.chars)}</span>
              </li>
            ))}
          </ul>
        </Row>
      )}
      {summary.labels !== undefined && (
        <Row name={ui('标签')}>{summary.labels.length ? <Shown text={summary.labels.join(ui('、'))} /> : ui('全部去掉')}</Row>
      )}
      {/* An empty list takes everyone off the issue, which the line of what is done does not say by itself. */}
      {summary.assignees !== undefined && (
        <Row name={ui('指派')}>{summary.assignees.length ? <Shown text={summary.assignees.map((name) => `@${name}`).join(ui('、'))} /> : ui('全部去掉')}</Row>
      )}
      {summary.milestone !== undefined && <Row name={ui('里程碑')}>#{summary.milestone}</Row>}
      {summary.type !== undefined && <Row name={ui('类型')}>{summary.type === null ? ui('去掉现在的类型') : <Shown text={summary.type} />}</Row>}
      {summary.notified.length > 0 && (
        <Row name={ui('可能会通知到')}>
          <Shown text={summary.notified.map((name) => `@${name}`).join(ui('、'))} />
        </Row>
      )}
    </dl>
  )
}

/** What is said under the rows, the same for every call of a kind: who sees it, and what it can set going. */
function reminders(action: WriteSummary['action'] | undefined): string[] {
  const seen = ui('写进去以后，能看这个仓库的人都看得到；评论、指派、请人评审和 @ 可能会给别人发通知，发出去收不回。')
  if (!action) return [seen]
  if (action.kind === 'merge') return mergeWarnings()
  if (action.kind === 'branch' || action.kind === 'file' || action.kind === 'push' || action.kind === 'delete') {
    const pushed = ui('新建分支和推送都可能触发这个仓库的自动流程，流程能用到仓库的 secrets。')
    // Whether a path is a file or a folder is not in a call, and nothing here asks GitHub.
    return action.kind === 'delete' ? [seen, pushed, ui('这里看不出它是文件还是文件夹；是文件夹的话，里面的东西可能一起删掉。')] : [seen, pushed]
  }
  const others = ui('新的 Issue、评论和 Pull Request 可能让这个仓库自己设的自动流程动起来，比如按评论里的命令办事的机器人。')
  return action.kind === 'pull-request' ? [seen, others, ui('开了 Pull Request 以后，仓库的自动流程可能会运行这个分支上的代码。')] : [seen, others]
}

/** Whether what the app read of a pull request is of the call that is asked about: the same number, in the repository the call names. */
const isOf = (look: MergeLook, summary: WriteSummary): boolean =>
  summary.action.kind === 'merge' && look.number === summary.action.number && look.repository.toLowerCase() === summary.repository.toLowerCase()

export function WriteAskHead({
  call,
  mark,
  earlier = []
}: {
  call: ToolCall
  mark: WriteMark
  /** The calls of the conversation so far, each with what came of it: looked through for the same write. */
  earlier?: readonly { name: string; arguments: string; output?: string | undefined }[]
}) {
  const args = argumentsOf(call)
  const found = writeSummary(mark.tool, args)
  // A call that merges is described by what the app read of that very pull request, or not at
  // all: the main process asks about none without it.
  const look = found && mark.merge && isOf(mark.merge, found) ? mark.merge : undefined
  const summary = found && (found.action.kind !== 'merge' || look) ? found : null
  const given = typeof args === 'object' && args !== null ? (args as Record<string, unknown>) : {}
  const page = summary?.action.kind === 'merge' ? pullChangesPage(given.owner, given.repo, given.pullNumber) : null
  return (
    <>
      <div className="permission-title write-title">
        <span>{ui('允许写入 {0}？', CONNECTORS[mark.connector].label)}</span>
        <span className="hint">{ui('这一轮第 {0} 次写入请求', mark.nth)}</span>
      </div>
      {/* No answer came back to the same write before: said first, so that it is not made twice unseen. */}
      {unknownBefore(earlier, call, CONNECTORS[mark.connector].label) && <Notice role="alert">{ui('之前有一次同样的写入结果不明，可能已经做了。请先核对。')}</Notice>}
      {summary ? <SummaryRows summary={summary} look={look} page={page} /> : <Notice role="alert">{ui('这次调用的格式和预期的不一样，请看下面的完整参数再决定。')}</Notice>}
      <Notice role="status">
        {reminders(summary?.action).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </Notice>
    </>
  )
}
