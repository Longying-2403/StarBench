// The settings and the conversations while another program holds their files, where the files are
// broken, and where there are none (main/store.ts): nothing is lost, nothing is taken for never
// having been chosen, and no folder is trusted that the person did not say yes to.
// The real store, with a stand-in for what it has of Electron. Each case has a store of its own,
// as if the app had just been started, and a data folder of its own.
// Run with: node --test test/kept-settings.test.ts
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, promises, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { afterEach, test } from 'node:test'
import { startAttempt } from '../src/main/chatgpt/login.ts'
import { FILE_WAITS } from '../src/main/json-file.ts'
import { NOT_SAVED, SESSION_BROKEN, SESSION_HELD, notKept, notRead, notSaved } from '../src/shared/own-files.ts'
import { startFakeChatGpt } from './fake-chatgpt.ts'
import { hold, onlyWindows, watchWrites } from './kept-hold.ts'
import { tempFolderSync } from './temp-folders.ts'

const base = tempFolderSync('starbench-kept-')

let userData = base
/** The languages the system is set to, and how often the app has asked for them. */
let languages = ['zh-Hans-CN']
let asked = 0
Object.assign(globalThis, { keptSettingsTest: () => userData, keptSettingsLanguages: () => (asked++, languages) })
const electron = `
export const app = { getPath: () => globalThis.keptSettingsTest(), getPreferredSystemLanguages: () => globalThis.keptSettingsLanguages() }
export const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  // A test can have the sealing of a key take as long as it likes, as the system can.
  encryptStringAsync: async (text) => (await globalThis.keptSettingsSealing?.(), Buffer.from(text)),
  decryptStringAsync: async (bytes) => ({ result: Buffer.from(bytes).toString('utf8'), shouldReEncrypt: false })
}`
registerHooks({
  resolve: (name, context, next) => (name === 'electron' ? { url: 'stand-in:electron', format: 'module', shortCircuit: true } : next(name, context)),
  load: (url, context, next) => (url === 'stand-in:electron' ? { format: 'module', source: electron, shortCircuit: true } : next(url, context))
})

type Store = typeof import('../src/main/store.ts')
let starts = 0

/** The data folder of the app in one case. */
class Profile {
  readonly dir = mkdtempSync(path.join(base, 'p'))
  readonly settings = path.join(this.dir, 'settings.json')
  /** Two folders, one the person said yes to, and one they took their yes back from. */
  readonly kept = path.join(this.dir, 'kept')
  readonly takenBack = path.join(this.dir, 'taken back')
  readonly told: string[] = []

  constructor() {
    for (const folder of [this.kept, this.takenBack, path.join(this.dir, 'sessions')]) mkdirSync(folder)
  }

  /** Settings with two services and their keys, and other choices, as the app writes them. */
  chosen(): Record<string, unknown> {
    const service = (id: string) => ({ id, name: `Service ${id}`, kind: 'openai-chat', baseURL: `https://${id}.example/v1`, model: `${id}-model`, encryptedKey: Buffer.from(`made up ${id}`).toString('base64') })
    return { providers: [service('one'), service('two')], activeProviderId: 'two', recentWorkspaces: [this.kept], trustedFolders: [this.kept], theme: 'dark', titles: false }
  }

  write(settings: unknown = this.chosen()): void {
    writeFileSync(this.settings, typeof settings === 'string' ? settings : JSON.stringify(settings, null, 2))
  }

  read(): Record<string, unknown> {
    return JSON.parse(readFileSync(this.settings, 'utf8')) as Record<string, unknown>
  }

  session(id: string, more: Record<string, unknown> = {}): string {
    const file = path.join(this.dir, 'sessions', `${id}.json`)
    const messages = [
      { role: 'user', content: 'what was said before' },
      { role: 'assistant', content: 'and what was answered' }
    ]
    writeFileSync(file, JSON.stringify({ id, title: id, workspace: this.kept, updatedAt: 1000, messages, ...more }))
    return file
  }

  /** The app as it has just been started with this folder. */
  async start(): Promise<Store> {
    userData = this.dir
    const store = (await import(`../src/main/store.ts?start=${++starts}`)) as Store
    store.tellOfFiles({
      broken: (kept, restored) => this.told.push(`${restored ? 'restored' : 'begun anew'}: ${path.basename(kept).replace(/\d{4}-\d\d-\d\d-\d{6}(-\d+)?/, 'then')}`),
      missing: (sessions) => this.told.push(`missing: ${sessions}`),
      listable: () => this.told.push('listable')
    })
    return store
  }

  /** The files beside settings.json that begin like it. */
  beside(): string[] {
    return readdirSync(this.dir).filter((name) => name.startsWith('settings') && name !== 'settings.json')
  }
}

const names = (folders: unknown): string[] => (folders as string[]).map((folder) => path.basename(folder))
const said = (message: string) => (err: unknown) => err instanceof Error && err.message === message
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const usual = { ...FILE_WAITS }
afterEach(() => {
  Object.assign(FILE_WAITS, usual)
  languages = ['zh-Hans-CN']
})
/** For what is held until the app has given up: it does so sooner. What it does then is the same. */
const giveUpSoon = (store?: Store): void => {
  Object.assign(FILE_WAITS, { held: 300, broken: 50 })
  if (store) Object.assign(store.SESSION_WAITS, { one: 300, list: 100, again: 100 })
}
/** Waits until something holds, which is up to the app. */
async function until(holds: () => boolean): Promise<void> {
  while (!holds()) await sleep(20)
}

test('a legacy save preserves only the chosen profile, including classic and explicit reset', async () => {
  const p = new Profile()
  p.write()
  const file = path.join(p.dir, 'compaction-profile.json')
  for (const profile of ['verified', 'classic', null] as const) {
    await (await p.start()).setCompaction({ profile, share: .62 })
    if (profile) assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { version: 1, profile })
    else assert.equal(existsSync(file), false)
    p.write({ ...p.chosen(), compaction: { auto: false, cap: 8000, share: .72 } })
    const store = await p.start()
    assert.deepEqual(await store.compactionSettings(), { auto: false, cap: 8000, share: .72, ...(profile ? { profile } : {}) })
    await store.setTitles(true)
    assert.equal((p.read().compaction as { profile?: string }).profile, profile ?? undefined)
  }
})

test('a backup cannot override a primary choice, malformed settings or a new profile', async () => {
  const p = new Profile()
  const file = path.join(p.dir, 'compaction-profile.json')
  writeFileSync(file, JSON.stringify({ version: 1, profile: 'verified' }))
  for (const value of [{}, { ...p.chosen(), compaction: { profile: 'invalid' } }]) {
    p.write(value)
    assert.equal((await (await p.start()).compactionSettings()).profile, undefined)
  }
  p.write({ ...p.chosen(), compaction: { profile: 'classic' } })
  assert.equal((await (await p.start()).compactionSettings()).profile, 'classic')
  p.write()
  for (const bad of ['', '{', '{"version":2,"profile":"verified"}', '{"version":1,"profile":"other"}']) {
    writeFileSync(file, bad)
    assert.equal((await (await p.start()).compactionSettings()).profile, undefined)
  }
})

test('a failed primary save does not commit a replacement profile', async t => {
  const p = new Profile()
  p.write()
  const store = await p.start()
  await store.setCompaction({ profile: 'verified' })
  p.write()
  watchWrites(t, 'settings.json', () => { throw new Error('write refused') })
  await assert.rejects(store.setCompaction({ profile: null }))
  assert.equal((await (await p.start()).compactionSettings()).profile, 'verified')
})

test('settings that are held as the app starts are waited for, and nothing of them is lost', onlyWindows, async () => {
  for (const ms of [300, 700, 3000]) {
    const profile = new Profile()
    profile.write()
    profile.session('archived', { workspace: profile.takenBack, archived: true })
    const free = hold(profile.settings)
    setTimeout(free, ms)
    const store = await profile.start()
    const shown = await store.getSettings()
    assert.deepEqual([shown.activeProviderId, shown.theme, shown.providers.length, names(shown.trustedFolders)], ['two', 'dark', 2, ['kept']], `held for ${ms} ms`)
    assert.deepEqual([await store.trusts(profile.kept), await store.trusts(profile.takenBack)], [true, false])
    await store.setTitles(true)
    const { titles: _changed, ...rest } = profile.chosen()
    assert.deepEqual(profile.read(), rest, 'but for what was changed, the file is as it was')
    assert.deepEqual([profile.told, profile.beside()], [[], []])
  }
})

test('settings that are held only until the app would write them are never written over', onlyWindows, async (t) => {
  giveUpSoon()
  let free = (): void => {}
  let writes = 0
  watchWrites(t, 'settings.json', () => {
    writes++
    free()
  })
  // As the app starts, which by itself writes nothing, and with a change that is asked for then.
  const profile = new Profile()
  profile.write()
  profile.session('archived', { workspace: profile.takenBack, archived: true })
  free = hold(profile.settings)
  const store = await profile.start()
  const asked = await Promise.allSettled([store.getSettings(), store.setTheme('light'), store.rememberWorkspace(profile.takenBack), store.trusts(profile.takenBack), store.signInHostId()])
  assert.deepEqual([asked.map((one) => one.status), writes], [asked.map(() => 'rejected'), 0])
  free()
  assert.deepEqual(profile.read(), profile.chosen())

  // While it runs: what another program wrote there since counts, and not what the app knows.
  await store.getSettings()
  const edited = { ...profile.chosen(), titles: undefined, trustedFolders: [] }
  profile.write(edited)
  free = hold(profile.settings)
  await assert.rejects(store.setTheme('light'), said(notSaved('settings')))
  free()
  assert.deepEqual([profile.read(), writes], [JSON.parse(JSON.stringify(edited)), 0])
  assert.equal((await store.setTheme('light')).theme, 'light')
  assert.deepEqual([profile.read(), writes], [JSON.parse(JSON.stringify({ ...edited, theme: 'light' })), 1])
})

test('while they cannot be read, nothing else is gone by or written, and they count once they can be', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const before = readFileSync(profile.settings)
  profile.session('archived', { workspace: profile.takenBack, archived: true })
  const free = hold(profile.settings)
  const store = await profile.start()
  giveUpSoon()
  try {
    const refused = await Promise.allSettled([
      store.getSettings(),
      store.getConnection(),
      store.resumeModel(null),
      store.trusts(profile.kept),
      store.trusts(profile.takenBack),
      store.allowsGit(profile.kept),
      store.countsStats(),
      store.listWorkspaces(),
      store.themeChoice()
    ])
    assert.deepEqual(
      refused.map((one) => one.status === 'rejected' && (one.reason as Error).message.startsWith(notRead('settings'))),
      refused.map(() => true)
    )
    await assert.rejects(store.setTheme('light'), said(notSaved('settings')))
    await assert.rejects(store.signInHostId())
  } finally {
    free()
  }
  assert.ok(readFileSync(profile.settings).equals(before))
  assert.deepEqual(readdirSync(profile.dir).sort(), ['kept', 'sessions', 'settings.json', 'taken back'])

  assert.deepEqual(names((await store.getSettings()).trustedFolders), ['kept'])
  assert.equal((await store.getConnection())?.provider, 'two')
  assert.ok(readFileSync(profile.settings).equals(before), 'and nothing was written')
})

test('a setting that is changed while they are held waits, or is refused, and everything else stays', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const store = await profile.start()
  await store.getSettings()
  for (const [i, ms] of [300, 700, 3000].entries()) {
    setTimeout(hold(profile.settings), ms)
    const theme = (['light', 'system', 'light'] as const)[i]
    assert.equal((await store.setTheme(theme)).theme, theme)
    const { theme: _changed, ...rest } = profile.read()
    const { theme: _before, ...chosen } = profile.chosen()
    assert.deepEqual(rest, chosen, `held for ${ms} ms`)
  }

  // Held for good: the change is refused, and what goes by the settings goes on.
  giveUpSoon()
  const before = readFileSync(profile.settings)
  for (const how of ['alone', 'shared'] as const) {
    const free = hold(profile.settings, how)
    try {
      const refused = assert.rejects(store.setTheme('dark'), said(notSaved('settings')))
      assert.equal((await store.getConnection())?.provider, 'two')
      assert.deepEqual([await store.trusts(profile.kept), await store.trusts(profile.takenBack)], [true, false])
      assert.equal((await store.resumeModel({ provider: 'one', model: 'of a conversation' })).model, 'of a conversation')
      await refused
      assert.equal((await store.getSettings()).theme, 'light', 'what was refused does not count')
      assert.equal((await store.resumeModel(null)).activeProviderId, 'two')
    } finally {
      free()
    }
    assert.ok(readFileSync(profile.settings).equals(before), how)
  }
  assert.equal((await store.setTheme('dark')).theme, 'dark')
  assert.deepEqual([profile.told, profile.beside()], [[], []])
})

test('broken settings are kept, told of once, and begun anew with no folder trusted, now and at the next start', async () => {
  giveUpSoon()
  const half = JSON.stringify(new Profile().chosen(), null, 2)
  for (const text of [half.slice(0, Math.floor(half.length * 0.8)), '', String.fromCharCode(0).repeat(half.length), `[${half}]`, 'null']) {
    const profile = new Profile()
    profile.write(text)
    profile.session('open', { workspace: profile.takenBack })
    profile.session('archived', { workspace: profile.takenBack, archived: true })
    const store = await profile.start()
    // As the page asks, all at once. A conversation's model is switched to in line with the changes.
    const [, shown] = await Promise.all([store.resumeModel(null), store.getSettings(), store.themeChoice(), store.trusts(profile.takenBack)])
    assert.deepEqual([shown.providers.map((p) => p.id), shown.theme, shown.trustedFolders], [['deepseek'], 'system', []])
    assert.equal(await store.trusts(profile.takenBack), false)
    assert.deepEqual(profile.told, ['begun anew: settings.broken-then.json'])
    const [beside, ...more] = profile.beside()
    assert.deepEqual(more, [])
    assert.equal(readFileSync(path.join(profile.dir, beside), 'utf8'), text)
    await store.setTheme('light')
    assert.deepEqual(profile.read().trustedFolders, [])

    const next = await profile.start()
    assert.deepEqual([(await next.getSettings()).theme, (await next.getSettings()).trustedFolders], ['light', []])
    assert.equal(await next.trusts(profile.takenBack), false)
    assert.equal(profile.told.length, 1, 'nothing is found broken twice')
    assert.deepEqual(profile.beside(), [beside])
  }
})

test('where they break or go while the app runs, what it knew of them is written again', async () => {
  giveUpSoon()
  const profile = new Profile()
  profile.write()
  const store = await profile.start()
  await store.getSettings()
  await store.resumeModel({ provider: 'one', model: 'of a conversation' })
  for (const [i, spoil] of [(): void => profile.write('{ "providers": ['), (): void => profile.write(''), (): void => rmSync(profile.settings)].entries()) {
    spoil()
    // It is enough that something goes by them.
    const shown = await store.getSettings()
    assert.deepEqual([shown.activeProviderId, shown.model, shown.theme, names(shown.trustedFolders)], ['one', 'of a conversation', 'dark', ['kept']], `spoilt as number ${i}`)
    await until(() => {
      try {
        return Boolean(profile.read())
      } catch {
        return false
      }
    })
    assert.deepEqual(profile.read(), profile.chosen())
  }
  assert.deepEqual(profile.told, ['restored: settings.broken-then.json', 'restored: settings.broken-then.json'])
  assert.deepEqual(profile.beside().map((name) => readFileSync(path.join(profile.dir, name), 'utf8')).sort(), ['', '{ "providers": ['])

  // So it is where a change is what comes next.
  profile.write('{')
  await store.setTheme('light')
  assert.deepEqual(profile.read(), { ...profile.chosen(), theme: 'light' })
  assert.equal(profile.told.length, 3)

  // What another program wrote there counts, as ever.
  profile.write({ ...profile.chosen(), theme: 'light', titles: undefined })
  assert.equal((await store.getSettings()).titles, true)
})

test('broken settings that cannot be replaced yet are kept, and the app goes on with its defaults until they can be', onlyWindows, async (t) => {
  let writes = 0
  watchWrites(t, 'settings.json', () => writes++)
  const profile = new Profile()
  profile.write('{ "providers": [')
  const free = hold(profile.settings, 'shared')
  const store = await profile.start()
  giveUpSoon()
  try {
    for (let n = 0; n < 5; n++) assert.deepEqual((await store.getSettings()).trustedFolders, [])
    assert.equal(writes, 1, 'and it does not try to write them each time')
    await assert.rejects(store.setTheme('light'), said(notSaved('settings')))
    assert.equal(readFileSync(profile.settings, 'utf8'), '{ "providers": [')
  } finally {
    free()
  }
  assert.equal((await store.setTheme('light')).theme, 'light')
  assert.equal(profile.read().theme, 'light')
  assert.deepEqual(profile.told, ['begun anew: settings.broken-then.json'])
  assert.equal(profile.beside().length, 1)
})

test('broken settings that cannot be kept are left as they are, and not gone on without', async (t) => {
  giveUpSoon()
  const profile = new Profile()
  profile.write('{ "providers": [')
  profile.session('open', { workspace: profile.takenBack })
  const store = await profile.start()
  const { open } = promises
  const full = t.mock.method(promises, 'open', (...given: Parameters<typeof open>) =>
    String(given[0]).includes('.broken-') ? Promise.reject(Object.assign(new Error('the disk is full'), { code: 'ENOSPC' })) : open(...given)
  )
  const why = notKept('settings', 'the disk is full')
  await assert.rejects(store.getSettings(), said(why))
  await assert.rejects(store.trusts(profile.takenBack), said(why))
  await assert.rejects(store.setTheme('light'), said(NOT_SAVED + why))
  assert.equal(readFileSync(profile.settings, 'utf8'), '{ "providers": [')
  assert.deepEqual([profile.told, profile.beside()], [[], []])
  full.mock.restore()
  assert.deepEqual((await store.getSettings()).trustedFolders, [])
  assert.deepEqual([profile.told, profile.beside().length], [['begun anew: settings.broken-then.json'], 1])
})

test('with no settings, no folder of a conversation is trusted, neither at the first start nor at the next', async () => {
  const profile = new Profile()
  profile.session('open', { workspace: profile.kept })
  profile.session('archived', { workspace: profile.takenBack, archived: true })
  for (const change of [false, true]) {
    const store = await profile.start()
    assert.deepEqual((await store.getSettings()).trustedFolders, [])
    assert.deepEqual([await store.trusts(profile.kept), await store.trusts(profile.takenBack)], [false, false])
    if (change) await store.setTheme('dark')
    else assert.throws(() => profile.read(), { code: 'ENOENT' }, 'nothing is written that nobody asked for')
  }
  assert.deepEqual(profile.read().trustedFolders, [])
  const store = await profile.start()
  assert.deepEqual((await store.getSettings()).trustedFolders, [])
  assert.equal(await store.trusts(profile.takenBack), false)
  assert.deepEqual([profile.told, profile.beside()], [[], []])
})

test('a first start is in the language of the system, which is kept with the first thing that is chosen', async () => {
  for (const [system, uiLanguage] of [[['en-US', 'zh-Hans-CN'], 'en'], [['zh-Hant-TW'], 'zh-Hant'], [['ja'], 'en'], [['zh-Hans-CN', 'en-US'], 'zh-CN']] as const) {
    languages = [...system]
    asked = 0
    const profile = new Profile()
    const store = await profile.start()
    assert.deepEqual([await store.languageChoice(), (await store.getSettings()).uiLanguage], [uiLanguage, uiLanguage])
    assert.equal(existsSync(profile.settings), false, 'nothing is written for that')
    // It stays with that language while it runs, whatever the system is set to meanwhile.
    languages = ['zh-Hant-HK']
    assert.deepEqual([(await store.getSettings()).uiLanguage, asked], [uiLanguage, 1])
    assert.equal((await store.setTheme('dark')).uiLanguage, uiLanguage)

    const next = await profile.start()
    assert.deepEqual([await next.languageChoice(), (await next.getSettings()).uiLanguage, asked], [uiLanguage, uiLanguage, 1], 'the system is not asked again')
  }
})

test('settings that are there keep their language, whatever the system is set to', async () => {
  languages = ['en-US']
  asked = 0
  // From an earlier version, used in 简体中文: no language is named in them.
  const profile = new Profile()
  profile.write()
  const store = await profile.start()
  assert.deepEqual([await store.languageChoice(), (await store.getSettings()).uiLanguage], ['zh-CN', 'zh-CN'])
  assert.equal((await store.setTheme('light')).uiLanguage, 'zh-CN')
  assert.equal((await (await profile.start()).getSettings()).uiLanguage, 'zh-CN')
  assert.equal(asked, 0)

  // Where the first start was in English, and 简体中文 is chosen then, it holds as well.
  const other = new Profile()
  const first = await other.start()
  assert.equal((await first.getSettings()).uiLanguage, 'en')
  assert.equal((await first.setUiLanguage('zh-CN')).uiLanguage, 'zh-CN')
  assert.equal((await first.getSettings()).uiLanguage, 'zh-CN')
  assert.equal((await (await other.start()).getSettings()).uiLanguage, 'zh-CN')
})

test('while the settings cannot be read, the window speaks the language of the system, and theirs once they can be', onlyWindows, async () => {
  giveUpSoon()
  languages = ['en-US']
  const profile = new Profile()
  profile.write()
  const free = hold(profile.settings)
  const store = await profile.start()
  try {
    assert.equal(await store.languageChoice(), 'en')
    await assert.rejects(store.getSettings())
  } finally {
    free()
  }
  assert.deepEqual([await store.languageChoice(), (await store.getSettings()).uiLanguage], ['zh-CN', 'zh-CN'])
  assert.deepEqual(profile.read(), profile.chosen(), 'nothing of it is written')
})

test('broken settings that nothing is known of are begun anew in the language of the system', async () => {
  giveUpSoon()
  languages = ['en-US']
  for (const begin of [(store: Store) => store.getSettings(), (store: Store) => store.setTheme('dark')]) {
    const profile = new Profile()
    profile.write('{ "theme": ')
    const store = await profile.start()
    assert.equal((await begin(store)).uiLanguage, 'en')
    assert.equal(profile.read().uiLanguage, 'en')
  }
  // Those the app knew are written again as they were.
  const profile = new Profile()
  profile.write()
  const store = await profile.start()
  await store.getSettings()
  profile.write('{ "theme": ')
  assert.equal((await store.setTheme('light')).uiLanguage, 'zh-CN')
})

test('settings from before the app asked about folders have those in use trusted, once, as ever', async () => {
  const earliest = { baseURL: 'https://one.example/v1', model: 'm', encryptedKey: 'AAAA' }
  // A service the person set up: one with a key or a sign-in, also the one the app comes with, or another one, also with no key (as on their own computer).
  const own = (provider: Record<string, unknown>) => (profile: Profile) => ({ providers: [provider], recentWorkspaces: [profile.kept] })
  for (const early of [
    (profile: Profile) => ({ ...profile.chosen(), trustedFolders: undefined }),
    (profile: Profile) => ({ ...earliest, recentWorkspaces: [profile.kept] }),
    (profile: Profile) => ({ baseURL: 'https://api.deepseek.com', model: 'deepseek-chat', encryptedKey: 'AAAA', recentWorkspaces: [profile.kept] }),
    own({ ...LEFT_BY_R14.providers[0], encryptedKey: 'AAAA' }),
    own({ id: 'chatgpt', name: 'ChatGPT', kind: 'openai-responses', baseURL: 'https://chatgpt.com/backend-api/codex', model: 'm', auth: 'chatgpt' }),
    own({ id: 'local', name: 'Local', kind: 'openai-chat', baseURL: 'http://127.0.0.1:11434/v1', model: 'm' }),
    own({ ...LEFT_BY_R14.providers[0], baseURL: 'http://127.0.0.1:8080/v1' }),
    own({ ...LEFT_BY_R14.providers[0], auth: 'chatgpt' })
  ]) {
    const profile = new Profile()
    profile.write(early(profile))
    profile.session('open', { workspace: profile.takenBack })
    const store = await profile.start()
    assert.deepEqual(names((await store.getSettings()).trustedFolders), ['kept', 'taken back'])
    assert.deepEqual([await store.trusts(profile.kept), await store.trusts(profile.takenBack)], [true, true])
    assert.deepEqual(names(profile.read().trustedFolders), ['kept', 'taken back'])
    // Taken back since, it stays that way, whatever conversations say.
    await store.forgetWorkspace(profile.takenBack)
    assert.deepEqual(names((await (await profile.start()).getSettings()).trustedFolders), ['kept'])
  }
})

/** What r.14 made of settings it could not read (`readSettings(null)`), as it wrote that down where it was ended before it wrote down which folders are trusted. */
const LEFT_BY_R14 = { providers: [{ id: 'deepseek', name: 'DeepSeek', kind: 'openai-chat', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash' }], activeProviderId: 'deepseek' }

test('settings that only look as if they were from back then have no folder trusted', async () => {
  // The service the app comes with, with no key and no sign-in: written by an earlier version where it could not read the settings, or never set up.
  const asItComes = [
    LEFT_BY_R14,
    { ...LEFT_BY_R14, recentWorkspaces: [path.join(base, 'any')], theme: 'dark' },
    { providers: [{ ...LEFT_BY_R14.providers[0], model: 'another-model' }] },
    { baseURL: 'https://api.deepseek.com', model: 'deepseek-chat' },
    { model: 'deepseek-chat' },
    { providers: [{ kind: 'openai-chat' }] }
  ]
  for (const odd of [{}, { theme: 'dark' }, { providers: [] }, { providers: {} }, { baseURL: 5 }, ...asItComes, ...[null, 'all', {}, 1].map((list) => ({ ...new Profile().chosen(), trustedFolders: list }))]) {
    const profile = new Profile()
    profile.write(odd)
    profile.session('open', { workspace: profile.takenBack })
    const store = await profile.start()
    assert.deepEqual((await store.getSettings()).trustedFolders, [], JSON.stringify(odd).slice(0, 60))
    assert.equal(await store.trusts(profile.takenBack), false)
  }
})

test('the folders in use are seen to the next time, where that could not be written down', onlyWindows, async () => {
  const profile = new Profile()
  profile.write({ ...profile.chosen(), trustedFolders: undefined })
  const free = hold(profile.settings, 'shared')
  const store = await profile.start()
  giveUpSoon()
  try {
    assert.deepEqual((await store.getSettings()).trustedFolders, [], 'until then each of them is asked about')
  } finally {
    free()
  }
  assert.deepEqual(names((await store.getSettings()).trustedFolders), ['kept'])
})

test('a ChatGPT sign-in is not renewed while it could not be stored, as the tokens before it would be used up', onlyWindows, async () => {
  const fake = await startFakeChatGpt()
  try {
    const profile = new Profile()
    profile.write()
    process.env.STARBENCH_SIGNIN_TEST_SERVER = fake.origin
    const store = await profile.start()
    delete process.env.STARBENCH_SIGNIN_TEST_SERVER
    const renewed = (): number => fake.asked('/api/accounts/oauth/token').filter((asked) => asked.body.grant_type === 'refresh_token').length
    fake.knobs.accessLifetime = 60
    const attempt = await startAttempt({ service: store.signInService, hostId: await store.signInHostId(), port: 0, openBrowser: () => {} })
    await fake.browse(attempt.url)
    const id = (await store.saveSignIn(undefined, await attempt.result)).providerId
    const token = async (): Promise<string | undefined> => (await store.getConnection(id))?.apiKey

    // About to run out: what is in hand does until they can be stored.
    const first = JSON.stringify(profile.read())
    giveUpSoon()
    for (const how of ['alone', 'shared'] as const) {
      const free = hold(profile.settings, how)
      try {
        assert.match((await token()) ?? '', /^at_/)
        assert.equal(renewed(), 0, how)
      } finally {
        free()
      }
    }
    assert.equal(JSON.stringify(profile.read()), first)
    const before = await token()
    assert.equal(renewed(), 1)

    // Run out: nothing is asked for that would be lost, and it is renewed once it can be stored.
    fake.knobs.accessLifetime = 1
    assert.notEqual(await token(), before)
    assert.equal(renewed(), 2)
    await sleep(1100)
    fake.knobs.accessLifetime = 3600
    for (const how of ['alone', 'shared'] as const) {
      const free = hold(profile.settings, how)
      try {
        await assert.rejects(token(), (err) => err instanceof Error && err.message.includes(notSaved('settings')))
        assert.equal(renewed(), 2, how)
      } finally {
        free()
      }
    }
    const last = await token()
    assert.equal(renewed(), 3)
    assert.equal(await token(), last)
    assert.equal((await store.getSettings()).providers.find((p) => p.id === id)?.ready, true)
  } finally {
    await fake.close()
  }
})

test('a conversation that is held stays in the list as it was read last, is not said to be gone, and is there again by itself', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one', { title: 'the first name' })
  profile.session('two')
  const store = await profile.start()
  const listed = async (): Promise<string[]> => (await store.listSessions()).map((s) => s.title).sort()
  const found = async (): Promise<string[]> => (await store.searchSessions('before')).map((hit) => hit.id).sort()
  assert.deepEqual([await listed(), await found()], [['the first name', 'two'], ['one', 'two']])

  // It has changed since, so it would have to be read anew.
  profile.session('one', { title: 'another name', more: 'so that it is longer' })
  giveUpSoon(store)
  const free = hold(file)
  try {
    assert.deepEqual([await listed(), await found()], [['the first name', 'two'], ['one', 'two']])
    await assert.rejects(store.loadSession('one'), said(SESSION_HELD))
    await assert.rejects(
      store.peekSession('one', (session) => session.workspace),
      said(SESSION_HELD)
    )
    await assert.rejects(store.updateSession('one', { title: 'x' }), said(SESSION_HELD))
    await assert.rejects(
      store.changeSession('one', () => {}),
      said(SESSION_HELD)
    )
    await assert.rejects(store.retitleSession('one', 'another name', 'x'), said(SESSION_HELD))
    await assert.rejects(store.moveSession('one', profile.takenBack), said(SESSION_HELD))
    assert.equal((await store.loadSession('two'))?.title, 'two')
    assert.equal(await store.loadSession('no-such-one'), null)
    assert.deepEqual(profile.told, [], 'none is missing from the list')
  } finally {
    free()
  }
  // Nobody asks for the list: the app looks by itself, and has the page ask.
  await until(() => profile.told.includes('listable'))
  assert.deepEqual([await listed(), await found()], [['another name', 'two'], ['one', 'two']])
  assert.equal((await store.loadSession('one'))?.messages.length, 2)
})

test('a folder of conversations that cannot be looked into is not taken for one without any', async () => {
  const profile = new Profile()
  profile.write({ ...profile.chosen(), trustedFolders: undefined })
  const sessions = path.join(profile.dir, 'sessions')
  rmSync(sessions, { recursive: true })
  writeFileSync(sessions, 'no folder')
  const store = await profile.start()
  giveUpSoon(store)
  for (let n = 0; n < 2; n++) await assert.rejects(store.listSessions(), { code: 'ENOTDIR' })
  await assert.rejects(store.searchSessions('x'), { code: 'ENOTDIR' })
  assert.deepEqual(profile.told, ['missing: all'])
  // Where nobody can tell which folders the conversations are in, that is seen to the next time.
  assert.deepEqual((await store.getSettings()).trustedFolders, [])
  assert.equal('trustedFolders' in profile.read(), false)
  // It is looked into again by itself, and the page asks for the list once it can be.
  rmSync(sessions)
  await until(() => profile.told.includes('listable'))
  assert.deepEqual([await store.listSessions(), profile.told], [[], ['missing: all', 'missing: 0', 'listable']])
  mkdirSync(sessions)
  profile.session('open', { workspace: profile.takenBack })
  assert.deepEqual(names((await store.getSettings()).trustedFolders), ['kept', 'taken back'])

  // By now the page has a list, and keeps it: none is missing from that.
  rmSync(sessions, { recursive: true })
  writeFileSync(sessions, 'no folder')
  await assert.rejects(store.listSessions(), { code: 'ENOTDIR' })
  assert.equal(profile.told.length, 3)
  rmSync(sessions)
  await until(() => profile.told.length > 3)
  assert.deepEqual(profile.told.slice(3), ['listable'])
})

test('a conversation that is gone for a moment is listed once it is there again, as it was', async (t) => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one')
  const store = await profile.start()
  const { readFile } = promises
  // As where a virus scanner takes it away and puts it back, just as it is to be read.
  const gone = t.mock.method(promises, 'readFile', (...given: Parameters<typeof readFile>) =>
    given[0] === file ? Promise.reject(Object.assign(new Error('not there'), { code: 'ENOENT' })) : readFile(...given)
  )
  assert.deepEqual([await store.listSessions(), gone.mock.callCount() > 0], [[], true])
  gone.mock.restore()
  assert.deepEqual((await store.listSessions()).map((s) => s.id), ['one'])
  assert.deepEqual(profile.told, [])
})

test('where it is asked who works in a worktree, a conversation that cannot be read is never told as the list read it last', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const tree = (name: string) => ({ repo: profile.kept, name, base: 'a'.repeat(40) })
  profile.session('one', { worktree: tree('first') })
  const file = profile.session('two', { worktree: tree('first') })
  const store = await profile.start()
  giveUpSoon(store)
  const worktrees = (all: { id: string; worktree?: { name: string } }[]): string[] => all.map((one) => `${one.id} ${one.worktree?.name}`).sort()
  assert.deepEqual(worktrees(await store.listSessions()), ['one first', 'two first'])
  // It works in another one since, and its file is held.
  profile.session('two', { worktree: tree('second'), more: 'so that it is longer' })
  const free = hold(file)
  try {
    // The list goes on with what it read last, and who works where goes by nothing of that.
    assert.deepEqual(worktrees(await store.listSessions()), ['one first', 'two first'])
    const { sessions, unread } = await store.everySession()
    assert.deepEqual([worktrees(sessions), unread.map((one) => [path.basename(one.file), one.text])], [['one first'], [['two.json', null]]])
  } finally {
    free()
  }
  const now = await store.everySession()
  assert.deepEqual([worktrees(now.sessions), now.unread], [['one first', 'two second'], []])
})

test('one that is held as the app starts is told of, and comes into the list by itself', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one')
  profile.session('two')
  const free = hold(file)
  const store = await profile.start()
  giveUpSoon(store)
  try {
    assert.deepEqual((await store.listSessions()).map((s) => s.id), ['two'])
    assert.deepEqual(profile.told, ['missing: 1'])
  } finally {
    free()
  }
  await until(() => profile.told.includes('listable'))
  assert.deepEqual(profile.told, ['missing: 1', 'missing: 0', 'listable'])
  assert.deepEqual((await store.listSessions()).map((s) => s.id).sort(), ['one', 'two'])
})

test('a conversation whose file is broken is not said to be gone, and the file is left as it is', async () => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one')
  writeFileSync(file, '{"id":"one","mess')
  const store = await profile.start()
  giveUpSoon(store)
  await assert.rejects(store.loadSession('one'), said(SESSION_BROKEN))
  await assert.rejects(
    store.peekSession('one', (session) => session.workspace),
    said(SESSION_BROKEN)
  )
  await assert.rejects(store.updateSession('one', { title: 'x' }), said(SESSION_BROKEN))
  assert.equal(readFileSync(file, 'utf8'), '{"id":"one","mess')
  assert.deepEqual(readdirSync(path.join(profile.dir, 'sessions')), ['one.json'])
})

test('a conversation that could not be deleted is saved as ever, and one that was stays deleted', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one')
  const store = await profile.start()
  const usualWait = store.SESSION_WAITS.one
  giveUpSoon(store)
  const free = hold(file)
  try {
    await assert.rejects(store.deleteSession('one'), said(SESSION_HELD))
  } finally {
    free()
  }
  store.SESSION_WAITS.one = usualWait
  const session = await store.loadSession('one')
  assert.ok(session)
  session.title = 'said since'
  await store.saveSession(session)
  assert.equal((await store.loadSession('one'))?.title, 'said since')

  // Let go of in time, it is deleted, and a turn that saves once more does not bring it back.
  setTimeout(hold(file), 500)
  await store.deleteSession('one')
  await store.saveSession(session)
  assert.equal(await store.loadSession('one'), null)
})

test('a message goes to the model of the conversation that was just opened, though the switch to it still waits its turn', async () => {
  const profile = new Profile()
  profile.write()
  const store = await profile.start()
  assert.equal((await store.getConnection())?.provider, 'two')
  // A change that takes its time: a key is sealed, which the system does when it gets to it.
  let sealed = (): void => {}
  Object.assign(globalThis, { keptSettingsSealing: () => new Promise<void>((resolve) => (sealed = resolve)) })
  try {
    const saving = store.saveProvider({ id: 'two', name: 'Service two', kind: 'openai-chat', baseURL: 'https://two.example/v1', model: 'two-model', apiKey: 'another key' })
    // Meanwhile a conversation is opened, which asks for its own model, and a message is sent in it at once.
    const resumed = store.resumeModel({ provider: 'one', model: 'of the conversation' })
    const asked = store.getConnection()
    // One that is asked for by its id is that one whatever is in use, and waits for nothing.
    assert.equal((await store.getConnection('two'))?.provider, 'two')
    assert.equal(await Promise.race([asked.then(() => 'answered'), sleep(200).then(() => 'waited for')]), 'waited for', 'not answered with the model of the conversation before it')
    sealed()
    const connection = await asked
    assert.deepEqual([connection?.provider, connection?.model], ['one', 'of the conversation'])
    await Promise.all([saving, resumed])
    // A new chat is given the one picked last, in its turn as well.
    const back = store.resumeModel(null)
    assert.equal((await store.getConnection())?.provider, 'two')
    await back
    // A change that is refused holds nothing up for good, and the model in use stays.
    await assert.rejects(store.resumeModel({ provider: 'gone', model: 'x' }))
    assert.equal((await store.getConnection())?.provider, 'two')
  } finally {
    Object.assign(globalThis, { keptSettingsSealing: undefined })
    sealed()
  }
})

test('a conversation is deleted though another program holds a file it kept, and what is left can be deleted later', onlyWindows, async () => {
  const profile = new Profile()
  profile.write()
  const file = profile.session('one')
  const pictures = path.join(profile.dir, 'attachments', 'one')
  mkdirSync(pictures, { recursive: true })
  const picture = path.join(pictures, `${'a'.repeat(64)}.png`)
  writeFileSync(picture, 'a picture')
  writeFileSync(path.join(pictures, `${'b'.repeat(64)}.pdf`), 'a document')
  const store = await profile.start()
  assert.equal(await store.hasSessionFile('one'), true)
  // Opened from the conversation in another program, which holds it.
  const free = hold(picture)
  try {
    assert.equal(await store.deleteSession('one'), false, 'deleted, with something of it left')
    assert.equal(existsSync(file), false)
    assert.equal(await store.loadSession('one'), null)
    assert.equal(await store.hasSessionFile('one'), false)
    assert.ok(existsSync(picture), 'the file that is held is still there')
    await assert.rejects(store.dropSessionPictures('one'))
  } finally {
    free()
  }
  await store.dropSessionPictures('one')
  assert.equal(existsSync(pictures), false)
  // Nothing there any more is no failure, and a conversation that kept no such files leaves nothing.
  await store.dropSessionPictures('one')
  profile.session('two')
  assert.equal(await store.deleteSession('two'), true)
  // What is no id of a conversation names no file to look for, or to delete.
  for (const none of ['..\\two', '../two', 'a/b', '']) {
    await assert.rejects(store.hasSessionFile(none))
    await assert.rejects(store.dropSessionPictures(none))
  }
})

/** Waits until something holds, for up to `ms`; whether it does is for the test to say. */
async function within(ms: number, holds: () => boolean): Promise<boolean> {
  for (const end = Date.now() + ms; !holds() && Date.now() < end; ) await sleep(20)
  return holds()
}

test('settings that are gone for a moment as the app starts are shown once they are back, and nothing is written meanwhile (D16)', async () => {
  const profile = new Profile()
  const store = await profile.start()
  store.tellOfFiles({ broken: () => {}, missing: () => {}, listable: () => {}, read: () => profile.told.push('read') })
  assert.deepEqual((await store.getSettings()).trustedFolders, [], 'what a first start has')
  assert.throws(() => profile.read(), { code: 'ENOENT' }, 'nothing is written for that')
  // Another program writes the file anew a moment later.
  profile.write()
  assert.ok(await within(5000, () => profile.told.includes('read')), 'the page is told to ask again')
  const later = await store.getSettings()
  assert.equal(later.theme, 'dark')
  assert.deepEqual(names(later.trustedFolders), ['kept'])
  assert.deepEqual(profile.read(), profile.chosen(), 'the file is as the other program wrote it')
  await sleep(700)
  assert.deepEqual(profile.told, ['read'], 'told once, and the file is no longer looked for')
})

test('at a real first start, once something is chosen and written, the file is no longer looked for (D16)', async () => {
  const profile = new Profile()
  const store = await profile.start()
  store.tellOfFiles({ broken: () => {}, missing: () => {}, listable: () => {}, read: () => profile.told.push('read') })
  await store.getSettings()
  await store.setTheme('dark')
  assert.equal(await within(1700, () => profile.told.length > 0), false, 'nobody is told to ask again')
  assert.equal(profile.read().theme, 'dark')
})
