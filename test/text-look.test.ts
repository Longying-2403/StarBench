import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import * as model from '../src/main/settings-model.ts'
import { DEFAULT_TEXT_LOOK, TEXT_SIZES, fontStack, isFontChoice, isFontName, isTextSize } from '../src/shared/text-look.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'

test('the look of the text comes as the app is, and only what was changed is written down', () => {
  const fresh = model.readSettings({})
  assert.equal('textLook' in fresh, false)
  assert.deepEqual(model.toPublic(fresh).textLook, DEFAULT_TEXT_LOOK)

  const larger = model.setTextLook(fresh, { size: 18 })
  assert.deepEqual(larger.textLook, { size: 18 })
  assert.deepEqual(model.toPublic(larger).textLook, { size: 18, font: '', codeFont: '' })

  const fonts = model.setTextLook(larger, { font: 'KaiTi', codeFont: 'Consolas' })
  assert.deepEqual(fonts.textLook, { size: 18, font: 'KaiTi', codeFont: 'Consolas' }, 'what a change does not name stays')
  // As the file has it, read again.
  assert.deepEqual(model.toPublic(model.readSettings(JSON.parse(JSON.stringify(fonts)))).textLook, { size: 18, font: 'KaiTi', codeFont: 'Consolas' })

  const back = model.setTextLook(fonts, { size: 14, font: '', codeFont: '' })
  assert.equal('textLook' in back, false, 'as the app comes is not written down')
})

test('a look of the text the page could not have chosen changes nothing, and a file that holds one loses that part', () => {
  const fresh = model.readSettings({})
  const odd: unknown[] = [
    null,
    'big',
    { size: 17 },
    { size: '16' },
    { size: 14.5 },
    { font: 'A"; } body { color: red' },
    { font: ' Arial' },
    { codeFont: 'x'.repeat(81) },
    { font: 12 },
    // Fonts of signs: every word of the app would be signs.
    { font: 'Wingdings' },
    { codeFont: 'webdings' },
    { font: 'Segoe MDL2 Assets' }
  ]
  for (const change of odd) assert.throws(() => model.setTextLook(fresh, change), Error, JSON.stringify(change))

  assert.deepEqual(model.readSettings({ textLook: { size: 17, font: 'Bad"Name', codeFont: 'Consolas' } }).textLook, { codeFont: 'Consolas' })
  assert.equal('textLook' in model.readSettings({ textLook: 'large' }), false)
  assert.equal('textLook' in model.readSettings({ textLook: { size: 14, font: '' } }), false)
  assert.equal('textLook' in model.readSettings({ textLook: { font: 'Wingdings 2', codeFont: 'Symbol' } }), false)
})

test('a font name is a name and nothing more, and goes into the stylesheet in quotes, before the fonts the app comes with', () => {
  for (const good of ['Microsoft YaHei', '微软雅黑', 'Noto Sans CJK SC', 'Source Han Sans (TW)', 'M+ 1p', 'Fira_Code', "O'Reilly Mono"]) assert.equal(isFontName(good), true, good)
  const bad: unknown[] = ['', ' Arial', 'Arial ', 'A"B', 'A\\B', 'A;B', 'A{B', 'A}B', 'A<B', 'A\nB', '-Arial', 'x'.repeat(81), 12, null]
  for (const name of bad) assert.equal(isFontName(name), false, JSON.stringify(name))

  assert.equal(fontStack('KaiTi', 'serif'), '"KaiTi", serif')
  assert.equal(fontStack('', 'serif'), 'serif')
  assert.equal(fontStack('A"B', 'serif'), 'serif')

  // A font whose letters are signs is a name, and still no choice, whatever its case.
  for (const signs of ['Wingdings', 'WINGDINGS 3', 'Webdings', 'Symbol', 'Marlett', 'Segoe Fluent Icons']) {
    assert.equal(isFontName(signs), true, signs)
    assert.equal(isFontChoice(signs), false, signs)
  }
  for (const text of ['KaiTi', 'Segoe UI Symbol', 'Symbola', 'Consolas', 'Webdingsy']) assert.equal(isFontChoice(text), true, text)
  // Cuts of those, and the one AMD's drivers bring.
  for (const signs of ['Wingdings Light', 'Webdings Regular', 'MS Outlook Regular', 'AmdtSymbols', 'amdtsymbols Bold']) assert.equal(isFontChoice(signs), false, signs)
  assert.throws(() => model.setTextLook(model.readSettings({}), { font: 'Wingdings Light' }), Error)
  assert.equal(fontStack('Wingdings', 'serif'), 'serif')

  assert.deepEqual([...TEXT_SIZES], [12, 13, 14, 15, 16, 18, 20])
  for (const size of [11, 17, 21, 14.5, '14', null]) assert.equal(isTextSize(size), false, String(size))
})

test('the conversation and the message box follow the text size, and what is around them keeps its own', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  // Where the share is taken up: nowhere else, so that the same rules give their own size outside.
  const takenUp = [...css.matchAll(/([^{}]+)\{[^}]*--chat-scale:\s*var\(--chat-scale-chosen, 1\)/g)].map((found) =>
    found[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ')
  )
  assert.deepEqual(takenUp.sort(), ['.composer textarea', '.transcript, .text-look-preview'])
  // What is smaller in the conversation stays smaller by the same share: the sizes are those it had.
  assert.match(css, /\.msg-time \{[^}]*font-size: calc\(12px \* var\(--chat-scale, 1\)\)/)
  assert.match(css, /\.markdown code \{[^}]*font-size: calc\(12\.5px \* var\(--chat-scale, 1\)\)/)
  // The fonts of the app and of code are properties the page can set; the fonts it comes with stay apart, behind them.
  assert.match(css, /--app-font: [^;{}]+;\s*--app-mono: [^;{}]+;\s*--mono: var\(--app-mono\);/)
  assert.match(css, /--ui-font: var\(--app-font\);\s*font-family: var\(--ui-font\);/)
})

test('the app comes written in Noto Sans, with the fonts it had before behind it, and in 繁體中文 as Taiwan writes', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((found) => ({
    where: found[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' '),
    body: found[2]
  }))
  // Where a property is given its fonts, and which: the names without their quotes, in their order.
  const fontsOf = (property: string): Record<string, string[]> =>
    Object.fromEntries(
      rules.flatMap((rule): [string, string[]][] => {
        const value = new RegExp(`${property}:\\s*([^;]+);`).exec(rule.body)?.[1]
        return value ? [[rule.where, value.split(',').map((one) => one.trim().replace(/^'(.*)'$/, '$1'))]] : []
      })
    )
  const app = fontsOf('--app-font')
  const code = fontsOf('--app-mono')
  assert.deepEqual(Object.keys(app), [':root', ':root:lang(zh-Hant)', ':root:lang(en)'], 'the fonts are given once, once more for 繁體中文, and once more for English')
  assert.deepEqual(Object.keys(code), [':root', ':root:lang(zh-Hant)'])
  assert.deepEqual(app[':root'], ['Noto Sans SC', 'Noto Sans TC', 'Segoe UI', 'Microsoft YaHei', 'system-ui', 'sans-serif'])
  assert.deepEqual(app[':root:lang(zh-Hant)'], ['Noto Sans TC', 'Noto Sans SC', 'Segoe UI', 'Microsoft JhengHei UI', 'Microsoft JhengHei', 'Microsoft YaHei', 'system-ui', 'sans-serif'])
  // In English the same as the first, with the face that draws only the curly quotes and the apostrophe before it (D28, test/notice-room.test.ts).
  assert.deepEqual(app[':root:lang(en)'], ['StarBench Quotes', ...app[':root']])
  // A computer without Noto Sans writes as the app did before: what stands behind it is what the app had, in its order.
  for (const [where, fonts] of Object.entries(app)) {
    assert.deepEqual(fonts.filter((name) => !/^(Noto Sans|Microsoft JhengHei|StarBench Quotes)/.test(name)), ['Segoe UI', 'Microsoft YaHei', 'system-ui', 'sans-serif'], where)
  }
  // Code keeps its fonts. They have no Chinese, and Windows would take NSimSun for it, so the font
  // the app is written in stands before the last resort.
  assert.deepEqual(code[':root'], ['Cascadia Code', 'Consolas', 'SF Mono', 'Menlo', 'Noto Sans SC', 'Microsoft YaHei', 'monospace'])
  assert.deepEqual(code[':root:lang(zh-Hant)'], ['Cascadia Code', 'Consolas', 'SF Mono', 'Menlo', 'Noto Sans TC', 'Noto Sans SC', 'Microsoft JhengHei UI', 'Microsoft JhengHei', 'Microsoft YaHei', 'monospace'])
  // The second rule goes by the language the page says it is in, which is one of the interface's own.
  assert.ok(UI_LANGUAGES.some(({ id }) => id === 'zh-Hant'))
  assert.match(await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8'), /document\.documentElement\.lang = uiLanguage/)
})

test('what the person says yes or no to is written in the fonts the app comes with, whatever fonts were chosen', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find(
    (found) => /--ui-font: var\(--app-font\)/.test(found[2]) && /--mono: var\(--app-mono\)/.test(found[2]) && !found[1].includes(':root')
  )
  assert.ok(rule, 'a rule gives back the fonts the app comes with')
  const selectors = rule[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((one) => one.trim())
  assert.deepEqual(selectors, ['.permission', ".dialog[role='alertdialog']", '.link-row', '.mcp-secrets', '.site-list', '.tip-consent'])
  // The tip of anything there is told where it stands by the same places.
  const tips = await readFile(path.resolve('src/renderer/src/Tips.tsx'), 'utf8')
  const consent = /export const CONSENT = "([^"]*)"/.exec(tips)?.[1] ?? ''
  assert.deepEqual(consent.split(',').map((one) => one.trim()), selectors.slice(0, -1))
  assert.match(tips, /className=\{tip\.consent \? 'tip tip-consent' : 'tip'\}/)
  assert.match(rule[2], /font-family: var\(--ui-font\);/)
  // Where those are: a rename there would leave the rule behind.
  const where: [string, RegExp][] = [
    ['App.tsx', /className="permission" role="alertdialog"/],
    ['MemoryNotice.tsx', /className="permission memory-sensitive" role="alertdialog"/],
    ['TrustDialog.tsx', /className="dialog dialog-small" role="alertdialog"/],
    ['LinkAsk.tsx', /className="dialog dialog-small" role="alertdialog"/],
    ['Worktree.tsx', /className="dialog dialog-small" role="alertdialog"/],
    ['ChatGptPane.tsx', /className="link-row"/],
    ['McpPanel.tsx', /className="mcp-secrets"/],
    ['Settings.tsx', /className="site-list"/]
  ]
  for (const [file, mark] of where) assert.match(await readFile(path.resolve('src/renderer/src', file), 'utf8'), mark, file)
})

test('the choices of the fonts are written in the app own font, whatever was chosen', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  assert.match(css, /\.settings-pane \.text-look-row select \{[^}]*font-family: var\(--app-font\);/)
})

test('the buttons under a message cannot be pressed while they are not seen', async () => {
  const css = await readFile(path.resolve('src/renderer/src/styles.css'), 'utf8')
  assert.match(css, /\n\.msg-acts \{[^}]*opacity: 0;[^}]*pointer-events: none;/)
  assert.match(css, /\.msg-time-sent:focus-within \.msg-acts \{\s*opacity: 1;\s*pointer-events: auto;\s*\}/)
  // Nor by a touch, which shows them on its way down: each one acts only on a press that began on them.
  const tsx = await readFile(path.resolve('src/renderer/src/MessageActions.tsx'), 'utf8')
  for (const act of ['again', 'edit', 'copy']) {
    const button = new RegExp(`<button[^>]*data-act="${act}"[^>]*>`).exec(tsx.replace(/\s+/g, ' '))?.[0] ?? ''
    assert.match(button, /onClick=\{pressed\(/, act)
  }
  assert.match(tsx, /addEventListener\('pointerdown', \(e\) => \(pressedOn = e\.target\), true\)/)
  assert.match(tsx, /if \(e\.detail > 0 && !\(pressedOn instanceof Node && row\.current\?\.contains\(pressedOn\)\)\) return/)
})
