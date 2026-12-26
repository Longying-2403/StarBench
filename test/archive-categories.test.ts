// Run with: node --test test/archive-categories.test.ts
//
// The categories of the archived conversations (GitHub issue #6, shared/archive-categories.ts): a
// category is a name the person gave, kept with each archived conversation that stands in it
// (`Session.archiveCategory`). What is a name; how the list sorts the archived ones by it; how the
// store keeps it, changes it and drops it (`updateSession`, `recategorize`, the list of
// main/store.ts, with a stand-in for what the store has of Electron); and what main/index.ts does
// with what the page asks.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { CATEGORY_NAME_LIMIT, categoriesOf, categoryOf, cleanCategoryName, groupByCategory } from '../src/shared/archive-categories.ts'
import type { SessionSummary } from '../src/shared/types.ts'
import { tempFolderSync } from './temp-folders.ts'

const base = tempFolderSync('starbench-cat-')

let userData = base
Object.assign(globalThis, { archiveCategoriesTest: () => userData })
const electron = `
export const app = { getPath: () => globalThis.archiveCategoriesTest(), getPreferredSystemLanguages: () => ['zh-Hans-CN'] }
export const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (text) => Buffer.from(text),
  decryptStringAsync: async (bytes) => ({ result: Buffer.from(bytes).toString('utf8'), shouldReEncrypt: false })
}`
registerHooks({
  resolve: (name, context, next) => (name === 'electron' ? { url: 'stand-in:electron', format: 'module', shortCircuit: true } : next(name, context)),
  load: (url, context, next) => (url === 'stand-in:electron' ? { format: 'module', source: electron, shortCircuit: true } : next(url, context))
})

type Store = typeof import('../src/main/store.ts')
type Kept = Record<string, unknown>
let starts = 0

/** The app as it has just been started, with the conversations of `sessions` saved: each by its id, with what its file holds beside the usual. */
async function started(sessions: Record<string, Kept>): Promise<{ store: Store; kept: (id: string) => Kept; bytes: (id: string) => Buffer }> {
  const dir = mkdtempSync(path.join(base, 'p'))
  mkdirSync(path.join(dir, 'sessions'))
  writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ providers: [] }))
  const file = (id: string): string => path.join(dir, 'sessions', `${id}.json`)
  for (const [id, more] of Object.entries(sessions)) writeFileSync(file(id), JSON.stringify({ id, title: id, workspace: dir, updatedAt: 1000, messages: [], ...more }))
  userData = dir
  const store = (await import(`../src/main/store.ts?start=${++starts}`)) as Store
  store.tellOfFiles({ broken: () => {}, missing: () => {}, listable: () => {} })
  return { store, kept: (id) => JSON.parse(readFileSync(file(id), 'utf8')) as Kept, bytes: (id) => readFileSync(file(id)) }
}

test('the name of a category is one line of whole text, and no longer than names may be', () => {
  assert.equal(cleanCategoryName('  已完成的\n项目\t '), '已完成的 项目')
  // What only steers a terminal is no part of a name. Written by their numbers, so that no editor makes something else of them.
  assert.equal(cleanCategoryName(`a${String.fromCharCode(0)}b${String.fromCharCode(27)}[31mc`), 'a b [31mc')
  // What turns the direction of text around is no part of a name either: each of the twelve, by its number.
  const turning = [0x61c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]
  for (const code of turning) assert.equal(cleanCategoryName(`ab${String.fromCodePoint(code)}cd`), 'abcd', code.toString(16))
  assert.equal(cleanCategoryName(turning.map((code) => String.fromCodePoint(code)).join('')), '', 'with nothing else in it, it is no name')
  // A name a file has kept with one of them is the name without it, wherever it is read.
  assert.equal(categoryOf({ archived: true, archiveCategory: `${String.fromCodePoint(0x202e)}txt.exe` }), 'txt.exe')
  // What joins characters into one stays: an emoji of several people is written with it, and so are some scripts.
  const joined = [0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467].map((code) => String.fromCodePoint(code)).join('')
  assert.equal(cleanCategoryName(joined), joined)
  assert.equal(cleanCategoryName(`a${String.fromCodePoint(0x200c)}b`), `a${String.fromCodePoint(0x200c)}b`)
  // One spelling where Unicode has two for the same letter.
  assert.equal(cleanCategoryName('e' + String.fromCharCode(0x301)), String.fromCharCode(0xe9))
  // Half a character is none: it is the mark for what cannot be read.
  assert.equal(cleanCategoryName('x' + String.fromCharCode(0xd83d)), 'x' + String.fromCharCode(0xfffd))
  // Cut between characters, and never left with a space at its end.
  assert.equal(cleanCategoryName('a'.repeat(CATEGORY_NAME_LIMIT - 1) + String.fromCodePoint(0x1f600)), 'a'.repeat(CATEGORY_NAME_LIMIT - 1))
  assert.equal(cleanCategoryName('a'.repeat(CATEGORY_NAME_LIMIT + 5)), 'a'.repeat(CATEGORY_NAME_LIMIT))
  assert.equal(cleanCategoryName('a'.repeat(CATEGORY_NAME_LIMIT - 1) + ' b'), 'a'.repeat(CATEGORY_NAME_LIMIT - 1))
  for (const none of ['', '   ', '\n', undefined, null, 7, {}, ['a']]) assert.equal(cleanCategoryName(none), '')
})

test('only an archived conversation stands in a category, and only under what reads like a name', () => {
  assert.equal(categoryOf({ archived: true, archiveCategory: ' 参考资料 ' }), '参考资料')
  assert.equal(categoryOf({ archiveCategory: '参考资料' }), undefined)
  assert.equal(categoryOf({ archived: false, archiveCategory: '参考资料' }), undefined)
  for (const none of [undefined, '', '  ', 3, null, { name: 'x' }]) assert.equal(categoryOf({ archived: true, archiveCategory: none }), undefined)
})

const one = (id: string, archiveCategory?: string, archived = true): SessionSummary => ({
  id,
  title: id,
  workspace: 'w',
  updatedAt: 0,
  ...(archived ? { archived: true } : {}),
  ...(archiveCategory ? { archiveCategory } : {})
})

test('the archived conversations are sorted into their categories by name, each keeping the order they came in, and the rest are told apart', () => {
  const sorted = groupByCategory([one('1', 'b'), one('2'), one('3', 'a 10'), one('4', 'b'), one('5', 'a 9'), one('6', 'x', false)], 'en')
  // A number in a name counts as a number: 9 comes before 10.
  assert.deepEqual(
    sorted.groups.map((group) => [group.name, group.sessions.map((s) => s.id)]),
    [
      ['a 9', ['5']],
      ['a 10', ['3']],
      ['b', ['1', '4']]
    ]
  )
  // One that is not archived stands in none, whatever its file says.
  assert.deepEqual(sorted.rest.map((s) => s.id), ['2', '6'])
  assert.deepEqual(categoriesOf([one('1', 'b'), one('3', 'a 10'), one('5', 'a 9')], 'en'), ['a 9', 'a 10', 'b'])
  // Names that differ in anything are two categories, and the order does not depend on the order they came in.
  const both = categoriesOf([one('1', 'Notes'), one('2', 'notes')], 'en')
  assert.deepEqual([...both].sort(), ['Notes', 'notes'])
  assert.deepEqual(categoriesOf([one('2', 'notes'), one('1', 'Notes')], 'en'), both)
  // What every object has under names like these is no category of its own making.
  assert.deepEqual(categoriesOf([one('1', '__proto__'), one('2', 'constructor')], 'en').sort(), ['__proto__', 'constructor'])
  // A language the system does not know by that name changes nothing but, at most, the order.
  assert.deepEqual(categoriesOf([one('1', 'b'), one('2', 'a')], 'not a language'), ['a', 'b'])
  assert.deepEqual(groupByCategory([], 'en'), { groups: [], rest: [] })
})

test('a conversation is put away into a category, into another one, into none, and brought back without one', async () => {
  const { store, kept } = await started({ c: {} })
  const listed = async (): Promise<SessionSummary | undefined> => (await store.listSessions()).find((s) => s.id === 'c')
  await store.updateSession('c', { archived: true, archiveCategory: '参考资料' })
  assert.equal(kept('c').archived, true)
  assert.equal(kept('c').archiveCategory, '参考资料')
  assert.equal((await listed())?.archiveCategory, '参考资料')
  // Another name for the conversation leaves it where it stands.
  await store.updateSession('c', { title: 'renamed' })
  assert.equal(kept('c').archiveCategory, '参考资料')
  await store.updateSession('c', { archived: true, archiveCategory: '写作' })
  assert.equal((await listed())?.archiveCategory, '写作')
  // Into none: it stays archived.
  await store.updateSession('c', { archived: true, archiveCategory: null })
  assert.equal('archiveCategory' in kept('c'), false)
  assert.equal(kept('c').archived, true)
  assert.equal((await listed())?.archiveCategory, undefined)
  // Brought back to the list, it stands in none.
  await store.updateSession('c', { archived: true, archiveCategory: '写作' })
  await store.updateSession('c', { archived: false })
  assert.equal('archived' in kept('c'), false)
  assert.equal('archiveCategory' in kept('c'), false)
  assert.equal((await listed())?.archiveCategory, undefined)
  // And one that is not archived is never given one.
  await store.updateSession('c', { archiveCategory: '写作' })
  assert.equal('archiveCategory' in kept('c'), false)
  // None of it moved the conversation up the list.
  assert.equal(kept('c').updatedAt, 1000)
})

test('a category gets another name, or is taken away, for the conversations that still stand in it', async () => {
  const { store, kept, bytes } = await started({
    a: { archived: true, archiveCategory: 'old' },
    b: { archived: true, archiveCategory: 'other' },
    c: { archived: true },
    // Not archived: it stands in none, whatever its file says.
    d: { archiveCategory: 'old' },
    // Written by hand: the same name once it is read as one.
    e: { archived: true, archiveCategory: '  old  ' }
  })
  const before = { b: bytes('b'), c: bytes('c'), d: bytes('d') }
  assert.equal(await store.recategorize('a', 'old', 'new'), true)
  assert.deepEqual([kept('a').archiveCategory, kept('a').archived, kept('a').updatedAt], ['new', true, 1000])
  for (const id of ['b', 'c', 'd'] as const) {
    assert.equal(await store.recategorize(id, 'old', 'new'), false, id)
    assert.ok(bytes(id).equals(before[id]), id)
  }
  // Taken away: the conversation stays archived, in no category.
  assert.equal(await store.recategorize('e', 'old', null), true)
  assert.equal('archiveCategory' in kept('e'), false)
  assert.equal(kept('e').archived, true)
  assert.equal(await store.recategorize('gone', 'old', 'new'), false)
})

test('the list names the category of an archived conversation as a name, whatever its file holds', async () => {
  const { store } = await started({
    a: { archived: true, archiveCategory: ' 参考\n资料 ' },
    b: { archived: true, archiveCategory: 7 },
    c: { archiveCategory: '参考资料' },
    d: { archived: true, archiveCategory: 'x'.repeat(200) }
  })
  const listed = new Map((await store.listSessions()).map((s) => [s.id, s.archiveCategory]))
  assert.deepEqual([...listed.keys()].sort(), ['a', 'b', 'c', 'd'])
  assert.equal(listed.get('a'), '参考 资料')
  assert.equal(listed.get('b'), undefined)
  assert.equal(listed.get('c'), undefined)
  assert.equal(listed.get('d'), 'x'.repeat(CATEGORY_NAME_LIMIT))
})

test('in main/index.ts the name of a category is taken as a name and nothing else, and a category is changed only for conversations that are not at work', async () => {
  // Read from main/index.ts, which needs Electron to run. What is looked for is on one line each, or told apart from its line ends.
  const main = await readFile(path.resolve('src/main/index.ts'), 'utf8')
  const part = (channel: string): string => {
    const at = main.indexOf(`pageIpc.handle('${channel}'`)
    assert.ok(at > 0, channel)
    return main.slice(at, main.indexOf('\n  })', at))
  }
  // Archived with a name that is one, or in no category; brought back, nothing is said of a category, and the store drops it.
  assert.match(part('sessions:archive'), /await store\.updateSession\(id, archived === true \? \{ archived: true, archiveCategory: cleanCategoryName\(category\) \|\| null \} : \{ archived: false \}\)/)
  const category = part('archive:category')
  assert.match(category, /const old = cleanCategoryName\(from\)\s+const next = to === null \? null : cleanCategoryName\(to\)/)
  assert.match(category, /if \(!old \|\| next === '' \|\| next === old\) return/)
  assert.match(category, /const inIt = \(await store\.listSessions\(\)\)\.filter\(\(s\) => categoryOf\(s\) === old\)/)
  // Every one of them is read before any is changed, and one at work is left alone: it is on its way back to the list.
  const read = category.indexOf('for (const { id } of inIt) await store.peekSession(id, () => true)')
  const change = category.indexOf('await store.recategorize(id, old, next)')
  assert.ok(read > 0 && change > read)
  assert.match(category, /if \(activeRuns\.has\(id\) \|\| opening\.has\(id\)\) continue\s+await store\.recategorize\(id, old, next\)/)
  // A message written in an archived conversation takes it out of its category with the archive.
  assert.match(main, /delete current\.archived\s+delete current\.archiveCategory/)
})

test('on the page a conversation that only changes its category stays on show, and a list inside a menu scrolls without closing the menu', async () => {
  const app = await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8')
  assert.match(app, /const leaves = archived && !sessions\.some\(\(s\) => s\.id === id && s\.archived\)\s+await api\.setSessionArchived\(id, archived, category \?\? null\)/)
  assert.match(app, /if \(leaves && id === sessionId\) newChat\(\)/)
  const sidebar = await readFile(path.resolve('src/renderer/src/Sidebar.tsx'), 'utf8')
  assert.match(sidebar, /if \(e\.target instanceof Element && e\.target\.closest\('\.menu'\) && rowRef\.current\?\.contains\(e\.target\)\) return\s+close\(false\)/)
})
