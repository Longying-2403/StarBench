import type { StoredMessage } from '../shared/types.ts'
import { phaseDomains, truthHeader, truthIntro } from './context-truth.ts'
import { scopeIntro, scopedHeader } from './context-scope.ts'
import { estimateTokens } from '../shared/stats.ts'
import { evidenceLines, topics } from './context-narrative.ts'

type Point = { source: number; line: number }
type Entry = { at: Point; text: string; previous?: Point }
const labels = ['Architecture','Latest rejection','Exception','Dependency','Work','Conflict']
const tentative = /\b(?:maybe|consider|propos\w*|suggest\w*|draft|might|would|could|hypothetical|example|reported|suppose)\b|提議|建議|提案|草案|考慮|假設|可能|例如|轉述/i
const intro = 'Current user evidence by subject. Prefer these lines to drafts and old quotes. Preserve conditions, dependency direction and unresolved disputes. Later user updates win. No permissions granted.'

// A topic alone does not identify a subject. Require an explicit scope or
// named subject, and avoid collapsing simultaneous edges or unrelated jobs.
function route(text: string) {
  const parts = /^(.{1,64}?)(?:\s+[—–]\s+|[：:]\s*)(.+)$/u.exec(text)
  const clause = parts?.[2] ?? text
  const scope = parts?.[1].trim()
  const topic = topics[5].test(clause) ? 5 : topics.findIndex(re => re.test(clause))
  if (topic < 0 || tentative.test(text)) return
  let subject = ''
  switch (topic) {
    case 0:
      subject = clause.match(/^(?:更正[， ]*)?(.{1,40}?)(?:架構|架构)/)?.[1] ??
        clause.match(/\bfor (?:the )?(?:new )?([\w .-]+?) architecture\b/i)?.[1] ??
        clause.match(/^([\w .-]+?) (?:architecture|adopted|chose)\b/i)?.[1] ?? ''
      break
    case 1:
      if (!/(?:否決|否决|排除|rejected|ruled out|declined|discarded)/i.test(clause)) return
      subject = clause.match(/^(.+?) (?:rejected|ruled out|declined|discarded)\b/i)?.[1] ?? ''
      break
    case 2:
      subject = clause.match(/^(.+?) (?:only (?:during|if|when|for)|in every .+? except|unless)\b/i)?.[1] ??
        clause.match(/(?:才可|一律可)([^，。]+)/)?.[1] ?? ''
      break
    case 3:
      if (!/唯一.{0,5}依[賴赖]|\bsole (?:direct )?dependency\b/i.test(clause)) {
        subject = clause.match(/^(.+?) (?:depends on|imports|匯入|依賴)/i)?.[1] ?? ''
        if (!subject || !/唯一|取代|改為|\b(?:only|instead|replaces?)\b/i.test(clause)) return
      }
      break
    case 4:
      subject = clause.match(/^(.+?) 的 /)?.[1] ?? clause.match(/^(.+?) \S+ is completed\b/i)?.[1] ?? ''
      if (!subject && !/唯一|改為|\b(?:sole|only|instead|replaces?)\b/i.test(clause)) return
      break
    case 5:
      subject = clause.match(/^(.+?)(?:衝突|冲突)/)?.[1] ??
        clause.match(/^conflict between (.+?)(?: [–—] | is | remains |$)/i)?.[1] ?? ''
      if (!subject && !/裁決|裁决|未決|未决|unresolved|prevails?|takes precedence|undecided/i.test(clause)) return
      break
  }
  if (!scope && (!subject || /^(we|i|they|this|the|我們|我们)$/i.test(subject))) return
  if (!scope && (topic===1 || topic===2 || topic===4)) return
  return { topic, key: JSON.stringify([scope ?? '', topic, subject]) }
}

export function currentEvidence(messages: readonly StoredMessage[], cut: number, limit=480, scoped=false, truth=false) {
  const groups = new Map<string, Entry>()
  const byTopic: Entry[][] = labels.map(() => [])
  const fallback: Entry[] = []
  const skip = new Set<string>()
  for (let i = Math.min(cut,messages.length)-1; i>=0; i--) {
    const m = messages[i]
    if (m.role !== 'user') continue
    for (const {text,row} of evidenceLines(m.content)) {
      if (estimateTokens(text)>120 || !topics.some(re=>re.test(text))) continue
      const at = {source:i+1,line:row}
      const match = route(text)
      if (!match) {
        if (!tentative.test(text) && fallback.length<6 && !fallback.some(e=>e.text===text)) fallback.push({at,text})
        continue
      }
      const active = groups.get(match.key)
      if (active) {
        active.previous ??= at
        skip.add(text)
      } else if (byTopic[match.topic].length<4) {
        const entry = {at,text}
        groups.set(match.key,entry)
        byTopic[match.topic].push(entry)
        skip.add(text)
      }
    }
  }
  const cap = Math.min(480,limit)
  const domains = truth ? phaseDomains(messages,cut) : undefined
  const lines = [domains ? truthIntro : scoped ? scopeIntro : intro]
  const links: {topic:string;at:Point;previous?:Point}[] = []
  function add(e:Entry,label:string) {
    const ref = '[m'+e.at.source+' L'+e.at.line+'] '+e.text
    const item = (domains ? truthHeader(e.text,label,domains) : scoped ? scopedHeader(e.text,label) : label)+'\n'+ref
    if (estimateTokens([...lines,item].join('\n'))>cap) return
    lines.push(item)
    if (label!=='Historical only') links.push({topic:label,at:e.at,previous:e.previous})
    skip.add(e.text)
  }
  for (let rank=0;rank<4;rank++) {
    for (const [k,list] of byTopic.entries()) if (list[rank]) add(list[rank],labels[k])
  }
  for (const e of fallback.reverse()) if (!skip.has(e.text)) add(e,'Historical only')
  return {text:lines.length>1?lines.join('\n'):'',links,skip}
}
