import { Fragment } from 'react'
import { revealHidden } from '../../shared/hidden-chars.ts'
import { ui } from '../../shared/ui-text.ts'

/** How a character that would not show is marked: its code point in a red frame. */
const HIDDEN_MARK = { color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: 3, padding: '0 2px', margin: '0 1px', fontSize: '0.85em', whiteSpace: 'nowrap' } as const

/**
 * Text as it will be used, with every character that would not show marked where it is: a mark
 * that turns the direction of the text around can make a command, or the place a link leads to,
 * read as something it is not.
 */
export function Shown({ text }: { text: string }) {
  return (
    <>
      {revealHidden(text).map((piece, i) =>
        typeof piece === 'string' ? (
          <Fragment key={i}>{piece}</Fragment>
        ) : (
          <span key={i} data-tip={ui('看不见的字符')} style={HIDDEN_MARK}>
            {piece.hidden}
          </span>
        )
      )}
    </>
  )
}
