import { currentUiLanguage, ui } from './ui-text.ts'
// When a conversation was last gone on with, as a person would say it looking down the list:
// "刚刚", "3 分钟前", "今天 14:32", "昨天 09:10", "5 天前", and past a month the date.
// Everything is told by the clock of this computer, where the person reads it.

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const two = (n: number): string => String(n).padStart(2, '0')
const clock = (d: Date): string => {
  const language = currentUiLanguage()
  return language === 'zh-CN' ? two(d.getHours()) + ':' + two(d.getMinutes())
    : d.toLocaleTimeString(language === 'en' ? 'en' : 'zh-TW', { hour: 'numeric', minute: '2-digit' })
}
/** The day `d` is in, as a count of days that goes up by one at every midnight, whatever the clocks do in between. */
const dayOf = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / (24 * HOUR))

/** The day as it is written out: without the year while it is this one's. */
function dateText(then: Date, today: Date): string {
  const language = currentUiLanguage()
  if (language === 'en') {
    return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', ...(then.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) }).format(then)
  }
  const day = ui('{0}月{1}日', then.getMonth() + 1, then.getDate())
  return then.getFullYear() === today.getFullYear() ? day : ui('{0}年{1}', then.getFullYear(), day)
}

/**
 * How long ago `at` was, said from `now` (both in milliseconds, as `Date.now()` tells them).
 * Within the hour it is minutes, today and yesterday the time of day, then days, and from a
 * month back the date: the further off, the less it matters to the hour.
 */
export function whenText(at: number, now: number): string {
  const then = new Date(at)
  const today = new Date(now)
  const ago = now - at
  // A moment that has not come yet: the clock was set back, or the file is from another computer. Its date is all that can be said.
  if (ago < -5 * MINUTE) return dateText(then, today)
  if (ago < MINUTE) return ui('刚刚')
  if (ago < HOUR) {
    const minutes = Math.floor(ago / MINUTE)
    return currentUiLanguage() === 'en' ? new Intl.RelativeTimeFormat('en').format(-minutes, 'minute') : ui('{0} 分钟前', minutes)
  }
  const days = dayOf(today) - dayOf(then)
  if (days <= 0) return ui('今天 {0}', clock(then))
  if (days === 1) return ui('昨天 {0}', clock(then))
  // A month back is the same day of the month before, or that month's last day where it has no
  // such day (from the 31st of March, the 28th of February). What is older is told by its date.
  const lastOfMonthBefore = new Date(today.getFullYear(), today.getMonth(), 0).getDate()
  const monthBack = new Date(today.getFullYear(), today.getMonth() - 1, Math.min(today.getDate(), lastOfMonthBefore))
  if (dayOf(then) >= dayOf(monthBack)) return ui('{0} 天前', days)
  return dateText(then, today)
}

/** The moment written out in full, for whoever asks what "3 天前" was exactly: "2026-11-24 14:32". */
export function whenExact(at: number): string {
  const d = new Date(at)
  if (currentUiLanguage() !== 'zh-CN') return dateOn(d) + ' ' + clock(d)
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${clock(d)}`
}

/** A calendar date shown in the interface. Keep date-only records on their original local day. */
export function dateOn(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value + 'T12:00:00')
  if (!Number.isFinite(d.getTime())) return String(value)
  const language = currentUiLanguage()
  if (language === 'zh-CN') return [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-')
  return d.toLocaleDateString(language === 'en' ? 'en' : 'zh-TW', { year: 'numeric', month: 'short', day: 'numeric' })
}
