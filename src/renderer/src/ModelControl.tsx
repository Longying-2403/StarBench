import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { startingEffort } from '../../shared/effort-defaults.ts'
import { pickLists, showing } from '../../shared/model-picks.ts'
import { providerLabel } from '../../shared/provider-choices.ts'
import {
  LOCAL_UNREACHED,
  isLocalUnreachable,
  serviceDisplayText,
  REASONING_EFFORTS,
  effortName,
  geminiSearchesWithTools,
  isGemini,
  offersFastMode,
  routesByConversation,
  searchWorksAt,
  usualEfforts,
  webSearchService
} from '../../shared/types.ts'
import type { EffortLevel, ModelChoice, ModelInfo, ProviderInfo, ReasoningEffort, Settings, WebSearchService } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { BoltIcon, CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, GlobeIcon, SettingsIcon } from './icons.tsx'
import { useModelLists } from './model-lists.ts'
import { Slider } from './Slider.tsx'
import { roomStyle, useOutsidePress, usePopupPlace } from './util.ts'

/**
 * What a stop of the slider is called. A level of thinking goes by the name its service gives
 * it (`effortName`); only "no thinking at all" is the app's own word.
 */
const levelName = (level: EffortLevel, baseURL: string | undefined): string => (level === 'none' ? ui('关闭') : effortName(level, baseURL))

/** The list gets a search field above this many models. */
const SEARCH_THRESHOLD = 8

/** Whose search the model uses, in the words of the switch. */
const SEARCH_BY: Record<WebSearchService, string> = { openai: 'OpenAI', xai: 'xAI', anthropic: 'Anthropic', deepseek: 'DeepSeek', google: 'Google' }
/**
 * What a search costs with each service, as their price lists said on 2026-11-23. Google's is for
 * Gemini 3 and later, billed for each search the model makes; its free tier has no search for them.
 */
const SEARCH_COST: Record<WebSearchService, string> = {
  get openai() { return ui('每千次搜索 10 美元，另加 Token') },
  get xai() { return ui('每千次搜索 5 美元，另加 Token') },
  get anthropic() { return ui('每千次搜索 10 美元，读网页不另收费，都另加 Token') },
  get deepseek() { return ui('搜索不按次收费，只算 Token') },
  get google() { return ui('每月前 5,000 次搜索免费，之后每千次 14 美元，读网页不另收费，都另加 Token；免费层级的 API Key 不能用') }
}

/** Why the current model has no search to switch on, where there is more to say than that. */
function noSearchReason(provider: ProviderInfo | undefined): string {
  if (provider && isGemini(provider.baseURL)) {
    // The search is on Gemini's own API, and there only with models that can have it together with the app's tools.
    if (provider.kind !== 'gemini') return ui('要用 Gemini 原生接口连接，才能联网搜索')
    if (provider.model && !geminiSearchesWithTools(provider.model)) return ui('Gemini 2.5 及更早的模型不能一边联网搜索一边调用工具')
  }
  // xAI has its search in the Responses format only.
  if (provider && provider.kind === 'openai-chat' && routesByConversation(provider.baseURL)) return ui('要用 Responses 格式连接 xAI 才能联网搜索')
  return ui('当前模型不支持联网搜索')
}

/**
 * The height that is enough for each pane to open below the button. The slider needs all of its
 * own; the list of models can be shorter than it would like, and scrolls.
 */
const PANE_HEIGHT = { effort: 130, models: 240 } as const

/** The distance between the button and its card, at its largest: `.effort-panel` opens 16px below it or 8px above. */
const PANEL_GAP = 16

/**
 * The levels the slider offers for a model, lowest first. They follow the service when it says
 * which ones the model takes. "Off" comes first for services where thinking can be switched off.
 * The saved choice is always among them, so the slider never shows something else than what is sent.
 */
function levelsFor(settings: Settings, info: ModelInfo | null): EffortLevel[] {
  const active = settings.providers.find((p) => p.id === settings.activeProviderId)
  const usual = usualEfforts(active?.baseURL ?? '', active?.kind)
  const offered = new Set<ReasoningEffort>(info?.efforts ?? usual)
  if (usual.includes('none')) offered.add('none')
  offered.add(settings.reasoningEffort)
  return REASONING_EFFORTS.filter((id): id is EffortLevel => id !== 'default' && offered.has(id))
}

/**
 * The model in use and its thinking effort, shown in the message box. Pressing it opens a small
 * card with a slider for the effort; the model's name in the card leads to the list of models.
 */
export function ModelControl({
  settings,
  modelInfo,
  onEffortChange,
  onFastChange,
  onWebSearchChange,
  onSelectModel,
  onOpenSettings
}: {
  settings: Settings
  /** What the service says about the current model, once known. */
  modelInfo: ModelInfo | null
  onEffortChange: (effort: ReasoningEffort) => void
  onFastChange: (on: boolean) => void
  onWebSearchChange: (on: boolean) => void
  onSelectModel: (providerId: string, model: string) => void
  onOpenSettings: () => void
}) {
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<'effort' | 'models'>('effort')
  /** The stop under the pointer while the slider is dragged. */
  const [preview, setPreview] = useState<number | null>(null)
  const { lists, ask } = useModelLists()
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLSpanElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // Decided each time the card opens, since the message box moves from the middle to the bottom,
  // and again for the list of models: where the slider fitted, the taller pane may not.
  const place = usePopupPlace(open, triggerRef, PANE_HEIGHT[pane], PANEL_GAP)

  const effort = settings.reasoningEffort
  const levels = levelsFor(settings, modelInfo)
  const active = settings.providers.find((p) => p.id === settings.activeProviderId)
  // Where the slider goes back to. A well-known model starts at a level of its own, which is in
  // use until another is chosen: for such a model `effort` is never "nothing chosen". For any
  // other model nothing is sent then and the service decides, at a level it may have told.
  const recommended = (active && startingEffort({ model: settings.model, baseURL: active.baseURL, kind: active.kind })) ?? modelInfo?.defaultEffort
  const chosen = effort === 'default' ? undefined : effort
  /** With nothing chosen the service decides; the slider shows its level when that is known. */
  const shown = chosen ?? recommended
  // Where no level is known that the model starts at, "nothing chosen" is a place on the slider
  // of its own, the first: there nothing is sent, which is the way back for a model that turns
  // out not to take the parameter. Where one is known, the level in use is always on the slider.
  const unset = recommended === undefined
  const stops: readonly (EffortLevel | 'default')[] = unset ? ['default', ...levels] : levels
  const index = shown ? stops.indexOf(shown) : unset ? 0 : -1
  const displayedAt = preview ?? index
  const displayed = stops[displayedAt]
  /** The levels are named as the service in use names them. */
  const named = (level: EffortLevel): string => levelName(level, active?.baseURL)
  const stopName = (stop: EffortLevel | 'default'): string => (stop === 'default' ? ui('默认') : named(stop))
  const levelText = displayed ? stopName(displayed) : ui('默认')
  // The top of the scale gets its own look, and the step below it a little of it.
  const fromTop = displayed && displayed !== 'default' && displayed !== 'none' && levels.length >= 3 ? stops.length - 1 - displayedAt : -1

  const name = settings.model ? (modelInfo?.name ?? settings.model) : ui('选择模型')
  /** Faster answers for a higher price: a switch of the service's, there for some models only. */
  const fastOffered = active ? offersFastMode(active) : false
  const fastOn = fastOffered && settings.fastMode
  const fastCost = active?.auth === 'chatgpt' ? ui('消耗的套餐用量约为 2 倍') : ui('价格约为 2 倍')
  const fastText = !fastOffered
    ? ui('当前模型不支持 Fast Mode')
    : fastOn
      ? ui('Fast Mode 已开启：回答更快，{0}。点击关闭', fastCost)
      : ui('开启 Fast Mode：回答更快，{0}', fastCost)
  /** The service's own web search: a switch for the models whose service has one. */
  const searchService = active ? webSearchService(active) : undefined
  // DeepSeek's search cannot go out while thinking is off (`searchWorksAt`): the switch stays as it was, and the search waits.
  const searchHeld = Boolean(searchService) && !searchWorksAt(searchService, effort)
  const searchOn = Boolean(searchService) && settings.webSearch && !searchHeld
  const searchCost = searchService === 'openai' && active?.auth === 'chatgpt' ? ui('算在 ChatGPT 套餐额度里') : searchService ? SEARCH_COST[searchService] : ''
  const searchWhat = searchService ? ui('模型用 {0} 自带的搜索查网页、读网页，{1}', SEARCH_BY[searchService], searchCost) : ''
  const searchText = !searchService
    ? noSearchReason(active)
    : searchHeld
      ? ui('{0} 关闭思考时不能联网搜索{1}', SEARCH_BY[searchService], settings.webSearch ? ui('，打开思考后会照常搜索') : '')
      : searchOn
        ? ui('联网搜索已开启：{0}。点击关闭', searchWhat)
        : ui('开启联网搜索：{0}', searchWhat)
  // Faster answers show as particles streaming through the slider, at every level. Without them,
  // only the top of the scale has particles, and those twinkle where they are.
  const sparks = displayedAt < 0 ? 'none' : fastOn ? 'stream' : fromTop === 0 ? 'still' : 'none'

  const close = (refocus: boolean): void => {
    setOpen(false)
    setPane('effort')
    setPreview(null)
    setQuery('')
    if (refocus) triggerRef.current?.focus()
  }
  useOutsidePress(open, rootRef, () => close(false))

  const showModels = (): void => {
    setQuery('')
    setPane('models')
    ask(settings.providers)
  }

  // The keyboard starts where the pane's main control is.
  useEffect(() => {
    if (!open) return
    const target = pane === 'effort' ? '[role="slider"]' : '.model-search, .model-option[aria-current="true"], .model-option'
    rootRef.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true })
  }, [open, pane])

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (pane === 'models' && settings.model) setPane('effort')
      else close(true)
      return
    }
    if (pane !== 'models' || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    const options = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.model-option:not(:disabled)'))
    if (options.length === 0) return
    const at = options.indexOf(document.activeElement as HTMLElement)
    e.preventDefault()
    const next = e.key === 'ArrowDown' ? Math.min(options.length - 1, at + 1) : at <= 0 ? -1 : at - 1
    const target = next === -1 ? (e.currentTarget.querySelector<HTMLElement>('.model-search') ?? options[0]) : options[next]
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest' })
  }

  const needle = query.trim().toLowerCase()
  const matches = (model: ModelChoice): boolean => !needle || model.id.toLowerCase().includes(needle) || Boolean(model.name?.toLowerCase().includes(needle))
  /** Each provider with the models that show, and those only the search finds (shared/model-picks.ts). */
  const groups = settings.providers.map((provider) => ({
    provider,
    list: lists[provider.id],
    label: providerLabel(provider, settings.providers),
    ...(provider.ready
      ? pickLists(provider, lists[provider.id]?.models ?? null, provider.id === settings.activeProviderId ? settings.model : undefined)
      : { shown: [], rest: [] })
  }))
  const total = groups.reduce((sum, group) => sum + group.shown.length + group.rest.length, 0)
  /** What the search finds among the models without a tick. They come last, each with the name of its service. */
  const others = needle ? groups.flatMap(({ provider, label, rest }) => rest.filter(matches).map((choice) => ({ provider, label, choice }))) : []

  const option = (provider: ProviderInfo, choice: ModelChoice, unticked?: string) => {
    const current = provider.id === settings.activeProviderId && choice.id === settings.model
    // The model in use stays where it is without a tick, and goes once another one is used.
    const tag = unticked ?? (current && !showing(provider.picks)(choice.id) ? ui('没勾选') : '')
    return (
      <button
        key={`${provider.id}\n${choice.id}`}
        type="button"
        className={unticked === undefined ? 'model-option' : 'model-option model-option-other'}
        aria-current={current ? 'true' : undefined}
        data-tip={choice.id}
        onClick={() => {
          // The one in use as well: it may only have come with the conversation, and new chats have it once it is picked.
          onSelectModel(provider.id, choice.id)
          setQuery('')
          setPane('effort')
        }}
      >
        <span className="model-option-name">{choice.name ?? choice.id}</span>
        {tag && <span className="model-option-tag">{tag}</span>}
        {current && <CheckIcon />}
      </button>
    )
  }

  /** A provider's part of the list: its name, what there is to say, and its models. Null where there is nothing of it to show. */
  const group = ({ provider, list, label, shown }: (typeof groups)[number]) => {
    const choices = shown.filter(matches)
    const notes: { text: string; error?: string }[] = []
    if (needle) {
      // A search shows what it found, and who it is of.
      if (choices.length === 0) return null
    } else if (!provider.ready) {
      notes.push({ text: provider.auth !== 'chatgpt' ? ui('还没有填写 API Key') : provider.account?.signedIn ? ui('还没有启用套餐额度') : ui('还没有登录') })
    } else {
      // Nothing of it is ticked: it is not in the list, whatever there is to say of it.
      if (provider.picks?.shown?.length === 0 && choices.length === 0) return null
      if (list?.error) {
        // Anything but a server of one's own that was not started is for the tip, and for 设置 → 模型.
        notes.push({ text: isLocalUnreachable(list.error) ? ui(LOCAL_UNREACHED) : ui('无法获取模型列表'), error: serviceDisplayText(list.error) })
      } else if (choices.length === 0 && list) {
        notes.push({
          text: !list.models ? ui('正在获取模型列表…') : provider.picks?.shown ? ui('服务不再列出勾过的模型，请在设置里重新勾选') : ui('服务没有列出模型，请在设置里填写模型名')
        })
      }
    }
    return (
      <div key={provider.id} role="group" aria-label={label}>
        {/* Several sign-ins with an OpenAI account come with the same name: each says whose it is. */}
        <div className="model-group">{label}</div>
        {notes.map((note) => (
          <div key={note.text} className={note.error ? 'model-note model-note-error' : 'model-note'} data-tip={note.error}>
            {note.text}
          </div>
        ))}
        {choices.map((choice) => option(provider, choice))}
      </div>
    )
  }
  const listedGroups = groups.map(group).filter(Boolean)
  /** A service has yet to say what it lists: that nothing was found is then not the last word. */
  const awaited = groups.some(({ list }) => list && !list.models && !list.error)

  const effortPane = (
    <>
      <div className="effort-head effort-head-switches">
        <button
          type="button"
          className="icon-btn"
          disabled={!fastOffered}
          aria-label="Fast Mode"
          aria-pressed={fastOffered ? fastOn : undefined}
          data-tip={fastText}
          onClick={() => onFastChange(!fastOn)}
        >
          <BoltIcon />
        </button>
        <div className="effort-heading">
          <div className="effort-level-name">{levelText}</div>
          <button type="button" className="effort-model-name" data-tip={ui('切换模型（当前：{0}）', settings.model)} onClick={showModels}>
            <span>{name}</span>
            <ChevronRightIcon />
          </button>
        </div>
        {/* One switch on each side of the heading, so that the name of the model has the room between them. */}
        <button
          type="button"
          className="icon-btn web-toggle"
          disabled={!searchService || searchHeld}
          aria-label={ui('联网搜索')}
          aria-pressed={searchService && !searchHeld ? searchOn : undefined}
          data-tip={searchText}
          onClick={() => onWebSearchChange(!searchOn)}
        >
          <GlobeIcon />
        </button>
      </div>
      <Slider
        stops={stops.map(stopName)}
        index={index}
        label={ui('思考强度')}
        emptyText={ui('默认')}
        sparks={sparks}
        onPreview={setPreview}
        // The stop the slider stands on is the one in force; any other is a choice, "nothing chosen" among them.
        onCommit={(at) => at !== index && onEffortChange(stops[at])}
      />
    </>
  )

  const modelsPane = (
    <>
      <div className="effort-head effort-head-models">
        {settings.model ? (
          <button type="button" className="icon-btn" aria-label={ui('返回')} data-tip={ui('返回')} onClick={() => setPane('effort')}>
            <ChevronLeftIcon />
          </button>
        ) : (
          <span />
        )}
        <div className="model-pane-title">{ui('切换模型')}</div>
        <button type="button" className="icon-btn" aria-label={ui('管理模型服务')} data-tip={ui('管理模型服务')} onClick={() => (close(false), onOpenSettings())}>
          <SettingsIcon />
        </button>
      </div>
      {total > SEARCH_THRESHOLD && (
        <input
          className="model-search"
          type="text"
          role="searchbox"
          aria-label={ui('搜索模型')}
          placeholder={ui('搜索模型')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <div className="model-list">
        {listedGroups}
        {others.length > 0 && (
          <div role="group" aria-label={ui('没勾选的')}>
            <div className={listedGroups.length > 0 ? 'model-group model-group-others' : 'model-group'}>{ui('没勾选的')}</div>
            {others.map(({ provider, label, choice }) => option(provider, choice, label))}
          </div>
        )}
        {listedGroups.length === 0 && others.length === 0 && (
          <div className="model-note">{awaited ? ui('正在获取模型列表…') : needle ? ui('没有匹配的模型') : ui('没有可用的模型，点右上角的按钮去勾选')}</div>
        )}
      </div>
    </>
  )

  return (
    <span className="effort" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="effort-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          settings.model ? ui('模型 {0}，思考强度 {1}{2}{3}，点击调整', name, levelText, fastOn ? ui('，Fast Mode 已开启') : '', searchOn ? ui('，联网搜索已开启') : '') : ui('选择模型')
        }
        data-tip={
          settings.model
            ? ui('模型：{0}\n思考强度：{1}{2}{3}（从下一条消息开始生效）', settings.model, levelText, fastOn ? ui('\nFast Mode：已开启') : '', searchOn ? ui('\n联网搜索：已开启') : '')
            : ui('选择模型')
        }
        onClick={() => {
          if (open) return close(false)
          setOpen(true)
          // Without a model there is no effort to set yet: the card starts on the list.
          if (!settings.model) showModels()
        }}
      >
        <span className="effort-model">{name}</span>
        {settings.model && <span className="effort-level">{levelText}</span>}
        {/* Seen without opening the card: this one costs more. */}
        {fastOn && (
          <span className="effort-fast">
            <BoltIcon />
          </span>
        )}
        {/* Seen without opening the card too: the model may search the web, at the service's price. */}
        {searchOn && (
          <span className="effort-web">
            <GlobeIcon />
          </span>
        )}
        <ChevronDownIcon />
      </button>
      {open && (
        <div
          className="effort-panel"
          role="dialog"
          aria-label={pane === 'effort' ? ui('调整思考强度') : ui('切换模型')}
          data-peak={pane === 'effort' && fromTop === 0 ? '' : undefined}
          data-side={place.side}
          style={roomStyle(place)}
          onKeyDown={onPanelKeyDown}
        >
          {pane === 'effort' ? effortPane : modelsPane}
        </div>
      )}
    </span>
  )
}
