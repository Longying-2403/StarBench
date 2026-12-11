// Run with: node --test test/session-changes-at-work.test.ts
//
// A conversation's name, whether it is archived, and its icon are changed in its file
// (`sessions:rename`, `sessions:archive` and `sessions:icon` in main/index.ts). Not while its turn
// runs, nor while a message or a compaction is on its way to it: what that work saves is what it
// read of the file, and would write over the change.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'

test('in main/index.ts a new name, an archiving or an icon is refused while a message or a compaction is on its way to the conversation', async () => {
  // Read from main/index.ts, which needs Electron to run. What is looked for is on one line each, or told apart from its line ends.
  const main = await readFile(path.resolve('src/main/index.ts'), 'utf8')
  // The same words refuse a compaction (`sessions:compact`): what is looked for is the check of these three.
  assert.match(main, /const notWhileRunning = \(id: string\): void => \{\s+if \(activeRuns\.has\(id\) \|\| opening\.has\(id\)\) throw new Error\(ui\('This session is running\. Try again when it has finished\.'\)\)\s+\}/)
  for (const channel of ['sessions:rename', 'sessions:archive', 'sessions:icon']) {
    const at = main.indexOf(`pageIpc.handle('${channel}'`)
    assert.ok(at > 0, channel)
    // Asked first, before anything is written. An archiving can name a category beside it (GitHub issue #6).
    assert.match(main.slice(at), /^pageIpc\.handle\('[a-z:]+', async \(_e, id: string(?:, [a-z]+: unknown){1,2}\) => \{\s+notWhileRunning\(id\)/, channel)
  }
  // The three of them, and nothing else, go by it.
  assert.equal(main.split('notWhileRunning(id)').length - 1, 3)
})
