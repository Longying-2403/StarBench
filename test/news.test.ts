// What is new in a build, and the blue dots on the tabs of its new features (shared/news.ts,
// main/news.ts): which tabs bear one, after a first start, an update and going back to an older
// build, and what is kept of the tabs that were opened.
import assert from 'node:assert/strict'
import syncFs from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { NewsKeeper, usedBefore } from '../src/main/news.ts'
import { NEWS, NEWS_PLACES, newsOf, unseenPlaces } from '../src/shared/news.ts'
import type { BuildNews, NewsSeen } from '../src/shared/news.ts'
import { UI_LANGUAGES } from '../src/shared/ui-language.ts'
import { uiCopy } from '../src/shared/ui-text.ts'
import { buildOfTag, compareBuilds } from '../src/shared/update.ts'
import type { Build } from '../src/shared/update.ts'
import { hold, onlyWindows } from './kept-hold.ts'
import { tempFolder } from './temp-folders.ts'

const build = (tag: string): Build => {
  const found = buildOfTag(tag)
  assert.ok(found, tag)
  return found
}
const r17 = build('v0.1.0-r.17')
const r18 = build('v0.1.0-r.18')
const r19 = build('v0.1.0-r.19')

/** Builds of the tests' own, so that what is found does not change with what the app says is new. */
const NEWS_HERE: BuildNews[] = [
  { tag: 'v0.1.0-r.17', places: ['settings/about'], lines: [] },
  { tag: 'v0.1.0-r.18', places: ['plugins/mcp', 'settings/appearance'], lines: [] },
  { tag: 'v0.1.0-r.19', places: ['settings/about'], lines: [] }
]

const nothingSeen: NewsSeen = { opened: [] }

test('the dots are those of the builds after the one seen, up to the one running', () => {
  assert.deepEqual(unseenPlaces(r17, nothingSeen, NEWS_HERE), ['settings/about'])
  // In the order of the tabs, each once.
  assert.deepEqual(unseenPlaces(r18, nothingSeen, NEWS_HERE), ['settings/appearance', 'settings/about', 'plugins/mcp'])
  assert.deepEqual(unseenPlaces(r18, { tag: 'v0.1.0-r.17', opened: [] }, NEWS_HERE), ['settings/appearance', 'plugins/mcp'])
  assert.deepEqual(unseenPlaces(r18, { tag: 'v0.1.0-r.18', opened: [] }, NEWS_HERE), [])
  // Back to an older build than one that was seen: none.
  assert.deepEqual(unseenPlaces(r17, { tag: 'v0.1.0-r.18', opened: [] }, NEWS_HERE), [])
  // The finished version comes after its revisions, and has nothing of its own here.
  assert.deepEqual(unseenPlaces(build('v0.1.0'), { tag: 'v0.1.0-r.19', opened: [] }, NEWS_HERE), [])
  assert.deepEqual(unseenPlaces(build('v0.1.0'), { tag: 'v0.1.0-r.18', opened: [] }, NEWS_HERE), ['settings/about'])
})

test('a tab that was opened has no dot, but a newer feature on it has', () => {
  assert.deepEqual(unseenPlaces(r18, { tag: 'v0.1.0-r.17', opened: [{ place: 'plugins/mcp', tag: 'v0.1.0-r.18' }] }, NEWS_HERE), ['settings/appearance'])
  // About was opened under r.18: r.17's feature there is seen, r.19's is not.
  const seen: NewsSeen = { opened: [{ place: 'settings/about', tag: 'v0.1.0-r.18' }] }
  assert.deepEqual(unseenPlaces(r18, seen, NEWS_HERE), ['settings/appearance', 'plugins/mcp'])
  assert.deepEqual(unseenPlaces(r19, seen, NEWS_HERE), ['settings/appearance', 'settings/about', 'plugins/mcp'])
})

test('the About page finds what is new in the build that is running, and nothing for another', () => {
  assert.equal(newsOf(r18, NEWS_HERE)?.tag, 'v0.1.0-r.18')
  assert.equal(newsOf(build('v0.1.0-r.20'), NEWS_HERE), undefined)
  assert.equal(newsOf(build('v0.1.0'), NEWS_HERE), undefined)
})

test('every build that has something to tell names its release, its tabs, and its lines in every language', () => {
  assert.ok(NEWS.length > 0)
  let before: Build | undefined
  for (const entry of NEWS) {
    const at = buildOfTag(entry.tag)
    assert.ok(at, `${entry.tag} names no build`)
    // Oldest first, each build once.
    if (before) assert.ok(compareBuilds(at, before) > 0, `${entry.tag} comes after a newer build`)
    before = at
    for (const place of entry.places) assert.ok((NEWS_PLACES as readonly string[]).includes(place), place)
    assert.equal(new Set(entry.places).size, entry.places.length, entry.tag)
    assert.ok(entry.lines.length > 0, `${entry.tag} lists nothing on the About page`)
    assert.equal(new Set(entry.lines).size, entry.lines.length, entry.tag)
    for (const line of entry.lines) {
      for (const { id } of UI_LANGUAGES) {
        const text = uiCopy[id].get(line)
        assert.ok(text && text.trim() === text, `${entry.tag}: ${line} in ${id}`)
      }
    }
  }
})

test('a tab that can bear a dot is a tab of its page', async () => {
  const source = (file: string): Promise<string> => fs.readFile(new URL(`../src/renderer/src/${file}`, import.meta.url), 'utf8')
  const settingsTabs = /const TABS = \[([^\]]*)\] as const/.exec(await source('Settings.tsx'))?.[1]
  const pluginTabs = /const PAGE_TABS = \[([\s\S]*?)\] as const/.exec(await source('PluginsPage.tsx'))?.[1]
  assert.ok(settingsTabs && pluginTabs)
  const tabs = {
    settings: [...settingsTabs.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]),
    plugins: [...pluginTabs.matchAll(/id: '([a-z-]+)'/g)].map((m) => m[1])
  }
  assert.ok(tabs.settings.includes('about') && tabs.plugins.includes('mcp'))
  for (const place of NEWS_PLACES) {
    const [page, tab] = place.split('/') as ['settings' | 'plugins', string]
    assert.ok(tabs[page].includes(tab), `${place} is no tab`)
  }
})

/** A keeper of news.json in the folder, as at a start of the app, with what is known of whether the folder was used before. */
const keeperWith = (dir: string, running: Build | undefined, used: boolean | undefined) =>
  new NewsKeeper({ file: path.join(dir, 'news.json'), running, usedBefore: used, news: NEWS_HERE, kept: { waits: { first: 50, again: 50, pause: 60_000 } } })
/** The same, where that is looked at in the folder, as the app does. */
const keeperIn = (dir: string, running: Build | undefined) => keeperWith(dir, running, usedBefore(dir))
const kept = async (dir: string): Promise<unknown> => JSON.parse(await fs.readFile(path.join(dir, 'news.json'), 'utf8'))

test('the dot of a tab stands beside its own name, also where the tabs stand in a row', async () => {
  const read = async (name: string): Promise<string> => (await fs.readFile(path.resolve('src/renderer/src', name), 'utf8')).replace(/\r\n/g, '\n')
  const css = await read('News.css')
  // The width at which the tabs of the settings go into a row is the one at which the dot moves in beside its name.
  const row = /@media \((max-width: \d+px)\) \{\n  \.settings-page \{[^}]*\}\n  \.settings-tabs \{\n    flex-direction: row;/.exec(await read('styles.css'))?.[1]
  const dot = /@media \((max-width: \d+px)\) \{\n  \.settings-tab\.news-mark \.news-dot \{\n    left: (\d+)px;\n  \}\n\}/.exec(css)
  assert.ok(row && dot)
  assert.equal(dot[1], row)
  // In the tab, between its edge and the name: as on the plugins page, whose tabs always stand in a row.
  assert.equal(dot[2], /\.page-tab\.news-mark \.news-dot \{\n  left: (\d+)px;\n\}/.exec(css)?.[1])
})

test('a first start shows no dot, and writes down that everything up to now is seen', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  assert.equal(usedBefore(dir), false)
  assert.deepEqual(await keeperIn(dir, r18).state(), { places: [] })
  assert.deepEqual(await kept(dir), { tag: 'v0.1.0-r.18', opened: [] })
  // The settings written later in this first run do not make the next start an update.
  await fs.writeFile(path.join(dir, 'settings.json'), '{}')
  assert.deepEqual(await keeperIn(dir, r18).state(), { places: [] })
  assert.deepEqual(await keeperIn(dir, r19).state(), { places: ['settings/about'] })
})

test('a data folder used before the app kept this shows the dots until each tab is opened', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  await fs.writeFile(path.join(dir, 'settings.json'), '{}')
  assert.equal(usedBefore(dir), true)
  const news = keeperIn(dir, r18)
  assert.deepEqual(await news.state(), { places: ['settings/appearance', 'settings/about', 'plugins/mcp'] })
  // Nothing is written for showing them.
  assert.equal(syncFs.existsSync(path.join(dir, 'news.json')), false)
  assert.deepEqual(await news.seen('plugins/mcp'), { places: ['settings/appearance', 'settings/about'] })
  assert.deepEqual(await kept(dir), { opened: [{ place: 'plugins/mcp', tag: 'v0.1.0-r.18' }] })
  // At the next start, as at this one.
  assert.deepEqual(await keeperIn(dir, r18).state(), { places: ['settings/appearance', 'settings/about'] })
  assert.deepEqual(await news.seen('settings/about'), { places: ['settings/appearance'] })
  assert.deepEqual(await news.seen('settings/appearance'), { places: [] })
  assert.deepEqual(await kept(dir), { tag: 'v0.1.0-r.18', opened: [] })
  assert.deepEqual(await keeperIn(dir, r18).state(), { places: [] })
  assert.deepEqual(await keeperIn(dir, r19).state(), { places: ['settings/about'] })
})

test('a saved conversation counts as use of the data folder, an empty folder of them does not', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  await fs.mkdir(path.join(dir, 'sessions'))
  assert.equal(usedBefore(dir), false)
  await fs.writeFile(path.join(dir, 'sessions', 'a1b2.json'), '{}')
  assert.equal(usedBefore(dir), true)
})

test('after going back to an older build no dot shows, and what was seen stays as it was', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  const text = JSON.stringify({ tag: 'v0.1.0-r.19', opened: [] })
  await fs.writeFile(path.join(dir, 'news.json'), text)
  const news = keeperWith(dir, r17, true)
  assert.deepEqual(await news.state(), { places: [] })
  assert.deepEqual(await news.seen('settings/about'), { places: [] })
  assert.equal(await fs.readFile(path.join(dir, 'news.json'), 'utf8'), text)
})

test('opening a tab without a dot, or what is no tab, changes nothing', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  const news = keeperWith(dir, r17, true)
  for (const place of ['settings/model', 'settings/about ', '__proto__', 'constructor', {}, null, 17]) {
    assert.deepEqual(await news.seen(place), { places: ['settings/about'] }, String(place))
  }
  assert.equal(syncFs.existsSync(path.join(dir, 'news.json')), false)
})

test('what the file holds besides is passed over, and a broken file is kept beside it and shows no dot', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  const file = path.join(dir, 'news.json')
  await fs.writeFile(file, JSON.stringify({ tag: 'v9', opened: [{ place: 'plugins/mcp', tag: 'v0.1.0-r.18' }, { place: 'nowhere', tag: 'v0.1.0-r.18' }, 'settings/about'] }))
  assert.deepEqual(await keeperWith(dir, r18, true).state(), { places: ['settings/appearance', 'settings/about'] })
  await fs.writeFile(file, '{ not json')
  assert.deepEqual(await keeperWith(dir, r18, true).state(), { places: [] })
  assert.deepEqual(await kept(dir), { tag: 'v0.1.0-r.18', opened: [] })
  const besides = (await fs.readdir(dir)).filter((name) => name.startsWith('news.broken-'))
  assert.equal(besides.length, 1)
  assert.equal(await fs.readFile(path.join(dir, besides[0]), 'utf8'), '{ not json')
})

test('a file another program holds shows no dot and is not written over: read once it is let go', onlyWindows, async (t) => {
  const dir = await tempFolder('starbench-news', t)
  const file = path.join(dir, 'news.json')
  const text = JSON.stringify({ tag: 'v0.1.0-r.17', opened: [] })
  await fs.writeFile(file, text)
  const news = keeperWith(dir, r18, true)
  const letGo = hold(file)
  try {
    assert.deepEqual(await news.state(), { places: [] })
    assert.deepEqual(await news.seen('plugins/mcp'), { places: [] })
  } finally {
    letGo()
  }
  assert.equal(await fs.readFile(file, 'utf8'), text)
  assert.deepEqual(await news.state(), { places: ['settings/appearance', 'plugins/mcp'] })
})

test('no dot and nothing written for a version that is not three numbers, or where use cannot be told', async (t) => {
  const dir = await tempFolder('starbench-news', t)
  assert.deepEqual(await keeperWith(dir, undefined, true).state(), { places: [] })
  assert.deepEqual(await keeperWith(dir, undefined, false).state(), { places: [] })
  assert.deepEqual(await keeperWith(dir, r18, undefined).state(), { places: [] })
  assert.equal(syncFs.existsSync(path.join(dir, 'news.json')), false)
})
