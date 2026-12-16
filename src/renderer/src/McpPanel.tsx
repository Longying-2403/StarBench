// The MCP servers, as a tab of the plugins page. Each server is a row: what kind it is, how long it
// took to start, how many tools it gives and what they cost every request, a gear that opens its
// form, and a switch. Above the rows a search, and a menu to add a server by the form, from a
// configuration copied out of another app, or by writing mcp.json itself. The values of `env` and
// `headers` never come to this page: the form says only that one is saved, and takes a new one in
// its place (main/mcp.ts keeps them).

import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { McpPastedServer, McpServerInput, McpServerStatus } from '../../shared/types.ts'
import { keyStaysWith } from '../../shared/key-address.ts'
import { formatTokens } from '../../shared/stats.ts'
import { ui } from '../../shared/ui-text.ts'
import { ChevronDownIcon, ChevronRightIcon, CrossIcon, PlusIcon, SearchIcon, SettingsIcon } from './icons.tsx'
import { menuItems, moveInMenu } from './menu.ts'
import { Shown } from './Shown.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText, roomStyle, useOutsidePress, usePopupPlace } from './util.ts'

const api = window.harness

/** What a server's form holds while it is open. */
interface Draft {
  name: string
  local: boolean
  command: string
  /** One argument a line, as typed. */
  args: string
  cwd: string
  url: string
  /**
   * The names of `env` or `headers`. `kept`: a value is saved under that name and stays, unless a
   * new one is typed; such a name is not changed in place, as its value is saved under it.
   */
  secrets: { key: string; value: string; kept: boolean }[]
  /** A remote server that is there: the address its saved headers were given for. */
  savedUrl?: string
}

const draftOf = (server: McpServerStatus): Draft => ({
  name: server.name,
  local: server.transport === 'stdio',
  command: server.setup.command ?? '',
  args: (server.setup.args ?? []).join('\n'),
  cwd: server.setup.cwd ?? '',
  url: server.setup.url ?? '',
  secrets: server.setup.secretKeys.map((key) => ({ key, value: '', kept: true })),
  ...(server.transport === 'stdio' ? {} : { savedUrl: server.setup.url })
})

const newDraft = (local: boolean): Draft => ({ name: '', local, command: '', args: '', cwd: '', url: '', secrets: [] })

/**
 * The address now leads elsewhere than the one the saved headers were for: they are not sent there
 * (main/mcp.ts says so too), and are typed again. The kind is changed only with the names cleared.
 */
const movedOf = (draft: Draft): boolean => !draft.local && draft.savedUrl !== undefined && !keyStaysWith(draft.savedUrl, draft.url.trim())

/**
 * The form as it is sent: a line that is empty is no argument; a saved value nobody replaced is sent
 * by its name alone, and so is a saved header left empty where the address moved (which is refused).
 */
const inputOf = (draft: Draft): McpServerInput => {
  const moved = movedOf(draft)
  return {
    name: draft.name,
    ...(draft.local
      ? { command: draft.command, args: draft.args.split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line !== ''), cwd: draft.cwd }
      : { url: draft.url }),
    secrets: draft.secrets.filter((s) => s.key.trim() || s.value).map((s) => (s.kept && !(moved && s.value) ? { key: s.key } : { key: s.key, value: s.value }))
  }
}

/** What a pasted server runs, as one line: an argument with blanks in it, or none at all, in quotes. */
const runLineOf = (server: McpPastedServer): string =>
  server.command !== undefined ? [server.command, ...(server.args ?? [])].map((part) => (part === '' || /\s/.test(part) ? `"${part}"` : part)).join(' ') : (server.url ?? '')

/** Where the page adds a server from. */
type Adding = 'local' | 'remote' | 'paste' | 'json'

/** The tool names as the model sees them start with this; the rows show what follows it. */
const prefixOf = (tool: string): string => `${tool.split('__').slice(0, 2).join('__')}__`
const shortOf = (tool: string): string => tool.split('__').slice(2).join('__')

const kindText = (server: McpServerStatus): string => (server.transport === 'stdio' ? ui('本地进程') : ui('远程服务'))

/** How many: English says one of them in a form of its own. */
const toolsText = (count: number): string => (count === 1 ? ui('1 个工具') : ui('{0} 个工具', count))
const serversText = (count: number): string => (count === 1 ? ui('1 个服务器') : ui('{0} 个服务器', count))
const valuesText = (count: number): string => (count === 1 ? ui('1 个值会加密保存') : ui('{0} 个值会加密保存', count))

function metaOf(server: McpServerStatus): ReactNode {
  const kind = kindText(server)
  if (server.state === 'disabled') return `${kind} · ${ui('已停用，工具不会发给模型')}`
  if (server.state === 'connecting') return `${kind} · ${ui('正在连接…')}`
  if (server.state === 'error') return `${kind} · ${ui('没有连上')}`
  const started = server.startedMs !== undefined ? ` · ${ui('启动 {0} 秒', (server.startedMs / 1000).toFixed(1))}` : ''
  const tokens = (
    <span className="mcp-tokens" tabIndex={0} data-tip={ui('工具的名称、说明和参数格式加起来，按字数估算。每发一条消息，这些都会一起发给模型：会占上下文，也会多花一点钱。用不到的服务器停用就能省下来。')}>
      {ui('约 {0} Token', formatTokens(server.toolTokens ?? 0))}
    </span>
  )
  return (
    <>
      {kind}
      {started}
      {' · '}
      {uiNodes('{0}（{1}）', toolsText(server.tools.length), tokens)}
    </>
  )
}

function badgeOf(server: McpServerStatus): ReactNode {
  if (server.state === 'disabled') return <span className="badge">{ui('已停用')}</span>
  if (server.state === 'connecting') return <span className="badge badge-waiting">{ui('连接中')}</span>
  if (server.state === 'error') return <span className="badge badge-error">{ui('出错')}</span>
  return null
}

/** What goes with every message: the servers that are connected, their tools, and a guess at what those cost. */
function summaryOf(servers: readonly McpServerStatus[]): string {
  const live = servers.filter((server) => server.state === 'connected')
  const tools = live.reduce((sum, server) => sum + server.tools.length, 0)
  if (tools === 0) return ui('现在没有 MCP 工具会发给模型。')
  const tokens = live.reduce((sum, server) => sum + (server.toolTokens ?? 0), 0)
  return ui('现在每条消息都会带上 {0}的 {1}，约 {2} Token。', serversText(live.length), toolsText(tools), formatTokens(tokens))
}

/** The way to add a server, at the right of the search: a button and its menu. */
function AddMenu({ onChoose }: { onChoose: (how: Adding) => void }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Three entries of two lines, a divider and one more: `.menu` sits 6px from the button.
  const place = usePopupPlace(open, triggerRef, 250, 6)
  const close = (refocus: boolean): void => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }
  useOutsidePress(open, rootRef, () => close(false))
  useEffect(() => {
    if (open) menuItems(menuRef.current)[0]?.focus({ preventScroll: true })
  }, [open])
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
      return
    }
    moveInMenu(e, menuRef.current)
  }
  const choose = (how: Adding): void => {
    setOpen(false)
    onChoose(how)
  }
  const entry = (how: Adding, name: string, path: string): ReactNode => (
    <button type="button" role="menuitem" className="menu-item" onClick={() => choose(how)}>
      <span className="menu-item-text">
        <span className="menu-item-name">{name}</span>
        <span className="menu-item-path">{path}</span>
      </span>
    </button>
  )
  return (
    <div className="add-root" ref={rootRef}>
      <button ref={triggerRef} type="button" className="btn add-trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
        <PlusIcon />
        {ui('添加')}
        <ChevronDownIcon />
      </button>
      {open && (
        <div ref={menuRef} className="menu add-menu" role="menu" aria-label={ui('添加 MCP 服务器')} data-side={place.side} style={roomStyle(place)} onKeyDown={onKeyDown}>
          {entry('local', ui('本地进程'), ui('用一条命令在这台电脑上启动'))}
          {entry('remote', ui('远程服务'), ui('填网址，连到别处的服务器'))}
          {entry('paste', ui('粘贴 JSON 配置'), ui('从别的应用复制来的 mcpServers'))}
          <div className="menu-divider" />
          {entry('json', ui('直接编辑 mcp.json'), ui('高级'))}
        </div>
      )}
    </div>
  )
}

/** A server's form: to add one, or to change one that is there. */
function ServerForm({
  draft,
  onDraft,
  was,
  busy,
  error,
  deleting,
  onSave,
  onCancel,
  onDelete,
  onDeleteAnswer
}: {
  draft: Draft
  onDraft: (next: Draft) => void
  /** The server's name before it was changed here; null for one that is being added. */
  was: string | null
  busy: boolean
  error: string
  /** The question whether to delete it is open. */
  deleting: boolean
  onSave: () => void
  onCancel: () => void
  onDelete: () => void
  onDeleteAnswer: (yes: boolean) => void
}) {
  const set = (change: Partial<Draft>): void => onDraft({ ...draft, ...change })
  const setSecret = (index: number, change: Partial<Draft['secrets'][number]>): void =>
    set({ secrets: draft.secrets.map((secret, at) => (at === index ? { ...secret, ...change } : secret)) })
  const local = draft.local
  // The saved headers stay behind once the address leads elsewhere: each is typed again in its row.
  const moved = movedOf(draft) && draft.secrets.some((secret) => secret.kept)
  const title = was === null ? ui('添加 MCP 服务器') : ui('编辑 {0}', was)
  return (
    <form
      className="mcp-form"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
    >
      <h3>{title}</h3>
      <label className="mcp-field">
        <span>{ui('名称（模型看到的工具名会带上它）')}</span>
        <input value={draft.name} placeholder={ui('例如 filesystem')} onChange={(e) => set({ name: e.target.value })} autoFocus={was === null} spellCheck={false} />
      </label>
      <div className="mcp-field">
        <span>{ui('类型')}</span>
        <div className="mcp-kind" role="group" aria-label={ui('类型')}>
          {/* Env is no header: the names go with the kind they were written for. */}
          <button type="button" aria-pressed={local} onClick={() => !local && set({ local: true, secrets: [] })}>
            {ui('本地进程')}
          </button>
          <button type="button" aria-pressed={!local} onClick={() => local && set({ local: false, secrets: [] })}>
            {ui('远程服务')}
          </button>
        </div>
      </div>
      {local ? (
        <>
          <label className="mcp-field">
            <span>{ui('命令')}</span>
            <input className="mcp-mono" value={draft.command} placeholder={ui('例如 npx')} onChange={(e) => set({ command: e.target.value })} spellCheck={false} />
          </label>
          <label className="mcp-field">
            <span>{ui('参数（一行一个）')}</span>
            <textarea className="mcp-mono" rows={3} value={draft.args} onChange={(e) => set({ args: e.target.value })} spellCheck={false} />
          </label>
          <label className="mcp-field">
            <span>{ui('工作文件夹（可以不填）')}</span>
            <input className="mcp-mono" value={draft.cwd} onChange={(e) => set({ cwd: e.target.value })} spellCheck={false} />
          </label>
        </>
      ) : (
        <label className="mcp-field">
          <span>{ui('网址')}</span>
          <input className="mcp-mono" value={draft.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} spellCheck={false} />
        </label>
      )}
      <div className="mcp-field">
        <span>{local ? ui('环境变量') : ui('请求头')}</span>
        <div className="mcp-secrets">
          {draft.secrets.length === 0 && <span className="hint">{ui('没有。')}</span>}
          {moved && (
            <span className="mcp-moved" role="status">
              {ui('网址换到了别的地方：已保存的请求头不会发过去，请重新填写。')}
            </span>
          )}
          {draft.secrets.map((secret, index) => (
            <div className="mcp-secret" key={index}>
              {secret.kept ? (
                <span className="mcp-secret-key">{secret.key}</span>
              ) : (
                <input
                  className="mcp-mono"
                  value={secret.key}
                  placeholder={local ? ui('变量名') : ui('请求头名')}
                  aria-label={local ? ui('变量名') : ui('请求头名')}
                  onChange={(e) => setSecret(index, { key: e.target.value })}
                  spellCheck={false}
                />
              )}
              {secret.kept && !moved ? (
                <span className="mcp-kept">
                  <strong>{ui('已加密保存')}</strong>
                  <span>{ui('值不显示')}</span>
                  <button type="button" className="btn btn-small" onClick={() => setSecret(index, { kept: false, value: '' })}>
                    {ui('更换')}
                  </button>
                </span>
              ) : (
                <input
                  className="mcp-mono"
                  type="password"
                  value={secret.value}
                  placeholder={ui('值（会加密保存）')}
                  aria-label={ui('值（会加密保存）')}
                  onChange={(e) => setSecret(index, { value: e.target.value })}
                  autoComplete="off"
                />
              )}
              <button type="button" className="icon-btn" aria-label={ui('删掉这一项')} data-tip={ui('删掉这一项')} onClick={() => set({ secrets: draft.secrets.filter((_, at) => at !== index) })}>
                <CrossIcon />
              </button>
            </div>
          ))}
          <button type="button" className="mcp-add-entry" onClick={() => set({ secrets: [...draft.secrets, { key: '', value: '', kept: false }] })}>
            {local ? ui('＋ 添加变量') : ui('＋ 添加请求头')}
          </button>
        </div>
      </div>
      <p className="hint">
        {local
          ? ui('环境变量的值会用系统凭据加密后保存在本机，表单里不显示；换电脑或换 Windows 账户后要重新填。')
          : ui('请求头的值会用系统凭据加密后保存在本机，表单里不显示；换电脑或换 Windows 账户后要重新填。')}
        <br />
        {local ? ui('参数不加密，会照原样写进 mcp.json：令牌之类请放进环境变量。') : ui('网址不加密，会照原样写进 mcp.json：令牌之类请放进请求头。')}
      </p>
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
      {deleting && was !== null && (
        <div className="mcp-confirm" role="alert">
          <span>{ui('删除 {0}？它会从 mcp.json 里拿掉，它的工具也不再发给模型。', was)}</span>
          <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={() => onDeleteAnswer(true)}>
            {ui('删除')}
          </button>
          <button type="button" className="btn btn-small" onClick={() => onDeleteAnswer(false)}>
            {ui('先不删')}
          </button>
        </div>
      )}
      <div className="mcp-actions">
        {was !== null && (
          <button type="button" className="btn btn-danger" disabled={busy || deleting} onClick={onDelete}>
            {ui('删除这个服务器')}
          </button>
        )}
        <button type="button" className="btn" onClick={onCancel}>
          {ui('取消')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {was === null ? ui('添加并连接') : ui('保存并连接')}
        </button>
      </div>
    </form>
  )
}

export function McpPanel({ onCount }: { onCount?: (count: number) => void }) {
  const [servers, setServers] = useState<McpServerStatus[] | null>(null)
  /** Why mcp.json did not take effect, where it did not. */
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** The rows whose tools are shown. */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  /** The server whose form is open, by its name. */
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState<Adding | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [formError, setFormError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [query, setQuery] = useState('')
  const [pasted, setPasted] = useState('')
  const [found, setFound] = useState<McpPastedServer[] | null>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [json, setJson] = useState<string | null>(null)
  /** mcp.json is no JSON for now: nothing of it is shown, and it is not saved from here. */
  const [hidden, setHidden] = useState(false)
  /** mcp.json did not load when the app last read it. */
  const [unloaded, setUnloaded] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)

  /** What the app says of mcp.json and of its servers, as it has just read the file. */
  const took = (mcp: { servers: McpServerStatus[]; error?: string }): void => {
    setServers(mcp.servers)
    // A hand-edited file that no longer parses would otherwise just look like "nothing changed".
    setLoadError(mcp.error ? ui('mcp.json 无法加载，文件里的内容没有生效：{0}', mcp.error) : '')
    setUnloaded(Boolean(mcp.error))
  }

  useEffect(() => {
    let over = false
    let again: number | undefined
    const load = (): void => {
      api.getMcp().then(
        (mcp) => {
          if (!over) took(mcp)
        },
        (err: unknown) => {
          if (over) return
          // Nothing can be changed while the file cannot be read: it is asked for again until it can be.
          setLoadError(errorText(err))
          again = window.setTimeout(load, 2000)
        }
      )
    }
    load()
    return () => {
      over = true
      window.clearTimeout(again)
    }
  }, [])

  // A file that did not load is put right in another program, and nothing says when: it is asked
  // for again until it loads, and the app reads it anew each time.
  useEffect(() => {
    if (!unloaded) return
    let over = false
    let timer: number | undefined
    // Asked again a while after each answer, so that asking never piles up while a file is waited for.
    const later = (): void => {
      timer = window.setTimeout(() => {
        void api
          .getMcp()
          .then(
            (mcp) => {
              if (!over) took(mcp)
            },
            () => {}
          )
          .finally(() => {
            if (!over) later()
          })
      }, 3000)
    }
    later()
    return () => {
      over = true
      window.clearTimeout(timer)
    }
  }, [unloaded])

  // Put right meanwhile, it is shown after all.
  useEffect(() => {
    if (hidden && !unloaded) startAdding('json')
  }, [hidden, unloaded])

  useEffect(() => {
    if (servers) onCount?.(servers.length)
  }, [servers, onCount])

  // Connecting happens in the background; keep asking until every server has settled.
  const connecting = servers?.some((server) => server.state === 'connecting') ?? false
  useEffect(() => {
    if (!connecting) return
    const timer = setInterval(() => void api.mcpStatus().then(setServers, () => {}), 1000)
    return () => clearInterval(timer)
  }, [connecting])

  // What was just opened above the list is brought into view, wherever it was asked for.
  useEffect(() => {
    if (adding) addRef.current?.scrollIntoView({ block: 'nearest' })
  }, [adding, found])

  const closeForms = (): void => {
    setEditing(null)
    setAdding(null)
    setDraft(null)
    setFormError('')
    setDeleting(false)
    setFound(null)
    setJson(null)
    setHidden(false)
  }

  /**
   * Makes a change; what the app answers is the list from then on. What went wrong is said in the
   * form it was made from (`done` given: the form closes once it went well), or above the rows.
   */
  const change = async (action: () => Promise<McpServerStatus[]>, done?: () => void): Promise<void> => {
    setBusy(true)
    setError('')
    setFormError('')
    try {
      setServers(await action())
      done?.()
    } catch (err) {
      if (done) setFormError(errorText(err))
      else setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  /** What was said of a form is about what it held then: a change of it takes that away. */
  const editDraft = (next: Draft): void => {
    setDraft(next)
    setFormError('')
  }

  const openForm = (server: McpServerStatus): void => {
    if (editing === server.name) return closeForms()
    closeForms()
    setEditing(server.name)
    setDraft(draftOf(server))
  }

  const startAdding = (how: Adding): void => {
    closeForms()
    setError('')
    setAdding(how)
    if (how === 'local' || how === 'remote') setDraft(newDraft(how === 'local'))
    if (how === 'paste') setPasted('')
    if (how === 'json') {
      api.getMcp().then(
        (mcp) => {
          took(mcp)
          setHidden(mcp.config === null)
          setJson(mcp.config)
        },
        (err) => setFormError(errorText(err))
      )
    }
  }

  const readPasted = (): void => {
    setFormError('')
    api.readPastedMcp(pasted).then(
      (list) => {
        setFound(list)
        setPicked(new Set(list.filter((server) => !server.problem).map((server) => server.name)))
      },
      (err) => setFormError(errorText(err))
    )
  }

  const toggleTools = (name: string): void =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(name)) next.add(name)
      return next
    })

  const words = query.trim().toLowerCase()
  const shown = (servers ?? []).filter((server) => !words || server.name.toLowerCase().includes(words) || server.tools.some((tool) => tool.toLowerCase().includes(words)))

  const addingForm =
    adding === 'local' || adding === 'remote' ? (
      draft && (
        <ServerForm
          draft={draft}
          onDraft={editDraft}
          was={null}
          busy={busy}
          error={formError}
          deleting={false}
          onSave={() => void change(() => api.saveMcpServer(null, inputOf(draft)), closeForms)}
          onCancel={closeForms}
          onDelete={() => {}}
          onDeleteAnswer={() => {}}
        />
      )
    ) : adding === 'paste' ? (
      <div className="mcp-panel">
        {found ? (
          <>
            <h3>{ui('从粘贴的配置里找到 {0}', serversText(found.length))}</h3>
            <div className="mcp-found">
              {found.map((server) => (
                <label key={server.name}>
                  <input
                    type="checkbox"
                    checked={picked.has(server.name)}
                    disabled={server.problem !== undefined}
                    onChange={(e) =>
                      setPicked((was) => {
                        const next = new Set(was)
                        if (e.target.checked) next.add(server.name)
                        else next.delete(server.name)
                        return next
                      })
                    }
                  />
                  {/* Read before it is added, as it will be used: a character that would not show is marked (Shown). */}
                  <strong>
                    <Shown text={server.name} />
                  </strong>
                  {/* One that cannot be added is told by what is wrong with it alone: its kind is not known. */}
                  {server.problem ? (
                    <span className="row-error">{server.problem}</span>
                  ) : (
                    <>
                      <span className="row-meta">
                        {server.transport === 'stdio' ? ui('本地进程') : ui('远程服务')}
                        {server.replaces && ` · ${ui('已经有同名的，会替换它')}`}
                        {server.secretKeys.length > 0 && ` · ${valuesText(server.secretKeys.length)}`}
                      </span>
                      {/* What it runs, or where it connects, read before it is added: pasted text is often from a web page. */}
                      <code className="mcp-found-run">
                        <Shown text={runLineOf(server)} />
                      </code>
                    </>
                  )}
                </label>
              ))}
            </div>
            {formError && (
              <div className="msg-error" role="alert">
                {formError}
              </div>
            )}
            <div className="mcp-actions">
              <button type="button" className="btn" onClick={() => setFound(null)}>
                {ui('返回修改')}
              </button>
              <button type="button" className="btn btn-primary" disabled={busy || picked.size === 0} onClick={() => void change(() => api.addPastedMcp(pasted, [...picked]), closeForms)}>
                {ui('添加勾选的')}
              </button>
            </div>
          </>
        ) : (
          <>
            <h3>{ui('粘贴 JSON 配置')}</h3>
            <p className="hint">{ui('其他应用（Claude Desktop、Cursor、VS Code 等）的 mcpServers 配置可以直接贴进来，先列出会加哪些，再由你勾选添加。贴进来的密钥会加密保存。')}</p>
            <textarea
              className="mcp-mono"
              rows={10}
              value={pasted}
              onChange={(e) => {
                setPasted(e.target.value)
                setFormError('')
              }}
              aria-label={ui('JSON 配置')}
              spellCheck={false}
              autoFocus
            />
            {formError && (
              <div className="msg-error" role="alert">
                {formError}
              </div>
            )}
            <div className="mcp-actions">
              <button type="button" className="btn" onClick={closeForms}>
                {ui('取消')}
              </button>
              <button type="button" className="btn btn-primary" disabled={!pasted.trim()} onClick={readPasted}>
                {ui('识别')}
              </button>
            </div>
          </>
        )}
      </div>
    ) : adding === 'json' && hidden ? (
      <div className="mcp-panel">
        <h3>{ui('直接编辑 mcp.json（高级）')}</h3>
        <p className="hint">{ui('mcp.json 现在不是有效的 JSON，所以这里不显示它的内容，也不能从这里保存。请用别的编辑器把它改好；保存之后，这一页会自己读到。')}</p>
        {formError && (
          <div className="msg-error" role="alert">
            {formError}
          </div>
        )}
        <div className="mcp-actions">
          <button type="button" className="btn" onClick={closeForms}>
            {ui('取消')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void api.showMcpFile().catch((err: unknown) => setFormError(errorText(err)))}>
            {ui('打开所在文件夹')}
          </button>
        </div>
      </div>
    ) : adding === 'json' ? (
      <div className="mcp-panel">
        <h3>{ui('直接编辑 mcp.json（高级）')}</h3>
        <p className="hint">
          {ui('格式和其他应用通用。加密保存的值写作 {0}：留着它就是不改；要换值就填新的，或在列表里点那一行的编辑按钮。', ui('<已加密>'))}
          {json?.includes(ui('<已隐藏>')) && (
            <>
              <br />
              {ui('写作 {0} 的值写法不对，所以没有显示：值要是一段带引号的文字。换成真正的值才能保存；想看原来写了什么，用别的编辑器打开 mcp.json。', ui('<已隐藏>'))}
            </>
          )}
        </p>
        <textarea
          className="mcp-mono"
          rows={14}
          value={json ?? ''}
          disabled={json === null}
          onChange={(e) => {
            setJson(e.target.value)
            setFormError('')
          }}
          aria-label="mcp.json"
          spellCheck={false}
        />
        {formError && (
          <div className="msg-error" role="alert">
            {formError}
          </div>
        )}
        <div className="mcp-actions">
          <button type="button" className="btn" onClick={closeForms}>
            {ui('取消')}
          </button>
          <button type="button" className="btn btn-primary" disabled={busy || json === null} onClick={() => void change(() => api.saveMcp(json ?? ''), closeForms)}>
            {ui('保存并连接')}
          </button>
        </div>
      </div>
    ) : null

  return (
    <div className="page-tab-body">
      <p className="hint">
        {ui('MCP 服务器给模型提供现成的工具。配置使用通用的 mcpServers 格式，可以直接粘贴其他应用里的配置。在“每次询问”和“工作区内修改”模式下，每次调用 MCP 工具前都会先问你；在确认框里选了“本次会话不再询问”的那个工具，在那个对话里不再问，重启应用后恢复。在“完全权限”模式下直接执行，不再询问；在“仅可查看”模式下不执行。环境变量和请求头里的值会用系统凭据加密后保存在本机的 mcp.json 里，换电脑或换 Windows 账户后需要重新填写。')}
      </p>
      <div className="page-search-bar">
        <label className="page-search">
          <SearchIcon />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={ui('搜索 MCP 服务器或工具')} aria-label={ui('搜索 MCP 服务器或工具')} />
        </label>
        <AddMenu onChoose={startAdding} />
      </div>
      {servers && <p className="mcp-summary">{summaryOf(servers)}</p>}
      {loadError && (
        <div className="msg-error" role="alert">
          {loadError}
        </div>
      )}
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
      {addingForm && <div ref={addRef}>{addingForm}</div>}
      <h2 className="page-group-title">{ui('服务器')}</h2>
      {servers?.length === 0 && <p className="page-empty">{ui('还没有 MCP 服务器。点右上的“添加”开始。')}</p>}
      {servers && servers.length > 0 && shown.length === 0 && <p className="page-empty">{ui('没有名字或工具里带“{0}”的服务器。', query.trim())}</p>}
      <ul className="rows">
        {shown.map((server) => {
          const toolsOpen = open.has(server.name)
          const formOpen = editing === server.name && draft !== null
          const off = server.state === 'disabled'
          return (
            <li key={server.name} className={`row mcp-row${off ? ' mcp-off' : ''}`}>
              <div className="mcp-line">
                <div
                  className="mcp-main"
                  role="button"
                  tabIndex={0}
                  aria-expanded={toolsOpen}
                  aria-label={toolsOpen ? ui('{0}：收起工具', server.name) : ui('{0}：展开工具', server.name)}
                  onClick={(e) => {
                    // The guess at the tokens has a tip of its own, and is no press on the row.
                    if (!(e.target instanceof Element && e.target.closest('.mcp-tokens'))) toggleTools(server.name)
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
                    e.preventDefault()
                    toggleTools(server.name)
                  }}
                >
                  <div className="row-title">
                    <span className="mcp-caret" aria-hidden="true">
                      <ChevronRightIcon />
                    </span>
                    {server.name}
                    {badgeOf(server)}
                  </div>
                  <div className="row-meta">{metaOf(server)}</div>
                  {server.error && <div className="row-error">{server.error}</div>}
                </div>
                <div className="mcp-side">
                  {server.state === 'error' && (
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => void change(() => api.reconnectMcpServer(server.name))}>
                      {ui('重试')}
                    </button>
                  )}
                  <button type="button" className="icon-btn" aria-expanded={formOpen} aria-label={ui('编辑 {0}', server.name)} data-tip={ui('编辑 {0}', server.name)} onClick={() => openForm(server)}>
                    <SettingsIcon />
                  </button>
                  {/* Not disabled while a change is saved, only deaf to presses: a switch that is disabled loses the keyboard's focus. */}
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    checked={!off}
                    aria-disabled={busy || undefined}
                    onChange={() => {
                      if (!busy) void change(() => api.setMcpEnabled(server.name, off))
                    }}
                    aria-label={ui('启用 MCP 服务器 {0}', server.name)}
                  />
                </div>
              </div>
              {toolsOpen && (
                <div className="mcp-tools">
                  {off ? (
                    <span className="row-meta">{ui('停用中。打开开关、连上以后才看得到它的工具。')}</span>
                  ) : server.state !== 'connected' ? (
                    <span className="row-meta">{ui('连上以后才看得到它的工具。')}</span>
                  ) : server.tools.length === 0 ? (
                    <span className="row-meta">{ui('这个服务器没有工具。')}</span>
                  ) : (
                    <>
                      <span className="row-meta">{uiNodes('模型看到的名字前面还有 {0}：', <code key="prefix">{prefixOf(server.tools[0])}</code>)}</span>
                      {server.tools.map((tool) => (
                        <span key={tool} className="mcp-chip">
                          {shortOf(tool)}
                        </span>
                      ))}
                    </>
                  )}
                </div>
              )}
              {formOpen && (
                <ServerForm
                  draft={draft}
                  onDraft={editDraft}
                  was={server.name}
                  busy={busy}
                  error={formError}
                  deleting={deleting}
                  onSave={() => void change(() => api.saveMcpServer(server.name, inputOf(draft)), closeForms)}
                  onCancel={closeForms}
                  onDelete={() => setDeleting(true)}
                  onDeleteAnswer={(yes) => (yes ? void change(() => api.removeMcpServer(server.name), closeForms) : setDeleting(false))}
                />
              )}
            </li>
          )
        })}
      </ul>
      <button type="button" className="mcp-raw-link" onClick={() => startAdding('json')}>
        {ui('直接编辑 mcp.json（高级）')}
      </button>
    </div>
  )
}
