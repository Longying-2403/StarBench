// Run with: node --test test/not-text.test.ts
//
// GitHub issue #5: read_file of a PDF, a Word file, an archive or a picture says what the file is and
// that nothing of it can be shown, instead of its bytes read as text; a text in a code page other
// than UTF-8 is read as before. And the person is told, as files are put with a message, of those
// whose content the model in use does not get.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import { LOOKED_AT_BYTES, notTextKind, notTextResult } from '../src/main/not-text.ts'
import type { Connection } from '../src/main/providers/index.ts'
import { ToolRegistry, registerBuiltinTools } from '../src/main/tools.ts'
import { placeNews, placeNotice } from '../src/renderer/src/place-notice.ts'
import { onlyPlaceReaches } from '../src/shared/attachments.ts'
import type { Attachment } from '../src/shared/attachments.ts'
import type { PermissionMode } from '../src/shared/permissions.ts'
import type { ChatMessage } from '../src/shared/types.ts'
import { tempFolder } from './temp-folders.ts'

const bytes = (...parts: (string | number[] | Buffer)[]): Buffer =>
  Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))))

/** Bytes that look like packed data, the same each run. */
function packed(length: number, seed = 7): Buffer {
  const out = Buffer.alloc(length)
  let x = seed
  for (let i = 0; i < length; i++) {
    x = (x * 1103515245 + 12345) >>> 0
    out[i] = x >>> 24
  }
  return out
}

/** Texts: none of them is taken for anything else. */
const TEXTS: Record<string, Buffer> = {
  GBK: bytes('one ', [0xd6, 0xd0, 0xce, 0xc4], '\nkeep this line\n'),
  Big5: bytes('one ', [0xa4, 0xa4, 0xa4, 0xe5], '\nkeep this line\n'),
  'UTF-8': Buffer.from('one 中文\nkeep this line\n'),
  'UTF-8 with its mark': bytes([0xef, 0xbb, 0xbf], Buffer.from('一行字\n')),
  'UTF-16 LE with its mark': bytes([0xff, 0xfe], Buffer.from('one 中文\nkeep this line\n', 'utf16le')),
  'UTF-16 BE with its mark': bytes([0xfe, 0xff], Buffer.from('one 中文\n', 'utf16le').swap16()),
  'UTF-16 LE without its mark': Buffer.from('plain letters only, as a tool of Windows writes them\r\n', 'utf16le'),
  'a log with colours': Buffer.from('\u001b[32mok\u001b[0m build 3\n\u001b[31merror\u001b[0m line 7\n'.repeat(40)),
  'a text with a stray NUL and a bell': Buffer.from(`${'a long line of words '.repeat(60)}\u0000\u0007 and more\n`),
  'a text that begins like a program': Buffer.from('MZ is how this note begins, and nothing else is odd in it.\n'),
  'an old DOS text': bytes('line one\r\nline two\r\n', [0x1a]),
  empty: Buffer.alloc(0)
}

/** Files that are no text, and what each is told as. */
const NOT_TEXTS: Record<string, [Buffer, string]> = {
  PDF: [bytes('%PDF-1.4\n%', [0xe2, 0xe3, 0xcf, 0xd3], '\n1 0 obj\n<< /Type /Catalog >>\nendobj\n'), 'pdf'],
  '.docx (a zip archive)': [bytes([0x50, 0x4b, 0x03, 0x04], packed(4000)), 'zip'],
  '.doc of before 2007': [bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], Buffer.alloc(500)), 'office'],
  PNG: [bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], packed(300)), 'picture'],
  JPEG: [bytes([0xff, 0xd8, 0xff, 0xe0], packed(300)), 'picture'],
  GIF: [bytes('GIF89a', packed(300)), 'picture'],
  WebP: [bytes('RIFF', [0, 1, 0, 0], 'WEBP', packed(300)), 'picture'],
  '7z': [bytes([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], packed(300)), 'archive'],
  RAR: [bytes('Rar!', [0x1a, 0x07, 0x00], packed(300)), 'archive'],
  gzip: [bytes([0x1f, 0x8b, 0x08], packed(300)), 'archive'],
  xz: [bytes([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], packed(300)), 'archive'],
  ELF: [bytes([0x7f, 0x45, 0x4c, 0x46], packed(300)), 'program'],
  '.exe': [bytes('MZ', [0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff, 0, 0], Buffer.alloc(200)), 'program'],
  'packed data': [packed(5000), 'data']
}

test('a text in any code page, UTF-16 among them, is a text; a file of another kind is told as what it is', () => {
  for (const [name, text] of Object.entries(TEXTS)) assert.equal(notTextKind(text), null, name)
  for (const [name, [file, kind]] of Object.entries(NOT_TEXTS)) assert.equal(notTextKind(file), kind, name)
  // Only the beginning counts: what comes after it in a text does not make it data.
  assert.equal(notTextKind(Buffer.concat([Buffer.from('a'.repeat(LOOKED_AT_BYTES)), packed(100)])), null)
})

test('what read_file says of a file that is no text: what it is, nothing of it, and no command where none can run', () => {
  const said = notTextResult('docs/a "b".docx', 'zip', true)
  assert.match(said, /^Not read: "docs\/a \\"b\\"\.docx" is not a text file but a zip archive \(Word, Excel and PowerPoint files/)
  assert.match(said, /a command may get its text; a command is asked about or refused as this conversation's mode says\. Pictures in the file cannot be read that way\./)
  const viewOnly = notTextResult('a.pdf', 'pdf', false)
  assert.match(viewOnly, /^Not read: "a\.pdf" is not a text file but a PDF\./)
  assert.match(viewOnly, /Commands cannot run in this conversation either, so tell the user that you cannot read this file here\.$/)
  assert.doesNotMatch(viewOnly, /a command may/)
  assert.match(notTextResult('p.png', 'picture', true), /only where the user attaches it to a message\. Tell the user that you cannot see it here\.$/)
})

/** A workspace of its own, with files in it, and read_file of the app's own tools there. */
async function scene(t: TestContext, files: Record<string, Buffer>, commandsRun?: boolean) {
  const workspace = await fs.realpath(await tempFolder('starbench not text ', t))
  for (const [name, data] of Object.entries(files)) await fs.writeFile(path.join(workspace, name), data)
  const registry = new ToolRegistry()
  registerBuiltinTools(registry)
  return (file: string, more: object = {}): Promise<string> =>
    registry.execute('read_file', JSON.stringify({ path: file, ...more }), { workspace, place: workspace, signal: new AbortController().signal, ...(commandsRun === undefined ? {} : { commandsRun }) })
}

test('read_file of a file that is no text shows nothing of it, whichever part is asked for and however large it is', async (t) => {
  const files: Record<string, Buffer> = { 'a.docx': NOT_TEXTS['.docx (a zip archive)'][0], 'b.pdf': NOT_TEXTS.PDF[0], 'c.png': NOT_TEXTS.PNG[0], 'large.bin': packed(1_500_000) }
  const read = await scene(t, files)
  for (const [name, kind] of [['a.docx', 'a zip archive'], ['b.pdf', 'a PDF'], ['c.png', 'a picture'], ['large.bin', 'binary data']]) {
    for (const part of [{}, { offset: 3 }, { offset: 2, limit: 1 }]) {
      const said = await read(name, part)
      assert.ok(said.startsWith(`Error: Not read: "${name}" is not a text file but ${kind}`), `${name} ${JSON.stringify(part)}: ${said.slice(0, 120)}`)
      assert.ok(!said.includes('\uFFFD') && !said.includes('\t'), `${name}: nothing of the file`)
    }
  }
})

test('read_file of a text that is not UTF-8 shows it as before, with its note, page by page', async (t) => {
  const read = await scene(t, { 'gbk.txt': TEXTS.GBK, 'big5.txt': TEXTS.Big5, 'utf16.txt': TEXTS['UTF-16 LE with its mark'], 'utf8.txt': TEXTS['UTF-8'] })
  const NOTE = '[This file is not UTF-8 text: what could not be read is shown as U+FFFD. Do not change it with edit_file, and do not write it back with write_file from what is shown here: what could not be read would be lost.]'
  for (const name of ['gbk.txt', 'big5.txt']) {
    assert.equal((await read(name)).split('\n')[0], NOTE, name)
    assert.equal((await read(name, { offset: 2, limit: 1 })).split('\n')[0], NOTE, `${name}: the second page`)
  }
  // UTF-16 that says so by its mark is read as it reads, with a note of its own on every page (D23).
  const UTF16_NOTE = '[This file is UTF-16 text, not UTF-8: it is shown as it reads. Do not change it with edit_file, and do not write it back with write_file from what is shown here: write_file writes UTF-8, so the file would no longer be the same file.]'
  assert.equal((await read('utf16.txt')).split('\n')[0], UTF16_NOTE)
  assert.equal(await read('utf16.txt', { offset: 2, limit: 1 }), `${UTF16_NOTE}\n2\tkeep this line\n[EOF]`)
  // The second line of a code page of one or two bytes a character is plain letters, read as they are.
  for (const name of ['gbk.txt', 'big5.txt']) assert.equal((await read(name, { offset: 2, limit: 1 })).split('\n')[1], '2\tkeep this line', name)
  assert.equal(await read('utf8.txt'), '1\tone 中文\n2\tkeep this line\n[EOF]')
  // A text too long to read is told so, as before.
  const long = await scene(t, { 'long.txt': Buffer.from('x'.repeat(1_100_000)) })
  assert.match(await long('long.txt'), /^Error: File is too large to read \(1100000 bytes, limit 1000000\)$/)
})

/** A turn in which a stand-in for a model reads a PDF, in a conversation of the mode given. Says what came of the read. */
async function readInTurn(t: TestContext, mode: PermissionMode): Promise<string> {
  const workspace = await fs.realpath(await tempFolder('starbench not text turn ', t))
  await fs.writeFile(path.join(workspace, 'a.pdf'), NOT_TEXTS.PDF[0])
  const chunk = (delta: object): string => `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', choices: [{ index: 0, delta }] })}\n\n`
  let requests = 0
  const server = http.createServer((req, res) => {
    req.resume()
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(++requests === 1 ? chunk({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'a.pdf' }) } }] }) : chunk({ content: 'done' }))
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const tools = new ToolRegistry()
  registerBuiltinTools(tools)
  const connection: Connection = { provider: 'test', kind: 'openai-chat', apiKey: 'test', baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, model: 'fake', reasoningEffort: 'default' }
  const messages: ChatMessage[] = [{ role: 'user', content: 'go' }]
  await runTurn({
    connection,
    messages,
    workspace,
    place: workspace,
    tools,
    signal: new AbortController().signal,
    alwaysAllowed: new Set(),
    permissionMode: () => mode,
    emit: () => {},
    checkpoint: () => {},
    requestPermission: async () => 'deny'
  })
  return messages.flatMap((m) => (m.role === 'tool' ? [m.content] : []))[0] ?? ''
}

test('a turn tells read_file whether commands can run, so that a view-only conversation is not sent to one', async (t) => {
  assert.match(await readInTurn(t, 'view'), /Commands cannot run in this conversation either/)
  for (const mode of ['ask', 'edit', 'full'] as const) assert.match(await readInTurn(t, mode), /a command may get its text; a command is asked about or refused as this conversation's mode says/, mode)
})

test('the files of which the model in use gets only the place: any but a text, a picture or a PDF, and a PDF where it is sent none', () => {
  const docx: Attachment = { kind: 'file', name: 'a.docx', size: 10, path: 'D:\\w\\a.docx' }
  const pdf: Attachment = { kind: 'pdf', name: 'b.pdf', type: 'application/pdf', data: 'JVBERi0=', size: 5, path: 'D:\\w\\b.pdf' }
  const text: Attachment = { kind: 'text', name: 'c.txt', text: 'hi' }
  const image: Attachment = { kind: 'image', name: 'd.png', type: 'image/png', data: 'iVBORw0KGgo=' }
  const reads = [
    { kind: 'anthropic', baseURL: 'https://api.anthropic.com' },
    { kind: 'gemini', baseURL: 'https://generativelanguage.googleapis.com/v1beta' },
    { kind: 'openai-responses', baseURL: 'https://api.openai.com/v1' },
    { kind: 'openai-responses', baseURL: 'https://chatgpt.com/backend-api/codex', auth: 'chatgpt' }
  ] as const
  const readsNone = [
    { kind: 'openai-chat', baseURL: 'https://api.deepseek.com' },
    { kind: 'openai-chat', baseURL: 'http://127.0.0.1:11434/v1' },
    { kind: 'anthropic', baseURL: 'https://gateway.example.com' }
  ] as const
  for (const provider of [...reads, ...readsNone, undefined]) {
    assert.equal(onlyPlaceReaches(docx, provider), true)
    assert.equal(onlyPlaceReaches(text, provider), false)
    assert.equal(onlyPlaceReaches(image, provider), false)
  }
  for (const provider of reads) assert.equal(onlyPlaceReaches(pdf, provider), false, provider.baseURL)
  for (const provider of readsNone) assert.equal(onlyPlaceReaches(pdf, provider), true, provider.baseURL)
  // Before the settings are read, a PDF is not said to be told of only by its place.
  assert.equal(onlyPlaceReaches(pdf, undefined), false)

  assert.deepEqual(placeNotice([docx]), {
    title: '模型只会拿到文件的位置',
    text: 'a.docx\n内容不会发给模型，模型只拿到文件的位置，要靠它自己用工具去读；Word、PDF 这类文件往往读不出来，里面的图片也看不到。'
  })
  // As files are put with a message, and as other models are picked before it goes: each is told of once
  // for as long as only its place reaches the model in use, and again where a model makes it so once more.
  const told = new Set<Attachment>()
  const local = readsNone[1]
  const claude = reads[0]
  assert.deepEqual(placeNews([docx, pdf, text, image], local, told), [docx, pdf])
  assert.deepEqual(placeNews([docx, pdf, text, image], local, told), [])
  assert.deepEqual(placeNews([docx, pdf, text, image], claude, told), [])
  assert.deepEqual(placeNews([docx, pdf, text, image], local, told), [pdf])
  const big: Attachment = { kind: 'file', name: 'f.log', size: 2_000_000, path: 'D:\\w\\f.log', tooLarge: 'text' }
  const more: Attachment = { kind: 'file', name: 'g.xlsx', size: 9, path: 'D:\\w\\g.xlsx' }
  assert.deepEqual(placeNews([docx, pdf, big, more], local, told), [more], 'one too large is told of by its own notice')
  // Taken off and put back: told of again.
  assert.deepEqual(placeNews([pdf, more], local, told), [])
  assert.deepEqual(placeNews([docx, pdf, more], local, told), [docx])

  const pasted: Attachment = { kind: 'file', name: 'e.zip', size: 3, path: '' }
  assert.deepEqual(placeNotice([docx, pdf, pasted]), {
    title: '模型只会拿到 3 个文件的位置',
    text: [
      'a.docx',
      'b.pdf（当前模型收不到 PDF 原文）',
      'e.zip（应用不知道它在哪里，模型读不到）',
      '内容不会发给模型，模型只拿到文件的位置，要靠它自己用工具去读；Word、PDF 这类文件往往读不出来，里面的图片也看不到。',
      'PDF 换成 Claude、Gemini 或 GPT 的官方接口时会原样发送。'
    ].join('\n')
  })
})
