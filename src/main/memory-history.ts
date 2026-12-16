import type { MemoryHistorySetting } from '../shared/memory-history.ts'
import { isLocalAddress } from '../shared/types.ts'
import type { MemoryBoundary, ProviderInfo, StoredMessage } from '../shared/types.ts'
import type { TightenedNotes } from './memory-tightened.ts'

/** How many notes a turn writes down that it read. A turn that read more writes down none, and counts as one of which it is not known. */
export const MEMORY_READ_MAX = 400

/**
 * Whether a turn that was told its notes could be shared read one that is kept to this computer
 * since (`tightened`), or may have: 'unknown' while nobody can tell which notes those are. Of a
 * turn that wrote down what it read, the notes say. Of one that did not, any note that was kept
 * back after it was sent, or in that very moment, may be one it read.
 */
function readKeptBack(turn: Extract<StoredMessage, { role: 'user' }>, tightened: TightenedNotes | 'unknown' | undefined, latest: number): boolean | 'unknown' {
  if (tightened === undefined) return false
  if (tightened === 'unknown') return 'unknown'
  // Both are read from a file. A time that is none is before all others, and what is no list of names tells nothing, like none.
  const at = typeof turn.at === 'number' && Number.isFinite(turn.at) ? turn.at : 0
  if (tightened.before !== null && at <= tightened.before) return true
  const read = Array.isArray(turn.memoryRead) && turn.memoryRead.length > 0 ? turn.memoryRead : null
  return read ? read.some((id) => tightened.notes.has(id)) : at <= latest
}

/** Only an origin that still names a configured remote service establishes a legacy reply as shared. */
export function remoteProviderIds(providers: readonly Pick<ProviderInfo, 'id' | 'baseURL'>[]): Set<string> {
  const remote = providers.filter(({ baseURL }) => /^https?:\/\//i.test(baseURL) && URL.canParse(baseURL) && !isLocalAddress(baseURL))
  return new Set(remote.map(({ id }) => id))
}

/**
 * Scan the stored transcript, including replies before a summary or a cleared tool result.
 *
 * With `tightened`, a turn whose notes could be shared when it read them counts like one that
 * read a private note where one of them is kept to this computer since, and its answers came from
 * no service that is known to be another computer's: those have not left this one, and a service
 * elsewhere is not to get them now. What a service elsewhere answered it has had already, and
 * that stays as it is. While nobody can tell which notes are kept to this computer ('unknown'),
 * a message that would take such a turn along waits (`reason` 'unread').
 */
export function historyRange(
  messages: readonly StoredMessage[], baseURL: string, setting: MemoryHistorySetting = 'allowed',
  remoteProviders?: ReadonlySet<string>, incoming?: StoredMessage, tightened?: TightenedNotes | 'unknown'
): { start: number; reason?: MemoryBoundary['reason'] | 'unknown' | 'unread' } {
  const start = Math.max(0, messages.findLastIndex((m) => m.role === 'user' && m.memoryContextStart))
  const local = isLocalAddress(baseURL)
  if (local && setting === 'allowed') return { start }

  let legacyTurn = true
  let mayHaveRead = false
  // Later remote replies can repeat an older local reply, even if the older one was summarized.
  let unsafeLegacy = false
  /** The turn at hand read a note that is kept back since, or may have ('unknown'). */
  let keptBack: boolean | 'unknown' = false
  /** Such a turn was answered on this computer, and nobody can tell for now whether what it read is kept back. */
  let notKnown = false
  const latest = tightened && tightened !== 'unknown' ? Math.max(-Infinity, ...tightened.notes.values()) : -Infinity
  for (let i = start; i < messages.length; i++) {
    const m = messages[i]
    if (m === incoming) break
    if (m.role === 'user') {
      // Sent while its turn was at work (插话): it begins no turn. What that turn read of the memory
      // counts for the replies that follow it as for those before it, and it says nothing of its own.
      if (m.interjected) continue
      if (!local && m.memoryContext === 'local') return { start: messages.length, reason: 'local' }
      legacyTurn = m.memoryContext === undefined
      mayHaveRead ||= m.memoryContext !== 'none'
      keptBack = !local && m.memoryContext === 'shared' && readKeptBack(m, tightened, latest)
    } else if (m.role === 'assistant') {
      if (legacyTurn) {
        mayHaveRead = true
        unsafeLegacy ||= !m.origin || !remoteProviders?.has(m.origin.provider)
      }
      // Answered on this computer, as far as anyone can tell: what the answer has of the note has gone nowhere yet.
      if (keptBack && (!m.origin || !remoteProviders?.has(m.origin.provider))) {
        if (keptBack === true) return { start: messages.length, reason: 'local' }
        notKnown = true
      }
    } else if (legacyTurn && m.role === 'tool') {
      mayHaveRead = true
    }
  }
  if (mayHaveRead && setting !== 'allowed') return { start: messages.length, reason: setting }
  if (!local && unsafeLegacy) return { start: messages.length, reason: 'local' }
  // Not taken for none that was kept back: the message waits until that can be told.
  if (notKnown) return { start: messages.length, reason: 'unread' }
  return { start }
}

/** Titles and manual compaction never reopen an earlier part of the transcript. */
export function modelContext(
  messages: StoredMessage[], baseURL: string, setting: MemoryHistorySetting = 'allowed', remoteProviders?: ReadonlySet<string>,
  tightened?: TightenedNotes | 'unknown'
): StoredMessage[] {
  const { start } = historyRange(messages, baseURL, setting, remoteProviders, undefined, tightened)
  return start ? messages.slice(start) : messages
}
