import { promises as fs } from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import type { ResultPage, ToolView } from '../shared/tool-view.ts'
import type { StoredMessage } from '../shared/types.ts'

export const RESULT_BYTES = 16 * 1024 * 1024
export const digest = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')
const owned = /^[a-f0-9-]{36}\.txt(?:\.part)?$/
const validId = /^[a-f0-9-]{36}$/
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
const unavailable = () => new Error('Tool result unavailable')

// The parent is private application data. Never follow a replaced per-session directory.
async function directory(root: string, session: string, create = false): Promise<string> {
  if (!/^[a-z0-9-]+$/i.test(session)) throw unavailable()
  const folder = path.join(root, 'results-' + session)
  if (create) await fs.mkdir(folder, { recursive: true, mode: 0o700 })
  const stat = await fs.lstat(folder)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw unavailable()
  return folder
}

export async function saveResult(
  root: string,
  sessionId: string,
  scope: string,
  raw: string,
  reason?: string,
  quota = 128 * 1024 * 1024
): Promise<ToolView> {
  const resultId = randomUUID()
  const view: ToolView = { sessionId, resultId, scope, kind: 'page', text: '', bytes: 0, complete: false, encoding: 'utf8' }
  let part: string | undefined
  try {
    const dir = await directory(root, sessionId, true)
    const file = path.join(dir, resultId + '.txt')
    let left = quota
    for (const name of await fs.readdir(dir)) {
      if (owned.test(name)) left -= (await fs.lstat(path.join(dir, name))).size
    }
    if (left <= 0) return { ...view, reason: 'quota' }
    const data = Buffer.from(raw)
    let length = Math.min(left, RESULT_BYTES, data.length)
    if (length < data.length) {
      reason = 'quota'
      while (length && (data[length] & 0xc0) === 0x80) length--
    }
    const kept = data.subarray(0, length)
    part = file + '.part'
    await fs.writeFile(part, kept, { flag: 'wx', mode: 0o600 })
    await fs.rename(part, file)
    return { ...view, bytes: length, complete: !reason, reason, digest: digest(kept) }
  } catch {
    if (part) await fs.unlink(part).catch(() => {})
    return { ...view, reason: 'write' }
  }
}

// Called on the single writer's turn boundary, with the authoritative surviving transcript.
export async function pruneResults(root: string, session: string, history: StoredMessage[]): Promise<void> {
  const keep = new Set(history.flatMap((m) => (m.role === 'tool' && m.viewV1 ? [m.viewV1.resultId + '.txt'] : [])))
  try {
    const dir = await directory(root, session)
    for (const name of await fs.readdir(dir)) {
      if (owned.test(name) && !keep.has(name)) await fs.unlink(path.join(dir, name))
    }
    if (!keep.size && !(await fs.readdir(dir)).length) await fs.rmdir(dir)
  } catch (e) {
    if (!missing(e)) throw e
  }
}

export async function readResult(
  root: string,
  session: string,
  history: readonly StoredMessage[],
  id: string,
  offset: number,
  limit: number,
  charOffset = 0,
  scope?: string,
  maxChars = 24000
): Promise<ResultPage> {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 2000 ||
    !Number.isSafeInteger(charOffset) ||
    charOffset < 0
  )
    throw unavailable()
  return pageResult(await verifiedText(root, session, history, id, scope), offset, limit, charOffset, maxChars)
}

async function verifiedText(root: string, session: string, history: readonly StoredMessage[], id: string, scope?: string) {
  if (typeof id !== 'string' || !validId.test(id)) throw unavailable()
  const member = history.find((m) => m.role === 'tool' && m.viewV1?.resultId === id)
  const view = member?.role === 'tool' ? member.viewV1 : undefined
  if (
    !view?.digest ||
    view.sessionId !== session ||
    (scope !== undefined && (scope !== view.scope || member?.role !== 'tool' || member.cleared !== undefined))
  )
    throw unavailable()
  const file = path.join(await directory(root, session), id + '.txt')
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.size !== view.bytes || stat.size > RESULT_BYTES) throw unavailable()
  const data = await fs.readFile(file)
  if (digest(data) !== view.digest) throw unavailable()
  return data.toString('utf8')
}

// Scan the verified, size-limited snapshot. Never evaluate a caller's query as a pattern.
export async function searchResult(root: string, session: string, history: readonly StoredMessage[], id: string,
  scope: string, query: string, limit = 8, offset = 1): Promise<string> {
  if (typeof query !== 'string' || !query.trim() || query.length > 128 || /[\r\n]/.test(query) ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 12 || !Number.isSafeInteger(offset) || offset < 1) throw unavailable()
  const text = await verifiedText(root, session, history, id, scope)
  const hits: string[] = []
  let line = 1
  for (let start = 0; start < text.length; line++) {
    const newline = text.indexOf('\n', start)
    const end = newline < 0 ? text.length : newline
    const row = text.slice(start, end)
    const at = line >= offset ? row.indexOf(query) : -1
    if (at >= 0) {
      if (hits.length === limit) return hits.join('\n') + '\n[more matches, offset=' + line + ']'
      let left = Math.max(0, at - 80), right = Math.min(row.length, at + query.length + 100)
      if (left && /[\uDC00-\uDFFF]/.test(row[left])) left--
      if (right < row.length && /[\uDC00-\uDFFF]/.test(row[right])) right++
      hits.push(line + '\t' + (left ? '…' : '') + row.slice(left, right).trimEnd() + (right < row.length ? '…' : ''))
    }
    start = end + 1
  }
  return hits.join('\n') || '[No matches in saved output]'
}

// Keep line endings for lossless reconstruction. Count code points only within the current line.
export function pageResult(text: string, offset: number, limit: number, charOffset: number, maxChars: number): ResultPage {
  let start = 0
  for (let i = 1; i < offset; i++) {
    const end = text.indexOf('\n', start)
    if (end < 0 || end + 1 >= text.length) throw unavailable()
    start = end + 1
  }
  for (let i = 0; i < charOffset; i++) {
    if (start >= text.length || text[start] === '\n') throw unavailable()
    start += text.codePointAt(start)! > 65535 ? 2 : 1
  }
  if (start === text.length && charOffset) throw unavailable()
  let at = start,
    line = offset,
    column = charOffset
  while (at < text.length && line - offset < limit && at - start < maxChars) {
    if (text[at] === '\n') {
      line++
      column = 0
    } else column++
    at += text.codePointAt(at)! > 65535 ? 2 : 1
  }
  return { text: text.slice(start, at), ...(at < text.length ? { next: { offset: line, charOffset: column } } : {}) }
}
