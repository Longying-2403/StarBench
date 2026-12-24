import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { MemoryApi, MemoryEvent } from '../shared/memory.ts'
import type { OwnFilesApi, OwnFilesState } from '../shared/own-files.ts'
import type { HarnessApi, SessionEvent } from '../shared/types.ts'
import type { UpdateEvent } from '../shared/update.ts'
import type { UsageApi, UsageEvent } from '../shared/usage.ts'
import type { WorktreeApi } from '../shared/worktree.ts'
import type { Settings } from '../shared/types.ts'

const api: HarnessApi = {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  onSettingsRead: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('settings:read', handler)
    return () => ipcRenderer.removeListener('settings:read', handler)
  },
  appInfo: () => ipcRenderer.invoke('app:info'),
  updateState: () => ipcRenderer.invoke('updates:state'),
  checkForUpdate: () => ipcRenderer.invoke('updates:check'),
  setAutoUpdateCheck: (on) => ipcRenderer.invoke('updates:setAuto', on),
  autoCheckForUpdate: () => ipcRenderer.invoke('updates:auto'),
  onUpdateEvent: (listener) => {
    const handler = (_: unknown, event: UpdateEvent): void => listener(event)
    ipcRenderer.on('updates:event', handler)
    return () => ipcRenderer.removeListener('updates:event', handler)
  },
  newsState: () => ipcRenderer.invoke('news:state'),
  newsSeen: (place) => ipcRenderer.invoke('news:seen', place),
  saveProvider: (input) => ipcRenderer.invoke('providers:save', input),
  removeProvider: (id) => ipcRenderer.invoke('providers:remove', id),
  startSignIn: (options) => ipcRenderer.invoke('signin:start', options),
  finishSignIn: () => ipcRenderer.invoke('signin:finish'),
  cancelSignIn: () => ipcRenderer.invoke('signin:cancel'),
  signOut: (providerId) => ipcRenderer.invoke('signin:out', providerId),
  selectModel: (providerId, model, sessionId) => ipcRenderer.invoke('models:select', providerId, model, sessionId),
  resumeModel: (model) => ipcRenderer.invoke('models:resume', model),
  listModels: (providerId) => ipcRenderer.invoke('models:list', providerId),
  setModelPicks: (providerId, picks) => ipcRenderer.invoke('models:setPicks', providerId, picks),
  testProvider: (input, step) => ipcRenderer.invoke('providers:test', input, step),
  endProviderTest: () => ipcRenderer.send('providers:endTest'),
  setReasoningEffort: (effort) => ipcRenderer.invoke('settings:setEffort', effort),
  setFastMode: (on) => ipcRenderer.invoke('settings:setFast', on),
  setWebSearch: (on) => ipcRenderer.invoke('settings:setWebSearch', on),
  setContextWindow: (providerId, model, tokens) => ipcRenderer.invoke('settings:setWindow', providerId, model, tokens),
  setStats: (on) => ipcRenderer.invoke('settings:setStats', on),
  setTheme: (theme) => ipcRenderer.invoke('settings:setTheme', theme),
  setUiLanguage: (language) => ipcRenderer.invoke('settings:setUiLanguage', language),
  setTitles: (on) => ipcRenderer.invoke('settings:setTitles', on),
  setSessionTimes: (on) => ipcRenderer.invoke('settings:setSessionTimes', on),
  setTextLook: (change) => ipcRenderer.invoke('settings:setTextLook', change),
  setEnterKey: (key) => ipcRenderer.invoke('settings:setEnterKey', key),
  setCompaction: (change) => ipcRenderer.invoke('settings:setCompaction', change),
  getModelInfo: () => ipcRenderer.invoke('models:info'),
  builtinPrompt: () => ipcRenderer.invoke('prompt:builtin'),
  setPrompt: (providerId, prompt) => ipcRenderer.invoke('prompt:set', providerId, prompt),
  listPlugins: () => ipcRenderer.invoke('plugins:list'),
  pluginsHeld: () => ipcRenderer.invoke('plugins:held'),
  setPluginEnabled: (id, enabled) => ipcRenderer.invoke('plugins:setEnabled', id, enabled),
  reloadPlugin: (id) => ipcRenderer.invoke('plugins:reload', id),
  onPluginsChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('plugins:changed', handler)
    return () => ipcRenderer.removeListener('plugins:changed', handler)
  },
  oldGit: () => ipcRenderer.invoke('git:old'),
  takeUncaught: () => ipcRenderer.invoke('uncaught:take'),
  onUncaught: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('uncaught:event', handler)
    return () => ipcRenderer.removeListener('uncaught:event', handler)
  },
  callPlugin: (plugin, name, payload) => ipcRenderer.invoke('plugins:call', plugin, name, payload),
  onPluginEvent: (listener) => {
    const handler = (_: unknown, told: { plugin: string; event: string; payload: unknown }): void => listener(told)
    ipcRenderer.on('plugins:event', handler)
    return () => ipcRenderer.removeListener('plugins:event', handler)
  },
  openPluginsFolder: () => ipcRenderer.invoke('plugins:openFolder'),
  listSkills: () => ipcRenderer.invoke('skills:list'),
  openSkillsFolder: () => ipcRenderer.invoke('skills:openFolder'),
  getMcp: () => ipcRenderer.invoke('mcp:get'),
  showMcpFile: () => ipcRenderer.invoke('mcp:showFile'),
  saveMcp: (config) => ipcRenderer.invoke('mcp:save', config),
  reconnectMcp: () => ipcRenderer.invoke('mcp:reconnect'),
  mcpStatus: () => ipcRenderer.invoke('mcp:status'),
  setMcpEnabled: (name, enabled) => ipcRenderer.invoke('mcp:setEnabled', name, enabled),
  saveMcpServer: (was, server) => ipcRenderer.invoke('mcp:saveServer', was, server),
  removeMcpServer: (name) => ipcRenderer.invoke('mcp:removeServer', name),
  reconnectMcpServer: (name) => ipcRenderer.invoke('mcp:reconnectServer', name),
  readPastedMcp: (text) => ipcRenderer.invoke('mcp:readPasted', text),
  addPastedMcp: (text, names) => ipcRenderer.invoke('mcp:addPasted', text, names),
  connectorsState: () => ipcRenderer.invoke('connectors:state'),
  connectConnector: (id, token) => ipcRenderer.invoke('connectors:connect', id, token),
  retryConnector: (id) => ipcRenderer.invoke('connectors:retry', id),
  setConnectorEnabled: (id, enabled) => ipcRenderer.invoke('connectors:setEnabled', id, enabled),
  disconnectConnector: (id) => ipcRenderer.invoke('connectors:disconnect', id),
  enableConnectorWrite: (id, token) => ipcRenderer.invoke('connectors:enableWrite', id, token),
  retryConnectorWrite: (id) => ipcRenderer.invoke('connectors:retryWrite', id),
  disableConnectorWrite: (id) => ipcRenderer.invoke('connectors:disableWrite', id),
  setConnectorMerge: (id, allowed) => ipcRenderer.invoke('connectors:setMerge', id, allowed),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  folderTrust: (folder) => ipcRenderer.invoke('workspace:standing', folder),
  trustFolder: (folder, leads) => ipcRenderer.invoke('workspace:trust', folder, leads),
  listWorkspaces: () => ipcRenderer.invoke('workspace:list'),
  renameWorkspace: (folder, name) => ipcRenderer.invoke('workspace:rename', folder, name),
  archiveWorkspace: (folder) => ipcRenderer.invoke('workspace:archive', folder),
  removeWorkspace: (folder, sessions, opts) => ipcRenderer.invoke('workspace:remove', folder, sessions, opts),
  addWorkspace: (folder) => ipcRenderer.invoke('workspace:add', folder),
  readImage: (workspace, address) => ipcRenderer.invoke('files:image', workspace, address),
  openFile: (workspace, address) => ipcRenderer.invoke('files:open', workspace, address),
  openAttachment: (session, file) => ipcRenderer.invoke('attachments:open', session, file),
  openWeb: (address, answer) => ipcRenderer.invoke('links:open', address, answer),
  forgetSite: (site) => ipcRenderer.invoke('links:forget', site),
  githubRepo: (workspace) => ipcRenderer.invoke('workspace:github', workspace),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  onSessionsChanged: (listener) => {
    const handler = (): void => listener()
    ipcRenderer.on('sessions:changed', handler)
    return () => ipcRenderer.removeListener('sessions:changed', handler)
  },
  searchSessions: (query) => ipcRenderer.invoke('sessions:search', query),
  loadSession: (id) => ipcRenderer.invoke('sessions:load', id),
  deleteSession: (id, opts) => ipcRenderer.invoke('sessions:delete', id, opts),
  renameSession: (id, title) => ipcRenderer.invoke('sessions:rename', id, title),
  setSessionArchived: (id, archived, category) => ipcRenderer.invoke('sessions:archive', id, archived, category ?? null),
  renameArchiveCategory: (from, to) => ipcRenderer.invoke('archive:category', from, to),
  setSessionIcon: (id, icon) => ipcRenderer.invoke('sessions:icon', id, icon),
  moveSession: (id, folder) => ipcRenderer.invoke('sessions:move', id, folder),
  pageConversation: (id) => ipcRenderer.send('page:conversation', id),
  send: (sessionId, workspace, text, skill, extras) => ipcRenderer.invoke('agent:send', sessionId, workspace, text, skill, extras),
  pickAttachments: () => ipcRenderer.invoke('attachments:pick'),
  previewDocument: (request) => ipcRenderer.invoke('documents:preview', request),
  selectDocument: (selection) => ipcRenderer.invoke('documents:select', selection),
  closeDocument: (jobId) => ipcRenderer.invoke('documents:close', jobId),
  releaseDocument: (id) => ipcRenderer.invoke('documents:release', id),
  readAttachments: (files) => ipcRenderer.invoke('attachments:read', files),
  pathOf: (file) => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
  setPermissionMode: (sessionId, mode) => ipcRenderer.invoke('permission:setMode', sessionId, mode),
  compactSession: (sessionId) => ipcRenderer.invoke('sessions:compact', sessionId),
  stop: (sessionId) => ipcRenderer.invoke('agent:stop', sessionId),
  interject: (sessionId, text, extras) => ipcRenderer.invoke('agent:interject', sessionId, text, extras),
  withdraw: (sessionId, id) => ipcRenderer.invoke('agent:withdraw', sessionId, id),
  sayNow: (sessionId) => ipcRenderer.invoke('agent:now', sessionId),
  waiting: (sessionId) => ipcRenderer.invoke('agent:waiting', sessionId),
  respondPermission: (id, decision) => ipcRenderer.invoke('permission:respond', id, decision),
  onEvent: (listener) => {
    const handler = (_: unknown, payload: SessionEvent): void => listener(payload)
    ipcRenderer.on('agent:event', handler)
    return () => ipcRenderer.removeListener('agent:event', handler)
  }
}

contextBridge.exposeInMainWorld('harness', api)

/** The page's way to the memory (main/memory.ts), kept apart from the rest. */
const memory: MemoryApi = {
  state: () => ipcRenderer.invoke('memory:state'),
  list: (workspace) => ipcRenderer.invoke('memory:list', workspace),
  save: (input) => ipcRenderer.invoke('memory:save', input),
  remove: (ref) => ipcRenderer.invoke('memory:remove', ref),
  undo: (changeId) => ipcRenderer.invoke('memory:undo', changeId),
  confirm: (id) => ipcRenderer.invoke('memory:confirm', id),
  setEnabled: (on) => ipcRenderer.invoke('memory:setEnabled', on),
  setBudget: (tokens) => ipcRenderer.invoke('memory:setBudget', tokens),
  setProviderMode: (providerId, mode) => ipcRenderer.invoke('memory:setProviderMode', providerId, mode),
  openFolder: () => ipcRenderer.invoke('memory:openFolder'),
  onEvent: (listener) => {
    const handler = (_: unknown, event: MemoryEvent): void => listener(event)
    ipcRenderer.on('memory:event', handler)
    return () => ipcRenderer.removeListener('memory:event', handler)
  }
}

contextBridge.exposeInMainWorld('memory', memory)

/** The page's way to the record of what was asked of the services, and to DeepSeek's balance (main/usage.ts). */
const usage: UsageApi = {
  summary: (range) => ipcRenderer.invoke('usage:summary', range),
  clear: () => ipcRenderer.invoke('usage:clear'),
  balance: (providerId, fresh) => ipcRenderer.invoke('usage:balance', providerId, fresh),
  setAlert: (providerId, amount) => ipcRenderer.invoke('usage:setAlert', providerId, amount),
  settings: () => ipcRenderer.invoke('usage:settings'),
  setBalance: (on) => ipcRenderer.invoke('usage:setBalance', on),
  onEvent: (listener) => {
    const handler = (_: unknown, event: UsageEvent): void => listener(event)
    ipcRenderer.on('usage:event', handler)
    return () => ipcRenderer.removeListener('usage:event', handler)
  }
}

contextBridge.exposeInMainWorld('usage', usage)

/** The page's way to how it stands with the app's own files (main/own-files.ts). */
const own: OwnFilesApi = {
  state: () => ipcRenderer.invoke('own:state'),
  show: (kept) => ipcRenderer.invoke('own:show', kept),
  openFolder: () => ipcRenderer.invoke('own:folder'),
  onState: (listener) => {
    const handler = (_: unknown, state: OwnFilesState): void => listener(state)
    ipcRenderer.on('own:event', handler)
    return () => ipcRenderer.removeListener('own:event', handler)
  }
}

contextBridge.exposeInMainWorld('own', own)

/** The page's way to the worktrees of repositories (main/worktree-ipc.ts). */
const worktrees: WorktreeApi<Settings> = {
  repo: (folder) => ipcRenderer.invoke('worktrees:repo', folder),
  allow: (folder) => ipcRenderer.invoke('worktrees:allow', folder),
  forget: (folder) => ipcRenderer.invoke('worktrees:forget', folder),
  state: (sessionId) => ipcRenderer.invoke('worktrees:state', sessionId),
  merge: (sessionId, shown, onto) => ipcRenderer.invoke('worktrees:merge', sessionId, shown, onto),
  undo: (sessionId, mergeId) => ipcRenderer.invoke('worktrees:undo', sessionId, mergeId),
  remove: (sessionId, opts) => ipcRenderer.invoke('worktrees:remove', sessionId, opts)
}

contextBridge.exposeInMainWorld('worktrees', worktrees)
