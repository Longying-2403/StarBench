// What the person is told of the files the app keeps its own data in (shared/own-files.ts). Those
// that cannot be read for now, and those that were broken, are said in the corner of the window.
// While the settings cannot be read, that is all the window shows: nothing is done without them.

import { useEffect, useRef, useState } from 'react'
import { NOT_SAVED, brokenNotice, notRead, reasonAfter, unreadNotice } from '../../shared/own-files.ts'
import type { OwnFilesApi, OwnFilesState } from '../../shared/own-files.ts'
import type { Settings } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { notify, toasts } from './Toasts.tsx'
import { WarningIcon } from './icons.tsx'
import { errorText } from './util.ts'
import './OwnFiles.css'

declare global {
  interface Window {
    own: OwnFilesApi
  }
}

const ownApi = window.own
const api = window.harness

const NOTHING: OwnFilesState = { unread: [], sessions: 0, broken: [] }

/** How it stands with these files, kept up to date. */
export function useOwnFiles(): OwnFilesState {
  const [state, setState] = useState(NOTHING)
  useEffect(() => {
    let told = false
    const stop = ownApi.onState((now) => {
      told = true
      setState(now)
    })
    ownApi.state().then(
      // What was told meanwhile is newer.
      (now) => {
        if (!told) setState(now)
      },
      () => {}
    )
    return () => {
      told = true
      stop()
    }
  }, [])
  return state
}

const UNREAD_NOTICE = 'own-files-unread'
const BROKEN_NOTICE = 'own-files-broken'
const NOT_SAVED_NOTICE = 'own-files-not-saved'

/**
 * Says why a change was not made. Where it could not be saved for now, that is said in the corner
 * of the window: where the page says it (`say`) can be out of sight from what was changed.
 */
export function sayFailure(err: unknown, say: (text: string) => void): void {
  const text = errorText(err)
  const reason = reasonAfter(text, NOT_SAVED)
  if (reason !== undefined) notify(() => ({ kind: 'error', key: NOT_SAVED_NOTICE, title: ui('没有保存'), text: reason }))
  else say(text)
}

/** Says which files cannot be read for now, until they can be, and which were broken. */
export function useOwnFileNotices(): void {
  const { unread, sessions, broken, unsaved } = useOwnFiles()
  const unsavedText = unsaved?.length ? ui('这些对话的最新消息还没有保存：{0}。下次保存时会再写一次。关闭应用前，请先复制需要保留的消息。', unsaved.map(({ title, id }) => title || id).join(', ')) : ''
  const unsavedTitle = ui('对话没有保存')
  useEffect(() => {
    const key = 'own-files-unsaved-conversations'
    if (unsavedText) notify(() => ({ kind: 'error', sticky: true, key, title: unsavedTitle, text: unsavedText }))
    else toasts.dismissKey(key)
  }, [unsavedTitle, unsavedText])
  const waiting = unreadNotice({ unread, sessions })
  useEffect(() => {
    if (waiting) notify(() => ({ kind: 'warning', sticky: true, key: UNREAD_NOTICE, ...waiting }))
    else toasts.dismissKey(UNREAD_NOTICE)
    // Told again only when it says something else.
  }, [waiting?.text])
  const spoilt = brokenNotice(broken)
  const kept = broken[0]?.kept
  useEffect(() => {
    if (!spoilt || !kept) return
    notify(() => ({
      kind: broken.every((one) => one.restored) ? 'warning' : 'error',
      sticky: true,
      key: BROKEN_NOTICE,
      ...spoilt,
      actions: [{ label: ui('打开所在文件夹'), run: () => void ownApi.show(kept).catch(() => {}) }]
    }))
  }, [spoilt?.text, kept])
}

/** After how long, in milliseconds, the window says that the settings cannot be read. The main process tries for longer before it says so. */
const SAY_AFTER_MS = 1000
/** After how long they are asked for again, once it has. */
const ASK_AGAIN_MS = 1000

/**
 * Asks for the settings as the page comes up, and again until they can be read. Tells why they
 * cannot be, null while nothing says so, and gives a way to ask at once.
 */
export function useFirstSettings(onRead: (settings: Settings) => void): { problem: string | null; retry: () => void } {
  const [problem, setProblem] = useState<string | null>(null)
  const latest = useRef(onRead)
  latest.current = onRead
  const ask = useRef(() => {})
  useEffect(() => {
    let over = false
    let again: number | undefined
    ask.current = () => {
      window.clearTimeout(again)
      api.getSettings().then(
        (settings) => {
          if (over) return
          over = true
          setProblem(null)
          latest.current(settings)
        },
        (err: unknown) => {
          if (over) return
          setProblem(errorText(err))
          window.clearTimeout(again)
          again = window.setTimeout(() => ask.current(), ASK_AGAIN_MS)
        }
      )
    }
    // The page begins with a new chat, also where it was loaded anew over a conversation. The settings, read after this, tell which model that has.
    api.resumeModel(null).catch(() => {})
    ask.current()
    const slow = window.setTimeout(() => {
      if (!over) setProblem((now) => now ?? notRead('settings'))
    }, SAY_AFTER_MS)
    return () => {
      over = true
      window.clearTimeout(slow)
      window.clearTimeout(again)
    }
  }, [])
  return { problem, retry: () => ask.current() }
}

/** The window while the settings cannot be read. They are asked for again all the while. */
export function SettingsUnread({ problem, onRetry }: { problem: string; onRetry: () => void }) {
  // What the system says of the file comes after what it means.
  const [why, ...details] = problem.split('\n')
  return (
    <main className="unread" aria-labelledby="unread-title">
      <div className="unread-box" role="alert">
        <h1 id="unread-title">
          <WarningIcon />
          {ui('暂时读不到设置')}
        </h1>
        <p>{why}</p>
        <p>{ui('StarBench 会一直重试，读到后自动继续。在那之前，不会用默认设置代替。')}</p>
        {details.length > 0 && <p className="hint unread-details">{details.join('\n')}</p>}
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            {ui('再试一次')}
          </button>
          <button type="button" className="btn" onClick={() => void ownApi.openFolder().catch(() => {})}>
            {ui('打开所在文件夹')}
          </button>
        </div>
      </div>
    </main>
  )
}
