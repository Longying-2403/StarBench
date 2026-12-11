// Run with: node --test test/search-worker.test.ts
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstat, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { isWhole } from '../src/shared/well-formed.ts'
import { gitEnv, gitProgram } from '../src/main/git.ts'
import { ToolRegistry, registerBuiltinTools, searchInWorker } from '../src/main/tools.ts'

const program = gitProgram()
/** Three marks for what cannot be read (U+FFFD): what Node tells for three bytes that are no text. */
const told = String.fromCharCode(0xfffd).repeat(3)

async function folder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'starbench search '))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function searchIn(workspace: string): (args: Record<string, unknown>) => Promise<string> {
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  return (args) => tools.execute('search', JSON.stringify(args), { workspace, signal: new AbortController().signal })
}

test('the tool and registry truncate a long search result only once, between whole characters', async (t) => {
  const workspace = await folder(t)
  const emoji = '🎉'
  // With the path, line number and newline, each hit takes 300 positions. The generic cut reserves 48 for its note.
  const kept = 30_000 - 48 - 1
  const prefix = (index: number) => `hit.txt:${index + 1}: `
  const lines = Array.from({ length: 110 }, (_, index) => {
    const line = 'x'.repeat(299 - prefix(index).length)
    if (index !== Math.floor(kept / 300)) return line
    const at = kept % 300 - prefix(index).length
    return line.slice(0, at) + emoji + line.slice(at + emoji.length)
  })
  await writeFile(path.join(workspace, 'hit.txt'), lines.join('\n'))
  const original = lines.map((line, index) => prefix(index) + line).join('\n')
  assert.equal(original.slice(kept, kept + 2), emoji)
  const result = await searchIn(workspace)({ path: 'hit.txt', pattern: 'x' })
  assert.ok(isWhole(result))
  assert.ok(result.length <= 30_000)
  assert.equal(result, original.slice(0, kept) + `\n… [truncated ${original.length - kept} characters]`)
})

/**
 * Has git check out a folder `d?` with a file in it, and a file `f?.txt`, where `?` is three bytes
 * that are no text. On Windows it makes half a character of them. Node tells them as three marks
 * for what cannot be read (`told`), by which neither is found. False where this system has no
 * such names.
 */
async function oddNames(dir: string): Promise<boolean> {
  await mkdir(dir, { recursive: true })
  const env = gitEnv(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(dir, 'no such file') })
  const run = (args: string[], input = ''): unknown => execFileSync(program!, args, { cwd: dir, env, input, windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
  run(['init', '-q', '-b', 'main', '.'])
  const commit = ['blob', 'mark :1', 'data 5', 'inner', 'commit refs/heads/main', 'committer Scratch <scratch@example.invalid> 0 +0000', 'data 0']
  run(['fast-import', '--quiet'], [...commit, 'M 100644 :1 "d\\355\\240\\200/a.txt"', 'M 100644 :1 "f\\355\\240\\200.txt"', ''].join('\n'))
  try {
    run(['reset', '-q', '--hard'])
  } catch {
    return false
  }
  await rm(path.join(dir, '.git'), { recursive: true, maxRetries: 10, retryDelay: 200 })
  const names = await readdir(dir)
  const missing = (name: string): Promise<boolean> => lstat(path.join(dir, name)).then(() => false, () => true)
  return names.includes(`d${told}`) && (await missing(`d${told}`)) && (await missing(`f${told}.txt`))
}

/** How often the main thread gets to run something else while `work` runs. */
async function ticksDuring(work: () => Promise<unknown>): Promise<number> {
  let ticks = 0
  const timer = setInterval(() => ticks++, 10)
  try {
    await work()
  } finally {
    clearInterval(timer)
  }
  return ticks
}

test('a search goes by no name that may be another one to a link that is called that', { skip: program ? false : 'git is not installed' }, async (t) => {
  const base = await folder(t)
  const [dir, outside] = [path.join(base, 'work'), path.join(base, 'outside')]
  if (!(await oddNames(dir))) return t.skip('this system has no such names')
  await mkdir(outside)
  await writeFile(path.join(outside, 'a.txt'), 'PRIVATE')
  try {
    await symlink(path.join('..', 'outside'), path.join(dir, `d${told}`), 'dir')
    await symlink(path.join('..', 'outside', 'a.txt'), path.join(dir, `f${told}.txt`), 'file')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EPERM') throw err
    return t.skip('this computer lets no symbolic links be made')
  }
  const search = searchIn(dir)
  assert.equal(await search({ pattern: 'PRIVATE' }), 'No matches')
  for (const name of [`d${told}`, `f${told}.txt`, `d${told}/a.txt`]) assert.match(await search({ pattern: 'PRIVATE', path: name }), /^Error: Path leads outside the workspace/, name)

  // What is really called that is found, as ever, and once where others are told as the same.
  const real = path.join(base, 'real')
  assert.ok(await oddNames(real))
  await mkdir(path.join(real, `d${told}`))
  await writeFile(path.join(real, `d${told}`, 'a.txt'), 'found once')
  assert.equal(await searchIn(real)({ pattern: 'found once' }), `d${told}/a.txt:1: found once`)
  await mkdir(path.join(dir, `sub${told}`))
  for (const name of [`file${told}.txt`, path.join(`sub${told}`, 'a.txt')]) await writeFile(path.join(dir, name), 'found here')
  const hits = (await search({ pattern: 'found here' })).split('\n').sort()
  assert.deepEqual(hits, [`file${told}.txt:1: found here`, `sub${told}/a.txt:1: found here`])
})

test('the app keeps going while a search with a slow pattern runs', async (t) => {
  const dir = await folder(t)
  // Nested repetition against a line that almost matches: the time doubles with every letter. This
  // takes about a second, and may take thirty.
  await writeFile(path.join(dir, 'slow.txt'), `${'a'.repeat(22)}!\n`)
  const search = searchIn(dir)
  let output = ''
  const ticks = await ticksDuring(async () => {
    output = await search({ pattern: '^(a+)+$' })
  })
  assert.equal(output, 'No matches')
  assert.ok(ticks >= 3, `the main thread ran ${ticks} times meanwhile`)
})

test('a search that would run for ever is stopped when its time is up', async (t) => {
  const dir = await folder(t)
  await writeFile(path.join(dir, 'slow.txt'), `${'a'.repeat(40)}!\n`)
  const started = Date.now()
  await assert.rejects(
    searchInWorker({ start: dir, directory: true, named: '', pattern: '^(a+)+$', flags: '' }, new AbortController().signal, 300),
    /took longer than 0\.3 seconds/
  )
  assert.ok(Date.now() - started < 25_000, 'by then, and not by the thirty seconds that it is usually given')
})

test('a search ends with the turn', async (t) => {
  const dir = await folder(t)
  await writeFile(path.join(dir, 'slow.txt'), `${'a'.repeat(40)}!\n`)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), 100)
  assert.equal(await searchInWorker({ start: dir, directory: true, named: '', pattern: '^(a+)+$', flags: '' }, stop.signal, 10_000), 'cancelled')
})

test('an ordinary search finds what it did before, and leaves out what it did before', async (t) => {
  const dir = await folder(t)
  await mkdir(path.join(dir, 'src'))
  await mkdir(path.join(dir, 'node_modules', 'dep'), { recursive: true })
  await writeFile(path.join(dir, 'src', 'a.ts'), 'const needle = 1\nother\n  needle again  \n')
  await writeFile(path.join(dir, 'node_modules', 'dep', 'index.js'), 'needle')
  await writeFile(path.join(dir, 'blob.bin'), Buffer.from('needle\u0000'))
  await writeFile(path.join(dir, 'many.txt'), 'hit\n'.repeat(250))
  const search = searchIn(dir)
  assert.equal(await search({ pattern: 'needle' }), 'src/a.ts:1: const needle = 1\nsrc/a.ts:3: needle again')
  assert.equal(await search({ pattern: 'NEEDLE', case_insensitive: true, path: 'src/a.ts' }), 'src/a.ts:1: const needle = 1\nsrc/a.ts:3: needle again')
  const many = await search({ pattern: '^hit$', path: 'many.txt' })
  assert.equal(many.split('\n').length, 201)
  assert.match(many, /… \[stopped at 200 matches\]$/)
  assert.match(await search({ pattern: '(' }), /^Error: Invalid regular expression/)
  assert.match(await search({ pattern: 'x', path: 'nowhere' }), /^Error: ENOENT/)
})
