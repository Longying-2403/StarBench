// First, before anything that could make a request: the connections of Node's own fetch go through undici from npm (G6).
import './net-dispatcher.ts'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, shell } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { policy } from './active-context.ts'
import { compressionFlags } from '../shared/compression-profile.ts'
import { pruneResults, readResult } from './result-store.ts'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type {
  AskFirst,
  CompactionReport,
  ConversationModel,
  FolderTrust,
  LinkOutcome,
  McpServerInput,
  PluginMessage,
  ModelInfo,
  OpenOutcome,
  PermissionDecision,
  ProviderInput,
  ProviderTestResult,
  Sent,
  Session,
  SessionEvent,
  Settings,
  SignInOptions,
  SignInResult,
  WaitingMessage,
  WorkOver,
  WorkspaceRemoval
} from '../shared/types.ts'
import { AT_WORK, UNSENT, unsentWith } from '../shared/own-files.ts'
import { PLUGIN_UI_SCHEME, parsePluginUiUrl, pluginUiType } from '../shared/plugin-ui.ts'
import { againIndex, readAgain, takeBackTo } from '../shared/again.ts'
import { categoryOf, cleanCategoryName } from '../shared/archive-categories.ts'
import { MAX_ATTACHMENTS, readAttachments } from '../shared/attachments.ts'
import type { AttachmentsRead } from '../shared/attachments.ts'
import { knownContextWindow } from '../shared/context-windows.ts'
import { DEFAULT_PERMISSION_MODE, isPermissionMode } from '../shared/permissions.ts'
import type { PermissionMode } from '../shared/permissions.ts'
import { countWrite } from '../shared/changed-lines.ts'
import { addAttemptCost, addCompaction, addStep, addToolTime, addTurn, emptyStats } from '../shared/stats.ts'
import type { StepMeasure } from '../shared/stats.ts'
import { ABOUT } from '../shared/about.ts'
import { buildOf } from '../shared/update.ts'
import { DEFAULT_THEME } from '../shared/theme.ts'
import { openIn } from '../shared/ui-language.ts'
import { webPlace } from '../shared/links.ts'
import { isMemoryCommand, memoryCommandOf } from '../shared/memory.ts'
import type { MemoryCommand } from '../shared/memory.ts'
import { isLocalAddress, isSessionIcon, notReadyText } from '../shared/types.ts'
import { failureOf, withFailure } from '../shared/failures.ts'
import { currentUiLanguage, ui } from '../shared/ui-text.ts'
import { cutAt } from '../shared/well-formed.ts'
import { MODULES_HELD, REFS_UNCOUNTED, REFS_UNCOUNTED_TOO, checkedAgainText, hasUnmerged, isWorktreeName, leftFiles, mergeRecord, missedText, notAllowedText, projectFolder, uncheckedText, unseenText, worktreeFolder, worktreeOfFolder } from '../shared/worktree.ts'
import type { LeftTree, MergeRecord, Merged, TreeUser, Unchecked, WorktreeInfo } from '../shared/worktree.ts'
import { askAside, builtinPrompt, compactConversation, runTurn } from './agent.ts'
import { errorForPage, forInterface, forModel, installInterfaceLanguage, setInterfaceLanguage } from './interface-language.ts'
import { MEMORY_READ_MAX, modelContext, remoteProviderIds } from './memory-history.ts'
import type { RoomOptions, TurnOptions } from './agent.ts'
import { setAppMenu } from './app-menu.ts'
import { attachData, attachFiles } from './attachments.ts'
import { BOX_TAKES_PASTE, FOCUS_BOX, contextMenu } from './context-menu.ts'
import type { MenuPlace } from './context-menu.ts'
import { conversationName } from './conversation-name.ts'
import { SignInError, startAttempt } from './chatgpt/login.ts'
import type { Attempt } from './chatgpt/login.ts'
import { adapterFor } from './providers/index.ts'
import type { Connection } from './providers/index.ts'
import { UNCLEAR, mayRead, trustTold } from './folder-trust.ts'
import type { FolderStanding } from './folder-trust.ts'
import { Git, saidToPerson } from './git.ts'
import { GitWork, beforeQuitting, quitHeld } from './git-work.ts'
import { githubRepoOf } from './github.ts'
import { createKernel } from './kernel.ts'
import type { Kernel } from './kernel.ts'
import { languageOf } from './language.ts'
import { LeftBehind } from './left-behind.ts'
import { McpManager } from './mcp.ts'
import { Connectors } from './connectors.ts'
import { movedNote } from './moves.ts'
import { OwnFiles, registerOwnFilesIpc } from './own-files.ts'
import { ChatRegistry, PLUGIN_NOTE } from './plugin-chat.ts'
import { SessionAccessError } from './session-access-error.ts'
import { oneByOne, saver } from './session-queue.ts'
import { MemoryService, registerMemoryIpc } from './memory.ts'
import { NewsKeeper, registerNewsIpc, usedBefore } from './news.ts'
import type { MemoryTurn } from './memory.ts'
import { UpdateChecker, askReleases, registerUpdateIpc } from './update-check.ts'
import { UsageService, registerUsageIpc } from './usage.ts'
import { fromPageAlone, guardSession, isFromPage, mayFrameNavigate, mayNavigate, pageLoads } from './page-guard.ts'
import { LeftWhileDeleted, SaidEarly, WAITING_MAX, sentAt } from './interjections.ts'
import type { Interjections } from './interjections.ts'
import { PluginChannel } from './plugin-channel.ts'
import { PluginManager } from './plugins.ts'
import { SamplingRegistry, targetOf } from './sampling.ts'
import { addressProblem, problemOf, problemText } from './service-problem.ts'
import { SkillStore, loadSkillTool, selectedSkillPrompt, skillsPrompt } from './skills.ts'
import { keepPictures, sessionText } from './session-files.ts'
import * as store from './store.ts'
import { cleanTitle, titleEffort, titlePrompt, titleRecord } from './title.ts'
import { ToolRegistry, registerBuiltinTools } from './tools.ts'
import { WorkspaceWrites, useWorkspaceWrites } from './workspace-write.ts'
import { tryProvider } from './try-provider.ts'
import { Uncaught, asPlugin, inFull, onUncaught, writeDown } from './uncaught.ts'
import { barless, windowButtons, windowGround } from './window-look.ts'
import { TraceRegistry } from './trace.ts'
import { attachedIn, openAttached, openNamed, readImage } from './workspace-files.ts'
import { registerWorktreeIpc } from './worktree-ipc.ts'
import { worktreePrompt, worktreeTools } from './worktree-tools.ts'
import { treeUser } from './worktree-users.ts'
import type { TreeWorker } from './worktree-users.ts'
import { Worktrees, takenNames } from './worktrees.ts'

// Lets development and tests run against a throwaway profile instead of the real one.
if (process.env.STARBENCH_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.STARBENCH_USER_DATA))
}

// The page loads the interfaces of plugins from an address of the app's own (shared/plugin-ui.ts).
// This has to be said before the app is ready. "standard" gives such an address a place and a
// path, so that one file of an interface can import the one next to it. "secure" lets the page
// load from it although the page may itself be a file. "corsEnabled" is what lets a page ask
// for a script from it at all: to the page it is another place, and without this the browser
// refuses the request before it is made.
protocol.registerSchemesAsPrivileged([
  { scheme: PLUGIN_UI_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])

// Two copies sharing one data folder would overwrite each other's sessions and settings.
// The lock belongs to the data folder, so a copy started with another STARBENCH_USER_DATA still runs.
installInterfaceLanguage()

const isPrimaryInstance = app.requestSingleInstanceLock()

let mainWindow: BrowserWindow | null = null
/** Whether the page is up and tells the person what nobody caught: it asks for that as it comes up (`uncaught:take`). */
let pageTells = false

/** What nobody caught, traced to the plugin it came from (uncaught.ts). */
const uncaught = new Uncaught({
  appDir: app.getAppPath(),
  emit: () => mainWindow?.webContents.send('uncaught:event')
})
// Plugin code runs in this process, and much of what it sets going nobody here calls. What fails
// there must not hold the app still. While nothing here listens for errors, Electron opens a box
// for each, and nothing goes on until somebody closes it. So the page tells the person instead.
// The box is left for an error of the app's own that there is no page to tell of. A promise of
// the app's own that nobody handled is only written down.
onUncaught(process, (err, kind) => {
  const plugin = uncaught.record(err)
  if (plugin !== null) {
    writeDown(`[plugins] ${plugin} failed where nobody caught it:`, err)
  } else if (kind === 'rejection') {
    writeDown('[main] unhandled rejection:', err)
  } else {
    writeDown('[main] uncaught error:', err)
    if (pageTells) uncaught.recordOwn(err)
    else dialog.showErrorBox(forInterface(() => ui('StarBench 出错了')), inFull(err))
  }
})

/** Which of the app's own files cannot be read for now, and which were broken: the page tells the person (own-files.ts). */
const own = new OwnFiles((state) => mainWindow?.webContents.send('own:event', state))
store.tellOfFiles({
  broken: own.of('settings').broken,
  missing: (sessions) => own.missing(sessions),
  listable: () => mainWindow?.webContents.send('sessions:changed'),
  // The settings file was there after all: the page asks for the settings again, instead of those of a first start (D16).
  read: () => mainWindow?.webContents.send('settings:read')
})

/** Per-session "always allow" choices; running turns hold the same sets. */
const alwaysAllowed = new Map<string, Set<string>>()
const tools = new ToolRegistry((key) => {
  for (const grants of alwaysAllowed.values()) grants.delete(key)
})
registerBuiltinTools(tools)
const sampling = new SamplingRegistry()
/**
 * A function that a plugin handed to the app failed as the app called it: what it listens to the
 * conversations with, or watches the exchanges with. The app catches that, so that the others are
 * still called. It is that plugin's failure all the same, and the person is told of it like of
 * any other of its failures (uncaught.ts).
 */
const failedFor = (owner: string, err: unknown): void => {
  // As the plugin's code: what was thrown may name no file of the plugin's, or have no stack at all.
  const plugin = asPlugin(owner, () => uncaught.record(err))
  writeDown(`[plugins] ${plugin ?? owner} failed as the app called what it listens with:`, err)
}
/** Who watches what passes between the app and the models. Nobody, unless a plugin asks to. */
const trace = new TraceRegistry(failedFor)
/** The plugins that listen to the conversations, and the way they write into them (plugin-chat.ts, GitHub issue #3). */
const chat = new ChatRegistry(failedFor)
/** The line between each plugin's code here and its interface in the page. */
const channel = new PluginChannel()
channel.carryWith((plugin, event, payload) => {
  try {
    mainWindow?.webContents.send('plugins:event', { plugin, event, payload })
  } catch (err) {
    // Something that cannot be sent to the page, such as a function: the plugin's mistake, and not a reason to stop.
    console.error(`[plugins] ${plugin} could not tell its interface of "${event}":`, err instanceof Error ? err.message : err)
  }
})
/**
 * The skills that come with the app: beside the app's own files once it is packaged, in the
 * repository's `skills/` folder until then. STARBENCH_BUILTIN_SKILLS names another folder.
 */
const BUILTIN_SKILLS_DIR = process.env.STARBENCH_BUILTIN_SKILLS
  ? path.resolve(process.env.STARBENCH_BUILTIN_SKILLS)
  : path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'skills')
const skills = new SkillStore(path.join(app.getPath('userData'), 'skills'), BUILTIN_SKILLS_DIR)
tools.register(loadSkillTool(skills), 'builtin')
/**
 * The notes the model keeps from one conversation to the next (memory.ts), and the commands that
 * come with them, offered while the memory is on: beside the app's own files once it is packaged,
 * in the repository's `memory-commands/` folder until then.
 */
const memory = new MemoryService({
  dir: path.join(app.getPath('userData'), 'memory'),
  kept: own.of('memory'),
  commandsDir: path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'memory-commands'),
  skills,
  windows: process.platform === 'win32',
  workspaces: () => store.listWorkspaces(),
  emit: (event) => mainWindow?.webContents.send('memory:event', event)
})
/**
 * The look for a newer build (update-check.ts): made when the person asks for it on the About
 * page, and by the app itself once a day where they switched that on. Once packaged it asks
 * GitHub and nobody else; before that, a test may name another address to ask.
 */
const updates = new UpdateChecker({
  file: path.join(app.getPath('userData'), 'updates.json'),
  kept: own.of('updates'),
  version: app.getVersion(),
  revision: ABOUT.revision,
  trial: ABOUT.trial,
  ask: () => askReleases({ agent: `StarBench/${app.getVersion()}`, ...(!app.isPackaged && process.env.STARBENCH_UPDATE_TEST_SERVER ? { url: process.env.STARBENCH_UPDATE_TEST_SERVER } : {}) }),
  emit: (event) => mainWindow?.webContents.send('updates:event', event)
})
/**
 * Which tabs bear a blue dot for a new feature of this build, or of one before it, that the person
 * has not opened yet (news.ts). Whether the app was used in this data folder before is looked at
 * here, as it starts, before anything of this start writes its settings: a first start shows none.
 */
const news = new NewsKeeper({
  file: path.join(app.getPath('userData'), 'news.json'),
  running: buildOf(app.getVersion(), ABOUT.revision),
  usedBefore: usedBefore(app.getPath('userData'))
})
/**
 * What was asked of the model services, counted while the app keeps count, and the balance
 * DeepSeek tells with the key the service is used with (usage.ts): for the usage page of the
 * settings and the row under the message box.
 */
/**
 * What deleted conversations left behind: a file of theirs that could not be deleted as they
 * were, written down to be tried again (left-behind.ts).
 */
const leftBehind = new LeftBehind({
  file: path.join(app.getPath('userData'), 'left-behind.json'),
  exists: (id) => store.hasSessionFile(id),
  drop: [(id) => store.dropSessionPictures(id), (id) => memory.dropSession(id)]
})

const usage = new UsageService({
  file: path.join(app.getPath('userData'), 'usage.json'),
  kept: own.of('usage'),
  providers: async () => (await store.getSettings()).providers,
  keyOf: async (providerId) => {
    const connection = await store.getConnection(providerId)
    return connection ? { baseURL: connection.baseURL, apiKey: connection.apiKey, ...(connection.plan ? { auth: 'chatgpt' as const } : {}) } : null
  },
  emit: (event) => mainWindow?.webContents.send('usage:event', event)
})
/**
 * Git, which the app runs for one thing: the worktrees of a repository (worktrees.ts). Only in a
 * repository the person said it may be run in, and with no hook of the repository's: what is
 * needed for that lies in the folder named here, which is the app's own (git.ts). A folder
 * `git-no-hooks` beside it is of an earlier version, and is not used any more. Where the folder
 * of a repository leads somewhere else by now than where they said yes to it, nothing is done
 * there (folder-trust.ts).
 */
const git = new Git({ noHooksDir: path.join(app.getPath('userData'), 'git'), allowed: (repo) => store.allowsGit(repo) })
/**
 * That work of git while it is under way, with what is written down after it: the record of a
 * merge, and the new chat of a worktree. The app waits for it before it quits, and begins none of
 * it from then on, nor does a conversation begin anything (git-work.ts, and `before-quit` at the
 * end of this file).
 */
const gitWork = new GitWork()
const worktrees = new Worktrees({ git, whereIs: (repo) => store.whereIs(repo), usedBy, work: gitWork })
/** Where the MCP servers are written down. */
const MCP_FILE = path.join(app.getPath('userData'), 'mcp.json')
const mcp = new McpManager({
  configFile: MCP_FILE,
  tools,
  sessionGrants: alwaysAllowed,
  clientInfo: { name: 'starbench', version: app.getVersion() },
  // The tokens in `env` and `headers` are kept on disk the way API keys are.
  secrets: { seal: store.sealSecret, open: store.openSecret },
  unread: (on) => own.setUnread('mcp', on)
})
/**
 * The connectors: the app's own entries to services, each an MCP server whose address the code
 * gives (connectors.ts, shared/connectors.ts). No address is given here: there is none but theirs.
 */
const connectors = new Connectors({
  file: path.join(app.getPath('userData'), 'connectors.json'),
  mcp,
  // A connector's token is kept on disk the way API keys are. Where it cannot be sealed, none is kept.
  secrets: { seal: store.sealSecret, open: store.openSecret },
  kept: own.of('connectors')
})
let kernel: Kernel | null = null
let plugins: PluginManager | null = null
/** Resolves once enabled plugins have been started; plugin IPC waits for it. */
let pluginsReady: Promise<PluginManager> | null = null

/**
 * Started with `--no-plugins` (or STARBENCH_NO_PLUGINS=1): no plugin is loaded this time,
 * neither its code here nor its interface in the page. The way out when a plugin keeps the app
 * from starting or the window from being used, so that it can be switched off in the settings.
 */
const PLUGINS_HELD = process.argv.includes('--no-plugins') || process.env.STARBENCH_NO_PLUGINS === '1'

/**
 * The plugins that come with the app: beside the app's own files once it is packaged, in the
 * repository's `plugins/` folder until then. STARBENCH_BUILTIN_PLUGINS names another folder, for
 * working on such a plugin or testing with a set of one's own.
 */
const BUILTIN_PLUGINS_DIR = process.env.STARBENCH_BUILTIN_PLUGINS
  ? path.resolve(process.env.STARBENCH_BUILTIN_PLUGINS)
  : path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'plugins')

async function startPlugins(): Promise<PluginManager> {
  kernel = await createKernel({
    tools,
    sampling,
    channel,
    trace,
    chat,
    // The manager keeps the configs, and is made after the kernel it runs on. By the time a plugin asks, it is there.
    configs: {
      get: (id) => plugins?.configOf(id) ?? {},
      set: (id, value) => (plugins ? plugins.setConfig(id, value) : Promise.reject(new Error('Plugins are not available yet.')))
    }
  })
  const userData = app.getPath('userData')
  plugins = new PluginManager({
    root: kernel.root,
    tools,
    skills,
    dir: path.join(userData, 'plugins'),
    builtinDir: BUILTIN_PLUGINS_DIR,
    stateFile: path.join(userData, 'plugins.json'),
    kept: own.of('plugins'),
    uncaught,
    changed: () => mainWindow?.webContents.send('plugins:changed'),
    held: PLUGINS_HELD
  })
  await plugins.init()
  return plugins
}

/** The ChatGPT sign-in under way, or the one that ended last. There is one at a time. */
let signIn: { attempt: Attempt; outcome: Promise<SignInResult> } | null = null

async function shutdown(): Promise<void> {
  // Closes the listener a sign-in nobody finished is still holding open.
  signIn?.attempt.cancel()
  // MCP servers are child processes; closing the connections is what stops them.
  await Promise.allSettled([mcp.dispose(), plugins?.dispose()])
  await kernel?.dispose()
}

interface ActiveRun {
  controller: AbortController
  /** The provider the run talks to. */
  provider: string
  /** Permission prompts of this run that are still waiting for the user. */
  pending: Set<string>
  /** What the model may do in the conversation without asking. The person can change it while the run goes on; it is read before every tool call. */
  mode: PermissionMode
  /** What the person sent into the conversation while the run was at work, and the model has not been handed (插话, interjections.ts). */
  said: Interjections
  /**
   * Cuts short the request the turn has under way, so that what waits goes to the model at once
   * (立即发送, `sayNow`). There while such a request is under way; not while a tool runs, a
   * question waits for the person, or the conversation is compacted (`TurnOptions.asking`).
   */
  cut?: () => void
  /** Whether what waits is for the model at work: not once the person has picked another one for the conversation. */
  fits?: () => boolean
}
const activeRuns = new Map<string, ActiveRun>()
const permissionResolvers = new Map<string, (decision: PermissionDecision) => void>()
/**
 * Stops a run, whoever asks for it: the person, a deletion of its session, a sign-out. A question
 * it waits on is answered "no" as well; a run blocked on a permission prompt would otherwise never
 * notice the stop, and its session would stay at work until the app is closed.
 */
function stopRun(run: ActiveRun): void {
  run.controller.abort()
  for (const id of [...run.pending]) permissionResolvers.get(id)?.('deny')
}
/**
 * Whether what waits in a run can go to the model at once (立即发送): a request of the turn is
 * under way that may be cut short, and it goes to the model the words are for.
 */
const canSayNow = (run: ActiveRun): boolean => run.cut !== undefined && run.fits?.() !== false
/**
 * Whether what is said into a run goes only once its turn is over: another model was picked for
 * the conversation than the one at work, and the words are for that one.
 */
const saidLater = (run: ActiveRun): boolean => run.fits?.() === false
/**
 * Tells the page what waits in a conversation at work, as it stands now (`ActiveRun.said`),
 * whether it can go at once, and whether it is for another model by now.
 */
function tellWaiting(id: string, run: ActiveRun): void {
  send({ sessionId: id, event: { type: 'waiting', messages: run.said.shown(), now: canSayNow(run), later: saidLater(run) } })
}
/**
 * 立即发送: what waits goes to the model now. The request the turn has under way is cut short;
 * what had come of the reply is kept as after a stop, and the turn makes the request again with
 * the person's words at the end (`runTurn` in agent.ts). From here on none of them is taken
 * back (`Interjections.go`). False where that cannot be done: nothing waits, no request is
 * under way (a tool runs, a question waits), or the words are for another model by now. They
 * wait on then, as they did.
 */
function sayNow(run: ActiveRun): boolean {
  if (!canSayNow(run) || !run.said.go()) return false
  run.cut?.()
  return true
}
/**
 * The work of a session is over, and the session counts as at work no longer: what the person sent
 * into it meanwhile and the model was never handed is the page's from here on, which is told how
 * the work ended. Where that was by itself, the page sends it as any message is sent, to the model
 * in use then; after a stop or an error it gives it back to the person. Nothing is sent from here:
 * a message of the person's begins a turn by the page alone, where the folder and the model are
 * looked at as for any other.
 */
function tellLeft(id: string, run: ActiveRun, over: WorkOver): void {
  tellOver(id, run.said.drain(), over)
}
/** The sessions that are being deleted (`dropSession`), each with what was left in it meanwhile. */
const dropping = new LeftWhileDeleted()
/**
 * Tells the page what was left in a session, handed to nobody: the page's from here on. Nothing
 * of a conversation that is deleted: it is gone, with what was said into it, and the page is not
 * to hold words, nor show a notice, for a conversation it cannot open. Of one that is being
 * deleted it is kept back, and told only where the conversation stays after all (`dropped`).
 */
function tellOver(id: string, messages: WaitingMessage[], over: WorkOver): void {
  if (messages.length === 0 || store.isDeleted(id) || dropping.keep(id, messages, over)) return
  send({ sessionId: id, event: { type: 'waiting', messages, over } })
}
/** The deleting of a session is through: what was left in it meanwhile is told where the session is still there. */
function dropped(id: string): void {
  const left = dropping.end(id)
  if (left) tellOver(id, left.messages, left.over)
}
/**
 * Sessions in which the server turned out to take no tool definitions, with the provider and
 * model it was. Later messages to that model describe the tools in the instructions at once
 * (`Connection.textTools`), instead of being refused first every time. Kept in memory and by
 * session, so a new chat finds out again: the server may have been set up for tools since.
 */
const textTools = new Map<string, string>()
/**
 * Sessions in which the server turned out not to stream a reply while tools are offered, kept the
 * same way. Later messages ask for whole replies at once, instead of failing first every time.
 */
const wholeReplies = new Map<string, string>()
/**
 * Sessions in which the model turned out to take no pictures, kept the same way. Later messages
 * tell it of the pictures in words at once (`Connection.noImages`), instead of being refused first.
 */
const noImages = new Map<string, string>()
/**
 * Sessions in which the service turned the PDFs down, or a request with them stayed too long for
 * the model, kept the same way. Later messages tell it where the PDFs lie at once (`Connection.noDocuments`).
 */
const noDocuments = new Map<string, string>()
const modelKey = (connection: { provider: string; model: string }): string => `${connection.provider}\n${connection.model}`
/** The connection, with what a session has found out about its server. */
const asLearned = (sessionId: string, connection: Connection): Connection => ({
  ...connection,
  ...(wholeReplies.get(sessionId) === modelKey(connection) ? { wholeReplies: true } : {}),
  ...(textTools.get(sessionId) === modelKey(connection) ? { textTools: true } : {}),
  ...(noImages.get(sessionId) === modelKey(connection) ? { noImages: true } : {}),
  ...(noDocuments.get(sessionId) === modelKey(connection) ? { noDocuments: true } : {})
})

/** The folder the page and its own scripts are in. */
const PAGE_DIR = path.join(import.meta.dirname, '../renderer')
/** The page itself, once packaged: a file. */
const PAGE_FILE = path.join(PAGE_DIR, 'index.html')
/** Set while developing: the page then comes from a local server and not from a file. */
const DEV_PAGE_URL = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL

/**
 * Shows the menu of a right-click in the window (context-menu.ts). Outside a box that takes text,
 * the page is asked first whether its message box can take a paste, for 粘贴到输入框: the menu
 * comes up once it has answered.
 */
async function showContextMenu(place: MenuPlace): Promise<void> {
  const shown = mainWindow
  if (!shown) return
  const contents = shown.webContents
  const inPage = (script: string): Promise<unknown> => contents.executeJavaScript(script).catch(() => false)
  const boxTakesPaste = !place.isEditable && (await inPage(BOX_TAKES_PASTE)) === true
  const page = {
    replaceMisspelling: (word: string) => contents.replaceMisspelling(word),
    // The keyboard is put in the box first, and the paste is then the page's own, as Ctrl+V there:
    // text goes where the cursor is, files and pictures become attachments.
    pasteIntoBox: () => {
      void inPage(FOCUS_BOX).then((focused) => {
        if (focused === true) contents.paste()
      })
    }
  }
  if (!shown.isDestroyed()) Menu.buildFromTemplate(forInterface(() => contextMenu(place, page, boxTakesPaste))).popup({ window: shown })
}

function createWindow(): void {
  const dark = nativeTheme.shouldUseDarkColors
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 760,
    minHeight: 480,
    show: false,
    autoHideMenuBar: true,
    // What the window shows until the page has drawn: the page's own background, in the look that holds.
    backgroundColor: windowGround(dark),
    // On Windows the window has no title bar. The system draws its three buttons over the page's
    // upper right corner, and the page keeps a strip clear for them (`--window-bar` in styles.css).
    ...(barless(process.platform) ? { titleBarStyle: 'hidden' as const, titleBarOverlay: windowButtons(dark) } : {}),
    // A packaged build shows the icon embedded in the executable; in development Electron would show its own.
    icon: app.isPackaged ? undefined : path.join(app.getAppPath(), 'build/icon.png'),
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      additionalArguments: [openIn(forInterface(currentUiLanguage))],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
    pageTells = false
  })
  mainWindow.webContents.on('render-process-gone', () => (pageTells = false))

  // Model output can contain links; open them in the real browser, never in the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event) => {
    // The page goes nowhere; while developing it reloads from the development server (page-guard.ts).
    if (!mayNavigate(event.url, DEV_PAGE_URL)) event.preventDefault()
  })
  // The same where a navigation starts in any frame, the top one or one inside the page, and where
  // a server sends a navigation on to another address: the top frame goes where it may go above,
  // and a frame inside the page goes nowhere at all.
  mainWindow.webContents.on('will-frame-navigate', (event) => {
    if (!mayFrameNavigate(event.url, event.isMainFrame, DEV_PAGE_URL)) event.preventDefault()
  })
  mainWindow.webContents.on('will-redirect', (event) => {
    if (!mayFrameNavigate(event.url, event.isMainFrame, DEV_PAGE_URL)) event.preventDefault()
  })
  // Of what a browser asks permission for, or checks it has, the page gets the clipboard and
  // nothing else; Electron would grant all of it (page-guard.ts). Every other session gets the
  // same as it is made (`session-created` below).
  guardSession(mainWindow.webContents.session)
  // A right-click gets a menu for the text where it was made; Electron shows none by itself (context-menu.ts).
  mainWindow.webContents.on('context-menu', (_event, params) => void showContextMenu(params))

  if (DEV_PAGE_URL) {
    mainWindow.webContents.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 'warning') console.error(`[renderer] ${event.message}`)
    })
    // Which page this window shows is noted right where it is loaded: what only the person can
    // say is taken from the top frame only while it shows that page (page-guard.ts, `isFromPage`).
    pageLoads(mainWindow.webContents, DEV_PAGE_URL)
    void mainWindow.loadURL(DEV_PAGE_URL)
  } else {
    pageLoads(mainWindow.webContents, pathToFileURL(PAGE_FILE).href)
    void mainWindow.loadFile(PAGE_FILE)
  }
}

/**
 * Holds the files the window can load to the folder the page itself is in. Once the app is
 * packaged the page is a file, and to the browser a page that is a file may load any other file
 * as its own: a script anywhere on this computer, or on another one that an address names.
 * Nothing in the app needs that, and with the interfaces of plugins in the page it would be a way
 * past the one door made for them (`servePluginUi`). While developing, the page is not a file and
 * the browser refuses files by itself.
 */
function confinePageFiles(): void {
  if (DEV_PAGE_URL) return
  const notFound = (): Response => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })
  protocol.handle('file', (request) => {
    let asked: string
    try {
      asked = fileURLToPath(request.url)
    } catch {
      return notFound()
    }
    // Told from the names alone, before anything is opened: an address may name a file on another computer.
    const relative = path.relative(PAGE_DIR, asked)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return notFound()
    return net.fetch(request, { bypassCustomProtocolHandlers: true })
  })
}

function send(payload: SessionEvent): void {
  mainWindow?.webContents.send('agent:event', payload)
}

/**
 * Answers the page when it asks for a file of a plugin's interface: with the file, for a plugin
 * that is switched on and a file in its `ui/` folder of a kind an interface is made of, and with
 * "not found" for everything else, whatever the reason. Never kept by the page from one load to
 * the next, so that a changed file is the one that is loaded.
 */
function servePluginUi(): void {
  const notFound = (): Response => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })
  protocol.handle(PLUGIN_UI_SCHEME, async (request) => {
    const asked = request.method === 'GET' ? parsePluginUiUrl(request.url) : null
    const type = asked ? pluginUiType(asked.file) : null
    const full = asked && type ? (plugins?.uiFile(asked.id, asked.file) ?? null) : null
    if (!full || !type) return notFound()
    try {
      const data = await fs.readFile(full)
      return new Response(new Uint8Array(data), {
        // The page is another place than this address, and a script from another place is only run when that place allows it.
        headers: { 'content-type': type, 'access-control-allow-origin': '*', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
      })
    } catch {
      return notFound()
    }
  })
}

/**
 * A session that is in memory to be changed, by a turn or by a compaction, as that work has it.
 * While it lasts, what is saved of the session is saved from there, and a change made to the
 * file would be undone by the next save. So what else changes the session meanwhile changes it
 * here, and has it saved from here.
 */
const liveSessions = new Map<string, { session: Session; checkpoint(): void; /** Resolves once what was last checkpointed is in the file. */ saved(): Promise<void> }>()
/** Sessions on their way into memory: a message for one has arrived, and its turn has not begun yet. */
const opening = new Set<string>()
/** New chats whose worktree is being made, or was made, for as long as they are in no file that tells of it. */
const beginning = new Set<TreeWorker>()
/**
 * A conversation that works in a worktree, or is about to, other than those that are being deleted
 * (worktree-users.ts). The ones that may be in no file yet are taken first. Of a chat that begins
 * after that, the worktree is made once this one is gone, or not at all, as there is one by its name.
 */
async function usedBy(info: WorktreeInfo, leaving: readonly string[]): Promise<TreeUser | null> {
  const unsaved: TreeWorker[] = [...beginning]
  for (const { session } of liveSessions.values()) if (!store.isDeleted(session.id)) unsaved.push(session)
  const { sessions, unread } = await store.everySession()
  return treeUser(info, leaving, { workers: [...unsaved, ...sessions], unread, pathsOf: store.pathsOf, windows: process.platform === 'win32' })
}
/** A name the model wrote for a session just then: handed to the session as it comes into memory. */
const pendingTitles = new Map<string, { from: string; to: string }>()
/**
 * A permission mode the person chose for a session on its way into memory. The work that is
 * about to begin was handed the mode the page had a moment before, and takes this one up instead.
 */
const pendingModes = new Map<string, PermissionMode>()
/** Takes up a mode chosen for the session while its work was on its way (`pendingModes`). */
function takeMode(id: string, run: ActiveRun): void {
  const chosen = pendingModes.get(id)
  pendingModes.delete(id)
  if (chosen) run.mode = chosen
}
/** Sessions that were stopped while their work was on its way: it ends as it begins. */
const pendingStops = new Set<string>()
/**
 * Stops the work of a session. Its turn may not have begun yet: first its folder is looked at,
 * which can take a while on another computer.
 */
function stopSession(id: string): void {
  const run = activeRuns.get(id)
  if (run) stopRun(run)
  else if (opening.has(id)) pendingStops.add(id)
}
/** Stops a run whose session was stopped while it was on its way (`pendingStops`). */
function takeStop(id: string, run: ActiveRun): void {
  if (pendingStops.delete(id)) stopRun(run)
}
/**
 * What the person sent into a session whose work is on its way (插话): its turn was asked for and
 * has not begun (`opening`). It waits here and is the run's as that begins; where no work begins
 * after all, it is the page's, held for the person (`leftEarly`).
 */
const earlySaid = new SaidEarly()
/**
 * The session is on its way to its work no longer. What was sent into it meanwhile and no run
 * took up was handed to nobody: it is the page's from here on, which holds it for the person.
 * Never as after an end by itself: nothing of it goes without their word.
 */
function leftEarly(id: string, over: Exclude<WorkOver, 'done'>): void {
  tellOver(id, earlySaid.left(id), over)
}
/**
 * Tells the page what waits in a session: with its run, or, on its way to its work, for the run
 * to come (`earlySaid`). Nothing can go at once before a run is there.
 */
function tellSaid(id: string): void {
  const run = activeRuns.get(id)
  if (run) return tellWaiting(id, run)
  const early = earlySaid.peek(id)
  if (early) send({ sessionId: id, event: { type: 'waiting', messages: early.shown(), now: false, later: false } })
}
/**
 * Saves the mode of a session whose work is over, where the person changed it after the work last
 * saved the session: after what that work saved, so that it is not undone by it.
 */
function keepMode(id: string, run: ActiveRun, saved: PermissionMode | undefined, after: Promise<unknown>): void {
  if (run.mode === (saved ?? DEFAULT_PERMISSION_MODE)) return
  void after
    .then(() => store.updateSession(id, { permissionMode: run.mode }))
    .catch((err: unknown) => console.error('[store] could not keep the permission mode:', err instanceof Error ? err.message : err))
}

/**
 * Changes to a session that is on its way into memory, made by something other than the work
 * that is about to begin: the record of a merge the person asked for just then. Each is made to
 * the session once it is there (`takeChanges`), where that work saves it from.
 */
const pendingChanges = new Map<string, ((session: Session) => void)[]>()
/** Makes the changes that waited for a session to come into memory. Says whether there were any. */
function takeChanges(session: Session): boolean {
  const waiting = pendingChanges.get(session.id) ?? []
  pendingChanges.delete(session.id)
  for (const change of waiting) change(session)
  return waiting.length > 0
}
/** For a session that did not come into memory after all: what waited for it is made to its file. */
function settleChanges(id: string): void {
  const waiting = pendingChanges.get(id) ?? []
  pendingChanges.delete(id)
  if (waiting.length === 0) return
  store
    .changeSession(id, (session) => waiting.forEach((change) => change(session)))
    .catch((err: unknown) => console.error('[store] could not keep a change to a session:', err instanceof Error ? err.message : err))
}

/**
 * Changes the merges a session keeps of its worktree (`Session.merges`), wherever the session is
 * just then: in memory, being worked on; on its way there; or in its file.
 */
async function changeMerges(id: string, change: (merges: MergeRecord[]) => MergeRecord[]): Promise<void> {
  const apply = (session: Session): void => {
    const merges = change(session.merges ?? [])
    if (merges.length > 0) session.merges = merges
    else delete session.merges
  }
  const live = liveSessions.get(id)
  if (live) {
    apply(live.session)
    live.checkpoint()
    await live.saved()
  } else if (opening.has(id)) {
    pendingChanges.set(id, [...(pendingChanges.get(id) ?? []), apply])
  } else {
    await store.changeSession(id, apply)
  }
}

/**
 * Keeps the model the person picked in a saved conversation as the one it goes on with
 * (`Session.model`, GitHub issue #2), wherever the session is just then: in memory, being worked
 * on, where it is saved from; on its way there; or in its file.
 */
async function keepModel(id: string, chosen: ConversationModel): Promise<void> {
  const apply = (session: Session): void => {
    session.model = chosen
  }
  const live = liveSessions.get(id)
  if (live) {
    apply(live.session)
    // Words sent into a turn at work are for the model it talks to (插话): whether they still
    // reach it has changed with the pick. The page hears of it whether or not any wait: it offers
    // 立即发送 only while they can go at once, and the message box says where one sent now goes.
    const run = activeRuns.get(id)
    if (run) tellWaiting(id, run)
    live.checkpoint()
    await live.saved()
  } else if (opening.has(id)) {
    pendingChanges.set(id, [...(pendingChanges.get(id) ?? []), apply])
  } else {
    await store.changeSession(id, apply)
  }
}

/** The saved conversation open on the page, as the page last said (`page:conversation`): where a plugin's message goes that names none. */
let pageConversation: string | null = null

/**
 * What plugins wrote into a conversation while it was at work (plugin-chat.ts): kept here until its
 * turn, or its compaction, is over, and then written in after what that work saved
 * (`writeWaitingPluginMessages`). Put in during a turn, a message could stand between a tool call
 * and its result, which breaks the next request.
 */
const pendingPluginMessages = new Map<string, PluginMessage[]>()

/** Takes what plugins wrote into a conversation while it was at work (`pendingPluginMessages`), to be written in now. */
function takeWaitingPluginMessages(id: string): PluginMessage[] {
  const waiting = pendingPluginMessages.get(id) ?? []
  pendingPluginMessages.delete(id)
  return waiting
}

/** Tells the page, and the plugins that listen, of messages plugins wrote into a conversation, once they are kept. */
function toldOfPluginMessages(id: string, messages: readonly PluginMessage[]): void {
  for (const message of messages) {
    send({ sessionId: id, event: { type: 'plugin_message', message } })
    forModel(() => chat.emit({ type: 'message', conversation: id, role: 'plugin', text: message.content, at: message.at, author: { plugin: message.plugin, name: message.name } }))
  }
}

/**
 * Puts messages plugins wrote into a conversation: into its file where it is not at work, which
 * comes after what its last work saved (session-queue.ts); where it is at work, or on its way to
 * be, into `pendingPluginMessages`, to go in once that work is over. Says which.
 */
async function putPluginMessages(id: string, messages: PluginMessage[]): Promise<'written' | 'queued'> {
  if (activeRuns.has(id) || opening.has(id)) {
    pendingPluginMessages.set(id, [...(pendingPluginMessages.get(id) ?? []), ...messages])
    return 'queued'
  }
  await store
    .changeSession(id, (session) => {
      session.messages.push(...messages)
      // Something was said in it: the list has it among the latest.
      session.updatedAt = Date.now()
    })
    .catch((err: unknown) => {
      if (err instanceof SessionAccessError && err.kind !== 'held') throw new Error('There is no conversation of this id: it may have been deleted.')
      if (err instanceof SessionAccessError && err.kind === 'held') throw new Error('The conversation is there, but its file cannot be opened right now: another program may be holding it. Nothing was written. Try again later.')
      throw err
    })
  toldOfPluginMessages(id, messages)
  return 'written'
}

/** Writes into its file what plugins wrote into a conversation while work was on its way to it that then did not begin. */
function writeWaitingPluginMessages(id: string): void {
  const waiting = takeWaitingPluginMessages(id)
  if (waiting.length === 0) return
  putPluginMessages(id, waiting).catch((err: unknown) => console.error('[chat] what plugins wrote was not kept:', err instanceof Error ? err.message : err))
}

/** The note of the plugins' messages for the instructions of a conversation that has some (plugin-chat.ts). */
const pluginNoteOf = (session: Session): string | undefined => (session.messages.some((message) => message.role === 'plugin') ? PLUGIN_NOTE : undefined)

// Where plugins write (plugin-chat.ts): into the file of a conversation that is not at work, or after the work it is in.
chat.connect({
  current: () => pageConversation,
  write: (id, message) => putPluginMessages(id, [message])
})

/** How many messages of the person a conversation holds: the turn a merge is shown at the end of. */
const turnsOf = (session: Pick<Session, 'messages'>): number => session.messages.filter((message) => message.role === 'user').length

/** Writes a merge of a worktree's work down with its conversation, and tells the page: it shows the merge, and offers to take it back. */
async function recordMerge(id: string, done: Merged): Promise<void> {
  const where = (session: Session): { turn: number; name: string } => ({ turn: turnsOf(session), name: session.worktree?.name ?? '' })
  const live = liveSessions.get(id)
  const { turn, name } = (live ? where(live.session) : await store.peekSession(id, where)) ?? { turn: 0, name: '' }
  const record = mergeRecord(done, randomUUID(), Date.now(), turn)
  await changeMerges(id, (merges) => [...merges, record])
  send({ sessionId: id, event: { type: 'merged', record, name } })
}

/** Writes down that a merge was taken back, and tells the page. */
async function recordUndo(id: string, mergeId: string): Promise<void> {
  const at = Date.now()
  await changeMerges(id, (merges) => merges.map((merge) => (merge.id === mergeId ? { ...merge, undone: at } : merge)))
  send({ sessionId: id, event: { type: 'merge_undone', id: mergeId, at } })
}

/**
 * What a turn in a conversation that works in a worktree has on top of the rest: the lines of
 * its instructions that say where it is, and the worktree's tools (worktree-tools.ts). Nothing
 * for any other conversation.
 */
function worktreeParts(session: Pick<Session, 'id' | 'worktree'>, base: TurnOptions['tools']): { prompt?: string; tools: TurnOptions['tools'] } {
  const info = session.worktree
  if (!info) return { tools: base }
  return { prompt: worktreePrompt(info), tools: worktreeTools(base, { info, worktrees, work: gitWork, merged: (done) => recordMerge(session.id, done) }) }
}

/** The folder a message is answered in, as it was looked at before its turn. */
interface AnswerFolder {
  /** The folder whose yes counts. For a conversation in a worktree, that is the repository. */
  asked: string
  /** How it stands with that one. */
  how: FolderStanding
  /**
   * Where the folder of the conversation is to lead, for the whole of the turn (`HeldFolder` in
   * tools.ts): a yes to another place that is given meanwhile counts from the next turn.
   */
  place: string | null
}

/**
 * Whether a folder is one a model may read: one the person said so of, or a worktree the app
 * made of such a repository, which is asked about no second time. And it leads where it did when
 * they said so (folder-trust.ts).
 */
async function readable(folder: string): Promise<boolean> {
  return mayRead((await store.standingFor(folder)).standing)
}

/**
 * Gives a session the name the model wrote for it, where it still goes by `from`, the first
 * words of the person: a name they gave it in the meantime is theirs to keep. The page is told
 * once the name holds.
 */
async function applyTitle(id: string, from: string, to: string): Promise<void> {
  const live = liveSessions.get(id)
  if (live) {
    if (live.session.title !== from) return
    live.session.title = to
    live.checkpoint()
    // The page asks for the list as soon as it is told, and the list is read from the files: so first the file.
    await live.saved()
  } else if (opening.has(id)) {
    // Said to the page when the session takes the name up (`takeTitle`).
    pendingTitles.set(id, { from, to })
    return
  } else if (!(await store.retitleSession(id, from, to))) {
    return
  }
  send({ sessionId: id, event: { type: 'titled', title: to } })
}

/** Takes up a name that was written for a session while it was on its way into memory. Says whether there was one to take. */
function takeTitle(session: Session): boolean {
  const waiting = pendingTitles.get(session.id)
  pendingTitles.delete(session.id)
  if (!waiting || session.title !== waiting.from) return false
  session.title = waiting.to
  return true
}

/** How long the model is given to write the name of a conversation, in milliseconds. Nobody waits for it; past this it is let be. */
const TITLE_WAIT_MS = 45_000

async function knownRemoteProviders(): Promise<Set<string>> {
  return remoteProviderIds((await store.getSettings()).providers)
}

/**
 * Has the model in use write a name for a conversation whose first turn is over (title.ts), and
 * gives the conversation that name. One small request by itself: it is no part of the
 * conversation, offers the model no tools, and is not counted among what the conversation cost.
 * Whatever goes wrong with it, the conversation keeps the name it has, and the person is told nothing.
 */
async function nameConversation(session: Session, connection: Connection): Promise<void> {
  const from = session.title
  try {
    if (!(await store.namesConversations())) return
    // A turn that ended without an answer, stopped or failed, names nothing: the service may not be there to ask.
    await memory.init()
    const context = modelContext(session.messages, connection.baseURL, memory.historySetting(connection.provider), await knownRemoteProviders(), await memory.tightened())
    if (!context.some((message) => message.role === 'assistant')) return
    const record = titleRecord(context)
    if (!record) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TITLE_WAIT_MS)
    try {
      const written = await askAside({
        connection: { ...connection, reasoningEffort: titleEffort(connection) },
        system: titlePrompt(languageOf(context)),
        text: record,
        signal: controller.signal,
        // What it cost is counted with the rest, while the app keeps count.
        measured: (await store.countsStats()) ? (measure) => usage.record(measure, connection.providerName) : undefined,
        trace: {
          get active() {
            return trace.active
          },
          record: (exchange) => trace.emit(exchange, session.id)
        }
      })
      // What had arrived of a reply that was given up on is no title.
      if (controller.signal.aborted) return
      const title = cleanTitle(written)
      if (title && title !== from) await applyTitle(session.id, from, title)
    } finally {
      clearTimeout(timer)
    }
  } catch (err) {
    console.error('[title] no name was written for a conversation:', err instanceof Error ? err.message : err)
  }
}

function registerIpc(): void {
  const pageIpc: Pick<typeof ipcMain, 'handle'> = {
    handle: (channel, listener) => ipcMain.handle(channel, async (event, ...args) => {
      try {
        return await forInterface(() => listener(event, ...args))
      } catch (error) {
        throw errorForPage(error)
      }
    })
  }
  pageIpc.handle('settings:get', async () => {
    const settings = await store.getSettings()
    setInterfaceLanguage(settings.uiLanguage)
    // Where they could not be read before the window was there, the look that was chosen is known only now.
    if (nativeTheme.themeSource !== settings.theme) nativeTheme.themeSource = settings.theme
    return settings
  })
  // For the About page: the version of the app that is running.
  ipcMain.handle('app:info', () => ({ version: app.getVersion() }))
  pageIpc.handle('settings:setEffort', (_e, effort: unknown) => store.setReasoningEffort(effort))
  pageIpc.handle('settings:setFast', (_e, on: unknown) => store.setFastMode(on))
  pageIpc.handle('settings:setWebSearch', (_e, on: unknown) => store.setWebSearch(on))
  pageIpc.handle('settings:setWindow', (_e, providerId: unknown, model: unknown, tokens: unknown) => store.setContextWindow(providerId, model, tokens))
  pageIpc.handle('settings:setStats', (_e, on: unknown) => store.setStats(on))
  pageIpc.handle('settings:setUiLanguage', async (_e, language: unknown) => {
    const saved = await store.setUiLanguage(language)
    setInterfaceLanguage(saved.uiLanguage)
    return saved
  })
  pageIpc.handle('settings:setTheme', async (_e, theme: unknown) => {
    const settings = await store.setTheme(theme)
    // The page, and whatever is drawn in it, goes by what the window says the look is.
    nativeTheme.themeSource = settings.theme
    return settings
  })
  pageIpc.handle('settings:setTitles', (_e, on: unknown) => store.setTitles(on))
  pageIpc.handle('settings:setSessionTimes', (_e, on: unknown) => store.setSessionTimes(on))
  pageIpc.handle('settings:setTextLook', (_e, change: unknown) => store.setTextLook(change))
  pageIpc.handle('settings:setEnterKey', (_e, key: unknown) => store.setEnterKey(key))
  pageIpc.handle('settings:setCompaction', (_e, change: unknown) => store.setCompaction(change))
  ipcMain.handle('prompt:builtin', () => builtinPrompt())
  pageIpc.handle('prompt:set', (_e, providerId: string, prompt: unknown) => store.setPrompt(providerId, prompt))
  pageIpc.handle('providers:save', (_e, input: ProviderInput) => store.saveProvider(input))
  pageIpc.handle('providers:remove', (_e, id: string) => store.removeProvider(id))
  pageIpc.handle('models:select', async (_e, providerId: string, model: string, sessionId?: unknown): Promise<Settings> => {
    const saved = await store.selectModel(providerId, model)
    // Picked in a saved conversation: it goes on with that model when it is opened again. The pick
    // itself counts whatever comes of this: the conversation may have been deleted just then.
    if (typeof sessionId === 'string' && sessionId) {
      await keepModel(sessionId, { provider: providerId, model: saved.model }).catch((err: unknown) =>
        console.error('[store] the conversation does not keep the model:', err instanceof Error ? err.message : err)
      )
    }
    return saved
  })
  pageIpc.handle('models:resume', (_e, model: unknown) => store.resumeModel(model))

  pageIpc.handle('models:list', async (_e, providerId: string) => {
    const connection = await store.getConnection(providerId)
    if (!connection) throw new Error(ui('This provider has no API key or sign-in yet.'))
    return adapterFor(connection.kind)
      .listModels(connection)
      .catch((err: unknown) => {
        throw new Error(problemText(problemOf(err, connection, 'list')))
      })
  })
  pageIpc.handle('models:setPicks', (_e, providerId: string, picks: unknown) => store.setModelPicks(providerId, picks))

  // A provider is tried out as its form has it, unsaved (try-provider.ts). What may be sent where
  // is settled as it is for saving. There is one form, and so one test at a time.
  /** Ends the step that is being taken. */
  let trying: AbortController | undefined
  pageIpc.handle('providers:test', async (_e, input: ProviderInput, step: unknown): Promise<ProviderTestResult> => {
    trying?.abort()
    const { signal } = (trying = new AbortController())
    const connection = await store.trialConnection(input)
    if (!connection) return { problem: { reason: addressProblem(input.baseURL) ?? ui('还没有填写 API Key') } }
    if (step !== 'model') return tryProvider(connection, 'list', { signal })
    if (!connection.model) throw new Error(ui('No model was named.'))
    const measured = (await store.countsStats()) ? (measure: StepMeasure) => usage.record(measure, connection.providerName) : undefined
    return tryProvider(connection, 'model', { signal, measured })
  })
  ipcMain.on('providers:endTest', () => trying?.abort())

  /** A freshly signed-in account has no model chosen; the first one its plan lists is a sensible start. */
  const chooseFirstModel = async (providerId: string): Promise<Settings | null> => {
    const connection = await store.getConnection(providerId)
    if (!connection || connection.model) return null
    const [first] = await adapterFor(connection.kind).listModels(connection)
    return first ? store.setProviderModel(providerId, first.id) : null
  }

  pageIpc.handle('signin:start', async (_e, raw: unknown) => {
    const options: SignInOptions = typeof raw === 'object' && raw !== null ? raw : {}
    const providerId = typeof options.providerId === 'string' ? options.providerId : undefined
    const stored = providerId ? await store.signInOf(providerId) : null
    if (stored?.tokens && options.otherAccount === true) throw new Error(ui('Sign out before signing in with another account.'))
    // Signing in to the same account again continues its registration; anything else starts a new one.
    const known = stored && options.otherAccount !== true ? stored : undefined
    signIn?.attempt.cancel()
    const attempt = await startAttempt({
      service: store.signInService,
      hostId: await store.signInHostId(),
      ...(known ? { known, consent: options.consent === true } : {}),
      // With a stand-in service there is nobody to sign in; whoever runs the test opens the address.
      openBrowser: (url) => (store.signInIsTest ? undefined : shell.openExternal(url))
    })
    const outcome = attempt.result
      .then(async (record): Promise<SignInResult> => {
        const saved = await store.saveSignIn(providerId, record)
        const withModel = await chooseFirstModel(saved.providerId).catch((err) => {
          console.error('[sign-in] could not list the models of the account:', err instanceof Error ? err.message : err)
          return null
        })
        // The person is in the browser at this point; the app comes back to them.
        if (mainWindow?.isMinimized()) mainWindow.restore()
        mainWindow?.show()
        mainWindow?.focus()
        return { ok: true, settings: withModel ?? saved.settings, providerId: saved.providerId, welcome: saved.welcome, ...(saved.already ? { already: true as const } : {}) }
      })
      .catch(
        (err): SignInResult => ({
          ok: false,
          reason: err instanceof SignInError ? err.reason : 'failed',
          detail: err instanceof Error ? err.message : String(err)
        })
      )
    signIn = { attempt, outcome }
    return { url: attempt.url }
  })
  pageIpc.handle(
    'signin:finish',
    (): Promise<SignInResult> | SignInResult => signIn?.outcome ?? { ok: false, reason: 'failed', detail: 'No sign-in is under way.' }
  )
  pageIpc.handle('signin:cancel', () => signIn?.attempt.cancel())
  pageIpc.handle('signin:out', async (_e, providerId: string) => {
    // Requests stop first, then the tokens they were using are given up.
    for (const run of activeRuns.values()) if (run.provider === providerId) stopRun(run)
    return store.signOut(providerId)
  })

  // Asked again whenever the settings change; the answer is kept so that costs one request per model.
  // A failure is kept for a minute only, so a service that was unreachable at startup gets another try.
  let modelInfo: { key: string; at: number; value: Promise<ModelInfo | null> } | null = null
  /** What the service says of the model of the connection in use. */
  const toldOf = async (connection: Connection): Promise<ModelInfo | null> => {
    // The key is part of it so that correcting a wrong key asks again at once.
    const key = `${connection.provider}\n${connection.baseURL}\n${connection.model}\n${connection.apiKey}`
    const cached = modelInfo?.key === key ? modelInfo : null
    if (!cached || ((await cached.value) === null && Date.now() - cached.at >= 60_000)) {
      const value = adapterFor(connection.kind)
        .modelInfo(connection)
        .catch((err) => {
          console.error('[models] could not ask the service about the model:', err instanceof Error ? err.message : err)
          return null
        })
      modelInfo = { key, at: Date.now(), value }
    }
    return modelInfo!.value
  }
  /**
   * How much the context of the model in use holds, and who says so. What the person typed in
   * counts before what the service says, and that before what the app knows of well-known
   * models. Read anew each time: the person may have typed it in since.
   */
  const roomOf = async (connection: Connection, told: ModelInfo | null): Promise<Pick<ModelInfo, 'contextWindow' | 'contextSource'> | null> => {
    const typed = await store.typedContextWindow()
    const known = knownContextWindow(connection.model)
    return typed
      ? { contextWindow: typed, contextSource: 'manual' }
      : told?.contextWindow
        ? { contextWindow: told.contextWindow, contextSource: 'service' }
        : known
          ? { contextWindow: known, contextSource: 'known' }
          : null
  }
  pageIpc.handle('models:info', async () => {
    const connection = await store.getConnection().catch(() => null)
    if (!connection || !connection.model) return null
    const told = await toldOf(connection)
    const room = await roomOf(connection, told)
    return room ? { ...told, ...room } : told
  })

  /**
   * What a turn is told about keeping a conversation within the context of its model: how much
   * that holds, what the person set about compacting, and how far the app's guesses were off the
   * last time the service counted. The service has been asked about the model by the time a
   * message is sent, as a rule; where it has not answered yet, the message is not held up for it.
   */
  const activeFor = (session: Session, connection: Connection, settings: Settings['compaction']) =>
    policy(
      compressionFlags(settings, process.env.STARBENCH_CONTEXT),
      app.getPath('userData'),
      session.id,
      JSON.stringify([
        session.workspace,
        session.moves?.length,
        connection.provider,
        connection.kind,
        connection.model,
        connection.baseURL
      ]),
      process.env.STARBENCH_CONTEXT_TARGET === connection.provider + '/' + connection.model
        ? {
            hit: Number(process.env.STARBENCH_CONTEXT_HIT_RATE || NaN),
            miss: Number(process.env.STARBENCH_CONTEXT_MISS_RATE || NaN),
            output: Number(process.env.STARBENCH_CONTEXT_OUTPUT_RATE || NaN)
          }
        : undefined
    )
  const roomFor = async (session: Session, connection: Connection): Promise<RoomOptions> => {
    const told = await Promise.race([toldOf(connection), new Promise<null>((resolve) => setTimeout(resolve, 1500, null))])
    const window = (await roomOf(connection, told))?.contextWindow
    const context = session.stats?.context
    const settings = await store.compactionSettings()
    const trial = activeFor(session, connection, settings)?.budget
    const fit = !trial && context && context.provider === connection.provider && context.model === connection.model ? context.fit : undefined
    const limits =
      trial && process.env.STARBENCH_CONTEXT_TARGET === connection.provider + '/' + connection.model
        ? {
            input: Number(process.env.STARBENCH_CONTEXT_INPUT),
            reserve: Number(process.env.STARBENCH_CONTEXT_RESERVE),
            tier: process.env.STARBENCH_CONTEXT_TIER ? Number(process.env.STARBENCH_CONTEXT_TIER) : undefined,
            buffer: Number(process.env.STARBENCH_CONTEXT_BUFFER ?? 10000)
          }
        : undefined
    return { settings, ...(limits ? { limits } : {}), ...(window ? { window } : {}), ...(fit ? { fit } : {}) }
  }

  /** The conversation and the model a turn is for, as the memory needs to know them (memory.ts). */
  /** `command`: the memory's own command the person picked for the message, if any; it says what the model may do to the notes. */
  const memoryTurnOf = (session: Session, connection: Connection, room: RoomOptions, command?: MemoryCommand): MemoryTurn => ({
    session: session.id,
    // The notes of a workspace are those of the repository, also for a conversation in a worktree of it.
    workspace: projectFolder(session),
    provider: { id: connection.provider, ...(connection.providerName ? { name: connection.providerName } : {}), local: isLocalAddress(connection.baseURL) },
    model: connection.model,
    ...(room.window ? { window: room.window } : {}),
    ...(command ? { command } : {})
  })

  pageIpc.handle('workspace:pick', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled || !result.filePaths[0]) return null
    // Not remembered yet: a folder the app has not been in before is asked about first, and a no leaves no trace of it.
    return result.filePaths[0]
  })
  // Whether a folder is to be asked about: before a model reads it for the first time, and again
  // where it leads somewhere else by now. What is no whole path is asked about as it is.
  pageIpc.handle('workspace:standing', async (_e, folder: unknown): Promise<FolderTrust> => {
    const dir = typeof folder === 'string' ? folder.trim() : ''
    return dir && path.isAbsolute(dir) ? trustTold(await store.standing(dir)) : { kind: 'ask' }
  })
  // The person's yes to that question, to where they were shown that the folder leads. It also
  // remembers the folder. Where it led somewhere else before, what they allowed for the rest of a
  // conversation there was for that place, and is asked about again.
  pageIpc.handle('workspace:trust', async (_e, folder: unknown, shown: unknown): Promise<Settings> => {
    const { settings, moved } = await store.trustFolder(folder, shown)
    if (moved) for (const { id } of await store.sessionsIn(String(folder))) alwaysAllowed.get(id)?.clear()
    return settings
  })
  pageIpc.handle('workspace:list', () => store.listWorkspaces())

  // Files to put with a message: picked in the system dialog, or dropped on the message box or
  // pasted into it. Either way they are read and judged here (attachments.ts).
  ipcMain.handle('attachments:pick', async (): Promise<AttachmentsRead> => {
    if (!mainWindow) return { files: [], problems: [] }
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openFile', 'multiSelections'] })
    if (result.canceled) return { files: [], problems: [] }
    return attachFiles(result.filePaths)
  })
  ipcMain.handle('attachments:read', (_e, files: unknown): AttachmentsRead => {
    const given = Array.isArray(files) ? files : []
    return attachData(
      given.flatMap((file: unknown) => {
        // How large it is and where it lies are the page's word: attachData takes them only as far as they can be true.
        const { name, data, size, path: where } = typeof file === 'object' && file !== null ? (file as { name?: unknown; data?: unknown; size?: unknown; path?: unknown }) : {}
        return data instanceof ArrayBuffer || ArrayBuffer.isView(data)
          ? [{ name: String(name ?? ''), data: data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), size, path: where }]
          : []
      })
    )
  })

  // The files an answer points to. What is read or opened lies in the folder of the conversation,
  // as long as that leads where it is to. Pictures are read by themselves as a conversation is
  // opened, also an archived one whose folder the person took their yes back for.
  ipcMain.handle('files:image', async (_e, workspace: unknown, address: unknown) => {
    const folder = String(workspace ?? '')
    return readImage(folder, String(address ?? ''), await store.placeFor(folder))
  })
  ipcMain.handle('files:open', async (_e, workspace: unknown, address: unknown): Promise<OpenOutcome> => {
    const folder = String(workspace ?? '')
    return openNamed(shell, folder, String(address ?? ''), await store.placeFor(folder))
  })
  // A file the person put with a message of theirs, pressed in the conversation. Opened only where
  // that conversation, as it is kept, has a message of theirs with a file from that very place.
  ipcMain.handle('attachments:open', async (_e, id: unknown, file: unknown): Promise<OpenOutcome> => {
    const place = typeof file === 'string' ? file : ''
    const session = typeof id === 'string' && id !== '' ? await store.loadSession(id).catch(() => null) : null
    if (!session || !attachedIn(session.messages, place)) return { ok: false, reason: 'missing' }
    return openAttached(shell, place)
  })

  // A page on the web that an answer links to. The words of a link are the model's and may say
  // anything, so the person is shown where it leads and asked before the browser goes there
  // (LinkAsk.tsx), except for the sites they said not to ask about again. Whether a site is one
  // of those is decided here, by the settings as they are kept.
  pageIpc.handle('links:open', async (_e, address: unknown, answer: unknown): Promise<LinkOutcome> => {
    const place = webPlace(typeof address === 'string' ? address : '')
    if (!place) return { opened: false, reason: 'not-web' }
    const said = typeof answer === 'object' && answer !== null
    if (!said && !(await store.trustsSite(place.site))) return { opened: false, reason: 'ask' }
    try {
      await shell.openExternal(place.address)
    } catch {
      return { opened: false, reason: 'failed' }
    }
    // A site is kept only once a page of it did open.
    const settings = said && (answer as { remember?: unknown }).remember === true ? await store.trustSite(place.site) : undefined
    return { opened: true, ...(settings ? { settings } : {}) }
  })
  pageIpc.handle('links:forget', (_e, site: unknown) => store.forgetSite(site))
  // The repository on GitHub a workspace is a clone of, for the words of an answer that name a
  // pull request or a commit of it. Looked for only in a folder the person said a model may read.
  pageIpc.handle('workspace:github', async (_e, workspace: unknown) => {
    const folder = typeof workspace === 'string' ? workspace : ''
    return folder && path.isAbsolute(folder) && (await readable(folder)) ? githubRepoOf(folder) : null
  })

  const pluginManager = async (): Promise<PluginManager> => {
    if (!pluginsReady) throw new Error(ui('Plugins are not available yet.'))
    return pluginsReady
  }
  pageIpc.handle('plugins:list', async () => (await pluginManager()).list())
  ipcMain.handle('plugins:held', () => PLUGINS_HELD)
  pageIpc.handle('plugins:setEnabled', async (_e, id: string, enabled: boolean) => {
    const manager = await pluginManager()
    try {
      await manager.setEnabled(id, enabled)
    } finally {
      // Whether or not it went well: what is running may have changed, and the page shows the interfaces of what is running.
      mainWindow?.webContents.send('plugins:changed')
    }
    return manager.list()
  })
  pageIpc.handle('plugins:reload', async (_e, id: string) => {
    const manager = await pluginManager()
    try {
      await manager.reload(id)
    } finally {
      mainWindow?.webContents.send('plugins:changed')
    }
    return manager.list()
  })
  // The page asks as it comes up whether the Git for Windows that would be run is one too old (shared/git-version.ts), and says so.
  pageIpc.handle('git:old', () => git.outdated())
  // The page asks for what nobody caught as it comes up, and when there is more (uncaught.ts). From then on it tells the person.
  ipcMain.handle('uncaught:take', () => {
    pageTells = true
    return uncaught.take()
  })
  // What the interface of a plugin asks its own code here. A plugin that is off has nobody to answer.
  ipcMain.handle('plugins:call', (_e, plugin: unknown, name: unknown, payload: unknown) => channel.call(String(plugin), String(name), payload))
  pageIpc.handle('plugins:openFolder', async () => {
    const error = await shell.openPath((await pluginManager()).dir)
    if (error) throw new Error(error)
  })

  pageIpc.handle('mcp:get', async () => ({
    config: await mcp.readConfigText(),
    servers: mcp.status(),
    ...(mcp.loadError ? { error: mcp.loadError } : {})
  }))
  // mcp.json pointed out in its folder, for one that is to be put right in another program
  // (`readConfigText`). The place is the app's own: the page names none.
  pageIpc.handle('mcp:showFile', () => shell.showItemInFolder(MCP_FILE))
  pageIpc.handle('mcp:save', async (_e, config: string) => {
    await mcp.saveConfigText(config)
    return mcp.status()
  })
  pageIpc.handle('mcp:reconnect', async () => {
    await mcp.reconnect()
    return mcp.status()
  })
  pageIpc.handle('mcp:status', () => mcp.status())
  // One server at a time, from the rows and forms of the plugins page. What comes from the page is checked in mcp.ts.
  pageIpc.handle('mcp:setEnabled', async (_e, name: unknown, enabled: unknown) => {
    await mcp.setEnabled(name as string, enabled as boolean)
    return mcp.status()
  })
  pageIpc.handle('mcp:saveServer', async (_e, was: unknown, server: unknown) => {
    await mcp.saveServer(was as string | null, server as McpServerInput)
    return mcp.status()
  })
  pageIpc.handle('mcp:removeServer', async (_e, name: unknown) => {
    await mcp.removeServer(name as string)
    return mcp.status()
  })
  pageIpc.handle('mcp:reconnectServer', async (_e, name: unknown) => {
    await mcp.reconnectServer(name as string)
    return mcp.status()
  })
  pageIpc.handle('mcp:readPasted', (_e, text: unknown) => mcp.readPasted(text as string))
  pageIpc.handle('mcp:addPasted', async (_e, text: unknown, names: unknown) => {
    await mcp.addPasted(text as string, names as string[])
    return mcp.status()
  })
  // The connectors, from their tab of the plugins page. What comes from the page is checked in
  // connectors.ts; what goes back holds no token, sealed or not.
  pageIpc.handle('connectors:state', () => connectors.status())
  pageIpc.handle('connectors:connect', async (_e, id: unknown, token: unknown) => {
    await connectors.connect(id, token)
    return connectors.status()
  })
  pageIpc.handle('connectors:retry', async (_e, id: unknown) => {
    await connectors.retry(id)
    return connectors.status()
  })
  pageIpc.handle('connectors:setEnabled', async (_e, id: unknown, enabled: unknown) => {
    await connectors.setEnabled(id, enabled)
    return connectors.status()
  })
  pageIpc.handle('connectors:disconnect', async (_e, id: unknown) => {
    await connectors.disconnect(id)
    return connectors.status()
  })
  // What a connector may write: switched on with a second token, tried again, and switched off.
  // Each of the three is taken from the window's own page and from nowhere else (page-guard.ts):
  // switching it on and trying it again bring writing about, and switching it off is not to be
  // set going from a frame inside the page either. The interface of a plugin is part of that
  // page and is not told apart from it: a plugin is trusted code (page-guard.ts, `isFromPage`).
  pageIpc.handle('connectors:enableWrite', fromPageAlone(() => mainWindow?.webContents, async (_e, id: unknown, token: unknown) => {
    await connectors.enableWrite(id, token)
    return connectors.status()
  }))
  pageIpc.handle('connectors:retryWrite', fromPageAlone(() => mainWindow?.webContents, async (_e, id: unknown) => {
    await connectors.retryWrite(id)
    return connectors.status()
  }))
  pageIpc.handle('connectors:disableWrite', fromPageAlone(() => mainWindow?.webContents, async (_e, id: unknown) => {
    await connectors.disableWrite(id)
    return connectors.status()
  }))
  // Whether a model may ask to merge a pull request: allowed by itself, and off until then. The
  // person's alone as well: from the window's own page and from nowhere else.
  pageIpc.handle('connectors:setMerge', fromPageAlone(() => mainWindow?.webContents, async (_e, id: unknown, allowed: unknown) => {
    await connectors.setMerge(id, allowed)
    return connectors.status()
  }))

  ipcMain.handle('skills:list', () => skills.list())
  pageIpc.handle('skills:openFolder', async () => {
    await fs.mkdir(skills.userDir, { recursive: true })
    const error = await shell.openPath(skills.userDir)
    if (error) throw new Error(error)
  })

  // The page of the memory: the notes, and how they are used. Which notes a new conversation would
  // be shown is worked out for the model in use, with what its context holds.
  registerMemoryIpc(pageIpc, memory, {
    use: async () => {
      const connection = await store.getConnection().catch(() => null)
      if (!connection || !connection.model) return null
      const window = (await roomOf(connection, await toldOf(connection)))?.contextWindow
      return { provider: { id: connection.provider, name: connection.providerName ?? connection.provider, local: isLocalAddress(connection.baseURL) }, ...(window ? { window } : {}) }
    },
    openFolder: async (dir) => {
      const error = await shell.openPath(dir)
      if (error) throw new Error(error)
    }
  })
  // The look for a newer build, for the About page of the settings.
  registerUpdateIpc(pageIpc, updates)
  // The blue dots of what is new: which tabs bear one, and that one was opened.
  registerNewsIpc(pageIpc, news)
  // What was asked of the services, and DeepSeek's balance: the usage page, and the row under the message box.
  registerUsageIpc(pageIpc, usage)
  // The app's own files that cannot be read for now, or were broken.
  registerOwnFilesIpc(pageIpc, own, {
    show: (file) => shell.showItemInFolder(file),
    openFolder: async () => {
      const error = await shell.openPath(app.getPath('userData'))
      if (error) throw new Error(error)
    }
  })

  // With which of them are at work just now, so that the list can show it.
  ipcMain.handle('sessions:list', async () => (await store.listSessions()).map((s) => (activeRuns.has(s.id) ? { ...s, running: true as const } : s)))
  // What is typed into the search box of the sidebar. Longer than a search someone types is not one.
  ipcMain.handle('sessions:search', (_e, query: unknown) => (typeof query === 'string' ? store.searchSessions(query.slice(0, 400)) : []))
  pageIpc.handle('sessions:load', (_e, id: string) => store.loadSession(id))
  // Which saved conversation the page shows, or none (a new chat, a page of the settings): where a
  // plugin's message goes that names no conversation (plugin-chat.ts).
  ipcMain.on('page:conversation', (_e, id: unknown) => {
    pageConversation = typeof id === 'string' && /^[a-z0-9-]+$/i.test(id) ? id : null
  })
  // A running session is saved from memory at every step, which would undo a change made to its file.
  // So is one that a message, or a compaction, is on its way to (`opening`): what it saves then is
  // what it read of the file, which can have been before the change.
  const notWhileRunning = (id: string): void => {
    if (activeRuns.has(id) || opening.has(id)) throw new Error(ui('This session is running. Try again when it has finished.'))
  }
  pageIpc.handle('sessions:rename', async (_e, id: string, title: unknown) => {
    notWhileRunning(id)
    const clean = typeof title === 'string' ? cutAt(title.replace(/\s+/g, ' ').trim(), 120) : ''
    if (!clean) throw new Error(ui('A session needs a name.'))
    await store.updateSession(id, { title: clean })
  })
  // Put away in a category of the person's naming, or in none (GitHub issue #6): the name is taken
  // as text and nothing else, held to what a name may be (shared/archive-categories.ts). Brought
  // back to the list, the session stands in none.
  pageIpc.handle('sessions:archive', async (_e, id: string, archived: unknown, category: unknown) => {
    notWhileRunning(id)
    await store.updateSession(id, archived === true ? { archived: true, archiveCategory: cleanCategoryName(category) || null } : { archived: false })
  })
  // A category gets another name, or is taken away (`to` null): asked of each archived session
  // that stands in it, which stays archived. A name that another category has puts the two together.
  pageIpc.handle('archive:category', async (_e, from: unknown, to: unknown): Promise<void> => {
    const old = cleanCategoryName(from)
    const next = to === null ? null : cleanCategoryName(to)
    // No category goes by no name, and none is given none: a name that is taken away is `null`.
    if (!old || next === '' || next === old) return
    const inIt = (await store.listSessions()).filter((s) => categoryOf(s) === old)
    // All of them or none, as far as that can be told beforehand: none is changed where one cannot be read for now.
    for (const { id } of inIt) await store.peekSession(id, () => true)
    for (const { id } of inIt) {
      // One that a message is on its way to is on its way back to the list, and out of every category with that.
      if (activeRuns.has(id) || opening.has(id)) continue
      await store.recategorize(id, old, next)
    }
  })
  pageIpc.handle('sessions:icon', async (_e, id: string, icon: unknown) => {
    notWhileRunning(id)
    if (icon !== null && !isSessionIcon(icon)) throw new Error(ui('This is not one of the icons a session can have.'))
    await store.updateSession(id, { icon })
  })
  /**
   * The worktree a saved session still has: its folder, or its git branch. Told from the folders
   * of the repository, without running git. None for a session that works in no worktree, and
   * for one whose worktree was taken away already. Where the repository is not looked at, nobody
   * can tell whether it still has one, and why is told in its place (`unchecked`). Where another
   * conversation works in it than those of `leaving`, that one is told (`by`).
   */
  const keptWorktree = async (id: string, leaving: readonly string[]): Promise<{ info: WorktreeInfo; unchecked?: Unchecked; by?: TreeUser } | null> => {
    const info = await store.peekSession(id, (session) => session.worktree ?? null)
    if (!info) return null
    const unchecked = await worktrees.unchecked(info.repo)
    if (unchecked) return { info, unchecked }
    if (!(await takenNames(info.repo)).includes(info.name)) return null
    const by = await usedBy(info, leaving).catch((err: unknown) => {
      throw saidToPerson(err)
    })
    return by ? { info, by } : { info }
  }
  /**
   * Before a session is deleted: a worktree it still has is taken away with it, unless it holds
   * work the main folder does not have. That is thrown away only on the person's own yes, which
   * the page asks for and acts on before it deletes the session (`worktrees:remove`). One that
   * cannot be looked at is left where it is, also only on their yes to that (`leave`). Where it can
   * be looked at by then, that yes does not stand: it was not given to leaving behind, or taking
   * away, what it turns out to hold. One that another conversation works in stays with nothing
   * asked, as nothing is lost by that. Resolves with it then, and with null otherwise.
   */
  const dropWorktree = async (id: string, leave: boolean): Promise<LeftTree | null> => {
    const kept = await keptWorktree(id, [id])
    if (!kept) return null
    const { info, unchecked, by } = kept
    if (by) return { name: info.name, by }
    // What stops it is said to the person, who asked for the conversation to be deleted: in the language of the app.
    if (unchecked) {
      if (leave) return null
      throw new Error(uncheckedText(unchecked, info.name))
    }
    if (leave) throw new Error(checkedAgainText(info.name))
    // A yes to git taken back is asked about before git is, which would refuse in English (`notAllowedText`).
    if (!(await store.allowsGit(info.repo))) throw new Error(notAllowedText(info.name))
    const removed = await worktrees.remove(info, { leaving: [id] }).catch((err: unknown) => {
      throw saidToPerson(err)
    })
    if (removed.kind === 'used') return { name: info.name, by: removed.by }
    if (removed.kind === 'unchecked') throw new Error(uncheckedText(removed, info.name))
    if (removed.kind === 'unmerged') {
      const modules = removed.modules ? ui(MODULES_HELD) : ''
      const changed = removed.files + removed.commits > 0
      // Commits that refs of the worktree alone may name, not counted where git keeps refs in a table.
      const uncounted = removed.uncounted ? ui(changed || modules ? REFS_UNCOUNTED_TOO : REFS_UNCOUNTED) : ''
      if (modules && !changed) {
        throw new Error(ui('这个会话的 worktree「{0}」里有{1}从这个会话自己的菜单里删除它：那里会问你要不要连同这些内容一起删除。', info.name, `${modules}${uncounted}`))
      }
      if (!changed) throw new Error(ui('这个会话的 worktree「{0}」{1}从这个会话自己的菜单里删除它：那里会问你要不要一起删除。', info.name, uncounted))
      throw new Error(
        ui('这个会话的 worktree「{0}」里有还没合并的改动（{1} 个文件，{2} 个提交）。{3}{4}{5}先合并，或者从这个会话自己的菜单里删除它：那里会问你要不要丢弃这些改动。', info.name, removed.files, removed.commits, unseenText(removed.unseen), missedText(removed.missed), `${modules && ui('里面还有{0}', modules)}${uncounted}`)
      )
    }
    // Nothing of it can be merged any more: files are left in its folder, which git cannot tell from changes.
    if (removed.kind === 'left') {
      const commits = removed.commits > 0 ? ui('，它的 git 分支上还有 {0} 个还没合并的提交', removed.commits) : ''
      throw new Error(ui('这个会话的 worktree「{0}」已经失效，但它的文件夹里还留着 {1}{2}。从这个会话自己的菜单里删除它：那里会问你要不要连同{3}一起删掉。', info.name, leftFiles(removed.files), commits, removed.commits > 0 ? ui('这些文件和提交') : ui('这些文件')))
    }
    if (removed.kind === 'locked') {
      throw new Error(ui('这个会话的 worktree「{0}」被你用 git worktree lock 锁住了。从这个会话自己的菜单里删除它：那里会问你要不要解锁并删除。', info.name))
    }
    return null
  }
  /**
   * Deletes a saved session, and with it what is kept of it for as long as the app runs. `leave` is
   * as for `dropWorktree`, and so is what this resolves with. Sessions whose worktrees have the same
   * name are deleted one after the other: of two that work in the same one, each would otherwise
   * leave it to the other, which goes as well.
   */
  const dropSession = async (id: string, leave = false): Promise<LeftTree | null> => {
    // What its work leaves as it is stopped is told to nobody from here on, unless the session
    // stays after all (`tellOver`). The first that deletes it sees to that.
    const first = dropping.begin(id)
    try {
      stopSession(id)
      const name = await store.peekSession(id, (session) => session.worktree?.name)
      // No session has such an id.
      return await (name ? oneByOne(`worktree ${name}`, () => dropInTurn(id, leave)) : dropInTurn(id, leave))
    } finally {
      if (first) dropped(id)
    }
  }
  const dropInTurn = async (id: string, leave: boolean): Promise<LeftTree | null> => {
    const left = await dropWorktree(id, leave)
    alwaysAllowed.delete(id)
    textTools.delete(id)
    wholeReplies.delete(id)
    noImages.delete(id)
    noDocuments.delete(id)
    const tidy = await store.deleteSession(id)
    own.clearCheckpoint(id)
    // What the memory kept of it: the notes it saw. The notes themselves stay.
    const forgotten = await memory.dropSession(id).then(
      () => true,
      (err: unknown) => {
        console.error('[memory] could not forget a deleted session:', err)
        return false
      }
    )
    // A file of it that could not be deleted just now is written down, and what the ones before it left is tried again.
    if (!tidy || !forgotten) await leftBehind.add(id)
    void leftBehind.again(id)
    return left
  }
  pageIpc.handle('sessions:delete', (_e, id: string, opts: unknown) =>
    dropSession(id, typeof opts === 'object' && opts !== null && (opts as { leaveWorktree?: unknown }).leaveWorktree === true)
  )

  // A workspace is known by its folder. What is asked of one is asked of the sessions the list
  // shows under it, which are those not archived; nothing in the folder itself is touched.
  pageIpc.handle('workspace:rename', (_e, folder: unknown, name: unknown) => store.nameWorkspace(String(folder ?? ''), name))

  /**
   * Where a conversation can be put in the list: a folder that is there, that the person said a
   * model may read, where it leads now, and that is no worktree's (a worktree belongs to its
   * repository). The page asks them first where it has to (`workspace:standing`). Said to the
   * person, in the language of the app. Resolves with the folder as it was named.
   */
  const workspaceFolder = async (folder: unknown): Promise<string> => {
    const dir = typeof folder === 'string' ? folder.trim() : ''
    const gone = (): Error => new Error(ui('这个文件夹已经不在了（可能被删掉或改了名字）。'))
    if (!path.isAbsolute(dir)) throw gone()
    const how = await store.standing(dir)
    if (how.way.kind === 'missing') throw gone()
    if (worktreeOfFolder(dir, process.platform === 'win32')) throw new Error(ui('这是 StarBench 为一个对话建的 worktree 的文件夹，它属于所在的仓库，不能单独作为工作区。'))
    if (how.way.kind === 'unclear') throw new Error(ui(UNCLEAR))
    if (!how.said) throw new Error(ui('这个文件夹还没有被信任。用“工作区”旁边的 + 选它，会问你是否允许模型读取里面的文件。'))
    if (!how.holds) throw new Error(ui('这个文件夹现在通向别处，和你信任它时不一样。用“工作区”旁边的 + 重新选它，会让你看到它现在的实际位置，再问你是否信任。'))
    if (!(await fs.stat(dir).then((s) => s.isDirectory(), () => false))) throw gone()
    return dir
  }
  // The + beside 工作区: a workspace in the list before any conversation is in it.
  pageIpc.handle('workspace:add', async (_e, folder: unknown): Promise<Settings> => store.listWorkspace(await workspaceFolder(folder)))
  // A conversation goes on in another workspace (dragged there, or 移到… in its menu). Not one at work: its turn saves it as it was.
  pageIpc.handle('sessions:move', async (_e, id: unknown, folder: unknown): Promise<Settings> => {
    const sessionId = String(id ?? '')
    // At work from the moment a message, or a compaction, is on its way to it (`opening`): it is
    // read from its file then, and what is saved of it afterwards would write that over the move.
    const notAtWork = (): void => {
      if (activeRuns.has(sessionId) || opening.has(sessionId)) throw new Error(ui('这个对话正在工作，等这一轮结束再移动。'))
    }
    notAtWork()
    const dir = await workspaceFolder(folder)
    // It can have begun to work while that folder was looked at.
    notAtWork()
    // What the person allowed for the rest of the conversation was allowed in the folder it was in,
    // and is asked again in the other one, as where a folder leads elsewhere (`workspace:trust`).
    // Forgotten as the move is written: a message that is on its way to it by then reads it after.
    return store.moveSession(sessionId, dir, () => alwaysAllowed.get(sessionId)?.clear())
  })
  /** All of them or none: a workspace half put away, or half deleted, would have to be explained. One that a message is on its way to is at work as well. */
  const noneRunning = (sessions: readonly { id: string }[]): void => {
    if (sessions.some((s) => activeRuns.has(s.id) || opening.has(s.id))) throw new Error(ui('A session of this workspace is running. Try again when it has finished.'))
  }
  pageIpc.handle('workspace:archive', async (_e, folder: unknown): Promise<string[]> => {
    const shown = (await store.sessionsIn(String(folder ?? ''))).filter((s) => !s.archived)
    noneRunning(shown)
    // Nor is any put away where one of them cannot be read for now, as that one could not be.
    for (const { id } of shown) await store.peekSession(id, () => true)
    for (const { id } of shown) await store.updateSession(id, { archived: true })
    return shown.map((s) => s.id)
  })
  pageIpc.handle('workspace:remove', async (_e, folder: unknown, named: unknown, opts: unknown): Promise<WorkspaceRemoval> => {
    const dir = String(folder ?? '')
    const leave = typeof opts === 'object' && opts !== null && (opts as { leaveWorktrees?: unknown }).leaveWorktrees === true
    const asked = new Set(Array.isArray(named) ? named.filter((id): id is string => typeof id === 'string') : [])
    const all = await store.sessionsIn(dir)
    // Deleted is what the person was shown and said yes to, and of that only what is of this
    // workspace and in the list: not a session that came since, and none that is archived.
    const going = all.filter((s) => !s.archived && asked.has(s.id))
    noneRunning(going)
    /** Why nobody can tell what their worktrees hold, and which those are. All of them are of one repository, whose folder the workspace is. */
    let unchecked: Unchecked | undefined
    const names: string[] = []
    const leaving = going.map((s) => s.id)
    // All of them or none here as well: a worktree with work that was not merged is not thrown away in passing.
    for (const { id, title } of going) {
      const kept = await keptWorktree(id, leaving)
      // One that another conversation works in, which does not go, stays with that one.
      if (!kept || kept.by) continue
      const { info } = kept
      if (kept.unchecked) {
        unchecked = kept.unchecked
        names.push(info.name)
        continue
      }
      // As for one conversation (`dropWorktree`): a yes to leaving them does not stand where they can be looked at.
      if (leave) throw new Error(checkedAgainText(info.name, title))
      // The same where the person took back their yes to git in its repository: told before git is asked, with the conversation named.
      if (!(await store.allowsGit(info.repo))) throw new Error(notAllowedText(info.name, title))
      const would = await worktrees.removable(info, { leaving }).catch((err: unknown) => {
        throw saidToPerson(err)
      })
      if (would.kind === 'unchecked') {
        unchecked = would
        names.push(info.name)
        continue
      }
      if (would.kind === 'removed' || would.kind === 'used') continue
      const work = would.kind === 'unmerged' && would.files + would.commits > 0
      // Where there is no work to merge, what keeps it is modules, or commits that refs of its own may name and nobody can count (`uncounted`).
      const uncounted = would.kind === 'unmerged' && would.uncounted === true && !would.modules
      const held = work
        ? ui('里面有还没合并的改动')
        : uncounted
          ? ui('它所在的仓库用 reftable 保存 git 引用，应用数不到只属于它的引用（例如 bisect、rebase 留下的）指着哪些提交，可能有只在这里的提交')
          : ui('里面有子模块的内容，或者已经暂存的子模块改动')
      const why = would.kind === 'locked' ? ui('它被你用 git worktree lock 锁住了') : would.kind === 'left' ? ui('它已经失效，但文件夹里还留着 {0}', leftFiles(would.files)) : held
      // Merging is offered only where there is work to merge.
      const how = work ? ui('合并，或者从它自己的菜单里删除') : ui('从它自己的菜单里删除')
      throw new Error(ui('会话“{0}”在 worktree「{1}」里进行，{2}。先单独处理这个会话（{3}），再删除这个工作区。', title, info.name, why, how))
    }
    // Asked about once for all of them, and nothing has been changed yet.
    if (unchecked && !leave) return { ...unchecked, names }
    /** The worktrees that stay, each named once. Of several that go from the same one, the last takes it away. */
    const left = new Map<string, LeftTree>()
    for (const { id } of going) {
      const stays = await dropSession(id, leave)
      if (stays && !leaving.includes(stays.by.id)) left.set(stays.name, stays)
    }
    // The conversations deleted with it, by their ids: the page lets go of what it shows of them.
    const removed = { kind: 'removed' as const, left: [...left.values()], ids: going.map((s) => s.id) }
    // A session that came since keeps the workspace in the list, and its folder is then still one to offer.
    if (all.some((s) => !s.archived && !going.includes(s))) return { ...removed, settings: await store.getSettings() }
    // What is archived of it stays, and says from then on which folder it ran in.
    return { ...removed, settings: await store.forgetWorkspace(dir) }
  })

  /**
   * Why the model service in use cannot be asked now, as the person is told it: the words the page
   * says before a message is sent (`notReadyText`). Where the settings tell nothing amiss and there
   * is still no connection to be had (a key that cannot be read on this computer), that is said.
   */
  const notReady = async (connection: Connection | null): Promise<string> =>
    notReadyText(await store.getSettings()) || (connection ? ui('请先在右下角选择模型') : ui('当前的模型服务还不能用。打开设置，检查它的 API Key 或登录。'))

  /**
   * Looks at the folder a message is answered in: `kept`, the one of its conversation, or, where
   * that is null, `chosen` for a new chat. Either way the message needs the person's yes to it,
   * where it leads now. Where there is none, the page asks them (TrustDialog.tsx), and sends the
   * message again on their yes. Where it leads cannot be told, they are told so there, and there
   * is no yes to give.
   */
  const folderFor = async (kept: string | null, chosen: unknown): Promise<AnswerFolder | AskFirst> => {
    if (kept !== null) {
      const { folder, standing: how, place } = await store.standingFor(kept)
      // A folder that is not there is none to ask about: the conversation goes on without it. One
      // without a yes is not read either should it come to be there before the turn is over.
      if (how.way.kind !== 'missing' && !mayRead(how)) return { ask: folder }
      return { asked: folder, how, place: how.said ? place : null }
    }
    // A new chat needs a folder that is there, named in full. Said to the person, in the language
    // of the app: it may have been deleted or renamed after it was chosen and before the first
    // message went.
    const gone = (): Error => new Error(ui('这个文件夹已经不在了（可能被删掉或改了名字）。重新选择工作文件夹，再发送。'))
    if (typeof chosen !== 'string' || !path.isAbsolute(chosen)) throw gone()
    const how = await store.standing(chosen)
    if (how.way.kind === 'missing') throw gone()
    if (!mayRead(how)) return { ask: chosen }
    if (!(await fs.stat(chosen).then((s) => s.isDirectory(), () => false))) throw gone()
    return { asked: chosen, how, place: how.due }
  }

  /**
   * Takes a message into its session and starts the turn that answers it. Resolves, with the
   * session's id, once the turn has begun; or, with nothing done, with the folder the person has
   * to say yes to first. Called by way of `beginTurn` below, which tells what `first` is.
   *
   * A message turned down before anything of it was saved is in no file (A30): it goes back with
   * the mark that has the page give it back to the person, words and files (UNSENT). Drawn as a
   * message that failed, it was gone once its conversation was read again. Not a message sent
   * again (重新发送, 修改), which stays in its conversation, where the page shows it as kept.
   */
  const beginTurnWith = (first: { begun: () => void }, sessionId: string | null, workspace: string, text: string, skill?: string, extras?: unknown): Promise<Sent | AskFirst> => {
    const saved = { now: false }
    return beginTurnSaving(first, saved, sessionId, workspace, text, skill, extras).catch((err: unknown) => {
      throw saved.now ? err : turnedDown(err, extras)
    })
  }
  /** Why a message was turned down, with the mark where nothing of it was saved (`beginTurnWith`). */
  const turnedDown = (err: unknown, extras: unknown): unknown => {
    if (typeof extras === 'object' && extras !== null && readAgain((extras as { again?: unknown }).again)) return err
    const problem = errorForPage(err)
    return new Error(unsentWith(problem instanceof Error ? problem.message : String(problem)))
  }
  /** What `beginTurnWith` does. `saved` says from when on the message is in its session. */
  const beginTurnSaving = async (first: { begun: () => void }, saved: { now: boolean }, sessionId: string | null, workspace: string, text: string, skill?: string, extras?: unknown): Promise<Sent | AskFirst> => {
    // Before anything that can take a while. It goes to the model in use as it is sent, and a
    // conversation the person opens meanwhile can bring another one with it, of another service.
    const connection = await store.getConnection()
    if (!connection?.model) throw new Error(await notReady(connection))
    if (sessionId && activeRuns.has(sessionId)) throw new Error(AT_WORK + ui('This session is already running.'))
    // Whether the message goes out as a plain chat, with no tools and nothing of the app's beside
    // it (`TurnOptions.plain`): a plugin says so, for this model, and the page has no say in it.
    // Asked once, as the message is sent, and that is what the turn is.
    const plain = forModel(() => sampling.plainFor(targetOf(connection)))
    // Loaded before anything is saved, so a skill that vanished fails the send instead of the turn.
    // One with the name of a command of the memory's is kept with whether it is the memory's own,
    // by the folder it was read from just now: what the command allows is for that one alone.
    const pickedSkill = skill
      ? await forModel(async () => {
          const { text: loaded, dir } = await skills.open(skill)
          return { name: skill, prompt: selectedSkillPrompt(skill, loaded), ...(isMemoryCommand(skill) ? { memory: memory.ownsCommand(skill, dir) } : {}) }
        })
      : undefined
    // The memory's commands are carried out with the memory's tools, and a plain chat has none: sent
    // all the same, the model would be told to keep a note it cannot keep, and might say it did.
    if (plain && pickedSkill?.memory) {
      throw new Error(ui('This message would go out as a plain chat, which has no tools, and the memory commands need tools to read or change a note. Switch the plain chat off in the debug panel, or send the message without the command.'))
    }
    // A plain chat is told of no skills. One the person picked for the message is part of what they say, and goes.
    const skillsText = plain ? undefined : await forModel(async () => skillsPrompt(await skills.list()))
    // What goes with the message arrives from the page, and is checked like everything that does.
    const { mode: askedMode, attachments: given, worktree: askedTree, again: askedAgain } =
      typeof extras === 'object' && extras !== null ? (extras as { mode?: unknown; attachments?: unknown; worktree?: unknown; again?: unknown }) : {}
    const attachments = readAttachments(given)
    // 重新发送 and 修改 (shared/again.ts): a message of the conversation goes once more, with the files and the skill it had.
    const again = readAgain(askedAgain)
    if (again && (!sessionId || attachments.length > 0 || skill || askedTree !== undefined)) throw new Error('A message is sent again in its own conversation, with what it had.')
    if (typeof text !== 'string' || (!again && !text.trim() && attachments.length === 0)) throw new Error(ui('There is nothing to send.'))

    // The folder is looked at before the conversation is read, as that can take a while, on another
    // computer for one. Read before it, the conversation could be out of date as the turn begins,
    // and what was changed of it since would be undone by the first save.
    let session: Session | null
    let where: AnswerFolder
    // Where the conversation cannot be read for now, it is there all the same, and no new chat takes its place.
    const unsent = (err: unknown): never => {
      const problem = errorForPage(err)
      throw new Error(UNSENT + (problem instanceof Error ? problem.message : String(problem)))
    }
    for (let known = false; ; ) {
      const kept = sessionId ? await store.peekSession(sessionId, (saved) => saved.workspace).catch(unsent) : null
      // Deleted while its folder was looked at: no new chat takes its place.
      if (known && kept === null) throw new Error(ui('这个对话已经被删掉了，消息没有发送。'))
      known = kept !== null
      const looked = await folderFor(kept, workspace)
      if ('ask' in looked) return looked
      where = looked
      session = sessionId ? await store.loadSession(sessionId).catch(unsent) : null
      // Moved by now, it is answered in another folder, which was not looked at. Or it was deleted.
      if ((session?.workspace ?? null) === kept) break
    }
    // A message sent again goes in its conversation or nowhere: no new chat takes the place of one that is gone.
    if (again && !session) throw new Error(ui('这个对话已经被删掉了，消息没有发送。'))
    // Nor does it go to a service that was signed out of, or taken away, while that went on: a
    // sign-out stops what is at work, which this was not yet.
    if (!(await store.getConnection(connection.provider))) throw new Error(await notReady(null))
    const remoteProviders = await forModel(knownRemoteProviders)
    /** The worktree made for a new chat that is to work in one. */
    let made: WorktreeInfo | undefined
    let { place } = where
    if (!session) {
      if (askedTree !== undefined && askedTree !== null) {
        // The chat is to work in a worktree of the repository in that folder. It is made first: one
        // that cannot be made leaves no conversation behind. Git is run for it, which the person
        // was asked about for this repository (GitDialog.tsx); where they said no, nothing is made.
        const name = typeof askedTree === 'object' ? (askedTree as { name?: unknown }).name : undefined
        // What stops a worktree from being made is said to the person, in the language of the app (`Explained`).
        if (!isWorktreeName(name)) throw new Error(ui('worktree 的名字只能用小写字母、数字和连字符，最多 40 个字符，开头和结尾要是字母或数字。'))
        const soon: TreeWorker = { id: '', title: '', workspace: worktrees.folderOf({ repo: workspace, name }), worktree: { repo: workspace, name } }
        beginning.add(soon)
        // The making of it is one piece of work with the first save of the chat, for the app that is
        // told to quit meanwhile (git-work.ts): it does not quit between the two, which would leave
        // a worktree that no conversation tells of.
        const inFile = gitWork.hold()
        first.begun = () => {
          beginning.delete(soon)
          inFile()
        }
        made = await worktrees.create(workspace, name).catch((err: unknown) => {
          throw saidToPerson(err)
        })
        place = worktreeFolder(where.how.due, made.name, process.platform === 'win32')
      }
      session = {
        id: randomUUID(),
        // A message that is files and no words is named after the first of them.
        title: cutAt(text.trim().replace(/\s+/g, ' '), 60) || cutAt(attachments[0]?.name ?? '', 60) || 'New chat',
        // The files of a conversation in a worktree are the worktree's; in the list it stays one of the repository's.
        workspace: made ? worktrees.folderOf(made) : workspace,
        ...(made ? { worktree: made } : {}),
        updatedAt: Date.now(),
        messages: []
      }
    }
    const current = session
    // Sent again (shared/again.ts): the conversation goes back to that message first. All is checked
    // before anything of it changes, and nothing is written before the turn's first save below: a
    // message that does not go leaves the conversation in its file as it was.
    let before: Extract<Session['messages'][number], { role: 'user' }> | undefined
    /** Sent again: the conversation has a name of the model's or the person's, which it keeps. */
    let keepsName = false
    if (again) {
      const index = againIndex(current.messages, again)
      if (index === 'gone') throw new Error(ui('这条消息和你看到的不一样了（可能刚改过或删掉了），没有重新发送。'))
      if (index === 'summed-up') throw new Error(ui('这条消息已经压缩进摘要，不能再修改或重新发送。'))
      const kept = current.messages[index]
      if (kept.role !== 'user' || (!text.trim() && !kept.attachments?.length)) throw new Error(ui('There is nothing to send.'))
      if (plain && kept.skill && isMemoryCommand(kept.skill.name) && kept.skill.memory !== false) {
        throw new Error(ui('This message would go out as a plain chat, which has no tools, and the memory commands need tools to read or change a note. Switch the plain chat off in the debug panel, or send the message without the command.'))
      }
      // Named only where it still has the name a new chat is given, its first words (as above): one
      // the model named, or the person renamed, is not named anew when its first message goes again.
      keepsName = current.title !== (cutAt(kept.content.trim().replace(/\s+/g, ' '), 60) || cutAt(kept.attachments?.[0]?.name ?? '', 60) || 'New chat')
      before = takeBackTo(current, index)
    }
    // The skill the message goes with: the one picked for it, or, sent again, the one it went with first.
    // A memory command sent again is one as it was the first time (`memoryTurnOf` below).
    const skillOfTurn = pickedSkill ?? before?.skill
    // Nothing has been answered in it yet: once this turn is over, the model names the conversation by what it is about.
    const unnamed = !keepsName && !current.messages.some((message) => message.role === 'assistant')
    // What the page shows as the mode of the conversation at this moment is what counts; where it says nothing, what the conversation had.
    const mode: PermissionMode = isPermissionMode(askedMode) ? askedMode : (current.permissionMode ?? DEFAULT_PERMISSION_MODE)
    // Writing in an archived session brings it back to the list, and out of its category among the archived.
    delete current.archived
    delete current.archiveCategory
    // The model it goes on with is the one this turn goes to (GitHub issue #2). A model the person
    // picked in it while this message was on its way comes after, and wins (`takeChanges` below).
    current.model = { provider: connection.provider, model: connection.model }
    // Counted from the first message sent while the counting is on. A conversation that was
    // already under way says so, since its numbers then leave out what came before.
    const counting = await store.countsStats()
    if (counting) current.stats = addTurn(current.stats ?? emptyStats(current.messages.length > 0))
    // Keeps the folder list in order of use, and where the folder leads, for one the person said yes
    // to before that was written down. Not worth failing the message over.
    store.rememberWorkspace(projectFolder(current)).catch((err) => console.error('[store] could not remember the folder:', err))
    store.notePlace(where.asked, where.how).catch((err) => console.error('[store] could not write down where the folder leads:', err))
    const sentAt = Date.now()
    const userMessage: Extract<Session['messages'][number], { role: 'user' }> = {
      role: 'user',
      memoryContext: 'none',
      content: text,
      // Sent again, it keeps the skill and the files it went with first.
      ...(skillOfTurn ? { skill: skillOfTurn } : {}),
      ...(attachments.length ? { attachments } : before?.attachments?.length ? { attachments: before.attachments } : {}),
      at: sentAt,
      // Kept with the message: the conversation shows which of its messages went out that way.
      ...(plain ? { plain: true as const } : {})
    }
    current.messages.push(userMessage)
    // Its pictures go into files of their own, once; so do those of a session saved before that was done.
    // Where that fails, they stay in the session's file as before.
    await keepPictures(current, store.picturesRoot()).catch((err: unknown) => console.error('[store] pictures stay in the session file:', err instanceof Error ? err.message : err))

    // What the person sent into it while it was on its way waits with the turn from here on (`earlySaid`).
    const run: ActiveRun = { controller: new AbortController(), provider: connection.provider, pending: new Set(), mode, said: earlySaid.take(current.id) }
    // What waits is for the model this turn talks to. Another one picked for the conversation
    // meanwhile: it is for that one, as the box says by then, and goes once this turn is over.
    run.fits = () => {
      const picked = current.model
      return !picked || (picked.provider === connection.provider && picked.model === connection.model)
    }
    activeRuns.set(current.id, run)
    takeMode(current.id, run)
    takeStop(current.id, run)
    // Told as the run's from here on: the page hears with it whether it is for another model by now.
    if (run.said.all().length > 0) tellWaiting(current.id, run)
    let allowed = alwaysAllowed.get(current.id)
    if (!allowed) alwaysAllowed.set(current.id, (allowed = new Set()))

    // Each save goes into the queue of the session's file as it is made (session-queue.ts): an older
    // snapshot can never land after a newer one, and what is asked of the file once the turn is
    // over, such as the name the model writes for the conversation, comes after all of them.
    const saves = saver((text) => own.checkpoint(current.id, current.title, store.saveSessionText(current.id, text)).catch((err) => console.error('save failed', err)))
    const checkpoint = (): void => {
      current.updatedAt = Date.now()
      // The mode as it is now: the person may have changed it while the turn ran. The one a conversation starts with is not written down.
      if (run.mode === DEFAULT_PERMISSION_MODE) delete current.permissionMode
      else current.permissionMode = run.mode
      // Written out now, as it is now. The pictures of the session are named, not copied: they are
      // in files of their own, written once (session-files.ts), and not again at every step.
      saves.save(sessionText(current))
    }
    liveSessions.set(current.id, { session: current, checkpoint, saved: saves.saved })
    // A name the model wrote for the session while this message was on its way is taken up with it,
    // and said to the page once it is in the file, where the list is read from. So is what else
    // was to be changed of it meanwhile (`pendingChanges`).
    const named = takeTitle(current)
    takeChanges(current)
    // A model picked meanwhile is among them: the turn goes to the one it began with, and what
    // is sent into it is for the other (`run.fits`), which the page is told.
    if (saidLater(run)) tellWaiting(current.id, run)
    checkpoint()
    // From here on the save says that the chat is in its file, whatever becomes of the turn.
    void saves.saved().finally(first.begun)
    first.begun = () => {}
    // So is the message: what turns it down from here on came after it was saved (`beginTurnWith`).
    saved.now = true
    if (named) void saves.saved().then(() => send({ sessionId: current.id, event: { type: 'titled', title: current.title } }))
    // Preparation, plugin events and the title request after the turn all use the original wording.
    return forModel(async () => {
      // What the person said, for the plugins that listen (plugin-chat.ts): once it is kept, and with the
      // turn counted as running, so that what a plugin writes back goes in after the turn.
      chat.emit({ type: 'message', conversation: current.id, role: 'user', text, at: sentAt })

      const room = await roomFor(current, connection)
      /** The notes of the memory that reach the model in this turn. */
      const readNotes = new Set<string>()
      // What the memory tells the model in this conversation, and the tools it adds: nothing of it while the memory is off for this service.
      // And nothing of it in a plain chat, where the memory is not asked at all: no note is read for the turn, and none can be written in it.
      const remembered = await memory.forRequest({
        ...memoryTurnOf(current, connection, room, memoryCommandOf(skillOfTurn)),
        onMemoryRead: (visibility, ids) => {
          if (userMessage.memoryContext !== 'local') userMessage.memoryContext = visibility
          // Which notes they were is kept with the message: one of them can be kept to this computer later on (memory-history.ts).
          for (const id of ids) readNotes.add(id)
          if (readNotes.size <= MEMORY_READ_MAX) userMessage.memoryRead = [...readNotes]
          else delete userMessage.memoryRead
        }
      }, tools, plain)
      if (!remembered.prompt) {
        // Nothing of the memory goes out with the message then, so no note reached the model with it.
        userMessage.memoryContext = 'none'
        readNotes.clear()
        delete userMessage.memoryRead
      }
      // In a worktree the model is told where it is, and has the worktree's tools. Not in a plain chat, which has nothing of the app's.
      const tree = plain ? { prompt: undefined, tools: remembered.tools } : worktreeParts(current, remembered.tools)
      // A conversation moved from another folder says so as well (main/moves.ts), and one that plugins
      // wrote into says what their messages are (plugin-chat.ts); a plain chat has nothing of the app's.
      const systemExtra = [skillsText, tree.prompt, plain ? undefined : movedNote(current.moves), plain ? undefined : pluginNoteOf(current)].filter(Boolean).join('\n\n') || undefined
      /** Set when the service turned out not to take the level of thinking chosen for the model: what is asked of it after the turn names none either. */
      let levelRefused = false
      /** Set when the turn ended in an error: the plugins that listen are told so (plugin-chat.ts). */
      let failed = false

      const activeContext = plain ? undefined : activeFor(current, connection, room.settings)
      if (activeContext?.capture || again) {
        await saves.saved().catch(() => {})
        // Only reclaim files after the new transcript is durable. Never use an older queued save.
        const kept = await store.peekSession(current.id, (s) => s.messages).catch(() => null)
        if (kept) await pruneResults(app.getPath('userData'), current.id, kept).catch(() => {})
      }
      void runTurn({
        activeContext,
        connection: asLearned(current.id, connection),
        workspace: current.workspace,
        place,
        // For a summary made in the course of the turn (agent.ts).
        moves: current.moves,
        messages: current.messages,
        systemExtra,
        memory: remembered.prompt,
        memoryHistory: remembered.memoryHistory,
        memoryTightened: remembered.memoryTightened,
        remoteProviders,
        conversation: conversationName(current.id),
        room,
        plain,
        signal: run.controller.signal,
        // Once the app is about to quit, the turn begins no call of a tool and asks the model nothing more (`before-quit` at the end of this file).
        quitting: () => gitWork.quitting,
        tools: tree.tools,
        sampling,
        // Read anew before every request: a plugin that begins to watch in the middle of a turn sees the rest of it.
        trace: {
          get active() {
            return trace.active
          },
          record: (exchange) => trace.emit(exchange, current.id)
        },
        alwaysAllowed: allowed,
        permissionMode: () => run.mode,
        // 立即发送: while a request of the turn is under way, the person can cut it short to have
        // what waits go to the model at once (`sayNow`). The page offers that only while it can
        // be done, so it is told whenever that changes for words that wait.
        asking: (cut) => {
          run.cut = cut
          if (run.said.all().length > 0) tellWaiting(current.id, run)
        },
        // What the person sent meanwhile (插话): handed over between two steps, or at once where
        // they cut a request short for it, as one message of theirs, kept with the conversation
        // like the one the turn began with.
        interjected: async () => {
          // Another model was picked for the conversation meanwhile: what waits is for that one
          // (`ActiveRun.fits`), and not for the one at work. It goes once this turn is over.
          if (run.fits?.() === false) return undefined
          const taken = run.said.take(Date.now())
          if (!taken) return undefined
          // Sent into a plain chat, it is marked plain as the message the turn began with is. What the model is sent does not change.
          const said = plain ? { ...taken, plain: true as const } : taken
          current.messages.push(said)
          // Its pictures go into files of their own, as those of any message do; where that fails, they stay in the session's file.
          await keepPictures(current, store.picturesRoot()).catch((err: unknown) => console.error('[store] pictures stay in the session file:', err instanceof Error ? err.message : err))
          // One more message of the person's: counted as each of theirs is.
          if (counting) {
            current.stats = addTurn(current.stats ?? emptyStats())
            send({ sessionId: current.id, event: { type: 'stats', stats: current.stats } })
          }
          tellWaiting(current.id, run)
          // What the person said, for the plugins that listen (plugin-chat.ts), like the message a turn begins with.
          chat.emit({ type: 'message', conversation: current.id, role: 'user', text: said.content, at: said.at ?? Date.now() })
          return said
        },
        emit: (event) => {
          // What ended the turn in an error is written down with the conversation (shared/failures.ts):
          // the turn saves it once more as it ends, right after it has said so. Until this was kept,
          // the reason was gone once the person went to another conversation and came back.
          if (event.type === 'error') {
            failed = true
            const at = Date.now()
            current.failures = withFailure(current.failures, failureOf(event, turnsOf(current), at))
            send({ sessionId: current.id, event: { ...event, at } })
          } else send({ sessionId: current.id, event })
          // What the model said, for the plugins that listen (plugin-chat.ts): each reply once it is
          // finished and kept, in its words. A reply that is calls and no words says nothing to them.
          if (event.type === 'assistant_done') {
            const reply = current.messages.at(-1)
            if (reply?.role === 'assistant' && reply.content.trim()) {
              chat.emit({ type: 'message', conversation: current.id, role: 'assistant', text: reply.content, at: reply.at ?? Date.now() })
            }
          }
        },
        checkpoint,
        // The numbers are kept with the conversation, so the next checkpoint saves them; the page is told at once.
        stats: counting
          ? {
              step: (measure) => {
                current.stats = addStep(current.stats ?? emptyStats(), measure)
                send({ sessionId: current.id, event: { type: 'stats', stats: current.stats } })
                usage.record(measure, connection.providerName)
              },
              tool: (ms) => {
                current.stats = addToolTime(current.stats ?? emptyStats(), ms)
                send({ sessionId: current.id, event: { type: 'stats', stats: current.stats } })
              },
              attempt: (cost) => {
                current.stats = addAttemptCost(current.stats ?? emptyStats(), cost)
                send({ sessionId: current.id, event: { type: 'stats', stats: current.stats } })
                usage.record(cost, connection.providerName)
              },
              compacted: (done) => {
                current.stats = addCompaction(current.stats ?? emptyStats(), done)
                send({ sessionId: current.id, event: { type: 'stats', stats: current.stats } })
                if (done.cost) usage.record(done.cost, connection.providerName)
              },
              wrote: (write) => {
                current.changes = countWrite(current.changes, write, current.messages)
                send({ sessionId: current.id, event: { type: 'changes', changes: current.changes } })
              }
            }
          : undefined,
        onFastRefused: () => {
          store.dropFastMode(connection.provider, connection.model).catch((err) => console.error('[store] could not switch fast mode off:', err))
        },
        onEffortRefused: () => {
          levelRefused = true
          store.dropEffort(connection.provider, connection.model).catch((err) => console.error('[store] could not take the level of thinking back:', err))
        },
        onToolsRefused: () => textTools.set(current.id, modelKey(connection)),
        onStreamRefused: () => wholeReplies.set(current.id, modelKey(connection)),
        onImagesRefused: () => noImages.set(current.id, modelKey(connection)),
        onDocumentsRefused: () => noDocuments.set(current.id, modelKey(connection)),
        requestPermission: (call) =>
          new Promise<PermissionDecision>((resolve) => {
            const id = randomUUID()
            run.pending.add(id)
            permissionResolvers.set(id, (decision) => {
              run.pending.delete(id)
              permissionResolvers.delete(id)
              resolve(decision)
            })
            send({ sessionId: current.id, event: { type: 'permission_request', id, call } })
          })
      })
        .finally(() => {
          // What plugins wrote into the conversation meanwhile goes in after the turn, saved after what
          // the turn saved (`pendingPluginMessages`).
          const waiting = takeWaitingPluginMessages(current.id)
          if (waiting.length > 0) {
            current.messages.push(...waiting)
            checkpoint()
          }
          activeRuns.delete(current.id)
          if (activeContext?.capture && store.isDeleted(current.id)) {
            void pruneResults(app.getPath('userData'), current.id, []).catch(() => {})
          }
          liveSessions.delete(current.id)
          keepMode(current.id, run, current.permissionMode, saves.saved())
          // The plugins that listen hear that the turn is over, and then of the messages written after it.
          chat.emit({ type: 'turn-end', conversation: current.id, reason: run.controller.signal.aborted ? 'stopped' : failed ? 'error' : 'done' })
          toldOfPluginMessages(current.id, waiting)
          // What the person sent meanwhile and the model was never handed: the page's from here on.
          tellLeft(current.id, run, run.controller.signal.aborted ? 'stopped' : failed ? 'error' : 'done')
          // DeepSeek's balance after what the turn cost, where something shows it or waits on it.
          void usage.turnEnded(connection.provider, counting)
        })
        // By itself and after the turn: the person can go on with the conversation meanwhile.
        .then(() => (unnamed ? nameConversation(current, levelRefused ? { ...connection, reasoningEffort: 'default' } : connection) : undefined))

      return { id: current.id, ...(plain ? { plain: true as const } : {}), ...(made ? { worktree: { ...made, folder: current.workspace } } : {}) }
    })
  }

  /**
   * Begins a turn (`beginTurnWith`). A new chat that is to work in a worktree sets `first.begun`,
   * which is called once the chat is in its file, which tells of its worktree from then on
   * (`beginning`). Until then the worktree counts as used, and the app that is told to quit waits
   * (git-work.ts). A chat that does not begin has it called here, whatever stopped it: no save of
   * it is to come.
   */
  const beginTurn = (sessionId: string | null, workspace: string, text: string, skill?: string, extras?: unknown): Promise<Sent | AskFirst> => {
    const first = { begun: (): void => {} }
    return beginTurnWith(first, sessionId, workspace, text, skill, extras).catch((err: unknown) => {
      first.begun()
      throw err
    })
  }

  pageIpc.handle('agent:send', async (_e, sessionId: string | null, workspace: string, text: string, skill?: string, extras?: unknown) => {
    // One at a time: of two messages on their way at once, each would be saved without the other.
    if (sessionId && opening.has(sessionId)) throw new Error(AT_WORK + ui('This session is already running.'))
    // From here until its turn has begun the session is on its way into memory: a name that
    // arrives for it meanwhile waits for it there, and is not written into a file it is being read from.
    if (sessionId) opening.add(sessionId)
    try {
      return await beginTurn(sessionId, workspace, text, skill, extras)
    } finally {
      if (sessionId) {
        opening.delete(sessionId)
        pendingModes.delete(sessionId)
        const stopped = pendingStops.delete(sessionId)
        settleChanges(sessionId)
        // What plugins wrote into it while it was on its way, where no turn is there to write it in:
        // its turn did not begin, or is over already (a turn writes in what came before it ended).
        if (!activeRuns.has(sessionId)) writeWaitingPluginMessages(sessionId)
        // What the person sent into it meanwhile, where no turn took it up: theirs again, held.
        leftEarly(sessionId, stopped ? 'stopped' : 'error')
      }
    }
  })

  // The person asks for a conversation to be compacted now. It counts as running while that is
  // done: nothing can be sent in it meanwhile, and a stop ends the writing of the summary.
  const compactSession = async (id: string): Promise<CompactionReport> => {
    const connection = await store.getConnection()
    // Compacting now is not stopped by the page where there is no key or no model, as a message is: said here, in the same words.
    if (!connection?.model) throw new Error(await notReady(connection))
    const session = await store.loadSession(id)
    if (!session) throw new Error(ui('This session no longer exists.'))
    return forModel(async () => {
      // No tool runs while a conversation is compacted, so its mode has nothing to say here; it is kept as the session has it.
      const run: ActiveRun = { controller: new AbortController(), provider: connection.provider, pending: new Set(), mode: session.permissionMode ?? DEFAULT_PERMISSION_MODE, said: earlySaid.take(id) }
      activeRuns.set(id, run)
      takeMode(id, run)
      takeStop(id, run)
      if (run.said.all().length > 0) tellWaiting(id, run)
      // Each save goes into the queue of the session's file as it is made, as in a turn (session-queue.ts).
      const saves = saver((text) => own.checkpoint(id, session.title, store.saveSessionText(id, text)))
      // How it ended, for what the person sent meanwhile: by itself only once it is through, and
      // not where the summary that was called for could not be made.
      let over: WorkOver = 'error'
      try {
        const counting = await store.countsStats()
        const checkpoint = (): void => {
          session.updatedAt = Date.now()
          // A mode the person chose meanwhile is saved with it, as a turn saves it.
          if (run.mode === DEFAULT_PERMISSION_MODE) delete session.permissionMode
          else session.permissionMode = run.mode
          // Written out now, as it is now; its pictures are named, not copied (session-files.ts).
          saves.save(sessionText(session))
        }
        liveSessions.set(id, { session, checkpoint, saved: saves.saved })
        // A name the model wrote for the session just now is taken up with it, and so is what else
        // was to be changed of it meanwhile (`pendingChanges`). Saved as it is: neither is a reason
        // for the session to move up the list. The page is told of a name once it is in the file.
        const changed = takeChanges(session)
        const named = takeTitle(session)
        if (named || changed) {
          const title = session.title
          saves.save(sessionText(session))
          if (named) {
            void saves.saved().then(
              () => send({ sessionId: id, event: { type: 'titled', title } }),
              () => {}
            )
          }
        }
        const room = await roomFor(session, connection)
        const remembered = await memory.forRequest(memoryTurnOf(session, connection, room), tools)
        const tree = worktreeParts(session, remembered.tools)
        const report = await compactConversation({
          activeContext: activeFor(session, connection, room.settings),
          connection: asLearned(id, connection),
          workspace: session.workspace,
          // The model that writes the summary is told where the conversation was moved (agent.ts).
          moves: session.moves,
          messages: session.messages,
          // The same instructions and tools a message would go out with: they take their part of the context.
          systemExtra: [skillsPrompt(await skills.list()), tree.prompt, movedNote(session.moves), pluginNoteOf(session)].filter(Boolean).join('\n\n') || undefined,
          memory: remembered.prompt,
          memoryHistory: remembered.memoryHistory,
          memoryTightened: remembered.memoryTightened,
          remoteProviders: await knownRemoteProviders(),
          room,
          signal: run.controller.signal,
          tools: tree.tools,
          sampling,
          trace: {
            get active() {
              return trace.active
            },
            record: (exchange) => trace.emit(exchange, id)
          },
          alwaysAllowed: new Set(),
          emit: (event) => send({ sessionId: id, event }),
          checkpoint,
          stats: counting
            ? {
                step: () => {},
                tool: () => {},
                attempt: (cost) => {
                  session.stats = addAttemptCost(session.stats ?? emptyStats(true), cost)
                  send({ sessionId: id, event: { type: 'stats', stats: session.stats } })
                  usage.record(cost, connection.providerName)
                },
                compacted: (done) => {
                  session.stats = addCompaction(session.stats ?? emptyStats(session.messages.length > 0), done)
                  send({ sessionId: id, event: { type: 'stats', stats: session.stats } })
                  if (done.cost) usage.record(done.cost, connection.providerName)
                }
              }
            : undefined,
          // No tool runs here, so there is nothing to ask.
          requestPermission: async () => 'deny'
        })
        await saves.saved()
        if (!report.problem) over = 'done'
        return report
      } finally {
        // What plugins wrote into the conversation meanwhile goes in after the summary, saved after what
        // was saved of it (`pendingPluginMessages`); where it never came into memory, into its file.
        const waiting = takeWaitingPluginMessages(id)
        const live = liveSessions.get(id)
        if (waiting.length > 0 && live) {
          live.session.messages.push(...waiting)
          live.checkpoint()
        }
        activeRuns.delete(id)
        liveSessions.delete(id)
        keepMode(id, run, session.permissionMode, saves.saved().catch(() => {}))
        if (live) toldOfPluginMessages(id, waiting)
        else if (waiting.length > 0) {
          putPluginMessages(id, waiting).catch((err: unknown) => console.error('[chat] what plugins wrote was not kept:', err instanceof Error ? err.message : err))
        }
        // What the person sent meanwhile: no step of a turn was there to take it up. The page's from
        // here on. A compaction that failed is no end of its own accord, as a turn that failed is none:
        // nothing goes by itself after it.
        tellLeft(id, run, run.controller.signal.aborted ? 'stopped' : over)
      }
    })
  }
  pageIpc.handle('sessions:resultPage', async (_e, sessionId: unknown, result: unknown, offset: unknown, column: unknown) => {
    if (typeof sessionId !== 'string' || typeof result !== 'string' || typeof offset !== 'number' || typeof column !== 'number') return null
    try {
      const messages = liveSessions.get(sessionId)?.session.messages ?? (await store.peekSession(sessionId, (s) => s.messages))
      if (!messages || store.isDeleted(sessionId)) return null
      return await readResult(app.getPath('userData'), sessionId, messages, result, offset, 200, column)
    } catch {
      return null
    }
  })
  pageIpc.handle('sessions:compact', async (_e, sessionId: unknown): Promise<CompactionReport> => {
    const id = String(sessionId ?? '')
    if (activeRuns.has(id) || opening.has(id)) throw new Error(ui('This session is running. Try again when it has finished.'))
    // On its way into memory from here on, as with a message that arrives for it (see `agent:send`).
    opening.add(id)
    try {
      return await compactSession(id)
    } finally {
      opening.delete(id)
      pendingModes.delete(id)
      const stopped = pendingStops.delete(id)
      settleChanges(id)
      // What plugins wrote into it while it was on its way, where the compaction did not begin.
      writeWaitingPluginMessages(id)
      // What the person sent into it meanwhile, where the compaction did not begin: theirs again, held.
      leftEarly(id, stopped ? 'stopped' : 'error')
    }
  })

  // The worktrees of repositories (worktree-ipc.ts): what a folder is to git, the person's yes to
  // git there, and the state, the merging and the taking away of a conversation's worktree.
  registerWorktreeIpc(pageIpc, {
    worktrees,
    work: gitWork,
    hasGit: () => git.program() !== null,
    trusts: (folder) => store.trusts(folder),
    allows: (folder) => store.allowsGit(folder),
    allow: (folder) => store.allowGit(folder),
    forget: (folder) => store.forgetGit(folder),
    worktreeOf: async (id) => {
      const session = liveSessions.get(id)?.session
      const told = session ? { info: session.worktree, title: session.title } : await store.peekSession(id, (kept) => ({ info: kept.worktree, title: kept.title }))
      return told?.info ? { info: told.info, title: told.title } : null
    },
    running: (id) => activeRuns.has(id) || opening.has(id),
    merged: recordMerge,
    recordOf: async (id, mergeId) => {
      const live = liveSessions.get(id)?.session
      const merges = live ? (live.merges ?? []) : ((await store.peekSession(id, (kept) => kept.merges ?? [])) ?? [])
      return merges.find((merge) => merge.id === mergeId) ?? null
    },
    undone: recordUndo
  })

  // 插话: a message of the person's for a conversation that is at work (interjections.ts). It waits
  // with the run, which takes it up between two steps. From the app's own page alone, like the
  // answer to a question about a tool call (page-guard.ts): what stands in a conversation as the
  // person's is what they sent. It answers no such question, and changes nothing a run may do.
  pageIpc.handle('agent:interject', fromPageAlone(() => mainWindow?.webContents, (_e, sessionId: unknown, text: unknown, extras?: unknown) => {
    const id = String(sessionId ?? '')
    // At work, or on its way to its work: its turn was asked for and has not begun, and what is
    // said meanwhile waits for it (`earlySaid`). Otherwise nothing is taken: the page keeps it
    // for the person, and nothing of it goes by itself.
    if (!activeRuns.has(id) && !opening.has(id)) return { idle: true as const }
    // What goes with the message arrives from the page, and is checked like everything that does.
    const attachments = readAttachments(typeof extras === 'object' && extras !== null ? (extras as { attachments?: unknown }).attachments : undefined)
    if (typeof text !== 'string' || (!text.trim() && attachments.length === 0)) throw new Error(ui('There is nothing to send.'))
    const taken = (activeRuns.get(id)?.said ?? earlySaid.of(id)).add(text, attachments, sentAt(extras, Date.now()))
    if (taken === 'full') throw new Error(ui('已经有 {0} 条消息在等模型了，等它看到一些再发。', WAITING_MAX))
    if (taken === 'files') throw new Error(ui('等着的消息里已经带了不少文件，加上这条就超过 {0} 个了。等模型看到一些再发。', MAX_ATTACHMENTS))
    tellSaid(id)
    return { id: taken.id }
  }))
  // Takes one back that still waits: the person has it again, in the box. Null where the model has it by now, or is about to (立即发送).
  pageIpc.handle('agent:withdraw', fromPageAlone(() => mainWindow?.webContents, (_e, sessionId: unknown, name: unknown) => {
    const id = String(sessionId ?? '')
    const said = activeRuns.get(id)?.said ?? earlySaid.peek(id)
    const back = said && typeof name === 'string' ? said.withdraw(name) : null
    if (back) tellSaid(id)
    return back
  }))
  // 立即发送: what waits goes to the model at once, by cutting short the request it has under way
  // (`sayNow`). From the app's own page alone, as the words themselves are: it is the person who
  // says that the model is to leave what it is at for them. It answers no question about a tool
  // call, runs nothing and stops no tool: where no request of the model's is under way, it does nothing.
  pageIpc.handle('agent:now', fromPageAlone(() => mainWindow?.webContents, (_e, sessionId: unknown) => {
    const run = activeRuns.get(String(sessionId ?? ''))
    return run ? sayNow(run) : false
  }))
  // What waits in a conversation just now, whether it can go at once and whether it is for another
  // model by now, for a page that did not follow its turn from the start. From the app's own page
  // alone, like the rest: it reads only, but what it answers with is the person's own words.
  pageIpc.handle('agent:waiting', fromPageAlone(() => mainWindow?.webContents, (_e, sessionId: unknown) => {
    const id = String(sessionId ?? '')
    const run = activeRuns.get(id)
    return { messages: (run?.said ?? earlySaid.peek(id))?.shown() ?? [], now: run ? canSayNow(run) : false, later: run ? saidLater(run) : false }
  }))

  ipcMain.handle('agent:stop', (_e, sessionId: string) => stopSession(sessionId))

  ipcMain.handle('permission:respond', (event, id: string, decision: unknown) => {
    // An answer counts from the window's own page alone: from no frame inside it, and from no other contents (page-guard.ts).
    if (!isFromPage(event, mainWindow?.webContents)) return
    // One of the three answers there are; anything else from the page answers nothing, and the question waits on.
    if (decision !== 'allow' && decision !== 'always' && decision !== 'deny') return
    permissionResolvers.get(id)?.(decision)
  })

  // What the model may do in a conversation without asking. In one that is at work it counts from
  // the next tool call, and is saved with the conversation at its next step: written into the
  // file now, it would be undone by that save. A question that already waits still waits.
  pageIpc.handle('permission:setMode', async (_e, sessionId: unknown, mode: unknown) => {
    if (!isPermissionMode(mode)) throw new Error(ui('This is not one of the permission modes.'))
    const id = String(sessionId ?? '')
    const run = activeRuns.get(id)
    if (run) {
      run.mode = mode
      return
    }
    // Work on its way to the session was handed the mode the page had when it was asked for: it takes this one up as it begins.
    if (opening.has(id)) pendingModes.set(id, mode)
    await store.updateSession(id, { permissionMode: mode })
  })
}

if (!isPrimaryInstance) {
  console.error('StarBench is already running with this data folder; switching to that window.')
  app.quit()
} else {
  // Each session Electron makes answers permissions as the window's does (page-guard.ts, E10).
  app.on('session-created', guardSession)

  // Starting the app again brings the running window forward instead.
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  void app.whenReady().then(async () => {
    const recoveryFolder = path.join(app.getPath('userData'), 'workspace-write-recovery')
    let showingRecovery = false
    const showRecovery = (): void => {
      if (showingRecovery) return
      showingRecovery = true
      void dialog.showMessageBox(forInterface(() => ({
        type: 'warning' as const, message: ui('文件写入中断，已保留恢复副本'), detail: ui('恢复文件夹里的 destination.txt 记录了文件位置。original 是写入前的完整内容，new-content 是新建文件的完整内容。请先核对，再把需要的内容复制回去。恢复后可以删除这份副本。') + '\n\n' + recoveryFolder,
        buttons: [ui('打开恢复文件夹'), ui('稍后处理')], cancelId: 1
      }))).then(({ response }) => response === 0 ? shell.openPath(recoveryFolder) : undefined)
        .catch(err => console.error('File recovery notice failed', err))
        .finally(() => { showingRecovery = false })
    }
    const workspaceWrites = new WorkspaceWrites(recoveryFolder, showRecovery)
    useWorkspaceWrites(workspaceWrites)
    setAppMenu(app.isPackaged)
    registerIpc()
    servePluginUi()
    confinePageFiles()
    // The look and the language that were chosen hold from the first thing that is shown. Settings
    // that cannot be read are no reason not to open: the window says so then (OwnFiles.tsx).
    const language = store.languageChoice()
    nativeTheme.themeSource = await store.themeChoice().catch(() => DEFAULT_THEME)
    setInterfaceLanguage(await language)
    const recovery = await workspaceWrites.hasRecovery().catch(err => {
      console.error('File recovery check failed', err)
      return false
    })
    if (recovery) showRecovery()
    // The system's buttons over the page go by the look as the page does: when another is chosen in the settings, and when the system changes its own.
    nativeTheme.on('updated', () => {
      if (mainWindow && barless(process.platform)) mainWindow.setTitleBarOverlay(windowButtons(nativeTheme.shouldUseDarkColors))
    })
    createWindow()
    // Plugins load in the background so a slow or stuck one cannot delay the window.
    pluginsReady = startPlugins()
    pluginsReady.catch((err) => console.error('[plugins] failed to start:', err))
    // Only an unreadable mcp.json rejects here; the settings page shows the same error when it is saved.
    mcp.init().catch((err) => console.error('[mcp] could not load mcp.json:', err))
    // The connectors that have a token and are switched on are connected, each once. Nothing of what is kept of them is logged.
    connectors.init().catch((err) => console.error('[connectors] could not start:', err instanceof Error ? err.message : err))
    // The memory's settings, and its commands while it is on. Read again at the first turn if this fails.
    memory.init().catch((err) => console.error('[memory] could not read its settings:', err))
    // What deleted conversations left behind, a file that another program held just then, is tried again.
    void leftBehind.again()
    // Which notes are kept to this computer is looked at now, and not with the first message: where nothing was written down of that yet, what was read up to this moment counts (memory-tightened.ts).
    void memory.tightened().catch(() => {})
    // While the app stays open it looks for a newer build again once a day has gone by, where the person lets it. The first look is asked for by the page when it is up (updates:auto).
    setInterval(() => void updates.check('app'), 6 * 60 * 60 * 1000).unref()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

/** As long as the app waits for its own git work before it quits. A merge takes a second or less, and some seconds where the files are many. */
const GIT_QUIT_MS = 30_000
/** As long as plugins and the like are given to release what they hold. */
const RELEASE_QUIT_MS = 3000

// Before exiting, the app's own git work that is under way is waited for: a git that ends with
// the app leaves the main folder in the middle of a merge, and one that goes on without the app
// finishes a merge whose record is never written down (git-work.ts says which does what).
// Meanwhile none of it is begun, and no conversation begins a call of a tool. Then plugins get a
// chance to release what they hold (child processes, files). A window that was closed is gone
// meanwhile, and starting the app again does nothing until this one has quit.
//
// Windows does not tell an app of this when it shuts down or the person logs off: nothing is
// waited for then.
const heldForNow = quitHeld(
  () => beforeQuitting(gitWork, shutdown, { gitMs: GIT_QUIT_MS, releaseMs: RELEASE_QUIT_MS }),
  () => app.quit()
)
app.on('before-quit', (event) => {
  // A copy that never started has nothing to wait for, or to release.
  if (!isPrimaryInstance) return
  // Asked to quit once more while it waits, as by the window being closed then, it goes on waiting.
  if (heldForNow()) event.preventDefault()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
