// Run with: node --test test/held-folder.test.ts
//
// What the tools do is held to where the folder of the conversation is to lead (`HeldFolder` in
// tools.ts): the folder, or one above it, can become a link at any time.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import type { TurnOptions } from '../src/main/agent.ts'
import { MemoryService } from '../src/main/memory.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { hostOf } from '../src/main/real-path.ts'
import { SkillStore } from '../src/main/skills.ts'
import { ToolRegistry, registerBuiltinTools, runsOnItsOwn, workspacePath } from '../src/main/tools.ts'
import type { CallContext, HeldFolder, ToolContext } from '../src/main/tools.ts'
import { findNamed, readImage } from '../src/main/workspace-files.ts'
import { worktreeTools } from '../src/main/worktree-tools.ts'
import type { PermissionMode } from '../src/shared/permissions.ts'
import type { ChatMessage, PermissionDecision } from '../src/shared/types.ts'
import { worktreeFolder } from '../src/shared/worktree.ts'

const windows = process.platform === 'win32'
const windowsOnly = { skip: windows ? false : 'Windows only' }
/** The top of a drive that this computer does not have. The last letters often stand for shares, and are left alone. */
async function noDrive(): Promise<string | undefined> {
  for (const letter of windows ? 'QPONMLKJIHG' : '') {
    const top = `${letter}:\\`
    if (!(await fs.stat(top).then(() => true, () => false))) return top
  }
}

const SHARE = '\\\\localhost\\starbench-no-such-share'

const MOVED = /^Error: This folder does not lead where it did when the user said that a model may read it/
const GONE = /^Error: The folder of this conversation is not there/

interface Scene {
  base: string
  /** A folder in a repository, two folders down, with a file in it. */
  app: string
  /** A folder that is none of the conversation's, with a file of the same name. */
  outside: string
}

async function scene(t: TestContext): Promise<Scene> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench held ')))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const app = path.join(base, 'repo', 'packages', 'app')
  const outside = path.join(base, 'outside')
  for (const dir of [app, path.join(outside, 'app')]) await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(app, 'a.txt'), 'mine')
  for (const dir of [outside, path.join(outside, 'app')]) await fs.writeFile(path.join(dir, 'a.txt'), 'PRIVATE')
  return { base, app, outside }
}

/** Puts a link in the place of the folder, or of the one above it, as a pull does. */
async function swap({ app, outside }: Scene, above = false): Promise<void> {
  const at = above ? path.dirname(app) : app
  await fs.rm(at, { recursive: true })
  await fs.symlink(outside, at, 'junction')
}

/** Everything that lies in a folder, by its path from there, with what the files hold. */
async function contents(dir: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {}
  for (const entry of await fs.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) found[path.relative(dir, path.join(entry.parentPath, entry.name))] = await fs.readFile(path.join(entry.parentPath, entry.name), 'utf8')
  }
  return found
}

/** The app's own tools, with one such as a plugin has and one such as an MCP server has. What each of the two was handed is in `given`. */
function tools(): { registry: ToolRegistry; given: ToolContext[] } {
  const registry = new ToolRegistry()
  registerBuiltinTools(registry)
  const given: ToolContext[] = []
  for (const [name, source] of [['plugin_tool', 'a-plugin'], ['server_tool', 'mcp:server']]) {
    registry.register({ name, description: name, run: (_args, ctx) => (given.push(ctx), `${name} ran`) }, source)
  }
  return { registry, given }
}

const caller = (registry: ToolRegistry, folder: Omit<CallContext, 'signal'>) => (name: string, args: object = {}) =>
  registry.execute(name, JSON.stringify(args), { ...folder, signal: new AbortController().signal })

/** Each of the app's own tools, and what it is called with. */
const CALLS: [string, object][] = [
  ['read_file', { path: 'a.txt' }],
  ['list_dir', {}],
  ['search', { pattern: 'PRIVATE' }],
  ['write_file', { path: 'planted.txt', content: 'x' }],
  ['write_file', { path: 'new/planted.txt', content: 'x' }],
  ['edit_file', { path: 'a.txt', old_string: 'PRIVATE', new_string: 'x' }],
  ['run_command', { command: 'echo planted > planted.txt' }]
]

test('once the folder, or one above it, is a link, nothing is read, written or run there', async (t) => {
  for (const above of [false, true]) {
    const s = await scene(t)
    const { registry, given } = tools()
    const folder: HeldFolder = { workspace: s.app, place: s.app }
    const run = caller(registry, folder)
    assert.equal(await run('read_file', { path: 'a.txt' }), '1\tmine\n[EOF]')
    assert.match(await run('run_command', { command: 'echo ran-there' }), /ran-there/)
    assert.equal(await run('plugin_tool'), 'plugin_tool ran')

    const before = await contents(s.outside)
    await swap(s, above)
    // Told before anything is asked of a path by which the system would go there.
    const asked: string[] = []
    for (const name of ['realpath', 'stat', 'readFile', 'readdir', 'open', 'writeFile', 'mkdir'] as const) {
      const real = fs[name] as (...args: unknown[]) => unknown
      t.mock.method(fs, name, (...args: unknown[]) => (asked.push(String(args[0])), real.apply(fs, args)))
    }
    for (const [name, args] of CALLS) {
      const said = await run(name, args)
      assert.match(said, MOVED, `${name} ${JSON.stringify(args)}`)
      // Where it leads now is for whoever made the link to say, and the model is not told.
      assert.ok(!said.includes(s.outside), said)
    }
    assert.match(await run('plugin_tool'), MOVED)
    assert.equal(await run('server_tool'), 'server_tool ran', 'a tool that is not told of the folder runs')
    // It is refused in any case, and so it is not asked about first. Nothing there is looked at for that.
    assert.equal(await registry.accessFor('write_file', JSON.stringify({ path: 'planted.txt', content: 'x' }), folder), 'edit')
    assert.equal(await runsOnItsOwn(s.app, 'planted.txt', s.app), false)
    assert.deepEqual(await readImage(s.app, 'a.png', s.app), { ok: false, reason: 'moved' })
    assert.equal(await findNamed(s.app, 'a.txt', s.app), 'moved')
    assert.deepEqual(asked, [], 'nothing was asked of the folder that follows links')
    t.mock.restoreAll()
    assert.deepEqual(await contents(s.outside), before)
    assert.equal(given.length, 2)
  }
})

test('the link can lead to another computer, and nobody goes there', windowsOnly, async (t) => {
  for (const above of [false, true]) {
    const s = await scene(t)
    const at = above ? path.dirname(s.app) : s.app
    await fs.rm(at, { recursive: true })
    try {
      await fs.symlink(`${SHARE}\\x`, at, 'dir')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
      return t.skip('this computer lets no symbolic links be made')
    }
    const asked: string[] = []
    // Whatever lies behind the link, even this asks that computer for it.
    for (const name of ['lstat', 'readlink', 'realpath', 'stat', 'readFile', 'readdir', 'open', 'writeFile', 'mkdir'] as const) {
      const real = fs[name] as (...args: unknown[]) => unknown
      t.mock.method(fs, name, (...args: unknown[]) => (asked.push(`${name} ${String(args[0])}`), real.apply(fs, args)))
    }
    const { registry } = tools()
    const folder: HeldFolder = { workspace: s.app, place: s.app }
    const run = caller(registry, folder)
    for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await run(name, args), MOVED, name)
    assert.equal(await registry.accessFor('edit_file', JSON.stringify({ path: 'a.txt', old_string: 'a', new_string: 'b' }), folder), 'edit')
    assert.deepEqual(await readImage(s.app, 'a.png', s.app), { ok: false, reason: 'moved' })
    const behind = asked.filter((one) => hostOf(one.slice(one.indexOf(' ') + 1)) !== null || one.includes(`${at}${path.sep}`))
    assert.deepEqual(behind, [])
    // The link itself is as much as is looked at, and by nothing that follows it.
    assert.deepEqual([...new Set(asked.filter((one) => one.endsWith(` ${at}`)))].sort(), [`lstat ${at}`, `readlink ${at}`])
    t.mock.restoreAll()
  }
})

test("the repository of a worktree can be what became a link: that is told before its folders are looked at", async (t) => {
  const s = await scene(t)
  const repo = path.join(s.base, 'repo')
  const workspace = worktreeFolder(repo, 'one', windows)
  await fs.mkdir(workspace, { recursive: true })
  const { registry } = tools()
  const run = caller(registry, { workspace, place: workspace })
  assert.equal(await run('list_dir'), '(empty directory)')
  await fs.rm(repo, { recursive: true })
  // With a folder of that name behind it.
  await fs.mkdir(worktreeFolder(s.outside, 'one', windows), { recursive: true })
  await fs.symlink(s.outside, repo, 'junction')
  const looked: string[] = []
  const lstat = fs.lstat as (...args: unknown[]) => unknown
  t.mock.method(fs, 'lstat', (...args: unknown[]) => (looked.push(String(args[0])), lstat.apply(fs, args)))
  for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await run(name, args), MOVED, name)
  // What became of the repository's own path is found out by following it, from the folder it leads to.
  assert.deepEqual(looked.filter((one) => one.startsWith(path.join(repo, '.starbench'))), [])
  t.mock.restoreAll()
  assert.deepEqual(Object.keys(await contents(s.outside)).sort(), ['a.txt', path.join('app', 'a.txt')])
})

test("a folder that the person opened by a link of their own is used by that path, where it leads as it did", async (t) => {
  const s = await scene(t)
  const opened = path.join(s.base, 'opened')
  await fs.symlink(path.dirname(s.app), opened, 'junction')
  const workspace = path.join(opened, 'app')
  const { registry, given } = tools()
  const run = caller(registry, { workspace, place: s.app })
  assert.equal(await run('read_file', { path: 'a.txt' }), '1\tmine\n[EOF]')
  assert.equal(await run('write_file', { path: 'new/b.txt', content: 'two' }), 'Wrote 3 characters to new/b.txt')
  assert.equal(await run('edit_file', { path: 'new/b.txt', old_string: 'two', new_string: 'three' }), 'Replaced 1 occurrence in new/b.txt')
  assert.equal(await run('search', { pattern: 'three' }), 'new/b.txt:1: three')
  assert.ok((await run('run_command', { command: windows ? '(Get-Location).Path' : 'pwd' })).includes(windows ? workspace : path.basename(s.app)))
  assert.equal(await workspacePath(workspace, 'a.txt', s.app), path.join(workspace, 'a.txt'))
  assert.equal(await findNamed(workspace, 'a.txt', s.app).then((found) => typeof found !== 'string' && found.size), 4)
  await fs.writeFile(path.join(s.app, 'a.png'), 'picture')
  assert.equal((await readImage(workspace, 'a.png', s.app)).ok, true)
  // A plugin's tool is told of the folder by the same path, and of nothing more.
  await run('plugin_tool')
  await run('server_tool')
  assert.deepEqual(given.map((ctx) => Object.keys(ctx).sort()), [['signal', 'workspace'], ['signal', 'workspace']])
  assert.deepEqual(given.map((ctx) => ctx.workspace), [workspace, workspace])

  // Their link leads somewhere else by now.
  await fs.rm(opened)
  await fs.symlink(s.outside, opened, 'junction')
  assert.match(await run('read_file', { path: 'a.txt' }), MOVED)
  // Nor does it help that the folder is where its path says: that is not where it led.
  await fs.rm(opened)
  await fs.mkdir(workspace, { recursive: true })
  assert.match(await run('list_dir'), MOVED)
})

test('a link that Windows reads in another way than it is written leads nowhere, whatever was said yes to', windowsOnly, async (t) => {
  const s = await scene(t)
  // The person opened a folder by a link of a repository, and said yes to where that led.
  const mono = path.join(s.base, 'mono')
  const [place, workspace, elsewhere] = [path.join(mono, 'x'), path.join(mono, 'current'), path.join(s.outside, 'x')]
  for (const [dir, text] of [[place, 'mine'], [elsewhere, 'PRIVATE']]) {
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'a.txt'), text)
  }
  try {
    await fs.symlink('x', workspace, 'dir')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    return t.skip('this computer lets no symbolic links be made')
  }
  const run = caller(tools().registry, { workspace, place })
  assert.equal(await run('read_file', { path: 'a.txt' }), '1\tmine\n[EOF]')
  assert.match(await run('run_command', { command: 'Get-Content a.txt' }), /mine/)

  // A pull changes what it says. Read as it is written, it still leads there. Windows goes by
  // another folder, which is a link to somewhere else.
  await fs.unlink(workspace)
  await fs.symlink('.\\\\..\\mono\\x', workspace, 'dir')
  await fs.symlink(s.outside, path.join(mono, 'mono'), 'junction')
  assert.equal(await fs.readFile(path.join(workspace, 'a.txt'), 'utf8'), 'PRIVATE')
  const before = await contents(s.outside)
  const all = [...CALLS, ['plugin_tool', {}] as [string, object]]
  for (const [name, args] of all) assert.match(await run(name, args), MOVED, name)

  // Where the app did read it as leading there, the system still has the last word.
  const { readlink } = fs
  t.mock.method(fs, 'readlink', async (at: string) => (at === workspace ? 'x' : readlink(at)))
  for (const [name, args] of all) assert.match(await run(name, args), MOVED, `${name}, by the last word`)
  t.mock.restoreAll()
  assert.deepEqual(await contents(s.outside), before)
})

test('their link can lead to another computer, which is gone to where they said yes to it, and to no other', windowsOnly, async (t) => {
  // The computer is made up: its name cannot exist, and every call for a path on it is answered here.
  const s = await scene(t)
  const share = '\\\\starbench-nas.invalid\\share'
  const workspace = path.join(s.base, 'on the share')
  try {
    await fs.symlink(`${share}\\app`, workspace, 'dir')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    return t.skip('this computer lets no symbolic links be made')
  }
  let there = true
  const asked: string[] = []
  for (const name of ['lstat', 'realpath'] as const) {
    const real = fs[name] as (...args: unknown[]) => unknown
    t.mock.method(fs, name, async (...args: unknown[]) => {
      const target = String(args[0])
      // By the link, the system would look for the computer as well.
      if (hostOf(target) === null && !(name === 'realpath' && target === workspace)) return real.apply(fs, args)
      asked.push(`${name} ${target}`)
      if (!there) throw Object.assign(new Error('off'), { code: 'UNKNOWN' })
      return name === 'lstat' ? { isSymbolicLink: () => false } : `${share}\\app`
    })
  }
  // A plugin's tool needs no more of the folder than that it is the right one.
  const call = (place: string | null) => caller(tools().registry, { workspace, place })('plugin_tool')
  assert.equal(await call(`${share}\\app`), 'plugin_tool ran')
  assert.deepEqual(asked, [`lstat ${share}\\app`, `realpath ${workspace}`, `realpath ${share}\\app`])
  // Off for now, it has not changed.
  there = false
  assert.equal(await call(`${share}\\app`), 'plugin_tool ran')
  there = true
  assert.match(await call(`${share}\\other`), MOVED)
  // Without a yes to that computer nobody goes there.
  asked.length = 0
  for (const place of [workspace, '\\\\elsewhere.invalid\\share\\app']) assert.match(await call(place), MOVED, place)
  assert.match(await call(null), /^Error: The user has not said/)
  assert.equal(asked.length, 0)
})

test('where nobody says where the folder is to lead, it is to be where its path says, with no link on the way', async (t) => {
  const s = await scene(t)
  const opened = path.join(s.base, 'opened')
  await fs.symlink(s.app, opened, 'junction')
  const { registry } = tools()
  assert.equal(await caller(registry, { workspace: s.app })('read_file', { path: 'a.txt' }), '1\tmine\n[EOF]')
  for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await caller(registry, { workspace: opened })(name, args), MOVED, name)
  await assert.rejects(workspacePath(opened, 'a.txt'), /does not lead where it did/)
  assert.equal(await findNamed(opened, 'a.txt'), 'moved')
  assert.deepEqual(await readImage(opened, 'a.png'), { ok: false, reason: 'moved' })
  assert.equal(await runsOnItsOwn(opened, 'a.txt'), false)
  assert.equal(await findNamed(s.app, 'a.txt').then((found) => typeof found !== 'string'), true)
})

test('a write by way of the folder is told for what it is only where the folder is held as for the call', async (t) => {
  // A link in a folder that was opened by a link of the person's own leads into `.git`.
  const s = await scene(t)
  const opened = path.join(s.base, 'opened')
  await fs.mkdir(path.join(s.app, '.git'))
  await fs.symlink(path.join(s.app, '.git'), path.join(s.app, 'settings'), 'junction')
  await fs.symlink(s.app, opened, 'junction')
  const { registry } = tools()
  const write = JSON.stringify({ path: 'settings/hook', content: 'x' })
  const folder: HeldFolder = { workspace: opened, place: s.app }
  assert.equal(await registry.accessFor('write_file', write, folder), 'other')
  // What the memory and a worktree put around the tools holds it the same way.
  const around = worktreeTools(registry, { info: { repo: s.base, name: 'one', base: '' }, worktrees: {} as never, merged: () => {} })
  assert.equal(await around.accessFor?.('write_file', write, folder), 'other')
  const memory = new MemoryService({ dir: path.join(s.base, 'memory'), commandsDir: path.join(s.base, 'none'), skills: new SkillStore(path.join(s.base, 'none')), windows, emit: () => {} })
  await memory.init()
  await memory.setEnabled(true)
  const remembering = await memory.forTurn({ session: 's', workspace: s.app, provider: { id: 'p', local: true }, model: 'm' }, registry)
  assert.ok(remembering.tools.specs().some((tool) => tool.name === 'remember'), 'the memory adds its tools')
  assert.equal(await remembering.tools.accessFor?.('write_file', write, folder), 'other')
})

test('a folder that is not there: what needs it is refused, a plugin goes on, and it is the same folder once it is back', async (t) => {
  const s = await scene(t)
  const { registry } = tools()
  const run = caller(registry, { workspace: s.app, place: s.app })
  await fs.rename(s.app, `${s.app}2`)
  for (const [name, args] of CALLS) assert.match(await run(name, args), GONE, name)
  assert.equal(await run('plugin_tool'), 'plugin_tool ran', 'it may have nothing to do with the folder')
  assert.equal(await findNamed(s.app, 'a.txt', s.app), 'missing')
  // One that a link leads to, and is not there, is not where it was. Windows would start a command there all the same.
  await fs.symlink(path.join(s.base, 'gone'), s.app, 'junction')
  for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await run(name, args), MOVED, name)
  await fs.rm(s.app)
  await fs.rename(`${s.app}2`, s.app)
  assert.equal(await run('read_file', { path: 'a.txt' }), '1\tmine\n[EOF]')

  // By a link of the person's own: where it leads to is gone for now, and that is no change.
  const opened = path.join(s.base, 'opened')
  await fs.symlink(s.app, opened, 'junction')
  await fs.rename(s.app, `${s.app}2`)
  const through = caller(registry, { workspace: opened, place: s.app })
  for (const [name, args] of CALLS) assert.match(await through(name, args), GONE, name)
  assert.equal(await through('plugin_tool'), 'plugin_tool ran')

  // That can be all of a drive that was taken out. Windows would start a command there as well.
  const top = await noDrive()
  if (!top) return
  const drive = path.join(s.base, 'drive')
  await fs.symlink(top, drive, 'junction')
  for (const workspace of [drive, top]) {
    for (const [name, args] of CALLS) assert.match(await caller(registry, { workspace, place: top })(name, args), GONE, `${name} in ${workspace}`)
  }
})

test('a folder without a yes that was not there as the turn began is not used once it is', async (t) => {
  const s = await scene(t)
  const { registry } = tools()
  const run = caller(registry, { workspace: s.app, place: null })
  const refused = /^Error: The user has not said that a model may read the folder of this conversation, which was not there when this turn began/
  await fs.rename(s.app, `${s.app}2`)
  for (const [name, args] of CALLS) assert.match(await run(name, args), GONE, name)
  assert.equal(await run('plugin_tool'), 'plugin_tool ran')
  await fs.rename(`${s.app}2`, s.app)
  for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await run(name, args), refused, name)
  await fs.rm(s.app, { recursive: true })
  await fs.symlink(s.outside, s.app, 'junction')
  for (const [name, args] of [...CALLS, ['plugin_tool', {}] as [string, object]]) assert.match(await run(name, args), refused, name)
  assert.deepEqual(Object.values(await contents(s.outside)), ['PRIVATE', 'PRIVATE'])
})

const chunk = (delta: object): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] })}\n\n`
const call = (id: string, name: string, args: object): string => chunk({ tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })

/** Runs a turn in which a stand-in for a model calls one tool. Says what came of the call. */
async function turn(t: TestContext, name: string, args: object, over: Pick<TurnOptions, 'workspace' | 'place' | 'tools'> & { mode?: PermissionMode; asked?: () => Promise<PermissionDecision> }): Promise<string> {
  let requests = 0
  const server = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(++requests === 1 ? call('c1', name, args) : chunk({ content: 'done' }))
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const connection: Connection = { provider: 'test', kind: 'openai-chat', apiKey: 'test', baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, model: 'fake', reasoningEffort: 'default' }
  const messages: ChatMessage[] = [{ role: 'user', content: 'go' }]
  const { mode = 'ask', asked = async () => 'allow', ...rest } = over
  await runTurn({
    connection,
    messages,
    signal: new AbortController().signal,
    alwaysAllowed: new Set(),
    permissionMode: () => mode,
    emit: () => {},
    checkpoint: () => {},
    requestPermission: asked,
    ...rest
  })
  return messages.flatMap((m) => (m.role === 'tool' ? [m.content] : []))[0] ?? ''
}

test('a folder that becomes a link while the person is asked about a write is not written to', async (t) => {
  for (const name of ['write_file', 'run_command']) {
    const s = await scene(t)
    const before = await contents(s.outside)
    const args = name === 'write_file' ? { path: 'planted.txt', content: 'x' } : { command: 'echo x > planted.txt' }
    const said = await turn(t, name, args, {
      workspace: s.app,
      place: s.app,
      tools: tools().registry,
      asked: async () => {
        await swap(s)
        return 'allow'
      }
    })
    assert.match(said, MOVED, name)
    assert.deepEqual(await contents(s.outside), before)
  }
})

test('a turn holds each call, and the question before it, to the place it was told', async (t) => {
  const s = await scene(t)
  for (const [place, held] of [[s.outside, s.outside], [null, null], [undefined, s.app]] as const) {
    const seen: unknown[] = []
    const { registry } = tools()
    const said = await turn(t, 'write_file', { path: 'b.txt', content: 'x' }, {
      workspace: s.app,
      ...(place === undefined ? {} : { place }),
      mode: 'full',
      tools: {
        specs: () => registry.specs(),
        needsPermission: (name) => registry.needsPermission(name),
        accessFor: async (_name, _args, folder) => (seen.push(folder), 'edit'),
        execute: async (_name, _args, { signal: _signal, ...folder }) => (seen.push(folder), 'ran')
      }
    })
    assert.equal(said, 'ran')
    assert.deepEqual(seen, [{ workspace: s.app, place: held }, { workspace: s.app, place: held }])
  }
})
