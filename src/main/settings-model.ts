// The shape of settings.json, how older shapes are brought up to date, and the changes the
// settings page can make. Nothing in this file depends on Electron or touches the disk.

import { COMPACTION_DEFAULTS, CAP_MAX, CAP_MIN, isCap, readShare } from '../shared/compaction.ts'
import { isCompressionProfile, type CompressionPreferences, type CompressionProfile } from '../shared/compression-profile.ts'
import { startingEffort } from '../shared/effort-defaults.ts'
import { cleanWorkspaceName, folderKey, folderName } from '../shared/folders.ts'
import { sendsKeySafely } from '../shared/key-address.ts'
import { isSite } from '../shared/links.ts'
import { readPicks } from '../shared/model-picks.ts'
import type { ModelPicks } from '../shared/model-picks.ts'
import { freeName } from '../shared/provider-choices.ts'
import type { EnterKey } from '../shared/shortcuts.ts'
import { DEFAULT_TEXT_SIZE, isFontChoice, isTextSize } from '../shared/text-look.ts'
import type { TextLook, TextSize } from '../shared/text-look.ts'
import { DEFAULT_THEME, isTheme } from '../shared/theme.ts'
import type { Theme } from '../shared/theme.ts'
import { CUSTOM_PROMPT_LIMIT, PROVIDER_KINDS, PROVIDER_PRESETS, isLocalAddress, isReasoningEffort } from '../shared/types.ts'
import type { ChatGptAccount, ConversationModel, CustomPrompt, ListedWorkspace, ProviderInfo, ProviderInput, ProviderKind, ReasoningEffort, Settings } from '../shared/types.ts'
import { DEFAULT_UI_LANGUAGE, isUiLanguage, languageFor } from '../shared/ui-language.ts'
import type { UiLanguage } from '../shared/ui-language.ts'
import { ui } from '../shared/ui-text.ts'
import { cutAt } from '../shared/well-formed.ts'
import { InterfaceError } from './interface-language.ts'
import { samePlace } from './real-path.ts'

export interface StoredProvider {
  id: string
  name: string
  kind: ProviderKind
  baseURL: string
  /** The model chosen last with this provider; empty until one is chosen. */
  model: string
  /** base64 of the key as the operating system encrypted it. */
  encryptedKey?: string
  /** The thinking effort chosen for each model of this provider. Models not listed use the service's default. */
  efforts?: Record<string, ReasoningEffort>
  /** The models of this provider for which faster answers were asked for. */
  fast?: string[]
  /** The models of this provider that may search the web with the service's own search tool. */
  search?: string[]
  /** The person's own instructions for this provider's models. */
  prompt?: CustomPrompt
  /** How many tokens the context of a model holds, for the models the person typed that in for. */
  windows?: Record<string, number>
  /** Which of its models show in the list of models. Absent while nothing was changed: all of them do. */
  picks?: ModelPicks
  /** Set when the provider is signed in to with a ChatGPT account instead of being given a key. */
  auth?: 'chatgpt'
  /** base64 of that sign-in (the registration, the account, the tokens) as the operating system encrypted it. */
  encryptedLogin?: string
  /** Whether that sign-in can be used for requests right now. Kept beside it so this needs no decrypting. */
  signedIn?: boolean
}

export interface StoredSettings {
  providers: StoredProvider[]
  /** The provider chosen last. It is what a new chat goes to, with the model chosen last with it. */
  activeProviderId: string
  /**
   * What messages go to while a conversation is open that goes on with a model of its own (GitHub
   * issue #2): it is laid over what was chosen last (`activeProvider`), and changes none of it
   * (`resume`). Never in the file, as the app starts with a new chat (store.ts).
   */
  resumed?: ConversationModel
  /** Folders picked as a workspace, most recent first. */
  recentWorkspaces?: string[]
  /** The names the person gave workspaces, by the key of the folder (`folderKey`). The folders keep their own names on the disk. */
  workspaceNames?: Record<string, string>
  /**
   * The workspaces the sidebar keeps while no conversation stands in them, the latest first: each
   * one the person added with the + beside 工作区, and each one whose last conversation was moved
   * away. Taken out with the workspace (`forgetWorkspace`). Absent when there is none.
   */
  listedWorkspaces?: ListedWorkspace[]
  /**
   * The folders the person said a model may read, as they were chosen. Absent in a file from
   * before the app asked: the folders in use by then count as trusted (`trustFolders` is first
   * called with them), and from then on the list is here, be it empty.
   */
  trustedFolders?: string[]
  /**
   * Where each of them led as the person said yes to it, with every link on the way followed
   * (`leadsTo` in real-path.ts), by the key of the folder (`folderKey`). A folder that leads
   * somewhere else by now is asked about again (folder-trust.ts). None for a yes from before this
   * was written down: no link may be on the way to that one, and then its own path is put here as
   * it is used (`notePlace`).
   */
  trustedPlaces?: Record<string, string>
  /** Identifies this installation to the ChatGPT sign-in. Made once; it says nothing about the person. */
  hostId?: string
  /** The note that explains ChatGPT plan usage has been shown; it is shown once. */
  chatgptWelcomed?: boolean
  /** Set, to false, when the counting of what conversations cost was switched off. Absent, the app counts. */
  stats?: false
  /** What the person changed about compacting conversations. What is not here is as the app comes (`COMPACTION_DEFAULTS`). */
  compaction?: { profile?: CompressionProfile; auto?: false; share?: number; cap?: number }
  /** The look the person chose, where it is not the one the app comes with (`DEFAULT_THEME`). Absent, the app goes by the system. */
  theme?: Exclude<Theme, typeof DEFAULT_THEME>
  /** The interface language, where it is not 简体中文. Absent, it is, as in settings from before there was a choice. A first start has that of the system (`firstSettings`). */
  uiLanguage?: Exclude<UiLanguage, typeof DEFAULT_UI_LANGUAGE>
  /** Set, to false, when conversations are no longer to be named by the model after their first turn (title.ts). Absent, they are. */
  titles?: false
  /** Set, to false, when the list of conversations no longer says under each when it was last gone on with. Absent, it does. */
  sessionTimes?: false
  /**
   * What the person changed about the look of the text (shared/text-look.ts): the size of the
   * conversation, the font of the app, the font of code. What is not here is as the app comes.
   */
  textLook?: { size?: Exclude<TextSize, typeof DEFAULT_TEXT_SIZE>; font?: string; codeFont?: string }
  /** Set when the Enter key in the message box makes a new line, and Ctrl+Enter sends. Absent, Enter sends the message. */
  enterKey?: 'newline'
  /**
   * The sites whose links in an answer open without the question first (`WebPlace.site` in
   * shared/links.ts): each one the person said "do not ask again" for, the latest first. Absent
   * when there is none.
   */
  trustedSites?: string[]
  /**
   * The repositories the person said git may be run in (main/git.ts), by their folders as they
   * were chosen, the latest first. Absent when there is none.
   */
  gitRepos?: string[]
}

/** What a ChatGPT sign-in is added as. */
const CHATGPT = { name: 'ChatGPT', kind: 'openai-responses' } as const

/**
 * Whether a provider can be used without a key: a model server on this computer or on the local
 * network asks for none.
 */
export const needsNoKey = (provider: StoredProvider): boolean => provider.auth !== 'chatgpt' && isLocalAddress(provider.baseURL)

/** Whether a key may be sent to an address: over https, or over plain http to this computer or a local-network IP address (shared/key-address.ts). */
export { sendsKeySafely }

/**
 * Why no key is saved for, nor sent to, an address that plain http would expose it on. Said to
 * the person: where they save the provider, and where a message, a compaction or the list of
 * models finds the key of a provider saved before keys were held to https. The reasons and the way
 * out are those the settings page gives under such an address (Settings.tsx).
 */
export const KEY_NEEDS_HTTPS =
  "这个服务的地址用的是 http://，又不是本机或局域网的 IP 地址，所以 API Key 不会发往这里，也不会为它保存：Key 会明文经过网络，按名字找到的电脑也可能被同一网络里的其他电脑冒充。请在设置里把地址改成 https://；局域网里的服务器可以改填它的 IP 地址。"

/**
 * Why a saved key is not used: it cannot be decrypted on this computer. Typically the settings were
 * copied from another computer or another account of Windows, whose key the system keeps apart.
 * Said to the person, wherever the key is asked for.
 */
export const KEY_UNREADABLE = "保存的 API Key 在这台电脑上解不开（设置可能是从别的电脑或别的 Windows 用户拷过来的）。在设置里重新填写这个服务的 API Key。"

/** What is sent in place of a key to a service that asks for none. */
export const NO_KEY = 'local'

/** Whether requests can be made with a provider as it is stored. */
const usable = (provider: StoredProvider): boolean =>
  provider.auth === 'chatgpt' ? Boolean(provider.signedIn && provider.encryptedLogin) : Boolean(provider.encryptedKey) || needsNoKey(provider)

const DEEPSEEK = PROVIDER_PRESETS[0]

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A custom prompt as it is kept: trimmed and no longer than allowed. Undefined when there is no text to keep. */
function readPrompt(raw: unknown): CustomPrompt | undefined {
  if (!isObject(raw)) return undefined
  const words = cutAt(text(raw.text), CUSTOM_PROMPT_LIMIT)
  return words ? { text: words, replace: raw.replace === true } : undefined
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

/** A short id made of the readable part of a name, different from the ids already taken. */
function freshId(name: string, taken: readonly string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'provider'
  let id = base
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`
  return id
}

function readProvider(raw: unknown, taken: readonly string[]): StoredProvider | null {
  if (!isObject(raw)) return null
  const kind = PROVIDER_KINDS.find((k) => k === raw.kind)
  const baseURL = text(raw.baseURL)
  if (!kind || !baseURL) return null
  const name = text(raw.name) || hostOf(baseURL) || kind
  const id = /^[a-z0-9-]{1,40}$/.test(text(raw.id)) && !taken.includes(text(raw.id)) ? text(raw.id) : freshId(name, taken)
  const efforts: Record<string, ReasoningEffort> = {}
  if (isObject(raw.efforts)) {
    for (const [model, effort] of Object.entries(raw.efforts)) {
      // "default" is what an absent entry means, so it is not kept.
      if (isReasoningEffort(effort) && effort !== 'default') efforts[model] = effort
    }
  }
  const fast = Array.isArray(raw.fast) ? [...new Set(raw.fast.filter((m): m is string => typeof m === 'string' && m !== ''))] : []
  const search = Array.isArray(raw.search) ? [...new Set(raw.search.filter((m): m is string => typeof m === 'string' && m !== ''))] : []
  const prompt = readPrompt(raw.prompt)
  const windows: Record<string, number> = {}
  if (isObject(raw.windows)) {
    for (const [model, tokens] of Object.entries(raw.windows)) if (isWindow(tokens)) windows[model] = tokens
  }
  const picks = readPicks(raw.picks)
  const common = {
    id,
    name,
    baseURL,
    model: text(raw.model),
    ...(Object.keys(efforts).length ? { efforts } : {}),
    ...(fast.length ? { fast } : {}),
    ...(search.length ? { search } : {}),
    ...(prompt ? { prompt } : {}),
    ...(Object.keys(windows).length ? { windows } : {}),
    ...(picks ? { picks } : {})
  }
  if (raw.auth === 'chatgpt') {
    // A sign-in has no key, and speaks the one format the plan can be used with.
    const login = text(raw.encryptedLogin)
    return { ...common, kind: CHATGPT.kind, auth: 'chatgpt', ...(login ? { encryptedLogin: login, ...(raw.signedIn === true ? { signedIn: true } : {}) } : {}) }
  }
  return { ...common, kind, ...(text(raw.encryptedKey) ? { encryptedKey: text(raw.encryptedKey) } : {}) }
}

/**
 * Before the app knew more than one provider, settings.json held one connection at the top
 * level. That connection becomes the first provider, with its key and its chosen effort.
 */
function fromSingleConnection(raw: Record<string, unknown>): StoredProvider {
  const baseURL = text(raw.baseURL) || DEEPSEEK.baseURL
  const model = text(raw.model) || DEEPSEEK.model
  const preset = PROVIDER_PRESETS.find((p) => hostOf(p.baseURL) === hostOf(baseURL))
  const effort = raw.reasoningEffort
  return {
    id: preset?.id ?? 'custom',
    name: preset?.name ?? (hostOf(baseURL) || 'Custom'),
    // That version spoke chat completions to whatever it was pointed at; this keeps it doing so.
    kind: 'openai-chat',
    baseURL,
    model,
    ...(text(raw.encryptedKey) ? { encryptedKey: text(raw.encryptedKey) } : {}),
    ...(isReasoningEffort(effort) && effort !== 'default' ? { efforts: { [model]: effort } } : {})
  }
}

/**
 * Turns whatever settings.json holds into valid settings: an older file is converted, a
 * hand-edited one is cleaned of what cannot be used, and a missing one becomes the defaults.
 */
export function readSettings(raw: unknown): StoredSettings {
  const source = isObject(raw) ? raw : {}
  const providers: StoredProvider[] = []
  if (Array.isArray(source.providers)) {
    for (const entry of source.providers) {
      const provider = readProvider(
        entry,
        providers.map((p) => p.id)
      )
      if (provider) providers.push(provider)
    }
  } else if ('baseURL' in source || 'model' in source || 'encryptedKey' in source) {
    providers.push(fromSingleConnection(source))
  }
  if (providers.length === 0) {
    providers.push({ id: DEEPSEEK.id, name: DEEPSEEK.name, kind: DEEPSEEK.kind, baseURL: DEEPSEEK.baseURL, model: DEEPSEEK.model })
  }
  const active = providers.find((p) => p.id === source.activeProviderId) ?? providers[0]
  const recent = Array.isArray(source.recentWorkspaces)
    ? source.recentWorkspaces.filter((dir): dir is string => typeof dir === 'string')
    : []
  const compaction = keptCompaction(isObject(source.compaction) ? source.compaction : {})
  const names = keptNames(isObject(source.workspaceNames) ? source.workspaceNames : {})
  // An empty list is kept: it says that the folders from before the app asked have been seen to.
  const trusted = Array.isArray(source.trustedFolders) ? source.trustedFolders.filter((dir): dir is string => typeof dir === 'string' && dir.trim() !== '') : undefined
  return {
    providers,
    activeProviderId: active.id,
    ...(recent.length ? { recentWorkspaces: recent } : {}),
    ...(names ? { workspaceNames: names } : {}),
    ...keptListed(source.listedWorkspaces),
    ...(trusted ? { trustedFolders: trusted } : {}),
    ...keptPlaces(isObject(source.trustedPlaces) ? Object.entries(source.trustedPlaces) : []),
    ...(/^urn:uuid:[0-9a-f-]{36}$/i.test(text(source.hostId)) ? { hostId: text(source.hostId) } : {}),
    ...(source.chatgptWelcomed === true ? { chatgptWelcomed: true } : {}),
    ...(source.stats === false ? { stats: false as const } : {}),
    ...(compaction ? { compaction } : {}),
    ...keptTheme(source.theme),
    ...keptUiLanguage(source.uiLanguage),
    ...(source.titles === false ? { titles: false as const } : {}),
    ...(source.sessionTimes === false ? { sessionTimes: false as const } : {}),
    ...keptTextLook(source.textLook),
    ...(source.enterKey === 'newline' ? { enterKey: 'newline' as const } : {}),
    ...keptSites(source.trustedSites),
    ...keptRepos(source.gitRepos)
  }
}

/**
 * Whether a service is the one the app comes with, as it comes: its own, with no key and no
 * sign-in. Nobody can talk to a model with it.
 */
const asItComes = (provider: StoredProvider): boolean => provider.id === DEEPSEEK.id && provider.baseURL === DEEPSEEK.baseURL && !provider.encryptedKey && !provider.auth

/**
 * The settings to go by, for what the file holds: undefined where there is no file, or a broken
 * one. Only those of a file from before the app asked about folders have no list of them
 * (`trustedFolders`). Such a file holds nothing by that name, and a service that the person set
 * up: the one the app comes with, as it comes, is also what an earlier version wrote where it
 * could not read the settings. Any other has a list from the start, be it empty: nothing tells
 * that the person ever said yes to a folder, and conversations also name those they took their
 * yes back from.
 */
export function fromFile(held: Record<string, unknown> | undefined): StoredSettings {
  const settings = readSettings(held)
  if (settings.trustedFolders) return settings
  const early = held !== undefined && !Object.hasOwn(held, 'trustedFolders') && settings.providers.some((provider) => !asItComes(provider))
  return early ? settings : { ...settings, trustedFolders: [] }
}

/**
 * The settings of a first start, where no file says what was chosen: as the app comes, in the
 * language of the system (`languageFor`). It is written down with the first change, and holds from
 * then on like one that was chosen.
 */
export const firstSettings = (languages: readonly string[]): StoredSettings => ({ ...fromFile(undefined), ...keptUiLanguage(languageFor(languages)) })

/** The names given to workspaces as they are written down: each as a typed one is kept, none of them empty. Undefined when there is none. */
function keptNames(raw: Record<string, unknown>): StoredSettings['workspaceNames'] {
  const names = new Map<string, string>()
  for (const [key, name] of Object.entries(raw)) {
    const clean = typeof name === 'string' ? cleanWorkspaceName(name) : ''
    if (key && clean) names.set(key, clean)
  }
  // Made of its entries, so that a key like "__proto__" is a folder like any other.
  return names.size ? Object.fromEntries(names) : undefined
}

/**
 * Gives a workspace a name of the person's own, for the lists of the app: the folder keeps its
 * name on the disk. An empty name, or the folder's own, takes a given one back. `name` arrives
 * from the page, and `windows` says how folders are told apart on this computer (`folderKey`).
 */
export function nameWorkspace(settings: StoredSettings, folder: string, name: unknown, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  if (!key) throw new Error(ui('No folder was named.'))
  const clean = typeof name === 'string' ? cleanWorkspaceName(name) : ''
  const { workspaceNames: before = {}, ...rest } = settings
  const names = keptNames({ ...before, [key]: clean === folderName(folder) ? '' : clean })
  return names ? { ...rest, workspaceNames: names } : rest
}

/**
 * Forgets a folder as a workspace: it is no longer among the remembered ones, and the name it was
 * given goes with it. Used again later, the folder starts as any folder does, by its own name.
 */
export function forgetWorkspace(settings: StoredSettings, folder: string, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  const { recentWorkspaces: remembered = [], workspaceNames: before = {}, listedWorkspaces: listed = [], trustedFolders: trusted, trustedPlaces: places = {}, gitRepos: repos, ...rest } = settings
  const recent = remembered.filter((dir) => folderKey(dir, windows) !== key)
  const names = keptNames({ ...before, [key]: '' })
  return {
    ...rest,
    ...(recent.length ? { recentWorkspaces: recent } : {}),
    ...(names ? { workspaceNames: names } : {}),
    // Nor is it kept in the list of the sidebar any longer.
    ...keptListed(listed.filter((entry) => folderKey(entry.folder, windows) !== key)),
    // The yes it was given goes too: chosen again, it is asked about like any folder.
    ...(trusted ? { trustedFolders: trusted.filter((dir) => folderKey(dir, windows) !== key) } : {}),
    ...keptPlaces(Object.entries(places).filter(([known]) => known !== key)),
    // And so does the yes to git being run in it.
    ...keptRepos((repos ?? []).filter((dir) => folderKey(dir, windows) !== key))
  }
}

/** At most this many workspaces are kept in the list without a conversation. The oldest give way. */
export const LISTED_MAX = 200

/** The listed workspaces as they are written down: each a folder and a time, each folder once as it is written, the latest first. Left out when there is none. */
function keptListed(value: unknown): Pick<StoredSettings, 'listedWorkspaces'> {
  const seen = new Set<string>()
  const kept: ListedWorkspace[] = []
  for (const entry of Array.isArray(value) ? value : []) {
    const folder = isObject(entry) && typeof entry.folder === 'string' ? entry.folder.trim() : ''
    if (!folder || seen.has(folder)) continue
    seen.add(folder)
    const at = isObject(entry) && typeof entry.at === 'number' && Number.isFinite(entry.at) && entry.at > 0 ? entry.at : 0
    kept.push({ folder, at })
  }
  kept.sort((a, b) => b.at - a.at)
  return kept.length ? { listedWorkspaces: kept.slice(0, LISTED_MAX) } : {}
}

/**
 * Keeps a folder in the list of the sidebar as a workspace while no conversation stands in it,
 * placed as of `at`: the + beside 工作区, and a workspace whose last conversation was moved away.
 * One that is in the list already stays where it is, in whichever spelling it is named again.
 */
export function listWorkspace(settings: StoredSettings, folder: string, at: number, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  if (!key) throw new Error(ui('No folder was named.'))
  const { listedWorkspaces: listed = [], ...rest } = settings
  if (listed.some((entry) => folderKey(entry.folder, windows) === key)) return settings
  return { ...rest, ...keptListed([{ folder: folder.trim(), at }, ...listed]) }
}

/** Whether the person said a model may read a folder. `windows` says how folders are told apart on this computer (`folderKey`). */
export function isTrusted(settings: Pick<StoredSettings, 'trustedFolders'>, folder: string, windows: boolean): boolean {
  const key = folderKey(folder, windows)
  return key !== '' && (settings.trustedFolders ?? []).some((dir) => folderKey(dir, windows) === key)
}

/**
 * Adds folders to those a model may read, each once, and writes the list down even when it is
 * empty: from then on it is the list that counts (see `StoredSettings.trustedFolders`).
 */
export function trustFolders(settings: StoredSettings, folders: readonly string[], windows: boolean): StoredSettings {
  const trusted = [...(settings.trustedFolders ?? [])]
  const keys = new Set(trusted.map((dir) => folderKey(dir, windows)))
  for (const folder of folders) {
    const key = typeof folder === 'string' ? folderKey(folder, windows) : ''
    if (!key || keys.has(key)) continue
    keys.add(key)
    trusted.push(folder.trim())
  }
  return { ...settings, trustedFolders: trusted }
}

/** The places of the trusted folders as they are written down: each the key of a folder and a path, none of them empty. Left out when there is none. */
function keptPlaces(entries: readonly (readonly [string, unknown])[]): Pick<StoredSettings, 'trustedPlaces'> {
  const kept = entries.filter((entry): entry is [string, string] => entry[0] !== '' && typeof entry[1] === 'string' && entry[1].trim() !== '')
  // Made of its entries, so that a key like "__proto__" is a folder like any other.
  return kept.length ? { trustedPlaces: Object.fromEntries(kept) } : {}
}

/** Where a trusted folder led as the person said yes to it, where that is written down (`trustedPlaces`). */
export function placeNoted(settings: Pick<StoredSettings, 'trustedFolders' | 'trustedPlaces'>, folder: string, windows: boolean): string | undefined {
  const places = settings.trustedPlaces ?? {}
  const key = folderKey(folder, windows)
  return isTrusted(settings, folder, windows) && Object.hasOwn(places, key) ? places[key] : undefined
}

/**
 * Writes down the person's yes to a folder that leads to `place`, the place they were shown. Where
 * they had said yes to it before and it has come to lead somewhere else, their yes to git being
 * run in it goes: what lies there now is another repository, if it is one. Without a place, the
 * folder was not there to be looked at, and what is known of it stays.
 */
export function trustFolder(settings: StoredSettings, folder: string, place: string | undefined, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  const said = isTrusted(settings, folder, windows)
  const noted = placeNoted(settings, folder, windows)
  const { trustedPlaces: places = {}, ...rest } = trustFolders(settings, [folder], windows)
  const others = Object.entries(places).filter(([known]) => known !== key)
  const now = place ?? noted
  const next: StoredSettings = { ...rest, ...keptPlaces(key && now !== undefined ? [...others, [key, now]] : others) }
  // Compared as everywhere else, and not by their keys: those leave out the space around a path, and the name of a folder can end in one.
  return said && place !== undefined && !samePlace(noted ?? folder, place, windows) ? forgetGit(next, folder, windows) : next
}

/** Writes down where a trusted folder leads, for a yes from before that was done (`trustedPlaces`). Nothing changes for any other. */
export function notePlace(settings: StoredSettings, folder: string, place: string, windows: boolean): StoredSettings {
  if (!isTrusted(settings, folder, windows) || placeNoted(settings, folder, windows) !== undefined) return settings
  return { ...settings, ...keptPlaces([...Object.entries(settings.trustedPlaces ?? {}), [folderKey(folder, windows), place]]) }
}

/** What is written down of the settings of compaction: only what differs from how the app comes. Undefined when nothing does. */
function keptCompaction(raw: Record<string, unknown>): StoredSettings['compaction'] {
  const share = typeof raw.share === 'number' ? readShare(raw.share) : COMPACTION_DEFAULTS.share
  const kept: NonNullable<StoredSettings['compaction']> = {
    ...(isCompressionProfile(raw.profile) ? { profile: raw.profile } : {}),
    ...(raw.auto === false ? { auto: false as const } : {}),
    ...(share !== COMPACTION_DEFAULTS.share ? { share } : {}),
    ...(isCap(raw.cap) ? { cap: raw.cap } : {})
  }
  return Object.keys(kept).length ? kept : undefined
}

/** Whether, and from where on, conversations are compacted by themselves. */
export function compactionOf(settings: StoredSettings): CompressionPreferences {
  const kept = settings.compaction ?? {}
  return { ...(kept.profile ? { profile: kept.profile } : {}), auto: kept.auto !== false, share: kept.share ?? COMPACTION_DEFAULTS.share, cap: kept.cap ?? null }
}

/**
 * Changes the settings of compaction. `change` arrives from the page: of the settings it
 * names those that change, and what it does not name stays. A share out of range is brought to
 * the nearest one that can be set; a cap that cannot be one is refused, so that a slip of the
 * hand does not compact every conversation at once.
 */
export function setCompaction(settings: StoredSettings, change: unknown): StoredSettings {
  if (!isObject(change)) throw new Error(ui('Nothing to change was named.'))
  const now = compactionOf(settings)
  const next: Record<string, unknown> = { ...now }
  if (change.profile !== undefined) {
    if (change.profile !== null && !isCompressionProfile(change.profile)) throw new Error(ui('无效的压缩模式。'))
    next.profile = change.profile
  }
  if (typeof change.auto === 'boolean') next.auto = change.auto
  if (change.share !== undefined) {
    if (typeof change.share !== 'number' || !Number.isFinite(change.share)) throw new Error(ui('The share of the context must be a number.'))
    next.share = readShare(change.share)
  }
  if (change.cap === null) next.cap = undefined
  else if (change.cap !== undefined) {
    if (!isCap(change.cap)) throw new Error(ui('The limit must be a whole number of tokens from {0} to {1}.', CAP_MIN, CAP_MAX))
    next.cap = change.cap
  }
  const { compaction: _dropped, ...rest } = settings
  const kept = keptCompaction(next)
  return kept ? { ...rest, compaction: kept } : rest
}

/**
 * The provider in use, with the model in use: those of the conversation on the page, or else those
 * chosen last. The former is no provider as it is kept, since that one has the model chosen last.
 */
export function activeProvider(settings: StoredSettings): StoredProvider {
  const { providers, activeProviderId, resumed } = settings
  if (resumed) {
    const brought = providers.find((p) => p.id === resumed.provider)
    if (brought) return { ...brought, model: resumed.model }
  }
  return providers.find((p) => p.id === activeProviderId) ?? providers[0]
}

/**
 * The level of thinking in use with the provider's current model: the one chosen for it, or,
 * with none chosen, the one a well-known model starts at (`startingEffort`). That one is shown
 * and sent like a chosen one. For any other model it is `default`: nothing is sent, and the
 * service decides.
 */
export function effortOf(provider: StoredProvider): ReasoningEffort {
  return provider.efforts?.[provider.model] ?? startingEffort(provider) ?? 'default'
}

/** Whether faster answers were asked for with the provider's current model. */
export function fastOf(provider: StoredProvider): boolean {
  return Boolean(provider.model) && (provider.fast?.includes(provider.model) ?? false)
}

/** Whether the provider's current model may search the web with the service's own search tool. */
export function searchOf(provider: StoredProvider): boolean {
  return Boolean(provider.model) && (provider.search?.includes(provider.model) ?? false)
}

/**
 * What the page is given: everything but the keys and tokens. `accounts` says, by provider id,
 * what the stored sign-ins hold; a ChatGPT provider that is not in it counts as signed out.
 */
export function toPublic(settings: StoredSettings, accounts: Readonly<Record<string, ChatGptAccount>> = {}): Settings {
  const describe = (p: StoredProvider): ProviderInfo => {
    const common = {
      id: p.id,
      name: p.name,
      kind: p.kind,
      baseURL: p.baseURL,
      model: p.model,
      ...(p.prompt ? { prompt: p.prompt } : {}),
      ...(p.picks ? { picks: p.picks } : {})
    }
    if (p.auth !== 'chatgpt') return { ...common, ready: usable(p), hasApiKey: Boolean(p.encryptedKey) }
    const account = accounts[p.id] ?? { signedIn: false, planUsage: false }
    return { ...common, ready: account.signedIn && account.planUsage, hasApiKey: false, auth: 'chatgpt', account }
  }
  const active = activeProvider(settings)
  // The page goes by the model in use wherever it looks at the provider in use.
  const providers = settings.providers.map((p) => describe(p.id === active.id ? active : p))
  return {
    providers,
    activeProviderId: active.id,
    kind: active.kind,
    model: active.model,
    reasoningEffort: effortOf(active),
    fastMode: fastOf(active),
    webSearch: searchOf(active),
    ready: providers.find((p) => p.id === active.id)?.ready ?? false,
    stats: settings.stats !== false,
    compaction: compactionOf(settings),
    workspaceNames: settings.workspaceNames ?? {},
    listedWorkspaces: settings.listedWorkspaces ?? [],
    trustedFolders: settings.trustedFolders ?? [],
    theme: themeOf(settings),
    uiLanguage: languageOf(settings),
    titles: settings.titles !== false,
    sessionTimes: settings.sessionTimes !== false,
    textLook: textLookOf(settings),
    enterKey: settings.enterKey === 'newline' ? 'newline' : 'send',
    trustedSites: settings.trustedSites ?? [],
    gitRepos: settings.gitRepos ?? []
  }
}

/**
 * Adds a provider, or changes the one whose id is given. `key` is the key as it will be stored:
 * a new encrypted value, null to remove the stored one, undefined to leave it alone.
 * A provider added first to a set without any key becomes the active one. The form had the model
 * in use: what it has now is in use next, and was chosen where it is another one.
 */
export function saveProvider(settings: StoredSettings, input: ProviderInput, key?: string | null): StoredSettings {
  const kind = PROVIDER_KINDS.find((k) => k === input.kind)
  if (!kind) throw new Error(ui('Unknown kind of provider.'))
  const baseURL = text(input.baseURL)
  if (!/^https?:\/\/\S+$/i.test(baseURL)) throw new Error(ui('The address must start with http:// or https://.'))
  const name = text(input.name).slice(0, 60) || hostOf(baseURL)
  const model = text(input.model).slice(0, 200)

  const existing = input.id === undefined ? undefined : settings.providers.find((p) => p.id === input.id)
  if (input.id !== undefined && !existing) throw new Error(ui('This provider no longer exists.'))

  const next: StoredProvider = {
    ...existing,
    id: existing?.id ?? freshId(name, settings.providers.map((p) => p.id)),
    name,
    kind,
    baseURL,
    model
  }
  /** Whether it is another service by now. */
  let another = false
  if (existing?.auth === 'chatgpt') {
    // Where a sign-in talks to is decided by the sign-in, and it has no key: only its name and model change here.
    next.kind = existing.kind
    next.baseURL = existing.baseURL
  } else {
    if (key === null) delete next.encryptedKey
    else if (key !== undefined) next.encryptedKey = key
    // A key goes to the host it was given for and to no other: moved to another host, the provider is left without it.
    else if (existing?.encryptedKey && hostOf(existing.baseURL) !== hostOf(baseURL)) delete next.encryptedKey
    if (next.encryptedKey && !sendsKeySafely(baseURL)) throw new InterfaceError(() => ui(KEY_NEEDS_HTTPS))
    // Another service lists other models, and what was ticked for this one says nothing of them.
    // The same goes for Gemini's own API and its OpenAI one, which call the same models differently.
    another = existing !== undefined && (hostOf(existing.baseURL) !== hostOf(baseURL) || (existing.kind === 'gemini') !== (kind === 'gemini'))
    if (another) delete next.picks
  }
  // Left as the form had it, the model of the conversation on the page was not chosen by that: the
  // one chosen last stays. Another service does not know that one, so it gets what its form has.
  const over = existing && settings.resumed?.provider === existing.id ? settings.resumed : undefined
  if (existing && over?.model === model && !another) next.model = existing.model

  const providers = existing ? settings.providers.map((p) => (p === existing ? next : p)) : [...settings.providers, next]
  const saved: StoredSettings = { ...settings, providers, ...(over ? { resumed: { ...over, model } } : {}) }
  // The first provider that can actually be used takes over from ones that cannot.
  return !existing && usable(next) && !settings.providers.some(usable) ? takeOver(saved, next.id) : saved
}

/** Puts a provider to use where none could be used, also in the place of what a conversation goes on with, unless that is a model of this one. */
function takeOver(settings: StoredSettings, id: string): StoredSettings {
  return { ...(settings.resumed?.provider === id ? settings : resume(settings, null)), activeProviderId: id }
}

/**
 * A provider as the form has it: what saving the form would keep, without keeping it. Made by
 * saving (`saveProvider`) and not by rules of its own, so that trying a provider out sends a key
 * nowhere that saving would not take it. `key` is as it is there; only that there is one counts.
 * The model is the one in the form, also where that was not chosen: it is what is tried out.
 */
export function asSaved(settings: StoredSettings, input: ProviderInput, key?: string | null): StoredProvider {
  const { providers } = saveProvider(resume(settings, null), input, key)
  // One that is added is the last.
  return providers.find((p) => p.id === input.id) ?? providers[providers.length - 1]
}

/**
 * Stores a ChatGPT sign-in: on the provider whose id is given, or on a provider added for it.
 * `login` is the sign-in as it will be stored, `ready` whether requests can be made with it,
 * `baseURL` the API it is for, and `another` set where it is another account's than the provider
 * had: each account has models of its own, so what was ticked for the one before goes. Like a
 * first key, a first sign-in that can be used becomes the provider in use.
 */
export function saveLogin(
  settings: StoredSettings,
  providerId: string | undefined,
  login: { encrypted: string; ready: boolean; baseURL: string; another?: boolean }
): { settings: StoredSettings; providerId: string } {
  const existing = providerId === undefined ? undefined : settings.providers.find((p) => p.id === providerId)
  if (providerId !== undefined && existing?.auth !== 'chatgpt') throw new Error(ui('This provider no longer exists.'))
  const base: StoredProvider = existing ?? {
    id: freshId(CHATGPT.name, settings.providers.map((p) => p.id)),
    // Each sign-in under a name of its own ("ChatGPT", "ChatGPT 2"): two of them may be of one address, the personal plan and a Team workspace, and are then told apart by nothing else until the person names them.
    name: freeName(CHATGPT.name, settings.providers),
    kind: CHATGPT.kind,
    baseURL: login.baseURL,
    model: '',
    auth: 'chatgpt'
  }
  const next: StoredProvider = { ...base, baseURL: login.baseURL, encryptedLogin: login.encrypted }
  if (login.another) delete next.picks
  if (login.ready) next.signedIn = true
  else delete next.signedIn
  const providers = existing ? settings.providers.map((p) => (p === existing ? next : p)) : [...settings.providers, next]
  const saved: StoredSettings = { ...settings, providers }
  return { settings: usable(next) && !settings.providers.some(usable) ? takeOver(saved, next.id) : saved, providerId: next.id }
}

/** Forgets a provider's ChatGPT sign-in altogether, registration included; the provider itself stays. */
export function dropLogin(settings: StoredSettings, providerId: string): StoredSettings {
  return {
    ...settings,
    providers: settings.providers.map((p) => {
      if (p.id !== providerId) return p
      const { encryptedLogin: _login, signedIn: _signedIn, ...rest } = p
      return rest
    })
  }
}

export function removeProvider(settings: StoredSettings, id: string): StoredSettings {
  const providers = settings.providers.filter((p) => p.id !== id)
  if (providers.length === settings.providers.length) return settings
  if (providers.length === 0) throw new Error(ui('The last provider cannot be removed.'))
  const stillThere = providers.some((p) => p.id === settings.activeProviderId)
  // Removing the provider in use moves on to one that can be used, if there is one.
  const fallback = providers.find(usable) ?? providers[0]
  // A provider added later can get the same id, and is another one.
  const rest = settings.resumed?.provider === id ? resume(settings, null) : settings
  return { ...rest, providers, activeProviderId: stillThere ? settings.activeProviderId : fallback.id }
}

/**
 * Gives a provider's models instructions of the person's own, or takes them away: with null, or
 * with a prompt that has no text. Whatever else is known of the provider stays as it is.
 */
export function setPrompt(settings: StoredSettings, providerId: string, prompt: unknown): StoredSettings {
  const target = settings.providers.find((p) => p.id === providerId)
  if (!target) throw new Error(ui('This provider no longer exists.'))
  const kept = readPrompt(prompt)
  const { prompt: _dropped, ...rest } = target
  const next: StoredProvider = kept ? { ...rest, prompt: kept } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === target ? next : p)) }
}

/** Keeps which of a provider's models show in the list of models, in place of what was kept. `picks` arrives over IPC and is checked here. */
export function setPicks(settings: StoredSettings, providerId: string, picks: unknown): StoredSettings {
  const target = settings.providers.find((p) => p.id === providerId)
  if (!target) throw new Error(ui('This provider no longer exists.'))
  const kept = readPicks(picks)
  const { picks: _dropped, ...rest } = target
  const next: StoredProvider = kept ? { ...rest, picks: kept } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === target ? next : p)) }
}

/** Names the model to use with a provider, without making that provider the one in use. */
export function setModel(settings: StoredSettings, providerId: string, model: string): StoredSettings {
  const chosen = text(model).slice(0, 200)
  return { ...settings, providers: settings.providers.map((p) => (p.id === providerId ? { ...p, model: chosen } : p)) }
}

/** A provider that is there, and a model that has a name, as they are kept. */
function namedModel(settings: StoredSettings, providerId: string, model: string): ConversationModel {
  const target = settings.providers.find((p) => p.id === providerId)
  if (!target) throw new Error(ui('This provider no longer exists.'))
  const chosen = text(model).slice(0, 200)
  if (!chosen) throw new Error(ui('No model was named.'))
  return { provider: target.id, model: chosen }
}

/** Makes a provider and one of its models the one messages go to: the one chosen last, which is what new chats start with. */
export function selectModel(settings: StoredSettings, providerId: string, model: string): StoredSettings {
  const chosen = namedModel(settings, providerId, model)
  return {
    ...resume(settings, null),
    providers: settings.providers.map((p) => (p.id === chosen.provider ? { ...p, model: chosen.model } : p)),
    activeProviderId: chosen.provider
  }
}

/**
 * Has messages go to the model a conversation goes on with, as that one is opened, or with null to
 * the one chosen last, as a new chat begins. The one chosen last stays what it is.
 */
export function resume(settings: StoredSettings, model: ConversationModel | null): StoredSettings {
  const { resumed: _before, ...rest } = settings
  return model ? { ...rest, resumed: namedModel(settings, model.provider, model.model) } : rest
}

/** Sets the thinking effort of the active provider's current model. */
export function setEffort(settings: StoredSettings, effort: ReasoningEffort): StoredSettings {
  const active = activeProvider(settings)
  // The effort belongs to a model; with none chosen yet there is nothing to attach it to.
  if (!active.model) return settings
  const efforts = { ...active.efforts }
  if (effort === 'default') delete efforts[active.model]
  else efforts[active.model] = effort
  const changed = ({ efforts: _dropped, ...rest }: StoredProvider): StoredProvider => (Object.keys(efforts).length ? { ...rest, efforts } : rest)
  return { ...settings, providers: settings.providers.map((p) => (p.id === active.id ? changed(p) : p)) }
}

/**
 * Takes back the level chosen for one model of one provider: the service turned it down. The
 * model is then where it starts (`effortOf`): for most that is "nothing chosen", and nothing is sent.
 */
export function dropEffortFor(settings: StoredSettings, providerId: string, model: string): StoredSettings {
  const provider = settings.providers.find((p) => p.id === providerId)
  if (!provider?.efforts || !Object.hasOwn(provider.efforts, model)) return settings
  const { [model]: _refused, ...efforts } = provider.efforts
  const { efforts: _dropped, ...rest } = provider
  const next: StoredProvider = Object.keys(efforts).length ? { ...rest, efforts } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === provider ? next : p)) }
}

/** Turns faster answers on or off for one model of one provider. */
export function setFastFor(settings: StoredSettings, providerId: string, model: string, on: boolean): StoredSettings {
  const provider = settings.providers.find((p) => p.id === providerId)
  // Like the effort, the choice belongs to a model.
  if (!provider || !model) return settings
  const others = (provider.fast ?? []).filter((m) => m !== model)
  const fast = on ? [...others, model] : others
  const { fast: _dropped, ...rest } = provider
  const next: StoredProvider = fast.length ? { ...rest, fast } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === provider ? next : p)) }
}

/** Lets one model of one provider search the web with the service's own search tool, or stops it. */
export function setSearchFor(settings: StoredSettings, providerId: string, model: string, on: boolean): StoredSettings {
  const provider = settings.providers.find((p) => p.id === providerId)
  // Like faster answers, the choice belongs to a model: what it costs differs from model to model.
  if (!provider || !model) return settings
  const others = (provider.search ?? []).filter((m) => m !== model)
  const search = on ? [...others, model] : others
  const { search: _dropped, ...rest } = provider
  const next: StoredProvider = search.length ? { ...rest, search } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === provider ? next : p)) }
}

/** A number of tokens that can be the size of a model's context. */
const isWindow = (tokens: unknown): tokens is number => typeof tokens === 'number' && Number.isInteger(tokens) && tokens >= 256 && tokens <= 100_000_000

/** How many tokens the person said the context of the provider's current model holds, if they said. */
export function windowOf(provider: StoredProvider): number | undefined {
  return provider.model ? provider.windows?.[provider.model] : undefined
}

/** Says how many tokens the context of one model of one provider holds, or with null takes that back. */
export function setWindow(settings: StoredSettings, providerId: string, model: string, tokens: number | null): StoredSettings {
  const provider = settings.providers.find((p) => p.id === providerId)
  if (!provider || !model) return settings
  if (tokens !== null && !isWindow(tokens)) throw new Error(ui('That is not a size a context can have.'))
  const windows = { ...provider.windows }
  if (tokens === null) delete windows[model]
  else windows[model] = tokens
  const { windows: _dropped, ...rest } = provider
  const next: StoredProvider = Object.keys(windows).length ? { ...rest, windows } : rest
  return { ...settings, providers: settings.providers.map((p) => (p === provider ? next : p)) }
}

/** Switches the counting of what conversations cost on or off. On is how the app comes, and is not written down. */
export function setStats(settings: StoredSettings, on: boolean): StoredSettings {
  const { stats: _dropped, ...rest } = settings
  return on ? rest : { ...rest, stats: false }
}

/** The look as it is written down: named only where it is not how the app comes. Anything a file holds that is no look is left out. */
const keptTheme = (value: unknown): Pick<StoredSettings, 'theme'> => (isTheme(value) && value !== DEFAULT_THEME ? { theme: value } : {})

/** Keeps a language in the settings file only if it is supported and differs from the default. */
const keptUiLanguage = (value: unknown): Pick<StoredSettings, 'uiLanguage'> =>
  isUiLanguage(value) && value !== DEFAULT_UI_LANGUAGE ? { uiLanguage: value } : {}

/** The interface language in use. */
export function languageOf(settings: Pick<StoredSettings, 'uiLanguage'>): UiLanguage {
  return settings.uiLanguage ?? DEFAULT_UI_LANGUAGE
}

/** The look in use: the one that was chosen, or how the app comes. */
export function themeOf(settings: Pick<StoredSettings, 'theme'>): Theme {
  return settings.theme ?? DEFAULT_THEME
}

/** Switches the naming of conversations by the model on or off. On is how the app comes, and is not written down. */
export function setTitles(settings: StoredSettings, on: boolean): StoredSettings {
  const { titles: _dropped, ...rest } = settings
  return on ? rest : { ...rest, titles: false }
}

/** Shows, or no longer shows, under each conversation in the list when it was last gone on with. Shown is how the app comes, and is not written down. */
export function setSessionTimes(settings: StoredSettings, on: boolean): StoredSettings {
  const { sessionTimes: _dropped, ...rest } = settings
  return on ? rest : { ...rest, sessionTimes: false }
}

/**
 * The look of the text as it is written down: each part only where it is not how the app comes,
 * and only where it is one the page could have chosen. A file that holds anything else loses that part.
 */
function keptTextLook(value: unknown): Pick<StoredSettings, 'textLook'> {
  const source = isObject(value) ? value : {}
  const kept: NonNullable<StoredSettings['textLook']> = {
    ...(isTextSize(source.size) && source.size !== DEFAULT_TEXT_SIZE ? { size: source.size } : {}),
    ...(isFontChoice(source.font) && source.font ? { font: source.font } : {}),
    ...(isFontChoice(source.codeFont) && source.codeFont ? { codeFont: source.codeFont } : {})
  }
  return Object.keys(kept).length ? { textLook: kept } : {}
}

/** The look of the text in use: what was chosen, and how the app comes for the rest. */
export function textLookOf(settings: Pick<StoredSettings, 'textLook'>): TextLook {
  return { size: settings.textLook?.size ?? DEFAULT_TEXT_SIZE, font: settings.textLook?.font ?? '', codeFont: settings.textLook?.codeFont ?? '' }
}

/**
 * Changes the size of the conversation, the font of the app or that of code; what the change does
 * not name stays. A font named '' is the one the app comes with again. What the page could not
 * have chosen is refused, and nothing is changed then.
 */
export function setTextLook(settings: StoredSettings, change: unknown): StoredSettings {
  if (!isObject(change)) throw new Error(ui('文字设置没有保存：收到的内容不对。'))
  const now = textLookOf(settings)
  const size = change.size === undefined ? now.size : change.size
  const font = change.font === undefined ? now.font : change.font
  const codeFont = change.codeFont === undefined ? now.codeFont : change.codeFont
  if (!isTextSize(size)) throw new Error(ui('文字设置没有保存：没有这个文字大小。'))
  if (typeof font !== 'string' || (font !== '' && !isFontChoice(font))) throw new Error(ui('文字设置没有保存：字体名称不对。'))
  if (typeof codeFont !== 'string' || (codeFont !== '' && !isFontChoice(codeFont))) throw new Error(ui('文字设置没有保存：字体名称不对。'))
  const { textLook: _dropped, ...rest } = settings
  return { ...rest, ...keptTextLook({ size, font, codeFont }) }
}

/** Has the Enter key in the message box send the message, or make a new line. Sending is how the app comes, and is not written down. */
export function setEnterKey(settings: StoredSettings, key: EnterKey): StoredSettings {
  const { enterKey: _dropped, ...rest } = settings
  return key === 'newline' ? { ...rest, enterKey: 'newline' } : rest
}

/** At most this many sites are kept: a list a person looks through and prunes by hand. The oldest give way. */
export const SITES_MAX = 200

/** The sites as they are written down: each a site and nothing more (`isSite`), each once. Left out when there is none. */
function keptSites(value: unknown): Pick<StoredSettings, 'trustedSites'> {
  const sites = [...new Set((Array.isArray(value) ? value : []).filter(isSite))].slice(0, SITES_MAX)
  return sites.length ? { trustedSites: sites } : {}
}

/** Whether the links of a site open without the question first. */
export function trustsSite(settings: Pick<StoredSettings, 'trustedSites'>, site: string): boolean {
  return (settings.trustedSites ?? []).includes(site)
}

/** Keeps the person's "do not ask again" for a site: its links open without the question from now on. `site` arrives over IPC and is checked here. */
export function trustSite(settings: StoredSettings, site: unknown): StoredSettings {
  if (!isSite(site)) throw new Error(ui('This is not the address of a site.'))
  const { trustedSites: before, ...rest } = settings
  return { ...rest, ...keptSites([site, ...(before ?? [])]) }
}

/** Takes that back: the links of the site ask again. A site that was not kept changes nothing. */
export function forgetSite(settings: StoredSettings, site: unknown): StoredSettings {
  const { trustedSites: before, ...rest } = settings
  return { ...rest, ...keptSites((before ?? []).filter((kept) => kept !== site)) }
}

/** At most this many repositories are kept as ones git may be run in. The oldest give way. */
export const GIT_REPOS_MAX = 100

/** The repositories as they are written down: each a folder named in full, each once as it is written. Left out when there is none. */
function keptRepos(value: unknown): Pick<StoredSettings, 'gitRepos'> {
  const folders = (Array.isArray(value) ? value : []).filter((dir): dir is string => typeof dir === 'string' && dir.trim() !== '').map((dir) => dir.trim())
  const repos = [...new Set(folders)].slice(0, GIT_REPOS_MAX)
  return repos.length ? { gitRepos: repos } : {}
}

/** Whether the person said git may be run in a repository. `windows` says how folders are told apart on this computer (`folderKey`). */
export function allowsGit(settings: Pick<StoredSettings, 'gitRepos'>, folder: string, windows: boolean): boolean {
  const key = folderKey(folder, windows)
  return key !== '' && (settings.gitRepos ?? []).some((dir) => folderKey(dir, windows) === key)
}

/**
 * Keeps the person's yes to git being run in a repository (main/git.ts). Only for a folder they
 * said a model may read: the one is asked on top of the other, never in its place.
 */
export function allowGit(settings: StoredSettings, folder: string, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  if (!key) throw new Error(ui('No folder was named.'))
  if (!isTrusted(settings, folder, windows)) throw new Error(ui('This folder has not been trusted yet. Git is allowed only in a folder a model may read.'))
  const { gitRepos: before, ...rest } = settings
  return { ...rest, ...keptRepos([folder.trim(), ...(before ?? []).filter((dir) => folderKey(dir, windows) !== key)]) }
}

/** Takes that back: the next worktree in the repository asks again. A folder that was not kept changes nothing. */
export function forgetGit(settings: StoredSettings, folder: string, windows: boolean): StoredSettings {
  const key = folderKey(folder, windows)
  const { gitRepos: before, ...rest } = settings
  return { ...rest, ...keptRepos((before ?? []).filter((dir) => folderKey(dir, windows) !== key)) }
}

/** Chooses the look of the app: dark, light, or as the system is set. `theme` is checked here, since it arrives over IPC. */
export function setTheme(settings: StoredSettings, theme: unknown): StoredSettings {
  if (!isTheme(theme)) throw new Error(ui('Unknown look of the app.'))
  const { theme: _dropped, ...rest } = settings
  return { ...rest, ...keptTheme(theme) }
}

/** Chooses the interface language. The value is checked here because it arrives over IPC. */
export function setUiLanguage(settings: StoredSettings, language: unknown): StoredSettings {
  if (!isUiLanguage(language)) throw new Error(ui('Unknown interface language.'))
  const { uiLanguage: _previous, ...rest } = settings
  return { ...rest, ...keptUiLanguage(language) }
}

/** Turns faster answers on or off for the active provider's current model. */
export function setFast(settings: StoredSettings, on: boolean): StoredSettings {
  const active = activeProvider(settings)
  return setFastFor(settings, active.id, active.model, on)
}

/** Lets the active provider's current model search the web with the service's own search tool, or stops it. */
export function setSearch(settings: StoredSettings, on: boolean): StoredSettings {
  const active = activeProvider(settings)
  return setSearchFor(settings, active.id, active.model, on)
}
