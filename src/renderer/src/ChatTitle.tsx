// The name of the conversation, at the top of it (App.tsx), where its folder's whole path stood
// before. A press makes the name a box to change it in, as 重命名 does in the sidebar (SessionRow in
// Sidebar.tsx): Enter, or leaving the box, keeps what was typed; Escape gives it up. A conversation
// at work is not renamed until its turn is over, as in the sidebar.

import { useEffect, useRef, useState } from 'react'
import { ui } from '../../shared/ui-text.ts'

export function ChatTitle({ title, busy, onRename }: { title: string; busy: boolean; onRename: (title: string) => void }) {
  /** What is being typed; null while the name is not being changed. */
  const [draft, setDraft] = useState<string | null>(null)
  const boxRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLButtonElement>(null)
  /** The box was left by a key: the keyboard goes back to the name. */
  const backToName = useRef(false)
  /** The box was given up or its name kept already: leaving it, as it goes, does nothing more. */
  const ended = useRef(false)
  const renaming = draft !== null

  // The box starts with the whole name selected, so typing replaces it.
  useEffect(() => {
    if (renaming) {
      ended.current = false
      boxRef.current?.focus({ preventScroll: true })
      boxRef.current?.select()
    } else if (backToName.current) {
      backToName.current = false
      nameRef.current?.focus({ preventScroll: true })
    }
  }, [renaming])
  // A turn that begins meanwhile, as a plugin can begin one, gives the box up: nothing is renamed while it works.
  useEffect(() => {
    if (busy) {
      ended.current = true
      setDraft(null)
    }
  }, [busy])

  const end = (keep: boolean): void => {
    if (ended.current) return
    ended.current = true
    const name = (draft ?? '').replace(/\s+/g, ' ').trim()
    setDraft(null)
    if (keep && name && name !== title) onRename(name)
  }

  if (renaming) {
    return (
      <input
        ref={boxRef}
        className="chat-title-box"
        value={draft}
        aria-label={ui('会话名称')}
        maxLength={120}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => end(true)}
        onKeyDown={(e) => {
          // While an IME is composing, Enter confirms its candidate, not the name.
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            backToName.current = true
            end(e.key === 'Enter')
          }
        }}
      />
    )
  }
  return (
    <button
      ref={nameRef}
      type="button"
      className="chat-title"
      aria-disabled={busy || undefined}
      data-tip={busy ? ui('这个对话正在工作，结束后才能改名、归档或删除') : ui('点一下改名')}
      onClick={() => {
        if (!busy) setDraft(title)
      }}
    >
      {title}
    </button>
  )
}
