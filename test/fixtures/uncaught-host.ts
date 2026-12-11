// For test/uncaught.test.ts: runs a plugin the way the app does, has it fail in every way the test
// names, and writes down what became of each failure, one line of JSON for each. In a process of
// its own, since an error nobody caught ends a process that does not deal with it, and the test
// runner would take it for the test's.
// Usage: node uncaught-host.ts <folder with a plugins folder, where the plugin is "fails"> <way>...
import path from 'node:path'
import { createKernel } from '../../src/main/kernel.ts'
import { ChatRegistry } from '../../src/main/plugin-chat.ts'
import { PluginManager } from '../../src/main/plugins.ts'
import { ToolRegistry } from '../../src/main/tools.ts'
import { CLOSING_MS, Uncaught, onUncaught, writeDown } from '../../src/main/uncaught.ts'

const [base, ...ways] = process.argv.slice(2) as [string, ...string[]]
const write = (line: object): void => void process.stdout.write(`${JSON.stringify(line)}\n`)

const uncaught = new Uncaught({ appDir: path.resolve(import.meta.dirname, '../../src'), emit: () => {} })
/** Hears of the next failure nobody caught. */
let next: (heard: { kind: string; plugin: string | null }) => void = () => {}
/** How much later than now failures are taken to come: past the time after a plugin was stopped in which they come of that. */
let later = 0
onUncaught(process, (err, kind) => {
  const plugin = uncaught.record(err, Date.now() + later)
  // Written down as in the app, which has to be safe whatever was thrown.
  writeDown(`${plugin ?? 'nobody'} failed:`, err)
  next({ kind, plugin })
})
/** Does something, and resolves once a failure was heard of, or after a long time without one. */
const failureOf = (act: () => unknown): Promise<{ kind: string; plugin: string | null } | { kind: 'none' }> =>
  new Promise((resolve) => {
    const late = setTimeout(() => resolve({ kind: 'none' }), 30_000)
    next = (heard) => {
      clearTimeout(late)
      resolve(heard)
    }
    void Promise.resolve(act()).catch(() => {})
  })

/** Refuses after a moment, as where a file has to be read or written first: the stack has only the app's files then. */
const refuse = async (why: string): Promise<never> => {
  await new Promise((resolve) => setTimeout(resolve, 2))
  throw new Error(why)
}
const tools = new ToolRegistry()
const chat = new ChatRegistry()
chat.connect({ current: () => null, write: () => refuse('no such conversation') })
const kernel = await createKernel({ tools, chat, configs: { get: () => ({}), set: () => refuse('the disk is full') } })
const manager = new PluginManager({ root: kernel.root, tools, dir: path.join(base, 'plugins'), stateFile: path.join(base, 'plugins.json'), uncaught })
await manager.init()
const listed = async () => (await manager.list()).find((plugin) => plugin.id === 'fails')

// What fails as the plugin starts, before anything of it is called.
write({ way: 'start', ...(await failureOf(() => manager.setEnabled('fails', true))), failure: (await listed())?.failure })
// A timer its `apply` started, which throws what has no stack: only whose code was running says whose it is.
write({ way: 'apply', ...(await failureOf(() => ((globalThis as { __beat?: boolean }).__beat = true))), failure: (await listed())?.failure })
for (const way of ways) {
  // The app calls the tool, as it would for the model; what the tool sets going, nobody waits for.
  const heard = await failureOf(() => tools.execute('fail', JSON.stringify({ way }), { workspace: '.', signal: new AbortController().signal }))
  write({ way, ...heard, failure: (await listed())?.failure })
}
// A refusal the plugin deals with is no failure, however long one waits.
await tools.execute('fail', JSON.stringify({ way: 'caught' }), { workspace: '.', signal: new AbortController().signal })
await new Promise((resolve) => setTimeout(resolve, 50))
write({ way: 'caught', failure: (await listed())?.failure })
write({ way: 'told', notices: uncaught.take() })

// Switched off, it starts from nothing. What fails while it is being stopped comes of that: its
// cleanup calls off what nobody waits for, and takes a moment more. What it left running fails
// later, and is known to be what it left. However long all of this takes here, it is no time to the app.
const now = Date.now()
Date.now = () => now
const off = manager.setEnabled('fails', false)
write({ way: 'closing', ...(await failureOf(() => off)), notices: uncaught.take(), failure: (await listed())?.failure })
await off
const left = (): void => (globalThis as { __left?: () => void }).__left?.()
write({ way: 'just stopped', ...(await failureOf(left)), failure: (await listed())?.failure, notices: uncaught.take() })
later = CLOSING_MS
write({ way: 'left', ...(await failureOf(left)), failure: (await listed())?.failure, notices: uncaught.take() })

// One that is not a plugin's: thrown by this file, with no plugin's code running.
write({
  way: 'own',
  ...(await failureOf(() =>
    setTimeout(() => {
      throw new Error('not a plugin')
    }, 1)
  ))
})
await kernel.dispose()
write({ way: 'end' })
process.exit(0)
