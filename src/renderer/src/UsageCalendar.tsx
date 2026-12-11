// The days of use as a picture, on the usage page: a column for each of the last weeks, a square
// for each day, the darker the more tokens were asked for that day, and beside it what the days add
// up to (shared/usage.ts: weeksUpTo, dayLevels, dayStats). A day pointed at shows a card with what
// was asked of each service and model on it. It is drawn from the app's own record, as the table
// below it is, whatever stretch of time the table adds up.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatCount, formatShare, formatTokens } from '../../shared/stats.ts'
import { currentUiLanguage, ui } from '../../shared/ui-text.ts'
import { dayKey, dayLevels, dayStats, weeksUpTo } from '../../shared/usage.ts'
import type { DayLevel, DayUse } from '../../shared/usage.ts'
import { uiNodes } from './ui-nodes.tsx'

/** How many weeks the picture shows: about half a year. */
const WEEKS = 26

/** The colours the models of a day are told apart by in its card, in turn. */
const MODEL_COLOURS = ['#d97757', '#5b8def', '#e3b341', '#a371f7', '#2ea043', '#db61a2']

const dateOf = (day: string): Date => new Date(`${day}T12:00:00`)

/** A day as the picture names it: "11月12日 周四", "Thu, Nov 12". */
function dayName(day: string): string {
  const language = currentUiLanguage()
  const d = dateOf(day)
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short' }).format(d)
  if (language === 'en') return `${weekday}, ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(d)}`
  return `${ui('{0}月{1}日', d.getMonth() + 1, d.getDate())} ${weekday}`
}

/**
 * What a day says when it is pointed at, beside its square: the day, its tokens and requests, and
 * each service with its share of the tokens and its models, the most first. Above the square where
 * there is room, else below it, and never past the edges of the window.
 */
function DayCard({ day, use, at, nameOf }: { day: string; use: DayUse | undefined; at: DOMRect; nameOf: (provider: string, kept: string) => string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const card = ref.current
    if (!card) return
    const { width, height } = card.getBoundingClientRect()
    const left = Math.max(8, Math.min(at.left + at.width / 2 - width / 2, window.innerWidth - width - 8))
    const above = at.top - height - 8
    setPlace({ left, top: above >= 8 ? above : at.bottom + 8 })
  }, [at, use])
  let colour = 0
  return createPortal(
    <div ref={ref} className="use-tip" role="tooltip" style={place ?? { left: 0, top: 0, visibility: 'hidden' }}>
      <div className="use-tip-day">{dayName(day)}</div>
      {use && use.requests > 0 ? (
        <>
          <div className="use-tip-total">{uiNodes('{0} token · {1} 次请求', <strong>{formatTokens(use.tokens)}</strong>, formatCount(use.requests))}</div>
          {use.services.map((service) => (
            <div key={service.provider} className="use-tip-service">
              <div className="use-tip-row use-tip-head">
                <span className="use-tip-name">{nameOf(service.provider, service.name)}</span>
                <span>{formatTokens(service.tokens)}</span>
                <span className="use-tip-share">{use.tokens > 0 ? formatShare(service.tokens / use.tokens) : ''}</span>
              </div>
              {service.models.map((model) => (
                <div key={model.model} className="use-tip-row use-tip-model">
                  <span className="use-tip-dot" style={{ background: MODEL_COLOURS[colour++ % MODEL_COLOURS.length] }} />
                  <span className="use-tip-name">{model.model || '—'}</span>
                  <span>{formatTokens(model.tokens)}</span>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : (
        <div className="use-tip-none">{ui('没有用量')}</div>
      )}
    </div>,
    document.body
  )
}

export function UsageCalendar({ days, now, nameOf }: { days: readonly DayUse[]; now: number; nameOf: (provider: string, kept: string) => string }) {
  const today = dayKey(now)
  const drawn = useMemo(() => {
    const language = currentUiLanguage()
    const weeks = weeksUpTo(today, WEEKS)
    const byDay = new Map(days.map((d) => [d.day, d]))
    const level = dayLevels(days)
    // A month is named above the first week that begins in it, and above the first week of all
    // unless the next one already begins a month.
    const monthOf = (column: string[]): number => dateOf(column[0]).getMonth()
    const months = weeks.flatMap((column, at) => {
      const starts = at === 0 ? weeks.length > 1 && monthOf(weeks[1]) === monthOf(column) : monthOf(weeks[at - 1]) !== monthOf(column)
      return starts ? [{ at, name: new Intl.DateTimeFormat(language, { month: 'short' }).format(dateOf(column[0])) }] : []
    })
    // Monday, Wednesday and Friday are named at the left, as calendars of this kind do.
    const monday = dateOf(weeks[0][0])
    const weekdays = [0, 2, 4].map((row) => ({ row, name: new Intl.DateTimeFormat(language, { weekday: 'short' }).format(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + row, 12)) }))
    return { weeks, byDay, level, months, weekdays, stats: dayStats(days, today) }
  }, [days, today])
  const { weeks, byDay, level, months, weekdays, stats } = drawn
  const levels: DayLevel[] = [0, 1, 2, 3, 4]
  /** The day pointed at, and where its square is. */
  const [pointed, setPointed] = useState<{ day: string; at: DOMRect } | null>(null)
  // The card stands where the square was: once the page scrolls, it goes.
  useEffect(() => {
    if (!pointed) return
    const away = (): void => setPointed(null)
    window.addEventListener('scroll', away, true)
    window.addEventListener('blur', away)
    return () => {
      window.removeEventListener('scroll', away, true)
      window.removeEventListener('blur', away)
    }
  }, [pointed])
  return (
    <section className="use-card" aria-label={ui('近半年每天的 token 用量')}>
      <div className="use-main">
        <div className="use-title">{ui('近半年每天的 token 用量')}</div>
        <div className="use-grid" style={{ gridTemplateColumns: `auto repeat(${weeks.length}, var(--use-cell))` }} onMouseLeave={() => setPointed(null)}>
          {months.map(({ at, name }) => (
            <span key={`m${at}`} className="use-month" style={{ gridColumn: `${at + 2} / span 4`, gridRow: 1 }}>
              {name}
            </span>
          ))}
          {weekdays.map(({ row, name }) => (
            <span key={`w${row}`} className="use-weekday" style={{ gridColumn: 1, gridRow: row + 2 }}>
              {name}
            </span>
          ))}
          {weeks.map((column, at) =>
            column.map((day, row) => (
              <span
                key={day}
                className={`use-day use-l${level(byDay.get(day))}${pointed?.day === day ? ' use-pointed' : ''}`}
                style={{ gridColumn: at + 2, gridRow: row + 2 }}
                onMouseEnter={(e) => setPointed({ day, at: e.currentTarget.getBoundingClientRect() })}
              />
            ))
          )}
        </div>
        <div className="use-legend" aria-hidden="true">
          {ui('少')}
          {levels.map((l) => (
            <span key={l} className={`use-day use-l${l}`} />
          ))}
          {ui('多')}
        </div>
      </div>
      <dl className="use-stats">
        <div>
          <dt>{ui('活跃天数')}</dt>
          <dd className="use-value">{stats.span ? `${formatCount(stats.active)} / ${formatCount(stats.span)}` : '—'}</dd>
          <dd className="use-sub">{ui('有用量的天数')}</dd>
        </div>
        <div>
          <dt>{ui('活跃日平均')}</dt>
          <dd className="use-value">{stats.active ? formatTokens(stats.average) : '—'}</dd>
          <dd className="use-sub">{ui('平均 token')}</dd>
        </div>
        <div>
          <dt>{ui('用得最多的一天')}</dt>
          <dd className="use-value">{stats.busiest ? formatTokens(stats.busiest.tokens) : '—'}</dd>
          <dd className="use-sub">{stats.busiest ? dayName(stats.busiest.day) : ''}</dd>
        </div>
        <div>
          <dt>{ui('连续使用天数')}</dt>
          <dd className="use-value">{formatCount(stats.streak)}</dd>
          <dd className="use-sub">{ui('最长 {0} 天', formatCount(stats.longest))}</dd>
        </div>
      </dl>
      {pointed && <DayCard day={pointed.day} use={byDay.get(pointed.day)} at={pointed.at} nameOf={nameOf} />}
    </section>
  )
}
