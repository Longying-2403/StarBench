import { serviceDisplayText } from '../../shared/types.ts'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { addModel, isTyped, knownModels, newModels, removeModel, seen, showing, tick } from '../../shared/model-picks.ts'
import type { ModelPicks } from '../../shared/model-picks.ts'
import type { ProviderInfo, Settings } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { ChevronLeftIcon } from './icons.tsx'
import { listProblem } from './model-lists.ts'
import type { ModelList } from './model-lists.ts'
import { uiNodes } from './ui-nodes.tsx'
import { errorText } from './util.ts'
import './AvailableModels.css'

const api = window.harness

type Filter = 'all' | 'picked' | 'new'

/**
 * The models of one provider, to be ticked: those that are show in the list of models. A page of
 * its own in 设置 → 模型, like the form of a provider. A tick holds at once.
 */
export function AvailableModels({
  provider,
  label,
  list,
  inUse,
  onBack,
  onChanged
}: {
  provider: ProviderInfo
  /** What the provider is called where several are listed together. */
  label: string
  /** What its service lists, as far as it said. */
  list: ModelList | undefined
  /** The model in use, where this is the provider in use. */
  inUse?: string
  onBack: () => void
  onChanged: (settings: Settings) => void
}) {
  const listed = list?.models ?? null
  /**
   * What was chosen, as this page has it: sent whole each time, and not read back. A change starts
   * from what the last one left (`latest`), be that on the page yet or not, so that of two made
   * one right after the other neither is lost.
   */
  const [picks, setPicks] = useState<ModelPicks>(provider.picks ?? {})
  const latest = useRef({ picks, listed, onChanged })
  latest.current = { ...latest.current, listed, onChanged }
  /** The same as the page was opened. */
  const [opened] = useState(picks)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  /** What was ticked when "已勾选" was chosen, or the search was last changed: nothing jumps away as it loses its tick. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set())
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const listRef = useRef<HTMLUListElement>(null)
  const typedRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => backRef.current?.focus({ preventScroll: true }), [])

  const save = (change: (picks: ModelPicks) => ModelPicks): void => {
    const next = change(latest.current.picks)
    latest.current.picks = next
    setPicks(next)
    setError('')
    api.setModelPicks(provider.id, next).then(onChanged, (err) => setError(errorText(err)))
  }

  // What was new has been seen once the page is left, whichever way: back to the services, to
  // another section, or to the conversation. Put off for a moment, since React takes every page
  // down and up again right after it is first shown (StrictMode, in a build for development).
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    clearTimeout(leaving.current)
    return () => {
      leaving.current = setTimeout(() => {
        const left = latest.current
        const next = seen(left.picks, left.listed)
        if (next !== left.picks) api.setModelPicks(provider.id, next).then(left.onChanged, (err) => console.error('[models]', errorText(err)))
      })
    }
  }, [provider.id])

  const { model: used } = provider
  const ticked = showing(picks)
  // Without the service's list, what is ticked stands in for it: one that loses its tick here stays on the page to be given it back.
  const kept = listed || !picks.shown ? picks : { ...picks, shown: [...new Set([...(opened.shown ?? []), ...picks.shown])] }
  const models = knownModels({ model: used, picks: kept }, listed)
  const fresh = new Set(newModels(opened, listed))
  const count = models.filter((model) => ticked(model.id)).length
  /** With neither a list nor a choice made before, nobody knows what would be left when one tick goes. */
  const held = !listed && !picks.shown

  const words = query.trim().toLowerCase()
  const shownFilter: Filter = filter === 'new' && fresh.size === 0 ? 'all' : filter
  const rows = models
    .filter((model) => (shownFilter === 'picked' ? settled.has(model.id) : shownFilter === 'new' ? fresh.has(model.id) : true))
    .filter((model) => !words || model.id.toLowerCase().includes(words) || model.name?.toLowerCase().includes(words))
  /** Whether what is listed on the page is all there is: the two buttons then speak of all, and otherwise of so many. */
  const whole = rows.length === models.length

  const settle = (): void => setSettled(new Set(models.filter((model) => ticked(model.id)).map((model) => model.id)))
  const choose = (next: Filter): void => {
    settle()
    setFilter(next)
  }
  const turn = (ids: readonly string[], on: boolean): void => save((picks) => tick({ model: used, picks }, listed, ids, on))

  const add = (e: FormEvent): void => {
    e.preventDefault()
    const id = typed.trim()
    if (!id) return setNote(ui('先填写模型 ID。'))
    // The model the provider is used with may be there for that alone, and then goes with the next one used: typed in, it stays.
    const passing = id === used && !knownModels({ model: '', picks }, listed).some((model) => model.id === id)
    if (!passing && models.some((model) => model.id === id)) return setNote(ui('{0} 已经在列表里了。', id))
    save((picks) => addModel(picks, id))
    // Whatever was being looked for, what was just added is in sight: it is the last one.
    setFilter('all')
    setQuery('')
    setTyped('')
    setNote(ui('已添加并勾选 {0}。', id))
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight }))
  }

  const remove = (id: string): void => {
    save((picks) => removeModel({ model: used, picks }, listed, id))
    setNote(ui('已移除 {0}。', id))
    // The button that was pressed is gone.
    typedRef.current?.focus({ preventScroll: true })
  }

  const filters: [Filter, string][] = [
    ['all', ui('全部 {0}', models.length)],
    ['picked', ui('已勾选 {0}', count)],
    ...(fresh.size ? [['new', ui('新 {0}', fresh.size)] as [Filter, string]] : [])
  ]

  return (
    <div className="tab-body pick-page">
      <div className="form-head">
        <button ref={backRef} type="button" className="btn btn-small page-back" onClick={onBack}>
          <ChevronLeftIcon />
          {ui('返回')}
        </button>
        <h2 className="form-title">{uiNodes('{0} 的可用模型', label)}</h2>
      </div>
      {!listed && !list?.error ? (
        <p className="hint">{ui('正在获取模型列表…')}</p>
      ) : (
        <>
          <div className="pick-line">
            <input
              className="pick-search"
              type="text"
              role="searchbox"
              aria-label={ui('搜索 {0} 的模型', label)}
              placeholder={ui('搜索模型')}
              value={query}
              onChange={(e) => {
                settle()
                setQuery(e.target.value)
              }}
            />
            <div className="pick-line" role="group" aria-label={ui('筛选')}>
              {filters.map(([id, name]) => (
                <button key={id} type="button" className="btn btn-small pick-filter" aria-pressed={shownFilter === id} onClick={() => choose(id)}>
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="pick-line">
            <span className="pick-count">{!picks.shown ? (listed ? ui('以后新出的也会显示') : '') : listed ? ui('显示 {0} / {1} 个模型', count, models.length) : ui('显示 {0} 个模型', count)}</span>
            <button type="button" className="btn btn-small" disabled={held || rows.length === 0} onClick={() => turn(rows.map((model) => model.id), true)}>
              {whole ? ui('全选') : ui('勾选这 {0} 个', rows.length)}
            </button>
            <button type="button" className="btn btn-small" disabled={held || rows.length === 0} onClick={() => turn(rows.map((model) => model.id), false)}>
              {whole ? ui('全不选') : ui('取消这 {0} 个', rows.length)}
            </button>
          </div>
          {list?.error && (
            <div className="row-error pick-error" data-tip={serviceDisplayText(list.error)}>
              {uiNodes('要不到模型列表：{0}。{1}', listProblem(list.error), listed ? ui('下面是上次要到的。') : picks.shown ? ui('下面是勾过的和手动添加的。') : '')}
            </div>
          )}
          <ul className="pick-list" ref={listRef} aria-label={ui('{0} 的模型', label)}>
            {rows.length === 0 && (
              <li className="pick-none">
                {words ? ui('没有匹配的模型') : shownFilter === 'picked' ? ui('一个都没勾，这个服务不会出现在模型列表里') : listed ? ui('服务没有列出模型') : ui('还没有模型')}
              </li>
            )}
            {rows.map((model) => {
              const own = isTyped(picks, listed, model.id)
              return (
                <li key={model.id} className="pick-item">
                  <label className="pick-row">
                    <input type="checkbox" checked={ticked(model.id)} disabled={held} onChange={(e) => turn([model.id], e.target.checked)} />
                    <span className="pick-words">
                      <span className="pick-name">{model.name ?? model.id}</span>
                      {model.name && model.name !== model.id && <span className="pick-id">{model.id}</span>}
                    </span>
                    {model.id === inUse && <span className="badge badge-active">{ui('使用中')}</span>}
                    {fresh.has(model.id) && <span className="badge badge-new">{ui('新')}</span>}
                    {own && <span className="badge">{ui('手动添加')}</span>}
                  </label>
                  {own && (
                    <button type="button" className="icon-btn" aria-label={ui('移除 {0}', model.id)} data-tip={ui('移除')} onClick={() => remove(model.id)}>
                      ×
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          <form className="pick-line" onSubmit={add}>
            <input
              ref={typedRef}
              className="pick-search"
              aria-label={ui('要添加的模型 ID')}
              placeholder={ui('列表里没有的模型，填 ID 添加')}
              spellCheck={false}
              maxLength={200}
              value={typed}
              onChange={(e) => {
                setNote('')
                setTyped(e.target.value)
              }}
            />
            <button type="submit" className="btn btn-small">
              {ui('添加')}
            </button>
            <p className="hint pick-note" role="status">
              {note}
            </p>
          </form>
        </>
      )}
      {error && (
        <div className="msg-error" role="alert">
          {uiNodes('没有保存：{0}', error)}
        </div>
      )}
    </div>
  )
}
