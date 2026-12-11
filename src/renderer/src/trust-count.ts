// How often the person said yes to a folder since the page came up. What was asked of a folder
// before their yes and turned down is asked again as this goes up: the pictures of an answer, the
// repository on GitHub, how a worktree stands.

import { useSyncExternalStore } from 'react'

let count = 0
const listeners = new Set<() => void>()

/** The person said yes to a folder, and that has been written down. */
export function folderTrusted(): void {
  count += 1
  for (const listener of [...listeners]) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useTrustCount = (): number => useSyncExternalStore(subscribe, () => count)
