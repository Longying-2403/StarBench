// Run with: node --test test/toasts.test.ts
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { DrawnToasts, TOAST_CLOSE_MS, TOAST_IN_MS, TOAST_LIMIT, TOAST_MS, TOAST_OUT_MS, TOAST_STILL_MS, ToastStore } from '../src/shared/toasts.ts'

/** A store whose clock is the test's: time passes when the test says so. */
function store(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const toasts = new ToastStore()
  const titles = (): string[] => toasts.snapshot().map((toast) => toast.title)
  return { toasts, titles, pass: (ms: number) => t.mock.timers.tick(ms) }
}

test('a notice is shown, newest at the top, and goes away by itself when its time is up', (t) => {
  const { toasts, titles, pass } = store(t)
  let changes = 0
  const stop = toasts.subscribe(() => changes++)

  const first = toasts.add({ title: '正在使用 ChatGPT 套餐', text: '消息会计入你的套餐额度。', link: { label: '管理用量', href: 'https://example.com/usage' } })
  assert.deepEqual(toasts.snapshot(), [
    { id: first, kind: 'info', title: '正在使用 ChatGPT 套餐', text: '消息会计入你的套餐额度。', link: { label: '管理用量', href: 'https://example.com/usage' }, sticky: false, looked: false, paused: false, covered: false }
  ])
  pass(2000)
  toasts.add({ kind: 'success', title: '调试面板已启用' })
  assert.deepEqual(titles(), ['调试面板已启用', '正在使用 ChatGPT 套餐'])
  assert.equal(changes, 2)

  // Each has its own time.
  pass(TOAST_MS - 2000 - 1)
  assert.equal(titles().length, 2)
  pass(1)
  assert.deepEqual(titles(), ['调试面板已启用'])
  pass(2000)
  assert.deepEqual(titles(), [])
  assert.equal(changes, 4, 'whoever draws them is told of every change')

  // The list is the same one until something changes, which is how React knows nothing did.
  const before = toasts.snapshot()
  assert.equal(toasts.snapshot(), before)
  toasts.dismiss(999)
  assert.equal(toasts.snapshot(), before, 'taking away what is not there changes nothing')
  assert.equal(changes, 4)
  stop()
  toasts.add({ title: 'after' })
  assert.equal(changes, 4, 'no longer told')
})

test('a failure stays until it is closed, unless it is said to go by itself', (t) => {
  const { toasts, titles, pass } = store(t)
  const failed = toasts.add({ kind: 'error', title: '插件加载失败', text: 'ui/index.js 没有导出 setup。' })
  toasts.add({ kind: 'error', title: '一个小错', sticky: false })
  toasts.add({ kind: 'warning', title: '要留着的提醒', sticky: true })
  assert.deepEqual(
    toasts.snapshot().map((toast) => [toast.title, toast.kind, toast.sticky]),
    [
      ['要留着的提醒', 'warning', true],
      ['一个小错', 'error', false],
      ['插件加载失败', 'error', true]
    ]
  )
  pass(TOAST_MS * 10)
  assert.deepEqual(titles(), ['要留着的提醒', '插件加载失败'])
  toasts.dismiss(failed)
  assert.deepEqual(titles(), ['要留着的提醒'])
})

test('the time of a notice stands still while it is looked at', (t) => {
  const { toasts, titles, pass } = store(t)
  const id = toasts.add({ title: '看着它' })
  pass(4000)
  toasts.pause(id)
  assert.equal(toasts.snapshot()[0].paused, true)
  pass(60_000)
  assert.deepEqual(titles(), ['看着它'], 'however long the pointer rests on it')
  toasts.pause(id)
  toasts.resume(id)
  assert.equal(toasts.snapshot()[0].paused, false)
  // It goes on with the two seconds it had left, not with a time of its own again.
  pass(1999)
  assert.deepEqual(titles(), ['看着它'])
  pass(1)
  assert.deepEqual(titles(), [])

  // One that stays anyway has no time to hold, and one that is gone has none either.
  const sticky = toasts.add({ kind: 'error', title: '出错' })
  toasts.pause(sticky)
  toasts.resume(sticky)
  toasts.pause(id)
  toasts.resume(id)
  assert.deepEqual(toasts.snapshot().map((toast) => [toast.title, toast.paused]), [['出错', false]])
})

test('the time of a notice stands still while it is held back, and runs on only once it is drawn again and not looked at', (t) => {
  const { toasts, titles, pass } = store(t)
  const id = toasts.add({ title: '被确认卡挡住的提示' })
  let told = 0
  toasts.subscribe(() => told++)
  pass(1000)
  toasts.cover(id, true)
  assert.deepEqual([toasts.snapshot()[0].covered, toasts.snapshot()[0].paused], [true, true])
  assert.equal(told, 1, 'said once')
  toasts.cover(id, true)
  assert.equal(told, 1, 'and not again while nothing changes')
  pass(60_000)
  assert.deepEqual(titles(), ['被确认卡挡住的提示'], 'however long the question stands there')
  // Looked at and let go while it is held back (the pointer was on it as the question came): its time still stands.
  toasts.pause(id)
  toasts.pause(id)
  assert.deepEqual([toasts.snapshot()[0].looked, toasts.snapshot()[0].covered, toasts.snapshot()[0].paused, told], [true, true, true, 2], 'looked at twice is looked at once')
  toasts.resume(id)
  toasts.resume(id)
  assert.deepEqual([toasts.snapshot()[0].looked, toasts.snapshot()[0].covered, toasts.snapshot()[0].paused, told], [false, true, true, 3])
  pass(60_000)
  assert.deepEqual(titles(), ['被确认卡挡住的提示'])
  // Drawn again with the pointer on it: its time stands until the pointer leaves.
  toasts.pause(id)
  toasts.cover(id, false)
  assert.deepEqual([toasts.snapshot()[0].covered, toasts.snapshot()[0].paused], [false, true])
  pass(60_000)
  assert.deepEqual(titles(), ['被确认卡挡住的提示'])
  toasts.resume(id)
  assert.deepEqual([toasts.snapshot()[0].covered, toasts.snapshot()[0].paused], [false, false])
  // It goes on with the five seconds it had left, not with a time of its own again.
  pass(4999)
  assert.deepEqual(titles(), ['被确认卡挡住的提示'])
  pass(1)
  assert.deepEqual(titles(), [])

  // One that stays until it is closed is held back and looked at all the same, and has no time to hold; one that is gone is not there for either.
  const sticky = toasts.add({ kind: 'error', title: '出错' })
  toasts.cover(sticky, true)
  toasts.pause(sticky)
  toasts.cover(id, true)
  toasts.pause(id)
  assert.deepEqual(toasts.snapshot().map((toast) => [toast.title, toast.looked, toast.covered, toast.paused]), [['出错', true, true, false]])
  toasts.cover(sticky, false)
  toasts.resume(sticky)
  assert.deepEqual(toasts.snapshot().map((toast) => [toast.title, toast.looked, toast.covered, toast.paused]), [['出错', false, false, false]])

  // Held back, and then its place is taken by a newer notice of the same thing, or it is pushed out: nothing of it is left to hold.
  const keyed = toasts.add({ title: '第一次', key: 'same' })
  toasts.cover(keyed, true)
  toasts.pause(keyed)
  const anew = toasts.add({ title: '第二次', key: 'same' })
  assert.deepEqual(toasts.snapshot().map((toast) => [toast.title, toast.looked, toast.covered, toast.paused]), [['第二次', false, false, false], ['出错', false, false, false]])
  toasts.resume(keyed)
  toasts.cover(keyed, false)
  pass(5999)
  assert.deepEqual(titles(), ['第二次', '出错'])
  pass(1)
  assert.deepEqual(titles(), ['出错'], 'the newer one had its own six seconds')
  assert.equal(anew > keyed, true)
})

test('a notice that was held back and is drawn again takes no press for a moment, and one that goes while it is held back stays so as it goes', (t) => {
  const { toasts, pass } = store(t)
  const drawn = new DrawnToasts(toasts)
  const id = toasts.add({ kind: 'error', title: '出错' })
  pass(TOAST_IN_MS + TOAST_STILL_MS)
  assert.equal(drawn.takesPress(id), true)
  toasts.cover(id, true)
  assert.equal(drawn.snapshot()[0].toast.covered, true, 'what is drawn says so')
  pass(10_000)
  toasts.cover(id, false)
  assert.deepEqual([drawn.snapshot()[0].toast.covered, drawn.takesPress(id)], [false, false], 'it has come as suddenly as a new one')
  pass(TOAST_STILL_MS - 1)
  assert.equal(drawn.takesPress(id), false)
  pass(1)
  assert.equal(drawn.takesPress(id), true)
  // Taken away while it is held back: it is drawn going where it stood, held back as it was.
  toasts.cover(id, true)
  toasts.dismiss(id)
  assert.deepEqual(drawn.snapshot().map((row) => [row.toast.covered, row.leaving]), [[true, true]])
})

test('one of the same thing takes the place of the first, and can be taken away by what it is of', (t) => {
  const { toasts, titles, pass } = store(t)
  toasts.add({ key: 'plan', title: '第一次说' })
  toasts.add({ title: '别的事' })
  pass(5000)
  toasts.add({ key: 'plan', title: '又说了一次' })
  assert.deepEqual(titles(), ['又说了一次', '别的事'], 'not said twice, and the newer one is on top')
  // Its time starts anew, and the clock of the one it replaced does nothing to it.
  pass(1000)
  assert.deepEqual(titles(), ['又说了一次'])
  pass(TOAST_MS - 1001)
  assert.deepEqual(titles(), ['又说了一次'])
  pass(1)
  assert.deepEqual(titles(), [])

  toasts.add({ kind: 'error', key: 'plugin-ui:debug', title: '界面出错了' })
  toasts.add({ kind: 'error', key: 'plugin-ui:other', title: '另一个插件' })
  toasts.dismissKey('plugin-ui:debug')
  toasts.dismissKey('nothing-by-that-name')
  assert.deepEqual(titles(), ['另一个插件'])
})

test('only so many are shown at once: the oldest that would have left anyway makes room', (t) => {
  const { toasts, titles, pass } = store(t)
  toasts.add({ kind: 'error', title: '出错 1' })
  toasts.add({ title: '提示 1' })
  toasts.add({ title: '提示 2' })
  assert.equal(titles().length, TOAST_LIMIT)
  toasts.add({ title: '提示 3' })
  assert.deepEqual(titles(), ['提示 3', '提示 2', '出错 1'], 'the failure waits to be closed, so the oldest passing notice went')
  // What was pushed out does not come back to take another one with it when its time would have been up.
  pass(TOAST_MS)
  assert.deepEqual(titles(), ['出错 1'])

  // Nothing but failures: then the oldest of those goes.
  toasts.add({ kind: 'error', title: '出错 2' })
  toasts.add({ kind: 'error', title: '出错 3' })
  toasts.add({ kind: 'error', title: '出错 4' })
  assert.deepEqual(titles(), ['出错 4', '出错 3', '出错 2'])
  // And a new one is never the one pushed out.
  toasts.add({ title: '提示 4' })
  assert.deepEqual(titles(), ['提示 4', '出错 4', '出错 3'])
})

/** How long a notice that has gone is still drawn: sliding away, then the room it took closing up. */
const LEAVE_MS = TOAST_OUT_MS + TOAST_CLOSE_MS

/** What is drawn of such a store: the titles from the top, those on their way out in brackets. */
function drawing(t: TestContext) {
  const { toasts, pass } = store(t)
  const drawn = new DrawnToasts(toasts)
  let changes = 0
  drawn.subscribe(() => changes++)
  const seen = (): string[] => drawn.snapshot().map((row) => (row.leaving ? `(${row.toast.title})` : row.toast.title))
  return { toasts, drawn, pass, seen, changes: () => changes }
}

test('a notice that goes is drawn a moment longer, where it stood: its time up, or closed', (t) => {
  const { toasts, drawn, pass, seen } = drawing(t)
  const first = toasts.add({ kind: 'error', title: '出错' })
  toasts.add({ title: '提示' })
  toasts.add({ kind: 'warning', title: '提醒', sticky: true })
  assert.deepEqual(seen(), ['提醒', '提示', '出错'])
  // Its time is up: gone from the notices on show, and still drawn, between the two it stood between.
  pass(TOAST_MS)
  assert.deepEqual(toasts.snapshot().map((toast) => toast.title), ['提醒', '出错'])
  assert.deepEqual(seen(), ['提醒', '(提示)', '出错'])
  // Until it has slid away and the room it took has closed.
  pass(LEAVE_MS - 1)
  assert.deepEqual(seen(), ['提醒', '(提示)', '出错'])
  pass(1)
  assert.deepEqual(seen(), ['提醒', '出错'])
  // Closed by hand: the same.
  toasts.dismiss(first)
  assert.deepEqual(toasts.snapshot().map((toast) => toast.title), ['提醒'])
  assert.deepEqual(seen(), ['提醒', '(出错)'])
  // One that comes meanwhile comes in at the top; the one going stays where it was.
  toasts.add({ title: '又一条' })
  assert.deepEqual(seen(), ['又一条', '提醒', '(出错)'])
  pass(LEAVE_MS)
  assert.deepEqual(seen(), ['又一条', '提醒'])
  // The same list until something changes, as React wants it.
  assert.equal(drawn.snapshot(), drawn.snapshot())
  // And what is drawn from the start is what is on show then.
  assert.deepEqual(new DrawnToasts(toasts).snapshot().map((row) => [row.toast.title, row.leaving]), [['又一条', false], ['提醒', false]])
})

test('one whose place a newer notice of the same thing takes is not drawn going; one taken away or pushed out is', (t) => {
  const { toasts, pass, seen } = drawing(t)
  toasts.add({ kind: 'error', key: 'save', title: '没有保存 1' })
  toasts.add({ kind: 'error', key: 'save', title: '没有保存 2' })
  // The same notice, said anew: nothing slides away.
  assert.deepEqual(seen(), ['没有保存 2'])
  // Taken away by what it is of: seen going.
  toasts.dismissKey('save')
  assert.deepEqual(seen(), ['(没有保存 2)'])
  // Said again while that one is still going: the one going gives way at once.
  toasts.add({ kind: 'error', key: 'save', title: '没有保存 3' })
  assert.deepEqual(seen(), ['没有保存 3'])
  pass(LEAVE_MS)
  assert.deepEqual(seen(), ['没有保存 3'])
  // Pushed out by one more than there is room for: seen going too, so one more is drawn for a moment.
  toasts.add({ title: '提示 1' })
  toasts.add({ title: '提示 2' })
  toasts.add({ title: '提示 3' })
  assert.equal(toasts.snapshot().length, TOAST_LIMIT)
  assert.deepEqual(seen(), ['提示 3', '提示 2', '(提示 1)', '没有保存 3'])
  pass(LEAVE_MS)
  assert.deepEqual(seen(), ['提示 3', '提示 2', '没有保存 3'])
})

test('what is drawn follows the notices on show, and one that is going is not held by being looked at', (t) => {
  const { toasts, drawn, pass, seen, changes } = drawing(t)
  const id = toasts.add({ title: '看着它' })
  toasts.pause(id)
  assert.deepEqual([drawn.snapshot()[0].toast.paused, drawn.snapshot()[0].leaving], [true, false])
  toasts.dismiss(id)
  assert.deepEqual(seen(), ['(看着它)'])
  // The pointer may still be on it as it slides away: that changes nothing and tells nobody anything.
  const told = changes()
  toasts.pause(id)
  toasts.resume(id)
  assert.equal(changes(), told)
  pass(LEAVE_MS)
  assert.deepEqual(seen(), [])
  assert.equal(changes(), told + 1)
  // Taking away what is not there draws nothing anew.
  toasts.dismiss(id)
  pass(LEAVE_MS)
  assert.equal(changes(), told + 1)
})

test('a press of the pointer counts only on a notice that has stood still for a moment', (t) => {
  const { toasts, drawn, pass } = drawing(t)
  const presses = (...ids: number[]): boolean[] => ids.map((id) => drawn.takesPress(id))
  // Just come: it may have come under a pointer that was aimed at something else.
  const lower = toasts.add({ kind: 'error', title: '下面的' })
  assert.deepEqual(presses(lower), [false])
  pass(TOAST_IN_MS + TOAST_STILL_MS - 1)
  assert.deepEqual(presses(lower), [false])
  pass(1)
  assert.deepEqual(presses(lower), [true])
  // Another comes in above it: the one that was there has moved down at once, and the new one is on its way in.
  const upper = toasts.add({ kind: 'error', title: '上面的' })
  assert.deepEqual(presses(upper, lower), [false, false])
  pass(TOAST_STILL_MS)
  assert.deepEqual(presses(upper, lower), [false, true])
  pass(TOAST_IN_MS)
  assert.deepEqual(presses(upper, lower), [true, true])
  // The upper one is closed. It takes no press as it goes: a second press meant for it lands on nothing.
  // The one below moves up into its place, and takes none until it has stood there for a moment.
  toasts.dismiss(upper)
  assert.deepEqual(presses(upper, lower), [false, false])
  pass(LEAVE_MS + TOAST_STILL_MS - 1)
  assert.deepEqual(presses(upper, lower), [false, false])
  pass(1)
  assert.deepEqual(presses(upper, lower), [false, true])
  // The lower one of two is closed: the upper one has not moved, and goes on taking presses.
  const timed = toasts.add({ title: '会自己走的' })
  pass(TOAST_IN_MS + TOAST_STILL_MS)
  assert.deepEqual(presses(timed, lower), [true, true])
  toasts.dismiss(lower)
  assert.deepEqual(presses(timed, lower), [true, false])
  // Looking at a notice holds its time and moves nothing.
  toasts.pause(timed)
  assert.deepEqual(presses(timed), [true])
  // One said anew comes in like any other, and what stood below the one it took the place of has moved.
  const keyed = toasts.add({ kind: 'error', key: 'save', title: '没有保存 1' })
  pass(TOAST_IN_MS + TOAST_STILL_MS)
  assert.deepEqual(presses(keyed, timed), [true, true])
  const anew = toasts.add({ kind: 'error', key: 'save', title: '没有保存 2' })
  assert.deepEqual(presses(anew, keyed, timed), [false, false, false])
  pass(TOAST_STILL_MS)
  assert.deepEqual(presses(anew, timed), [false, true])
  pass(TOAST_IN_MS)
  assert.deepEqual(presses(anew, timed), [true, true])
  // A notice nobody knows of takes none.
  assert.deepEqual(presses(999), [false])
})

test('where less movement is asked for, a notice is gone at once, and one that has come or moved still takes no press for a moment', (t) => {
  const { toasts, pass } = store(t)
  let less = true
  const drawn = new DrawnToasts(toasts, () => !less)
  const seen = (): string[] => drawn.snapshot().map((row) => (row.leaving ? `(${row.toast.title})` : row.toast.title))
  const presses = (...ids: number[]): boolean[] => ids.map((id) => drawn.takesPress(id))
  const lower = toasts.add({ kind: 'error', title: '下面的' })
  const upper = toasts.add({ kind: 'error', title: '上面的' })
  // There at once: they stand from the moment they came, and are not to be pressed until that has lasted.
  pass(TOAST_STILL_MS - 1)
  assert.deepEqual(presses(upper, lower), [false, false])
  pass(1)
  assert.deepEqual(presses(upper, lower), [true, true])
  // The upper one is closed: it is not drawn going, and the lower one is under the pointer at once.
  toasts.dismiss(upper)
  assert.deepEqual(seen(), ['下面的'])
  // The quicker it jumps there, the likelier a second press meant for the other lands on it: it takes none for a moment.
  assert.deepEqual(presses(upper, lower), [false, false])
  pass(TOAST_STILL_MS - 1)
  assert.deepEqual(presses(lower), [false])
  pass(1)
  assert.deepEqual(presses(lower), [true])
  // One that goes by itself is gone at once too.
  toasts.add({ title: '会自己走的' })
  pass(TOAST_MS)
  assert.deepEqual(seen(), ['下面的'])
  // Movement asked for again: the next one that goes is seen going.
  less = false
  toasts.dismiss(lower)
  assert.deepEqual(seen(), ['(下面的)'])
  pass(LEAVE_MS)
  assert.deepEqual(seen(), [])
  // And asked for less while one is going: it is gone with the next change.
  const last = toasts.add({ kind: 'error', title: '最后一条' })
  const other = toasts.add({ kind: 'error', title: '另一条' })
  toasts.dismiss(last)
  assert.deepEqual(seen(), ['另一条', '(最后一条)'])
  less = true
  toasts.dismiss(other)
  assert.deepEqual(seen(), [])
})

test('a notice comes in from the right and goes out to the right, and one that is going can be neither pressed nor read out', async () => {
  const css = await readFile(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8')
  const page = await readFile(new URL('../src/renderer/src/Toasts.tsx', import.meta.url), 'utf8')
  // In: from beyond its own right edge, leftwards to where it stands.
  assert.match(css, /@keyframes toast-in \{\s*from \{\s*opacity: 0;\s*transform: translateX\(calc\(100% \+ 12px\)\);\s*\}\s*\}/)
  // Out: the way it came.
  assert.match(css, /@keyframes toast-out \{\s*to \{\s*opacity: 0;\s*transform: translateX\(calc\(100% \+ 12px\)\);\s*\}\s*\}/)
  // Then the room it took closes up, and with it the gap that stood between it and the next: the 8px between the notices.
  const close = /@keyframes toast-close \{\s*to \{([^}]*)\}\s*\}/.exec(css)
  assert.ok(close, 'the room closes up')
  assert.match(close[1], /\n\s*height: 0;/)
  assert.match(close[1], /\n\s*margin-bottom: -8px;/)
  const all = /\n\.toasts \{[^}]*\}/.exec(css)
  assert.ok(all, 'the notices have their rule')
  assert.match(all[0], /\n\s*gap: 8px;/)
  // Sliding in and out is cut off at the right edge of the conversation's column, 12px from the notices: a plugin panel's column stays clear.
  assert.match(all[0], /\n\s*right: calc\(12px \+ var\(--plugin-panel, 0px\)\);/)
  assert.match(all[0], /\n\s*clip-path: inset\(-\d+px -12px -\d+px -\d+px\);/)
  const going = /\n\.toast\[data-leaving\] \{[^}]*\}/.exec(css)
  assert.ok(going, 'one that is going has its rule')
  assert.match(going[0], /\n\s*pointer-events: none;/)
  assert.match(going[0], /\n\s*interpolate-size: allow-keywords;/)
  assert.match(going[0], /\n\s*animation-name: toast-out, toast-close;/)
  assert.match(going[0], /\n\s*animation-fill-mode: forwards;/)
  // With less movement asked for, a notice is there at once, and one that has gone is gone at once.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.toast,\s*\.toast-warning::before,\s*\.toast-error::before \{\s*animation: none;/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\n\s*\.toast\[data-leaving\] \{\s*display: none;\s*\}/)
  // Where it is drawn: what is drawn comes from DrawnToasts, the steps take as long as it says, and one that is going is inert.
  // Asked as a notice comes or goes: the file also loads where there is no window to ask (the tests that draw pages under Node).
  assert.match(page, /\nconst lessMovement = \(\): boolean => window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\r?\n/)
  assert.match(page, /\nconst drawn = new DrawnToasts\(toasts, \(\) => !lessMovement\(\)\)\r?\n/)
  assert.match(page, /useSyncExternalStore\(drawn\.subscribe, drawn\.snapshot\)/)
  assert.match(page, /const COMING = \{ animationDuration: `\$\{TOAST_IN_MS\}ms` \}/)
  assert.match(page, /const GOING = \{ animationDuration: `\$\{TOAST_OUT_MS\}ms, \$\{TOAST_CLOSE_MS\}ms`, animationDelay: `0ms, \$\{TOAST_OUT_MS\}ms` \}/)
  assert.match(page, /data-leaving=\{leaving \? '' : undefined\}\s*aria-hidden=\{leaving \|\| undefined\}\s*inert=\{leaving\}\s*style=\{leaving \? GOING : COMING\}/)
  // And a press of the pointer on one that has not stood still is stopped before it reaches a button or a link; the keyboard's counts.
  assert.match(page, /if \(event\.detail === 0 \|\| drawn\.takesPress\(id\)\) return\s*event\.preventDefault\(\)\s*event\.stopPropagation\(\)/)
  assert.match(page, /onClickCapture=\{heldBack\(toast\.id\)\}\s*onAuxClickCapture=\{heldBack\(toast\.id\)\}/)
})

test('the band of a notice blinks a few times for what is to be minded or has failed, and for nothing else', async () => {
  // Read as it is in the checkout, whichever way its lines end.
  const css = await readFile(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8')
  const rule = /\.toast-warning::before,\s*\.toast-error::before\s*\{\s*animation:\s*toast-band\s+\d+ms\s+[a-z-]+\s+(\d+);\s*\}/.exec(css)
  assert.ok(rule, 'the bands of warnings and failures blink')
  // A few times as the notice comes, and then still: a failure stays until it is closed, and would blink as long.
  assert.ok(Number(rule[1]) >= 2 && Number(rule[1]) <= 5, `blinks ${rule[1]} times`)
  assert.doesNotMatch(css, /animation:\s*toast-band[^;]*infinite/)
  // The quiet kinds stay quiet.
  assert.doesNotMatch(css, /\.toast-(?:info|success)::before/)
  // And nothing blinks for someone whose system is set to less movement.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.toast,\s*\.toast-warning::before,\s*\.toast-error::before \{\s*animation: none;/)
})

test('the notices have room for a sentence or two, give way in a narrow column, and never lie over the sidebar or a plugin panel', async () => {
  const css = await readFile(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8')
  const rule = /\n\.toasts \{[^}]*\}/.exec(css)
  assert.ok(rule, 'the notices have their rule')
  // The room there is for them: the window less the sidebar and less an open plugin panel's column.
  assert.match(rule[0], /\n\s*--toast-room:\s*calc\(100vw - var\(--sidebar\) - var\(--plugin-panel, 0px\)\);/)
  const width = /\n\s*width:\s*min\((\d+)px,\s*max\((\d+)px,\s*var\(--toast-room\) - (\d+)px\),\s*var\(--toast-room\) - (\d+)px\);/.exec(rule[0])
  assert.ok(width, 'their width goes by the room there is')
  const [widest, narrowest, keptFree, margins] = width.slice(1).map(Number)
  // Wider than the narrow card they were, which broke a sentence into four or five lines.
  assert.ok(widest >= 400, `${widest}px wide`)
  // In a narrow column they are the card they were, and no narrower: nothing gets worse in a small window.
  assert.equal(narrowest, 320)
  // What they leave free at the column's top left is more than a page's way back and its title take there,
  // and the smallest window (760px, less a sidebar of 240px) is where they are back at that card.
  assert.ok(keptFree >= 180 && keptFree <= 760 - 240 - narrowest, `${keptFree}px kept free`)
  // Never wider than the column: 12px on either side of them.
  assert.equal(margins, 24)
  // They hang from the right edge of the conversation's column: growing wider takes room on the left alone.
  assert.match(rule[0], /\n\s*right:\s*calc\(12px \+ var\(--plugin-panel, 0px\)\);/)
  // The sidebar's width is known where they are placed, folded or not.
  assert.match(css, /\n\s*--sidebar:\s*clamp\(/)
  assert.match(css, /:root\[data-sidebar-folded\] \{\s*--sidebar:\s*\d+px;/)
})

test('a notice that waits to be closed and is pushed out because more came comes back once there is room, unless what it is of was taken away or said anew', (t) => {
  const { toasts, titles, pass } = store(t)
  toasts.add({ title: '待确认 1', sticky: true, key: 'permission:a' })
  toasts.add({ title: '待确认 2', sticky: true, key: 'permission:b' })
  toasts.add({ title: '没发出 3', sticky: true, key: 'left:c' })
  // A fourth, short one: the oldest of those that wait to be closed gives way, and is kept aside.
  toasts.add({ title: '一句短的' })
  assert.deepEqual(titles(), ['一句短的', '没发出 3', '待确认 2'])
  // Its time is up: the one kept aside is back, where its age puts it.
  pass(TOAST_MS)
  assert.deepEqual(titles(), ['没发出 3', '待确认 2', '待确认 1'])
  // Pushed out again, and what it is of taken away meanwhile: it does not come back.
  toasts.add({ title: '又一句短的' })
  assert.deepEqual(titles(), ['又一句短的', '没发出 3', '待确认 2'])
  toasts.dismissKey('permission:a')
  pass(TOAST_MS)
  assert.deepEqual(titles(), ['没发出 3', '待确认 2'])
  // Pushed out, and said anew by a newer one of the same thing: said once.
  toasts.add({ title: 'A', sticky: true })
  assert.deepEqual(titles(), ['A', '没发出 3', '待确认 2'])
  toasts.add({ title: 'B', sticky: true })
  assert.deepEqual(titles(), ['B', 'A', '没发出 3'])
  toasts.add({ title: '待确认 2，又一次', sticky: true, key: 'permission:b' })
  assert.deepEqual(titles(), ['待确认 2，又一次', 'B', 'A'])
  // Closed by the person: room again, and the one kept aside (没发出 3) is back; 待确认 2 is not, as it was said anew.
  const newest = toasts.snapshot()[0]
  toasts.dismiss(newest.id)
  assert.deepEqual(titles(), ['B', 'A', '没发出 3'])
  toasts.dismissKey('left:c')
  assert.deepEqual(titles(), ['B', 'A'])
})
