// Where an address ends that an answer writes out with nothing around it. The answer is read with
// the reader the app draws it with; a link is drawn as ⟦its words⟧ here, and with the address it
// leads to behind them where that is another one than they say.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import type { Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { addressLength, remarkAddressEnds } from '../src/shared/address-end.ts'
import { CITED_ELEMENT, markCited } from '../src/shared/cited.ts'
import type { Cited } from '../src/shared/cited.ts'
import type { MarkdownNode } from '../src/shared/github.ts'
import { webPlace } from '../src/shared/links.ts'

function draw(text: string, plugins: Options['remarkPlugins'] = [remarkGfm, remarkAddressEnds]): string {
  const a = ({ href, children }: { href?: string; children?: ReactNode }): string => {
    const words = [children].flat().join('')
    // An address that begins with www. is opened with http:// in front of it.
    const said = webPlace(/^www\./i.test(words) ? `http://${words}` : words)?.address
    return `⟦${words}⟧${said === webPlace(href ?? '')?.address && said ? '' : `→${href}`}`
  }
  const components = { a, [CITED_ELEMENT]: (props: { 'data-page'?: unknown }) => `{${Number(props['data-page']) + 1}}` } as Options['components']
  return renderToStaticMarkup(createElement(Markdown, { remarkPlugins: plugins, components }, text)).replace(/^<p>|<\/p>$/g, '').replaceAll('&amp;', '&')
}

/** The whole tree that is read from a text, with the places in it. */
function read(text: string, plugins: Options['remarkPlugins']): string {
  let whole = ''
  const keep = () => (tree: MarkdownNode): void => {
    whole = JSON.stringify(tree)
  }
  renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [...(plugins ?? []), keep] }, text))
  return whole
}

const SIGNS = '，。、；：！？…—～（）《》〈〉【】「」『』〔〕〖〗“”‘’．／＂＇＃＄％＆＊＋－＜＝＞＠［］＼＾＿｀｛｜｝｡｢｣､〃〝〞〟〜―‥︐︑︒︔︕︖︙︰︱︵︶︽︾﹁﹂﹃﹄﹐﹑﹒﹔﹕﹖﹗﹙﹚﹛﹜﹝﹞　'

test('an address ends before a sign of Chinese or Japanese writing', () => {
  for (const sign of SIGNS) {
    assert.equal(draw(`见 https://a.example/1${sign}另外`), `见 ⟦https://a.example/1⟧${sign}另外`)
    assert.equal(draw(`见 https://a.example${sign}`).trimEnd(), `见 ⟦https://a.example⟧${sign}`.trimEnd())
    assert.equal(draw(`www.a.example/1${sign}2`), `⟦www.a.example/1⟧${sign}2`)
    // Behind a sign the reader finds one that begins with www. only in its second look.
    assert.equal(draw(`（www.a.example/1${sign}2`), `（⟦www.a.example/1⟧${sign}2`)
  }
  assert.equal(draw('（来源：示例新闻 https://news.example/4.html）'), '（来源：示例新闻 ⟦https://news.example/4.html⟧）')
  // English signs in front of it belong to the sentence too, but for a bracket that was opened in the address.
  assert.equal(draw('(见 https://a.example/1).）'), '(见 ⟦https://a.example/1⟧).）')
  assert.equal(draw('https://a.example/a_(b)，https://a.example/?a=1&amp;。'), '⟦https://a.example/a_(b)⟧，⟦https://a.example/?a=1⟧&。')
})

test('the words that follow an address at once are not part of it', () => {
  for (const [text, drawn] of [
    ['打开http://localhost:3000查看效果', '打开⟦http://localhost:3000⟧查看效果'],
    ['访问https://a.example即可', '访问⟦https://a.example⟧即可'],
    ['https://a.example/docs中有说明', '⟦https://a.example/docs⟧中有说明'],
    ['https://a.example/a.html查看', '⟦https://a.example/a.html⟧查看'],
    ['https://a.example/?id=4查看', '⟦https://a.example/?id=4⟧查看'],
    ['https://a.example/%E5%8F%B0%E5%8C%97查看', '⟦https://a.example/%E5%8F%B0%E5%8C%97⟧查看'],
    ['https://zh.wikipedia.org/wiki/%E5%8F%B0%E5%8C%97查看', '⟦https://zh.wikipedia.org/wiki/%E5%8F%B0%E5%8C%97⟧查看'],
    ['https://a.example/1(官网)', '⟦https://a.example/1⟧(官网)'],
    ['(https://a.example/1)查看', '(⟦https://a.example/1⟧)查看'],
    ['https://a.example/1.查看', '⟦https://a.example/1⟧.查看'],
    ['https://a.example/docsを参照', '⟦https://a.example/docs⟧を参照'],
    ['https://a.example/docs에서', '⟦https://a.example/docs⟧에서'],
    ['https://a.example/x和https://a.example/y', '⟦https://a.example/x⟧和⟦https://a.example/y⟧'],
    ['https://a.example/zh-cn/docs查看', '⟦https://a.example/zh-cn/docs⟧查看'],
    // What stands between the two is part of neither.
    ['https://a.example/docs–官方文档', '⟦https://a.example/docs⟧–官方文档'],
    ['https://a.example/docs–𠮷野家', '⟦https://a.example/docs⟧–𠮷野家'],
    ['（www.a.example/1·说明', '（⟦www.a.example/1⟧·说明'],
    ['https://a.example/1.→说明', '⟦https://a.example/1⟧.→说明'],
    ['https://a.example/1\u{1F469}\u200D\u{1F4BB}\u2764\uFE0F恭喜', '⟦https://a.example/1⟧\u{1F469}\u200D\u{1F4BB}\u2764\uFE0F恭喜'],
    ['https://a.example/docs/→说明', '⟦https://a.example/docs/⟧→说明'],
    ['https://a.example/docs\u200B查看', '⟦https://a.example/docs⟧\u200B查看'],
    ['https://a.example/a–b说明', '⟦https://a.example/a–b⟧说明']
  ]) assert.equal(draw(text), drawn)
})

test('Chinese letters that belong to an address stay in it', () => {
  for (const address of [
    'https://zh.wikipedia.org/wiki/台北', 'https://zh.wikipedia.org/wiki/三体_(小说)', 'https://zh.wikipedia.org/wiki/列奥纳多·达·芬奇', 'https://ja.wikipedia.org/wiki/レオナルド・ダ・ヴィンチ',
    'https://zh.wikipedia.org/wiki/C语言', 'https://zh.wikipedia.org/wiki/2024年夏季奥运会', 'https://zh.wikipedia.org/wiki/Category:中国历史', 'https://baike.example/item/C语言/105958',
    'https://a.example/?q=台北', 'https://a.example/search?q=Python教程&page=2', 'https://a.example/search?keyword=AI绘画', 'https://a.example/watch/@台北Taipei101大楼',
    'https://a.example/docs#安装', 'https://a.example/docs/1安装.md', 'https://a.example/README中文.md#用法', 'https://a.example/文档v2版/下载',
    'https://zh.wikipedia.org/zh-tw/3C產品', 'https://zh.m.wikipedia.org/zh/T恤', 'https://zh.wiktionary.org/zh-hans/A字', 'https://a.example/search/AI绘画', 'https://a.example/wiki/Love★',
    'https://a.example/files/Report_(中文).pdf', 'https://例子.中国/路径', 'http://www.例子.中国', 'www.例子.example', 'https://abc中文.example/x', 'https://fr.wikipedia.org/wiki/L’Équipe'
  ]) {
    assert.equal(draw(`见 ${address} 。`), `见 ⟦${address}⟧ 。`)
    assert.equal(draw(`见 ${address}，另外`), `见 ⟦${address}⟧，另外`)
  }
})

test('what stands behind an address is read as it would be behind a space', () => {
  for (const [text, drawn] of [
    ['**https://a.example/1**查看', '<strong>⟦https://a.example/1⟧</strong>查看'],
    ['~~https://a.example/1~~查看', '<del>⟦https://a.example/1⟧</del>查看'],
    ['https://a.example/1，运行`npm i`即可', '⟦https://a.example/1⟧，运行<code>npm i</code>即可'],
    ['https://a.example/1，**重点** 在后面', '⟦https://a.example/1⟧，<strong>重点</strong> 在后面'],
    ['https://a.example/1、https://b.example/2、www.c.example。', '⟦https://a.example/1⟧、⟦https://b.example/2⟧、⟦www.c.example⟧。'],
    ['https://a.example/1，见[这里](https://b.example/)', '⟦https://a.example/1⟧，见⟦这里⟧→https://b.example/'],
    ['https://a.example/1，写给 me@b.example，', '⟦https://a.example/1⟧，写给 ⟦me@b.example⟧→mailto:me@b.example，'],
    ['[见 https://a.example/1。另外', '[见 ⟦https://a.example/1⟧。另外'],
    ['（https://《www.a.example/1》', '（https://《⟦www.a.example/1⟧》'],
    // The reader ends the first one itself, in front of "](".
    ['http://localhost:3000](https://a.example/1)查看', '⟦http://localhost:3000⟧](⟦https://a.example/1⟧)查看'],
    // It takes a beginning with nothing behind it for one too: at least the one behind that ends rightly.
    ['（www.《www.a.example/1》', '（⟦www.《www.a.example/1⟧》'],
    // In front of a space the reader takes an underscore off, but finds no site that ends with one.
    ['（https://a.example_，好', '（⟦https://a.example⟧_，好'],
    // Another site stood behind the full stop, which an address takes for a point.
    ['https://a.example。b.example/x', '⟦https://a.example⟧。b.example/x']
  ]) assert.equal(draw(text), drawn)
  assert.equal(draw('| 网址 |\n| - |\n| https://a.example/1。好 |').match(/<td>.*<\/td>/)?.[0], '<td>⟦https://a.example/1⟧。好</td>')
})

test('the number of a source stands behind the words, not behind an address that took them in', () => {
  const text = '见 https://a.example/1，下雨。然后（www.b.example）晴。'
  const cited: Cited = { pages: [{ url: 'https://a.example/', title: 'A' }, { url: 'https://b.example/', title: 'B' }], marks: [{ at: text.indexOf('。然'), page: 0 }, { at: text.length - 1, page: 1 }] }
  const numbers = () => (tree: MarkdownNode, file: unknown): void => markCited(tree, String(file), cited)
  assert.equal(draw(text, [remarkGfm, remarkAddressEnds, numbers]), '见 ⟦https://a.example/1⟧，下雨。{1}然后（⟦www.b.example⟧）晴。{2}')
})

test('links that are written as links, code, and every address the reader ends rightly are left as they are', () => {
  for (const text of [
    '[https://a.example/1。](https://b.example/)', '[看 www.a.example。][1]\n\n[1]: https://b.example/', '<https://a.example/1。好>', '`https://a.example/1。`', '```\nhttps://a.example/1。\n```', '![https://a.example/1。](https://b.example/x.png)',
    'https://a.example/1. 好', '(https://a.example/1)', 'https://a.example/a_(b)) x', 'https://a.example/?a=1&b=2&amp; x', 'www.a.example, x', 'https://a.example/1](x', 'https://a.example/é/я/🙂', 'xhttps://a.example/1', 'https://a_b/1',
    'https://a.example/1](好', 'https://a.example/1.<好', 'https://a.example/(a.)](好', 'www.me@b.example，好', '中文www.a.example.，好', 'https://，好', 'www.，好', 'https://a_b，好', '中文www.a.example。', '没有网址，how what www https http://', `https://a.example/${'a'.repeat(3000)}。`
  ]) assert.equal(read(text, [remarkGfm, remarkAddressEnds]), read(text, [remarkGfm]), text)
})

test('many addresses with no space between them take no longer than as many with one', () => {
  const took = (text: string, plugins: Options['remarkPlugins'] = [remarkGfm, remarkAddressEnds]): number => {
    const from = performance.now()
    read(text, plugins)
    return performance.now() - from
  }
  const many = (between: string): string => `https://a.example/x${between}`.repeat(1500)
  const apart = Math.min(...[1, 2, 3].map(() => took(many(' 和 '))))
  // Looked at to the end of the text for each, they took a hundred times as long.
  for (const between of ['和', '，', '》（']) assert.ok(Math.min(...[1, 2].map(() => took(many(between)))) < apart * 25, between)
  // Behind a bracket that stays open the reader takes none of these. It is asked that before the end of each is looked for.
  const none = `[${'(www.中.中.中.中'.repeat(700)}`
  const alone = Math.min(...[1, 2, 3].map(() => took(none, [remarkGfm])))
  assert.ok(Math.min(...[1, 2, 3].map(() => took(none))) < alone * 10)
})

test('how much of a text is the address', () => {
  assert.equal(addressLength('https://a.example/1'), 19)
  assert.equal(addressLength('https://a.example/1。好'), 19)
  assert.equal(addressLength('https://a.example/1.'), 20, 'English signs at its end alone are the reader’s to take off')
  assert.equal(addressLength('https://。好'), 0)
  assert.equal(addressLength('www.（好'), 0)
})
