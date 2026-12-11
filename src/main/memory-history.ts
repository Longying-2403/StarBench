import type { MemoryHistorySetting } from '../shared/memory-history.ts'
import { isLocalAddress } from '../shared/types.ts'
import type { MemoryBoundary, ProviderInfo, StoredMessage } from '../shared/types.ts'

/** Only an origin that still names a configured remote service establishes a legacy reply as shared. */
export function remoteProviderIds(providers: readonly Pick<ProviderInfo, 'id' | 'baseURL'>[]): Set<string> {
  const remote = providers.filter(({ baseURL }) => /^https?:\/\//i.test(baseURL) && URL.canParse(baseURL) && !isLocalAddress(baseURL))
  return new Set(remote.map(({ id }) => id))
}

/** Scan the stored transcript, including replies before a summary or a cleared tool result. */
export function historyRange(
  messages: readonly StoredMessage[], baseURL: string, setting: MemoryHistorySetting = 'allowed',
  remoteProviders?: ReadonlySet<string>, incoming?: StoredMessage
): { start: number; reason?: MemoryBoundary['reason'] | 'unknown' } {
  const start = Math.max(0, messages.findLastIndex((m) => m.role === 'user' && m.memoryContextStart))
  const local = isLocalAddress(baseURL)
  if (local && setting === 'allowed') return { start }

  let legacyTurn = true
  let mayHaveRead = false
  // Later remote replies can repeat an older local reply, even if the older one was summarized.
  let unsafeLegacy = false
  for (let i = start; i < messages.length; i++) {
    const m = messages[i]
    if (m === incoming) break
    if (m.role === 'user') {
      if (!local && m.memoryContext === 'local') return { start: messages.length, reason: 'local' }
      legacyTurn = m.memoryContext === undefined
      mayHaveRead ||= m.memoryContext !== 'none'
    } else if (legacyTurn && m.role === 'assistant') {
      mayHaveRead = true
      unsafeLegacy ||= !m.origin || !remoteProviders?.has(m.origin.provider)
    } else if (legacyTurn && m.role === 'tool') {
      mayHaveRead = true
    }
  }
  if (mayHaveRead && setting !== 'allowed') return { start: messages.length, reason: setting }
  if (!local && unsafeLegacy) return { start: messages.length, reason: 'local' }
  return { start }
}

/** Titles and manual compaction never reopen an earlier part of the transcript. */
export function modelContext(
  messages: StoredMessage[], baseURL: string, setting: MemoryHistorySetting = 'allowed', remoteProviders?: ReadonlySet<string>
): StoredMessage[] {
  const { start } = historyRange(messages, baseURL, setting, remoteProviders)
  return start ? messages.slice(start) : messages
}
