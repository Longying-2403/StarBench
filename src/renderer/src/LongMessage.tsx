// A message of the person's that runs long, folded to its first lines, with a button that opens it
// whole and folds it again. Only the drawing changes: what was sent, and what is kept, stays as it was.

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { ui } from '../../shared/ui-text.ts'

/**
 * A message is folded when its text is taller than this many lines, and then shows its first 8
 * (`.msg-user-text.folded` in styles.css): a message only a little longer is not worth a button.
 * One that is folded stays so until it is a line shorter than that. Folding can take away the
 * scrollbar of the conversation, which gives the lines more room, and one line less: without
 * that line between, it would fold and open again with each frame.
 */
const FOLD_OVER = 12

export function LongMessage({ text }: { text: string }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  // Whether the text is long, and which text that was found of: another text in its place starts anew.
  const [found, setFound] = useState<{ text: string; long: boolean } | null>(null)
  const long = found?.text === text && found.long
  // The text it was opened for: another text drawn in its place starts folded again.
  const [openFor, setOpenFor] = useState<string | null>(null)
  const open = long && openFor === text

  // Measured before it is shown, so that a long message never shows whole for a moment, and again
  // when the width changes, since the lines wrap anew. scrollHeight is the height of the whole text,
  // folded or not.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = (): void => {
      const line = parseFloat(getComputedStyle(el).lineHeight)
      if (!(line > 0)) return
      setFound((was) => {
        const same = was?.text === text
        const long = el.scrollHeight > (same && was.long ? FOLD_OVER - 1 : FOLD_OVER) * line + 1
        return same && was.long === long ? was : { text, long }
      })
    }
    measure()
    // Folding changes the box's own height: measuring in the next frame keeps the observer out of a loop.
    let frame = 0
    const watch = new ResizeObserver(() => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    })
    watch.observe(el)
    return () => {
      watch.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [text])

  const toggle = (): void => {
    if (!open) {
      setOpenFor(text)
      return
    }
    setOpenFor(null)
    // A message read to its end and folded there would leave its top above the view: it comes back into view.
    requestAnimationFrame(() => box.current?.closest('.msg')?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <>
      <div ref={box} id={id} className={long && !open ? 'msg-user-text folded' : 'msg-user-text'}>
        {text}
      </div>
      {long && (
        <button type="button" className="status-link msg-fold" aria-expanded={open} aria-controls={id} onClick={toggle}>
          {open ? ui('收起全文') : ui('展开全文')}
        </button>
      )}
    </>
  )
}
