// The look of the text (设置 → 外观): how large the conversation is written, and the fonts of the
// app and of its code. The choice lives in the settings (shared/text-look.ts); here it is put on
// the page, and chosen.

import { useEffect, useLayoutEffect, useState } from 'react'
import { DEFAULT_TEXT_SIZE, TEXT_SIZES, fontStack, isFontChoice, isTextSize } from '../../shared/text-look.ts'
import type { TextLook, TextLookChange } from '../../shared/text-look.ts'
import type { Settings } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { uiNodes } from './ui-nodes.tsx'

/**
 * Puts the look of the text on the page as custom properties of the root, which styles.css reads:
 * the share the conversation is written larger or smaller by (`--chat-scale-chosen`), and the
 * fonts, with those the app comes with behind them (`--app-font` and `--app-mono`). What is as the
 * app comes is taken off again, so that the stylesheet says it.
 */
export function useTextLook(look: TextLook | undefined): void {
  useLayoutEffect(() => {
    const root = document.documentElement.style
    const size = look && isTextSize(look.size) ? look.size : DEFAULT_TEXT_SIZE
    if (size === DEFAULT_TEXT_SIZE) root.removeProperty('--chat-scale-chosen')
    else root.setProperty('--chat-scale-chosen', String(size / DEFAULT_TEXT_SIZE))
    if (look?.font && isFontChoice(look.font)) root.setProperty('--ui-font', fontStack(look.font, 'var(--app-font)'))
    else root.removeProperty('--ui-font')
    if (look?.codeFont && isFontChoice(look.codeFont)) root.setProperty('--mono', fontStack(look.codeFont, 'var(--app-mono)'))
    else root.removeProperty('--mono')
  }, [look?.size, look?.font, look?.codeFont])
}

/**
 * Fonts most computers with this app have, for where the fonts of this one cannot be listed. Each
 * is offered only where it is there: a font that is not there would be drawn in another one.
 */
const KNOWN_FONTS = ['Microsoft YaHei', 'Microsoft JhengHei', 'DengXian', 'SimHei', 'SimSun', 'KaiTi', 'FangSong', 'PingFang SC', 'PingFang TC', 'Noto Sans CJK SC', 'Noto Sans SC', 'Segoe UI', 'Arial', 'Georgia', 'Verdana']
const KNOWN_CODE_FONTS = ['Cascadia Code', 'Cascadia Mono', 'Consolas', 'Courier New', 'Lucida Console', 'JetBrains Mono', 'Fira Code', 'SF Mono', 'Menlo']

/**
 * Whether a font is there to draw with: text measured in it differs from the same text in each
 * of the generic families it would otherwise fall back to.
 */
function isThere(name: string): boolean {
  const canvas = document.createElement('canvas').getContext('2d')
  if (!canvas) return false
  const sample = 'mmmmmmmmmmlli 永和 0123'
  return ['monospace', 'serif', 'sans-serif'].some((generic) => {
    canvas.font = `40px ${generic}`
    const plain = canvas.measureText(sample).width
    canvas.font = `40px "${name}", ${generic}`
    return canvas.measureText(sample).width !== plain
  })
}

/** The browser's list of the fonts of this computer, where it gives one (Chromium's Local Font Access). */
interface FontData {
  family: string
}
type QueryLocalFonts = () => Promise<FontData[]>

/**
 * The font families of this computer, by name, each once and in order; or, where those cannot be
 * listed, those of `KNOWN_FONTS` that are there. Fonts of signs, such as Wingdings, are left out
 * (`isFontChoice`). Null until known.
 */
function useFontNames(): string[] | null {
  const [names, setNames] = useState<string[] | null>(null)
  useEffect(() => {
    let live = true
    const query = (window as unknown as { queryLocalFonts?: QueryLocalFonts }).queryLocalFonts
    const listed: Promise<string[]> = query
      ? query.call(window).then((fonts) => [...new Set(fonts.map((font) => font.family))].filter(isFontChoice))
      : Promise.reject(new Error('no list'))
    listed
      .catch(() => [...KNOWN_FONTS, ...KNOWN_CODE_FONTS].filter(isThere))
      .then((found) => {
        if (live) setNames([...new Set(found)].sort((a, b) => a.localeCompare(b)))
      })
    return () => {
      live = false
    }
  }, [])
  return names
}

/** The choices of one font: as the app comes first, then the fonts there are, and the one in use where it is no longer among them. */
function FontOptions({ names, value, preferred }: { names: string[] | null; value: string; preferred?: readonly string[] }) {
  const listed = names ?? []
  // Fonts made for code first, where they are there: they are what this choice is mostly for.
  const first = preferred ? listed.filter((name) => preferred.includes(name)) : []
  const rest = listed.filter((name) => !first.includes(name))
  const missing = value && !listed.includes(value)
  return (
    <>
      <option value="">{ui('默认')}</option>
      {/* Said to be missing only once the fonts there are are known. */}
      {missing && <option value={value}>{names === null ? value : ui('{0}（这台电脑上没有找到）', value)}</option>}
      {[...first, ...rest].map((name) => (
        <option key={name} value={name} style={{ fontFamily: `"${name}"` }}>
          {name}
        </option>
      ))}
    </>
  )
}

/** The rows of 设置 → 外观 for the look of the text, with a piece of a conversation that shows it. */
export function TextLookRows({ look, onChange }: { look: TextLook; onChange: (change: TextLookChange) => Promise<Settings> }) {
  const names = useFontNames()
  const [error, setError] = useState('')
  const change = (next: TextLookChange): void => {
    setError('')
    onChange(next).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }
  return (
    <>
      <label className="setting-row text-look-row">
        <span className="setting-words">
          <span className="setting-name">{ui('文字大小')}</span>
          <span className="hint">{ui('对话里的消息、回答、代码和输入框的文字大小。侧栏和设置页不变。')}</span>
        </span>
        <span className="setting-field">
          <select
            value={look.size}
            onChange={(e) => {
              const size = Number(e.currentTarget.value)
              if (isTextSize(size)) change({ size })
            }}
          >
            {TEXT_SIZES.map((size) => (
              <option key={size} value={size}>
                {size === DEFAULT_TEXT_SIZE ? ui('{0} px（默认）', size) : ui('{0} px', size)}
              </option>
            ))}
          </select>
        </span>
      </label>
      <label className="setting-row text-look-row">
        <span className="setting-words">
          <span className="setting-name">{ui('字体')}</span>
          <span className="hint">{ui('整个应用的文字用的字体，列出的是这台电脑上装了的字体。没有中文的字体，中文还是用默认字体显示。')}</span>
        </span>
        <span className="setting-field">
          <select value={look.font} aria-busy={names === null} onChange={(e) => change({ font: e.currentTarget.value })}>
            <FontOptions names={names} value={look.font} />
          </select>
        </span>
      </label>
      <label className="setting-row text-look-row">
        <span className="setting-words">
          <span className="setting-name">{ui('代码字体')}</span>
          <span className="hint">{ui('代码、命令和文件路径用的等宽字体。')}</span>
        </span>
        <span className="setting-field">
          <select value={look.codeFont} aria-busy={names === null} onChange={(e) => change({ codeFont: e.currentTarget.value })}>
            <FontOptions names={names} value={look.codeFont} preferred={KNOWN_CODE_FONTS} />
          </select>
        </span>
      </label>
      <div className="setting-block">
        <span className="setting-name">{ui('预览')}</span>
        {/* Drawn with what the conversation is drawn with, so it changes as the choice does. */}
        <div className="text-look-preview" aria-hidden="true">
          <div className="msg msg-user">{ui('把这个函数改成异步的。')}</div>
          <div className="markdown">
            <p>{uiNodes('好的，改成 {0} 函数，调用的地方加上 {1}：', <code>async</code>, <code>await</code>)}</p>
          </div>
          <pre className="code">const data = await load(url)</pre>
        </div>
      </div>
      {error && (
        <div className="msg-error" role="alert">
          {error}
        </div>
      )}
    </>
  )
}
