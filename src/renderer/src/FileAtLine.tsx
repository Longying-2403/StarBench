// A text file that a link in an answer names at a line of it ("src/main/index.ts:42"), looked at in
// the window at that line (D11): its words with the number of each line beside them, and the line
// that was meant marked in the middle. The main process read the file from where the link was
// checked to lead (workspace-files.ts, `openNamed`); nothing is run, and the line is handed to no
// program outside the app. Characters that would not show are marked as in an answer. Escape, the
// × or a press beside it closes it.

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { hiddenInAnswer } from '../../shared/hidden-chars.ts'
import { ui } from '../../shared/ui-text.ts'

/** The text with each character that would not show in a frame of its own, the character kept (`.hidden-char` in styles.css). */
export function marked(text: string): ReactNode[] {
  const out: ReactNode[] = []
  let from = 0
  for (const { at, char, label } of hiddenInAnswer(text)) {
    if (at > from) out.push(<Fragment key={from}>{text.slice(from, at)}</Fragment>)
    out.push(
      <span key={`h${at}`} className="hidden-char" data-hidden={label} data-tip={ui('看不见的字符')}>
        {char}
      </span>
    )
    from = at + char.length
  }
  if (from < text.length) out.push(<Fragment key={from}>{text.slice(from)}</Fragment>)
  return out
}

export function FileAtLine({ name, text, line, onClose }: { name: string; text: string; line: number; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const numbersRef = useRef<HTMLPreElement>(null)
  // Lines as the tools count them (read-file.ts): a line end closes a line, CR LF and CR alike.
  const lines = useMemo(() => text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n'), [text])
  const there = line <= lines.length
  const [mark, setMark] = useState<{ top: number; height: number } | null>(null)

  useEffect(() => {
    // The keyboard goes back to the link that was pressed once this is closed.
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

  useLayoutEffect(() => {
    const body = bodyRef.current
    const numbers = numbersRef.current
    if (!body || !numbers) return
    // Every line is one line high, as no line is broken: the numbers tell how high that is.
    const top = Number.parseFloat(getComputedStyle(numbers).paddingTop) || 0
    const height = (numbers.scrollHeight - top - (Number.parseFloat(getComputedStyle(numbers).paddingBottom) || 0)) / lines.length
    const at = top + (Math.min(line, lines.length) - 1) * height
    setMark(there ? { top: at, height } : null)
    body.scrollTop = Math.max(0, at - body.clientHeight / 2 + height / 2)
  }, [line, lines, there])

  return (
    <div className="overlay viewer-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer" role="dialog" aria-modal="true" aria-label={name}>
        <div className="viewer-head">
          <span className="viewer-name">{name}</span>
          <span className="viewer-line">{there ? ui('链接指向第 {0} 行', line) : ui('这个文件只有 {0} 行，没有第 {1} 行', lines.length, line)}</span>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label={ui('关闭')}>
            ×
          </button>
        </div>
        <div ref={bodyRef} className="viewer-file">
          <pre ref={numbersRef} className="viewer-numbers" aria-hidden="true">
            {lines.map((_, i) => i + 1).join('\n')}
          </pre>
          <pre className="viewer-code">
            {mark && <span className="viewer-mark" style={{ top: mark.top, height: mark.height }} />}
            {marked(lines.join('\n'))}
          </pre>
        </div>
      </div>
    </div>
  )
}
