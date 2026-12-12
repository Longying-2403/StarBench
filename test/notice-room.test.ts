// D27: the conversation keeps clear of the notices that stay until they are closed, and only of
// those. D28: in English the curly quotes and the apostrophe are drawn by a Latin font; in Chinese
// as before. What the page makes of these rules is walked in the app; this holds the rules to it.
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
  assert.match(rule(css, '.transcript'), /padding-top: max\(20px, var\(--notices-room, 0px\)\);/)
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
