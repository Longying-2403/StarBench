// A file the person put with a message of theirs, looked at in the window when it is pressed in the
// conversation (AttachmentRow's `onOpen`): a picture as large as the window lets it be, the words of
// a text file as they went with the message. Both are what the message kept; nothing is read from
// the disk for them. Escape, the ×, or a press beside it closes it.

import { useEffect, useRef } from 'react'
import type { ImageAttachment, TextAttachment } from '../../shared/attachments.ts'
import { ui } from '../../shared/ui-text.ts'

export function AttachmentViewer({ file, onClose }: { file: ImageAttachment | TextAttachment; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // The keyboard goes back to what had it, the file that was pressed, once this is closed.
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus({ preventScroll: true })
    }
  }, [onClose])
  return (
    <div className="overlay viewer-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer" role="dialog" aria-modal="true" aria-label={file.name}>
        <div className="viewer-head">
          <span className="viewer-name">{file.name}</span>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label={ui('关闭')}>
            ×
          </button>
        </div>
        {file.kind === 'image' ? <img className="viewer-image" src={`data:${file.type};base64,${file.data}`} alt={file.name} draggable={false} /> : <pre className="viewer-text">{file.text}</pre>}
      </div>
    </div>
  )
}
