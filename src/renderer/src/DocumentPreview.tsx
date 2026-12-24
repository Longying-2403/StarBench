import { useEffect, useRef, useState } from 'react'
import { MAX_ATTACHMENTS, onlyPlaceReaches } from '../../shared/attachments.ts'
import type { Attachment, FileAttachment, PdfAttachment } from '../../shared/attachments.ts'
import type { DocumentIssue, DocumentPreview, DocumentUnit, DocumentWarning, OcrLanguage } from '../../shared/documents.ts'
import type { ProviderInfo } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import type { UiKey } from '../../shared/ui-text.ts'
import './documents.css'

const errors: Record<DocumentIssue, UiKey> = {
  LIMIT: '文件或选段超出上限，请缩小范围或移除部分附件。',
  LANGUAGE: '缺少本机识别语言，请换用其他语言或关闭识别。',
  INVALID: '文件格式无效、受损或读取程序不可用。',
  TIMEOUT: '读取超时，请缩小范围。',
  CANCELLED: '读取已取消。',
  EXPIRED: '预览已过期，请重新添加文件。',
  TARGET: '请选择本机或 API 密钥模型，再重新预览。',
  RANGE: '请检查页码、段号和选取范围。',
  BUSY: '请先结束上一次读取。',
  ENCRYPTED: '不支持加密文件。',
}
const notices: Record<DocumentWarning, UiKey> = {
  external: '已跳过外部图片。',
  unsupported: '部分版面或对象不受支持。',
  blank: '部分图片没有识别出文字。',
  layer: '部分页面的文字层读取失败。',
}
const hasText = (unit: DocumentUnit): boolean => !!unit.text || unit.images.some((img) => !!img.ocr)
const toggle = <T,>(items: T[], item: T): T[] => items.includes(item) ? items.filter((i) => i !== item) : [...items, item]
type Source = (FileAttachment | PdfAttachment) & { sourceId: string }
export const isSource = (file: Attachment): file is Source => (file.kind === 'pdf' || file.kind === 'file') && !!file.sourceId

export function originalMode(file: Source, provider?: ProviderInfo): string {
  return !onlyPlaceReaches(file, provider) ? ui('原始 PDF') : file.path ? ui('只提供位置') : ui('仅文件名和大小')
}

export function DocumentPicker({ file, provider, room, done }: {
  file: Source
  provider?: ProviderInfo
  room: number
  done: (replacement?: Attachment[]) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef('')
  const [busy, setBusy] = useState(false)
  const [start, setStart] = useState(1)
  const [count, setCount] = useState(5)
  const [ocr, setOcr] = useState<OcrLanguage>('off')
  const [preview, setPreview] = useState<DocumentPreview>()
  const [error, setError] = useState<DocumentIssue>()
  const [text, setText] = useState<number[]>([])
  const [images, setImages] = useState<string[]>([])
  const pdf = file.kind === 'pdf'
  const api = window.harness
  const slots = Number(text.length > 0) + images.length
  const ready = provider?.ready && provider.model && !provider.auth
  const cancel = (): void => {
    const id = active.current
    active.current = ''
    if (id) void api.closeDocument(id)
  }
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => { cancel(); modal.close() }
  }, [])
  const reset = (): void => {
    cancel()
    setBusy(false)
    setError(undefined)
    setPreview(undefined)
    setText([])
    setImages([])
  }
  const load = async (first: number): Promise<void> => {
    if (!ready || !provider || busy) return
    reset()
    setStart(first)
    const jobId = crypto.randomUUID()
    active.current = jobId
    setBusy(true)
    const result = await api.previewDocument({
      sourceId: file.sourceId, jobId, start: first, count, ocr, provider: provider.id, model: provider.model, baseURL: provider.baseURL
    }).catch(() => 'INVALID' as const)
    if (jobId !== active.current) return
    setBusy(false)
    if (typeof result === 'string') return setError(result)
    setPreview(result)
    setText(result.units.filter(hasText).map((u) => u.index))
  }
  const apply = async (): Promise<void> => {
    if (!preview || busy || !active.current || !slots || slots > room) return
    const jobId = active.current
    setBusy(true)
    const result = await api.selectDocument({ jobId, text, images }).catch(() => 'INVALID' as const)
    if (jobId !== active.current) return
    setBusy(false)
    if (typeof result === 'string') return setError(result)
    done(result)
  }
  let origin = ''
  try { if (provider) origin = new URL(provider.baseURL).origin } catch { /* Invalid service. */ }
  return (
    <dialog ref={dialog} className="doc-picker" aria-label={ui('文件预览')} onCancel={(e) => { e.preventDefault(); if (busy) reset(); else done() }}>
      <header>
        <strong>{ui('文件预览')} · {file.name}</strong>
        <div>{[provider?.name, origin, provider?.model].filter(Boolean).join(' · ')}</div>
        <p>{ui('只会添加勾选的内容，发送后保存在此对话中。图片需要模型支持。')}</p>
      </header>
      <div className="doc-options">
        <label>{pdf ? ui('起始页') : ui('起始段')}
          <input type="number" min={1} max={preview?.total} disabled={busy} value={start || ''} onChange={(e) => { reset(); setStart(Number(e.target.value)) }} />
        </label>
        <label>{ui('数量（最多 20）')}
          <input type="number" min={1} max={20} disabled={busy} value={count || ''} onChange={(e) => { reset(); setCount(Number(e.target.value)) }} />
        </label>
        <label>{ui('本机文字识别')}
          <select value={ocr} disabled={busy} onChange={(e) => { reset(); setOcr(e.target.value as OcrLanguage) }}>
            <option value="off">{ui('不识别')}</option>
            <option value="zh-Hant">繁體中文</option>
            <option value="zh-Hans">简体中文</option>
            <option value="en">English</option>
          </select>
        </label>
        {busy ? <button className="btn" onClick={reset}>{ui('停止读取')}</button> :
          <button className="btn" disabled={!ready || !start || !count || count > 20} onClick={() => void load(start)}>{ui('读取选段')}</button>}
      </div>
      <p>{ui('扫描页和内嵌图片可用本机文字识别。已有文字层的页面沿用原文。')}</p>
      {preview?.warnings.map((w) => <div key={w} className="doc-alert">{ui(notices[w])}</div>)}
      {(!ready || error || slots > room) && <div role="alert" className="doc-alert">{ui(errors[!ready ? 'TARGET' : error ?? 'LIMIT'])}</div>}
      {preview && <section className="doc-units" key={start}>
        {preview.units.map((unit) => (
          <article key={unit.index}>
            <label>
              <input type="checkbox" disabled={busy || !hasText(unit)} checked={text.includes(unit.index)} onChange={() => setText(toggle(text, unit.index))} />
              {pdf ? ui('第 {0} 页，共 {1} 页', unit.index, preview.total) : ui('第 {0} 段，共 {1} 段', unit.index, preview.total)}
              {unit.row && ' · ' + ui('表格行 {0}', unit.row)}
              {!hasText(unit) && ' · ' + ui('没有可发送的文字')}
            </label>
            {unit.text && <pre>{unit.text}</pre>}
            {unit.images.map((img, i) => {
              const id = unit.index + '.' + (i + 1)
              return <div key={id}>
                {img.ocr && <pre>OCR · {ocr} · {img.ocr}</pre>}
                <label className="doc-image">
                  <img src={'data:image/png;base64,' + img.data} alt={id} />
                  <input type="checkbox" disabled={busy} checked={images.includes(id)} onChange={() => setImages(toggle(images, id))} />
                  {ui('尝试发送图 {0}', id)}
                </label>
              </div>
            })}
          </article>
        ))}
        {preview.next && <button className="btn" disabled={busy} onClick={() => void load(preview.next!)}>{ui('从 {0} 继续', preview.next)}</button>}
      </section>}
      <footer>
        <button className="btn btn-small" onClick={() => done([])}>{ui('移除此文件')}</button>
        <button className="btn btn-small" onClick={() => done()}>{ui('保留原附件')} · {originalMode(file, provider)}</button>
        {pdf && file.path && !onlyPlaceReaches(file, provider) &&
          <button className="btn btn-small" onClick={() => done([{ kind: 'file', name: file.name, size: file.size, path: file.path }])}>{ui('只提供位置')}</button>}
        <span>{ui('已选 {0} 段文字、{1} 张图片', text.length, images.length)}</span>
        <button className="btn btn-primary" disabled={!preview || busy || !slots || slots > Math.min(room, MAX_ATTACHMENTS)} onClick={() => void apply()}>{ui('加入选段')}</button>
      </footer>
    </dialog>
  )
}
