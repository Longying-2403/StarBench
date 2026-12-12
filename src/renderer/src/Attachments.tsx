// The files a person puts with a message, in the page: how they are shown, in the message box
// and in the conversation, and how a picture is made one that can be sent.

import { MAX_ATTACHMENTS, MAX_IMAGE_BYTES, MAX_IMAGE_FILE_BYTES, MAX_IMAGE_SIDE, MAX_PDF_BYTES, MAX_TEXT_CHARS, MAX_TEXT_FILE_BYTES, base64Bytes, isImageType, sizeText, toldProblems } from '../../shared/attachments.ts'
import type { Attachment, AttachmentProblem, AttachmentsRead, FileAttachment, ImageAttachment, ImageType, PdfAttachment, RawImage } from '../../shared/attachments.ts'
import type { KeyboardEvent } from 'react'
import { ui } from '../../shared/ui-text.ts'
import { FileIcon, WarningIcon } from './icons.tsx'

/** A picture as an address the page can draw. */
const imageSrc = (image: { type: string; data: string }): string => `data:${image.type};base64,${image.data}`

/** The picture, read by the browser, or null when it cannot read it. */
async function drawn(raw: RawImage): Promise<HTMLImageElement | null> {
  const img = new Image()
  img.src = imageSrc(raw)
  try {
    await img.decode()
  } catch {
    return null
  }
  return img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null
}

/**
 * Makes a picture one that can be sent: of a kind the model services take, no longer on its
 * longer side than they look at, and no heavier than they take. A picture that is all of that
 * goes as it is, byte for byte. Any other is drawn anew, smaller where it has to be: as a JPEG
 * when it was one, and else as a PNG, which keeps what is see-through. Null when the browser
 * cannot read the picture, or it cannot be made small enough.
 */
export async function fitImage(raw: RawImage): Promise<ImageAttachment | null> {
  const img = await drawn(raw)
  if (!img) return null
  const { naturalWidth: width, naturalHeight: height } = img
  const longer = Math.max(width, height)
  if (isImageType(raw.type) && longer <= MAX_IMAGE_SIDE && base64Bytes(raw.data) <= MAX_IMAGE_BYTES) {
    return { kind: 'image', name: raw.name, type: raw.type, data: raw.data }
  }
  const type: ImageType = raw.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
  let scale = Math.min(1, MAX_IMAGE_SIDE / longer)
  for (let tries = 0; tries < 6; tries++) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL(type, 0.9)
    const data = url.slice(url.indexOf(',') + 1)
    if (data && base64Bytes(data) <= MAX_IMAGE_BYTES) return { kind: 'image', name: raw.name, type, data }
    // Still too heavy: smaller again.
    scale *= 0.7
  }
  return null
}

/**
 * What of the files that were read can go with a message that has room for `room` more: the
 * texts and the files whose place is told as they are, the pictures made fit to send. A picture
 * that cannot be made so still goes, as a file whose place is told. Beyond the room, each is told
 * with the reason.
 */
export async function attachable(read: AttachmentsRead, room: number): Promise<{ files: Attachment[]; problems: AttachmentsRead['problems'] }> {
  const files: Attachment[] = []
  const problems = [...read.problems]
  for (const file of read.files) {
    if (files.length >= room) {
      problems.push({ name: file.name, reason: 'too-many' })
      continue
    }
    if (file.kind !== 'image') {
      files.push(file)
      continue
    }
    files.push((await fitImage(file)) ?? { kind: 'file', name: file.name, size: base64Bytes(file.data), path: file.path ?? '' })
  }
  return { files, problems }
}

const PROBLEMS: Record<AttachmentProblem, string> = {
  get folder() { return ui('是文件夹，目前只能添加文件') },
  get unsupported() { return ui('不是普通的文件') },
  get unreadable() { return ui('读取不了') },
  get 'too-many'() { return ui('一条消息最多带 {0} 个文件', MAX_ATTACHMENTS) }
}

/** Why files were not attached, as one line for each of the first of them; the others are counted, so that a great many dropped at once fill no screen. */
export const problemsText = (problems: AttachmentsRead['problems']): string => {
  const { told, more } = toldProblems(problems)
  return [...told.map((p) => ui('{0}：{1}', p.name, PROBLEMS[p.reason])), ...(more > 0 ? [ui('另外还有 {0} 个文件也没有添加', more)] : [])].join('\n')
}

const MB = 1024 * 1024

/** What becomes of a file whose content does not go with the message, in a few words. */
const toldOf = (file: FileAttachment): string => (file.path ? ui('内容不发送，只告诉模型文件的位置') : ui('内容不发送，应用也不知道文件在哪里，模型读不到它'))

/** The files too large for their content to go with a message, one line for each: how large, past which limit, and what goes instead. */
export const largeText = (files: readonly FileAttachment[]): string =>
  files
    .map((file) => {
      const limit =
        file.tooLarge === 'image'
          ? ui('超过 {0} MB', MAX_IMAGE_FILE_BYTES / MB)
          : file.tooLarge === 'pdf'
            ? ui('超过 {0} MB', MAX_PDF_BYTES / MB)
            : file.size > MAX_TEXT_FILE_BYTES
              ? ui('超过 {0} MB', MAX_TEXT_FILE_BYTES / MB)
              : ui('超过 {0} 万个字符', MAX_TEXT_CHARS / 10_000)
      return ui('{0}（{1}）{2}，{3}', file.name, sizeText(file.size), limit, toldOf(file))
    })
    .join('\n')

/** What a PDF's chip says when pointed at: how large it is, its pages where known, and which models read it as it is. */
const pdfTip = (file: PdfAttachment): string =>
  ui('{0} · {1}{2} · Claude、Gemini、GPT 的官方接口直接读，其他模型只收到文件的位置', file.name, sizeText(file.size), file.pages ? ui(' · {0} 页', file.pages) : '')

/**
 * Whether a file of a message can be pressed to look at it or open it (`onOpen` of AttachmentRow):
 * a picture or a text file, which the page shows itself, and a file or PDF whose place is known.
 * One whose place the app does not know cannot be opened from here.
 */
export const opensFromMessage = (file: Attachment): boolean => (file.kind === 'image' ? !unreadPicture(file) : file.kind === 'text' || file.path !== '')

/**
 * Whether a picture of a sent message came without its bytes: its file beside the conversation could
 * not be read as the conversation was opened (held by another program, or gone; main/session-files.ts).
 * It is shown by its name with a word of why, not left out (D15).
 */
const unreadPicture = (file: Attachment): boolean => file.kind === 'image' && file.data === ''

/**
 * The files of a message in a row: a picture as itself, small; any other file by its name, which
 * for a PDF, and for a file whose content does not go, says what becomes of it when pointed at.
 * With `onRemove` each has a way to take it off again, as in the message box before it is sent.
 * With `placeOnly`, in the message box, a file of which only where it is reaches the model with the
 * message as things stand (`onlyPlaceReaches` in shared/attachments.ts) wears the triangle and the
 * yellow of a warning, so that this is seen before sending, after the notice has gone; its tip says why.
 * With `onOpen`, in a message that was sent, a press on a file (`opensFromMessage`) looks at it or opens it.
 */
export function AttachmentRow({
  files,
  onRemove,
  sent,
  placeOnly,
  onOpen
}: {
  files: readonly Attachment[]
  onRemove?: (index: number) => void
  sent?: boolean
  placeOnly?: (file: Attachment) => boolean
  onOpen?: (file: Attachment) => void
}) {
  if (files.length === 0) return null
  return (
    <div className={`attach-row${sent ? ' attach-row-sent' : ''}`}>
      {files.map((file, index) => {
        const place = file.kind !== 'image' && placeOnly?.(file) === true
        const unread = unreadPicture(file)
        const opens = onOpen !== undefined && opensFromMessage(file)
        const open = (): void => onOpen?.(file)
        return (
          <span
            key={index}
            // A PDF, a file whose place is told and a picture that could not be read look like a text file: a name to read, not a picture to look at.
            className={`attach attach-${unread ? 'text attach-unread' : file.kind === 'file' || file.kind === 'pdf' ? `text attach-${file.kind}` : file.kind}${place ? ' attach-place' : ''}${opens ? ' attach-opens' : ''}`}
            data-tip={
              unread
                ? ui('这张图片没有读到：文件可能正被别的程序占用，也可能已经不在了。对话里还记着它，下次打开这个对话时会再读一次。')
                : file.kind === 'file'
                  ? `${file.name} · ${sizeText(file.size)} · ${file.tooLarge ? ui('文件过大，') : ''}${toldOf(file)}`
                  : file.kind === 'pdf'
                    ? pdfTip(file)
                    : file.name
            }
            {...(opens
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': ui('打开 {0}', file.name),
                  onClick: open,
                  onKeyDown: (e: KeyboardEvent<HTMLSpanElement>) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    open()
                  }
                }
              : {})}
          >
            {file.kind === 'image' && !unread ? (
              <img src={imageSrc(file)} alt={file.name} draggable={false} />
            ) : (
              <>
                {place || unread ? <WarningIcon /> : <FileIcon />}
                <span className="attach-name">{unread ? ui('{0}（没读到）', file.name) : file.name}</span>
              </>
            )}
            {onRemove && (
              <button type="button" className="attach-remove" onClick={() => onRemove(index)} aria-label={ui('移除 {0}', file.name)} data-tip={ui('移除')}>
                ×
              </button>
            )}
          </span>
        )
      })}
    </div>
  )
}
