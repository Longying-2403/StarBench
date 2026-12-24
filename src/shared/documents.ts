import type { Attachment } from './attachments.ts'

export type OcrLanguage = 'off' | 'zh-Hant' | 'zh-Hans' | 'en'
export type DocumentWarning = 'external' | 'unsupported' | 'blank' | 'layer'
export type DocumentIssue = 'LIMIT' | 'LANGUAGE' | 'INVALID' | 'TIMEOUT' | 'CANCELLED' | 'EXPIRED' | 'TARGET' | 'RANGE' | 'BUSY' | 'ENCRYPTED'
export interface DocumentRequest {
  sourceId: string
  jobId: string
  provider: string
  model: string
  baseURL: string
  start: number
  count: number
  ocr: OcrLanguage
}
export interface DocumentUnit {
  index: number
  row: number | null
  text: string
  images: { data: string; ocr: string }[]
}
export interface DocumentPreview {
  v: 1
  total: number
  units: DocumentUnit[]
  warnings: DocumentWarning[]
  next: number | null
}
export interface DocumentSelection {
  jobId: string
  text: number[]
  images: string[]
}
export interface DocumentMark {
  v: 1
  source: string
  target: string
  selection: string
}
export interface DocumentApi {
  previewDocument(request: DocumentRequest): Promise<DocumentPreview | DocumentIssue>
  selectDocument(selection: DocumentSelection): Promise<Attachment[] | DocumentIssue>
  closeDocument(jobId: string): Promise<void>
  releaseDocument(sourceId: string): Promise<void>
}
export const hasDocument = (file: Attachment): file is Extract<Attachment, { kind: 'text' | 'image' }> & { document: DocumentMark } =>
  (file.kind === 'text' || file.kind === 'image') && !!file.document

export function readMark(value: unknown): { document?: DocumentMark } {
  if (value === undefined) return {}
  const fields = value as DocumentMark | null
  if (fields?.v !== 1 || ![fields.source, fields.target, fields.selection].every((v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v))) {
    throw new Error('Invalid document selection.')
  }
  return { document: { v: 1, source: fields.source, target: fields.target, selection: fields.selection } }
}
