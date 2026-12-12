// Characters that do not show where text is shown, though they are there when it is used: the
// marks that turn the direction of text around (with them a command can read as something other
// than what it does), the ones without any width, control characters, and the tag characters that
// can carry a whole text nobody sees. Where a person judges a tool call by reading it, they are
// shown as what they are.

/** Format and control characters, line and paragraph separators, and the letters drawn as nothing. Tabs and line ends are text. */
const HIDDEN = /(?![\t\n\r])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}ᅟᅠㅤﾠ]/gu

/** A piece of text as it shows, or one character that would not show, named by its code point (`U+202E`). */
export type Piece = string | { hidden: string }

/** The text cut into what shows and what would not; each character that would not show is a piece of its own. */
export function revealHidden(text: string): Piece[] {
  const pieces: Piece[] = []
  let shownFrom = 0
  for (const match of text.matchAll(HIDDEN)) {
    const at = match.index ?? 0
    if (at > shownFrom) pieces.push(text.slice(shownFrom, at))
    pieces.push({ hidden: `U+${(match[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}` })
    shownFrom = at + match[0].length
  }
  if (shownFrom < text.length) pieces.push(text.slice(shownFrom))
  return pieces
}

/** Whether the text holds a character that would not show. */
export function hasHidden(text: string): boolean {
  return revealHidden(text).some((piece) => typeof piece !== 'string')
}

/** The joiner that ties the pieces of one emoji together (👩‍💻): how emoji are written, so not marked in an answer. */
const EMOJI_JOINER = /(?<=\p{Extended_Pictographic}[\u{FE0E}\u{FE0F}\u{1F3FB}-\u{1F3FF}]*)‍(?=\p{Extended_Pictographic})/uy

/** The code point of a character, as it is shown in its mark: `U+202E`. */
const codePoint = (char: string): string => `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`

/**
 * The characters that would not show in a model's answer (D24), where they are: the same as in a
 * tool call (`revealHidden`), save the joiner within an emoji.
 */
export function hiddenInAnswer(text: string): { at: number; char: string; label: string }[] {
  const found: { at: number; char: string; label: string }[] = []
  for (const match of text.matchAll(HIDDEN)) {
    const at = match.index ?? 0
    if (match[0] === '‍') {
      EMOJI_JOINER.lastIndex = at
      if (EMOJI_JOINER.test(text)) continue
    }
    found.push({ at, char: match[0], label: codePoint(match[0]) })
  }
  return found
}

/** A node of the HTML an answer becomes, as far as `markHiddenInAnswer` looks at it. */
export interface PageNode {
  type: string
  value?: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: PageNode[]
}

/**
 * Marks each character that would not show in the HTML of a model's answer (D24): each goes into a
 * span of its own, which the page draws with the character's code point in front (`.hidden-char`
 * in styles.css), as a tool call shows it. The character itself stays in the text, so that what is
 * copied, by a button or by a selection, is what the answer said; the span keeps a mark that turns
 * the direction of the text around from turning anything after it. `tip` is said when it is pointed at.
 */
export function markHiddenInAnswer(tree: PageNode, tip: string): void {
  const walk = (node: PageNode): void => {
    if (!node.children) return
    const out: PageNode[] = []
    for (const child of node.children) {
      const text = child.type === 'text' ? child.value : undefined
      const marks = text ? hiddenInAnswer(text) : []
      if (!text || marks.length === 0) {
        walk(child)
        out.push(child)
        continue
      }
      let from = 0
      for (const { at, char, label } of marks) {
        if (at > from) out.push({ type: 'text', value: text.slice(from, at) })
        out.push({ type: 'element', tagName: 'span', properties: { className: ['hidden-char'], dataHidden: label, dataTip: tip }, children: [{ type: 'text', value: char }] })
        from = at + char.length
      }
      if (from < text.length) out.push({ type: 'text', value: text.slice(from) })
    }
    node.children = out
  }
  walk(tree)
}
