// Run with: node --test test/name-ends.test.ts
//
// Windows takes the dots and blanks off the end of a name, where Node takes the name as it is. A
// path that was looked at with Node can lead to something else once it is handed on: the path of a
// folder called `run.vbs.` to the script `run.vbs` beside it, for one. Nothing is opened here:
// what would be is written down.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { asWritten } from '../src/main/real-path.ts'
import { strays } from '../src/main/shell-path.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { findNamed, openNamed, readImage } from '../src/main/workspace-files.ts'
import type { Shell } from '../src/main/workspace-files.ts'

const windows = process.platform === 'win32'
const windowsOnly = { skip: windows ? false : 'Windows only' }

/** What a name can end with that Windows takes off it. */
const ENDS = ['.', '..', ' ', '  ', '. ', ' .', '. .']

/** A folder for a test, by where it really is, and gone again after it. */
async function scratch(t: TestContext): Promise<string> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench ends ')))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  return base
}

/** Makes files, with the folders they lie in, each by its path from `base`. */
async function put(base: string, ...names: string[]): Promise<void> {
  for (const name of names) {
    const file = path.join(base, name)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, `this is ${name}`)
  }
}

/** A shell that only writes down what it is asked for, and says `error` of everything it is to open. */
function noted(error = ''): { shell: Shell; asked: string[] } {
  const asked: string[] = []
  const shell: Shell = {
    openPath: async (full) => {
      asked.push(`open ${full}`)
      return error
    },
    showItemInFolder: (full) => void asked.push(`show ${full}`)
  }
  return { shell, asked }
}

/** Runs one of the app's own tools in a workspace. */
function toolsIn(workspace: string, place: string = workspace): (name: string, args: object) => Promise<string> {
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  return (name, args) => tools.execute(name, JSON.stringify(args), { workspace, place, signal: new AbortController().signal })
}

test('Windows goes by a path as it is written, but for names that end with a dot or a blank', () => {
  const taken = ['C:\\work\\notes.txt', 'C:\\work\\a. b\\v1.2', 'C:\\work\\ lead', 'C:\\work\\.config', 'C:\\work\\..hidden', 'C:\\work\\文件', 'C:\\work\\', 'C:\\', '\\\\server\\share\\a', 'new.txt', '']
  // Nor is the name of a computer one that counts.
  taken.push('\\\\nas.lan.\\share\\a', '\\\\nas.lan.\\share', '\\\\nas.lan.\\share.\\a.txt')
  // Other blanks and dots stay where they are: U+00A0, U+3000, U+200B, U+FF0E, U+3002 and U+2026.
  taken.push(...[0xa0, 0x3000, 0x200b, 0xff0e, 0x3002, 0x2026].map((code) => `C:\\work\\name${String.fromCharCode(code)}`))
  for (const target of taken) assert.equal(asWritten(target), true, JSON.stringify(target))
  for (const end of ENDS) {
    for (const target of [`C:\\work\\run.vbs${end}`, `C:\\work${end}\\a.txt`, `C:\\a${end}\\b\\c.txt`, `C:/work${end}/a.txt`, `\\\\server\\share\\a${end}\\b`, `\\\\nas.lan.\\share\\a${end}`, `run${end}`]) {
      assert.equal(asWritten(target), !windows, JSON.stringify(target))
    }
  }
})

test('a press on a link to a file opens it, or points it out, and says where neither was done', async (t) => {
  const workspace = path.join(await scratch(t), 'workspace')
  await put(workspace, 'notes.txt', 'run.vbs', 'docs/in.txt', 'v1.2/in.txt', ' lead/ in.txt', '.hidden/a. b.txt')
  const at = (...names: string[]): string => path.join(workspace, ...names)
  for (const [address, how, asked] of [
    ['notes.txt', 'opened', `open ${at('notes.txt')}`],
    ['docs', 'opened', `open ${at('docs')}`],
    ['run.vbs', 'revealed', `show ${at('run.vbs')}`],
    ['v1.2', 'revealed', `show ${at('v1.2')}`],
    ['v1.2/in.txt', 'opened', `open ${at('v1.2', 'in.txt')}`],
    ['%20lead/%20in.txt', 'opened', `open ${at(' lead', ' in.txt')}`],
    ['.hidden/a.%20b.txt', 'opened', `open ${at('.hidden', 'a. b.txt')}`]
  ] as const) {
    const told = noted()
    assert.deepEqual(await openNamed(told.shell, workspace, address), { ok: true, how }, address)
    assert.deepEqual(told.asked, [asked])
  }

  const refusing = noted('no program for it')
  assert.deepEqual(await openNamed(refusing.shell, workspace, 'notes.txt'), { ok: false, reason: 'failed', detail: 'no program for it' })
  const none = noted()
  assert.deepEqual(await openNamed(none.shell, workspace, 'nowhere.txt'), { ok: false, reason: 'missing' })
  assert.deepEqual(await openNamed(none.shell, workspace, '../notes.txt'), { ok: false, reason: 'outside' })
  assert.deepEqual(await openNamed(none.shell, workspace, 'notes.txt', at('docs')), { ok: false, reason: 'moved' }, 'where the folder itself is not what it was')
  assert.deepEqual(none.asked, [])
})

test('what Windows would take for something else is neither opened nor pointed out', windowsOnly, async (t) => {
  const base = await scratch(t)
  for (const [i, end] of ENDS.entries()) {
    const workspace = path.join(base, `workspace ${i}`)
    // What lies beside it is what Windows would go to: a script, another text, another folder.
    await put(workspace, 'run.vbs', `run.vbs${end}/in.txt`, 'notes.txt', `notes.txt${end}`, 'docs/a.txt', 'docs/sub/b.txt', `docs${end}/a.txt`, `docs${end}/run.bat`, `docs${end}/sub/b.txt`, `docs${end}/pic.png`)
    const told = noted()
    for (const name of [`run.vbs${end}`, `run.vbs${end}/in.txt`, `notes.txt${end}`, `docs${end}`, `docs${end}/a.txt`, `docs${end}/run.bat`, `docs${end}/sub`, `docs${end}/sub/b.txt`, `docs${end}/pic.png`]) {
      for (const address of [name, encodeURI(name), path.join(workspace, name)]) {
        const found = await findNamed(workspace, address)
        assert.ok(typeof found !== 'string', `${JSON.stringify(address)} is there for Node`)
        assert.equal(found.full, path.join(workspace, name))
        assert.deepEqual(await strays(found), { reason: 'elsewhere' })
        assert.deepEqual(await openNamed(told.shell, workspace, address), { ok: false, reason: 'elsewhere' }, JSON.stringify(address))
      }
    }
    // It hangs on where the file really is: a link to such a folder is no way around it, and a link by such a name is none to it.
    await fs.symlink(path.join(workspace, `docs${end}`), path.join(workspace, 'to-it'), 'junction')
    await fs.symlink(path.join(workspace, 'docs'), path.join(workspace, `from${end}`), 'junction')
    for (const address of ['to-it', 'to-it/a.txt', 'to-it/run.bat']) assert.deepEqual(await openNamed(told.shell, workspace, address), { ok: false, reason: 'elsewhere' }, address)
    assert.deepEqual(told.asked, [], 'the shell was handed nothing')
    assert.deepEqual(await openNamed(told.shell, workspace, encodeURI(`from${end}/a.txt`)), { ok: true, how: 'opened' })
    assert.deepEqual(told.asked, [`open ${path.join(workspace, 'docs', 'a.txt')}`])
    // A picture is only read and drawn, by the app itself.
    assert.equal((await readImage(workspace, encodeURI(`docs${end}/pic.png`))).ok, true)

    // The same where it is a folder that the workspace lies in, or the workspace itself.
    const odd = path.join(base, `odd ${i}${end}`)
    await put(odd, 'notes.txt', 'inner/notes.txt')
    for (const folder of [odd, path.join(odd, 'inner')]) {
      const none = noted()
      for (const address of ['notes.txt', '.']) assert.deepEqual(await openNamed(none.shell, folder, address), { ok: false, reason: 'elsewhere' }, `${JSON.stringify(folder)} ${address}`)
      assert.deepEqual(none.asked, [])
    }
  }
})

test('nothing new is given a name that ends with a dot or a blank, and what has one can be changed', windowsOnly, async (t) => {
  const base = await scratch(t)
  for (const [i, end] of ENDS.entries()) {
    const workspace = path.join(base, `workspace ${i}`)
    await put(workspace, 'kept.txt', `there${end}/in.txt`, `file.txt${end}`)
    const run = toolsIn(workspace)
    const before = (await fs.readdir(workspace)).sort()
    for (const name of [`new.txt${end}`, `new${end}/a.txt`, `new/deeper${end}/a.txt`, `new${end}/deeper/a.txt`, `there${end}/new.txt${end}`, `there${end}/new${end}/a.txt`, path.join(workspace, `new${end}`, 'a.txt')]) {
      assert.match(await run('write_file', { path: name, content: 'x' }), /^Error: Path has a new name in it that ends with a dot or a blank, which is not allowed: /, JSON.stringify(name))
    }
    assert.deepEqual((await fs.readdir(workspace)).sort(), before, 'no folder was made on the way')
    assert.deepEqual(await fs.readdir(path.join(workspace, `there${end}`)), ['in.txt'])

    // What is there is read, changed and written over as ever, and so is something new beside it.
    assert.equal(await run('read_file', { path: `file.txt${end}` }), `1\tthis is file.txt${end}\n[EOF]`)
    assert.match(await run('edit_file', { path: `file.txt${end}`, old_string: 'this', new_string: 'that' }), /^Replaced 1 occurrence/)
    assert.match(await run('write_file', { path: `there${end}/in.txt`, content: 'changed' }), /^Wrote 7 characters/)
    assert.match(await run('write_file', { path: `there${end}/new.txt`, content: 'new' }), /^Wrote 3 characters/)
    assert.match(await run('list_dir', { path: `there${end}` }), /^in\.txt\nnew\.txt$/)
    assert.match(await run('search', { path: `there${end}`, pattern: 'changed' }), /in\.txt:1: changed/)
    for (const name of ['made/v1.2/a. b.txt', ' lead/ a.txt', '.hidden/.env']) assert.match(await run('write_file', { path: name, content: 'x' }), /^Wrote 1 characters/, name)
    assert.deepEqual([await fs.readFile(path.join(workspace, `file.txt${end}`), 'utf8'), await fs.readFile(path.join(workspace, `there${end}`, 'in.txt'), 'utf8')], [`that is file.txt${end}`, 'changed'])
  }
  // A name like that is not asked about, as nothing is written by it.
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const workspace = path.join(base, 'workspace 0')
  assert.equal(await tools.accessFor('write_file', JSON.stringify({ path: 'new./a.txt', content: 'x' }), { workspace, place: workspace }), 'edit')
})

test('where Windows takes the workspace for another folder, no command is run', windowsOnly, async (t) => {
  const base = await scratch(t)
  for (const [i, end] of ENDS.entries()) {
    const other = path.join(base, `work ${i}`)
    const odd = `${other}${end}`
    await put(other, 'sub/kept.txt')
    await put(odd, 'sub/kept.txt')
    // A command only says where it is: it starts in the other folder, by the name without its end.
    const started = spawnSync(process.execPath, ['-e', 'console.log(process.cwd())'], { cwd: odd, encoding: 'utf8', windowsHide: true })
    assert.equal(started.stdout.trim(), other, 'that is where Windows goes')

    for (const workspace of [odd, path.join(odd, 'sub'), `${odd}\\`]) {
      const run = toolsIn(workspace)
      assert.match(await run('run_command', { command: 'Set-Content -Path ran.txt -Value ran' }), /^Error: The command was not run: in the path of the workspace /, JSON.stringify(workspace))
    }
    for (const folder of [odd, other]) assert.deepEqual([await fs.readdir(folder), await fs.readdir(path.join(folder, 'sub'))], [['sub'], ['kept.txt']], 'nothing ran in either')
  }
  // A link that the workspace was opened by has such a name, and where it leads has none.
  await put(base, 'real/notes.txt', 'link/notes.txt')
  const [real, opened] = [path.join(base, 'real'), path.join(base, 'link.')]
  await fs.symlink(real, opened, 'junction')
  assert.match(await toolsIn(opened, real)('run_command', { command: 'Set-Content -Path ran.txt -Value ran' }), /^Error: The command was not run: in the path of the workspace \(.*link\.\), /)
  assert.deepEqual([await fs.readdir(real), await fs.readdir(path.join(base, 'link'))], [['notes.txt'], ['notes.txt']])
  const none = noted()
  for (const address of ['notes.txt', '.']) assert.deepEqual(await openNamed(none.shell, opened, address, real), { ok: false, reason: 'elsewhere' })
  assert.deepEqual(none.asked, [])

  const plain = path.join(base, 'v1.2', ' lead')
  await put(plain, 'kept.txt')
  assert.match(await toolsIn(plain)('run_command', { command: 'Set-Content -Path ran.txt -Value ran' }), /\[exit code 0\]$/)
  assert.deepEqual((await fs.readdir(plain)).sort(), ['kept.txt', 'ran.txt'])
})
