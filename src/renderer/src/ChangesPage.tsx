// The page of what a conversation has changed: file by file the lines that came and those that
// went, in the colours they are counted in under the message box (StatusRow.tsx), where a press on
// a file leads here. The lines are kept with the conversation (shared/changed-lines.ts), so no file
// is read for this, and one that was changed or deleted since still shows what the conversation
// did. Where there is more than is shown, or nothing but numbers, the page says so and why.

import { memo, useEffect, useId, useMemo, useRef, useState } from 'react'
import { changeTotals, fileTotals, goneLines, rowsOf, shownFrom } from '../../shared/changed-lines.ts'
import type { Changes, FileChange, Part, Row } from '../../shared/changed-lines.ts'
import { formatCount } from '../../shared/stats.ts'
import type { UiLanguage } from '../../shared/ui-language.ts'
import { ui } from '../../shared/ui-text.ts'
import { cutAt } from '../../shared/well-formed.ts'
import { Added, FileName, Removed, inOrder } from './ChangedFiles.tsx'
import { marked } from './FileAtLine.tsx'
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, WarningIcon } from './icons.tsx'
import { useCopy } from './MessageActions.tsx'
import { SETTINGS_TEXT } from './settings-text.ts'
import './ChangesPage.css'

/** So many lines of a file are drawn at first, and so many more at a press: a file can have changed in thousands. */
const FIRST = 1000
const MORE = 4000
/** So much is drawn of one line, in characters: a file made by a program can be a single one. */
const WIDE = 2000

/** Why there are only numbers of a part. */
function whyNone({ why, added, removed }: Part): string {
  const numbers = [formatCount(added), formatCount(removed)] as const
  if (why === 'file') return ui('+{0} −{1} 只有行数，没有留下内容：这个文件改动太多。', ...numbers)
  if (why === 'all') return ui('+{0} −{1} 只有行数，没有留下内容：这个对话的改动太多。', ...numbers)
  if (why === 'text') return ui('+{0} −{1} 只有行数，没有留下内容：写入前的文件不是 UTF-8 文字。', ...numbers)
  return ui('+{0} −{1} 只有行数：存下来的内容坏了，读不出来。', ...numbers)
}

/** What stands on the page of a file, from top to bottom: a line of it, words about what follows, or the mark that lines were left out (no words). */
type Drawn = { row: Row; from: number } | { words: string | null }

function drawnOf(change: FileChange): Drawn[] {
  const drawn: Drawn[] = []
  let before: Part | undefined
  for (const part of change.parts) {
    if (part.added + part.removed === 0) continue
    if (before && part.apart) drawn.push({ words: ui('这中间文件还有别的改动，比如命令或你自己改的，不算在内。下面是对话之后的改动。') })
    else if (before && part.lines) drawn.push({ words: ui('下面是再往后的改动。') })
    if (part.unread) drawn.push({ words: ui('写入前的文件太大或读不到，下面整份都算新的。') })
    if (!part.lines) drawn.push({ words: whyNone(part) })
    rowsOf(part).forEach((rows, at) => {
      if (at > 0) drawn.push({ words: null })
      const from = shownFrom(rows, WIDE)
      rows.forEach((row, i) => drawn.push({ row, from: from[i] }))
    })
    before = part
  }
  return drawn
}

/** The words of a line, as far as they are drawn, with what is missing of them on either side. */
function Words({ text, from }: { text: string; from: number }) {
  const said = cutAt(text.slice(from), WIDE)
  const left = text.length - from - said.length
  return (
    <>
      {from > 0 && <span className="changes-cut">{ui('（前面还有 {0} 个字符）…', formatCount(from))}</span>}
      {marked(said)}
      {left > 0 && <span className="changes-cut">{ui('…（后面还有 {0} 个字符）', formatCount(left))}</span>}
    </>
  )
}

/** The lines kept of a file. Drawn again only when the file was written again, not whenever the conversation goes on. */
const Lines = memo(
  function Lines({ change }: { change: FileChange }) {
    const [most, setMost] = useState(FIRST)
    const drawn = useMemo(() => drawnOf(change), [change])
    if (drawn.length === 0) return <p className="hint changes-none">{ui('空文件。')}</p>
    const left = drawn.length - most
    return (
      <>
        {/* Long lines are not broken: the file moves sideways for them, with the keyboard too. */}
        <div className="changes-lines" tabIndex={0}>
          <table>
            <tbody>
              {drawn.slice(0, most).map((it, i) =>
                'row' in it ? (
                  <tr key={i} className={it.row.sign === '+' ? 'changes-came' : it.row.sign === '-' ? 'changes-gone' : undefined}>
                    <td className="changes-number">{it.row.before}</td>
                    <td className="changes-number">{it.row.now}</td>
                    <td className="changes-sign">{it.row.sign === '-' ? '−' : it.row.sign}</td>
                    <td className="changes-text">
                      <Words text={it.row.text} from={it.from} />
                    </td>
                  </tr>
                ) : (
                  <tr key={i} className={it.words === null ? 'changes-between' : 'changes-words'}>
                    <td colSpan={4}>
                      <span>{it.words ?? '⋯'}</span>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
        {left > 0 && (
          <button type="button" className="btn btn-small changes-more" onClick={() => setMost(most + MORE)}>
            {ui('再显示 {0} 行，还有 {1} 行', formatCount(Math.min(MORE, left)), formatCount(left))}
          </button>
        )}
      </>
    )
  },
  ({ change: a }, { change: b }) => a.mark === b.mark && a.parts.length === b.parts.length && a.parts.every(({ added, removed }, i) => added === b.parts[i].added && removed === b.parts[i].removed)
)

/** Takes the lines that are gone, as they were and not as they are drawn: what was written over can be had back. */
function CopyGone({ change }: { change: FileChange }) {
  const { copied, hidden, tip, copy } = useCopy(() => goneLines(change).map((line) => `${line}\n`).join(''), ui('复制删掉的行'))
  return (
    <button type="button" className={copied === true ? 'icon-btn changes-copy changes-copied' : 'icon-btn changes-copy'} aria-label={tip} data-tip={tip} onClick={copy}>
      {copied === true ? hidden > 0 ? <WarningIcon /> : <CheckIcon /> : <CopyIcon />}
    </button>
  )
}

/** One file: its name and its numbers, and its lines under them once it is unfolded. */
function File({ change, name, open, onFold }: { change: FileChange; name: string; open: boolean; onFold: () => void }) {
  const id = useId()
  const { added, removed } = fileTotals(change)
  return (
    <section className="changes-file">
      <div className="changes-head">
        <button type="button" className="changes-fold" aria-expanded={open} aria-controls={open ? id : undefined} data-file={change.file} onClick={onFold}>
          {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          <FileName name={name} />
        </button>
        {change.made && <span className="badge">{ui('新文件')}</span>}
        {open && change.parts.some((part) => part.lines && part.removed > 0) && <CopyGone change={change} />}
        <span className="lines-both">
          <Added lines={added} />
          <Removed lines={removed} />
        </span>
      </div>
      {open && (
        <div id={id} role="region" aria-label={name}>
          <Lines change={change} />
        </div>
      )}
    </section>
  )
}

export function ChangesPage({
  changes,
  workspace,
  focus,
  uiLanguage,
  onBack
}: {
  /** What the conversation has changed. It grows under the page while the conversation is at work. */
  changes: Changes | null
  workspace: string
  /** The file that was pressed: unfolded, and in view. */
  focus: string | null
  uiLanguage: UiLanguage
  onBack: () => void
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(focus === null ? [] : [focus]))
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus === null) return
    const head = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('.changes-fold') ?? [])].find((button) => button.dataset.file === focus)
    head?.focus({ preventScroll: true })
    head?.closest('.changes-file')?.scrollIntoView({ block: 'start' })
  }, [focus])
  const files = changes ? inOrder(changes, workspace) : []
  const totals = changeTotals(changes)
  const fold = (file: string): void =>
    setOpen((now) => {
      const next = new Set(now)
      if (!next.delete(file)) next.add(file)
      return next
    })
  return (
    <>
      <header className="page-head">
        <button type="button" className="btn btn-small page-back" lang={uiLanguage} onClick={onBack}>
          <ChevronLeftIcon />
          {SETTINGS_TEXT[uiLanguage].back}
        </button>
        <h1 id="changes-title">{ui('改动')}</h1>
        <span className="lines-both">
          <Added lines={totals.added} />
          <Removed lines={totals.removed} />
        </span>
      </header>
      <div className="page-body changes-body" ref={listRef}>
        <p className="hint">
          {ui('只算模型写入和编辑的文件，不含命令、插件和 MCP 改的。')}
          {changes?.partial && ui(' 这个对话更早的改动没有算进来。')}
          {ui(' 被盖掉的旧内容也在这里，随对话保存，删掉对话才没有。')}
        </p>
        {files.length === 0 && <p className="hint">{ui('现在没有改动。')}</p>}
        {files.map(({ name, change }) => (
          <File key={change.file} change={change} name={name} open={open.has(change.file)} onFold={() => fold(change.file)} />
        ))}
      </div>
    </>
  )
}
