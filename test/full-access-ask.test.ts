// Run with: node --test test/full-access-ask.test.ts
// The question before 完全权限 (FullAccessAsk.tsx, ModeMenu.tsx): asked each time that mode is
// chosen, the mode changes only on its yes, a no is the easy answer, and what it says is what the
// code does in that mode.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { PERMISSION_MODES, rulingFor } from '../src/shared/permissions.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { uiCopy } from '../src/shared/ui-text.ts'
import { resolveInWorkspace } from '../src/main/tools.ts'

const read = async (rel: string): Promise<string> => (await readFile(path.resolve(rel), 'utf8')).replace(/\r\n/g, '\n')

const TITLE = '要开启“完全权限”吗？'
const LEAD = '开启后，在这个对话里，模型做下面这些事之前都不会再问你：'
const FILES = ['文件', '读取、创建、修改和删除工作文件夹里的文件']
const COMMANDS = ['终端命令', '运行任何命令，不限于工作文件夹：可以改动这台电脑上你有权限的文件、安装软件、上网。命令用的是这台电脑上已经登录的账号（比如 gh、git），也可能写入 GitHub、合并 Pull Request，不管连接器那边允不允许']
const TOOLS = ['MCP、连接器和插件', '直接调用 MCP 服务器、连接器和插件提供的工具。StarBench 内置的 GitHub 连接器的写入工具除外：那些每次都会先问你；别的 MCP 服务器和插件就算能写 GitHub，也直接调用']
const RISK = '这可能导致文件被删、资料外泄。文件、网页和仓库里别人写的文字，也可能让模型去做你没让它做的事（提示注入）。'
const WHERE = '只对这个对话有效。随时可以在消息框左下角换回其他模式。'
const YES = '开启完全权限'

test('the mode menu asks before 完全权限, each time, and changes the mode only on the yes; the other modes change at once', async () => {
  const menu = await read('src/renderer/src/ModeMenu.tsx')
  // The one place the mode becomes full: the yes of the question.
  assert.equal(menu.split("onChange('full')").length - 1, 1)
  const yes = menu.indexOf('onConfirm={() => {')
  assert.ok(yes > 0 && menu.indexOf("onChange('full')") > yes)
  // Choosing it opens the question and changes nothing; any other mode is changed to at once.
  assert.match(menu, /if \(id === 'full'\) \{\s*close\(false\)\s*setAsking\(conversation\)\s*return\s*\}\s*onChange\(id\)/)
  // A no leaves the mode as it was.
  const no = menu.slice(menu.indexOf('onCancel={() => {'))
  assert.ok(!no.slice(0, no.indexOf('}}')).includes('onChange'), 'a no changes nothing')
  // The menu is the page's one way to change the mode: the message box hands it nothing else.
  const composer = await read('src/renderer/src/Composer.tsx')
  assert.equal(composer.split('onModeChange').length - 1, 3, 'the prop, its type, and the menu')
  assert.ok(composer.includes('<ModeMenu mode={mode} conversation={conversation} onChange={onModeChange} />'))
  const app = await read('src/renderer/src/App.tsx')
  assert.equal(app.split('onModeChange=').length - 1, 1)
  assert.equal(app.split('changeMode(').length - 1, 0, 'changeMode is handed to the message box only, never called around the menu')
})

test('a question asked in one conversation is never answered for another: a switch closes it, and its yes is for the conversation it was asked in (E18)', async () => {
  const menu = await read('src/renderer/src/ModeMenu.tsx')
  // What is held while the question is open is the conversation it was asked in.
  assert.match(menu, /const \[asking, setAsking\] = useState<string \| null>\(null\)/)
  assert.match(menu, /\{asking !== null && \(\s*<FullAccessAsk/)
  // The page going to another conversation closes it, and changes nothing.
  assert.match(menu, /useEffect\(\(\) => \{\s*if \(asking !== null && asking !== conversation\) setAsking\(null\)\s*\}, \[asking, conversation\]\)/)
  // The yes changes the mode only where it was asked: the comparison comes before the one onChange('full').
  const yes = menu.slice(menu.indexOf('onConfirm={() => {'), menu.indexOf('onCancel={() => {'))
  assert.match(yes, /const askedIn = asking\s*setAsking\(null\)[\s\S]*?if \(askedIn === conversation\) onChange\('full'\)/)
  // The page tells the menu which conversation it shows: the message box hands on the page's.
  const composer = await read('src/renderer/src/Composer.tsx')
  assert.ok(composer.includes('conversation={conversation}'))
  const app = await read('src/renderer/src/App.tsx')
  assert.equal(app.split("conversation={sessionId ?? ''}").length - 1, 1)
})

test('the question: an alert that holds the page; the no comes first and has the keyboard; Escape and a press beside it are a no', async () => {
  const ask = await read('src/renderer/src/FullAccessAsk.tsx')
  assert.match(ask, /role="alertdialog" aria-modal="true"/)
  const no = ask.indexOf('autoFocus onClick={onCancel}')
  const yes = ask.indexOf('onClick={onConfirm}')
  assert.ok(no > 0 && yes > no, 'the no first, with the keyboard')
  assert.equal(ask.split('onClick={onConfirm}').length - 1, 1)
  assert.equal(ask.split('onConfirm()').length - 1, 0, 'nothing else says yes')
  assert.match(ask, /if \(e\.key !== 'Escape'\) return[\s\S]*?stopImmediatePropagation\(\)[\s\S]*?onCancel\(\)/)
  assert.match(ask, /if \(e\.target === e\.currentTarget\) onCancel\(\)/)
  // No box to tick that would stop it asking: it is asked each time.
  assert.doesNotMatch(ask, /checkbox|localStorage|remember/)
  for (const key of [TITLE, LEAD, ...FILES, ...COMMANDS, ...TOOLS, RISK, WHERE, YES]) assert.ok(ask.includes(`ui('${key}')`), key.slice(0, 12))
})

test('the question says in each language what 完全权限 lets the model do and what can come of it, by the names the app uses', () => {
  for (const { id } of UI_LANGUAGES) {
    const copy = uiCopy[id]
    const said = (key: string): string => {
      const text = copy.get(key)
      assert.ok(text, `${id}: ${key.slice(0, 12)}`)
      return text
    }
    for (const key of [TITLE, LEAD, ...FILES, ...COMMANDS, ...TOOLS, RISK, WHERE, YES]) said(key)
    // The mode by the name the mode menu gives it, in the title and on the yes.
    assert.ok(said(TITLE).includes(said('完全权限')), `${id}: title`)
    assert.ok(said(YES).includes(said('完全权限')), `${id}: yes`)
    // What can come of it is named, prompt injection among it.
    assert.match(said(RISK), /提示注入|prompt injection/, id)
    // The working folder and the message box by the words the app has for them elsewhere.
    assert.ok(said(FILES[1]).includes(said('工作文件夹')) || said(FILES[1]).toLowerCase().includes(said('工作文件夹').toLowerCase()), `${id}: working folder`)
    // Commands go by the accounts signed in on this computer, whatever a connector allows.
    assert.match(said(COMMANDS[1]), /已经登录|已經登入|signed in/, id)
    assert.match(said(COMMANDS[1]), /gh、git|gh or git/, id)
    assert.match(said(COMMANDS[1]), /连接器|連接器|connector/, id)
    // Which calls are still asked about: those of the built-in GitHub connector that write, and no other server's or plugin's, in the question and in the menu.
    assert.match(said(TOOLS[1]), /内置的 GitHub 连接器|內建的 GitHub 連接器|built-in GitHub connector/, id)
    assert.match(said(TOOLS[1]), /别的 MCP 服务器和插件|其他 MCP 伺服器和外掛程式|Other MCP servers and plugins/, id)
    assert.match(said('全部直接执行，不再询问（StarBench 内置的 GitHub 连接器写入时除外）；命令不限于工作文件夹'), /内置的 GitHub 连接器|內建的 GitHub 連接器|built-in GitHub connector/, id)
  }
  // Traditional Chinese says 指令 for commands, as the rest of its interface does.
  assert.match(uiCopy['zh-Hant'].get(COMMANDS[0]) ?? '', /指令/)
  assert.match(uiCopy['zh-Hant'].get(WHERE) ?? '', /訊息框/)
})

test('what the question says is what 完全权限 does: every call runs, the file tools stay in the working folder', () => {
  for (const access of ['read', 'edit', 'other'] as const) assert.equal(rulingFor('full', access), 'run', access)
  // The other modes ask, or refuse, before something that is not reading.
  for (const mode of PERMISSION_MODES.filter((one) => one !== 'full')) assert.notEqual(rulingFor(mode, 'other'), 'run', mode)
  // "Files in the working folder": the file tools refuse a path outside it, in any mode.
  assert.throws(() => resolveInWorkspace(process.cwd(), '../outside-the-folder.txt'), /outside the workspace/)
})
