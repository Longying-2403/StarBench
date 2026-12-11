// Run with: node --test test/move-session.test.ts
//
// A conversation moved into another workspace (`moveSession` in main/store.ts, `sessions:move` in
// main/index.ts): what the person allowed for the rest of it is forgotten as the move is written,
// and only where it moved; and it is not moved while a message or a compaction is on its way to it,
// which would save it back over the move. The real store, with a stand-in for what it has of
// Electron; each case has a store of its own and a data folder of its own.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'

const base = mkdtempSync(path.join(os.tmpdir(), 'starbench-move-'))
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))

let userData = base
Object.assign(globalThis, { moveSessionTest: () => userData })
const electron = `
export const app = { getPath: () => globalThis.moveSessionTest() }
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
let starts = 0

/** The app as it has just been started, with two workspaces the person said yes to and a conversation in the first. */
async function started(more: Record<string, unknown> = {}): Promise<{ store: Store; dir: string; a: string; b: string; file: string; workspace: () => string }> {
  const dir = mkdtempSync(path.join(base, 'p'))
  const a = path.join(dir, 'a')
  const b = path.join(dir, 'b')
  for (const folder of [a, b, path.join(dir, 'sessions')]) mkdirSync(folder)
  writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ providers: [], recentWorkspaces: [a, b], trustedFolders: [a, b] }))
  const file = path.join(dir, 'sessions', 'c.json')
  const messages = [
    { role: 'user', content: 'what was said before' },
    { role: 'assistant', content: 'and what was answered' }
  ]
  writeFileSync(file, JSON.stringify({ id: 'c', title: 'c', workspace: a, updatedAt: 1000, messages, ...more }))
  userData = dir
  const store = (await import(`../src/main/store.ts?start=${++starts}`)) as Store
  store.tellOfFiles({ broken: () => {}, missing: () => {}, listable: () => {} })
  const workspace = (): string => (JSON.parse(readFileSync(file, 'utf8')) as { workspace: string }).workspace
  return { store, dir, a, b, file, workspace }
}

test('what was allowed is forgotten once the move is written, before what is asked of the file after it', async () => {
  const { store, b, workspace } = await started()
  const order: string[] = []
  const moving = store.moveSession('c', b, () => order.push(`forgotten, the file in ${path.basename(workspace())}`))
  // A message on its way to it reads it after the move, as anything else that comes after it does.
  const read = store.loadSession('c').then((session) => order.push(`read in ${path.basename(session?.workspace ?? '')}`))
  await Promise.all([moving, read])
  assert.deepEqual(order, ['forgotten, the file in b', 'read in b'])
  assert.equal(workspace(), b)
})

test('nothing is forgotten where the conversation does not move', async () => {
  const forgotten: string[] = []
  // Into the workspace it is in.
  {
    const { store, a, file } = await started()
    const before = readFileSync(file)
    await store.moveSession('c', a, () => forgotten.push('same folder'))
    assert.ok(readFileSync(file).equals(before))
  }
  // One in a worktree, which is not moved.
  {
    const { store, b, workspace, a } = await started({ worktree: { repo: path.join(base, 'repo'), name: '1208-1', base: 'a'.repeat(40) } })
    await assert.rejects(store.moveSession('c', b, () => forgotten.push('worktree')), /worktree/)
    assert.equal(workspace(), a)
  }
  // One that is not there.
  {
    const { store, b } = await started()
    await assert.rejects(store.moveSession('gone', b, () => forgotten.push('gone')), { message: '这个对话已经不在了。' })
  }
  assert.deepEqual(forgotten, [])
})

test('in main/index.ts a conversation is not moved while a message or a compaction is on its way to it, and the move forgets what was allowed', async () => {
  // Read from main/index.ts, which needs Electron to run. What is looked for is on one line each, or told apart from its line ends.
  const main = await readFile(path.resolve('src/main/index.ts'), 'utf8')
  const at = main.indexOf("pageIpc.handle('sessions:move'")
  assert.ok(at > 0)
  const move = main.slice(at, main.indexOf('\n  })', at))
  // At work from the moment a message, or a compaction, is on its way, and not only once its turn has begun.
  assert.ok(move.includes("if (activeRuns.has(sessionId) || opening.has(sessionId)) throw new Error(ui('这个对话正在工作，等这一轮结束再移动。'))"))
  // Asked before the folder is looked at, and again after, right before the move.
  assert.equal(move.split('notAtWork()').length - 1, 2)
  assert.match(move, /await workspaceFolder\(folder\)\s+\/\/[^\r\n]*\s+notAtWork\(\)\s+(\/\/[^\r\n]*\s+)*return store\.moveSession\(/)
  // What was allowed for the rest of it is forgotten as the move is written, and not otherwise.
  assert.ok(move.includes('return store.moveSession(sessionId, dir, () => alwaysAllowed.get(sessionId)?.clear())'))
  assert.equal(main.split('store.moveSession(').length, 2)
  // A message and a compaction are on their way (`opening`) before the conversation is read for them.
  assert.match(main, /if \(sessionId\) opening\.add\(sessionId\)\s+try \{\s+return await beginTurn\(sessionId, workspace, text, skill, extras\)/)
  assert.match(main, /opening\.add\(id\)\s+try \{\s+return await compactSession\(id\)/)
})
