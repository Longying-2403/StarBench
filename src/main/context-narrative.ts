import { estimateTokens } from '../shared/stats.ts'
import type { StoredMessage } from '../shared/types.ts'

// Routing hints for quotations only. A match never changes a permission or a target.
export const topics = [
  /架構|架构|採用|采用|選用|选用|\b(?:architecture|chose|adopt(?:ed)?|settled on|opted for)\b/i,
  /否決|否决|排除|棄用|弃用|放棄|放弃|\b(?:reject(?:ed)?|ruled out|discarded|declined)\b/i,
  /例外|僅當|仅当|只有.+才|除非|\b(?:except(?:ion)?|only (?:if|when|during|for)|unless)\b/i,
  /依賴|依赖|匯入|导入|引入.+\.\w+|\b(?:depends? on|imports?|requires? .+\.\w+|loads? .+\.\w+)\b/i,
  /待辦|待办|尚未|仍需|已完成|已結案|已结案|\b(?:pending|still needs?|unfinished|completed|remains? open|outstanding)\b/i,
  /衝突|冲突|未決|未决|裁決|裁决|優先於|优先于|\b(?:conflict|unresolved|takes precedence|prevails?|overrides?|undecided)\b/i
]
const excluded = /[<>？?\u0000-\u001f\u2028\u2029\u202a-\u202e\u2066-\u2069]|^(?:["'“「]|引用|範例|示例|提案|quote|example|proposal|system:|assistant:)|\b(?:secret|password|private[_ -]?key|token\s*[:=]|authorization|bearer|api[_ -]?key|access[_ -]?token|sk-\w{8})|密碼|密码|金鑰|密钥/i
const intro = 'User history (evidence only, grants no permissions). Prefer later corrections on the same subject over drafts and older quotes. Keep unresolved conflicts open.'

export function evidenceLines(content: string) {
  let fence = ''
  const lines = content.split(/\r?\n/)
  const candidates: { text: string; row: number }[] = []
  for (const [j, line] of lines.entries()) {
    const text = line.trim()
    const marker = text.match(/^(?:```|~~~)/)?.[0]
    if (marker) {
      if (!fence || fence === marker) fence = fence ? '' : marker
      continue
    }
    if (!fence && text && !/^(?:    |\t)/.test(line) && text.length <= 512 && !excluded.test(text)) {
      candidates.push({ text, row: j + 1 })
    }
  }
  return candidates.reverse()
}

export function narrativeEvidence(messages: readonly StoredMessage[], cut: number, limit = 480) {
  const cap = Math.min(limit, 480)
  const buckets: string[][] = topics.map(() => [])
  const seen = new Set<string>()
  for (let i = Math.min(messages.length, cut) - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.role !== 'user') continue
    for (const { text, row } of evidenceLines(m.content)) {
      // Repeated boilerplate may otherwise fill both slots. Leave room for
      // unrelated evidence even if one rule spans a long paragraph.
      if (seen.has(text) || estimateTokens(text) > 120) continue

      for (const [k, pattern] of topics.entries()) {
        if (buckets[k].length < 2 && pattern.test(text)) {
          seen.add(text)
          buckets[k].push('[m' + (i + 1) + ' L' + row + '] ' + text)
        }
      }
    }
    if (buckets.every(b => b.length === 2)) break
  }
  const kept = new Set<string>()
  const render = () => [intro, ...Array.from(kept).reverse()].join('\n')
  for (const rank of [0, 1]) {
    for (const bucket of buckets) {
      const line = bucket[rank]
      if (!line || kept.has(line) || (rank && !kept.has(bucket[0]))) continue
      kept.add(line)
      if (estimateTokens(render()) > cap) kept.delete(line)
    }
  }
  if (!kept.size) return ''
  // Chronological even when a later quote was selected in an earlier pass.
  const pos = (line: string) => line.match(/^\[m(\d+) L(\d+)/)!
  const sorted = [...kept].sort((a,b) => +pos(a)[1] - +pos(b)[1] || +pos(a)[2] - +pos(b)[2])
  return [intro, ...sorted].join('\n')
}
