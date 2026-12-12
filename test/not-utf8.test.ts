// Run with: node --test test/not-utf8.test.ts
//
// Files that are not UTF-8 text, such as GBK, Big5 or UTF-16: edit_file changes nothing in them,
// where writing the whole file back would spoil every character it cannot read, on every line; and
// read_file says so before what it shows. UTF-8, with a byte order mark or without, is changed as
// before, and every other byte of it stays.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { tempFolder } from './temp-folders.ts'

const NOT_READ = String.fromCharCode(0xfffd)
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf])
const UTF16LE_BOM = Buffer.from([0xff, 0xfe])

/** 「中文」 on the first line, as each encoding writes it, and a line of plain letters to change. */
const NOT_UTF8: Record<string, Buffer> = {
  GBK: Buffer.concat([Buffer.from('one '), Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), Buffer.from('\nkeep this line\n')]),
  Big5: Buffer.concat([Buffer.from('one '), Buffer.from([0xa4, 0xa4, 0xa4, 0xe5]), Buffer.from('\nkeep this line\n')]),
  'GBK with CRLF': Buffer.concat([Buffer.from('one '), Buffer.from([0xd6, 0xd0, 0xce, 0xc4]), Buffer.from('\r\nkeep this line\r\n')]),
  'UTF-16 LE': Buffer.concat([UTF16LE_BOM, Buffer.from('one 中文\nkeep this line\n', 'utf16le')])
}
const UTF8: Record<string, Buffer> = {
  UTF8: Buffer.from('one 中文\nkeep this line\n'),
  'UTF-8 with a byte order mark': Buffer.concat([UTF8_BOM, Buffer.from('one 中文\nkeep this line\n')]),
  'UTF-8 with CRLF': Buffer.from('one 中文\r\nkeep this line\r\n')
}

/** A workspace of its own with the one file in it, and the app's own tools working there. */
async function scene(t: TestContext, bytes: Buffer): Promise<{ file: string; run: (name: string, args: object) => Promise<string> }> {
  const workspace = await fs.realpath(await tempFolder('starbench text ', t))
  const file = path.join(workspace, 'a.txt')
  await fs.writeFile(file, bytes)
  const registry = new ToolRegistry()
  registerBuiltinTools(registry)
  const run = (name: string, args: object): Promise<string> => registry.execute(name, JSON.stringify(args), { workspace, place: workspace, signal: new AbortController().signal })
  return { file, run }
}

test('edit_file changes nothing in a file that is not UTF-8 text, and says why', async (t) => {
  for (const [name, bytes] of Object.entries(NOT_UTF8)) {
    const { file, run } = await scene(t, bytes)
    const said = await run('edit_file', { path: 'a.txt', old_string: 'keep', new_string: 'kept' })
    assert.equal(said, 'Error: Not UTF-8 text: a.txt. edit_file writes the whole file back as UTF-8, which would spoil every character it cannot read. Nothing was changed.', name)
    assert.ok((await fs.readFile(file)).equals(bytes), `${name}: the file is as it was`)
    // Also where what is to be replaced is not found in it, or is there more than once.
    assert.match(await run('edit_file', { path: 'a.txt', old_string: 'nowhere', new_string: 'x' }), /^Error: Not UTF-8 text: a\.txt\./, name)
    assert.match(await run('edit_file', { path: 'a.txt', old_string: 'e', new_string: 'x', replace_all: true }), /^Error: Not UTF-8 text: a\.txt\./, name)
    assert.ok((await fs.readFile(file)).equals(bytes), `${name}: still as it was`)
  }
})

test('edit_file changes UTF-8 text as before, a byte order mark and the line ends kept, every other byte the same', async (t) => {
  for (const [name, bytes] of Object.entries(UTF8)) {
    const { file, run } = await scene(t, bytes)
    assert.equal(await run('edit_file', { path: 'a.txt', old_string: 'keep this line\n', new_string: 'kept this line\n' }), 'Replaced 1 occurrence in a.txt', name)
    const wanted = Buffer.from(bytes.toString('latin1').replace('keep', 'kept'), 'latin1')
    assert.ok((await fs.readFile(file)).equals(wanted), name)
  }
})

test('read_file says first that a file is not UTF-8 text, and what it shows of it', async (t) => {
  // A file in UTF-16 that says so by its mark is read as it reads (the test after the next).
  for (const [name, bytes] of Object.entries(NOT_UTF8).filter(([name]) => !name.startsWith('UTF-16'))) {
    const { file, run } = await scene(t, bytes)
    const shown = (await run('read_file', { path: 'a.txt' })).split('\n')
    assert.equal(shown[0], '[This file is not UTF-8 text: what could not be read is shown as U+FFFD. Do not change it with edit_file, and do not write it back with write_file from what is shown here: what could not be read would be lost.]', name)
    assert.ok(shown.slice(1).join('\n').includes(NOT_READ), `${name}: what could not be read is marked`)
    assert.ok((await fs.readFile(file)).equals(bytes), `${name}: reading changes nothing`)
  }
  // Each of the four bytes of 「中文」 in GBK is one mark; the line after it is read as it is.
  const { run } = await scene(t, NOT_UTF8.GBK)
  assert.deepEqual((await run('read_file', { path: 'a.txt' })).split('\n').slice(1, 3), [`1\tone ${NOT_READ.repeat(4)}`, '2\tkeep this line'])
})

test('read_file shows a file in UTF-16 that says so by its mark as it reads, and says first that it is no UTF-8 file (D23)', async (t) => {
  const words = 'one 中文 \u{1F600}\nkeep this line\n'
  const files: Record<string, Buffer> = {
    'UTF-16 LE': Buffer.concat([UTF16LE_BOM, Buffer.from(words, 'utf16le')]),
    'UTF-16 BE': Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(words, 'utf16le').swap16()]),
    'UTF-16 LE with CRLF': Buffer.concat([UTF16LE_BOM, Buffer.from(words.replace(/\n/g, '\r\n'), 'utf16le')])
  }
  for (const [name, bytes] of Object.entries(files)) {
    const { file, run } = await scene(t, bytes)
    const shown = (await run('read_file', { path: 'a.txt' })).split('\n')
    assert.equal(shown[0], '[This file is UTF-16 text, not UTF-8: it is shown as it reads. Do not change it with edit_file, and do not write it back with write_file from what is shown here: write_file writes UTF-8, so the file would no longer be the same file.]', name)
    assert.deepEqual(shown.slice(1), ['1\tone 中文 \u{1F600}', '2\tkeep this line', '[EOF]'], name)
    // No UTF-8 file all the same: edit_file changes nothing in it.
    assert.match(await run('edit_file', { path: 'a.txt', old_string: 'keep', new_string: 'kept' }), /^Error: Not UTF-8 text: a\.txt\./, name)
    assert.ok((await fs.readFile(file)).equals(bytes), `${name}: reading and the refused edit change nothing`)
  }
})

test('a file in UTF-16 without its mark is not read as UTF-16 (D23)', async (t) => {
  const { run } = await scene(t, Buffer.from('one two\nthree\n', 'utf16le'))
  assert.ok(!(await run('read_file', { path: 'a.txt' })).startsWith('[This file is UTF-16 text'))
})

test('read_file shows UTF-8 text with no word of the encoding', async (t) => {
  for (const [name, bytes] of Object.entries(UTF8)) {
    const { run } = await scene(t, bytes)
    const shown = await run('read_file', { path: 'a.txt' })
    assert.ok(!shown.startsWith('['), name)
    assert.ok(!shown.includes(NOT_READ), name)
    assert.equal(shown.split('\n')[1], '2\tkeep this line', name)
  }
})

test('write_file still writes what it is given over a file that is not UTF-8: the person can want it written anew', async (t) => {
  const { file, run } = await scene(t, NOT_UTF8.GBK)
  assert.equal(await run('write_file', { path: 'a.txt', content: 'one 中文\n' }), 'Wrote 7 characters to a.txt')
  assert.equal(await fs.readFile(file, 'utf8'), 'one 中文\n')
})
