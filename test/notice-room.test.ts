// D27: the conversation keeps clear of the notices that stay until they are closed, and only of
// those. D28: in English the curly quotes and the apostrophe are drawn by a Latin font; in Chinese
// as before. D36: nothing lies on a question about a call, not the conversation above it and not a
// notice. What the page makes of these rules is walked in the app; this holds the rules to it.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

/** The body of the first rule of the stylesheet for `selector` alone. */
function rule(css: string, selector: string): string {
  const at = css.indexOf(`\n${selector} {`)
  assert.notEqual(at, -1, selector)
  return css.slice(at, css.indexOf('}', at))
}

test('the conversation begins below every notice that is drawn, also one on its way out until its room has closed, and takes no click just after it moved', async () => {
  const css = await readFile('src/renderer/src/styles.css', 'utf8')
  // The room is the first thing in what scrolls, and not padding of the box, which the box could not go below (the test after this one).
  assert.match(rule(css, '.transcript::before'), /\n\s*height: max\(20px, var\(--notices-room, 0px\)\);/)
  const stack = await readFile('src/renderer/src/Toasts.tsx', 'utf8')
  // Every notice that is drawn is measured: one that is going keeps its room while it slides away (it is still to be
  // seen), and as its room closes the margin below it, below zero then, counts, so that the room ends where the next notice ends.
  assert.match(stack, /for \(const notice of area\.querySelectorAll<HTMLElement>\('\.toast'\)\) bottom = Math\.max\(bottom, notice\.getBoundingClientRect\(\)\.bottom \+ Number\.parseFloat\(getComputedStyle\(notice\)\.marginBottom\)\)/)
  assert.doesNotMatch(stack, /:not\(\[data-leaving\]\)/)
  // What closes the room of a notice that goes: its height, and the gap below it by a margin below zero (styles.css).
  assert.match(css, /@keyframes toast-close \{\s+to \{[^}]*height: 0;[^}]*margin-bottom: -8px;/)
  assert.match(stack, /into\.style\.removeProperty\('--notices-room'\)/)
  // Moved, the conversation takes no click for a quarter of a second, heard before anything in it hears it.
  // (Lines end in CRLF where GitHub's runners check the files out, in LF in the checkout here: `\s` takes either.)
  assert.match(stack, /const SETTLE_MS = 250\s/)
  assert.match(stack, /if \(next === applied\.current\.room\) return\s+applied\.current\.room = next\s+movedAt\.current = performance\.now\(\)/)
  // A click, and one of the middle button (nothing in a conversation follows that one today; it is held all the same); both taken away again with the rest.
  for (const kind of ['click', 'auxclick']) {
    assert.match(stack, new RegExp(`into\\.addEventListener\\('${kind}', settle, true\\)`), kind)
    assert.match(stack, new RegExp(`into\\.removeEventListener\\('${kind}', settle, true\\)`), kind)
  }
  assert.match(stack, /if \(performance\.now\(\) - movedAt\.current >= SETTLE_MS\) return\s+event\.preventDefault\(\)\s+event\.stopPropagation\(\)/)
  const app = await readFile('src/renderer/src/App.tsx', 'utf8')
  assert.match(app, /<ToastStack roomIn=\{scrollRef\} \/>/)
  assert.match(app, /className="transcript"\s+ref=\{scrollRef\}/)
})

test('nothing lies on a question about a call: the conversation goes down to nothing above it and is cut off at its frame, the card scrolls in itself, and a notice that would lie on it is held back', async () => {
  const css = await readFile('src/renderer/src/styles.css', 'utf8')
  // The conversation has no height it cannot go below: no padding above or below. What is kept clear there scrolls with it.
  const conversation = rule(css, '.transcript')
  assert.match(conversation, /\n\s*min-height: 0;/)
  assert.match(conversation, /\n\s*overflow-y: auto;/)
  assert.match(conversation, /\n\s*padding: 0 max\(16px, calc\(\(100% - 820px\) \/ 2\)\);/)
  assert.doesNotMatch(conversation, /padding-(top|bottom|block)/)
  assert.match(conversation, /\n\s*gap: 12px;/)
  assert.match(css, /\n\.transcript::before,\s+\.transcript::after \{\s+content: '';\s+flex: none;\s+height: 20px;\s+\}/)
  // As far from the first and the last thing in it as the padding was: the gap of the column is taken off again.
  assert.match(rule(css, '.transcript::before'), /\n\s*margin-bottom: -12px;/)
  assert.match(css, /\n\.transcript::after \{\s+margin-top: -12px;\s+\}/)
  // Its frame cuts off whatever is in it, the rail of turns and its card too, and is not a box that scrolls.
  const frame = rule(css, '.transcript-frame')
  assert.match(frame, /\n\s*min-height: 0;/)
  assert.match(frame, /\n\s*overflow: clip;/)
  // The card gives way before the message box leaves the window, down to 120px or to what is in it, and scrolls as a whole.
  assert.match(rule(css, '.permission'), /\n\s*flex-shrink: 1;\s+min-height: 120px;\s+min-height: calc-size\(min-content, min\(size, 120px\)\);\s+max-height: min\(70vh, 640px\);\s+overflow-y: auto;/)
  // Its buttons go onto more lines where they are wider than the card, and one that is wider than it alone breaks its words: none stands beside the card.
  assert.match(css, /\n\.permission-actions \{\s+display: flex;\s+\/\*[^*]*\*\/\s+flex-wrap: wrap;\s+gap: 8px;/)
  assert.match(css, /\n\.permission-actions \.btn \{\s+white-space: normal;\s+overflow-wrap: anywhere;\s+\}/)
  // A notice that is held back is not drawn, and so takes no press.
  assert.match(css, /\n\.toast\[data-covered\] \{\s+visibility: hidden;\s+\}/)

  const stack = await readFile('src/renderer/src/Toasts.tsx', 'utf8')
  // The question is looked for in the conversation's column, not under a page of the app, and every notice is measured against its top.
  assert.match(stack, /const QUESTION_GAP = 8\s/)
  assert.match(stack, /const column = area\.ownerDocument\.querySelector\('main'\)/)
  assert.match(stack, /const question = column && !column\.inert \? column\.querySelector\(':scope > \.permission'\) : null/)
  assert.match(stack, /const floor = question \? question\.getBoundingClientRect\(\)\.top - QUESTION_GAP : Number\.POSITIVE_INFINITY/)
  assert.match(stack, /for \(const notice of area\.querySelectorAll<HTMLElement>\('\.toast\[data-toast\]'\)\) toasts\.cover\(Number\(notice\.dataset\.toast\), notice\.getBoundingClientRect\(\)\.bottom > floor\)/)
  // Measured at once, and again whenever a part of the column changes its height, a part comes or goes, a page of the app covers the column, the window changes, or the notices do.
  // (Read from the hook that does it alone: the one before it listens to the same things, for the room of the conversation.)
  const clear = /\nfunction useQuestionClear\([\s\S]*?\n\}\r?\n/.exec(stack)?.[0] ?? ''
  assert.match(clear, /again\.current = measure\s+measure\(\)\s+const resized = new ResizeObserver\(measure\)/)
  assert.match(clear, /resized\.observe\(area\)\s+if \(column\) for \(const part of column\.children\) resized\.observe\(part\)/)
  assert.match(clear, /const changed = new MutationObserver\(\(\) => \{\s+watch\(\)\s+measure\(\)\s+\}\)/)
  assert.match(clear, /if \(column\) changed\.observe\(column, \{ childList: true, attributes: true, attributeFilter: \['inert'\] \}\)/)
  assert.match(clear, /area\.addEventListener\('animationend', measure\)\s+window\.addEventListener\('resize', measure\)/)
  assert.match(clear, /useLayoutEffect\(\(\) => again\.current\(\), \[list\]\)/)
  assert.match(stack, /useNoticeRoom\(stack, roomIn, rows\)\s+useQuestionClear\(stack, rows\)/)
  // When the notices' corner goes, nothing is watched or listened to any more, and none is left held back, its time standing still.
  assert.match(clear, /again\.current = \(\) => \{\}\s+resized\.disconnect\(\)\s+changed\.disconnect\(\)\s+area\.removeEventListener\('animationend', measure\)\s+window\.removeEventListener\('resize', measure\)\s+(?:\/\/[^\n]*\s+)?for \(const toast of toasts\.snapshot\(\)\) toasts\.cover\(toast\.id, false\)/)
  // What is drawn says which notice it is and whether it is held back.
  assert.match(stack, /data-toast=\{toast\.id\}\s+data-paused=\{toast\.paused \? '' : undefined\}\s+data-covered=\{toast\.covered \? '' : undefined\}/)

  // The question stands in the column, right below the conversation's frame, and every kind of it is a `.permission`.
  const app = await readFile('src/renderer/src/App.tsx', 'utf8')
  assert.match(app, /<main className=\{`main \$\{empty \? 'main-empty' : ''\}`\} inert=\{page !== 'chat'\}>/)
  assert.match(app, /<TurnRail items=\{items\} scroller=\{scrollRef\} \/>\s+<\/div>\s+<\/>\s+\)\}\s+\{permission && <PermissionBar /)
  assert.match(app, /<div className="permission permission-write" role="alertdialog"/)
  assert.match(app, /<div className="permission" role="alertdialog"/)
})

test('in English the curly quotes and the apostrophe come from Segoe UI, before every other font; in Chinese they do not', async () => {
  const css = await readFile('src/renderer/src/styles.css', 'utf8')
  const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((found) => found[1]).filter((face) => face.includes("'StarBench Quotes'"))
  assert.equal(faces.length, 3)
  for (const face of faces) {
    assert.match(face, /unicode-range: U\+2018-201F;/)
    assert.match(face, /src: local\('Segoe UI/)
  }
  const english = rule(css, ':root:lang(en)')
  assert.match(english, /--app-font: 'StarBench Quotes', 'Noto Sans SC', /)
  assert.match(english, /font-family: 'StarBench Quotes', var\(--ui-font\);/)
  // Nowhere else: the Chinese interfaces keep their own quotes.
  assert.equal(css.split("'StarBench Quotes'").length - 1, 5)
})
