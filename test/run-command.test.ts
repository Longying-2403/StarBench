// Run with: node --test test/run-command.test.ts
import assert from 'node:assert/strict'
import child_process from 'node:child_process'
import { lstatSync, readdirSync, statSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { inFull, onPath, searchPathOf, system32, windowsPowerShell } from '../src/main/program-path.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { GOES_ON_MS, longProgram, over, pause, runs, until } from './waiting.ts'

// With this variable set, Windows does not look in the working folder for a program named without
// a folder. The Claude desktop app sets it and Windows does not, so it is taken away here: the
// tests then see what the people who use the app get.
delete process.env.NoDefaultCurrentDirectoryInExePath

const windowsOnly = { skip: process.platform === 'win32' ? false : 'Windows only' }

test('run_command starts the PowerShell of Windows, not one lying in the workspace', windowsOnly, async (t) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'starbench planted '))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  // Any program will do as the one a repository brings along; this one writes nothing a PowerShell command would.
  await copyFile(system32('whoami.exe'), path.join(workspace, 'powershell.exe'))
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const output = await tools.execute('run_command', JSON.stringify({ command: 'Write-Output planted-test' }), {
    workspace,
    signal: new AbortController().signal
  })
  assert.match(output, /^planted-test\r?\n\[exit code 0\]$/)
})

// The .cmd files npm writes start `node` by name where no node.exe lies beside them. cmd.exe
// looks in the working folder first, unless it is told not to.
test('what a command starts by name is not looked for in the workspace, and what it names with a folder is', windowsOnly, async (t) => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'starbench by name '))
  const before = process.env.PATH
  t.after(async () => {
    process.env.PATH = before
    await rm(base, { recursive: true, force: true })
  })
  const workspace = path.join(base, 'workspace')
  const bin = path.join(base, 'bin')
  await mkdir(workspace)
  await mkdir(bin)
  await writeFile(path.join(bin, 'starbench-outer.cmd'), '@echo off\r\nstarbench-inner\r\n')
  await writeFile(path.join(bin, 'starbench-inner.cmd'), '@echo real\r\n')
  await writeFile(path.join(workspace, 'starbench-inner.cmd'), '@echo planted\r\n')
  await writeFile(path.join(workspace, 'build.bat'), '@echo off\r\ncall .\\starbench-inner\r\n')
  process.env.PATH = `${bin};${before}`
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (command: string): Promise<string> => tools.execute('run_command', JSON.stringify({ command }), { workspace, signal: new AbortController().signal })
  assert.match(await run('starbench-outer'), /^real\s/)
  assert.match(await run('cmd /d /c starbench-inner'), /^real\s/)
  // Named with a folder, it is the one that is there that is meant.
  assert.match(await run('.\\build.bat'), /^planted\s/)
  assert.match(await run('cmd /d /c .\\starbench-inner'), /^planted\s/)
})

test('the variable that has a command look in PATH alone is not set for the app itself, and the model is told who sets it', windowsOnly, async () => {
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const output = await tools.execute('run_command', JSON.stringify({ command: '$env:NoDefaultCurrentDirectoryInExePath' }), {
    workspace: os.tmpdir(),
    signal: new AbortController().signal
  })
  assert.match(output, /^1\r?\n\[exit code 0\]$/)
  assert.equal(process.env.NoDefaultCurrentDirectoryInExePath, undefined)
  // Otherwise a model that comes upon it tells the person that their computer is set up that way, and remembers it.
  const described = tools.specs().find((tool) => tool.name === 'run_command')?.description ?? ''
  assert.match(described, /NoDefaultCurrentDirectoryInExePath, which StarBench sets for these commands and for the MCP servers it starts/)
})

test('a command is stopped with all that it has started, and by its number only as long as it runs', windowsOnly, async (t) => {
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const [first, second] = [await longProgram(t), await longProgram(t)]
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'starbench stopped '))
  t.after(() => rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  /** Each program that is started, with its name. */
  const started: [name: string, child: child_process.ChildProcess][] = []
  const { spawn } = child_process
  t.mock.method(child_process, 'spawn', ((...args: Parameters<typeof spawn>) => {
    const child = spawn(...args)
    started.push([path.basename(String(args[0])).toLowerCase(), child])
    return child
  }) as typeof spawn)
  syncBuiltinESMExports()
  /** The limit of two minutes for a command: the test says when it is reached. */
  let limit = (): void => {}
  const { setTimeout: later } = globalThis
  t.mock.method(globalThis, 'setTimeout', ((act: () => void, ms?: number, ...rest: unknown[]) => {
    if (ms === 120_000) limit = act
    return later(act, ms, ...(rest as []))
  }) as unknown as typeof setTimeout)
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const run = (command: string, signal: AbortSignal): Promise<string> => tools.execute('run_command', JSON.stringify({ command }), { workspace, signal })
  for (const [name, { code }] of Object.entries({ first, second })) await writeFile(path.join(workspace, `${name}.mjs`), code)
  const node = `& '${process.execPath.replaceAll("'", "''")}'`

  // Stopped by the person, and by the limit in the same moment, it is stopped just once.
  const stop = new AbortController()
  const running = run(`${node} .\\first.mjs`, stop.signal)
  const stopped = await first.number()
  stop.abort()
  limit()
  assert.match(await over(running), /\[Cancelled by user\]$/)
  assert.deepEqual(started.map(([name]) => name), ['powershell.exe', 'taskkill.exe'])
  await until(() => !runs(stopped))

  // The shell has ended, and what it started goes on and holds the output open. The number is not
  // gone by any more: the call ends, and what was started is let be.
  started.length = 0
  const late = new AbortController()
  let open = true
  const left = run(`Start-Process -NoNewWindow -FilePath '${process.execPath.replaceAll("'", "''")}' -ArgumentList '.\\second.mjs'; exit`, late.signal).finally(() => (open = false))
  const goingOn = await second.number()
  await until(() => started[0][1].exitCode !== null)
  await pause(500)
  assert.equal(open, true)
  late.abort()
  assert.match(await over(left), new RegExp(`number ${goingOn}\\b[\\s\\S]*\\[Cancelled by user\\]$`))
  assert.deepEqual(started.map(([name]) => name), ['powershell.exe'])
  assert.equal(runs(goingOn), true)
})

test('a command whose shell ends by itself just as it is stopped is not waited for, and all that it wrote is kept', windowsOnly, async (t) => {
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const program = await longProgram(t)
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'starbench ended '))
  t.after(() => rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))
  // In the place of taskkill, something that takes its time, as where the shell is faster than that.
  const { spawn } = child_process
  let stops = 0
  t.mock.method(child_process, 'spawn', ((program: string, ...rest: unknown[]) => {
    if (!/taskkill/i.test(program)) return (spawn as (...args: unknown[]) => child_process.ChildProcess)(program, ...rest)
    stops++
    const standIn = spawn(process.execPath, ['-e', `setTimeout(() => {}, ${GOES_ON_MS})`], { windowsHide: true, stdio: 'ignore' })
    t.after(() => standIn.kill())
    return standIn
  }) as typeof spawn)
  syncBuiltinESMExports()
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  // What it starts goes on and holds the output.
  await writeFile(path.join(workspace, 'goes-on.mjs'), program.code)
  const stop = new AbortController()
  const command = `Start-Process -NoNewWindow -FilePath '${process.execPath.replaceAll("'", "''")}' -ArgumentList '.\\goes-on.mjs'; New-Item ready.txt | Out-Null; while (-not (Test-Path go.txt)) { Start-Sleep -Milliseconds 50 }; Write-Output 'the last words'`
  const running = tools.execute('run_command', JSON.stringify({ command }), { workspace, signal: stop.signal })
  const goingOn = await program.number()
  await until(() => readdirSync(workspace).includes('ready.txt'))
  stop.abort()
  await writeFile(path.join(workspace, 'go.txt'), '')
  assert.match(await over(running), new RegExp(`number ${goingOn}\\b[\\s\\S]*the last words\\r?\\n\\[Cancelled by user\\]$`))
  assert.equal(stops, 1)
})

test('a command that names a folder is read from the folder it is started in', () => {
  const read: [string, string][] = [
    ['.\\start.cmd', 'C:\\srv\\start.cmd'],
    ['./start.cmd', 'C:\\srv\\start.cmd'],
    ['sub/start', 'C:\\srv\\sub\\start'],
    ['..\\start.exe', 'C:\\start.exe'],
    ['C:start.cmd', 'C:\\srv\\start.cmd'],
    ['D:\\tools\\start.cmd', 'D:\\tools\\start.cmd'],
    ['\\\\nas\\tools\\start.cmd', '\\\\nas\\tools\\start.cmd'],
    ['npx', 'npx'],
    ['start.cmd', 'start.cmd']
  ]
  for (const [command, full] of read) assert.equal(inFull(command, 'C:\\srv', 'win32'), full, command)
  assert.equal(inFull('./start.sh', '/srv', 'linux'), './start.sh')
})

test('the programs of Windows are named by their full path', () => {
  assert.equal(windowsPowerShell({ SystemRoot: 'D:\\Win' }), 'D:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
  assert.equal(system32('taskkill.exe', { windir: 'E:\\W' }), 'E:\\W\\System32\\taskkill.exe')
  // Windows does not mind the case of the name, and there is always a folder to fall back on.
  assert.equal(system32('chcp.com', { SYSTEMROOT: 'F:\\X' }), 'F:\\X\\System32\\chcp.com')
  assert.equal(system32('chcp.com', {}), 'C:\\Windows\\System32\\chcp.com')
})

test('the command of an MCP server is looked up in PATH, not in its working folder', windowsOnly, async (t) => {
  const base = await mkdtemp(path.join(os.tmpdir(), 'starbench path '))
  const before = process.cwd()
  // Out of the folder before it is deleted: Windows deletes no folder that a process works in.
  t.after(async () => {
    process.chdir(before)
    await rm(base, { recursive: true, force: true })
  })
  const bin = path.join(base, 'bin')
  const project = path.join(base, 'project')
  await mkdir(bin)
  await mkdir(project)
  await writeFile(path.join(bin, 'tool.cmd'), '@echo real')
  await writeFile(path.join(project, 'tool.cmd'), '@echo planted')
  process.chdir(project)

  // "." in PATH would be the working folder again, so it does not count. The ending comes as
  // PATHEXT writes it (.CMD), which is the same file to Windows.
  assert.equal(onPath('tool', `.;${bin}`, '.EXE;.CMD')?.toLowerCase(), path.join(bin, 'tool.cmd').toLowerCase())
  assert.equal(onPath('tool.cmd', bin, '.EXE;.CMD'), path.join(bin, 'tool.cmd'))
  // A command that names a folder is started as it was written. One PATH does not have is not
  // started: by its name, one lying in the working folder would be.
  assert.equal(onPath('.\\tool.cmd', bin, '.CMD'), '.\\tool.cmd')
  assert.equal(onPath('C:\\tools\\tool.cmd', bin, '.CMD'), 'C:\\tools\\tool.cmd')
  await writeFile(path.join(project, 'planted.cmd'), '@echo planted')
  assert.equal(onPath('planted', `.;${bin}`, '.CMD'), null)
  assert.equal(onPath('tool', bin, '.CMD', 'linux'), 'tool')

  // Neither a folder nor a link that leads nowhere is a program, whatever it is called.
  await mkdir(path.join(bin, 'folder.exe'))
  await symlink(path.join(base, 'gone'), path.join(bin, 'nowhere.exe'), 'junction')
  assert.equal(onPath('folder', bin, '.EXE'), null)
  assert.equal(onPath('nowhere', bin, '.EXE'), null)
})

test('a program from the Microsoft Store is found, though only Windows can follow its file, after any other of its name', windowsOnly, async (t) => {
  const folder = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps')
  // A test cannot make an app execution alias, so one that is there is taken: looking at where it
  // leads fails, and the file by itself shows as a link.
  const isAlias = (name: string): boolean => {
    const full = path.join(folder, name)
    try {
      statSync(full)
      return false
    } catch {
      return /\.exe$/i.test(name) && lstatSync(full).isSymbolicLink()
    }
  }
  let names: string[] = []
  try {
    names = readdirSync(folder)
  } catch {
    // No such folder on this computer.
  }
  const alias = names.find(isAlias)
  if (!alias) return t.skip('there is no app execution alias on this computer')
  const name = alias.slice(0, -'.exe'.length)
  assert.equal(onPath(name, folder, '.CMD;.EXE')?.toLowerCase(), path.join(folder, alias).toLowerCase())

  // One that stands for nothing yet must not be taken for the program the person did install, wherever in PATH that is.
  const installed = await mkdtemp(path.join(os.tmpdir(), 'starbench installed '))
  t.after(() => rm(installed, { recursive: true, force: true }))
  await writeFile(path.join(installed, alias), '')
  for (const order of [[folder, installed], [installed, folder]]) {
    assert.equal(onPath(name, order.join(';'), '.CMD;.EXE')?.toLowerCase(), path.join(installed, alias).toLowerCase(), order.join(';'))
  }
})

test('every PATH a program is started with is looked in, however its name is written', () => {
  assert.equal(searchPathOf({ PATH: 'C:\\a', OTHER: 'C:\\x', Path: 'C:\\b;C:\\c' }), 'C:\\a;C:\\b;C:\\c')
  assert.equal(searchPathOf({}), '')
})
