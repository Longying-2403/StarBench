// What the person sent into a conversation at work and the model has not been handed yet (插话):
// a few lines above the text of the message box. While the conversation works they wait in the
// main process, which hands them to the model once it has finished the step it is at
// (main/interjections.ts); each can be taken back into the box until then. The person can have
// them go at once instead (立即发送): the main process cuts short what the model is at, which it
// can only while the model thinks or writes, so the button is there to press only then. Where another
// model was picked meanwhile, they are for that one and go once the turn is over, which the heading says. What is still here once
// the work is over was handed to nobody (`left`, views.ts): where the work ended by itself with
// the conversation on show it goes at once, as any message does, and otherwise the person says
// what becomes of it. Nothing is ever sent from here without one of the two.
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { MAX_ATTACHMENTS } from '../../shared/attachments.ts'
import { filesIn, inParts, shownOf } from '../../shared/interject.ts'
import type { WaitingMessage, WaitingShown } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { ClockIcon, PaperclipIcon } from './icons.tsx'
import type { Left } from './views.ts'

/** One message, as it is told while it waits: its words, and of its files how many, with their names in the tip. */
function Row({ message, onWithdraw }: { message: WaitingShown; onWithdraw?: () => void }): ReactNode {
  const files = message.files ?? []
  return (
    <div className="waiting-row">
      <span className="waiting-text">{message.text.trim() || ui('（只有文件）')}</span>
      {files.length > 0 && (
        <span className="waiting-files" data-tip={files.join('、')}>
          <PaperclipIcon />
          {files.length}
        </span>
      )}
      {onWithdraw && (
        <button type="button" className="btn btn-small" onClick={onWithdraw} data-tip={ui('收回这条，放回输入框')}>
          {ui('收回')}
        </button>
      )}
    </div>
  )
}

export function WaitingStrip({
  waiting,
  canSayNow,
  saidLater,
  left,
  onWithdraw,
  onSayNow,
  onSendLeft,
  onBackLeft
}: {
  /** What waits in the main process for the model to finish its step: of its files the names alone. */
  waiting: readonly WaitingShown[]
  /** Whether it can go to the model at once: the model is at something that can be cut short. */
  canSayNow: boolean
  /** Whether what waits is for another model by now than the one at work: it goes once the turn is over. */
  saidLater: boolean
  /** What was handed to nobody when the work ended. */
  left: Left | undefined
  onWithdraw: (message: WaitingShown) => void
  /** 立即发送: all that waits goes to the model now. */
  onSayNow: () => void
  onSendLeft: () => void
  /** Takes back into the box what was left: the message pressed, or all of it. */
  onBackLeft: (message?: WaitingMessage) => void
}): ReactNode {
  const kept = left?.messages ?? []
  /** Where it goes by itself in a moment, there is nothing to press. */
  const held = left?.how === 'held'
  // The strip has a height of its own and scrolls past it (styles.css): what was sent last is at
  // its end, and is brought into view as it comes.
  const box = useRef<HTMLDivElement>(null)
  const count = waiting.length + kept.length
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
  }, [count])
  if (count === 0) return null
  return (
    <div className="waiting" role="group" aria-label={ui('等着交给模型的话')} ref={box}>
      {kept.length > 0 && (
        <div className="waiting-part" data-left="">
          <div className="waiting-head">
            <span className="waiting-title" data-tip={ui('这一轮已经结束或停止，这些话没有交给模型。可以现在发送，或者收回到输入框。')}>
              {ui('这些话还没有发出')}
            </span>
            {held && (
              <span className="waiting-acts">
                <button
                  type="button"
                  className="btn btn-small btn-primary"
                  onClick={onSendLeft}
                  // More files than one message carries (`leftGoes`): said before it is pressed.
                  data-tip={
                    inParts(kept).length > 1
                      ? ui('文件一共 {0} 个，一条消息最多带 {1} 个。会分成几条，按顺序发；这次发不完的还留在这里。', filesIn(kept), MAX_ATTACHMENTS)
                      : undefined
                  }
                >
                  {ui('发送')}
                </button>
                <button type="button" className="btn btn-small" onClick={() => onBackLeft()} data-tip={ui('全部收回，放回输入框')}>
                  {ui('全部收回')}
                </button>
              </span>
            )}
          </div>
          {/* One of several can be taken back by itself: together they can hold more files than the box does. */}
          {kept.map((message) => (
            <Row key={message.id} message={shownOf(message)} onWithdraw={held && kept.length > 1 ? () => onBackLeft(message) : undefined} />
          ))}
        </div>
      )}
      {waiting.length > 0 && (
        <div className="waiting-part" data-later={saidLater ? '' : undefined}>
          <div className="waiting-head">
            <span
              className="waiting-title"
              data-tip={ui(
                '模型正在工作。这些话排在这里，等它做完手上这一步（正在跑的工具调用结束）就一起交给它，它会接着往下做。这一轮自己正常结束、你正看着这个对话时还没交出去的，会在结束后当作新消息发出；按了停止或出错时就留在这里，由你决定发不发。中途换了模型的话，这些话不会交给正在工作的模型，而是等这一轮结束后发给新选的模型。想让它马上看到，点“立即发送”。'
              )}
            >
              <ClockIcon />
              {saidLater ? ui('已换模型：这一轮结束后发给新选的模型') : ui('等模型做完这一步就交给它')}
            </span>
            {/* Not waiting for the step to end. All that waits goes, in the order it was sent: one message, as at the end of a step. */}
            <span className="waiting-acts">
              <button
                type="button"
                className="btn btn-small"
                data-say-now=""
                onClick={onSayNow}
                disabled={!canSayNow}
                data-tip={
                  canSayNow
                    ? ui('不等这一步做完，现在就交给模型：它正在想或正在写的内容会被打断，已经写出的部分留在对话里，然后它带着这些话接着做。')
                    : ui('现在没法立即交给模型：它正在执行工具、在等你回答询问、正在压缩上下文，或者这个对话换了模型。这些话仍然排着。')
                }
              >
                {ui('立即发送')}
              </button>
            </span>
          </div>
          {waiting.map((message) => (
            <Row key={message.id} message={message} onWithdraw={() => onWithdraw(message)} />
          ))}
        </div>
      )}
    </div>
  )
}
