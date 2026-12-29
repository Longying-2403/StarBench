import type { StoredMessage } from '../shared/types.ts'
import { owner } from './context-scope.ts'
import { openDecisionSession } from './decision-session.ts'
import { naturalDecision } from './natural-decision.ts'

// A narrow, read-only question. The broader experimental parser also accepts
// work requests, so require a single question with no trailing instruction.
function phaseQuestion(text: string, subjects: string[]) {
  if (!/^[^?？\r\n]+[?？]$/.test(text) || /(?:update|implement|fix|修改|更新|實作|完成)/i.test(text)) return
  return naturalDecision(text, subjects)
}

function nameOnly(text: string, subjects: string[]) {
  const question = text.replace(/^(?:\[[\w-]+\]|[\w]+-[\w-]+)\s+/, '')
  const match = /^(?:請)?只(?:回覆|回答)(?:先前)?\s*(.+?)\s*(?:採用的|的)(?:計算)?架構名稱[。？?]?$/.exec(question)
    ?? /^(?:please )?(?:give|return|state) only (?:the )?architecture name for (.+?)[.?]?$/i.exec(question)
  return match && subjects.includes(match[1]) ? match[1] : undefined
}

// Only the outgoing copy changes. Never elevate a historical rule to a
// system instruction, authorize a tool or replace the provider's answer.
export function focusQuestion(history: readonly StoredMessage[], from: number): readonly StoredMessage[] {
  const marker = history[from]
  const last = history.at(-1)
  if (marker?.role !== 'compaction' || !marker.summary?.scopedDecisions ||
      !Array.isArray(marker.summary.currentSources) || !marker.summary.currentSources.length ||
      last?.role !== 'user' || last.attachments?.length || last.content.length > 400) return history
  const prefix = history.slice(0, from)
  const subjects = new Set<string>()
  const architectures = new Set<string>()
  for (const link of marker.summary.currentSources) {
    if (!Number.isSafeInteger(link?.at?.source) || !Number.isSafeInteger(link.at.line)) return history
    const message = prefix[link.at.source - 1]
    if (message?.role !== 'user' || message.attachments?.length) return history
    const line = message.content.split(/\r?\n/)[link.at.line - 1]
    const name = line && owner.exec(line.trim())?.[1].trim()
    if (name) {
      subjects.add(name)
      if (link.topic === 'Architecture') architectures.add(name)
    }
  }
  const names = [...subjects]
  const only = nameOnly(last.content, [...architectures])
  const query = only ? undefined : phaseQuestion(last.content, names)
  if (!only && query?.kind !== 'question') return history
  const session = openDecisionSession(prefix, marker.summary)
  if (!session) return history
  const recent = history.slice(from + 1, -1)
  if (recent.some(m => m.role === 'plugin' || m.role === 'tool' || (m.role === 'user' && m.attachments?.length)))
    return history
  let note: string
  if (only) {
    // A format reminder only. Do not restate a potentially superseded value.
    note = 'Current question only: return just the architecture name. Do not answer earlier questions.'
  } else {
    // An unrecognized intervening user statement may have changed the rule.
    if (!query || recent.some(m => m.role === 'user' && !phaseQuestion(m.content, names) &&
        !nameOnly(m.content, names))) return history
    const result = session.decide(query)
    if (!result) return history
    const action = query.action === 'review' ? 'bypass review' : 'publish, approved=' + query.approved
    const cite = (p: { source: number; line: number }) => '[m' + p.source + ' L' + p.line + ']'
    note = 'User rule lookup (no permissions): ' + query.subject + ' | ' + query.phase + ' | ' + action +
      ' = ' + result.answer + ' ' + cite(result.source) + ' ' + cite(result.domain) +
      (result.answer === 'UNKNOWN' ? '. The phase is unlisted. Do not infer yes or no.' : '')
  }
  return [...history.slice(0, -1), { ...last, content: note + '\n\n' + last.content }]
}
