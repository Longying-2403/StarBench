// How the text of the app looks: how large the conversation is written, and in which fonts
// (设置 → 外观). What is not chosen is as the app comes, and the stylesheet says that.

/** The sizes the conversation can be written in, in CSS pixels. 14 is how the app comes. */
export const TEXT_SIZES = [12, 13, 14, 15, 16, 18, 20] as const
export type TextSize = (typeof TEXT_SIZES)[number]
export const DEFAULT_TEXT_SIZE = 14 satisfies TextSize
export const isTextSize = (value: unknown): value is TextSize => (TEXT_SIZES as readonly unknown[]).includes(value)

/** The longest name of a font that is kept. The names fonts go by are much shorter. */
export const FONT_NAME_MAX = 80

/**
 * Whether `value` can be the name of a font: letters and digits of any script, spaces, and the
 * few marks font names use (`Noto Sans CJK SC`, `Source Han Sans (TW)`, `M+ 1p`). Nothing that
 * could end the quotes the name is put in, or say more than a name, in the stylesheet: no quote,
 * backslash, semicolon, brace or angle bracket, and no control character.
 */
export function isFontName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= FONT_NAME_MAX &&
    value === value.trim() &&
    /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._&+()'-]*$/u.test(value)
  )
}

/**
 * Fonts whose letters are signs and pictures (Wingdings and the like), in lower case. Picked for
 * the app, every word of it would be drawn as signs, the way back to the default among them. Makers
 * of drivers and printers bring fonts of their own of this kind, so no list holds all of them: the
 * choices themselves are written in the app's own font (styles.css), whatever was chosen.
 */
const SIGN_FONTS: ReadonlySet<string> = new Set([
  'symbol',
  'wingdings',
  'wingdings 2',
  'wingdings 3',
  'webdings',
  'marlett',
  'mt extra',
  'bookshelf symbol 7',
  'ms reference specialty',
  'ms outlook',
  'segoe mdl2 assets',
  'segoe fluent icons',
  'hololens mdl2 assets',
  'zapf dingbats',
  'itc zapf dingbats',
  'dingbats',
  'amdtsymbols'
])

/**
 * Whether `value` is a font that can be chosen: the name of a font (`isFontName`), and not of one
 * of signs, nor of a cut of one (`Wingdings Light`, `MS Outlook Regular`). Never offered, never kept.
 */
export function isFontChoice(value: unknown): value is string {
  if (!isFontName(value)) return false
  const name = value.toLowerCase()
  return ![...SIGN_FONTS].some((signs) => name === signs || name.startsWith(`${signs} `))
}

/**
 * The look of the text as the page has it. `font` and `codeFont` are font names, or '' for the
 * fonts the app comes with (the stylesheet's `--ui-font` and `--mono`).
 */
export interface TextLook {
  /** How large the conversation is written: the messages, the answers, the code in them, and the message box. */
  size: TextSize
  /** The font of the whole app. */
  font: string
  /** The font of code, commands and paths. */
  codeFont: string
}

export const DEFAULT_TEXT_LOOK: TextLook = { size: DEFAULT_TEXT_SIZE, font: '', codeFont: '' }

/** A change the page asks for: what it names changes, and the rest stays. */
export type TextLookChange = Partial<TextLook>

/**
 * A font as the stylesheet is given it: the chosen one first, in quotes, and the fonts the app
 * comes with behind it, for the characters it has none of (a Latin font has no Chinese).
 */
export function fontStack(name: string, fallback: string): string {
  return isFontChoice(name) && name ? `"${name}", ${fallback}` : fallback
}
