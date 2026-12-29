import type { StoredMessage } from '../shared/types.ts'
import { openDecisionSession } from './decision-session.ts'
import type { PhaseRequest } from './phase-decision.ts'
import { naturalDecision } from './natural-decision.ts'
import { routeDecision } from './semantic-route.ts'
import { intentOf, intentPrefix, mixedCorrection } from './intent-route.ts'
import { guardedIntent, unknownNotice } from './guarded-query.ts'
import { workSession } from './work-sources.ts'
import { phaseDomains } from './context-truth.ts'
import type { ActiveContext } from './active-context.ts'

// A single explicit query, never a command found in an attachment, quote or tool result.
// The question mark keeps a lookup out of the narrative evidence extractor.
export function decisionQuery(text: string): PhaseRequest | undefined {
  const match = /^\/decision ([\p{L}\p{N}][\p{L}\p{N} _.\/-]{0,63}) \| (review|publish) ([a-zA-Z][\w-]{0,63})(?: (approved|unapproved))?\?$/u.exec(text)
  if (!match || match[1].trim() !== match[1]) return
  const [, subject, action, phase, approval] = match
  if (action === 'review' && !approval) return { kind: 'question', subject, action, phase }
  if (action === 'publish' && approval)
    return { kind: 'question', subject, action, phase, approved: approval === 'approved' }
}

export type VerifiedBehavior = Readonly<{
  subject: string
  action: 'review' | 'publish'
  phase: string
  architecture: string
  gate: 'YES' | 'NO' | 'UNKNOWN'
}>

// Build a temporary view at the existing history boundary. A later free-form
// user message could supersede a rule even if the extractor cannot parse it.
export function decisionView(history: readonly StoredMessage[], from: number, mode: NonNullable<ActiveContext['decisionRead']>, onVerified?: (value: VerifiedBehavior) => void): readonly StoredMessage[] {
  const mark = history[from]
  if (mark?.role !== 'compaction' || !mark.summary?.scopedDecisions) return history
  const at = history.findLastIndex(m => m.role === 'user' || m.role === 'plugin')
  const user = history[at]
  if (at <= from || user?.role !== 'user' || user.attachments?.length) return history
  const automatic = mode === 'natural' || mode === 'natural-check'
  const guarded = mode === 'guarded'
  const mixed = guarded || mode === 'mixed'
  const expanded = mixed || mode === 'meaning' || mode === 'sources'
  const intent = expanded || mode === 'intent' || mode === 'intent-check'
  const routing = intent || mode === 'routing' || mode === 'routing-check'
  const isolate = intent || mode === 'joint' || mode === 'natural' || mode === 'routing'
  const subjects = automatic || routing ? Array.from(mark.summary.sent.matchAll(/^Subject \[NEUTRAL\] (.+?) \| /gm), m => m[1]) : []
  const domains = routing ? phaseDomains(history, from) : undefined
  const parse = (s: string) => {
    const explicit = decisionQuery(s)
    if (explicit) return explicit
    if (intent && domains) {
      const result = guarded ? guardedIntent(s, subjects, domains) : intentOf(s, subjects, domains, expanded, mixed)
      return result.kind === 'question' ? result.query : undefined
    }
    return domains ? routeDecision(s, subjects, domains) : automatic ? naturalDecision(s, subjects) : undefined
  }
  const query = parse(user.content)
  if (!query || query.kind !== 'question') return history
  for (let i = from + 1; i < at; i++) {
    const m = history[i]
    if (m.role === 'plugin' || (m.role === 'user' && (m.attachments?.length || !parse(m.content)))) return history
  }
  // compactCard omits empty arrays. Restore only fields that are also
  // explicitly empty in the stored card, solely for the projection reader.
  let evidence = mark.summary
  if (isolate && evidence.card) {
    const lines = evidence.sent.split('\n')
    try {
      const card = JSON.parse(lines[2])
      for (const key of ['goal', 'decisions'] as const) {
        if (!(key in card) && evidence.card[key]?.length === 0) card[key] = []
      }
      lines[2] = JSON.stringify(card)
      evidence = { ...evidence, sent: lines.join('\n') }
    } catch { return history }
  }
  // The phase reader treats statements without question marks as possible
  // replacements. Classify only fully parsed questions, keeping indices intact.
  // All user messages after the marker were checked above. For semantic
  // routing only the cited prefix supplies facts, never the question itself.
  const source = routing ? history.slice(0, from) : automatic ? history.map(m => m.role === 'user' && !m.attachments?.length &&
    !/[?？]/.test(m.content) && naturalDecision(m.content, subjects) ? { ...m, content: m.content + '?' } : m) : history
  const reader = (mode === 'intent' || mode === 'meaning') && domains ? intentPrefix(source, subjects, domains,
    new Set(evidence.currentSources?.map(link => link.at.source))) : source
  const session = (mode === 'sources' || mixed) && domains ? workSession(source, evidence, subjects, domains, mixed, guarded)
    : openDecisionSession(reader, evidence)
  const decision = session?.decide(query)
  if (!decision) return history
  if (intent && source.slice(decision.source.source).some(m => m.role === 'user' && mixedCorrection(m.content))) return history
  if (mixed && source.slice(decision.source.source).some(m => m.role === 'user' &&
    /\b(?:revok\w*|withdraw\w*|cancel\w*|rescind\w*|supersede\w*|invalidate\w*|abolish\w*|no longer applies)\b|撤銷|撤回|廢止|不再適用|作廢|取消(?:先前|上述|之前|原本|原有)?(?:的)?(?:審查|發布|發佈|政策|規則|決策)/i.test(m.content))) return history
  const sent = isolate ? session?.recall(query.subject, ['Architecture']) : mark.summary.sent
  if (!sent) return history
  const point = (p: { source: number; line: number }) => '[m' + p.source + ' L' + p.line + ']'
  const notice = guarded && decision.answer === 'UNKNOWN' ? unknownNotice + '\n' : ''
  const note = notice + 'User rule lookup (no tool permissions): ' + query.subject + ' | ' +
    (query.action === 'review' ? 'bypass review' : 'publish') + ' = ' + decision.answer +
    ' | rule ' + point(decision.source) + ' | phases ' + point(decision.domain)
  // Only the matched, source-linked architecture line can supply a contract.
  // No matching against a model reply or a lookup string supplied by the user.
  if (mixed && onVerified && (decision.answer === 'YES' || decision.answer === 'NO' || decision.answer === 'UNKNOWN')) {
    const rows = sent.split('\n')
    // recall() validates the match internally and returns the neutral source row.
    const header = 'Subject [NEUTRAL] ' + query.subject + ' | Architecture'
    const i = rows.indexOf(header)
    const match = i >= 0 && rows.lastIndexOf(header) === i &&
      /^\[m(\d+) L(\d+)\] (.+)$/.exec(rows[i+1] ?? '')
    if (match && evidence.currentSources?.some(l => l.topic === 'Architecture' &&
        l.at.source === Number(match[1]) && l.at.line === Number(match[2]))) {
      const message = source[Number(match[1])-1]
      const prefix = query.subject + ' — '
      if (message?.role === 'user' && !message.attachments?.length &&
          message.content.split(/\r?\n/)[Number(match[2])-1]?.trim() === match[3] && match[3].startsWith(prefix)) {
        onVerified(Object.freeze({subject:query.subject, action:query.action, phase:query.phase,
          architecture:match[3].slice(prefix.length), gate:decision.answer}))
      }
    }
  }
  const view = [...history]
  view[from] = { ...mark, summary: { ...mark.summary, sent } }
  view[at] = { ...user, content: user.content + '\n' + note }
  return view
}
