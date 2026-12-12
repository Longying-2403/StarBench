// Says in the corner of the window that the Git for Windows on this computer is one with known
// security problems (shared/git-version.ts): once each time the app is started, until the person
// says of that version that they have heard it.

import { useEffect } from 'react'
import { GIT_FOR_WINDOWS_URL, SAFE_GIT_FOR_WINDOWS_NAME } from '../../shared/git-version.ts'
import { ui } from '../../shared/ui-text.ts'
import { notify } from './Toasts.tsx'

const api = window.harness
/** The version the person asked not to be told of again. Another old one is told of. */
const HEARD_KEY = 'oldGitHeard'

function heardOf(version: string): boolean {
  try {
    return localStorage.getItem(HEARD_KEY) === version
  } catch {
    return false
  }
}

function heard(version: string): void {
  try {
    localStorage.setItem(HEARD_KEY, version)
  } catch {
    // Nowhere to keep it: they are told again next time.
  }
}

/** What the notice says. The version is git's own word for itself, held to digits, letters and dots where it was read. */
export function oldGitNotice(version: string): { title: string; text: string; link: { label: string; href: string } } {
  return {
    title: ui('建议更新 Git for Windows'),
    text: ui('这台电脑上的 Git for Windows 是 {0}。请使用 {1} 或更新的版本：更早的版本有 git 官方在 2026 年 11 月公布的安全问题。', version, SAFE_GIT_FOR_WINDOWS_NAME),
    link: { label: ui('前往下载页面'), href: GIT_FOR_WINDOWS_URL }
  }
}

/** Asks once as the page comes up, and says it where there is something to say. It stays until it is closed. */
export function useOldGitNotice(): void {
  useEffect(() => {
    let gone = false
    api.oldGit().then(
      (version) => {
        if (gone || !version || heardOf(version)) return
        notify(() => ({
          kind: 'warning',
          sticky: true,
          key: 'old-git',
          ...oldGitNotice(version),
          actions: [{ label: ui('这个版本不再提醒'), run: () => heard(version) }]
        }))
      },
      () => {}
    )
    return () => {
      gone = true
    }
  }, [])
}
