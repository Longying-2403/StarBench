// The connectors, as a tab of the plugins page: services the app knows how to reach by itself
// (shared/connectors.ts). Each is a row: whose token it has, how many tools it gives and what they
// cost every request, a gear that opens what is kept of it, and a switch. One that has no token
// has a button to connect it, which opens the two steps: make a token on the service's own page,
// paste it here. No token comes back to this page: the forms say only that one is kept, and take a
// new one in its place (main/connectors.ts keeps them).
// Writing is switched on by itself, from what is kept of a connector: a question first (WriteAsk.tsx),
// then the same two steps for a second token. The row says whether a connector reads only or writes too.
// Merging pull requests is allowed by itself again, where writing is on: a question first, and off until then.

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CONNECTORS, TOKEN_DAYS, WRITE_TOKEN_DAYS } from '../../shared/connectors.ts'
import type { ConnectorId, ConnectorStatus, ConnectorsState } from '../../shared/connectors.ts'
import { formatTokens } from '../../shared/stats.ts'
import { ui } from '../../shared/ui-text.ts'
import { GitHubIcon, SettingsIcon } from './icons.tsx'
import { Notice } from './Notice.tsx'
import { sayFailure } from './OwnFiles.tsx'
import { Shown } from './Shown.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText } from './util.ts'
import { MergeEnableAsk, WriteEnableAsk, connectorScope } from './WriteAsk.tsx'

const api = window.harness

/** The mark before a connector's name. */
const MARKS: Record<ConnectorId, () => ReactNode> = {
  github: () => <GitHubIcon />
}

/** What a connector is for, in a line. */
const ABOUT: Record<ConnectorId, () => string> = {
  github: () => ui('让模型读你的仓库、Issue 和 Pull Request，包括私人仓库。')
}

/** The form that is open under a row: the two steps that take a token, what is kept of the connector, or the two steps that take the token for writing. */
interface OpenForm {
  id: ConnectorId
  kind: 'token' | 'manage' | 'write'
}

/** The last part of a tool's name: the model sees `mcp__server__` before it. */
const shortOf = (tool: string): string => tool.split('__').slice(2).join('__')

/** How many: English says one of them in a form of its own. */
const toolsText = (count: number): string => (count === 1 ? ui('1 个工具') : ui('{0} 个工具', count))

/** Whether a token is kept of it. */
const has = (connector: ConnectorStatus): boolean => connector.state !== 'none'

function badgeOf(connector: ConnectorStatus): ReactNode {
  if (connector.state === 'connected') return <span className="badge badge-active">{ui('已连接')}</span>
  if (connector.state === 'disabled') return <span className="badge">{ui('已停用')}</span>
  if (connector.state === 'connecting') return <span className="badge badge-waiting">{ui('连接中')}</span>
  if (connector.state === 'error') return <span className="badge badge-error">{ui('出错')}</span>
  return null
}

function metaOf(connector: ConnectorStatus): ReactNode {
  if (connector.state === 'none') return ui('还没有连接')
  // A name of the form such names have (main/connectors.ts); shown as text all the same.
  const who = connector.account !== undefined ? (
    <>
      <Shown text={`@${connector.account}`} />
      {' · '}
    </>
  ) : null
  if (connector.state === 'disabled') return <>{who}{ui('已停用，工具不会发给模型')}</>
  if (connector.state === 'connecting') return <>{who}{ui('正在连接…')}</>
  if (connector.state === 'error') return <>{who}{ui('没有连上')}</>
  const tokens = (
    <span className="mcp-tokens" tabIndex={0} data-tip={ui('工具的名称、说明和参数格式加起来，按字数估算。每发一条消息，这些都会一起发给模型：会占上下文，也会多花一点钱。用不到的连接器停用就能省下来。')}>
      {ui('约 {0} Token', formatTokens((connector.toolTokens ?? 0) + (connector.write.state === 'connected' ? (connector.write.toolTokens ?? 0) : 0)))}
    </span>
  )
  const writes = connector.write.state === 'connected'
  return (
    <>
      {who}
      {writes ? ui('可读写') : ui('只读')}
      {' · '}
      {uiNodes('{0}（{1}）', toolsText(connector.tools.length + (writes ? connector.write.tools.length : 0)), tokens)}
    </>
  )
}

/** What goes with every message: the tools of the connectors that are connected, and a guess at what those cost. */
function summaryOf(connectors: readonly ConnectorStatus[]): string {
  const live = connectors.filter((connector) => connector.state === 'connected')
  const writing = (connector: ConnectorStatus): boolean => connector.write.state === 'connected'
  const tools = live.reduce((sum, connector) => sum + connector.tools.length + (writing(connector) ? connector.write.tools.length : 0), 0)
  if (tools === 0) return ui('现在没有连接器的工具会发给模型。')
  const tokens = live.reduce((sum, connector) => sum + (connector.toolTokens ?? 0) + (writing(connector) ? (connector.write.toolTokens ?? 0) : 0), 0)
  return ui('现在每条消息都会带上连接器的 {0}，约 {1} Token。', toolsText(tools), formatTokens(tokens))
}

/**
 * The two steps that take a token: for one that is not connected, and in place of the token that
 * is kept. The address of the service's page is the app's own (shared/connectors.ts); its whole
 * length is in the tip.
 */
function TokenForm({ id, replacing, busy, error, onSubmit, onCancel }: {
  id: ConnectorId
  /** A token is kept already: this one takes its place once it has connected. */
  replacing: boolean
  busy: boolean
  error: string
  onSubmit: (token: string) => void
  onCancel: () => void
}) {
  const place = CONNECTORS[id]
  const [token, setToken] = useState('')
  const title = replacing ? ui('更换 {0} 的令牌', place.label) : ui('连接 {0}', place.label)
  return (
    <form
      className="mcp-form"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || token.trim() === '') return
        // Out of the page once it is sent: it is not shown again, whatever comes of it.
        setToken('')
        onSubmit(token)
      }}
    >
      <h3>{title}</h3>
      <div className="mcp-field">
        <span>{ui('模型可以做什么')}</span>
        <span className="hint">
          {ui(
            '用这个令牌，模型只能读：能看仓库里的文件、Issue 和 Pull Request，不能改。真正起限制作用的是令牌本身：创建页面里预填的权限全部是只读。要让模型写，连上以后在这个连接器的管理里另外开启写入，那要用另一个令牌。'
          )}
        </span>
      </div>
      <div className="mcp-field">
        <span>{ui('第 1 步　在 {0} 创建访问令牌', place.label)}</span>
        <div className="conn-step">
          <a className="btn conn-open" href={place.tokenPage} target="_blank" rel="noreferrer" data-tip={place.tokenPage}>
            {ui('打开 {0} 的创建页面', place.label)}
            {' ↗'}
          </a>
          <span className="hint">
            {ui(
              '名称、有效期（{0} 天）和权限（Contents、Issues、Pull requests：只读）已经填好；有效期可以在那个页面上改，到期后这里会提示你换一个新的。请在“Repository access”里选“Only select repositories”，只勾要让 StarBench 用的仓库，再点“Generate token”，把生成的令牌复制下来。',
              TOKEN_DAYS
            )}
          </span>
        </div>
      </div>
      <label className="mcp-field">
        <span>{ui('第 2 步　把令牌粘贴到这里')}</span>
        <input
          className="mcp-mono"
          type="password"
          value={token}
          placeholder="github_pat_…"
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      </label>
      <p className="hint">
        {ui(
          '只收细粒度令牌（fine-grained token，以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。换电脑或换 Windows 账户后需要重新连接。',
          new URL(place.address).host
        )}
      </p>
      {error && (
        <div className="msg-error" role="alert">
          <Shown text={error} />
        </div>
      )}
      <div className="mcp-actions">
        {/* While a token is being connected nothing leaves the form: what was sent goes on whatever is pressed, so no button may look as if it called it off. */}
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {ui('取消')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || token.trim() === ''}>
          {busy ? ui('正在连接…') : ui('连接')}
        </button>
      </div>
    </form>
  )
}

/**
 * The two steps that take the token a connector writes with: where writing is switched on, after
 * the question about it was answered with a yes, and in place of the token kept for writing.
 */
function WriteForm({ id, replacing, busy, error, onSubmit, onCancel }: {
  id: ConnectorId
  /** A token for writing is kept already: this one takes its place once it has connected. */
  replacing: boolean
  busy: boolean
  error: string
  onSubmit: (token: string) => void
  onCancel: () => void
}) {
  const place = CONNECTORS[id]
  const [token, setToken] = useState('')
  const title = replacing ? ui('更换 {0} 的写入令牌', place.label) : ui('开启 {0} 写入', place.label)
  return (
    <form
      className="mcp-form"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault()
        if (busy || token.trim() === '') return
        // Out of the page once it is sent: it is not shown again, whatever comes of it.
        setToken('')
        onSubmit(token)
      }}
    >
      <h3>{title}</h3>
      <div className="mcp-field">
        <span>{ui('第 1 步　在 {0} 创建写入用的令牌', place.label)}</span>
        <div className="conn-step">
          <a className="btn conn-open" href={place.write.tokenPage} target="_blank" rel="noreferrer" data-tip={place.write.tokenPage}>
            {ui('打开 {0} 的创建页面', place.label)}
            {' ↗'}
          </a>
          <span className="hint">
            {ui(
              '名称、有效期（{0} 天）和权限（Contents、Issues、Pull requests：读写）已经填好；有效期可以在那个页面上改。请在“Repository access”里选“Only select repositories”，只勾要让模型写的仓库，再点“Generate token”，把生成的令牌复制下来。',
              WRITE_TOKEN_DAYS
            )}
            <br />
            {ui('StarBench 看不出这个令牌勾的是全部仓库还是几个仓库，请在那个页面上自己看清楚。')}
          </span>
        </div>
      </div>
      <label className="mcp-field">
        <span>{ui('第 2 步　把写入令牌粘贴到这里')}</span>
        <input
          className="mcp-mono"
          type="password"
          value={token}
          placeholder="github_pat_…"
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          autoFocus
        />
      </label>
      <p className="hint">
        {ui(
          '这是另一个令牌，不是读取用的那个，并且要和它属于同一个账号。只收细粒度令牌（以 github_pat_ 开头）。令牌只保存在这台电脑上，用系统凭据加密；只发给 {0}，页面上不再显示，也不会发给模型。',
          new URL(place.write.address).host
        )}
      </p>
      {error && (
        <div className="msg-error" role="alert">
          <Shown text={error} />
        </div>
      )}
      <div className="mcp-actions">
        {/* As in the form for the token that reads: nothing leaves the form while the token is connected. */}
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          {ui('取消')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || token.trim() === ''}>
          {busy ? ui('正在连接…') : replacing ? ui('更换') : ui('开启写入')}
        </button>
      </div>
    </form>
  )
}

/**
 * The switches of what a connector may write, beside the token that is kept (the person's ask of
 * 12-15): writing, on or off, and merging, allowed or not. Each keeps its place in every state, and
 * the question that switching writing off asks is put under them. What a state means is said in
 * the field further down (`WriteField`).
 */
function WriteSwitches({ connector, busy, closing, onEnable, onAskClose, onAnswerClose, onAskMerge, onStopMerge }: {
  connector: ConnectorStatus
  busy: boolean
  /** The question whether to switch writing off is open. */
  closing: boolean
  onEnable: () => void
  onAskClose: () => void
  onAnswerClose: (yes: boolean) => void
  /** Opens the question before merging is allowed. */
  onAskMerge: () => void
  /** Takes back that merging is allowed: no question is asked for that. */
  onStopMerge: () => void
}) {
  const place = CONNECTORS[connector.id]
  const { write } = connector
  return (
    <>
      <div className="conn-actions">
        {/* While writing connects it is not switched off, as before: the button waits in its place. */}
        {write.state === 'none' ? (
          <button type="button" className="btn btn-small" disabled={busy || connector.state !== 'connected'} onClick={onEnable}>
            {ui('开启写入…')}
          </button>
        ) : (
          <button type="button" className="btn btn-small btn-danger" disabled={busy || closing || write.state === 'connecting'} onClick={onAskClose}>
            {ui('关闭写入')}
          </button>
        )}
        {/* Merging is allowed by itself, where a token for writing is kept; taking that back needs no
            connection. While writing connects the button stays where it is, and waits. Where
            writing was switched off and its token is still kept, nothing of merging is shown: what
            is left to do is to switch writing off once more, which takes merging with it. */}
        {write.state !== 'none' &&
          !write.closed &&
          (write.merge ? (
            <button type="button" className="btn btn-small" disabled={busy || write.state === 'connecting'} onClick={onStopMerge}>
              {ui('不再允许合并')}
            </button>
          ) : (
            <button type="button" className="btn btn-small" disabled={busy || write.state !== 'connected'} onClick={onAskMerge}>
              {ui('允许合并…')}
            </button>
          ))}
      </div>
      {closing && (
        <div className="mcp-confirm" role="alert">
          <span>{ui('关闭写入？这里保存的写入令牌会删掉，模型不再能写入。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。', place.label)}</span>
          <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => onAnswerClose(true)}>
            {ui('关闭写入')}
          </button>
          {/* While a change goes on the question stays: what was answered goes on whatever is pressed, so its no waits with its yes, as cancel does in the forms. */}
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAnswerClose(false)}>
            {ui('先不关闭')}
          </button>
        </div>
      )}
    </>
  )
}

/**
 * How it stands with what a connector may write, said in words: whether it is on, its tools, whether
 * merging is allowed, what cannot be kept out, and where it is not connected the ways to mend that:
 * tried again, given another token. Its switches are beside the token (`WriteSwitches`).
 */
function WriteField({ connector, busy, onReplace, onRetry }: {
  connector: ConnectorStatus
  busy: boolean
  onReplace: () => void
  onRetry: () => void
}) {
  const { write } = connector
  return (
    <div className="mcp-field">
      <span>{ui('写入权限')}</span>
      {write.state === 'none' && (
        <span className="hint">
          {ui('没有开启：模型只能读。开启后，模型可以新建和修改 Issue、发表评论、在 starbench/ 开头的分支上新建、修改和删除文件、新建 Pull Request，每一次都会先问你。合并 Pull Request 要另外允许。')}
        </span>
      )}
      {write.state === 'connecting' && <span className="hint">{ui('正在连接…')}</span>}
      {write.state === 'waiting' && <span className="hint">{ui('已开启。读取连上以后，写入才会连接。')}</span>}
      {write.state === 'connected' && (
        <>
          <div className="conn-step">
            <span className="hint">
              <strong>{ui('已开启')}</strong>
              {' · '}
              {ui('每一次写入都会先问你，在“完全权限”模式下也问。')}
            </span>
            <button type="button" className="btn btn-small" disabled={busy} onClick={onReplace}>
              {ui('更换写入令牌')}
            </button>
          </div>
          <div className="mcp-tools conn-tools">
            {write.tools.map((tool) => (
              <span key={tool} className="mcp-chip">
                {shortOf(tool)}
              </span>
            ))}
          </div>
        </>
      )}
      {/* Whether merging is allowed, where a token for writing is kept. While writing connects the
          row stays where it is. Where writing was switched off and its token is still kept, nothing
          of merging is said: what is left to do is to switch writing off once more. */}
      {write.state !== 'none' && !write.closed && (
        <div className="conn-step conn-merge">
          {write.mergeNote !== undefined ? (
            <span className="row-error">
              <Shown text={write.mergeNote} />
            </span>
          ) : (
            <span className="hint">
              {write.merge ? (
                <>
                  <strong>{ui('已允许合并')}</strong>
                  {' · '}
                  {ui('每一次合并都会先问你，并且只合并这个账号从 starbench/ 分支开的 Pull Request。')}
                </>
              ) : (
                ui('没有允许合并：Pull Request 由你自己在 GitHub 上合并。')
              )}
            </span>
          )}
          {/* How far all that reaches, in every state of the row: the connector's own tools, not the commands a model runs. */}
          <span className="hint">{connectorScope()}</span>
        </div>
      )}
      {/* What cannot be kept out, wherever writing is on: said here as it is in the question before it was switched on. */}
      {write.state !== 'none' && (
        <p className="hint conn-risk">
          {ui(
            '仓库、Issue 和 Pull Request 里别人写的文字，可能让模型去写你没让它写的东西。还有一种情况拦不住：如果仓库的自动流程（比如 GitHub Actions）在任何分支有推送时或者有 Pull Request 时都会运行，模型推上去的代码就会被它运行，流程能用到的 secrets 也可能被带走。'
          )}
        </p>
      )}
      {write.state === 'error' && (
        <div className="conn-step">
          <span className="row-error">
            <Shown text={write.error ?? ui('还没有连上。')} />
          </span>
          {/* Switched off, with its token still kept here: trying again or another token would
              bring writing back, so nothing is offered here: what is left is the switch beside the
              token, which switches it off once more. */}
          {!write.closed && (
            <div className="conn-actions">
              <button type="button" className="btn btn-small" disabled={busy} onClick={onRetry}>
                {ui('重试')}
              </button>
              <button type="button" className="btn btn-small" disabled={busy} onClick={onReplace}>
                {ui('更换写入令牌')}
              </button>
            </div>
          )}
        </div>
      )}
      {write.state === 'connected' && write.error !== undefined && (
        <span className="row-error">
          <Shown text={write.error} />
        </span>
      )}
    </div>
  )
}

/** What is kept of a connector that has a token: whose it is, that it is kept and beside that the switches of what it may write, its tools, how it stands with writing, and the way to end it. */
function ManageForm({ connector, busy, error, asking, onReplace, onClose, onAsk, onAnswer, switches, write }: {
  connector: ConnectorStatus
  busy: boolean
  error: string
  /** The question whether to disconnect it is open. */
  asking: boolean
  onReplace: () => void
  onClose: () => void
  onAsk: () => void
  onAnswer: (yes: boolean) => void
  /** The switches of what it may write, drawn beside the token (`WriteSwitches`). */
  switches: ReactNode
  /** The part about writing (`WriteField`). */
  write: ReactNode
}) {
  const place = CONNECTORS[connector.id]
  const title = ui('{0} 连接器', place.label)
  // The switches are at the head of the form and what went wrong is said at its end: it is brought into view when it is said.
  const errorRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [error])
  return (
    <form className="mcp-form" aria-label={title} onSubmit={(e) => e.preventDefault()}>
      <h3>{title}</h3>
      <div className="mcp-field">
        <span>{ui('账号')}</span>
        <div className="conn-account">
          {connector.account !== undefined && (
            <strong>
              <Shown text={`@${connector.account}`} />
            </strong>
          )}
          <span className="hint">
            {connector.account !== undefined ? ui('连接时 {0} 说的：这个令牌的主人。', place.label) : ui('{0} 没有说这个令牌是谁的。', place.label)}
          </span>
        </div>
      </div>
      <div className="mcp-field">
        <span>{ui('模型可以做什么')}</span>
        <div className="conn-step">
          <span className="hint">{ui('模型能做什么，由令牌的权限决定。想让模型看到别的仓库，到 {0} 的令牌设置里改，不用重新连接。', place.label)}</span>
          <a className="about-link" href={place.tokenSettings} target="_blank" rel="noreferrer" data-tip={place.tokenSettings}>
            {MARKS[connector.id]()}
            {ui('打开 {0} 的令牌设置', place.label)}
          </a>
        </div>
      </div>
      <div className="mcp-field">
        <span>{ui('访问令牌')}</span>
        {/* Beside the token that is kept: the switches of what the connector may write, and under both the question of one of them. */}
        <div className="conn-token-row">
          <div className="mcp-secrets conn-kept">
            <span className="mcp-kept">
              <strong>{ui('已加密保存')}</strong>
              <span>{ui('值不显示')}</span>
              <button type="button" className="btn btn-small" disabled={busy} onClick={onReplace}>
                {ui('更换')}
              </button>
            </span>
          </div>
          {switches}
        </div>
      </div>
      {connector.tools.length > 0 && (
        <div className="mcp-field">
          <span>{toolsText(connector.tools.length)}</span>
          <div className="mcp-tools conn-tools">
            {connector.tools.map((tool) => (
              <span key={tool} className="mcp-chip">
                {shortOf(tool)}
              </span>
            ))}
          </div>
        </div>
      )}
      {write}
      {error && (
        <div ref={errorRef} className="msg-error" role="alert">
          <Shown text={error} />
        </div>
      )}
      {asking && (
        <div className="mcp-confirm" role="alert">
          <span>
            {connector.write.state === 'none'
              ? ui('断开 {0}？这里保存的令牌会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。', place.label)
              : ui('断开 {0}？这里保存的两个令牌（读取的和写入的）都会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里把两个都撤销。', place.label)}
          </span>
          <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => onAnswer(true)}>
            {ui('断开')}
          </button>
          {/* As with the close of writing (`WriteSwitches`): while it is disconnected the question stays, and its no waits with its yes. */}
          <button type="button" className="btn btn-small" disabled={busy} onClick={() => onAnswer(false)}>
            {ui('先不断开')}
          </button>
        </div>
      )}
      <div className="mcp-actions">
        <button type="button" className="btn btn-danger" disabled={busy || asking} onClick={onAsk}>
          {ui('断开连接')}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          {ui('关闭')}
        </button>
      </div>
    </form>
  )
}

export function ConnectorsPanel({ onCount }: { onCount?: (count: number) => void }) {
  const [state, setState] = useState<ConnectorsState | null>(null)
  /** What went wrong with a change that was made from a row. */
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<OpenForm | null>(null)
  const [formError, setFormError] = useState('')
  const [asking, setAsking] = useState(false)
  /** The question before writing is switched on is open for this connector (WriteAsk.tsx). */
  const [enabling, setEnabling] = useState<ConnectorId | null>(null)
  /** The question whether to switch writing off is open. */
  const [closing, setClosing] = useState(false)
  /** The question before merging is allowed is open for this connector (WriteAsk.tsx). */
  const [merging, setMerging] = useState<ConnectorId | null>(null)

  // As the tab opens, and whenever the window is come back to: a connection can have ended meanwhile.
  useEffect(() => {
    let over = false
    const load = (): void => {
      api.connectorsState().then(
        (now) => {
          if (!over) setState(now)
        },
        (err: unknown) => {
          if (!over) setError(errorText(err))
        }
      )
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      over = true
      window.removeEventListener('focus', load)
    }
  }, [])

  // Connecting happens in the background, and so does the wait for a file that cannot be read: asked again until it has settled.
  const waiting = state ? state.unread || state.connectors.some((connector) => connector.state === 'connecting' || connector.write.state === 'connecting') : false
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => void api.connectorsState().then(setState, () => {}), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  useEffect(() => {
    if (state) onCount?.(state.connectors.filter(has).length)
  }, [state, onCount])

  const closeForm = (): void => {
    setForm(null)
    setFormError('')
    setAsking(false)
    setClosing(false)
  }

  /**
   * Makes a change; what the app answers is how it stands from then on. What went wrong is said in
   * the form it was made from (`done` given: the form closes once it went well), or above the rows.
   */
  const change = async (action: () => Promise<ConnectorsState>, done?: () => void): Promise<void> => {
    setBusy(true)
    setError('')
    setFormError('')
    try {
      setState(await action())
      done?.()
    } catch (err) {
      sayFailure(err, done ? setFormError : setError)
      // What did not go well can have changed how it stands all the same.
      await api.connectorsState().then(setState, () => {})
    } finally {
      setBusy(false)
    }
  }

  const open = (id: ConnectorId, kind: OpenForm['kind']): void => {
    if (form?.id === id && form.kind === kind) return closeForm()
    closeForm()
    setForm({ id, kind })
  }

  const unread = state?.unread ?? false
  return (
    <div className="page-tab-body">
      <p className="hint">
        {ui('连接器是预先配好的服务：连上以后，模型就多了一组可以用的工具。模型能做什么，由你给的令牌的权限决定。')}
        <br />
        {ui(
          '在“每次询问”和“工作区内修改”模式下，每次调用连接器的工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。'
        )}
        <br />
        {/* The tools that write are the exception to the sentence before: said right after it. */}
        {ui('写入 GitHub 的工具不一样：每次调用前都会先问你，在“完全权限”模式下也问，也没有“本次会话不再询问”。')}
        <br />
        {ui('模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本机或局域网里的模型时，会发到运行这个模型的机器：这台电脑，或者局域网里的另一台。')}
        <br />
        {/* What the model reads is other people's text as well: what it may ask of the model, and that 完全权限 does not ask first. */}
        {ui('仓库、Issue 和 Pull Request 里的文字可能是别人写的，里面可能夹着让模型去做别的事的话；在“完全权限”模式下，模型照着做之前不会先问你。')}
      </p>
      {state && <p className="mcp-summary">{summaryOf(state.connectors)}</p>}
      {unread && <Notice>{ui('连接器的设置文件现在读不到，读到后会自动恢复。在那之前不能连接，也不能更改。')}</Notice>}
      {error && (
        <div className="msg-error" role="alert">
          <Shown text={error} />
        </div>
      )}
      <h2 className="page-group-title">{ui('可以连接的服务')}</h2>
      <ul className="rows">
        {state?.connectors.map((connector) => {
          const { id } = connector
          const place = CONNECTORS[id]
          const off = connector.state === 'disabled'
          const mine = form?.id === id ? form.kind : null
          return (
            <li key={id} className={`row mcp-row${off ? ' mcp-off' : ''}`}>
              <div className="mcp-line">
                <div className="mcp-main conn-main">
                  <div className="row-title">
                    <span className="conn-mark" aria-hidden="true">
                      {MARKS[id]()}
                    </span>
                    {place.label}
                    {badgeOf(connector)}
                  </div>
                  <div className="row-desc">{ABOUT[id]()}</div>
                  <div className="row-meta">{metaOf(connector)}</div>
                  {connector.error !== undefined && (
                    <div className="row-error">
                      <Shown text={connector.error} />
                    </div>
                  )}
                  {/* The connection for reading is there and the one for writing is not: said in the row, and mended from what is kept of it. */}
                  {connector.state === 'connected' && connector.write.state === 'error' && (
                    <div className="row-error">
                      <Shown text={connector.write.closed ? (connector.write.error ?? ui('还没有连上。')) : ui('写入没有连上：{0}', connector.write.error ?? ui('还没有连上。'))} />
                    </div>
                  )}
                </div>
                <div className="mcp-side">
                  {!has(connector) && mine !== 'token' && (
                    <button type="button" className="btn btn-primary" disabled={busy || unread} onClick={() => open(id, 'token')}>
                      {ui('连接')}
                    </button>
                  )}
                  {connector.state === 'error' && (
                    <>
                      <button type="button" className="btn btn-small" disabled={busy || unread} onClick={() => open(id, 'token')}>
                        {ui('更换令牌')}
                      </button>
                      <button type="button" className="btn btn-small" disabled={busy || unread} onClick={() => void change(() => api.retryConnector(id))}>
                        {ui('重试')}
                      </button>
                    </>
                  )}
                  {has(connector) && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-expanded={mine === 'manage'}
                        aria-label={ui('管理 {0}', place.label)}
                        data-tip={ui('管理 {0}', place.label)}
                        disabled={busy}
                        onClick={() => open(id, 'manage')}
                      >
                        <SettingsIcon />
                      </button>
                      {/* Not disabled while a change is saved, only deaf to presses: a switch that is disabled loses the keyboard's focus. */}
                      <input
                        type="checkbox"
                        role="switch"
                        className="switch"
                        checked={!off}
                        aria-disabled={busy || unread || undefined}
                        onChange={() => {
                          if (!busy && !unread) void change(() => api.setConnectorEnabled(id, off))
                        }}
                        aria-label={ui('启用 {0} 连接器', place.label)}
                      />
                    </>
                  )}
                </div>
              </div>
              {mine === 'token' && (
                <TokenForm
                  id={id}
                  replacing={has(connector)}
                  busy={busy}
                  error={formError}
                  onSubmit={(token) => void change(() => api.connectConnector(id, token), closeForm)}
                  onCancel={closeForm}
                />
              )}
              {mine === 'manage' && has(connector) && (
                <ManageForm
                  connector={connector}
                  busy={busy}
                  error={formError}
                  asking={asking}
                  onReplace={() => open(id, 'token')}
                  onClose={closeForm}
                  onAsk={() => setAsking(true)}
                  onAnswer={(yes) => (yes ? void change(() => api.disconnectConnector(id), closeForm) : setAsking(false))}
                  switches={
                    <WriteSwitches
                      connector={connector}
                      busy={busy || unread}
                      closing={closing}
                      onEnable={() => setEnabling(id)}
                      onAskClose={() => setClosing(true)}
                      onAnswerClose={(yes) => (yes ? void change(() => api.disableConnectorWrite(id), () => setClosing(false)) : setClosing(false))}
                      onAskMerge={() => setMerging(id)}
                      onStopMerge={() => void change(() => api.setConnectorMerge(id, false), () => {})}
                    />
                  }
                  write={<WriteField connector={connector} busy={busy || unread} onReplace={() => open(id, 'write')} onRetry={() => void change(() => api.retryConnectorWrite(id))} />}
                />
              )}
              {mine === 'write' && has(connector) && (
                <WriteForm
                  id={id}
                  replacing={connector.write.state !== 'none'}
                  busy={busy}
                  error={formError}
                  onSubmit={(token) => void change(() => api.enableConnectorWrite(id, token), () => open(id, 'manage'))}
                  onCancel={() => open(id, 'manage')}
                />
              )}
            </li>
          )
        })}
      </ul>
      <p className="hint conn-note">{ui('没有你要的服务？在“MCP”页可以自己添加任何 MCP 服务器。')}</p>
      {/* Asked before the steps for the second token are shown at all: only a yes opens them. */}
      {enabling && (
        <WriteEnableAsk
          id={enabling}
          onCancel={() => setEnabling(null)}
          onConfirm={() => {
            const id = enabling
            setEnabling(null)
            open(id, 'write')
          }}
        />
      )}
      {/* Asked before merging is allowed: only a yes allows it. What went wrong is said in the form it was asked from. */}
      {merging && (
        <MergeEnableAsk
          onCancel={() => setMerging(null)}
          onConfirm={() => {
            const id = merging
            setMerging(null)
            void change(() => api.setConnectorMerge(id, true), () => {})
          }}
        />
      )}
    </div>
  )
}
