// Has git share the console of a test, for tests that start it hundreds of times. On Windows, a
// program that is started without a window (`windowsHide`) gets a console of its own. That is
// another program each time (conhost.exe), and takes about as long as git itself. The app has no
// console that its git could share. A test mostly has the one that it was started from. Where it
// has none, a window would come up for each git, so all is as in the app.

import child_process from 'node:child_process'
import type { SpawnOptions } from 'node:child_process'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

function hasConsole(): boolean {
  try {
    fs.closeSync(fs.openSync('\\\\.\\CONOUT$', 'w'))
    return true
  } catch (err) {
    // Node 22 cannot open the console at all: it says UNKNOWN whether there is one or not, where
    // Node 26 says EBADF when there is none. A test file that node --test started has one all the
    // same: the runner starts it without DETACHED_PROCESS, so it has the runner's console, or one of
    // its own where the runner has none. node --test tells such a file by NODE_TEST_CONTEXT (Node's
    // own name, not documented). Elsewhere Node 22 goes on as if there were no console.
    return (err as NodeJS.ErrnoException).code === 'UNKNOWN' && process.env.NODE_TEST_CONTEXT === 'child-v8'
  }
}

/** What the tests themselves start git with. */
export const windowsHide = process.platform !== 'win32' || !hasConsole()

/**
 * Has the git that the app starts do so as well, in all tests of a file, and nothing else that is
 * started. That the app starts it without a window is tried in test/git-check.test.ts, and so is
 * how it is stopped. This is not done there.
 */
export function shareConsole(): void {
  if (windowsHide) return
  const { spawn } = child_process
  child_process.spawn = ((program: string, args: string[], opts: SpawnOptions) => spawn(program, args, /[\\/]git\.exe$/i.test(program) ? { ...opts, windowsHide } : opts)) as typeof spawn
  syncBuiltinESMExports()
}
