import { spawn } from 'node:child_process'
import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, MAX_PDF_BYTES, MAX_TEXT_CHARS } from '../shared/attachments.ts'
import type { DocumentIssue, DocumentPreview, DocumentRequest } from '../shared/documents.ts'

export type DocumentFormat = 'pdf' | 'docx'
const MAX_OUTPUT = 24 << 20
const CODES = new Set(['LIMIT', 'LANGUAGE', 'TIMEOUT', 'RANGE', 'ENCRYPTED'])

export function validRange(request: DocumentRequest): boolean {
  return Number.isSafeInteger(request.start) && request.start > 0 && request.start <= 1_000_000 &&
    Number.isSafeInteger(request.count) && request.count > 0 && request.count <= 20 &&
    ['off', 'zh-Hant', 'zh-Hans', 'en'].includes(request.ocr)
}

function isPng(data: unknown): boolean {
  if (typeof data !== 'string' || data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || !data.startsWith('iVBORw0KGgo')) return false
  const png = Buffer.from(data, 'base64')
  return png.length >= 33 && png.length <= MAX_IMAGE_BYTES && png.toString('base64') === data &&
    png.toString('ascii', 12, 16) === 'IHDR' && [16, 20].every((at) => png.readUInt32BE(at) > 0 && png.readUInt32BE(at) <= MAX_IMAGE_SIDE)
}

export function parsePreview(output: Buffer, request: DocumentRequest, format: DocumentFormat): DocumentPreview | DocumentIssue {
  try {
    if (output.length > MAX_OUTPUT) return 'LIMIT'
    const { v, total, units, warnings, next } = JSON.parse(output.toString('utf8')) as DocumentPreview
    if (v !== 1 || !Number.isSafeInteger(total) || total < request.start || total > 1_000_000 ||
      !Array.isArray(units) || units.length !== Math.min(total - request.start + 1, request.count) ||
      !Array.isArray(warnings) || warnings.length > 4 || warnings.some((w) => !['external', 'unsupported', 'blank', 'layer'].includes(w))) return 'INVALID'
    const after = request.start + units.length
    if (next !== (after <= total ? after : null)) return 'INVALID'
    let images = 0
    for (const [i, unit] of units.entries()) {
      if (unit.index !== request.start + i || typeof unit.text !== 'string' ||
        (unit.row !== null && (!Number.isSafeInteger(unit.row) || unit.row < 1 || unit.row > total)) ||
        !Array.isArray(unit.images) || (format === 'pdf' && (unit.images.length !== 1 || unit.row !== null))) return 'INVALID'
      if (unit.text.length > MAX_TEXT_CHARS) return 'LIMIT'
      for (const picture of unit.images) {
        if (++images > 20 || typeof picture.ocr !== 'string' || picture.ocr.length > MAX_TEXT_CHARS ||
          (picture.ocr && request.ocr === 'off') || !isPng(picture.data)) return 'INVALID'
      }
    }
    return { v, total, units, warnings, next }
  } catch {
    return 'INVALID'
  }
}

/** A dedicated pipe pair per request associates replies with jobs. No shell, filenames, or provider settings. */
export function extractDocument(exe: string, format: DocumentFormat, bytes: Uint8Array, request: DocumentRequest, signal: AbortSignal): Promise<DocumentPreview | DocumentIssue> {
  return new Promise((resolve) => {
    if (!validRange(request)) return resolve('RANGE')
    if (bytes.byteLength > MAX_PDF_BYTES) return resolve('LIMIT')
    if (signal.aborted) return resolve('CANCELLED')
    const { SystemRoot, WINDIR } = process.env
    const worker = spawn(exe, [format, String(request.start), String(request.count), request.ocr], {
      shell: false, windowsHide: true, env: { SystemRoot, WINDIR, RAYON_NUM_THREADS: '2' }, stdio: 'pipe'
    })
    let failure: DocumentIssue | undefined
    const stop = (reason: DocumentIssue): void => {
      failure ??= reason
      worker.kill()
    }
    const cancel = (): void => stop('CANCELLED')
    signal.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(() => stop('TIMEOUT'), request.ocr === 'off' ? 30_000 : 90_000)
    const chunks: Buffer[] = []
    let length = 0
    let code = ''
    worker.stdout.on('data', (chunk: Buffer) => {
      length += chunk.length
      if (length > MAX_OUTPUT) stop('LIMIT')
      else chunks.push(chunk)
    })
    worker.stderr.on('data', (chunk: Buffer) => { if (code.length < 32) code += chunk.toString('ascii', 0, 32) })
    worker.on('error', () => { failure ??= 'INVALID' })
    worker.stdin.on('error', () => { /* Early exit. Use only the fixed error code on close. */ })
    worker.on('close', (status) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      const known = code.trim()
      resolve(failure ?? (status === 0 ? parsePreview(Buffer.concat(chunks), request, format) :
        CODES.has(known) ? known as DocumentIssue : 'INVALID'))
    })
    worker.stdin.end(bytes)
  })
}
