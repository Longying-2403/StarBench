// Where the programs the app starts by name are found. On Windows a program named without a
// folder is looked for in the working folder before PATH: by Node itself when it starts a process
// (unless the variable NoDefaultCurrentDirectoryInExePath is set, which Windows does not do), and
// always by the helper that MCP servers are started with. The working folder is often one the
// person did not write: a repository they cloned, a folder they unpacked. A `powershell.exe` lying
// in it would run in place of the real one at the first command they allow, whatever that command
// says. So the programs of Windows are named by their full path, other programs are looked up in
// PATH, and one that PATH does not have is not started by its name either.
//
// A program found that way may start others by name in turn, and not only a program of its own
// making: the `.cmd` files npm writes start `node` by name where no node.exe lies beside them, and
// cmd.exe, which runs such a file, looks in the working folder first. Started with `PATH_ONLY`, it
// does not.
// Nothing in this file depends on Electron.

import { lstatSync, statSync } from 'node:fs'
import path from 'node:path'

type Env = Readonly<Record<string, string | undefined>>

/**
 * The variable that has Windows look for programs in PATH alone, and not in the working folder:
 * for what is started in a folder the person may not have written, which is the commands a model
 * runs and the servers of MCP. cmd.exe goes by it, and so do the batch files it runs: one that
 * starts another in the same folder has to call it `.\other.bat`.
 */
export const PATH_ONLY: Readonly<Record<string, string>> = process.platform === 'win32' ? { NoDefaultCurrentDirectoryInExePath: '1' } : {}

/** The value of a variable, whatever the case of its name: on Windows, PATH may be written Path. */
export function envValue(env: Env, name: string): string | undefined {
  const wanted = name.toUpperCase()
  for (const key of Object.keys(env)) if (key.toUpperCase() === wanted) return env[key]
  return undefined
}

/** The folder Windows is installed in. */
function windowsFolder(env: Env): string {
  return envValue(env, 'SystemRoot') || envValue(env, 'windir') || 'C:\\Windows'
}

/** A program that comes with Windows, by its full path: `system32('taskkill.exe')`. */
export function system32(program: string, env: Env = process.env): string {
  return path.win32.join(windowsFolder(env), 'System32', program)
}

/** Windows PowerShell, the shell of run_command on Windows, by its full path. */
export function windowsPowerShell(env: Env = process.env): string {
  return path.win32.join(windowsFolder(env), 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
}

/**
 * A command that names a folder, written out in full as it is read from `cwd`, the folder it is
 * started in; any other is handed back as it is. Only on Windows. The helper that MCP servers are
 * started with tidies a command up before cmd.exe gets it: of `.\start.cmd` it leaves nothing but
 * the name, and cmd.exe would then look for that in PATH alone (`PATH_ONLY`).
 */
export function inFull(command: string, cwd: string | undefined, platform: string = process.platform): string {
  return platform === 'win32' && /[\\/:]/.test(command) ? path.win32.resolve(cwd ?? '', command) : command
}

/**
 * Every folder `env` names for programs, as one PATH. Settings the person writes can hold a `Path`
 * beside the system's `PATH`: to Windows the two are one variable, to an object they are two. A
 * program found by way of either is one they meant.
 */
export function searchPathOf(env: Env): string {
  return Object.keys(env)
    .filter((key) => key.toUpperCase() === 'PATH')
    .map((key) => env[key] ?? '')
    .join(';')
}

/**
 * What lies at a path: a program's file, or one that stands for a program from the Microsoft Store
 * (Python, winget), an app execution alias. Only Windows itself can follow such a file: looking at
 * where it leads fails, while the file by itself shows as a link. Null for anything else.
 */
function programAt(full: string): 'file' | 'alias' | null {
  try {
    return statSync(full).isFile() ? 'file' : null
  } catch (err) {
    // Nothing there, or a link that leads nowhere: neither can be started.
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    try {
      return lstatSync(full).isSymbolicLink() ? 'alias' : null
    } catch {
      return null
    }
  }
}

/**
 * The full path of the program a command names, as found in `searchPath` (the PATH it is started
 * with), trying the endings `pathExt` lists; null where PATH does not have it. It must not be
 * started by its name then: a file of that name in the working folder would be run. A command that
 * names a folder is handed back as it is. Only on Windows: elsewhere a program named without a
 * folder is not looked for in the working folder anyway.
 *
 * A file comes before an alias, wherever in PATH the two are. Windows puts aliases for `python` and
 * `python3` there by itself that stand for nothing yet, and only tell the person to get it from
 * the Store: the Python they did install can come after those.
 */
export function onPath(command: string, searchPath: string | undefined, pathExt: string | undefined, platform: string = process.platform): string | null {
  if (platform !== 'win32' || !command || /[\\/:]/.test(command)) return command
  // A folder in PATH that is not written out in full would be read against the working folder too.
  const folders = (searchPath ?? '')
    .split(';')
    .map((folder) => folder.trim().replace(/^"(.*)"$/, '$1'))
    .filter((folder) => path.win32.isAbsolute(folder))
  const endings = (pathExt || '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .map((ending) => ending.trim())
    .filter(Boolean)
  const names = path.win32.extname(command) ? [command, ...endings.map((ending) => command + ending)] : endings.map((ending) => command + ending)
  let alias: string | null = null
  for (const folder of folders) {
    for (const name of names) {
      const full = path.win32.join(folder, name)
      const found = programAt(full)
      if (found === 'file') return full
      if (found === 'alias') alias ??= full
    }
  }
  return alias
}
