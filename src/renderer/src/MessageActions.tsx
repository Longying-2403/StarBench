// Under a message of the person's, before the time it was sent: 重新发送, 修改 and 复制, shown
// while the pointer or the keyboard is on the message (styles.css). 重新发送 sends it once more
// as it is; 修改 opens it where it stands, to be changed and sent. Either takes the conversation
// back to that message first (shared/again.ts): what came after it goes, and what was done stays
// done, such as files changed and commands run. Where something after it would go, the person is
// told before. Under the last thing of a turn, after the time the model finished: 复制 of what it
// wrote in that turn (ReplyActions).

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, ReactNode, RefObject } from 'react'
import { hiddenInAnswer } from '../../shared/hidden-chars.ts'
import { sendsMessage } from '../../shared/shortcuts.ts'
import type { EnterKey } from '../../shared/shortcuts.ts'
import { ui } from '../../shared/ui-text.ts'
import { CheckIcon, CopyIcon, PencilIcon, WarningIcon, line } from './icons.tsx'
import { isMac } from './util.ts'

/** An arrow going round: the same again. */
function AgainIcon() {
  return (
    <svg {...line}>
      <path d="M20.5 12a8.5 8.5 0 1 1-2.5-6l2.5 2.5" />
      <path d="M20.5 3.5v5h-5" />
    </svg>
  )
}

/**
 * Where the last press of a pointer began, anywhere in the window, for every row of buttons: one
 * listener keeps it. A finger on a row whose buttons are not seen shows them on its way down (the
 * row is then pointed at, styles.css), and the click it ends in lands on a button that was not
 * there to be seen when the finger came down. That press began on the row, not on the button.
 */
let pressedOn: EventTarget | null = null
let watchingPresses = false
function watchPresses(): void {
  if (watchingPresses) return
  watchingPresses = true
  document.addEventListener('pointerdown', (e) => (pressedOn = e.target), true)
}

/**
 * The buttons. `mayAgain` is false while the conversation is at work, and for a message above a
 * summary, which would have to go with it: 复制 is there all the same. `turn` marks them as those
 * of that message, and `data-act` each one, so that the keyboard can go back to the one it came
 * from once the box or the question is given up (`Transcript` in App.tsx).
 */
export function SentActions({ turn, text, mayAgain, onAgain, onEdit }: { turn: number; text: string; mayAgain: boolean; onAgain: () => void; onEdit: () => void }) {
  const row = useRef<HTMLSpanElement>(null)
  const pressed = usePressed(row)
  const { copied, hidden, tip: copyTip, copy } = useCopy(() => text)
  return (
    <span ref={row} className="msg-acts" data-acts={turn}>
      {mayAgain && (
        <>
          <button type="button" className="msg-act" data-act="again" aria-label={ui('重新发送')} data-tip={ui('重新发送')} onClick={pressed(onAgain)}>
            <AgainIcon />
          </button>
          <button type="button" className="msg-act" data-act="edit" aria-label={ui('修改这条消息')} data-tip={ui('修改这条消息')} onClick={pressed(onEdit)}>
            <PencilIcon />
          </button>
        </>
      )}
      <button
        type="button"
        className={copied === true ? 'msg-act msg-act-done' : 'msg-act'}
        data-act="copy"
        aria-label={copyTip}
        data-tip={copyTip}
        onClick={pressed(copy)}
      >
        {copied === true ? hidden > 0 ? <WarningIcon /> : <CheckIcon /> : <CopyIcon />}
      </button>
    </span>
  )
}

/**
 * After the time a turn ended: 复制, which takes all the model wrote in that turn (`answer`, which is
 * `answerOf` in items.ts), as written, which is Markdown, without its thinking and the tools it
 * called. It is seen and pressed as the buttons under a message of the person's are (styles.css).
 */
export function ReplyActions({ answer }: { answer: () => string }) {
  const row = useRef<HTMLSpanElement>(null)
  const pressed = usePressed(row)
  const { copied, hidden, tip, copy } = useCopy(answer)
  return (
    <span ref={row} className="msg-acts">
      <button type="button" className={copied === true ? 'msg-act msg-act-done' : 'msg-act'} data-act="copy" aria-label={tip} data-tip={tip} onClick={pressed(copy)}>
        {copied === true ? hidden > 0 ? <WarningIcon /> : <CheckIcon /> : <CopyIcon />}
      </button>
    </span>
  )
}

/**
 * What a button of a row does, where its press began on that row (`pressedOn`): a touch that met
 * the buttons unseen does nothing, and the next one, on buttons that are seen by then, does. The
 * keyboard's clicks come of no press (`detail` 0) and always count.
 */
function usePressed(row: RefObject<HTMLElement | null>): (run: () => void) => (e: MouseEvent<HTMLButtonElement>) => void {
  useEffect(watchPresses, [])
  return (run) => (e) => {
    if (e.detail > 0 && !(pressedOn instanceof Node && row.current?.contains(pressedOn))) return
    run()
  }
}

/**
 * 复制 of what `take` gives when pressed, and for a moment after it what came of it: 已复制, or that
 * it could not be done. What is copied is the text as it is; where it holds characters that do not
 * show, how many is said with 已复制, a little longer (D24). `what` is what the button says until then.
 */
export function useCopy(take: () => string, what = ui('复制')): { copied: boolean | null; hidden: number; tip: string; copy: () => void } {
  const [copied, setCopied] = useState<boolean | null>(null)
  const [hidden, setHidden] = useState(0)
  useEffect(() => {
    if (copied === null) return
    const done = setTimeout(() => setCopied(null), copied && hidden > 0 ? 4000 : 1500)
    return () => clearTimeout(done)
  }, [copied, hidden])
  const tip = copied === true ? (hidden > 0 ? ui('已复制，其中有 {0} 个看不见的字符', hidden) : ui('已复制')) : copied === false ? ui('没能复制。') : what
  const copy = (): void => {
    const text = take()
    void navigator.clipboard.writeText(text).then(
      () => {
        setHidden(hiddenInAnswer(text).length)
        setCopied(true)
      },
      () => setCopied(false)
    )
  }
  return { copied, hidden, tip, copy }
}

/** What happens to the rest of the conversation once the message goes again: said where it is decided. */
const whatGoes = (later: number): string =>
  later > 0 ? ui('发送后，原来的回答和后面的 {0} 轮对话都会移除，模型从这里重新回答。已经做过的事不会撤销，比如改过的文件、运行过的命令。', later) : ui('发送后，模型重新回答这条消息，原来的回答会被换掉。已经做过的事不会撤销，比如改过的文件、运行过的命令。')

/**
 * 修改: the message as a box to write in, where it stood. `head` is what went with it, the skill
 * and the files, which go again as they were. Enter does what it does in the message box; Escape
 * gives up. `busy`: the conversation is at work, and nothing can be sent until it is done.
 * `summed`: a compaction put the message into a summary meanwhile, and it can go again no more;
 * what was written stays in the box until it is given up.
 */
export function EditMessage({
  text,
  head,
  hasFiles,
  later,
  enter,
  busy,
  summed,
  onCancel,
  onSend
}: {
  text: string
  head?: ReactNode
  hasFiles: boolean
  later: number
  enter: EnterKey
  busy: boolean
  summed: boolean
  onCancel: () => void
  onSend: (text: string) => void
}) {
  const [draft, setDraft] = useState(text)
  const box = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])
  const ready = !busy && !summed && (draft.trim() !== '' || hasFiles)
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    // While an IME is composing, Enter and Escape belong to it.
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      onCancel()
    } else if (sendsMessage(e, enter, isMac)) {
      e.preventDefault()
      if (ready) onSend(draft.trim())
    }
  }
  return (
    // `data-turn`: it stands where the message did, for the rail of the turns (TurnRail.tsx).
    <div className="msg msg-user msg-editing" data-turn="">
      {head}
      <textarea ref={box} className="msg-edit-box" value={draft} aria-label={ui('修改这条消息')} onChange={(e) => setDraft(e.currentTarget.value)} onKeyDown={onKeyDown} />
      <div className="msg-edit-foot">
        <span className="msg-edit-note">{summed ? ui('这条消息已经压缩进摘要，不能再修改或重新发送。') : whatGoes(later)}</span>
        <span className="msg-edit-buttons">
          <button type="button" className="btn btn-small" onClick={onCancel}>
            {ui('取消')}
          </button>
          <button type="button" className="btn btn-small btn-primary" disabled={!ready} onClick={() => onSend(draft.trim())}>
            {ui('发送')}
          </button>
        </span>
      </div>
    </div>
  )
}

/** 重新发送 of a message that has turns after it: what goes with them is said, and it goes on a yes. */
export function AskAgain({ later, onGo, onCancel }: { later: number; onGo: () => void; onCancel: () => void }) {
  const go = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => go.current?.focus(), [])
  return (
    <div
      className="msg-ask"
      role="group"
      aria-label={ui('确认重新发送')}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        onCancel()
      }}
    >
      <WarningIcon />
      <span className="msg-ask-text">{ui('重新发送会移除后面的 {0} 轮对话，已经做过的事不会撤销，比如改过的文件、运行过的命令。', later)}</span>
      <span className="msg-ask-buttons">
        <button type="button" className="btn btn-small" onClick={onCancel}>
          {ui('取消')}
        </button>
        <button ref={go} type="button" className="btn btn-small btn-primary" onClick={onGo}>
          {ui('重新发送')}
        </button>
      </span>
    </div>
  )
}
