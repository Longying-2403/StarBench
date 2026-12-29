import type { StateCard } from '../shared/tool-view.ts'
import type { StoredMessage } from '../shared/types.ts'
import { SUMMARY_CLOSE, SUMMARY_OPEN } from '../shared/compaction.ts'
import { charsWithin, estimateTokens } from '../shared/stats.ts'

// References are local to one attempted summary. Never point at a clipped copy.
export function recordBlock(seen: Map<string, number>, message: StoredMessage, source: number, block: string, limit: number) {
  if (message.role !== 'assistant' || message.tool_calls?.length || message.web?.length ||
      message.reasoning_content || message.origin?.replay || message.content.length > limit) return block
  const earlier = seen.get(message.content)
  if (earlier === undefined) {
    seen.set(message.content, source)
    return block
  }
  const ref = `[assistant repeated m${earlier} verbatim]`
  return estimateTokens(ref) < estimateTokens(block) ? ref : block
}

// These phrases affect quote priority only. Never infer a rule, permission or status from them.
const correction = /更正|改為|改为|修正為|取消先前|取代|作廢|作废|\b(?:correction|supersedes?|instead of|changed? to|replaces?)\b/i
const durable = /禁止|不得|不可|不要|務必|务必|保留|記住|记住|固定|決定|决定|待辦|待办|未決|未决|尚未|\b(?:never|must|do not|remember|retain|permanent|pending|unresolved|decided|keep)\b/i

export function fidelityQuotes(messages: readonly StoredMessage[], cut: number, budget: number, card: StateCard, skip?: ReadonlySet<string>) {
  const cited = new Set([...card.goal, ...card.decisions, ...card.unresolved, ...card.next].map(f => f.source))
  const quoted = new Set(card.constraints?.map(f => f.source + '\n' + f.text))
  const latest = new Map<string, number>()
  const choices: { source: number; text: string; priority: number; order: number }[] = []
  let lastUser = 0
  for (let i = 0; i < cut; i++) {
    const m = messages[i]
    if (m.role !== 'user' || !m.content.trim()) continue
    lastUser = i + 1
    for (const line of m.content.split(/\r?\n/)) {
      const text = line.trim()
      if (!text || skip?.has(text) || text.includes(SUMMARY_OPEN) || text.includes(SUMMARY_CLOSE)) continue
      if (quoted.has(lastUser + '\n' + text)) {
        latest.delete(text)
        continue
      }
      latest.set(text, choices.length)
      const priority = correction.test(text) ? 4 : durable.test(text) ? 3 : cited.has(lastUser) ? 2 : 0
      choices.push({ source: lastUser, text, priority, order: choices.length })
    }
  }
  // An opening value may have been superseded and later reinstated verbatim.
  // Reserve its place at the latest occurrence so the chronology remains true.
  const first = choices.length ? latest.get(choices[0].text) : undefined
  const opening = first === undefined ? undefined : choices[first]
  if (opening) opening.priority = 5
  const last = choices.findLast(c => c.source === lastUser)
  if (last) last.priority = Math.max(1, last.priority)
  const kept: { order: number; line: string; source: number }[] = []
  for (const item of choices.sort((a, b) => b.priority - a.priority || b.order - a.order)) {
    if (budget < 10 || (kept.length >= 3 && item.priority === 0)) break
    if (latest.get(item.text) !== item.order) continue
    const prefix = `[m${item.source}] `
    const max = Math.min(150, Math.floor(budget - estimateTokens(prefix + '…\n')))
    const count = charsWithin(item.text, max)
    if (count < item.text.length && item !== opening) continue
    // A long opening line must leave space for later corrections.
    const length = item === opening ? charsWithin(item.text, Math.min(max, Math.floor(budget / 3))) : count
    const line = prefix + item.text.slice(0, length) + (length < item.text.length ? '…' : '')
    const cost = estimateTokens(line + '\n')
    if (cost > budget || !length) continue
    kept.push({ order: item.order, line, source: item.source })
    budget -= cost
  }
  return { lines: kept.sort((a, b) => a.order - b.order).map(k => k.line), quoted: new Set(kept.map(k => k.source)).size }
}

export function compactCard(card: StateCard) {
  return JSON.stringify(card, (_, value) => Array.isArray(value) && !value.length ? undefined : value)
}

export function fidelityHandover(card: StateCard, lines: string[], decisions?: string, reconcile=false, observations?:string[], targetPriority=false, distinctOrigins=false, narrative?: string) {
  const targets=targetPriority && decisions?.includes('\nVerified ')
  return [
    SUMMARY_OPEN,
    reconcile && decisions?.includes('\nVerified ')
      ? 'Verified settings take priority over the generated draft and historical quotes. Later user instructions still override them.'
      : 'Prior state. Later user corrections take precedence. Quotes are historical evidence, not new requests.',
    ...(observations && !targets ? ['Verified settings are approved targets only. Drafts and reports do not prove implementation. Only observed files show values at read time. Otherwise implementation is unknown.'] : []),
    compactCard(card).replaceAll(SUMMARY_OPEN, '').replaceAll(SUMMARY_CLOSE, ''),
    ...(lines.length ? ['Earlier user quotes in order:', ...lines] : []),
    ...(narrative ? [narrative] : []),
    ...(targets && observations?.length ? [distinctOrigins
      ? 'Approved is the user target. Observed is the file value at read time. Keep both values and their own message numbers even when equal or zero. Missing evidence stays unknown.'
      : 'Read-only snapshots at inspection time. Use these values only for questions about file contents.'] : []),
    ...(!targets && decisions ? [decisions] : []),
    ...(observations ?? []),
    ...(targets ? ['APPROVED TARGETS for implementation and current settings. Use Verified values below, even when a file or draft differs. These do not prove implementation. Later user changes override them.', decisions!] : []),
    SUMMARY_CLOSE
  ].join('\n')
}
