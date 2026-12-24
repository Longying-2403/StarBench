import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { runTurn } from '../src/main/agent.ts'
import { attachData, attachFiles } from '../src/main/attachments.ts'
import { containsDocument, destinationId, documentHistory, DocumentShelf } from '../src/main/documents.ts'
import { extractDocument, parsePreview } from '../src/main/document-worker.ts'
import { chatMessages } from '../src/main/providers/chat.ts'
import type { Connection } from '../src/main/providers/types.ts'
import { ToolRegistry } from '../src/main/tools.ts'
import { readAttachments } from '../src/shared/attachments.ts'
import type { DocumentRequest } from '../src/shared/documents.ts'
import type { ChatMessage } from '../src/shared/types.ts'

const exe = path.resolve('native/document-reader/target/release/starbench-document.exe')
const native = { skip: process.platform !== 'win32' || !existsSync(exe) ? 'Run npm run build:documents on Windows first' : false }
const fixture = (name: string) => path.resolve('test/fixtures/documents', name)
const connection = (baseURL = 'http://127.0.0.1:8888', revision = ''): Connection => ({
  baseURL, provider: 'local', kind: 'openai-chat', model: 'test', apiKey: 'none', reasoningEffort: 'default',
  documentTarget: destinationId('local', 'openai-chat', baseURL, 'test', revision)
})
function request(sourceId: string, dest = connection()): DocumentRequest {
  return { sourceId, jobId: randomUUID(), start: 1, count: 4, ocr: 'off', provider: dest.provider, baseURL: dest.baseURL, model: dest.model }
}

test('the worker protocol rejects unexpected ranges, missing pages and invalid images', () => {
  const unit = { index: 1, row: null, text: 'data', images: [] }
  const output = (overrides: object) => Buffer.from(JSON.stringify({ v: 1, total: 1, units: [unit], warnings: [], next: null, ...overrides }))
  for (const change of [{ v: 2 }, { total: 0 }, { next: 3 }, { units: [] }, { warnings: ['remote'] },
    { units: [{ ...unit, index: 2 }] }, { units: [{ ...unit, images: [{ data: 'abc', ocr: '' }] }] }]) {
    assert.equal(parsePreview(output(change), request(''), 'docx'), 'INVALID')
  }
  assert.equal(parsePreview(output({}), request(''), 'pdf'), 'INVALID')
  assert.throws(() => readAttachments([{ name: 'x', kind: 'text', text: '', document: {} }]))
})

test('only complete drafts have an opaque source handle and the shelf enforces expiry and size', async () => {
  const shelf = new DocumentShelf(exe)
  const raw = { name: 'mixed.docx', data: readFileSync(fixture('mixed.docx')) }
  const get = (data: typeof raw & { size?: number }) => attachData([data], shelf.keep).files[0]
  try {
    assert.equal('sourceId' in attachData([raw]).files[0], false)
    assert.equal('sourceId' in get({ ...raw, size: 22 << 20 }), false)
    const file = get(raw)
    assert.ok(file.kind === 'file' && file.sourceId)
    assert.equal('sourceId' in readAttachments([file])[0], false)
    assert.equal(shelf.keep(file, Buffer.alloc((20 << 20) + 1)), undefined)
    assert.equal(await shelf.preview(request(fixture('mixed.docx')), connection()), 'EXPIRED')
    for (let i = 0; i < 3; i++) assert.ok(shelf.keep(file, Buffer.alloc(20 << 20)))
    assert.equal(shelf.keep(file, Buffer.alloc(4 << 20)), undefined)
    const pending = request(file.sourceId)
    const preview = shelf.preview(pending, async () => connection())
    shelf.close(pending.jobId)
    assert.equal(await preview, 'CANCELLED')
    shelf.release(file.sourceId)
    assert.equal(await shelf.preview(request(file.sourceId), connection()), 'EXPIRED')
  } finally { shelf.clear() }
})

test('picked DOCX stays local until selection, ordered text only, no paths, rejection on destination or data change', native, async (t) => {
  const shelf = new DocumentShelf(exe)
  t.after(() => shelf.clear())
  const file = (await attachFiles([fixture('mixed.docx')], shelf.keep)).files[0]
  assert.ok(file.kind === 'file' && file.sourceId && !('data' in file))
  const job = request(file.sourceId)
  const dest = connection()
  const result = await shelf.preview(job, dest)
  assert.notEqual(typeof result, 'string', String(result))
  assert.ok(typeof result === 'object' && result.warnings.includes('external'))
  const selection = { jobId: job.jobId, text: [3, 1], images: [] }
  const rotated = connection(undefined, 'revision-2')
  assert.equal(shelf.select(selection, rotated), 'TARGET')
  assert.equal(shelf.select({ ...selection, images: ['3.3'] }, dest), 'RANGE')
  const files = readAttachments(shelf.select(selection, dest))
  assert.equal(files.length, 1)
  assert.ok(files[0].kind === 'text')
  assert.match(files[0].text, /甲-17[\s\S]*乙-23/)
  assert.ok(shelf.allows(files, dest))
  assert.equal(shelf.allows(files, rotated), false)
  assert.equal(shelf.select(selection, dest), 'EXPIRED')
  const messages: ChatMessage[] = [{ role: 'user', content: 'read', attachments: files }]
  assert.equal(containsDocument([]), false)
  assert.ok(containsDocument([...messages, { role: 'user', content: 'next' }]))
  assert.ok(documentHistory(messages, dest))
  assert.equal(documentHistory(messages, rotated), false)
  assert.equal(documentHistory(messages, null), false)
  const wire = JSON.stringify(chatMessages({ messages, connection: dest, system: 'test' }))
  assert.match(wire, /甲-17/)
  assert.doesNotMatch(wire, /iVBOR|\.invalid|fixtures|selection|documentTarget|image_url/)
  assert.equal(shelf.allows([...files, ...files], dest), false)
  const altered = { ...files[0], text: 'changed' }
  assert.equal(shelf.allows([altered], dest), false)
  shelf.consume(files)
  assert.equal(shelf.allows(files, dest), false)
  assert.ok(documentHistory(messages, dest))
})

test('dropped PDF selects only page two and a refusal makes exactly one loopback request', native, async (t) => {
  const bodies: string[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (s) => { body += s })
    req.on('end', () => {
      bodies.push(body)
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'unknown variant `image_url`, expected `text`' } }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const dest = connection('http://127.0.0.1:' + (server.address() as AddressInfo).port)
  const shelf = new DocumentShelf(exe)
  t.after(() => { shelf.clear(); server.close() })
  const src = readFileSync(fixture('mixed.pdf'))
  const file = attachData([{ name: 'mixed.pdf', data: src }], shelf.keep).files[0]
  assert.ok(file.kind === 'pdf' && file.sourceId)
  src.fill(0)
  const job = request(file.sourceId, dest)
  const pending = shelf.preview(job, dest)
  assert.equal(await shelf.preview(request(file.sourceId, dest), dest), 'BUSY')
  const preview = await pending
  assert.ok(typeof preview === 'object', String(preview))
  assert.equal(preview.units[0].text, '海港-19')
  const selection = { jobId: job.jobId, text: [], images: ['2.1'] }
  const attachments = readAttachments(shelf.select(selection, dest))
  assert.ok(attachments.length === 1 && attachments[0].kind === 'image')
  assert.equal(attachments[0].data, preview.units[1].images[0].data)
  assert.equal(shelf.allows(attachments, { ...dest, noImages: true }), false)
  const messages: ChatMessage[] = [{ role: 'user', content: 'describe', attachments }]
  const events: string[] = []
  await runTurn({
    connection: dest, messages, workspace: os.tmpdir(), tools: new ToolRegistry(), signal: new AbortController().signal,
    emit: (e) => { events.push(e.type) }, checkpoint: () => {}, alwaysAllowed: new Set(), requestPermission: async () => 'allow'
  })
  assert.ok(events.includes('error'))
  assert.equal(events.includes('notice'), false)
  assert.equal(bodies.length, 1)
  assert.match(bodies[0], /image_url/)
  assert.match(bodies[0], /p:2 img:1/)
  assert.ok(bodies[0].includes(attachments[0].data))
  assert.doesNotMatch(bodies[0], /海港-19|application\/pdf|JVBER|documentTarget|sourceId/)
})

test('aborting a reader waits for close, then corrupt files fail and another selection can run', native, async () => {
  const controller = new AbortController()
  const data = readFileSync(fixture('scans.pdf'))
  const job = request('')
  const reading = extractDocument(exe, 'pdf', data, job, controller.signal)
  controller.abort()
  assert.equal(await reading, 'CANCELLED')
  const signal = new AbortController().signal
  assert.equal(await extractDocument(exe, 'pdf', Buffer.from('%PDF-bad'), job, signal), 'INVALID')
  const result = await extractDocument(exe, 'pdf', data, { ...job, count: 1 }, signal)
  assert.ok(typeof result === 'object' && result.next === 2 && result.units[0].text === '')
})
