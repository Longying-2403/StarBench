import { serviceDisplayText } from '../../shared/types.ts'
import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { CHATGPT_HELP_URL, LOCAL_SERVERS, PROVIDER_KINDS, PROVIDER_PRESETS, isLocalAddress, serviceHost } from '../../shared/types.ts'
import { sendsKeySafely } from '../../shared/key-address.ts'
import type { ModelChoice, ProviderInfo, ProviderKind, Settings } from '../../shared/types.ts'
import { ABOUT, buildLabel, runningLabel } from '../../shared/about.ts'
import { knownModels, newModels, showing } from '../../shared/model-picks.ts'
import { newsOf } from '../../shared/news.ts'
import { providerLabel } from '../../shared/provider-choices.ts'
import { CAP_MIN, SHARE_MAX, SHARE_MIN, isCap } from '../../shared/compaction.ts'
import { isCompressionProfile, type CompressionChange } from '../../shared/compression-profile.ts'
import { SEND_KEYS, keysInText } from '../../shared/shortcuts.ts'
import type { EnterKey } from '../../shared/shortcuts.ts'
import { formatTokens, readWindow } from '../../shared/stats.ts'
import { THEMES } from '../../shared/theme.ts'
import type { Theme } from '../../shared/theme.ts'
import { isUiLanguage, UI_LANGUAGES } from '../../shared/ui-language.ts'
import { ui } from '../../shared/ui-text.ts'
import { buildOf, releasePage } from '../../shared/update.ts'
import { AddProviderMenu } from './AddProviderMenu.tsx'
import type { AddChoice } from './AddProviderMenu.tsx'
import { AvailableModels } from './AvailableModels.tsx'
import { ChatGptButton, ChatGptPane } from './ChatGptPane.tsx'
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, GitHubIcon, GlobeIcon, IssueIcon, MonitorIcon, MoonIcon, SunIcon } from './icons.tsx'
import { listKey, listProblem, useModelLists } from './model-lists.ts'
import type { ModelList } from './model-lists.ts'
import { NewsDot, hasNews, newsSeen, useNews } from './News.tsx'
import { Notice } from './Notice.tsx'
import { sayFailure } from './OwnFiles.tsx'
import { TestFindings, useProviderTest } from './ProviderTest.tsx'
import { SETTINGS_TEXT } from './settings-text.ts'
import { AutoUpdateRow, UpdateButton, UpdateStatus, useUpdates } from './UpdateCheck.tsx'
import { UsageTab } from './UsagePage.tsx'
import { TextLookRows } from './TextLook.tsx'
import { uiNodes } from './ui-nodes.tsx'
import { errorText, isMac } from './util.ts'
import { worktreesApi } from './worktree-api.ts'

const api = window.harness
/** The shares of the context at which a conversation can be set to be compacted, in percent. */
const LEAST = Math.round(SHARE_MIN * 100)
const MOST = Math.round(SHARE_MAX * 100)

// Skills and MCP are tabs of the plugins page (PluginsPage.tsx), beside the plugins.
const TABS = ['model', 'usage', 'general', 'appearance', 'about'] as const
type TabId = (typeof TABS)[number]
/** A section of the settings, for whoever sends the person to one. */
export type SettingsTab = TabId

const KIND_LABELS: Record<ProviderKind, string> = {
  get 'openai-chat'() { return ui('OpenAI 兼容（Chat Completions）') },
  get 'openai-responses'() { return ui('{0}（{1}）', 'OpenAI', 'Responses API') },
  get anthropic() { return ui('{0}（{1}）', 'Anthropic', 'Messages API') },
  get gemini() { return ui('{0}（{1}）', 'Gemini', 'Gemini API') }
}
const KIND_HINTS: Record<ProviderKind, string> = {
  get 'openai-chat'() { return ui('DeepSeek 和大多数兼容 OpenAI 格式的服务都用这种。') },
  get 'openai-responses'() { return ui('OpenAI 自己的新接口，能返回思考摘要。xAI 也推荐用这种，要联网搜索也得用它。') },
  get anthropic() { return ui('Claude 的接口。') },
  get gemini() { return ui('Google 自己的接口，能用 Google 搜索，能返回思考摘要。') }
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** What the form is filled with: an existing provider, or a starting point for a new one. */
interface Draft {
  /** Absent for a provider that is being added. */
  id?: string
  name: string
  kind: ProviderKind
  baseURL: string
  model: string
  /** Whether a key is stored for it. */
  hasApiKey: boolean
  keyHint: string
}

function ProviderForm({
  title,
  draft,
  removable,
  planOffered,
  onBack,
  onChanged
}: {
  /** What the page is for: adding a service, or changing the one that is named. */
  title: string
  draft: Draft
  /** The last provider stays. */
  removable: boolean
  /** Signing in with ChatGPT is on offer one step back, for a person without a key. */
  planOffered: boolean
  onBack: () => void
  onChanged: (settings: Settings) => void
}) {
  const [name, setName] = useState(draft.name)
  const [kind, setKind] = useState(draft.kind)
  const [baseURL, setBaseURL] = useState(draft.baseURL)
  const [model, setModel] = useState(draft.model)
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<ModelChoice[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /** Removing takes a second press. */
  const [confirming, setConfirming] = useState(false)

  /** A model server on this computer or the local network: it asks for no key, and has its own needs. */
  const local = isLocalAddress(baseURL)
  /** The address names another host than the stored key was given for: saving leaves that key behind (settings-model.ts). */
  const movedHost = draft.hasApiKey && hostOf(baseURL.trim()) !== hostOf(draft.baseURL)
  /** A key sent here would cross the network as it is, or reach whoever answers for a name: none is saved for it (shared/key-address.ts). */
  const plainHttp = /^http:\/\//i.test(baseURL.trim()) && !sendsKeySafely(baseURL.trim())
  /** A key goes along when the form is saved: one typed in, or the stored one where the host stays. */
  const keyGoesAlong = Boolean(apiKey.trim()) || (draft.hasApiKey && !movedHost)
  /**
   * The key would go to such an address. It is not saved for it (settings-model.ts), so the form
   * cannot be saved as it is: the notice under the key says why, and the button cannot be pressed.
   */
  const keyHeldBack = plainHttp && keyGoesAlong
  /** The form as it is saved, and as it is tested. An empty key field means "keep the stored key". */
  const input = { id: draft.id, name, kind, baseURL, model, ...(apiKey ? { apiKey } : {}) }
  const test = useProviderTest(input)

  // The service's own list makes the model field a pick list. It is a convenience: typing still
  // works, and a provider that cannot be asked yet simply has no list.
  useEffect(() => {
    if (draft.id) api.listModels(draft.id).then(setModels, () => {})
  }, [draft.id])

  /** Fills in where one of the usual local servers listens, and its name unless another was typed. */
  const pickServer = (server: (typeof LOCAL_SERVERS)[number]): void => {
    setBaseURL(server.baseURL)
    if (!name.trim() || LOCAL_SERVERS.some((s) => s.name === name)) setName(server.name)
  }

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (keyHeldBack) return
    setBusy(true)
    setError('')
    try {
      onChanged(await api.saveProvider(input))
      onBack()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (!draft.id) return
    if (!confirming) return setConfirming(true)
    setBusy(true)
    try {
      onChanged(await api.removeProvider(draft.id))
      onBack()
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <form className="tab-body" onSubmit={submit}>
      <div className="form-head">
        <button type="button" className="btn btn-small page-back" onClick={onBack}>
          <ChevronLeftIcon />
          {ui('返回')}
        </button>
        <h2 className="form-title">{title}</h2>
      </div>
      <label>
        {ui('名称')}
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={ui('显示在模型列表里的名字')} />
      </label>
      <label>
        {ui('接口类型')}
        <select value={kind} onChange={(e) => setKind(e.target.value as ProviderKind)}>
          {PROVIDER_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <span className="hint">{KIND_HINTS[kind]}</span>
      </label>
      <label>
        {ui('接口地址')}
        <input value={baseURL} onChange={(e) => setBaseURL(e.target.value)} placeholder="https://…" />
      </label>
      {local && (
        <div className="local-help">
          <div className="toolbar toolbar-wrap">
            <span className="hint">{ui('常用地址：')}</span>
            {LOCAL_SERVERS.map((server) => (
              <button
                key={server.name}
                type="button"
                className="btn btn-small"
                aria-pressed={baseURL.trim() === server.baseURL}
                data-tip={server.baseURL}
                onClick={() => pickServer(server)}
              >
                {server.name}
              </button>
            ))}
          </div>
          <span className="hint">
            {ui('模型跑在另一台电脑上时，把 localhost 换成那台电脑的地址。模型需要支持工具调用，并且把上下文长度调到 16K 以上（Ollama 默认只有 4K），否则读不了几个文件就会忘记前面的内容。')}
          </span>
        </div>
      )}
      <label>
        API Key
        <input
          type="password"
          value={apiKey}
          autoFocus={!draft.hasApiKey && !isLocalAddress(draft.baseURL)}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={movedHost ? ui('地址换了主机，请重新填写') : draft.hasApiKey ? ui('已保存，留空则不修改') : local ? ui('本地服务一般不用填') : draft.keyHint}
        />
        <span className="hint">
          {local && !draft.hasApiKey
            ? ui('本机或局域网里的模型服务一般不需要 API Key，可以留空。')
            : ui('使用系统凭据加密后保存在本机，不会写入项目文件。')}
          {planOffered && !draft.hasApiKey && !local && ui('没有 API Key？点“返回”，可以改用 ChatGPT 套餐登录。')}
        </span>
      </label>
      {keyHeldBack ? (
        <Notice role="status">
          {ui('这个地址用的是 http://，又不是本机或局域网的 IP 地址，所以不能带着 API Key 保存：Key 会明文经过网络，按名字找到的电脑也可能被同一网络里的其他电脑冒充。请改用 https://；局域网里的服务器可以改填它的 IP 地址。')}
        </Notice>
      ) : movedHost ? (
        <Notice role="status">{ui('地址换到了另一个主机。之前保存的 Key 只会发往原来的主机，保存后会被清除；要继续使用，请在上面重新填写。')}</Notice>
      ) : null}
      <label>
        {ui('模型')}
        <input value={model} onChange={(e) => setModel(e.target.value)} list="provider-models" placeholder={ui('可以留空')} />
        <datalist id="provider-models">
          {models.map((m) => (
            <option key={m.id} value={m.id} label={m.name} />
          ))}
        </datalist>
        <span className="hint">{ui('可以先留空：保存之后，在输入框右下角点模型名，就能从这个服务的模型列表里选。')}</span>
      </label>
      <TestFindings findings={test.findings} />
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
      <div className="dialog-actions">
        {draft.id && removable && (
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}>
            {confirming ? ui('确认删除？') : ui('删除')}
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={busy || test.busy || keyHeldBack || !baseURL.trim()}
          data-tip={keyHeldBack ? ui('这个地址不能带着 API Key 测试，原因见上面的说明。') : ui('用现在填的内容测试，不用先保存。填了模型时会发一句很短的话，用掉一点 token。')}
          onClick={test.start}
        >
          {test.busy ? ui('测试中…') : ui('测试')}
        </button>
        <button type="button" className="btn" onClick={onBack}>
          {ui('返回')}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || keyHeldBack} data-tip={keyHeldBack ? ui('这个地址不能带着 API Key 保存，原因见上面的说明。') : undefined}>
          {ui('保存')}
        </button>
      </div>
    </form>
  )
}

/**
 * What the tab shows in place of the list: the form of a provider with a key, or the pane of a ChatGPT sign-in.
 * The form's title is put in words as it is drawn, in the language of the page then: the settings
 * can be read only after the form opened (D16), and say another language.
 */
type Editing = { type: 'key'; title: () => string; draft: Draft } | { type: 'chatgpt'; providerId?: string; autoStart?: boolean } | null

const editingOf = (provider: ProviderInfo): Editing =>
  provider.auth === 'chatgpt'
    ? { type: 'chatgpt', providerId: provider.id }
    : {
        type: 'key',
        title: () => ui('编辑 {0}', provider.name),
        // What a key of the service looks like, for each provider that talks to it: there may be more than one.
        draft: { ...provider, keyHint: PROVIDER_PRESETS.find((p) => serviceHost(p.baseURL) === serviceHost(provider.baseURL))?.keyHint ?? '' }
      }

/** What the page for a new provider starts with, for each entry of "添加模型" that leads to the form. */
const adding = (choice: Exclude<AddChoice, { type: 'signin' }>): Editing => {
  if (choice.type === 'preset') {
    const { preset, name } = choice.offer
    return { type: 'key', title: () => ui('添加 {0}', preset.name), draft: { ...preset, id: undefined, name, hasApiKey: false } }
  }
  // A model server on one's own computer: the form starts at the most common one and offers the others.
  if (choice.type === 'local') return { type: 'key', title: () => ui('添加本地模型'), draft: { ...LOCAL_SERVERS[0], kind: 'openai-chat', model: '', hasApiKey: false, keyHint: '' } }
  return { type: 'key', title: () => ui('添加其他服务'), draft: { name: '', kind: 'openai-chat', baseURL: '', model: '', hasApiKey: false, keyHint: '' } }
}

/** The words for what a provider still needs before it can be used; empty when it needs nothing. */
function missing(provider: ProviderInfo): string {
  if (provider.ready) return ''
  if (provider.auth !== 'chatgpt') return ui('未填 API Key')
  return provider.account?.signedIn ? ui('未启用套餐额度') : ui('未登录')
}

/**
 * How many of a provider's models show, for its row: nothing where nothing was changed and all of
 * them do. Out of how many is said once its service has said which there are.
 */
function shownCount(provider: ProviderInfo, list: ModelList | undefined): string {
  if (!provider.picks?.shown) return ''
  if (!list?.models) return ui('显示 {0} 个模型', provider.picks.shown.length)
  const models = knownModels(provider, list.models)
  const ticked = showing(provider.picks)
  return ui('显示 {0} / {1} 个模型', models.filter((model) => ticked(model.id)).length, models.length)
}

/** How many models its service has added that do not show. */
function freshCount(provider: ProviderInfo, list: ModelList | undefined): number {
  const ticked = showing(provider.picks)
  return newModels(provider.picks, list?.models ?? null).filter((id) => !ticked(id)).length
}

function ProvidersTab({
  settings,
  onChanged,
  onWelcome
}: {
  settings: Settings
  onChanged: (s: Settings) => void
  onWelcome: () => void
}) {
  // With no usable provider yet, the form for the first one is what the user needs to see.
  const [editing, setEditing] = useState<Editing>(() => {
    if (settings.ready) return null
    return editingOf(settings.providers.find((p) => p.id === settings.activeProviderId) ?? settings.providers[0])
  })
  const hasPlan = settings.providers.some((p) => p.auth === 'chatgpt')

  // What each service lists: for how many of its models show, which are new, and whether it can be
  // asked at all. Asked once as the section is opened, and again where the way of asking changed.
  const { lists, ask } = useModelLists()
  const asked = useRef(new Set<string>())
  useEffect(() => {
    const due = settings.providers.filter((provider) => provider.ready && !asked.current.has(listKey(provider)))
    for (const provider of due) asked.current.add(listKey(provider))
    ask(due)
  }, [settings.providers, ask])
  /** The form was saved, and the key may be another one now, which nothing here can tell: its service is asked again. */
  const saved = (next: Settings, id: string | undefined): void => {
    const before = settings.providers.find((p) => p.id === id)
    if (before) asked.current.delete(listKey(before))
    onChanged(next)
  }

  /** The provider whose models are open, to be ticked. */
  const [picking, setPicking] = useState<string | null>(null)
  const picked = settings.providers.find((p) => p.id === picking)
  /** Whose models were open last: the keyboard goes back to where it came from. */
  const pickedLast = useRef<string | null>(null)
  const rowsRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (picking !== null) pickedLast.current = picking
    else if (pickedLast.current !== null) {
      rowsRef.current?.querySelector<HTMLElement>(`[data-models="${CSS.escape(pickedLast.current)}"]`)?.focus({ preventScroll: true })
      pickedLast.current = null
    }
  }, [picking])

  if (picked) {
    return (
      <AvailableModels
        key={picked.id}
        provider={picked}
        label={providerLabel(picked, settings.providers)}
        list={lists[picked.id]}
        inUse={picked.id === settings.activeProviderId ? settings.model : undefined}
        onBack={() => setPicking(null)}
        onChanged={onChanged}
      />
    )
  }
  if (editing?.type === 'chatgpt') {
    return (
      <ChatGptPane
        key={editing.providerId ?? 'new'}
        settings={settings}
        providerId={editing.providerId}
        autoStart={editing.autoStart}
        onBack={() => setEditing(null)}
        onChanged={(next) => saved(next, editing.providerId)}
        onWelcome={onWelcome}
      />
    )
  }
  if (editing) {
    return (
      <ProviderForm
        // A fresh form for each provider, so nothing typed for one shows up in another.
        key={editing.draft.id ?? `new-${editing.draft.name}`}
        title={editing.title()}
        draft={editing.draft}
        removable={settings.providers.length > 1}
        planOffered={!hasPlan}
        onBack={() => setEditing(null)}
        onChanged={(next) => saved(next, editing.draft.id)}
      />
    )
  }

  const add = (choice: AddChoice): void => {
    if (choice.type !== 'signin') return setEditing(adding(choice))
    // One more account: each signs in as a provider of its own. The ones that are there are reached from their rows.
    setEditing({ type: 'chatgpt' })
  }
  return (
    <div className="tab-body">
      <div className="tab-head">
        <p className="hint">
          {ui('可以添加多个模型服务，各用各的 API Key，也可以用 ChatGPT 套餐登录，或者连接本机或局域网里运行的本地模型。用哪个模型，在输入框右下角点模型名切换。')}
        </p>
        <AddProviderMenu providers={settings.providers} onChoose={add} />
      </div>
      <ul className="rows" ref={rowsRef}>
        {settings.providers.map((provider) => {
          const list = provider.ready ? lists[provider.id] : undefined
          const fresh = freshCount(provider, list)
          return (
            <li key={provider.id} className="row">
              <div className="row-main">
                <div className="row-title">
                  {provider.name}
                  {missing(provider) && <span className="badge">{missing(provider)}</span>}
                  {fresh > 0 && <span className="badge badge-new">{uiNodes('{0} 个新模型', fresh)}</span>}
                </div>
                <div className="row-meta">
                  {[
                    provider.model || ui('尚未选择模型'),
                    provider.auth === 'chatgpt' ? (provider.account?.email ?? ui('ChatGPT 套餐')) : hostOf(provider.baseURL),
                    shownCount(provider, list)
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {list?.error && (
                  <div className="row-error row-problem" data-tip={serviceDisplayText(list.error)}>
                    {uiNodes('要不到模型列表：{0}', listProblem(list.error))}
                  </div>
                )}
              </div>
              <div className="row-actions">
                {/* Without a key or a sign-in there is no list to tick anything in. */}
                {provider.ready && (
                  <button
                    className="btn btn-small"
                    data-models={provider.id}
                    onClick={() => setPicking(provider.id)}
                    aria-label={ui('{0} 的可用模型', providerLabel(provider, settings.providers))}
                  >
                    {ui('可用模型')}
                  </button>
                )}
                <button className="btn btn-small" onClick={() => setEditing(editingOf(provider))} aria-label={ui('编辑 {0}', provider.name)}>
                  {provider.auth === 'chatgpt' ? ui('管理') : ui('编辑')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {!hasPlan && (
        <div className="plan-card">
          <div className="plan-title">{ui('使用你的 ChatGPT 套餐')}</div>
          <p className="plan-text">
            {uiNodes('用 ChatGPT 账号登录后，在这里使用 OpenAI 的模型会计入你 ChatGPT 套餐里的额度，不需要 API Key。{0}', <a className="plan-link" href={CHATGPT_HELP_URL} target="_blank" rel="noreferrer">
              {ui('了解更多')}
            </a>)}
          </p>
          <div className="toolbar">
            <ChatGptButton onClick={() => setEditing({ type: 'chatgpt', autoStart: true })} />
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * A box for a number that is saved when the person is done with it: on Enter, and on leaving the
 * box. `read` turns what was typed into the number, or into the reason it cannot be one.
 */
function NumberBox({
  shown,
  label,
  placeholder,
  disabled,
  read,
  onSave
}: {
  /** The number as it is saved, the way it is written out. */
  shown: string
  label: string
  placeholder?: string
  disabled?: boolean
  read: (typed: string) => { value: number | null } | { problem: string }
  onSave: (value: number | null) => Promise<void>
}) {
  /** What is being typed; null while the box shows what is saved. */
  const [draft, setDraft] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const commit = (): void => {
    if (draft === null || draft.trim() === shown) return setDraft(null)
    const typed = read(draft)
    if ('problem' in typed) return setProblem(typed.problem)
    setProblem('')
    onSave(typed.value).then(
      () => setDraft(null),
      (err) => setProblem(errorText(err))
    )
  }
  return (
    <span className="setting-box">
      <input
        value={draft ?? shown}
        aria-label={label}
        aria-invalid={problem ? true : undefined}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        onChange={(e) => {
          setProblem('')
          setDraft(e.target.value)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          // Escape gives up the typing, and not the dialog with it.
          if (e.key !== 'Escape' || draft === null) return
          e.stopPropagation()
          setProblem('')
          setDraft(null)
        }}
      />
      {problem && (
        <span className="setting-problem" role="alert">
          {problem}
        </span>
      )}
    </span>
  )
}

/**
 * 详细, at the end of the line in sight of a hint of 设置 → 通用, which opens the rest of the hint
 * where it stands (收起 shuts it again), and the id of that rest. Where the button stands anew once
 * pressed, the keyboard is on it there.
 */
function useFold(): { open: boolean; rest: string; button: ReactNode } {
  const [open, setOpen] = useState(false)
  const rest = useId()
  const ref = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    ref.current?.focus({ preventScroll: true })
  }, [open])
  const button = (
    <button
      ref={ref}
      type="button"
      className="hint-more"
      aria-expanded={open}
      aria-controls={rest}
      onClick={(e) => {
        // In a row that is the label of its switch, the press is the button's alone.
        e.preventDefault()
        refocus.current = document.activeElement === e.currentTarget
        setOpen(!open)
      }}
    >
      {open ? ui('收起') : ui('详细')}
      <ChevronDownIcon />
    </button>
  )
  return { open, rest, button }
}

/**
 * A hint whose first sentences are in sight and the rest behind 详细: the page stays short, and the
 * rest is a press away. What sends something out, or warns of a risk, is always among the sentences
 * in sight. They are the sentences the hint had before, as they were, only kept apart.
 */
function FoldHint({ shown, more }: { shown: string; more: string }) {
  const { open, rest, button } = useFold()
  return (
    <span className="hint">
      {shown}
      <span id={rest} hidden={!open}>
        {ui('{0}{1}', '', more)}
      </span>
      {button}
    </span>
  )
}

/** The same for a hint whose sentences stand one under another; 详细 ends the last line in sight. */
function FoldLines({ shown, more }: { shown: readonly string[]; more: readonly string[] }) {
  const { open, rest, button } = useFold()
  const lines = (said: readonly string[], last: boolean): ReactNode =>
    said.map((line, i) => (
      <div key={i}>
        {line}
        {last && i === said.length - 1 && button}
      </div>
    ))
  return (
    <div className="hint">
      {lines(shown, !open)}
      <div id={rest} hidden={!open}>
        {lines(more, open)}
      </div>
    </div>
  )
}

/** What holds for the whole app, whichever model is in use. */
function GeneralTab({ settings, onChanged }: { settings: Settings; onChanged: (s: Settings) => void }) {
  const [error, setError] = useState('')
  // The switches a row is the label of, named: a row's 详细 is a button, which would be the control a
  // label without `htmlFor` stands for, being the first in it. Pressed, it does not reach the switch.
  const ids = { stats: useId(), titles: useId(), profile: useId(), compact: useId() }
  const text = SETTINGS_TEXT[settings.uiLanguage]
  const showTranslationNote = settings.uiLanguage !== 'zh-CN'
  const count = (on: boolean): void => {
    setError('')
    api.setStats(on).then(onChanged, (err) => sayFailure(err, setError))
  }
  const { compaction } = settings
  const compact = (change: CompressionChange): Promise<void> => {
    setError('')
    return api.setCompaction(change).then(onChanged)
  }
  return (
    <div className="tab-body">
      <label className="setting-row" lang={settings.uiLanguage}>
        <span className="setting-words">
          <span className="setting-name" id="ui-language-label">{text.language}</span>
          {showTranslationNote && <span className="hint" id="ui-language-note">{text.translationNote}</span>}
        </span>
        <span className="setting-field">
          <select
            aria-labelledby="ui-language-label"
            aria-describedby={showTranslationNote ? 'ui-language-note' : undefined}
            value={settings.uiLanguage}
            onChange={(e) => {
              const language = e.currentTarget.value
              if (!isUiLanguage(language)) return
              setError('')
              api.setUiLanguage(language).then(onChanged, (err) => sayFailure(err, setError))
            }}
          >
            {UI_LANGUAGES.map(({ id, name }) => <option key={id} value={id} lang={id}>{name}</option>)}
          </select>
        </span>
      </label>
      <label className="setting-row">
        <span className="setting-words">
          <span className="setting-name">{ui('按 Enter 键')}</span>
          <span className="hint">
            {settings.enterKey === 'send'
              ? ui('按 {0} 换行。', keysInText('Shift+Enter', isMac))
              : ui('按 {0} 或点击发送按钮发送。', keysInText(SEND_KEYS, isMac))}
          </span>
        </span>
        <span className="setting-field">
          <select
            value={settings.enterKey}
            onChange={(e) => {
              setError('')
              api.setEnterKey(e.target.value as EnterKey).then(onChanged, (err) => sayFailure(err, setError))
            }}
          >
            <option value="send">{ui('发送消息')}</option>
            <option value="newline">{ui('换行')}</option>
          </select>
        </span>
      </label>
      <label className="setting-row" htmlFor={ids.stats}>
        <span className="setting-words">
          <span className="setting-name">{ui('统计用量和上下文')}</span>
          <FoldHint shown={ui('在输入框下方显示请求次数、耗时、token 用量、上下文占用和改动的行数。')} more={ui('统计随对话保存，也会按天汇总到「用量」页。改动的内容也存在对话里，包括被盖掉的旧内容：关掉统计、修改或重新发送消息时仍会留着，删掉对话才没有。')} />
        </span>
        <input id={ids.stats} type="checkbox" role="switch" className="switch" checked={settings.stats} onChange={(e) => count(e.target.checked)} />
      </label>
      <label className="setting-row" htmlFor={ids.titles}>
        <span className="setting-words">
          <span className="setting-name">{ui('自动给对话起标题')}</span>
          {/* The request it sends stays in sight. */}
          <FoldHint shown={ui('首轮结束后，会向当前模型多发一次请求，用首条消息和回复开头生成标题。')} more={ui('手动改过的标题会保留。')} />
        </span>
        <input
          id={ids.titles}
          type="checkbox"
          role="switch"
          className="switch"
          checked={settings.titles}
          onChange={(e) => {
            setError('')
            api.setTitles(e.target.checked).then(onChanged, (err) => sayFailure(err, setError))
          }}
        />
      </label>
      <div className="setting-row">
        <span className="setting-words">
          <label className="setting-name" htmlFor={ids.profile}>{ui('压缩模式')}</label>
          <FoldHint
            shown={ui('决策保真会在摘要中保留决策来源和适用条件。选择传统压缩可停用增强功能。')}
            more={ui('适用于随后开始的对话轮次和手动压缩，不会重写已有摘要。沿用启动设置时，默认使用传统压缩，环境变量可覆盖。')}
          />
        </span>
        <span className="setting-field">
          <select
            id={ids.profile}
            value={compaction.profile ?? ''}
            onChange={(e) => {
              const value = e.target.value
              void compact({ profile: isCompressionProfile(value) ? value : null }).catch((err) => sayFailure(err, setError))
            }}
          >
            <option value="">{ui('沿用启动设置')}</option>
            <option value="verified">{ui('决策保真')}</option>
            <option value="classic">{ui('传统压缩')}</option>
          </select>
        </span>
      </div>
      <label className="setting-row" htmlFor={ids.compact}>
        <span className="setting-words">
          <span className="setting-name">{ui('自动压缩上下文')}</span>
          <FoldHint
            shown={ui('上下文快满时，先清理发给模型的旧工具结果，必要时再把较早的对话压成摘要。')}
            more={ui('屏幕上的记录完整保留。关闭后仍可手动压缩，模型服务提示对话过长时也会压缩。')}
          />
        </span>
        <input
          id={ids.compact}
          type="checkbox"
          role="switch"
          className="switch"
          checked={compaction.auto}
          onChange={(e) => void compact({ auto: e.target.checked }).catch((err) => sayFailure(err, setError))}
        />
      </label>
      <div className="setting-row setting-sub">
        <span className="setting-words">
          <span className="setting-name">{ui('压缩时机')}</span>
          <span className="hint">
            {ui('上下文占用达到此比例时压缩，可设为 {0}% 至 {1}%。', LEAST, MOST)}
          </span>
        </span>
        <span className="setting-field">
          <NumberBox
            shown={String(Math.round(compaction.share * 100))}
            label={ui('占用达到上下文长度的百分之几时压缩')}
            disabled={!compaction.auto}
            read={(typed) => {
              const percent = Number(typed.replace(/[%％\s]/g, ''))
              return Number.isFinite(percent) && percent >= LEAST && percent <= MOST
                ? { value: Math.round(percent) / 100 }
                : { problem: ui('填 {0} 到 {1} 之间的数字。', LEAST, MOST) }
            }}
            onSave={(share) => compact({ share: share ?? undefined })}
          />
          %
        </span>
      </div>
      <div className="setting-row setting-sub">
        <span className="setting-words">
          <span className="setting-name">{ui('token 上限')}</span>
          <span className="hint">
            {ui('超过此 token 数也会压缩。可填 200K，留空不设上限。')}
          </span>
        </span>
        <span className="setting-field">
          <NumberBox
            shown={compaction.cap === null ? '' : formatTokens(compaction.cap)}
            label={ui('占用超过多少 token 就压缩')}
            placeholder={ui('不设')}
            disabled={!compaction.auto}
            read={(typed) => {
              if (!typed.trim()) return { value: null }
              const tokens = readWindow(typed)
              return tokens !== null && isCap(tokens) ? { value: tokens } : { problem: ui('写成 200K、1M 这样的数字，最少 {0}。', formatTokens(CAP_MIN)) }
            }}
            onSave={(cap) => compact({ cap })}
          />
        </span>
      </div>
      <div className="setting-block">
        <span className="setting-words">
          <span className="setting-name">{ui('不再询问的网站')}</span>
          <FoldHint shown={ui('点击回答中指向这些网站的链接，会直接在浏览器中打开。')} more={ui('移除后会恢复询问。')} />
        </span>
        {settings.trustedSites.length === 0 ? (
          <div className="hint">{ui('还没有。')}</div>
        ) : (
          <ul className="site-list">
            {settings.trustedSites.map((site) => (
              <li key={site} className="site-row">
                <span className="site-name">{site}</span>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => {
                    setError('')
                    api.forgetSite(site).then(onChanged, (err) => sayFailure(err, setError))
                  }}
                >
                  {ui('移除')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="setting-block">
        <div className="setting-words">
          <span className="setting-name">{ui('可以运行 git 的仓库')}</span>
          {/* What it is, and the risk that stays, in sight; what removing it does, behind 详细. */}
          <FoldLines
            shown={[
              ui('首次启用 Worktree 时，StarBench 会询问是否允许在该仓库运行 git 来创建、合并和删除 worktree。'),
              ui('每次运行前都会检查 .git，遇到未知或不安全的内容就不运行。检查无法排除所有风险，请只保留你清楚来源且别人无法修改的仓库。')
            ]}
            more={[ui('移除后，StarBench 不再在该仓库运行 git。已有 worktree 会保留，重新允许后才能查看状态、合并或删除。')]}
          />
        </div>
        {settings.gitRepos.length === 0 ? (
          <div className="hint">{ui('还没有。')}</div>
        ) : (
          <ul className="site-list">
            {settings.gitRepos.map((folder) => (
              <li key={folder} className="site-row">
                <span className="site-name">{folder}</span>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => {
                    setError('')
                    worktreesApi.forget(folder).then(onChanged, (err) => sayFailure(err, setError))
                  }}
                >
                  {ui('移除')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

const THEME_NAMES: Record<Theme, string> = { get system() { return ui('跟随系统') }, get light() { return ui('浅色') }, get dark() { return ui('深色') } }

/** One of the app's two looks, in small: the list at the left, something said and what was answered, and the message box. */
function Look({ look, bare }: { look: 'dark' | 'light'; /** Without the list at the left, where two looks share one picture. */ bare?: boolean }) {
  return (
    <span className="theme-look" data-look={look}>
      {!bare && <span className="theme-look-side" />}
      <span className="theme-look-main">
        <span className="theme-look-said" />
        <span className="theme-look-answer" />
        <span className="theme-look-box" />
      </span>
    </span>
  )
}

/** How the app looks: in its dark colours, in its light ones, or as the system is set. Chosen from pictures; it holds at once. */
function AppearanceTab({ settings, onChanged }: { settings: Settings; onChanged: (s: Settings) => void }) {
  const [error, setError] = useState('')
  const choose = (theme: Theme): void => {
    setError('')
    api.setTheme(theme).then(onChanged, (err) => sayFailure(err, setError))
  }
  return (
    <div className="tab-body">
      <div className="setting-name" id="theme-title">
        {ui('主题')}
      </div>
      <div
        className="theme-choices"
        role="radiogroup"
        aria-labelledby="theme-title"
        onKeyDown={(e) => {
          // As among radio buttons: an arrow key moves on to the next look and chooses it.
          const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
          if (!step) return
          e.preventDefault()
          const next = THEMES[(THEMES.indexOf(settings.theme) + step + THEMES.length) % THEMES.length]
          choose(next)
          e.currentTarget.querySelector<HTMLElement>(`[data-choice="${next}"]`)?.focus()
        }}
      >
        {THEMES.map((theme) => (
          <button
            key={theme}
            type="button"
            role="radio"
            aria-checked={settings.theme === theme}
            // One stop for the Tab key, at the look in use; the arrows go on from there.
            tabIndex={settings.theme === theme ? 0 : -1}
            data-choice={theme}
            className="theme-choice"
            onClick={() => choose(theme)}
          >
            <span className="theme-picture" aria-hidden="true">
              {theme === 'system' ? (
                <>
                  <Look look="dark" bare />
                  <Look look="light" bare />
                </>
              ) : (
                <Look look={theme} />
              )}
            </span>
            <span className="theme-choice-name">
              {theme === 'system' ? <MonitorIcon /> : theme === 'light' ? <SunIcon /> : <MoonIcon />}
              {THEME_NAMES[theme]}
              {settings.theme === theme && (
                <span className="theme-check">
                  <CheckIcon />
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      {/* The size of the conversation and the fonts (TextLook.tsx): each holds at once. */}
      <TextLookRows
        look={settings.textLook}
        onChange={(change) =>
          api.setTextLook(change).then((saved) => {
            onChanged(saved)
            return saved
          })
        }
      />
      <label className="setting-row">
        <span className="setting-words">
          <span className="setting-name">{ui('侧栏里显示每个对话的更新时间')}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={settings.sessionTimes}
          onChange={(e) => {
            setError('')
            api.setSessionTimes(e.target.checked).then(onChanged, (err) => sayFailure(err, setError))
          }}
        />
      </label>
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

/** What the app is, which version is running and whether a newer one is out, where its code is, where to report a problem, and who makes it. */
function AboutTab() {
  const [version, setVersion] = useState('')
  const updates = useUpdates()
  useEffect(() => {
    api.appInfo().then(
      (info) => setVersion(info.version),
      () => {}
    )
  }, [])
  /** A link of the page, with its mark in front of its name. The whole address is in its tip. */
  const link = (url: string, mark: ReactNode, label: string) => (
    <a className="about-link" href={url} target="_blank" rel="noreferrer" data-tip={url}>
      {mark}
      {label}
    </a>
  )
  const onGitHub = (url: string): boolean => new URL(url).host === 'github.com'
  /** What is new in the build that is running (shared/news.ts): a sentence a line, and the page of its release for all of it. */
  const running = version ? buildOf(version, ABOUT.revision) : undefined
  const news = running ? newsOf(running) : undefined
  return (
    <div className="tab-body">
      {/* The one mark of the stage on this page; the sidebar's head bears the other. */}
      <div className="about-head">
        <span className="about-name">StarBench</span>
        <span className="badge">{ABOUT.stage}</span>
      </div>
      <p className="about-summary">{ABOUT.summary}</p>
      <dl className="about-list">
        <dt>{ui('软件版本')}</dt>
        {/* The version with its revision, as the author names a build: "0.1.0-r.9", or "0.1.0-r.16-preview" for one given out to try. Beside it, the look for a newer one. */}
        <dd className="about-version">
          <span>{version ? runningLabel(buildLabel(version)) : '…'}</span>
          <UpdateButton updates={updates} />
          <UpdateStatus updates={updates} />
        </dd>
        {news && (
          <>
            <dt>{ui('本次更新')}</dt>
            <dd className="about-news">
              <ul className="news-list">
                {news.lines.map((line) => (
                  <li key={line}>{ui(line)}</li>
                ))}
              </ul>
              {link(releasePage(news.tag), <GitHubIcon />, ui('完整的更新说明'))}
            </dd>
          </>
        )}
        <dt>{ui('GitHub 仓库')}</dt>
        <dd>{link(ABOUT.repo.url, <GitHubIcon />, 'GitHub')}</dd>
        <dt>{ui('问题提交')}</dt>
        <dd>
          {link(ABOUT.issues.url, <IssueIcon />, ABOUT.issues.label)}
          <span className="hint">{ui('遇到问题或者有建议，可以在这里提出。')}</span>
        </dd>
        {ABOUT.authors.map((author) => (
          <Fragment key={author.url}>
            <dt>{author.role}</dt>
            {/* On GitHub: the name, then GitHub's mark and name as the link. A site of their own: a globe, and the name as the link. */}
            <dd>
              {onGitHub(author.url) ? (
                <>
                  {author.name}
                  {link(author.url, <GitHubIcon />, 'GitHub')}
                </>
              ) : (
                link(author.url, <GlobeIcon />, author.name)
              )}
            </dd>
          </Fragment>
        ))}
      </dl>
      <AutoUpdateRow updates={updates} />
    </div>
  )
}

/**
 * The settings, as a page in the main part of the window, like the plugins: its sections in a
 * column at the left, the one that is open beside them. Reached from the sidebar and from the
 * places that send the person here (no key yet, a sign-in that ended, the model card).
 */
export function SettingsPage({
  settings,
  focus,
  onBack,
  onSaved,
  onWelcome
}: {
  settings: Settings
  /**
   * The section the person was sent to: shown when the page opens, and switched to when they are
   * sent again while it is open. A new object each time, so that being sent twice to the same
   * section counts twice.
   */
  focus?: { tab: SettingsTab } | null
  /** Goes back to the conversation. */
  onBack: () => void
  onSaved: (s: Settings) => void
  /** The first ChatGPT sign-in with plan usage has just succeeded. */
  onWelcome: () => void
}) {
  const [tab, setTab] = useState<TabId>(focus?.tab ?? 'model')
  const text = SETTINGS_TEXT[settings.uiLanguage]
  useEffect(() => {
    if (focus) setTab(focus.tab)
  }, [focus])
  /** The tabs with a new feature that has not been opened yet bear a blue dot: the one on show has been opened now. */
  const news = useNews()
  useEffect(() => {
    newsSeen(`settings/${tab}`)
  }, [tab, news])

  return (
    <>
      <header className="page-head" lang={settings.uiLanguage}>
        <button className="btn btn-small page-back" onClick={onBack}>
          <ChevronLeftIcon />
          {text.back}
        </button>
        <h1 id="settings-title">{text.title}</h1>
      </header>
      <div className="settings-page">
        <div className="settings-tabs" role="tablist" lang={settings.uiLanguage} aria-label={text.sections} aria-orientation="vertical">
          {TABS.map((id) => (
            <button key={id} type="button" role="tab" id={`settings-tab-${id}`} aria-selected={tab === id} className={`settings-tab${hasNews(news, `settings/${id}`) ? ' news-mark' : ''}`} onClick={() => setTab(id)}>
              {text.tabs[id]}
              {hasNews(news, `settings/${id}`) && <NewsDot />}
            </button>
          ))}
        </div>
        <div className="settings-pane" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
          {tab === 'model' && <ProvidersTab settings={settings} onChanged={onSaved} onWelcome={onWelcome} />}
          {tab === 'usage' && <UsageTab settings={settings} />}
          {tab === 'general' && <GeneralTab settings={settings} onChanged={onSaved} />}
          {tab === 'appearance' && <AppearanceTab settings={settings} onChanged={onSaved} />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
    </>
  )
}
