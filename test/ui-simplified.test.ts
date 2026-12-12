// Run with: node --test test/ui-simplified.test.ts
// The page and 简体中文 for texts written in English (src/shared/ui-text.ts, ui-copy/simplified.ts):
// until something says that a person reads what is looked up, every text reads as it was written.
// In a file of its own: what the page says holds for the whole process.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { presentUiText, selectUiLanguage, ui, uiTemplate } from '../src/shared/ui-text.ts'

test('the page gets 简体中文 for a text written in English, once it has said that a person reads it', () => {
  const closed = 'Connection closed'
  const untouched = 'No model was named.'
  assert.equal(ui(closed), closed, 'nobody has said that a person reads it')
  presentUiText()
  assert.equal(ui(closed), '连接已关闭')
  assert.equal(uiTemplate('{0} must be an object'), '{0} 必须是一个对象')
  assert.equal(ui('Skipped tools: {0}', 'a; b'), '跳过了这些工具：a; b')
  assert.equal(ui(untouched), untouched, 'one without words of its own reads as before')
  selectUiLanguage('zh-Hant')
  assert.equal(ui(closed), '連線已關閉')
  selectUiLanguage('en')
  assert.equal(ui(closed), closed)
  selectUiLanguage('zh-CN')
  assert.equal(ui(closed), '连接已关闭')
})

test('the page says so before it shows anything', () => {
  const entry = readFileSync(fileURLToPath(new URL('../src/renderer/src/main.tsx', import.meta.url)), 'utf8')
  const said = entry.indexOf('presentUiText()')
  assert.ok(said >= 0 && said < entry.indexOf('createRoot('))
})
