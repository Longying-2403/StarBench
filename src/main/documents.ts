import { createHash, randomUUID } from 'node:crypto'
import { cleanFileName, MAX_ATTACHMENTS, MAX_PDF_BYTES, MAX_TEXT_CHARS } from '../shared/attachments.ts'
import type { Attachment, FileAttachment, ImageAttachment, PdfAttachment, TextAttachment } from '../shared/attachments.ts'
import { hasDocument } from '../shared/documents.ts'
import type { DocumentIssue, DocumentPreview, DocumentRequest, DocumentSelection } from '../shared/documents.ts'
import type { StoredMessage } from '../shared/types.ts'
import { extractDocument, validRange } from './document-worker.ts'
import type { DocumentFormat } from './document-worker.ts'

const ttl = 10 * 60_000
const hash = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex')
type Source = { format: DocumentFormat; name: string; bytes: Buffer; hash: string; timer: NodeJS.Timeout }
type Job = { request: DocumentRequest; target: string; abort: AbortController; preview?: DocumentPreview }
type Part = TextAttachment | ImageAttachment
export type Destination = Pick<DocumentRequest, 'provider' | 'baseURL' | 'model'> & { documentTarget?: string; noImages?: boolean }

export function destinationId(id: string, kind: string, address: string, model: string, revision: string): string {
  return hash(JSON.stringify([id, kind, address, model, revision]))
}

function digest(file: Part): string {
  return hash(JSON.stringify([file.name, file.kind, file.document?.target, file.document?.source,
    ...(file.kind === 'image' ? [file.type, file.data] : [file.text])]))
}

function selectedParts(source: Source, job: Job, selection: DocumentSelection): Part[] | DocumentIssue {
  const preview = job.preview
  if (!preview) return 'EXPIRED'
  const { text, images } = selection
  if (!Array.isArray(text) || !Array.isArray(images) || text.length > 20 || images.length > MAX_ATTACHMENTS) return 'LIMIT'
  const wanted = new Set(text)
  const pictures = new Set(images)
  const parts: Part[] = []
  const lines: string[] = []
  const labels: string[] = []
  const prefix = source.format === 'pdf' ? 'p' : 'b'
  for (const unit of preview.units) {
    const anchor = prefix + ':' + unit.index
    const use = wanted.delete(unit.index)
    const body = use && unit.text ? [unit.text] : []
    for (const [i, image] of unit.images.entries()) {
      const key = unit.index + '.' + (i + 1)
      const ref = anchor + '/img:' + (i + 1)
      if (use && image.ocr) body.push('[' + ref + ' OCR ' + job.request.ocr + '] ' + image.ocr)
      if (pictures.delete(key)) {
        parts.push({ kind: 'image', name: cleanFileName('[' + ref.replace('/', ' ') + '] ' + source.name.slice(0, 84) + '.png'), type: 'image/png', data: image.data })
      }
    }
    if (use && body.length) {
      labels.push(String(unit.index))
      lines.push('[' + anchor + (unit.row ? ' row:' + unit.row : '') + '] ' + body.join('\n'))
    }
  }
  if (pictures.size || wanted.size) return 'RANGE'
  if (lines.length) {
    const content = lines.join('\n\n')
    if (content.length > MAX_TEXT_CHARS) return 'LIMIT'
    const range = '[' + prefix + ':' + labels.join(',') + ' of ' + preview.total + '] '
    parts.unshift({ kind: 'text', name: cleanFileName(range + source.name), text: content })
  }
  if (!parts.length) return 'RANGE'
  if (parts.length > MAX_ATTACHMENTS) return 'LIMIT'
  return parts
}

/** One shelf per main window. Neither raw inputs nor unselected units are saved with a chat. */
export class DocumentShelf {
  private readonly exe: string
  private sources = new Map<string, Source>()
  private receipts = new Map<string, { digest: string; until: number }>()
  private job?: Job
  private working = false

  constructor(exe: string) {
    this.exe = exe
  }

  keep = (file: FileAttachment | PdfAttachment, data: Uint8Array): string | undefined => {
    const size = data.byteLength
    if (!size || size > MAX_PDF_BYTES || this.sources.size >= MAX_ATTACHMENTS ||
      [...this.sources.values()].reduce((sum, item) => sum + item.bytes.length, size) > 64 << 20) return
    const id = randomUUID()
    const timer = setTimeout(() => this.release(id), ttl)
    timer.unref()
    this.sources.set(id, { format: file.kind === 'pdf' ? 'pdf' : 'docx', name: file.name, bytes: Buffer.from(data), hash: hash(data), timer })
    return id
  }

  async preview(request: DocumentRequest, current: Destination | null | (() => Promise<Destination | null>)): Promise<DocumentPreview | DocumentIssue> {
    if (!request || !validRange(request) || typeof request.jobId !== 'string' || !/^[a-f0-9-]{36}$/.test(request.jobId)) return 'RANGE'
    const source = this.sources.get(request.sourceId)
    if (!source) return 'EXPIRED'
    if (this.working || this.job) return 'BUSY'
    // Reserve before awaiting the settings read. Close may arrive while the read is pending.
    const job: Job = { request, target: '', abort: new AbortController() }
    this.job = job
    this.working = true
    try {
      const destination = typeof current === 'function' ? await current() : current
      if (this.job !== job) return 'CANCELLED'
      if (!destination?.documentTarget || !destination.model || request.provider !== destination.provider ||
        request.model !== destination.model || request.baseURL !== destination.baseURL) {
        this.job = undefined
        return 'TARGET'
      }
      job.target = destination.documentTarget
      const result = await extractDocument(this.exe, source.format, source.bytes, request, job.abort.signal)
      if (this.job !== job) return 'CANCELLED'
      if (typeof result === 'string') this.job = undefined
      else job.preview = result
      return result
    } catch {
      this.job = undefined
      return 'INVALID'
    } finally {
      this.working = false
    }
  }

  select(selection: DocumentSelection, destination: Destination | null): Attachment[] | DocumentIssue {
    const job = this.job
    if (!job || job.request.jobId !== selection?.jobId || !job.preview) return 'EXPIRED'
    const source = this.sources.get(job.request.sourceId)
    if (!source) return 'EXPIRED'
    if (job.target !== destination?.documentTarget) return 'TARGET'
    const parts = selectedParts(source, job, selection)
    if (typeof parts === 'string') return parts
    const now = Date.now()
    for (const [id, receipt] of this.receipts) if (receipt.until <= now) this.receipts.delete(id)
    if (this.receipts.size + parts.length > 256) return 'LIMIT'
    for (const part of parts) {
      const id = hash(randomUUID())
      part.document = { v: 1, source: source.hash, target: job.target, selection: id }
      this.receipts.set(id, { digest: digest(part), until: now + ttl })
    }
    this.close(job.request.jobId)
    return parts
  }

  allows(files: Attachment[], destination: Destination): boolean {
    const seen = new Set<string>()
    return files.every((file) => {
      if (!hasDocument(file)) return true
      if (seen.has(file.document.selection)) return false
      seen.add(file.document.selection)
      const receipt = this.receipts.get(file.document.selection)
      return !!receipt && receipt.until > Date.now() && file.document.target === destination.documentTarget &&
        receipt.digest === digest(file) && !(destination.noImages && file.kind === 'image')
    })
  }

  // After the initial save only the stored conversation may replay these selections.
  consume(files: Attachment[]): void {
    for (const file of files) if (hasDocument(file)) this.receipts.delete(file.document.selection)
  }

  close(jobId: string): void {
    if (!this.job || this.job.request.jobId !== jobId) return
    this.job.abort.abort()
    this.job = undefined
  }

  release(id: string): void {
    if (this.job && this.job.request.sourceId === id) this.close(this.job.request.jobId)
    const source = this.sources.get(id)
    if (source) clearTimeout(source.timer)
    this.sources.delete(id)
  }

  clear(): void {
    for (const id of this.sources.keys()) this.release(id)
    this.receipts.clear()
  }
}

/** Replies and summaries may quote excerpts even after the document itself has left the context. */
export function containsDocument(messages: readonly StoredMessage[]): boolean {
  return messages.some((message) => message.role === 'user' && message.attachments?.some(hasDocument))
}

export function documentHistory(messages: StoredMessage[], destination: Destination | null): boolean {
  return messages.every((message) => message.role !== 'user' || !message.attachments?.some((file) =>
    hasDocument(file) && (!destination?.documentTarget || file.document.target !== destination.documentTarget ||
      (file.kind === 'image' && (destination.noImages || !file.data)))))
}
