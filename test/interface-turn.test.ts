// A turn started through page IPC, including the separate request which names the conversation.
// Only Electron and the model transport are stand-ins. The record and the HTTP body are the real ones.
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { forInterface } from '../src/main/interface-language.ts'
import { MemoryService } from '../src/main/memory.ts'
import { ChatRegistry } from '../src/main/plugin-chat.ts'
import type { SessionEvent } from '../src/shared/types.ts'
import { UI_LANGUAGES, openedIn } from '../src/shared/ui-language.ts'
import { currentUiLanguage } from '../src/shared/ui-text.ts'
import { tempFolder } from './temp-folders.ts'

test('turn preparation, plugin events, title requests and manual compaction keep the original language from page IPC', { timeout: 30_000 }, async (t) => {
  const profile = await tempFolder('starbench-turn-', t)
  const workspace = path.join(profile, 'work')
  await mkdir(workspace)
  await writeFile(path.join(profile, 'settings.json'), JSON.stringify({
    providers: [{ id: 'one', name: 'Test', kind: 'openai-chat', model: 'test', baseURL: 'http://127.0.0.1/v1' }],
    activeProviderId: 'one', recentWorkspaces: [workspace], trustedFolders: [workspace], uiLanguage: 'en'
  }))

  const page = new EventEmitter()
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const ipcMain = { handle: handlers.set.bind(handlers), on: () => {} }
  const invoke = (channel: string, ...args: unknown[]) => {
    const handler = handlers.get(channel)
    assert.ok(handler, channel)
    return handler({}, ...args)
  }
  const noop = () => {}
  const app = { isPackaged: false, on: noop, setPath: noop, getPath: () => profile, getAppPath: () => profile,
    getVersion: () => '0.1.0', whenReady: () => Promise.resolve(), requestSingleInstanceLock: () => true }
  let opened: { webPreferences: { additionalArguments: string[] } } | undefined
  class BrowserWindow extends EventEmitter {
    constructor(options: typeof opened) {
      super()
      opened = options
    }
    webContents = { on: noop, setWindowOpenHandler: noop, session: { setPermissionRequestHandler: noop, setPermissionCheckHandler: noop },
      send: (channel: string, payload?: SessionEvent) => {
        if (channel === 'agent:event' && payload?.event.type === 'titled') page.emit('titled', payload)
        if (channel === 'agent:event' && payload?.event.type === 'error') page.emit('error', new Error(payload.event.message))
      } }
    loadFile() { page.emit('ready') }
    loadURL() { page.emit('ready') }
  }
  const desktop = { app, BrowserWindow, ipcMain, nativeTheme: { on: noop }, protocol: { registerSchemesAsPrivileged: noop, handle: noop },
    safeStorage: {}, Menu: {}, shell: {}, dialog: {}, net: {} }
  // The Node module loader supplies the same Electron stand-in to the store and the main entry point.
  const hooks = registerHooks({
    resolve: (name, context, next) => name === 'electron' ? { url: 'stand-in:electron', format: 'module', shortCircuit: true } : next(name, context),
    load: (url, context, next) => url === 'stand-in:electron' ? {
      format: 'module', shortCircuit: true, source: 'export const { app, BrowserWindow, ipcMain, nativeTheme, protocol, safeStorage, Menu, shell, dialog, net } = globalThis.interfaceTurnDesktop'
    } : next(url, context)
  })
  Object.assign(globalThis, { interfaceTurnDesktop: desktop })
  t.after(() => { hooks.deregister(); Reflect.deleteProperty(globalThis, 'interfaceTurnDesktop') })

  const titles: string[] = []
  const observed: [string, string][] = []
  const prepare = MemoryService.prototype.forRequest
  t.mock.method(MemoryService.prototype, 'forRequest', function (this: MemoryService, ...args: Parameters<typeof prepare>) {
    observed.push(['prepare', currentUiLanguage()])
    return prepare.apply(this, args)
  })
  const emit = ChatRegistry.prototype.emit
  t.mock.method(ChatRegistry.prototype, 'emit', function (this: ChatRegistry, ...args: Parameters<typeof emit>) {
    const [event] = args
    observed.push([event.type === 'message' ? event.role : event.type, currentUiLanguage()])
    return emit.apply(this, args)
  })
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).endsWith('/chat/completions')) return Response.json({ data: [] })
    const body = String(init?.body)
    const title = JSON.parse(body).messages[0].content.startsWith('You name conversations.')
    observed.push([title ? 'title' : 'answer', currentUiLanguage()])
    if (title) titles.push(body)
    const chunk = { choices: [{ index: 0, delta: { content: title ? 'Window search' : 'The window was found.' }, finish_reason: 'stop' }] }
    return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  })

  const ready = once(page, 'ready', { signal: t.signal })
  await import('../src/main/index.ts')
  await ready
  // The language that was chosen holds before the page has asked for anything, and the page is opened in it.
  assert.equal(forInterface(currentUiLanguage), 'en')
  assert.equal(openedIn(opened?.webPreferences.additionalArguments ?? []), 'en')
  for (const { id } of UI_LANGUAGES) {
    await invoke('settings:setUiLanguage', id)
    assert.equal(forInterface(currentUiLanguage), id)
    observed.length = 0
    const named = once(page, 'titled', { signal: t.signal })
    const sent = await invoke('agent:send', null, workspace, '帮我找一下窗口') as { id: string }
    assert.ok(sent.id)
    const [event] = await named
    assert.equal(event.sessionId, sent.id)
    assert.deepEqual(observed, ['user', 'prepare', 'answer', 'assistant', 'turn-end', 'title'].map(step => [step, 'zh-CN']))
    observed.length = 0
    await invoke('sessions:compact', sent.id)
    assert.deepEqual(observed[0], ['prepare', 'zh-CN'])
  }
  assert.equal(titles.length, 3)
  assert.ok(titles[0].includes('帮我找一下窗口'))
  assert.deepEqual(titles, Array(3).fill(titles[0]))
})
