// H1: the folder of a test goes (`clear` in links.ts) without going through any link. What a link
// leads to stays, whatever kind of link it is, a junction by the number of the volume among them,
// which `lstat` and `fs.rm` take for a folder. What a failed test still holds is let go of first.
// Every link here leads to a folder of this test's own, beside the one that goes.

import assert from 'node:assert/strict'
import syncFs from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { hold, holdForReading } from './hold.ts'
import { clear, linkKinds } from './links.ts'
import { tempFolder } from './temp-folders.ts'

const windows = process.platform === 'win32'
/** What has libuv open a file for nobody else (`UV_FS_O_EXLOCK`), on Windows alone, as hold.ts does. */
const FOR_ITSELF = 0x10000000
const there = (at: string): Promise<boolean> => fs.lstat(at).then(
  () => true,
  () => false
)

/**
 * A folder of the test that the links lead to, and that has to stay as it is: a file in it, and a
 * link of its own to another folder of the test. Whatever went through a link to it would find
 * that link and could take it away.
 */
async function keptIn(base: string): Promise<string> {
  const kept = path.join(base, 'kept')
  await fs.mkdir(path.join(kept, 'inside'), { recursive: true })
  await fs.mkdir(path.join(base, 'other'))
  await fs.writeFile(path.join(kept, 'inside', 'stays.txt'), 'stays\n')
  await fs.symlink(path.join(base, 'other'), path.join(kept, 'a link of its own'), windows ? 'junction' : 'dir')
  return kept
}
const unchanged = async (kept: string): Promise<unknown> => [(await fs.readdir(kept)).sort(), await fs.readFile(path.join(kept, 'inside', 'stays.txt'), 'utf8')]
const AS_MADE = [['a link of its own', 'inside'], 'stays\n']

test('a test folder goes, the links of every kind in it go themselves, and what they lead to stays', async (t) => {
  const base = await tempFolder('starbench-clear-', t)
  const kept = await keptIn(base)
  const root = path.join(base, 'root')
  await fs.mkdir(path.join(root, 'deep', 'er'), { recursive: true })
  await fs.writeFile(path.join(root, 'deep', 'er', 'goes.txt'), 'goes\n')
  const kinds = await linkKinds(base)
  // Which kinds this computer let be made: a junction by the volume needs a drive with a number.
  t.diagnostic(`links tried: ${kinds.map(([kind]) => kind).join(', ')}`)
  for (const [kind, link] of kinds) await link(kept, path.join(root, 'deep', kind))
  // A link to a file, where the system lets one be made.
  await fs.symlink(path.join(kept, 'inside', 'stays.txt'), path.join(root, 'to a file'), 'file').catch(() => {})
  if (windows) {
    // Names that end in a dot or a blank, which Windows itself would cut off; and a file a failed test still holds.
    syncFs.writeFileSync(path.toNamespacedPath(path.join(root, 'deep', 'ends in a dot.')), 'x')
    syncFs.writeFileSync(path.toNamespacedPath(path.join(root, 'deep', 'ends in a blank ')), 'x')
    hold(path.join(root, 'deep', 'er', 'goes.txt'))
  }
  await clear(root)
  assert.equal(await there(root), false)
  assert.deepEqual(await unchanged(kept), AS_MADE)
  assert.deepEqual((await fs.readdir(base)).sort(), ['kept', 'other'])
  assert.ok(kinds.some(([kind]) => kind === (windows ? 'a junction' : 'a symbolic link')), `tried: ${kinds.map(([kind]) => kind).join(', ')}`)
})

test('where a link lies at the place of the folder, the link goes, and nothing behind it', async (t) => {
  const base = await tempFolder('starbench-clear-', t)
  const kept = await keptIn(base)
  for (const [kind, link] of await linkKinds(base)) {
    const root = path.join(base, `in its place, ${kind}`)
    await link(kept, root)
    await clear(root)
    assert.equal(await there(root), false, kind)
    assert.deepEqual(await unchanged(kept), AS_MADE, kind)
  }
  // Nothing there: nothing is done, and nothing is said.
  await clear(path.join(base, 'never made'))
  assert.deepEqual((await fs.readdir(base)).sort(), ['kept', 'other'])
})

test('a file that is still held when the folder goes stays as it is, with the folders it lies in, and nothing is said', { skip: !windows }, async (t) => {
  const base = await tempFolder('starbench-clear-', t)
  const root = path.join(base, 'root')
  await fs.mkdir(path.join(root, 'deep'), { recursive: true })
  const held = path.join(root, 'deep', 'held.txt')
  const bytes = Buffer.from('held, and left as it is\n')
  await fs.writeFile(held, bytes)
  await fs.writeFile(path.join(root, 'goes.txt'), 'goes\n')
  await fs.writeFile(path.join(root, 'deep', 'goes too.txt'), 'goes\n')
  // Held for itself as another program holds it, which nothing here lets go of (`hold` would be let go of by `clear`).
  const handle = syncFs.openSync(held, syncFs.constants.O_RDONLY | FOR_ITSELF)
  assert.throws(() => syncFs.readFileSync(held), { code: 'EBUSY' }, 'it is held')
  let open = true
  t.after(() => void (open && syncFs.closeSync(handle)))
  await clear(root)
  assert.deepEqual([await there(path.join(root, 'goes.txt')), await there(path.join(root, 'deep', 'goes too.txt'))], [false, false])
  syncFs.closeSync(handle)
  open = false
  assert.deepEqual(await fs.readFile(held), bytes)
  assert.deepEqual(await fs.readdir(root), ['deep'])
})

test('a file that another program held goes once that program has let go of it', { skip: !windows }, async (t) => {
  const base = await tempFolder('starbench-clear-', t)
  const root = path.join(base, 'root')
  await fs.mkdir(root)
  const file = path.join(root, 'held.txt')
  await fs.writeFile(file, 'held\n')
  // Held for reading by a program of its own, as a failed test can leave it: told to let go, it takes a moment to end.
  const letGo = await holdForReading(file)
  t.after(letGo)
  await clear(root)
  assert.equal(await there(root), false)
})
