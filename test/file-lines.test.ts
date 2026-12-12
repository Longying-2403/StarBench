// Run with: node --test test/file-lines.test.ts
//
// A link in an answer that names a file at a line of it, as "src/main/index.ts:42" (D11). The line
// is taken off before anything is looked for on the disk; the file is checked as any other; a text
// file is shown in the app's own window at that line, and anything else is opened or pointed out as
// it is without the line, which goes to no program outside the app. Nothing is run.
import assert from 'node:assert/strict'
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import { MAX_SHOWN_BYTES, openNamed } from '../src/main/workspace-files.ts'
import type { Shell } from '../src/main/workspace-files.ts'
import { lineOf, namesFile } from '../src/shared/links.ts'
import { tempFolder } from './temp-folders.ts'

// The smallest PNG there is: one transparent pixel.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const CODE = 'const a = 1\r\nconst b = 2\r\nconst c = a + b\r\n'

/** A shell that only notes what it was asked to do. */
function noted(): { shell: Shell; asked: string[] } {
  const asked: string[] = []
  return {
    asked,
    shell: {
      openPath: async (full) => {
        asked.push(`open ${full}`)
        return ''
      },
      showItemInFolder: (full) => void asked.push(`reveal ${full}`)
    }
  }
}

async function workspace(): Promise<string> {
  const root = await realpath(await tempFolder('starbench lines '))
  await mkdir(path.join(root, 'src'), { recursive: true })
  await writeFile(path.join(root, 'src', 'a.ts'), CODE)
  await writeFile(path.join(root, 'src', 'run.bat'), 'echo hi\r\n')
  await writeFile(path.join(root, 'src', '海上 文件.md'), '# one\n\ntwo\n')
  await writeFile(path.join(root, 'pic.png'), PIXEL)
  await writeFile(path.join(root, 'big.log'), Buffer.alloc(MAX_SHOWN_BYTES + 1, 'x'))
  return root
}

test('the line at the end of an address is taken off, and only digits count', () => {
  assert.deepEqual(lineOf('src/a.ts:12'), { address: 'src/a.ts', line: 12 })
  assert.deepEqual(lineOf('src/a.ts:12:5'), { address: 'src/a.ts', line: 12 })
  assert.deepEqual(lineOf('src/a.ts#L12'), { address: 'src/a.ts', line: 12 })
  assert.deepEqual(lineOf('src/a.ts#L12-L20'), { address: 'src/a.ts', line: 12 })
  assert.deepEqual(lineOf('C:\\w\\src\\a.ts:7'), { address: 'C:\\w\\src\\a.ts', line: 7 })
  assert.deepEqual(lineOf('file:///C:/w/a.ts#L3'), { address: 'file:///C:/w/a.ts', line: 3 })
  assert.deepEqual(lineOf('src/%E6%B5%B7.md:2'), { address: 'src/%E6%B5%B7.md', line: 2 })
  for (const none of ['src/a.ts', 'src/a.ts:', 'src/a.ts:0', 'src/a.ts:x', 'src/a.ts:12x', 'src/a.ts:-1', 'C:12', 'src/:12', 'src/a.ts#L', 'src/a.ts#top', 'src/a.ts:1234567890', ':12']) {
    assert.equal(lineOf(none), null, none)
  }
})

test('a file named with its line, without a folder, is a file and no address with a scheme', () => {
  for (const file of ['index.ts:42', 'index.ts:42:7', 'README.md:3', 'a.test.ts:10', 'index.ts#L42']) assert.equal(namesFile(file), true, file)
  for (const other of ['mailto:someone@example.com', 'https://example.com/a.ts:3', 'javascript:alert(1)', 'tel:12345', 'data:text/plain,1']) assert.equal(namesFile(other), false, other)
})

test('a text file named at a line is shown in the app at that line, and nothing is handed to the system', async () => {
  const root = await workspace()
  const told = noted()
  for (const [address, line] of [
    ['src/a.ts:2', 2],
    ['src/a.ts:3:9', 3],
    ['src/a.ts#L1', 1],
    ['src/a.ts#L2-L3', 2],
    [`${path.join(root, 'src', 'a.ts')}:3`, 3],
    ['src/%E6%B5%B7%E4%B8%8A%20%E6%96%87%E4%BB%B6.md:3', 3]
  ] as const) {
    const outcome = await openNamed(told.shell, root, address)
    assert.equal(outcome.ok && outcome.how, 'shown', address)
    if (!outcome.ok || outcome.how !== 'shown') continue
    assert.equal(outcome.line, line, address)
    assert.ok(outcome.text === CODE || outcome.text === '# one\n\ntwo\n', address)
  }
  // A script is text too: shown, never run.
  const script = await openNamed(told.shell, root, 'src/run.bat:1')
  assert.deepEqual(script, { ok: true, how: 'shown', name: 'run.bat', text: 'echo hi\r\n', line: 1 })
  assert.deepEqual(told.asked, [], 'the system was asked for nothing')
})

test('what is no text, or too large to show, is opened or pointed out as without the line, and the line goes nowhere', async () => {
  const root = await workspace()
  const told = noted()
  assert.deepEqual(await openNamed(told.shell, root, 'pic.png:3'), { ok: true, how: 'opened' })
  assert.deepEqual(await openNamed(told.shell, root, 'big.log:1'), { ok: true, how: 'opened' })
  assert.deepEqual(await openNamed(told.shell, root, 'src:2'), { ok: true, how: 'opened' })
  assert.deepEqual(told.asked, [`open ${path.join(root, 'pic.png')}`, `open ${path.join(root, 'big.log')}`, `open ${path.join(root, 'src')}`])
})

test('a link named at a line is checked as any other: outside the workspace, missing, or a name with a colon left in it', async () => {
  const root = await workspace()
  const told = noted()
  assert.deepEqual(await openNamed(told.shell, root, '../a.ts:2'), { ok: false, reason: 'outside' })
  assert.deepEqual(await openNamed(told.shell, root, 'src/none.ts:2'), { ok: false, reason: 'missing' })
  // What is no line stays in the name, and a name with a colon in it is no file that is looked for.
  assert.deepEqual(await openNamed(told.shell, root, 'src/a.ts:two'), { ok: false, reason: 'missing' })
  assert.deepEqual(await openNamed(told.shell, root, 'src/a.ts:2:x'), { ok: false, reason: 'missing' })
  assert.deepEqual(told.asked, [])
})
