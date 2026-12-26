// Where an address ends that an answer writes out with nothing around it: "见 https://example.com/1。"
// The Markdown reader makes a link of it up to the next space, less the English signs at its end.
// But Chinese puts no space there. The full stop, the closing bracket and the words behind an
// address went into the link, and it led to a page that is not there.
import type { MarkdownNode } from './github.ts'

/** The letters of scripts that put no space between an address and the words that follow it. */
const LETTER = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}ー〆`

/**
 * The signs of these scripts, with their small and upright shapes and the wide ones of the English
 * signs: an address ends before any of them. The point inside a name is not among them ("/wiki/列奥纳多·达·芬奇").
 */
const SIGN = '—―‘“”‥…、。〃〈-】〔-〟︐-︙︰-﹫！-／：-＠［-｀｛-､'

/**
 * An address, from the start of a text to where it ends. Letters of these scripts belong to it
 * - where a part of it begins with them ("/wiki/台北", "/@台北", "www.台北.tw") or has some already,
 * - where it goes on behind them ("/item/C语言/105958", "/1安装.md"),
 * - in the name of an article and in words to search for ("/wiki/C语言", "?q=C语言", "/search/AI绘画"). Wikipedia
 *   and its sisters have the names of theirs behind the kind of Chinese, too ("zh.wikipedia.org/zh-tw/3C產品").
 * Behind anything else they are the words that follow: "https://example.com/docs查看". The closing
 * quote is an apostrophe where a Latin letter follows it: "/wiki/L’Équipe".
 */
const ADDRESS = new RegExp(
  String.raw`^(?:https?://|www\.)(?:` +
    [
      `[^\\s${LETTER}${SIGN}’]+`,
      String.raw`’(?=\p{Script=Latin})`,
      String.raw`(?<=[/?#=&@_+-]\(?|^(?:https?://)?[^/?#]*\.|[${LETTER}][^/?#=&]*)[${LETTER}]+`,
      String.raw`[${LETTER}]+(?=[./?#=&_+-]+[a-z\d%])`,
      String.raw`(?<=(?:/(?:wiki|item|search)|\.wik[a-z]+\.org/zh(?:-[a-z]+)?)/[^/?#%]*|[?&](?:q|query|search|search_query|wd|word|kw|keywords?|title)=[^&#%]*)[${LETTER}]+`
    ].join('|') +
    ')*',
  'iu'
)

/** What the reader takes off the end of an address before a space, and an opening bracket with nothing behind it. */
const LAST_SIGN = /(?:&[a-z]+;|[!"'()*,.:;<?[\]_~])$/i

/** A sign that is no English one, a dash, an arrow, a picture or one that cannot be seen: in front of words that follow at once, it stands between the address and them ("/docs–官方文档"). */
const BETWEEN = /^(?![\x00-\x7F])[\p{P}\p{S}\p{Cf}\uFE0F]$/u
const WORDS = new RegExp(`^[${LETTER}]`, 'u')

/** No more of a text than this is looked through for the end of an address: a longer one is left to the reader. */
const MOST = 2048

/** The address `text` begins with, up to the first letter or sign that is not part of it. English signs may still stand at its end. */
const addressIn = (text: string): string => ADDRESS.exec(text)?.[0] ?? ''

/** How much of `text`, which has no space in it, is the address it begins with: all of it where that ends as the reader says, 0 where there is none. */
export function addressLength(text: string, address = addressIn(text)): number {
  if (address.length === text.length) return text.length
  // A closing bracket is its own where it was opened in it.
  let loose = address.split(')').length - address.split('(').length
  const words = WORDS.test(text.slice(address.length, address.length + 2))
  for (;;) {
    const end = [...address.slice(-2)].at(-1)!
    const last = LAST_SIGN.exec(address.slice(-40))?.[0] ?? (words && BETWEEN.test(end) ? end : undefined)
    if (!last || (last === ')' && loose <= 0)) break
    if (last === ')') loose--
    if (last === '(') loose++
    address = address.slice(0, -last.length)
  }
  return /^(?:https?:\/\/|www\.)./i.test(address) ? address.length : 0
}

// What the Markdown reader (micromark) hands to a finder, a part of it that finds something in a
// text: only what is used here. It goes over the text sign by sign (`code`), and each step says
// what the next sign goes to.
type Step = (code: number | null) => Step | undefined
interface Effects {
  enter(token: string): unknown
  exit(token: string): unknown
  consume(code: number | null): undefined
  check(finders: Finder[], then: Step, otherwise: Step): Step
}
interface Place {
  offset: number
  _bufferIndex: number
}
interface Reading {
  parser: { constructs: { text: Record<number, Finder[]> } }
  now(): Place
  sliceSerialize(part: { start: Place; end: Place }): string
}
interface Finder {
  partial?: boolean
  previous?(code: number | null): boolean
  tokenize(this: Reading, effects: Effects, ok: Step, nok: Step): Step
}

/** One of the reader's own finders, asked whether what it finds here is longer than `length`, and stopped as soon as it is. */
const asked = (finder: Finder, length: number): Finder => ({
  partial: true,
  tokenize(effects, ok, nok) {
    const end = this.now().offset + length
    let over = false
    // It finds nothing here, or something that ends sooner: that is its own to take.
    const last: Step = (code) => {
      over = true
      return nok(code)
    }
    const walk = (step: Step): Step => (code) => {
      if (this.now().offset > end) return ok(code)
      const next = step(code)
      return over || !next ? next : walk(next)
    }
    return walk(finder.tokenize.call(this, effects, last, last))
  }
})

/**
 * Finds the addresses that the reader's own finders would have go on into the words behind them. It
 * is asked before them, and leaves them every other one. A link is never longer than theirs, and
 * none begins where theirs may not: inside of another one, or behind an English letter. What stands
 * behind the address is read on as Markdown, a bold word or another address, as it would be behind
 * a space.
 */
const SOONER: Finder = {
  // No reason of its own to stop at a letter: those of the reader's finders are enough.
  previous: () => false,
  tokenize(effects, ok, nok) {
    const here = this.now()
    const ahead = this.sliceSerialize({ start: here, end: { ...here, _bufferIndex: here._bufferIndex + MOST } })
    // "www.name@example.com" is no page: the reader finds the mail address.
    if (!/^(?:https?:\/\/|www\.(?![\w.+-]*@))/i.test(ahead)) return nok
    const text = ahead.split(/\s/, 1)[0]
    let left = 0
    const kind = /^w/i.test(text) ? 'literalAutolinkWww' : 'literalAutolinkHttp'
    const take: Step = (code) => {
      if (left-- > 0) {
        effects.consume(code)
        return take
      }
      effects.exit(kind)
      effects.exit('literalAutolink')
      return ok(code)
    }
    const link: Step = (code) => {
      effects.enter('literalAutolink')
      effects.enter(kind)
      return take(code)
    }
    const others = this.parser.constructs.text[text.charCodeAt(0)].filter((finder) => finder !== SOONER)
    const longer: Step = (code) => {
      const address = addressIn(text)
      left = addressLength(text, address)
      return !left || left === text.length ? nok(code) : effects.check(others.map((finder) => asked(finder, address.length)), link, nok)(code)
    }
    // Whether one of them begins here at all is asked first: that is told at once, and to find where an address ends takes a while.
    return effects.check(others.map((finder) => asked(finder, 0)), longer, nok)
  }
}

/**
 * The reader looks for addresses a second time, in the texts of the finished tree: "（www.example.com）"
 * is one it only finds there. Each ends at the end of its text at the latest, so the texts are
 * taken apart where one ends.
 */
function partTexts(node: MarkdownNode): void {
  if (!node.children || node.type === 'link' || node.type === 'linkReference') return
  node.children = node.children.flatMap((child) => {
    const text = child.type === 'text' ? (child.value ?? '') : ''
    if (!text) partTexts(child)
    const ends: number[] = []
    // Only where it would find one: not right behind a letter, and one with a point in its site.
    const addresses = new RegExp(String.raw`(?<=^|[\s\p{P}\p{S}])(?:https?://[\w-]*\.|www\.)[^\t\n\r ]{1,${MOST}}`, 'giu')
    for (let found = addresses.exec(text); found; found = addresses.exec(text)) {
      const length = addressLength(found[0])
      addresses.lastIndex = found.index + (length || 4)
      if (length && length < found[0].length) ends.push(addresses.lastIndex)
    }
    return ends.length ? [0, ...ends].map((from, i): MarkdownNode => ({ type: 'text', value: text.slice(from, ends[i]) })) : [child]
  })
}

/** For the Markdown reader, after `remarkGfm`: its finders are asked after this one. */
export function remarkAddressEnds(this: unknown): void {
  const data = (this as { data(): { micromarkExtensions?: unknown[]; fromMarkdownExtensions?: unknown[] } }).data()
  const text = Object.fromEntries([...'HWhw'].map((letter) => [letter.charCodeAt(0), SOONER]))
  data.micromarkExtensions = [...(data.micromarkExtensions ?? []), { text }]
  data.fromMarkdownExtensions = [{ transforms: [partTexts] }, ...(data.fromMarkdownExtensions ?? [])]
}
