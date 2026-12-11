// Run with: node --test test/shell-path.test.ts
//
// What is opened for the person is opened by the shell of Windows, which does not go by every path
// as Node does. Nothing is opened here: what the shell would be handed is written down. Names that
// end with a dot or a blank have a file of their own (name-ends.test.ts).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { strays } from '../src/main/shell-path.ts'
import { ToolRegistry, registerBuiltinTools, wholePath } from '../src/main/tools.ts'
import { findNamed, howToOpen, openNamed, readImage } from '../src/main/workspace-files.ts'
import type { Shell } from '../src/main/workspace-files.ts'

const windows = process.platform === 'win32'
const windowsOnly = { skip: windows ? false : 'Windows only' }

/** A place that the shell shows the files of the person in, and the one that is a link to anywhere. */
const PLACE = '{59031A47-3F72-44A7-89C5-5595FE6B30EE}'
const LINK = '{0AFACED1-E828-11D1-9187-B532F1E9575D}'

/** A folder for a test, by where it really is, and gone again after it. */
async function scratch(t: TestContext): Promise<string> {
  const base = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'starbench shell ')))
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

/** What the shell is handed for a press on each link, or why it is handed nothing. */
async function pressed(workspace: string, ...addresses: string[]): Promise<string[]> {
  const said: string[] = []
  for (const address of addresses) {
    const asked: string[] = []
    const shell: Shell = {
      openPath: async (full) => {
        asked.push(`open ${path.relative(workspace, full)}`)
        return ''
      },
      showItemInFolder: (full) => void asked.push(`show ${path.relative(workspace, full)}`)
    }
    const outcome = await openNamed(shell, workspace, address)
    assert.equal(asked.length, outcome.ok ? 1 : 0, address)
    // For a desktop.ini, it is told which one.
    assert.equal(outcome.ok || outcome.reason !== 'redirected' || path.basename(outcome.detail ?? '') === 'desktop.ini', true)
    said.push(outcome.ok ? asked[0] : outcome.detail ? `${outcome.reason} by ${path.relative(workspace, path.dirname(outcome.detail))}` : outcome.reason)
  }
  return said
}

/** The short names that Windows gave what lies in a folder, by the whole ones: none on a drive that is set to make none. */
function shortNames(folder: string): Map<string, string> {
  const listed = execFileSync('cmd.exe', ['/d', '/u', '/c', 'dir', '/x', folder], { windowsHide: true }).toString('utf16le')
  return new Map([...listed.matchAll(/\s(\S+~\d+\S*)\s+(\S.*?)\r?$/gm)].map(([, short, whole]) => [whole, short]))
}

test('a short name is written out before it is looked at and handed on', windowsOnly, async (t) => {
  const base = await scratch(t)
  const workspace = path.join(base, 'workspace')
  await put(workspace, 'docs/notes.txt', 'docs./notes.txt', 'docs./sub/run.bat', 'run.vbs', 'run.vbs./in.txt', 'notes.txtx', 'notes.t xt', 'a longer name.txt', 'a longer folder/in.txt', 'a program with a long name.exe')
  const names = shortNames(workspace)
  if (!names.has('docs.')) return t.skip('this drive makes no short names')
  const short = (whole: string): string => {
    const name = names.get(whole)
    assert.ok(name, `${whole} has a short name`)
    return name
  }

  // It has no dot at its end, and stands for a name that has.
  assert.deepEqual(await pressed(workspace, short('docs.'), `${short('docs.')}/notes.txt`, `${short('docs.')}/sub`, `${short('docs.')}/sub/run.bat`, short('run.vbs.'), path.join(workspace, short('run.vbs.'), 'in.txt')), Array(6).fill('elsewhere'))
  // It has no more than three letters of what the name ends with: these are not texts.
  assert.match(short('notes.txtx'), /\.TXT$/)
  assert.match(short('notes.t xt'), /\.TXT$/)
  assert.deepEqual(await pressed(workspace, short('notes.txtx'), short('notes.t xt')), [`show notes.txtx`, `show notes.t xt`])
  // Other short names lead where they stand for, and that is what is handed on.
  assert.deepEqual(await pressed(workspace, short('a longer name.txt'), `${short('a longer folder')}/in.txt`, short('a longer folder'), short('a program with a long name.exe')), [
    'open a longer name.txt',
    `open ${path.join('a longer folder', 'in.txt')}`,
    'open a longer folder',
    'show a program with a long name.exe'
  ])

  // The workspace itself is gone to as it was opened, also by a short name.
  const whole = path.join(base, 'a longer workspace')
  await put(whole, 'a longer name.txt')
  const opened = path.join(base, shortNames(base).get('a longer workspace') ?? 'none')
  for (const name of ['a longer name.txt', shortNames(whole).get('a longer name.txt') ?? 'none']) {
    assert.deepEqual(await wholePath(opened, name), { full: path.join(opened, 'a longer name.txt'), real: path.join(whole, 'a longer name.txt') })
  }
  assert.deepEqual(await wholePath(opened, '.'), { full: opened, real: whole })
})

test('a workspace that was opened by a short name is judged by what it stands for', windowsOnly, async (t) => {
  const base = await scratch(t)
  await put(base, 'work/kept.txt', 'work./notes.txt', 'work./sub/notes.txt')
  const short = shortNames(base).get('work.')
  if (!short) return t.skip('this drive makes no short names')
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  for (const [below, text] of [
    ['', 'this is work./notes.txt'],
    ['sub', 'this is work./sub/notes.txt']
  ]) {
    const workspace = path.join(base, short, below)
    assert.deepEqual(await pressed(workspace, 'notes.txt', '.'), ['elsewhere', 'elsewhere'])
    const run = (name: string, args: object): Promise<string> => tools.execute(name, JSON.stringify(args), { workspace, signal: new AbortController().signal })
    // A command would start in the right folder, and PowerShell would work in another one.
    const refused = await run('run_command', { command: 'Set-Content -Path ran.txt -Value ran' })
    assert.ok(refused.startsWith(`Error: The command was not run: in the path of the workspace (${workspace}, which is ${path.join(base, 'work.', below)}), a name ends with a dot`), refused)
    // The app itself takes names as they are.
    assert.equal(await run('read_file', { path: 'notes.txt' }), `1\t${text}\n[EOF]`)
    assert.match(await run('write_file', { path: 'new.txt', content: 'new' }), /^Wrote 3 characters/)
  }
  assert.deepEqual([await fs.readdir(path.join(base, 'work')), (await fs.readdir(path.join(base, 'work.'))).sort(), (await fs.readdir(path.join(base, 'work.', 'sub'))).sort()], [['kept.txt'], ['new.txt', 'notes.txt', 'sub'], ['new.txt', 'notes.txt']])
})

test('nothing in a folder that the shell takes for a place of its own by its name is opened', windowsOnly, async (t) => {
  const workspace = path.join(await scratch(t), 'workspace')
  const [upper, lower] = [PLACE, PLACE.toLowerCase()]
  const places = [`x.${upper}`, `x.${lower}`, `.${upper}`, `x.y.${upper}`, `x.{12345678-1234-1234-1234-123456789abc}`]
  // Anything else is an ordinary name.
  const plain = [upper, `x${upper}`, `x.${upper}y`, `x.${upper}.y`, `x.${upper.slice(1, -1)}`, `x.{}`, `x.{env}`, `{{cookiecutter.name}}`, `x.${upper.replace('-', '')}`]
  for (const name of [...places, ...plain]) await put(workspace, `${name}/in.txt`, `${name}/sub/run.bat`, `${name}/sub/pic.png`)
  for (const name of places) {
    assert.deepEqual(await pressed(workspace, name, `${name}/in.txt`, `${name}/sub`, `${name}/sub/run.bat`, path.join(workspace, name, 'in.txt')), Array(5).fill('elsewhere'), name)
    assert.deepEqual(await readImage(workspace, `${name}/sub/pic.png`).then((read) => read.ok), true, 'the app itself reads it as ever')
    const inner = path.join(workspace, name, 'sub')
    assert.deepEqual(await pressed(inner, 'run.bat', '.'), ['elsewhere', 'elsewhere'], 'the workspace lies in such a folder')
  }
  for (const name of plain) {
    const [folder, ...rest] = await pressed(workspace, name, `${name}/in.txt`, `${name}/sub/run.bat`)
    assert.ok([`open ${name}`, `show ${name}`].includes(folder), folder)
    assert.deepEqual(rest, [`open ${path.join(name, 'in.txt')}`, `show ${path.join(name, 'sub', 'run.bat')}`])
  }

  const short = shortNames(workspace).get(`x.${upper}`)
  if (short) assert.deepEqual(await pressed(workspace, `${short}/in.txt`, short), ['elsewhere', 'elsewhere'])
})

test('a folder that its name alone makes a link to another computer is never gone into by the shell', windowsOnly, async (t) => {
  const base = await scratch(t)
  // All of this can come with a clone. What the shell would go by is the file `target.lnk`, as soon as it is handed a path in there.
  const name = `net.${LINK}`
  const workspace = path.join(base, 'workspace')
  await put(workspace, `${name}/target.lnk`, `${name}/in.txt`, `${name}/run.bat`, `${name}/docs/in.txt`, 'notes.txt')
  assert.deepEqual(await pressed(workspace, name, `${name}/in.txt`, `${name}/run.bat`, `${name}/docs`, `${name}/docs/in.txt`, `${name}/target.lnk`), Array(6).fill('elsewhere'))
  assert.deepEqual(await pressed(workspace, 'notes.txt', '.'), ['open notes.txt', 'open '])
  // By way of a link, by a short name, and where the conversation is in there.
  await fs.symlink(path.join(workspace, name, 'docs'), path.join(workspace, 'docs'), 'junction')
  assert.deepEqual(await pressed(workspace, 'docs/in.txt', 'docs'), ['elsewhere', 'elsewhere'])
  const short = shortNames(workspace).get(name)
  if (short) assert.deepEqual(await pressed(workspace, `${short}/in.txt`), ['elsewhere'])
  for (const inner of [path.join(workspace, name), path.join(workspace, name, 'docs'), ...(short ? [path.join(workspace, short, 'docs')] : [])]) {
    assert.deepEqual(await pressed(inner, 'in.txt', '.'), ['elsewhere', 'elsewhere'], inner)
  }
})

test('nothing in a folder that its desktop.ini could make another place is opened', windowsOnly, async (t) => {
  const base = await scratch(t)
  const utf16 = (text: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
  const says = (line: string): string => `[.ShellClassInfo]\r\n${line}\r\n`
  const given = says(`CLSID2=${LINK}`)
  // Windows takes this for CLSID2 as well, in UTF-16: there is a soft hyphen (U+00AD) in it.
  const hidden = says(`CLS${String.fromCharCode(0xad)}ID2=${LINK}`)
  const other: Record<string, string | Buffer> = {
    plain: given,
    'small letters': given.toLowerCase(),
    'no line end': given.trimEnd(),
    'blanks before it': says(`CLSID2 =  \t ${LINK}`),
    'more behind it': says(`CLSID=${PLACE},1`),
    'UTF-16': utf16(given),
    'UTF-16 without a mark': Buffer.from(given, 'utf16le'),
    'a soft hyphen, UTF-16': utf16(hidden),
    'a section first': `[${PLACE}]\r\nProp2=31,a title\r\n${given}`,
    'much in front of it': `[Other]\r\n${'a=b\r\n'.repeat(30_000)}${given}`,
    'too large to look at': `[Other]\r\n${'a=b\r\n'.repeat(250_000)}`
  }
  for (const [what, ini] of Object.entries(other)) {
    const workspace = path.join(base, `other ${what}`)
    await put(workspace, 'docs/in.txt', 'docs/sub/in.txt', 'docs/sub/run.bat', 'docs/sub/pic.png', 'beside/in.txt')
    await fs.writeFile(path.join(workspace, 'docs', 'desktop.ini'), ini)
    assert.deepEqual(await pressed(workspace, 'docs', 'docs/in.txt', 'docs/sub', 'docs/sub/in.txt', 'docs/sub/run.bat', 'docs/desktop.ini'), Array(6).fill('redirected by docs'), what)
    assert.deepEqual(await pressed(workspace, 'beside', 'beside/in.txt', '.'), ['open beside', `open ${path.join('beside', 'in.txt')}`, 'open '], what)
    assert.equal((await readImage(workspace, 'docs/sub/pic.png')).ok, true, 'the app itself reads it as ever')
  }

  // It counts in any folder on the way: where the conversation is, and above that.
  const above = path.join(base, 'above')
  await put(above, 'workspace/notes.txt', 'workspace/docs/in.txt')
  for (const folder of [path.join(above, 'workspace'), above]) {
    const file = path.join(folder, 'Desktop.INI')
    await fs.writeFile(file, given)
    assert.deepEqual(await pressed(path.join(above, 'workspace'), 'notes.txt', 'docs', 'docs/in.txt', '.'), Array(4).fill(`redirected by ${path.relative(path.join(above, 'workspace'), folder)}`), folder)
    await fs.rm(file)
  }
  assert.deepEqual(await pressed(path.join(above, 'workspace'), 'notes.txt', '.'), ['open notes.txt', 'open '])

  // A link in its place is not gone by, wherever it leads. One that leads nowhere is enough.
  await fs.symlink(path.join(base, 'nothing'), path.join(above, 'workspace', 'docs', 'desktop.ini'), 'junction')
  assert.deepEqual(await pressed(path.join(above, 'workspace'), 'docs/in.txt', 'notes.txt'), ['redirected by docs', 'open notes.txt'])
})

test('an ordinary desktop.ini keeps nothing from being opened', windowsOnly, async (t) => {
  const base = await scratch(t)
  const usual: Record<string, string> = {
    'an icon': '[.ShellClassInfo]\r\nIconResource=C:\\Windows\\System32\\shell32.dll,4\r\n[ViewState]\r\nMode=\r\nVid=\r\nFolderType=Generic\r\n',
    'a name in other languages': '[.ShellClassInfo]\r\nLocalizedResourceName=@%SystemRoot%\\system32\\shell32.dll,-21770\r\n',
    // A note on a folder stands in a section that is called by a GUID.
    'a note': '[.ShellClassInfo]\r\nInfoTip=a note\r\n[{F29F85E0-4FF9-1068-AB91-08002B27B3D9}]\r\nProp2=31,a title\r\n',
    'not a GUID': '[.ShellClassInfo]\r\nInfoTip={1234}, 0AFACED1-E828-11D1-9187-B532F1E9575D\r\nCLSID=\r\n',
    nothing: ''
  }
  for (const [what, text] of Object.entries(usual)) {
    for (const ini of [Buffer.from(text, 'latin1'), Buffer.from(text, 'utf16le')]) {
      const workspace = path.join(base, `${what} ${ini.length}`)
      await put(workspace, 'docs/in.txt', 'docs/run.bat')
      for (const folder of [workspace, path.join(workspace, 'docs')]) await fs.writeFile(path.join(folder, 'desktop.ini'), ini)
      assert.deepEqual(await pressed(workspace, 'docs', 'docs/in.txt', 'docs/run.bat', 'desktop.ini', '.'), ['open docs', `open ${path.join('docs', 'in.txt')}`, `show ${path.join('docs', 'run.bat')}`, 'open desktop.ini', 'open '], what)
    }
  }
  const folder = path.join(base, 'a folder of that name')
  await put(folder, 'desktop.ini/in.txt')
  assert.deepEqual(await pressed(folder, 'desktop.ini/in.txt'), [`open ${path.join('desktop.ini', 'in.txt')}`])
})

test('only Windows goes by a path in ways of its own', { skip: windows ? 'not on Windows' : false }, async (t) => {
  const base = await scratch(t)
  await put(base, 'docs./in.txt', `x.${PLACE}/in.txt`)
  await fs.writeFile(path.join(base, 'docs.', 'desktop.ini'), `[.ShellClassInfo]\r\nCLSID2=${LINK}\r\n`)
  assert.deepEqual(await pressed(base, 'docs./in.txt', `x.${PLACE}/in.txt`), ['open docs./in.txt', `open x.${PLACE}/in.txt`])
})

test('what a press does hangs on where the file really is', async (t) => {
  const workspace = path.join(await scratch(t), 'workspace')
  await put(workspace, 'notes.txt', 'run.bat')
  const found = await findNamed(workspace, 'notes.txt')
  assert.ok(typeof found !== 'string')
  assert.deepEqual([found.full, found.real, howToOpen(found), await strays(found)], [path.join(workspace, 'notes.txt'), path.join(workspace, 'notes.txt'), 'open', null])
  assert.equal(howToOpen({ ...found, real: path.join(workspace, 'run.bat') }), 'reveal')
})
