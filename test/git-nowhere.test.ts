// Run with: node --test test/git-nowhere.test.ts
// The folder that git is started in to read settings, and for what is of no folder (git.ts,
// `nowhere`): it is gone by only while it is a folder of the app's own with nothing in it. What is
// there otherwise is said, and nothing of it is deleted.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { exists, refused, scratch, withGit } from './git-scratch.ts'
import type { Scratch } from './git-scratch.ts'
import { dropLink, linkKinds } from './links.ts'

const said = /Where git is started to read settings has to be an empty folder of the app's own/

/** Git as the app starts it the first time: it reads what git knows, and the settings, from that folder then. */
const runs = (s: Scratch): Promise<number> => s.anew().at(s.repo, s.repo).run(['status', '--porcelain']).then((done) => done.code)

test('git is started in the empty folder of the app, and refused in one that is not empty, and nothing there is deleted', withGit, async (t) => {
  const s = await scratch(t)
  const nowhere = path.join(s.root, 'own', 'nowhere')
  assert.equal(await runs(s), 0)
  assert.deepEqual(await fs.readdir(nowhere), [], 'it is made, and nothing is left in it')

  // A repository there would be gone by, its settings with it.
  for (const [what, put] of [
    ['a folder none', () => fs.mkdir(path.join(nowhere, 'none'))],
    ['a file', () => fs.writeFile(path.join(nowhere, 'left.txt'), 'something')]
  ] as const) {
    await put()
    await assert.rejects(runs(s), refused(said), what)
    assert.equal((await fs.readdir(nowhere)).length, 1, `${what}: nothing is deleted`)
    await fs.rm(path.join(nowhere, (await fs.readdir(nowhere))[0]), { recursive: true })
    assert.equal(await runs(s), 0, `${what}: taken away, git runs again`)
  }
})

test('git is not started where the folder of the app is a link of any kind, nor one that leads nowhere', withGit, async (t) => {
  const s = await scratch(t)
  const own = path.join(s.root, 'own')
  const nowhere = path.join(own, 'nowhere')
  await fs.mkdir(own, { recursive: true })
  const elsewhere = path.join(s.root, 'elsewhere')
  for (const [kind, link] of await linkKinds(s.root)) {
    await fs.mkdir(elsewhere)
    await link(elsewhere, nowhere)
    await assert.rejects(runs(s), refused(said), kind)
    // The link and where it leads are as they were.
    assert.deepEqual([await fs.readdir(elsewhere), await exists(elsewhere)], [[], true], kind)
    // One that leads where nothing is any more.
    await fs.rmdir(elsewhere)
    await assert.rejects(runs(s), refused(said), `${kind} that leads nowhere`)
    assert.equal(await exists(elsewhere), false, `${kind}: nothing is made at its other end`)
    await dropLink(nowhere)
  }
  assert.equal(await runs(s), 0, 'a folder of its own is made in its place')
})
