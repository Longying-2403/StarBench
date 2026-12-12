// The connectors, as a tab of the plugins page: services the app knows how to reach by itself
// (shared/connectors.ts). Each is a row: whose token it has, how many tools it gives and what they
// cost every request, a gear that opens what is kept of it, and a switch. One that has no token
// has a button to connect it, which opens the two steps: make a token on the service's own page,
// paste it here. No token comes back to this page: the forms say only that one is kept, and take a
// new one in its place (main/connectors.ts keeps them).

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { CONNECTORS, TOKEN_DAYS } from '../../shared/connectors.ts'
import type { ConnectorId, ConnectorStatus, ConnectorsState } from '../../shared/connectors.ts'
import { formatTokens } from '../../shared/stats.ts'
import { ui } from '../../shared/ui-text.ts'
import { GitHubIcon, SettingsIcon } from './icons.tsx'
import { Notice } from './Notice.tsx'
import { sayFailure } from './OwnFiles.tsx'
import { Shown } from './Shown.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText } from './util.ts'

const api = window.harness

/** The mark before a connector's name. */
const MARKS: Record<ConnectorId, () => ReactNode> = {
  github: () => <GitHubIcon />
}

/** What a connector is for, in a line. */
const ABOUT: Record<ConnectorId, () => string> = {
  github: () => ui('让模型读你的仓库、Issue 和 Pull Request，包括私人仓库。')
}

/** The form that is open under a row: the two steps that take a token, or what is kept of the connector. */
interface OpenForm {
  id: ConnectorId
  kind: 'token' | 'manage'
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
      {ui('约 {0} Token', formatTokens(connector.toolTokens ?? 0))}
    </span>
  )
  return (
    <>
      {who}
      {ui('只读')}
      {' · '}
      {uiNodes('{0}（{1}）', toolsText(connector.tools.length), tokens)}
    </>
  )
}

/** What goes with every message: the tools of the connectors that are connected, and a guess at what those cost. */
function summaryOf(connectors: readonly ConnectorStatus[]): string {
  const live = connectors.filter((connector) => connector.state === 'connected')
  const tools = live.reduce((sum, connector) => sum + connector.tools.length, 0)
  if (tools === 0) return ui('现在没有连接器的工具会发给模型。')
  const tokens = live.reduce((sum, connector) => sum + (connector.toolTokens ?? 0), 0)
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
          {ui('这一版只读：模型能看仓库里的文件、Issue 和 Pull Request，不能改。真正起限制作用的是令牌本身：创建页面里预填的权限全部是只读。')}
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
        <button type="button" className="btn" onClick={onCancel}>
          {ui('取消')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || token.trim() === ''}>
          {busy ? ui('正在连接…') : ui('连接')}
        </button>
      </div>
    </form>
  )
}

/** What is kept of a connector that has a token: whose it is, that it is kept, its tools, and the way to end it. */
function ManageForm({ connector, busy, error, asking, onReplace, onClose, onAsk, onAnswer }: {
  connector: ConnectorStatus
  busy: boolean
  error: string
  /** The question whether to disconnect it is open. */
  asking: boolean
  onReplace: () => void
  onClose: () => void
  onAsk: () => void
  onAnswer: (yes: boolean) => void
}) {
  const place = CONNECTORS[connector.id]
  const title = ui('{0} 连接器', place.label)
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
        <div className="mcp-secrets conn-kept">
          <span className="mcp-kept">
            <strong>{ui('已加密保存')}</strong>
            <span>{ui('值不显示')}</span>
            <button type="button" className="btn btn-small" disabled={busy} onClick={onReplace}>
              {ui('更换')}
            </button>
          </span>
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
      {error && (
        <div className="msg-error" role="alert">
          <Shown text={error} />
        </div>
      )}
      {asking && (
        <div className="mcp-confirm" role="alert">
          <span>{ui('断开 {0}？这里保存的令牌会删掉，模型不再有它的工具。{0} 那边的令牌还在：请到 {0} 的令牌设置里撤销它。', place.label)}</span>
          <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => onAnswer(true)}>
            {ui('断开')}
          </button>
          <button type="button" className="btn btn-small" onClick={() => onAnswer(false)}>
            {ui('先不断开')}
          </button>
        </div>
      )}
      <div className="mcp-actions">
        <button type="button" className="btn btn-danger" disabled={busy || asking} onClick={onAsk}>
          {ui('断开连接')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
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
  const waiting = state ? state.unread || state.connectors.some((connector) => connector.state === 'connecting') : false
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
        {ui('模型读到的内容（包括私人仓库里的）会发给这个对话所用的模型服务；用本地模型时留在这台电脑上。')}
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
                />
              )}
            </li>
          )
        })}
      </ul>
      <p className="hint conn-note">{ui('没有你要的服务？在“MCP”页可以自己添加任何 MCP 服务器。')}</p>
    </div>
  )
}
