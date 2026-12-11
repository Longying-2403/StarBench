// The days of use on the usage page: what each day adds up to, what is said of them, how dark each
// is drawn, and which days the picture shows (shared/usage.ts).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addToLog, dayAfter, dayLevels, dayStats, daysBetween, daysOfUse, emptyLog, summarize, weeksUpTo } from '../src/shared/usage.ts'
import type { DayUse } from '../src/shared/usage.ts'

const noon = (day: string): number => new Date(`${day}T12:00:00`).getTime()

test('each day adds up the requests and the tokens of every service and model, oldest first', () => {
  let log = emptyLog()
  log = addToLog(log, { at: noon('2026-12-02'), provider: 'ds', name: 'DeepSeek', model: 'flash', usage: { input: 100, cacheRead: 900, output: 50, reasoning: 20 } })
  log = addToLog(log, { at: noon('2026-12-02'), provider: 'ds', model: 'pro', usage: { input: 10, output: 2 } })
  log = addToLog(log, { at: noon('2026-12-02'), provider: 'xai', model: 'grok', usage: { input: 10, cacheWrite: 5, output: 1 } })
  log = addToLog(log, { at: noon('2026-11-30'), provider: 'ds', model: 'flash' })
  assert.deepEqual(daysOfUse(log), [
    // Asked, but nothing told of what it cost: a day of use with no tokens.
    { day: '2026-11-30', tokens: 0, requests: 1, services: [{ provider: 'ds', name: 'DeepSeek', tokens: 0, requests: 1, models: [{ model: 'flash', tokens: 0, requests: 1 }] }] },
    // The thinking is part of the output, and not counted twice. The most tokens first, by service and by model;
    // a service without a kept name goes by its id.
    {
      day: '2026-12-02',
      tokens: 100 + 900 + 50 + 12 + 16,
      requests: 3,
      services: [
        { provider: 'ds', name: 'DeepSeek', tokens: 1062, requests: 2, models: [{ model: 'flash', tokens: 1050, requests: 1 }, { model: 'pro', tokens: 12, requests: 1 }] },
        { provider: 'xai', name: 'xai', tokens: 16, requests: 1, models: [{ model: 'grok', tokens: 16, requests: 1 }] }
      ]
    }
  ])
  // The page gets every day kept, whatever stretch the table adds up.
  assert.deepEqual(summarize(log, 'today', noon('2026-12-10')).days, daysOfUse(log))
})

test('days are counted by the calendar, over the ends of months and years', () => {
  assert.equal(dayAfter('2026-12-31', 1), '2027-01-01')
  assert.equal(dayAfter('2026-03-01', -1), '2026-02-28')
  assert.equal(dayAfter('2028-03-01', -1), '2028-02-29')
  assert.equal(dayAfter('2026-12-10', 0), '2026-12-10')
  assert.equal(daysBetween('2026-11-25', '2026-12-10'), 15)
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1)
  assert.equal(daysBetween('2026-12-10', '2026-12-10'), 0)
})

test('what is said of the days: how many, their average, the busiest, and the days in a row', () => {
  const use = (day: string, tokens: number, requests = 1): DayUse => ({ day, tokens, requests, services: [] })
  const days = [use('2026-11-25', 100), use('2026-11-26', 300), use('2026-11-27', 300), use('2026-11-30', 50), use('2026-12-08', 10), use('2026-12-09', 20)]
  const stats = dayStats(days, '2026-12-10')
  assert.equal(stats.active, 6)
  // From the first day of use up to today, both counted.
  assert.equal(stats.span, 16)
  assert.equal(stats.average, (100 + 300 + 300 + 50 + 10 + 20) / 6)
  // Two days with the most: the earlier one.
  assert.deepEqual(stats.busiest, use('2026-11-26', 300))
  // Nothing yet today: the days in a row go on up to yesterday.
  assert.equal(stats.streak, 2)
  assert.equal(stats.longest, 3)
  // Once something is asked today, today counts; a day without any breaks the row.
  assert.equal(dayStats([...days, use('2026-12-10', 5)], '2026-12-10').streak, 3)
  assert.equal(dayStats(days, '2026-12-11').streak, 0)
  // Nothing kept, nothing to say.
  assert.deepEqual(dayStats([], '2026-12-10'), { active: 0, span: 0, average: 0, streak: 0, longest: 0 })
})

test('a day is drawn the darker the more tokens it had, by quarters of the days of use', () => {
  const use = (tokens: number, requests = 1): DayUse => ({ day: '2026-12-09', tokens, requests, services: [] })
  const days = [10, 20, 30, 40, 50, 60, 70, 80].map((tokens, i): DayUse => ({ ...use(tokens), day: `2026-12-0${i + 1}` }))
  const level = dayLevels(days)
  assert.deepEqual(
    days.map((d) => level(d)),
    [1, 1, 2, 2, 3, 3, 4, 4]
  )
  // A day nothing was asked on is not drawn at all; one whose tokens were not told is of the first level.
  assert.equal(level(undefined), 0)
  assert.equal(level(use(0, 0)), 0)
  assert.equal(level(use(0, 3)), 1)
  assert.equal(dayLevels([])(use(5)), 4)
})

test('the picture shows whole weeks from Monday to Sunday, the last one up to today', () => {
  // 2026-12-10 is a Thursday.
  const weeks = weeksUpTo('2026-12-10', 26)
  assert.equal(weeks.length, 26)
  assert.equal(weeks[0][0], '2026-06-15')
  assert.equal(new Date(`${weeks[0][0]}T12:00:00`).getDay(), 1)
  assert.ok(weeks.slice(0, -1).every((column) => column.length === 7))
  assert.deepEqual(weeks.at(-1), ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'])
  // On a Sunday the last week is whole; on a Monday it has that day alone.
  assert.equal(weeksUpTo('2026-12-13', 2).at(-1)?.length, 7)
  assert.deepEqual(weeksUpTo('2026-12-14', 2).at(-1), ['2026-12-14'])
})
