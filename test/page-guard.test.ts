// Run with: node --test test/page-guard.test.ts
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { fromPageAlone, guardSession, isFromPage, isSamePage, mayFrameNavigate, mayGrant, mayNavigate, pageLoads } from '../src/main/page-guard.ts'
import type { PageMessage } from '../src/main/page-guard.ts'
import type { PermissionSession } from '../src/main/page-guard.ts'

test('the packaged page goes nowhere, whatever the address', () => {
  // To a page that is a file, each of these has the same origin as itself.
  for (const target of [
    'file:///C:/Users/someone/Downloads/evil.html',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'data:text/html,<script>alert(1)</script>',
    'starbench-plugin://ui/debug/index.js',
    'https://example.com/',
    'not an address'
  ]) {
    assert.equal(mayNavigate(target, undefined), false, target)
  }
})

test('while developing, the page reloads from the development server and goes nowhere else', () => {
  const dev = 'http://localhost:5173'
  assert.equal(mayNavigate('http://localhost:5173/', dev), true)
  assert.equal(mayNavigate('http://localhost:5173/src/main.tsx?t=1', dev), true)
  for (const target of ['http://localhost:5174/', 'https://localhost:5173/', 'http://127.0.0.1:5173/', 'file:///C:/page.html', 'data:text/html,x', 'not an address']) {
    assert.equal(mayNavigate(target, dev), false, target)
  }
  assert.equal(mayNavigate('file:///C:/other.html', 'file:///C:/page.html'), false, 'a page that is a file has no origin to go by')
})

test('of what a browser asks permission for, the page has the clipboard and nothing else', () => {
  assert.equal(mayGrant('clipboard-sanitized-write'), true)
  for (const permission of ['clipboard-read', 'media', 'display-capture', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'pointerLock', 'unknown']) {
    assert.equal(mayGrant(permission), false, permission)
  }
})

test('a guarded session answers checks as it answers requests: the clipboard for the copy buttons, nothing else (E10)', () => {
  let request: Parameters<PermissionSession['setPermissionRequestHandler']>[0] | undefined
  let check: Parameters<PermissionSession['setPermissionCheckHandler']>[0] | undefined
  guardSession({
    setPermissionRequestHandler: (handler) => (request = handler),
    setPermissionCheckHandler: (handler) => (check = handler)
  })
  assert.ok(request && check, 'both handlers are set')
  const granted = (permission: string): boolean => {
    let answer: boolean | undefined
    request?.(null, permission, (given) => (answer = given))
    return answer === true
  }
  assert.equal(check(null, 'clipboard-sanitized-write'), true)
  assert.equal(granted('clipboard-sanitized-write'), true)
  // Fonts are listed after a check alone; devices are asked for after one.
  for (const permission of ['local-fonts', 'hid', 'serial', 'usb', 'clipboard-read', 'media', 'geolocation', 'notifications', 'openExternal', 'fullscreen', 'window-management', 'unknown']) {
    assert.equal(check(null, permission), false, permission)
    assert.equal(granted(permission), false, permission)
  }
})

/** The page of a packaged app, as Node writes the address of its file. */
const PAGE = 'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html'

test("a message counts as the page's own from the top frame of the window's contents alone, and only while that frame shows the page the app loaded there", () => {
  const page = { isDestroyed: () => false }
  pageLoads(page, PAGE)
  const top = { parent: null, url: PAGE }
  assert.equal(isFromPage({ sender: page, senderFrame: top }, page), true)
  // A frame inside the page, and one inside that, whatever address they have.
  const inner = { parent: top, url: PAGE }
  assert.equal(isFromPage({ sender: page, senderFrame: inner }, page), false)
  assert.equal(isFromPage({ sender: page, senderFrame: { parent: inner, url: PAGE } }, page), false)
  assert.equal(isFromPage({ sender: page, senderFrame: { parent: top, url: 'about:srcdoc' } }, page), false)
  // Other contents, although it is their top frame and the same page was loaded there.
  const other = { isDestroyed: () => false }
  pageLoads(other, PAGE)
  assert.equal(isFromPage({ sender: other, senderFrame: { parent: null, url: PAGE } }, page), false)
  // The frame cannot be told any more, or its place among the frames cannot.
  assert.equal(isFromPage({ sender: page, senderFrame: null }, page), false)
  assert.equal(isFromPage({ sender: page, senderFrame: undefined }, page), false)
  assert.equal(isFromPage({ sender: page, senderFrame: { parent: undefined, url: PAGE } }, page), false)
  // No window, or one that is gone.
  assert.equal(isFromPage({ sender: page, senderFrame: top }, null), false)
  assert.equal(isFromPage({ sender: page, senderFrame: top }, undefined), false)
  const gone = { isDestroyed: () => true }
  pageLoads(gone, PAGE)
  assert.equal(isFromPage({ sender: gone, senderFrame: top }, gone), false)

  // The top frame shows something else, however it came to: another file, another way of reaching
  // one, the page of an error, nothing, or an address that cannot be told.
  for (const url of [
    'file:///C:/Users/someone/Downloads/evil.html',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html.bak',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/other/index.html',
    'file://elsewhere/C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'https://example.com/C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'starbench-plugin://ui/debug/index.html',
    'data:text/html,<script>x</script>',
    'about:blank',
    'chrome-error://chromewebdata/',
    'not an address',
    '',
    undefined,
    null,
    7
  ]) {
    assert.equal(isFromPage({ sender: page, senderFrame: { parent: null, url } }, page), false, String(url))
  }
  // What follows a "?" or a "#" is the page's own business.
  for (const url of [`${PAGE}?a=1`, `${PAGE}#top`]) assert.equal(isFromPage({ sender: page, senderFrame: { parent: null, url } }, page), true, url)
  // Contents nobody said a page of: nothing counts as theirs.
  const unnoted = { isDestroyed: () => false }
  assert.equal(isFromPage({ sender: unnoted, senderFrame: { parent: null, url: PAGE } }, unnoted), false)
  // The page that counts is the one noted last: a window that loads another page has that one.
  pageLoads(unnoted, 'http://localhost:5173')
  assert.equal(isFromPage({ sender: unnoted, senderFrame: { parent: null, url: 'http://localhost:5173/' } }, unnoted), true)
  assert.equal(isFromPage({ sender: unnoted, senderFrame: { parent: null, url: PAGE } }, unnoted), false)
})

test('which page a frame shows goes by how it is reached, the host and the path, however the path is written; what follows a "?" or a "#" does not count', () => {
  // The same place written another way: the letter of the drive small (Node) or a capital (the browser), with escapes or without.
  for (const same of [
    PAGE,
    'file:///c:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'file:///C:/Program Files/StarBench/resources/app.asar/out/renderer/index.html',
    'file:///C:/Program%20Files/Star%42ench/resources/app.asar/out/renderer/index.html',
    'FILE:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    `${PAGE}?a=b`,
    `${PAGE}#x`
  ]) {
    assert.equal(isSamePage(same, PAGE), true, same)
    assert.equal(isSamePage(PAGE, same), true, same)
  }
  // As Node writes the address of a file and as the browser reports the same file: a blank, characters
  // outside ASCII, a "#", and a "%" in the name of a folder, which the browser leaves as it is.
  const odd = pathToFileURL('C:\\Apps\\星空 100%\\a#b\\index.html').href
  assert.equal(odd, 'file:///C:/Apps/%E6%98%9F%E7%A9%BA%20100%25/a%23b/index.html')
  assert.equal(isSamePage('file:///C:/Apps/%E6%98%9F%E7%A9%BA%20100%/a%23b/index.html', odd), true)
  assert.equal(isSamePage('file:///C:/Apps/星空 100%/a%23b/index.html', odd), true)
  // A share on another computer: the host counts.
  const shared = pathToFileURL('\\\\server\\share\\StarBench\\index.html').href
  assert.equal(isSamePage('file://server/share/StarBench/index.html', shared), true)
  assert.equal(isSamePage('file://other/share/StarBench/index.html', shared), false)
  assert.equal(isSamePage('file:///share/StarBench/index.html', shared), false)
  // Another place.
  for (const other of [
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/other.html',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html/',
    'file:///C:/Program%20Files/StarBench/resources/app.asar/out/renderer/Index.html',
    'file:///D:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'file:///C:/Program%2520Files/StarBench/resources/app.asar/out/renderer/index.html',
    'http://localhost/C:/Program%20Files/StarBench/resources/app.asar/out/renderer/index.html',
    'not an address',
    '',
    undefined,
    null,
    7,
    {}
  ]) {
    assert.equal(isSamePage(other, PAGE), false, String(other))
  }
  assert.equal(isSamePage(PAGE, 'not an address'), false)
  // While developing the page is the address of the development server, and no other path of that server.
  const dev = 'http://localhost:5173'
  for (const same of ['http://localhost:5173/', 'http://localhost:5173', 'http://localhost:5173/?t=1', 'http://localhost:5173/#x', 'HTTP://LOCALHOST:5173/']) assert.equal(isSamePage(same, dev), true, same)
  for (const other of ['http://localhost:5173/other', 'http://localhost:5173/index.html', 'http://localhost:5174/', 'https://localhost:5173/', 'http://127.0.0.1:5173/', 'http://localhost/', PAGE]) assert.equal(isSamePage(other, dev), false, other)
})

test('a frame inside the page goes nowhere but to what the page itself wrote into it, and the top frame where it could go before', () => {
  for (const dev of [undefined, 'http://localhost:5173']) {
    assert.equal(mayFrameNavigate('about:srcdoc', false, dev), true)
    assert.equal(mayFrameNavigate('about:blank', false, dev), true)
    for (const target of [
      'https://example.com/',
      'http://localhost:5173/',
      'file:///C:/Users/someone/Downloads/evil.html',
      PAGE,
      'data:text/html,x',
      'blob:null/1b9d6bcd',
      'javascript:alert(1)',
      'starbench-plugin://ui/debug/index.html',
      'about:srcdoc#x',
      'about:blank?x',
      'ABOUT:SRCDOC',
      'about:config',
      '',
      'not an address'
    ]) {
      assert.equal(mayFrameNavigate(target, false, dev), false, `${target} (${dev})`)
    }
  }
  // The top frame: as `mayNavigate` says, and what a frame inside may have is nothing to it.
  assert.equal(mayFrameNavigate('http://localhost:5173/', true, 'http://localhost:5173'), true)
  assert.equal(mayFrameNavigate('http://localhost:5173/', true, undefined), false)
  assert.equal(mayFrameNavigate('https://example.com/', true, 'http://localhost:5173'), false)
  assert.equal(mayFrameNavigate(PAGE, true, undefined), false)
  for (const dev of [undefined, 'http://localhost:5173']) {
    assert.equal(mayFrameNavigate('about:srcdoc', true, dev), false)
    assert.equal(mayFrameNavigate('about:blank', true, dev), false)
  }
})

test('the window: where a navigation starts in any frame and where one is sent on, it is held to the same rule, and the page is noted right where it is loaded, packaged or not', async () => {
  const main = (await readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  assert.equal(main.split("  mainWindow.webContents.on('will-navigate', (event) => {\n").length - 1, 1)
  assert.ok(main.includes('    if (!mayNavigate(event.url, DEV_PAGE_URL)) event.preventDefault()\n'))
  for (const name of ['will-frame-navigate', 'will-redirect']) {
    assert.equal(main.split(`  mainWindow.webContents.on('${name}', (event) => {\n    if (!mayFrameNavigate(event.url, event.isMainFrame, DEV_PAGE_URL)) event.preventDefault()\n  })\n`).length - 1, 1, name)
    assert.equal(main.split(`'${name}'`).length - 1, 1, name)
  }
  // The two places a page is loaded, and each says which page right before.
  assert.equal(main.split('.loadURL(').length - 1, 1)
  assert.equal(main.split('.loadFile(').length - 1, 1)
  assert.equal(main.split('pageLoads(').length - 1, 2)
  assert.ok(main.includes('    pageLoads(mainWindow.webContents, DEV_PAGE_URL)\n    void mainWindow.loadURL(DEV_PAGE_URL)\n'))
  assert.ok(main.includes('    pageLoads(mainWindow.webContents, pathToFileURL(PAGE_FILE).href)\n    void mainWindow.loadFile(PAGE_FILE)\n'))
  assert.ok(main.includes("const PAGE_FILE = path.join(PAGE_DIR, 'index.html')\n"))
  // The one window: no other is made whose page would have to be noted.
  assert.equal(main.split('new BrowserWindow(').length - 1, 1)
})

// "The page" in the three tests below is the top frame of the window while it shows the app's
// page. The interface of a plugin is a module of that frame and is not told apart from it: a
// plugin is trusted code, and nothing here says that one is kept from these channels.
test("the answer to a question about a tool call is taken from the top frame of the app's page and from no other sender: who sent it is looked at before anything else", async () => {
  const main = (await readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  assert.equal(main.split("'permission:respond'").length - 1, 1)
  const from = main.indexOf("  ipcMain.handle('permission:respond', (event, id: string, decision: unknown) => {\n")
  assert.ok(from > 0)
  const handler = main.slice(from, main.indexOf('\n  })\n', from))
  const first = handler.split('\n').filter((line) => line.trim() !== '' && !line.trim().startsWith('//'))[1]
  assert.equal(first, '    if (!isFromPage(event, mainWindow?.webContents)) return')
  assert.ok(handler.indexOf('permissionResolvers.get(id)?.(decision)') > handler.indexOf(first ?? ''))
  // Nothing else answers a question with what the page sent: every other answer is a no (a turn that is stopped or that ends).
  assert.deepEqual([...main.matchAll(/permissionResolvers\.get\([^)]*\)\?\.\(([^)]*)\)/g)].map((found) => found[1]).sort(), ["'deny'", 'decision'])
})

test("a handler for the page alone runs for the top frame of the window's contents while it shows the app's page, and for nothing else it throws before the handler is reached", async () => {
  const page = { isDestroyed: () => false }
  pageLoads(page, PAGE)
  const top = { parent: null, url: PAGE }
  let ran = 0
  const guarded = fromPageAlone(() => page, (_event: PageMessage, a: number, b: number) => (ran++, a + b))
  assert.equal(guarded({ sender: page, senderFrame: top }, 1, 2), 3)
  assert.equal(ran, 1)
  // A frame inside the page, other contents, a frame that cannot be told, a top frame that shows another page, and no window: turned down, and the handler is not run.
  const other = { isDestroyed: () => false }
  pageLoads(other, PAGE)
  for (const event of [
    { sender: page, senderFrame: { parent: top, url: PAGE } },
    { sender: other, senderFrame: { parent: null, url: PAGE } },
    { sender: page, senderFrame: null },
    { sender: page, senderFrame: undefined },
    { sender: page, senderFrame: { parent: null, url: 'file:///C:/Users/someone/Downloads/evil.html' } },
    { sender: page, senderFrame: { parent: null } }
  ]) {
    assert.throws(() => guarded(event, 1, 2), /page of the app alone/)
  }
  assert.throws(() => fromPageAlone(() => null, () => ran++)({ sender: page, senderFrame: top }), /page of the app alone/)
  assert.throws(() => fromPageAlone(() => undefined, () => ran++)({ sender: page, senderFrame: top }), /page of the app alone/)
  const gone = { isDestroyed: () => true }
  pageLoads(gone, PAGE)
  assert.throws(() => fromPageAlone(() => gone, () => ran++)({ sender: gone, senderFrame: top }), /page of the app alone/)
  assert.equal(ran, 1)
  // The window is looked up when the message comes, not when the handler is made: one that was made anew is the one that counts.
  let now: typeof page | null = null
  const later = fromPageAlone(() => now, () => 'ran')
  assert.throws(() => later({ sender: page, senderFrame: top }), /page of the app alone/)
  now = page
  assert.equal(later({ sender: page, senderFrame: top }), 'ran')
  // What the handler promises is handed on as it is.
  assert.equal(await fromPageAlone(() => page, async () => 'done')({ sender: page, senderFrame: top }), 'done')
})

test("letting a connector write, trying writing again, switching it off, and letting it merge are taken from the top frame of the app's page and from no other sender", async () => {
  const main = (await readFile(path.resolve('src/main/index.ts'), 'utf8')).replace(/\r\n/g, '\n')
  for (const [channel, call] of [
    ['connectors:enableWrite', 'await connectors.enableWrite(id, token)'],
    ['connectors:retryWrite', 'await connectors.retryWrite(id)'],
    ['connectors:disableWrite', 'await connectors.disableWrite(id)'],
    ['connectors:setMerge', 'await connectors.setMerge(id, allowed)']
  ] as const) {
    assert.equal(main.split(`'${channel}'`).length - 1, 1, channel)
    const from = main.indexOf(`  pageIpc.handle('${channel}', fromPageAlone(() => mainWindow?.webContents, async (`)
    assert.ok(from > 0, `${channel} is registered through the check of where it comes from`)
    const handler = main.slice(from, main.indexOf('\n  }))\n', from))
    assert.ok(handler.includes(call), channel)
    // The one place that calls it.
    assert.equal(main.split(call.slice('await '.length, call.indexOf('('))).length - 1, 1, channel)
  }
})
