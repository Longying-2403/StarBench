import assert from 'node:assert/strict'
import { realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { registerBuiltinTools, ToolRegistry } from '../src/main/tools.ts'
import { estimateTokens } from '../src/shared/stats.ts'
import { isWhole } from '../src/shared/well-formed.ts'
import { tempFolder } from './temp-folders.ts'

/** Reads a real workspace file through the same registry as the agent. */
async function reader(t: TestContext, contents: string | Buffer) {
  const workspace = await realpath(await tempFolder('starbench-read-', t))
  await writeFile(path.join(workspace, 'file.txt'), contents)
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const signal = new AbortController().signal
  return (args: { offset?: number; limit?: number } = {}, resultTokens?: number): Promise<string> =>
    tools.execute('read_file', JSON.stringify({ path: 'file.txt', ...args }), { workspace, signal, resultTokens })
}

test('the limit, a middle offset and EOF use the same line numbers with a BOM, CRLF and a blank line', async (t) => {
  const read = await reader(t, '\uFEFFone\r\n\r\nthree\r\n')
  assert.equal(await read({ limit: 2 }), '1\t\uFEFFone\n2\t\n[Lines 1-2 of 3. Continue read_file with offset=3.]')
  assert.equal(await read({ offset: 2, limit: 1 }), '2\t\n[Lines 2-2 of 3. Continue read_file with offset=3.]')
  assert.equal(await read({ offset: 3, limit: 1 }), '3\tthree\n[EOF]')
  assert.equal(await read({ limit: 3 }), '1\t\uFEFFone\n2\t\n3\tthree\n[EOF]')
  assert.equal(await read({ offset: 4 }), '[EOF. Total lines: 3. No lines at offset=4.]')
})

test('empty files have zero lines and a newline alone is one empty line', async (t) => {
  for (const empty of ['', '\uFEFF']) {
    const read = await reader(t, empty)
    assert.equal(await read(), '[EOF: 0 lines]')
    assert.equal(await read({ offset: 7 }), '[EOF: 0 lines]')
  }
  const read = await reader(t, '\n')
  assert.equal(await read(), '1\t\n[EOF]')
})

test('following the offsets across token-limited pages recovers every complete line exactly once', async (t) => {
  const lines = Array.from({ length: 268 }, (_, i) => `entry ${i + 1} 中文テスト 😀`)
  const read = await reader(t, lines.join('\n'))
  const seen: string[] = []
  let offset = 1
  while (offset <= lines.length) {
    const output = await read({ offset, limit: 2000 }, 200)
    assert.ok(estimateTokens(output) <= 200)
    const rows = output.split('\n')
    const note = rows.pop()
    assert.ok(rows.length > 0)
    seen.push(...rows)
    assert.ok(seen.length <= lines.length)
    if (seen.length === lines.length) {
      assert.equal(note, '[EOF]')
      break
    }
    const next = note?.match(/^\[Lines (\d+)-(\d+) of (\d+)\. Continue read_file with offset=(\d+)\.\]$/)
    assert.ok(next, note ?? 'missing continuation note')
    assert.deepEqual(next.slice(1).map(Number), [offset, seen.length, lines.length, seen.length + 1])
    offset = Number(next[4])
  }
  assert.ok(offset > 1)
  assert.deepEqual(seen, lines.map((line, i) => `${i + 1}\t${line}`))
})

test('the 30,000-character limit stops at a whole line before giving a partial view of an oversized line on the next read', async (t) => {
  const big = '😀'.repeat(16_000)
  const read = await reader(t, `head\n${big}\ntail`)
  assert.equal(await read(), '1\thead\n[Lines 1-1 of 3. Continue read_file with offset=2.]')
  const partial = await read({ offset: 2 })
  const [row, note] = partial.split('\n')
  assert.ok(partial.length <= 30_000 && isWhole(partial))
  assert.ok(row.startsWith('2\t😀') && big.startsWith(row.slice(2)) && row.length - 2 < big.length)
  assert.equal(note, `[Line 2 of 3 is partial: ${row.slice(2).length} of ${big.length} characters shown. Use another tool for the rest of this line. Continue read_file with offset=3 for later lines.]`)
  assert.equal(await read({ offset: 3 }), '3\ttail\n[EOF]')
})

test('the encoding warning comes first even when a single line exceeds the context budget', async (t) => {
  const read = await reader(t, Buffer.concat([Buffer.from([0xff]), Buffer.from('界'.repeat(800))]))
  const output = await read({}, 200)
  const [warning, row, note] = output.split('\n')
  assert.ok(estimateTokens(output) <= 200)
  assert.match(warning, /^\[This file is not UTF-8 text: .*would be lost\.\]$/)
  assert.match(row, /^1\t\uFFFD界+$/)
  assert.equal(note, `[Line 1 of 1 is partial: ${row.slice(2).length} of 801 characters shown. Use another tool for the rest of this line.]`)
})

test('the shorter EOF marker lets the last complete line fit at the character boundary', async (t) => {
  const first = 'a'.repeat(29_988)
  const read = await reader(t, `${first}\nx`)
  const output = await read({ limit: 2 })
  assert.equal(output, `1\t${first}\n2\tx\n[EOF]`)
  assert.equal(output.length, 30_000)
})

test('a file in UTF-16 is paged by its words as they read, and a cut line keeps every character whole (D23)', async (t) => {
  // A line too long for one result, of characters that each take two UTF-16 units, through the tool itself.
  const line = `a${'\u{1F600}'.repeat(40_000)}`
  const read = await reader(t, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`${line}\nnext\n`, 'utf16le')]))
  const page = await read()
  assert.ok(page.startsWith('[This file is UTF-16 text, not UTF-8'), 'it says first what the file is')
  assert.ok(isWhole(page), 'no character is cut in two')
  const shown = /^1\t(.*)$/m.exec(page)?.[1] ?? ''
  // The note counts what was shown, and points to nothing the model did not see.
  assert.match(page, new RegExp(`Line 1 of 2 is partial: ${shown.length} of ${line.length} characters shown`))
  assert.match(page, /Continue read_file with offset=2 for later lines\./)
  assert.equal(await read({ offset: 2 }), '[This file is UTF-16 text, not UTF-8: it is shown as it reads. Do not change it with edit_file, and do not write it back with write_file from what is shown here: write_file writes UTF-8, so the file would no longer be the same file.]\n2\tnext\n[EOF]')
})
