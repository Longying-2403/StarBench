import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

// What the person is asked to allow is shown as it will run: character by character, in one box.

test('no font draws two characters as one: ligatures are off for the page and its form controls', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((found) => /font-variant-ligatures: none;/.test(found[2]))
  assert.ok(rule, 'a rule turns ligatures off')
  const selectors = rule[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((one) => one.trim())
  assert.deepEqual(selectors, ['html', 'input', 'textarea', 'select', 'button'])
  // Nothing turns them on again further down.
  assert.doesNotMatch(css, /font-variant-ligatures: (?!none)/)
  assert.doesNotMatch(css, /font-feature-settings/)
})

test('a long command in a question scrolls in one box, not in a box within a box', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  assert.match(css, /\.permission-body \{\s*max-height: 220px;\s*overflow-y: auto;\s*\}/)
  assert.match(css, /\.permission-body \.code \{\s*max-height: none;\s*overflow-y: visible;\s*\}/)
})

test('a question is shown in its own conversation only, and named in the corner wherever else the person is', async () => {
  const app = (await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8')).replace(/\r\n/g, '\n')
  // Drawn once: in the conversation, not on the pages of the plugins, the settings or the memory.
  assert.equal(app.match(/<PermissionBar /g)?.length, 1)
  for (const page of ['plugins', 'settings', 'memory']) {
    const start = app.indexOf(`{page === '${page}' && `)
    assert.ok(start > 0, page)
    assert.doesNotMatch(app.slice(start, app.indexOf('</section>', start)), /PermissionBar/, page)
  }
  // The notice: of each conversation that waits and is not on show, in the blue of something to
  // know (the person's choice), staying, one per conversation, with a way to it.
  assert.match(app, /const onShow = page === 'chat' \? sessionId : null/)
  assert.match(app, /for \(const id of Object\.keys\(prompts\)\) if \(id !== onShow\)/)
  assert.match(app, /kind: 'info',\s*sticky: true,\s*key: `permission:\$\{id\}`,/)
  assert.match(app, /actions: \[\{ label: ui\('打开对话'\), run: \(\) => \(id === sessionRef\.current \? setPage\('chat'\) : void openSessionRef\.current\(id\)\) \}\]/)
  assert.match(app, /toasts\.dismissKey\(`permission:\$\{id\}`\)\s*\}\s*\}, \[prompts, sessionId, page, sessions\]\)/)
})
