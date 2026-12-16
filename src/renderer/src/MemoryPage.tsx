// The memory as the person sees it: a page in the main part of the window with every note, which
// they can add to, change and delete, and the settings of the memory. Also the entry in the
// sidebar that leads to it, and its row on the plugins page, where it is listed as a built-in
// feature with its switch. The notes are kept by the main process (main/memory.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { folderKey, workspaceName } from '../../shared/folders.ts'
import {
  BUDGET_MAX,
  BUDGET_MIN,
  BUDGET_STEP,
  DETAILS_MAX,
  KIND_LABELS,
  MEMORY_COMMANDS,
  MEMORY_KINDS,
  MEMORY_TOOLS,
  SMALL_CONTEXT,
  SMALL_SHARE,
  TEXT_MAX,
  defaultScope,
  findSensitive,
  lineOf,
  sensitiveLabels,
  serviceMemoryMode,
  toSnapshotEntry
} from '../../shared/memory.ts'
import type { MemoryEntry, MemoryKind, MemoryListing, MemoryScope, MemoryState, ProviderMemoryMode } from '../../shared/memory.ts'
import { estimateTokens, formatCount, formatTokens } from '../../shared/stats.ts'
import { isLocalAddress } from '../../shared/types.ts'
import type { ProviderInfo } from '../../shared/types.ts'
import type { UiLanguage } from '../../shared/ui-language.ts'
import { ui } from '../../shared/ui-text.ts'
import { whenExact, whenText } from '../../shared/when.ts'
import { ChevronLeftIcon, PlusIcon, WarningIcon, line } from './icons.tsx'
import { memoryApi } from './memory-api.ts'
import { Marked } from './MemoryNotice.tsx'
import { Notice } from './Notice.tsx'
import { sayFailure } from './OwnFiles.tsx'
import { Slider } from './PluginControls.tsx'
import { SETTINGS_TEXT } from './settings-text.ts'
import { uiNodes } from './ui-nodes.tsx'
import { errorText, isWindows, useNow } from './util.ts'
import './MemoryPage.css'

const api = window.harness

/** The memory's mark: a brain, in the line style of the app's other icons. */
export function BrainIcon() {
  return (
    <svg {...line}>
      <path d="M15.5 13a3.5 3.5 0 0 0-3.5 3.5v1a3.5 3.5 0 0 0 7 0v-1.8" />
      <path d="M8.5 13a3.5 3.5 0 0 1 3.5 3.5v1a3.5 3.5 0 0 1-7 0v-1.8" />
      <path d="M17.5 16a3.5 3.5 0 0 0 0-7H17" />
      <path d="M19 9.3V6.5a3.5 3.5 0 0 0-7 0" />
      <path d="M6.5 16a3.5 3.5 0 0 1 0-7H7" />
      <path d="M5 9.3V6.5a3.5 3.5 0 0 1 7 0v10" />
    </svg>
  )
}

/** The settings of the memory, read anew whenever something of it changed. Null until read. */
export function useMemoryState(): MemoryState | null {
  const [state, setState] = useState<MemoryState | null>(null)
  useEffect(() => {
    let live = true
    const read = (): void => {
      memoryApi.state().then(
        (next) => live && setState(next),
        () => {}
      )
    }
    read()
    const stop = memoryApi.onEvent((event) => {
      if (event.type === 'changed') read()
    })
    return () => {
      live = false
      stop()
    }
  }, [])
  return state
}

/** The entry in the sidebar, under the plugins. Not there while the memory is off: its page is then reached from the plugins page. */
export function MemoryNavButton({ pressed, onOpen }: { pressed: boolean; onOpen: () => void }) {
  const state = useMemoryState()
  if (!state?.enabled) return null
  return (
    <button type="button" className="sidebar-item" aria-pressed={pressed} onClick={onOpen}>
      <BrainIcon />
      {ui('记忆')}
    </button>
  )
}

/** The memory's row on the plugins page: a feature of the app itself, with its switch, and the way to its page. */
export function MemoryFeatureRow({ onOpen }: { onOpen: () => void }) {
  const state = useMemoryState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const on = state?.enabled ?? false
  const toggle = (): void => {
    setBusy(true)
    setError('')
    memoryApi
      .setEnabled(!on)
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false))
  }
  return (
    <li className="row">
      <div className="row-main">
        <div className="row-title">
          {ui('记忆')}
          <span className="badge memory-kind-user" data-tip={ui('应用自己的功能，不是插件')}>
            {ui('内置功能')}
          </span>
          {state && <span className={`badge badge-${state.unread ? 'waiting' : on ? 'active' : 'disabled'}`}>{state.unread ? ui('暂时读不到') : on ? ui('运行中') : ui('未启用')}</span>}
        </div>
        <div className="row-desc">{ui('让模型跨对话记住关于你和项目的事，存在本机。')}</div>
        <div className="row-meta">{uiNodes('工具：{0}', MEMORY_TOOLS.join(ui('、')))}</div>
        <div className="row-meta">{uiNodes('指令：{0}', MEMORY_COMMANDS.join(ui('、')))}</div>
        {error && <div className="row-error">{error}</div>}
      </div>
      <button className="btn btn-small" onClick={onOpen} aria-label={ui('打开记忆页')}>
        {ui('打开')}
      </button>
      <input type="checkbox" role="switch" className="switch" checked={on} disabled={busy || !state || state.unread} onChange={toggle} aria-label={ui('启用记忆')} />
    </li>
  )
}

type View = 'global' | 'workspace' | 'all'

const MODE_LABELS: Record<ProviderMemoryMode, { label: string; tip: string }> = {
  rw: { get label() { return ui('读写') }, get tip() { return ui('模型看得到记忆，也能写入和删除') } },
  ro: { get label() { return ui('只读') }, get tip() { return ui('模型看得到记忆、能查细节，但不能写入或删除') } },
  off: { get label() { return ui('不用') }, get tip() { return ui('不把记忆发给这个服务，也不给它记忆的工具') } }
}

const keyOf = (entry: Pick<MemoryEntry, 'id' | 'scope' | 'workspace'>): string => `${entry.scope}:${entry.workspace ?? ''}:${entry.id}`

/** What a line of the most a note can say weighs in the instructions, for saying how many such notes fit. */
const FULL_LINE = estimateTokens(lineOf({ id: 'abcd', kind: 'reference', text: '字'.repeat(TEXT_MAX) }))
/** What a line weighs when there are too few notes to tell: measured on notes of the usual length (2026-11-24). */
const USUAL_LINE = 26
/** What the headings of the two groups of notes weigh together. */
const HEADS = 9

/** A note being written or changed. */
interface Draft {
  text: string
  details: string
  kind: MemoryKind
  scope: MemoryScope
  localOnly: boolean
}

function MemoryForm({
  entry,
  workspace,
  names,
  onDone,
  onCancel
}: {
  /** The note being changed; absent for a new one. */
  entry?: MemoryEntry
  /** The workspace a note of a workspace goes with: the note's own, or the one of the conversation. */
  workspace: string
  names?: Readonly<Record<string, string>>
  onDone: () => void
  onCancel: () => void
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    entry
      ? { text: entry.text, details: entry.details ?? '', kind: entry.kind, scope: entry.scope, localOnly: Boolean(entry.localOnly) }
      : { text: '', details: '', kind: 'user', scope: 'global', localOnly: false }
  )
  const [scopeTouched, setScopeTouched] = useState(Boolean(entry))
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const place = entry?.workspace ?? workspace
  const sensitive = sensitiveLabels([...findSensitive(draft.text), ...findSensitive(draft.details)])
  const save = (): void => {
    if (!draft.text.trim()) return setProblem(ui('先写这条记忆的内容。'))
    setSaving(true)
    setProblem('')
    memoryApi
      .save({
        ...(entry ? { id: entry.id, from: { scope: entry.scope, ...(entry.workspace ? { workspace: entry.workspace } : {}) } } : {}),
        scope: draft.scope,
        ...(draft.scope === 'workspace' ? { workspace: place } : {}),
        kind: draft.kind,
        text: draft.text,
        details: draft.details,
        localOnly: draft.localOnly
      })
      .then(onDone, (err) => setProblem(errorText(err)))
      .finally(() => setSaving(false))
  }
  return (
    <form
      className="memory-form"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onCancel()
      }}
    >
      <label className="memory-form-field">
        <span>
          {uiNodes('内容（一句话，尽量短）{0}', ' ')}
          <span className="memory-count" data-over={draft.text.length > TEXT_MAX ? '' : undefined}>
            {draft.text.length}/{TEXT_MAX}
          </span>
        </span>
        <input type="text" value={draft.text} maxLength={TEXT_MAX} autoFocus onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
      </label>
      <label className="memory-form-field">
        <span>{ui('细节（可选：为什么、怎么用）')}</span>
        <textarea rows={3} value={draft.details} maxLength={DETAILS_MAX} onChange={(e) => setDraft({ ...draft, details: e.target.value })} />
      </label>
      {sensitive.length > 0 && <Notice>{uiNodes('看起来有{0}：写入后，它会随每个请求发给模型服务。', sensitive.join(ui('、')))}</Notice>}
      <div className="memory-form-row">
        <select
          aria-label={ui('类型')}
          value={draft.kind}
          onChange={(e) => {
            const kind = e.target.value as MemoryKind
            // Until the person picks where it goes, it goes where its kind goes by default.
            setDraft({ ...draft, kind, ...(scopeTouched || !place ? {} : { scope: defaultScope(kind) }) })
          }}
        >
          {MEMORY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </select>
        <select
          aria-label={ui('范围')}
          value={draft.scope}
          onChange={(e) => {
            setScopeTouched(true)
            setDraft({ ...draft, scope: e.target.value as MemoryScope })
          }}
        >
          <option value="global">{ui('全局')}</option>
          <option value="workspace" disabled={!place}>
            {place ? ui('工作区：{0}', workspaceName(place, names, isWindows)) : ui('工作区（先选一个工作文件夹）')}
          </option>
        </select>
        <label data-tip={ui('只发给本机或局域网里的模型')}>
          <input type="checkbox" checked={draft.localOnly} onChange={(e) => setDraft({ ...draft, localOnly: e.target.checked })} />
          {ui('只给本机或局域网里的模型用')}
        </label>
        <span className="memory-form-grow" />
        <button type="button" className="btn btn-small" onClick={onCancel}>
          {ui('取消')}
        </button>
        <button type="submit" className="btn btn-small btn-primary" disabled={saving}>
          {ui('保存')}
        </button>
      </div>
      {/* Saved as global, a note that waits for the person is confirmed by that alone (main/memory.ts, `save`): said where it is saved. */}
      {entry?.pending && draft.scope === 'global' && <p className="hint">{ui('这条记忆还在等你确认。按“全局”保存，就等于设为全局：所有工作区的对话从下一轮起都会带上它。')}</p>}
      {problem && (
        <div className="msg-error" role="alert">
          {problem}
        </div>
      )}
    </form>
  )
}

/** The page of the memory. */
export function MemoryPage({
  workspace,
  names,
  providers,
  uiLanguage,
  focus,
  onBack
}: {
  /** The workspace of the conversation on the page; empty where none was chosen. */
  workspace: string
  names?: Readonly<Record<string, string>>
  providers: readonly ProviderInfo[]
  uiLanguage: UiLanguage
  /** A note to show first: the one a notice was about. */
  focus: { id: string; scope: MemoryScope; workspace?: string } | null
  onBack: () => void
}) {
  const state = useMemoryState()
  const [listing, setListing] = useState<MemoryListing | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState<View>(workspace ? 'workspace' : 'global')
  const [query, setQuery] = useState('')
  /** The note being changed, by its key, or 'new' while one is being added. */
  const [editing, setEditing] = useState<string | null>(null)
  /** Notes deleted here, which can be brought back for as long as the page is open. */
  const [gone, setGone] = useState<{ key: string; change: string; entry: MemoryEntry }[]>([])
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const [flash, setFlash] = useState<string | null>(null)
  const [titles, setTitles] = useState<ReadonlyMap<string, string>>(new Map())
  const [budget, setBudget] = useState<number | null>(null)
  const saveBudget = useRef<ReturnType<typeof setTimeout> | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const now = useNow(30_000)

  const refresh = useCallback(() => {
    memoryApi.list(workspace).then(
      (next) => {
        setListing(next)
        setError('')
      },
      (err) => setError(errorText(err))
    )
  }, [workspace])
  useEffect(() => {
    refresh()
    return memoryApi.onEvent((event) => {
      if (event.type === 'changed') refresh()
    })
  }, [refresh])
  /** It is not known what the person chose, so nothing else is shown in its place. */
  const settingsUnread = state?.unread === true
  // Notes that could not be read are asked for again, for as long as the page is open.
  useEffect(() => {
    if (!listing?.unread) return
    const timer = setTimeout(refresh, 3000)
    return () => clearTimeout(timer)
  }, [listing, refresh])
  // The names of the conversations notes were written in.
  useEffect(() => {
    api.listSessions().then(
      (sessions) => setTitles(new Map(sessions.map((s) => [s.id, s.title]))),
      () => {}
    )
  }, [])
  useEffect(() => {
    if (state && !state.unread && budget === null) setBudget(state.budget)
  }, [state, budget])
  useEffect(
    () => () => {
      if (saveBudget.current) clearTimeout(saveBudget.current)
    },
    []
  )

  const same = (a: string | undefined, b: string): boolean => Boolean(a) && Boolean(b) && folderKey(a!, isWindows) === folderKey(b, isWindows)
  const own = listing?.workspaces.find((w) => same(w.folder, workspace))

  // A note a notice was about: shown where it is, and marked for a moment.
  useEffect(() => {
    if (!focus) return
    setView(focus.scope === 'global' ? 'global' : same(focus.workspace, workspace) ? 'workspace' : 'all')
    setFlash(keyOf(focus))
    const timer = setTimeout(() => setFlash(null), 2500)
    return () => clearTimeout(timer)
    // Only when another note is asked for.
  }, [focus?.id, focus?.scope, focus?.workspace])
  useEffect(() => {
    if (!flash || !listing) return
    listRef.current?.querySelector(`[data-key="${CSS.escape(flash)}"]`)?.scrollIntoView({ block: 'center' })
  }, [flash, listing, view])

  const use = listing?.use
  const listed = useMemo(() => new Set(use?.listed ?? []), [use])
  // A global note that waits for the person holds only in the workspace it was kept in (main/memory.ts).
  const inScope = (entry: MemoryEntry): boolean => (entry.scope === 'global' && (!entry.pending || same(entry.origin, workspace))) || same(entry.workspace, workspace)
  const notListed = (entry: MemoryEntry): boolean =>
    Boolean(use) && use!.mode !== 'off' && inScope(entry) && (use!.provider.local || !entry.localOnly) && !listed.has(entry.id)

  const matches = (entry: MemoryEntry): boolean => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return words.every((word) => `${entry.text}\n${entry.details ?? ''}`.toLowerCase().includes(word))
  }
  const groups: { title?: string; entries: MemoryEntry[] }[] = !listing
    ? []
    : view === 'global'
      ? [{ entries: listing.global }]
      : view === 'workspace'
        ? [{ entries: own?.entries ?? [] }]
        : [
            { title: ui('全局'), entries: listing.global },
            ...listing.workspaces.filter((w) => w.present).map((w) => ({ title: ui('工作区：{0}', workspaceName(w.folder, names, isWindows)), entries: w.entries })),
            ...listing.workspaces.filter((w) => !w.present).map((w) => ({ title: ui('已移除的工作区：{0}', workspaceName(w.folder, names, isWindows)), entries: w.entries }))
          ]
  const shown = groups.map((group) => ({ ...group, entries: group.entries.filter(matches) })).filter((group) => group.entries.length > 0 || !group.title)
  const total = listing ? listing.global.length + listing.workspaces.reduce((sum, w) => sum + w.entries.length, 0) : 0

  const remove = (entry: MemoryEntry): void => {
    setError('')
    memoryApi.remove({ id: entry.id, scope: entry.scope, ...(entry.workspace ? { workspace: entry.workspace } : {}) }).then(
      (change) => setGone((now) => [{ key: keyOf(entry), change, entry }, ...now]),
      (err) => setError(errorText(err))
    )
  }
  /** Lets a global note a model kept hold in every workspace. */
  const confirm = (entry: MemoryEntry): void => {
    setError('')
    memoryApi.confirm(entry.id).catch((err) => setError(errorText(err)))
  }
  /** Makes a global note a model kept a note of the workspace it was kept in. */
  const keepHere = (entry: MemoryEntry): void => {
    setError('')
    memoryApi
      .save({
        id: entry.id,
        from: { scope: 'global' },
        scope: 'workspace',
        workspace: entry.origin ?? '',
        kind: entry.kind,
        text: entry.text,
        ...(entry.details ? { details: entry.details } : {}),
        ...(entry.localOnly ? { localOnly: true } : {})
      })
      .catch((err) => setError(errorText(err)))
  }
  const bringBack = (key: string, change: string): void => {
    memoryApi.undo(change).then(
      (did) => {
        setGone((now) => now.filter((g) => g.key !== key))
        if (!did) setError(ui('这条已经恢复不了了。'))
      },
      (err) => setError(ui('这次没有恢复成，可以再试一次。{0}', errorText(err)))
    )
  }

  const sourceText = (entry: MemoryEntry): string => {
    const source = entry.source
    const parts: string[] = []
    if (source?.user) parts.push(ui('你自己写的'))
    else if (source?.conversation) {
      parts.push(ui('来自「{0}」', titles.get(source.conversation) ?? ui('已删除的对话')))
      const who = [source.providerName ?? source.provider, source.model].filter(Boolean).join(' · ')
      if (who) parts.push(source.local ? ui('{0}（本地）', who) : who)
    }
    if (entry.byUser && !source?.user && entry.byUser > entry.created) parts.push(ui('你改过'))
    return parts.join(' · ')
  }

  // How many notes fit, said of the notes there are: what their lines weigh on average.
  const lines = listing ? [...listing.global, ...listing.workspaces.flatMap((w) => w.entries)].map((entry) => estimateTokens(lineOf(toSnapshotEntry(entry)))) : []
  const lineWeight = lines.length >= 3 ? lines.reduce((sum, n) => sum + n, 0) / lines.length : USUAL_LINE
  const shownBudget = budget ?? state?.budget ?? 0
  const budgetHint = ui('常见长度的记忆约 {0} 条；每条都写满 {1} 字时约 {2} 条。上下文小于 {3} 的模型按上下文的 {4}% 算。', Math.floor((shownBudget - HEADS) / lineWeight), TEXT_MAX, Math.floor((shownBudget - HEADS) / FULL_LINE), formatTokens(SMALL_CONTEXT), Math.round(SMALL_SHARE * 100))
  const changeBudget = (tokens: number): void => {
    setBudget(tokens)
    // Saved once the thumb rests, not at every step of the drag.
    if (saveBudget.current) clearTimeout(saveBudget.current)
    saveBudget.current = setTimeout(() => {
      memoryApi.setBudget(tokens).catch((err) => sayFailure(err, setError))
    }, 400)
  }
  const setMode = (providerId: string, mode: ProviderMemoryMode): void => {
    memoryApi.setProviderMode(providerId, mode).then(refresh, (err) => sayFailure(err, setError))
  }

  const useText = (): string => {
    if (!use) return ''
    const name = use.provider.name
    if (use.mode === 'off') return ui('{0} 设成了不用记忆，新对话不带记忆。', name)
    const where = workspace ? ui('在这个工作区开新对话') : ui('开新对话')
    const left = use.left ? ui('；另有 {0} 条放不下，模型用 recall 仍查得到', use.left) : ''
    return ui('{0}，{1} 会带上 {2} 条记忆，约 {3} / {4} token{5}{6}。', where, name, use.listed.length, formatCount(use.tokens), formatCount(use.limit), left, use.mode === 'ro' ? ui('（只读）') : '')
  }

  const row = (entry: MemoryEntry) => {
    const key = keyOf(entry)
    if (editing === key) {
      return (
        <li key={key} className="row memory-row" data-key={key}>
          <MemoryForm entry={entry} workspace={workspace} names={names} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
        </li>
      )
    }
    const open = opened.has(key)
    // A global note a model kept, waiting for the person: the bar and the tint of a warning.
    const waiting = entry.scope === 'global' && entry.pending === true
    // What looks like a key or personal data in a note already kept, framed in red as when it was asked about.
    const inText = findSensitive(entry.text)
    const inDetails = findSensitive(entry.details ?? '')
    const risky = [...inText, ...inDetails]
    const secret = risky.some((match) => match.kind === 'secret')
    return (
      <li key={key} className="row memory-row" data-key={key} data-focus={flash === key ? '' : undefined} data-pending={waiting ? '' : undefined}>
        <div className="row-main">
          <div className="row-title">
            <span className={`badge memory-kind memory-kind-${entry.kind}`}>{KIND_LABELS[entry.kind]}</span>
            <span className="memory-text">
              <Marked text={entry.text} matches={inText} />
            </span>
            {waiting && (
              <span className="badge memory-pending" data-tip={ui('模型写下的全局记忆。设为全局之前，只在写下它的工作区里用')}>
                <WarningIcon />
                {ui('待确认')}
              </span>
            )}
            {risky.length > 0 && (
              <span className="badge memory-risky" data-tip={ui('认出的：{0}', sensitiveLabels(risky).join(ui('、')))}>
                {secret ? ui('可能是密钥') : ui('可能有个人资料')}
              </span>
            )}
            {entry.localOnly && (
              <span className="badge" data-tip={ui('只发给本机或局域网里的模型')}>
                {ui('仅本地')}
              </span>
            )}
            {notListed(entry) && (
              <span className="badge badge-waiting" data-tip={ui('清单放不下：新对话的提示里没有它，模型用 recall 仍查得到')}>
                {ui('未放入清单')}
              </span>
            )}
          </div>
          {entry.details && (
            <div
              className="row-desc memory-details"
              data-open={open ? '' : undefined}
              data-tip={open ? undefined : ui('点一下看全部')}
              onClick={() =>
                setOpened((now) => {
                  const next = new Set(now)
                  if (open) next.delete(key)
                  else next.add(key)
                  return next
                })
              }
            >
              <Marked text={entry.details} matches={inDetails} />
            </div>
          )}
          <div className="row-meta">
            {waiting
              ? ui('全局（待确认，目前只在“{0}”里用）', workspaceName(entry.origin ?? '', names, isWindows))
              : entry.scope === 'global'
                ? ui('全局')
                : ui('工作区：{0}', workspaceName(entry.workspace ?? '', names, isWindows))}{' '}
            · <span data-tip={whenExact(entry.updated)}>{whenText(entry.updated, now)}</span>
            {sourceText(entry) && ` · ${sourceText(entry)}`}
            {risky.length > 0 && ui(' · 记忆会随请求发给模型服务，{0}', secret ? ui('建议删掉这条并更换 Key') : ui('建议删掉或改写这条'))}
          </div>
        </div>
        {waiting && (
          <button type="button" className="btn btn-small" onClick={() => confirm(entry)}>
            {ui('设为全局')}
          </button>
        )}
        {waiting && entry.origin && (
          <button type="button" className="btn btn-small" onClick={() => keepHere(entry)}>
            {ui('只留在本工作区')}
          </button>
        )}
        <button type="button" className="btn btn-small" onClick={() => setEditing(key)}>
          {ui('编辑')}
        </button>
        <button type="button" className="btn btn-small" onClick={() => remove(entry)}>
          {ui('删除')}
        </button>
      </li>
    )
  }

  const goneHere = gone.filter((g) => {
    const entry = g.entry
    return view === 'all' || (view === 'global' ? entry.scope === 'global' : entry.scope === 'workspace' && same(entry.workspace, workspace))
  })

  return (
    <>
      <header className="page-head">
        <button className="btn btn-small page-back" lang={uiLanguage} onClick={onBack}>
          <ChevronLeftIcon />
          {SETTINGS_TEXT[uiLanguage].back}
        </button>
        <h1 id="memory-title">{ui('记忆')}</h1>
        {state && (
          <label className="memory-switch">
            {ui('启用')}
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={state.enabled}
              disabled={settingsUnread}
              onChange={(e) => memoryApi.setEnabled(e.target.checked).catch((err) => sayFailure(err, setError))}
              aria-label={ui('启用记忆')}
            />
          </label>
        )}
      </header>
      <div className="page-body" ref={listRef}>
        <Notice>{ui('记忆会随每个请求发给当前的模型服务。进行中的对话用的是它开始时的那一份，你在这里的改动从下一轮起生效。')}</Notice>
        {settingsUnread && <Notice>{ui('记忆的设置现在读不到，所以先按关闭处理：不会发给模型，模型也不能写入或删除。读到后会自动恢复成你原来的设置，在那之前不能改。')}</Notice>}
        {state && !state.enabled && !settingsUnread && <Notice>{ui('记忆已关闭：不会发给模型，模型也不能写入或删除。已有的记忆还留在这里。')}</Notice>}
        {listing?.unread && <Notice>{ui('有些记忆的文件暂时打不开，所以下面没有列出来。它们还在，能打开后会自动显示。')}</Notice>}
        <div className="toolbar toolbar-wrap">
          <div className="memory-views" role="tablist" aria-label={ui('看哪些记忆')}>
            <button type="button" role="tab" aria-selected={view === 'global'} onClick={() => setView('global')}>
              {listing ? ui('全局 {0}', listing.global.length) : ui('全局 ')}
            </button>
            {workspace && (
              <button type="button" role="tab" aria-selected={view === 'workspace'} onClick={() => setView('workspace')}>
                {uiNodes('本工作区 · {0} {1}', workspaceName(workspace, names, isWindows), own ? own.entries.length : 0)}
              </button>
            )}
            <button type="button" role="tab" aria-selected={view === 'all'} onClick={() => setView('all')}>
              {listing ? ui('全部 {0}', total) : ui('全部 ')}
            </button>
          </div>
          <input className="memory-search" type="search" placeholder={ui('搜索记忆')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={ui('搜索记忆')} />
          <button type="button" className="btn btn-primary memory-add" onClick={() => setEditing('new')} disabled={editing === 'new'}>
            <PlusIcon />
            {ui('添加记忆')}
          </button>
        </div>
        {error && (
          <div className="msg-error" role="alert">
            {error}
          </div>
        )}
        {editing === 'new' && (
          <ul className="rows">
            <li className="row memory-row">
              <MemoryForm workspace={workspace} names={names} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />
            </li>
          </ul>
        )}
        {goneHere.length > 0 && (
          <ul className="rows">
            {goneHere.map((g) => (
              <li key={g.key} className="row memory-gone">
                <span className="row-main">{uiNodes('已删除「{0}」', g.entry.text)}</span>
                <button type="button" className="btn btn-small" onClick={() => bringBack(g.key, g.change)}>
                  {ui('撤销')}
                </button>
              </li>
            ))}
          </ul>
        )}
        {listing && !listing.unread && total === 0 && editing !== 'new' && <p className="hint">{ui('还没有记忆。模型会在对话里记下值得记住的事；你也可以点“添加记忆”自己写一条。')}</p>}
        {listing && total > 0 && (query || !listing.unread) && shown.every((group) => group.entries.length === 0) && <p className="hint">{query ? ui('没有找到包含这些字的记忆。') : ui('这里还没有记忆。')}</p>}
        {shown.map((group, i) => (
          <div key={group.title ?? i}>
            {group.title && <div className="memory-group-title">{group.title}</div>}
            <ul className="rows">{group.entries.map(row)}</ul>
          </div>
        ))}
        <div className="memory-foot">
          <span className="hint">{settingsUnread ? '' : useText()}</span>
          <button type="button" className="btn btn-small" onClick={() => memoryApi.openFolder().catch((err) => setError(errorText(err)))}>
            {ui('打开记忆文件夹')}
          </button>
        </div>

        {!settingsUnread && (
          <>
            <h2 className="page-group-title">{ui('设置')}</h2>
            {state && (
              <Slider label={ui('清单上限（token）')} hint={budgetHint} value={shownBudget} min={BUDGET_MIN} max={BUDGET_MAX} step={BUDGET_STEP} onChange={changeBudget} />
            )}
            <div className="setting-name">{ui('各模型服务')}</div>
            {state?.defaultProviderOff && <p className="hint">{ui('原来的记忆设置文件找不到了。请逐个选择可以使用记忆的服务，其余服务会保持「不用」。')}</p>}
            {providers.map((provider) => {
              const mode = state ? serviceMemoryMode(state, provider.id) : 'rw'
              const active = use?.provider.id === provider.id
              const small = active && use!.limit < shownBudget
              return (
                <div key={provider.id} className="setting-row memory-provider">
                  <span className="setting-words">
                    <span className="setting-name">
                      {provider.name}
                      {isLocalAddress(provider.baseURL) && <span className="badge">{ui('本地')}</span>}
                    </span>
                    {small && (
                      <span className="hint">
                        {uiNodes('{0}清单上限 {1} token，约 {2} 条', use!.window ? ui('上下文 {0}：', formatTokens(use!.window)) : ui('不知道上下文多长：'), formatCount(use!.limit), Math.floor((use!.limit - HEADS) / lineWeight))}
                      </span>
                    )}
                  </span>
                  <span className="memory-modes" role="group" aria-label={ui('{0} 怎么用记忆', provider.name)}>
                    {(['rw', 'ro', 'off'] as const).map((choice) => (
                      <button key={choice} type="button" aria-pressed={mode === choice} data-tip={MODE_LABELS[choice].tip} disabled={!state} onClick={() => setMode(provider.id, choice)}>
                        {MODE_LABELS[choice].label}
                      </button>
                    ))}
                  </span>
                </div>
              )
            })}
          </>
        )}
      </div>
    </>
  )
}
