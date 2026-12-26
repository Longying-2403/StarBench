// What an answer cites: how the pages a service names are kept, and where in the answer their
// numbers stand once it has been read as Markdown. The answer is drawn with the reader the app
// draws it with; a number is drawn as {1} here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CITED_ELEMENT, MAX_CITED_MARKS, MAX_CITED_PAGES, citedOf, citedPage, citedPlace, citedTitle, citing, markCited } from '../src/shared/cited.ts'
import type { Cited } from '../src/shared/cited.ts'
import type { MarkdownNode } from '../src/shared/github.ts'
import { isWhole } from '../src/shared/well-formed.ts'

const PAGES = [{ url: 'https://a.example/', title: 'A' }, { url: 'https://b.example/', title: 'B' }, { url: 'https://c.example/', title: 'C' }]
const char = (code: number): string => String.fromCodePoint(code)

function draw(text: string, cited?: Cited): string {
  const numbers = () => (tree: MarkdownNode, file: unknown): void => {
    if (cited) markCited(tree, String(file), cited)
  }
  const components = { [CITED_ELEMENT]: (props: { 'data-page'?: unknown; node?: unknown }) => `{${Number(props['data-page']) + 1}}` }
  return renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkGfm, numbers], components }, text))
}

/** The answer `written`, in which `{1}` stands at the end of the words that rest on page 1, as the page draws it. */
function drawn(written: string): string {
  const marks: Cited['marks'] = []
  let text = ''
  for (const piece of written.split(/(\{\d\})/)) {
    const number = /^\{(\d)\}$/.exec(piece)?.[1]
    if (number) marks.push({ at: text.length, page: Number(number) - 1 })
    else text += piece
  }
  return draw(text, { pages: PAGES, marks })
}

test('the title of a page is one line of what can be seen, and not too long', () => {
  assert.equal(citedTitle('  Weather\n in\t Taipei '), 'Weather in Taipei')
  // Marks that turn the direction around, that have no width, or that carry a text nobody sees.
  assert.equal(citedTitle(`pay${char(0x202e)}lap${char(0x200b)}yap${char(0x2066)}!${char(0xe0041)}${char(0)}`), 'paylapyap!')
  assert.equal(citedTitle(`a${char(0x2028)}b${char(0x2029)}c${char(0x85)}`), 'a b c')
  assert.equal(citedTitle('天气 ☀️ 台北'), '天气 ☀️ 台北')
  for (const none of [undefined, null, 7, {}, '', ' \n ', char(0x200b), char(0x3164)]) assert.equal(citedTitle(none), undefined)
  const long = citedTitle('长'.repeat(500)) ?? ''
  assert.equal(long, `${'长'.repeat(159)}…`)
  // Cut between characters, never through one.
  const pairs = citedTitle(`x${'𠮷'.repeat(200)}`) ?? ''
  assert.ok(pairs.endsWith('…') && pairs.length <= 160 && isWhole(pairs))
})

test('a page is kept with its address only where that leads to the web', () => {
  assert.deepEqual(citedPage('https://news.example/a?b=1#c', 'News'), { url: 'https://news.example/a?b=1#c', title: 'News' })
  assert.deepEqual(citedPage(' http://news.example ', ''), { url: 'http://news.example/' })
  for (const url of ['javascript:alert(1)', 'file:///C:/x', 'data:text/html,x', 'mailto:a@b.example', '\\\\server\\share', 'C:\\x', 'a.html', 'https://', '', 7, null, undefined, {}]) {
    assert.deepEqual(citedPage(url, 'T'), { title: 'T' }, String(url))
    assert.equal(citedPage(url, undefined), null, String(url))
  }
  // A site in other letters keeps the spelling of its address, where a look-alike shows.
  assert.equal(citedPage('https://аррӏе.example/', 'T')?.url, 'https://xn--80ak6aa92e.example/')
})

test('a source leads somewhere only where its address shows which site that is', () => {
  assert.equal(citedPlace({ url: 'https://news.example:8080/a', title: 'A' })?.host, 'news.example:8080')
  for (const url of ['https://github.com@elsewhere.example/', 'https://a:b@elsewhere.example/x', 'http://github.com%2Fx@elsewhere.example']) {
    // It is kept, and so it is listed. What it is not is a link.
    const page = citedPage(url, 'T') ?? {}
    assert.ok(page.url?.includes('@elsewhere.example/') && page.title === 'T', url)
    assert.equal(citedPlace(page), null, url)
  }
  // An @ further on is part of the page's own address.
  assert.equal(citedPlace({ url: 'https://social.example/@name' })?.host, 'social.example')
  for (const url of [undefined, '', 'javascript:alert(1)', 'C:\\x', 'x']) assert.equal(citedPlace({ url, title: 'T' }), null, String(url))
})

test('what the file of a conversation says of sources is shown only where it is as the app wrote it', () => {
  const text = 'One. Two.'
  const good = { pages: PAGES.slice(0, 2), marks: [{ at: 4, page: 0 }, { at: 9, page: 1 }] }
  assert.deepEqual(citedOf(good, text), good)
  assert.deepEqual(citedOf(JSON.parse(JSON.stringify(good)), text), good)
  const [page] = good.pages, [mark] = good.marks
  const broken: unknown[] = [
    undefined, null, 0, 'x', [], {}, { pages: [] }, { marks: [] }, { pages: [page], marks: [] }, { pages: [], marks: [mark] }, { pages: {}, marks: [mark] }, { pages: [page], marks: 'x' },
    { pages: [null], marks: [mark] }, { pages: ['https://a.example/'], marks: [mark] }, { pages: [{}], marks: [mark] }, { pages: [{ url: 7, title: {} }], marks: [mark] }, { pages: [{ url: 'javascript:alert(1)' }], marks: [mark] },
    { pages: Array(MAX_CITED_PAGES + 1).fill(page), marks: [mark] }, { pages: [page], marks: Array(MAX_CITED_MARKS + 1).fill(mark) },
    ...[null, 4, {}, { at: 4 }, { page: 0 }, { at: 0, page: 0 }, { at: -1, page: 0 }, { at: 1.5, page: 0 }, { at: '4', page: 0 }, { at: 10, page: 0 }, { at: NaN, page: 0 }, { at: 4, page: 1 }, { at: 4, page: -1 }, { at: 4, page: '0' }, { at: 4, page: 'length' }].map((one) => ({ pages: [page], marks: [one] }))
  ]
  for (const value of broken) assert.equal(citedOf(value, text), undefined, JSON.stringify(value))
  // One that is wrong takes the others with it: the numbers of the rest could no longer be trusted.
  assert.equal(citedOf({ pages: good.pages, marks: [...good.marks, { at: 99, page: 0 }] }, text), undefined)
  // A title or an address that was changed is read as strictly as one that comes from a service.
  const changed = { pages: [{ url: ' https://a.example ', title: `A${char(0x202e)}\n${'长'.repeat(500)}`, more: 1 }, { url: 'file:///C:/x', title: 'B' }], marks: good.marks }
  const read = citedOf(changed, text)
  assert.deepEqual(read?.pages[1], { title: 'B' })
  assert.equal(read?.pages[0].url, 'https://a.example/')
  assert.ok(read?.pages[0].title?.startsWith('A 长') && read.pages[0].title.length === 160)
})

test('each page has one number, by the order in which the answer first names it', () => {
  const [a, b, c] = PAGES
  let text = 'One.'
  let cited = citing(undefined, text, 0, [b])
  text += ' Two. \n'
  cited = citing(cited, text, 4, [a, b, a])
  text += 'Three'
  cited = citing(cited, text, 11, [c, a])
  assert.deepEqual(cited, {
    pages: [b, a, c],
    // Behind the last word of each piece, not behind the space after it.
    marks: [{ at: 4, page: 0 }, { at: 9, page: 1 }, { at: 9, page: 0 }, { at: 16, page: 2 }, { at: 16, page: 1 }]
  })
  // Nothing named, or nothing written that a number could stand by: it stays the same, the object too.
  assert.equal(citing(cited, `${text} four`, 16, []), cited)
  assert.equal(citing(cited, `${text} \n `, 16, [a]), cited)
  assert.equal(citing(undefined, 'x', 0, []), undefined)
  // Pages without an address are told apart by their titles, and from those that have one.
  assert.deepEqual(citing(undefined, 'x', 0, [{ title: 'A' }, { title: 'A' }, { title: 'B' }, a])?.pages, [{ title: 'A' }, { title: 'B' }, a])
})

test('an answer has no more numbers than can be read, and what is past that stays without one', () => {
  const pages = Array.from({ length: MAX_CITED_PAGES + 10 }, (_, i) => ({ url: `https://site${i}.example/` }))
  const first = citing(undefined, 'x', 0, pages)
  assert.equal(first?.pages.length, MAX_CITED_PAGES)
  assert.equal(first?.marks.length, MAX_CITED_PAGES)
  // A page that has a number keeps it after the last of them was given out.
  assert.deepEqual(citing(first, 'x y', 1, [pages[MAX_CITED_PAGES + 5], pages[3]])?.marks.slice(MAX_CITED_PAGES), [{ at: 3, page: 3 }])
  let many: Cited | undefined
  for (let i = 1; i <= MAX_CITED_MARKS + 100; i++) many = citing(many, 'x'.repeat(i), i - 1, [pages[0]])
  assert.equal(many?.marks.length, MAX_CITED_MARKS)
  assert.equal(many?.pages.length, 1)
})

test('a number stands behind the words it belongs to: behind the sentence where they end it', () => {
  const cases: [written: string, page: string][] = [
    ['A rose{1}. B fell{2}{3}', '<p>A rose.{1} B fell{2}{3}</p>'],
    ['A rose{1}, then fell{2}!', '<p>A rose{1}, then fell!{2}</p>'],
    ['气温升到 30 度{1}。明天有雨{2}，后天晴{1}。', '<p>气温升到 30 度。{1}明天有雨{2}，后天晴。{1}</p>'],
    ['他说：“会下雨{1}。”然后走了', '<p>他说：“会下雨。”{1}然后走了</p>'],
    ['（会下雨{1}）。然后', '<p>（会下雨）。{1}然后</p>'],
    // A point inside a number or an address ends no sentence.
    ['v3{1}.5 and a{2}.example', '<p>v3{1}.5 and a{2}.example</p>'],
    // Two places that become one: each page once, in the order they were named.
    ['A rose{2}.{1}{2} B', '<p>A rose.{2}{1} B</p>']
  ]
  for (const [written, page] of cases) assert.equal(drawn(written), page, written)
})

test('a number says what its distance to the words around it goes by', () => {
  const told = (text: string, at: number): string => {
    const cited: Cited = { pages: PAGES, marks: [{ at, page: 0 }, { at, page: 1 }] }
    const number = (props: object): string => `{${['data-near', 'data-apart'].filter((name) => name in props).map((name) => name.slice(5)).join(' ')}}`
    return renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [() => (tree: MarkdownNode, file: unknown) => markCited(tree, String(file), cited)], components: { [CITED_ELEMENT]: number } }, text))
  }
  // Behind a sign that is half empty, and before words that follow at once.
  assert.equal(told('天晴。好', 2), '<p>天晴。{near}{apart}好</p>')
  assert.equal(told('天晴。', 2), '<p>天晴。{near}{}</p>')
  // A sign, a space, or the end of bold words with a sign behind them: no gap is needed.
  assert.equal(told('天晴，好', 2), '<p>天晴{}{}，好</p>')
  assert.equal(told('Fine. So', 4), '<p>Fine.{}{} So</p>')
  assert.equal(told('**天晴**，好', 4), '<p><strong>天晴{}{}</strong>，好</p>')
  assert.equal(told('**天晴**好', 4), '<p><strong>天晴{}{apart}</strong>好</p>')
})

test('a number breaks nothing of the Markdown it stands in', () => {
  const cases: [written: string, page: string][] = [
    ['It is **very hot{1}** now', '<p>It is <strong>very hot{1}</strong> now</p>'],
    ['It is **very hot**{1} now', '<p>It is <strong>very hot</strong>{1} now</p>'],
    ['It is **very hot{1}**. Now', '<p>It is <strong>very hot</strong>.{1} Now</p>'],
    ['It is **very** hot{1}.**Now**', '<p>It is <strong>very</strong> hot.{1}<strong>Now</strong></p>'],
    ['~~old{1}~~ new', '<p><del>old{1}</del> new</p>'],
    // In a link, or in code, a number would be part of what is pressed or copied.
    ['See [the pa{1}ge](https://x.example) now', '<p>See <a href="https://x.example">the page</a>{1} now</p>'],
    ['See https://x.example/a{1} now', '<p>See <a href="https://x.example/a">https://x.example/a</a>{1} now</p>'],
    ['Run `npm te{1}st` now', '<p>Run <code>npm test</code>{1} now</p>'],
    ['```\ncode{1}\n```\n\nend', '<pre><code>code\n</code></pre>\n<p>{1}</p>\n<p>end</p>'],
    ['# Title{1}\n\ntext', '<h1>Title{1}</h1>\n<p>text</p>'],
    ['- one{1}\n- two{2}', '<ul>\n<li>one{1}</li>\n<li>two{2}</li>\n</ul>'],
    ['1. one\n\n   more{1}\n2. two', '<ol>\n<li>\n<p>one</p>\n<p>more{1}</p>\n</li>\n<li>\n<p>two</p>\n</li>\n</ol>'],
    ['> one\n> two{1} three', '<blockquote>\n<p>one\ntwo{1} three</p>\n</blockquote>'],
    ['| a | b |\n| - | - |\n| 1{1} | 2 |{2}\n', '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1{1}</td><td>2{2}</td></tr></tbody></table>'],
    // Words that are written otherwise than they read.
    ['Q&amp;A \\*here{1} &lt;b&gt;{2} end', '<p>Q&amp;A *here{1} &lt;b&gt;{2} end</p>'],
    ['&#128512; ok{1} go', '<p>😀 ok{1} go</p>'],
    ['😀 ok{1} go', '<p>😀 ok{1} go</p>'],
    ['one  \ntwo{1} three', '<p>one<br/>\ntwo{1} three</p>'],
    // The reader finds these addresses only after it has read the text, and says of nothing in it where it stands.
    ['官网：，www.x.example/a 有{1}说明，见{2} me@x.example 处{3}。', '<p>官网：，<a href="http://www.x.example/a">www.x.example/a</a> 有{1}说明，见{2} <a href="mailto:me@x.example">me@x.example</a> 处。{3}</p>']
  ]
  for (const [written, page] of cases) assert.equal(drawn(written), page, written)
})

test('what a model writes into its answer becomes no number', () => {
  const written = 'So it is [1]. <cite data-page="0">x</cite> [2](https://x.example)'
  const cited: Cited = { pages: PAGES, marks: [] }
  assert.equal(draw(written, cited), draw(written))
  assert.ok(!draw(written, cited).includes('{'))
  // A "[1]" that is given an address, as a note is, is a link of the model's own: words, and no number of the app's.
  assert.equal(draw('Rain [1].\n\n[1]: https://x.example "Weather"', cited), '<p>Rain <a href="https://x.example" title="Weather">1</a>.</p>')
  // Nor does a number stand for a page that is not there.
  assert.equal(draw('a b', { pages: PAGES, marks: [{ at: 1, page: 7 }] }), '<p>a b</p>')
})

test('wherever a number is put, the words of the answer stay what they were', () => {
  const text = [
    '# 天气 &amp; 路况', '', '今天 **很热**，见 [气象局](https://w.example/a_b)。官网，www.x.example 也有；`code` 与 ~~旧~~ 新。', '',
    '- 一点 *轻* 的\n- 两点\n  - 三点 https://y.example/z', '', '> 引用\n> 第二行\\*', '', '| 甲 | 乙 |\n| - | - |\n| 1 | 2&copy; |', '', '```js\nlet a = 1\n```', '', '完。[^n]', '', '[^n]: 注'
  ].join('\n')
  const plain = draw(text)
  for (let at = 1; at <= text.length; at++) {
    const page = draw(text, { pages: PAGES, marks: [{ at, page: 0 }] })
    assert.equal(page.split('{1}').length, 2, `one number at ${at}`)
    assert.equal(page.replace('\n<p>{1}</p>', '').replace('{1}', ''), plain, `the words around ${at}`)
  }
  // And it stands right behind the word it was put to, in whatever that is.
  for (const word of ['天气', '路况', '今天', '很热', '官网', '也有', '旧', '新', '一点', '轻', '的', '两点', '三点', '引用', '第二行', '甲', '乙', '完', '注']) {
    const page = draw(text, { pages: PAGES, marks: [{ at: text.indexOf(word) + word.length, page: 0 }] })
    const before = page.slice(0, page.indexOf('{1}')).replace(/<[^>]*>/g, '')
    assert.ok(before.endsWith(word) || before.endsWith(`${word}。`), word)
  }
})
