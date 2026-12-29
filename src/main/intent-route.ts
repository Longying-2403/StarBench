import type { StoredMessage } from '../shared/types.ts'
import type { PhaseRequest } from './phase-decision.ts'
import { ambiguousMixed, mixedLanguage } from './mixed-language.ts'
import { terms, unsafeIntent } from './semantic-route.ts'
import { policyLanguage, implementation } from './policy-language.ts'

type Domains = ReadonlyMap<string, { phases: readonly string[] }>
type Intent = { kind: 'question', query: PhaseRequest } | { kind: 'missing' | 'reject' }
const missing = { kind: 'missing' } as const
const reject = { kind: 'reject' } as const

// Look at the entire message before splitting. A patch request must not
// hide a correction, two actions, a second subject, or conflicting status.
const change = /\b(?:(?:must|shall|now|always|never|henceforth) (?:be |not )?(?:skip|bypass|allow|permit|publish|require|deny|forbid)|(?:policy|rule|approval) (?:has |is |was )?(?:been )?(?:changed|updated|revoked|withdrawn)|(?<!policy |rules |we |they |you |I )(?:allow|deny|forbid|ban) (?:all |any )?(?:publishing|publication|bypass|skipping)|only during|every phase except|rule change|no longer|amend|mandate|new default)\b|訂為|調整規則|修改規則|廢除|一律|必須|不得|應改|不准|改用|改回|只准|新政策|原政策|舊政策|作為規則|更新(?:規則|政策)|(?:規則|政策).{0,6}(?:更新|調整|更改|撤回|生效)|(?<!請問|是否|可否)現在允許/i
const engineering = /\b(?:implement\w*|cod(?:e|ing)|tests?|testing|patch\w*|write|add|unit tests?|coverage|changes?|enforce|build|run|ship the fix|wire|cover|refactor)\b|實作|實現|實裝|套用|測試|程式|代碼|修補|補丁|寫進|落實|加測|驗證/i
const referent = /\b(?:it|that|this|such|so|doing (?:that|so)|the (?:action|operation|request|above|latter)|proceed|go ahead)\b|這|呢個|此|該|那|上述|前述|能否|可否|是否|可以嗎|行嗎/i
const permission = /\b(?:allow\w*|permi(?:t\w*|ssion)|okay|ok|acceptable|possible|eligible|legal|authori[sz]ed|valid|can|may|could|allowed|proceed|go ahead|do (?:it|this|that|so)|fine|compliant|supported|right to)\b|許可|允許|可行|可以|能否|可否|能不能|准許|放行|行不行|行嗎|合規|批准|有權|能不|是否能|是否可|能夠|能直接|容許|符合|可不可以/i
const indirect = /\b(?:whether|(?:check|clarify|find out|tell me|know|verify|determine|see|confirm|wondering|advise) if)\b|是否|可否|能否|可不可以|能不能|允不允許|行不行|想確認|請確認|是不是/i
const multiple = /\b(?:both|either|two) (?:actions|projects|stages|subjects|phases)|(?:階段|環境)\s*(?:和|或|與|以及|、|\/)\s*[a-z]|[\w-]+\s*(?:和|或|與|、|\/)\s*[\w-]+\s*(?:階段|環境)|\b[\w-]+ (?:or|and) [\w-]+ (?:phases?|stages?)\b/i
const nonStage = /^(?:maintenance|permission|action|question|testing|test|tests|writing|practice|advance|place|effect|mind|fact|detail|general|source|particular|addition|our|which|where|when|here|already|has|does|do|please|would|will|we|it|there|being|now|specifically|under|that|these|patch|a|work|both|check|implementation|change|policy|logic|rules?|currently|asking|given|need|project|component|app|version|team|use|english|chinese|function|unit|implement|verify|allow|allows)$/i

function phaseOf(text: string, phases: readonly string[], expanded = false, mixed = false) {
  const candidates = new Set<string>()
  const known = new Map(phases.map(p => [p.toLowerCase(), p]))
  for (const m of text.matchAll(terms.identifier)) {
    const word = m[0]
    const before = text.slice(0, m.index).trimEnd()
    const after = text.slice(m.index + word.length).trimStart()
    const found = known.get(word.toLowerCase())
    const labeled = /(?:\b(?:phase|stage|environment)|階段|環境)\s*(?:is|為|是|=|:|：|named|called)?$/i.test(before) ||
      /^(?:階段|環境|\b(?:stage|phase|environment)\b)/i.test(after)
    const located = /(?:\b(?:in|on|during|at|for)|在|位於|到了|進入)\s*(?:the )?$/i.test(before) &&
      !/\b(?:look\w*|work\w*|focus\w*|check\w*|ask\w*) (?:at|on|for)$/i.test(before) &&
      /^(?:$|[.,，。?？;；:：、]|[^\x00-\x7f]|\b(?:can|may|if|when|with|without|is|should|could|and|or|given|under|now|where|has)\b)/i.test(after)
    const besideSubject = /§\s*(?:的|at|in|on|during)?$/i.test(before) && /^[,，:：。]/.test(after)
    if (mixed && !found && /^(?:devs?|you|me|today|developers?|another|more|work|someone|whether|now|sure|release|fix|implementing|wiring|progress|live|mine|one|help|clarity|advice|this|implement|approval|it|that|something|granted|not|out|doing|itself|going|yes|no|what|where|asking|checking|engineering|teammate|logic|changes?|a|an)$/i.test(word) && !labeled) continue
    if (expanded && !found && /^(?:permitted|permit|allowed|asking|confirm|reviewing|should|stage|its|wants|covers?|runs?|given|can|published|publish|code|place|scope|effect|terms|approval|coverage|unit|policy|rule|according|have|currently|any|my|me|us|them|want|needs?|including|requiring|with|by|where|under|during|all|people|both|using|would)$/i.test(word)) continue
    if (found || ((located || labeled || besideSubject) && !terms.stageWord.test(word) && !nonStage.test(word))) {
      if (/^(?:(?:and|or)\s+(?!test|implement|add|write|verify|check|confirm|run|need|please|patch|code|want|cover|would|include|validate|make|enforce|asking|we\b|I\b)[\w-]+|(?:[\/或與、]|和)\s*[\w-]+)/i.test(after)) return
      candidates.add(found ?? word)
    }
  }
  if (candidates.size === 1) return [...candidates][0]
}

function approvalState(text: string) {
  if (/\b(?:conflicting|disputed|unknown|unspecified|uncertain|unconfirmed|unclear|not sure|not known|whether (?:we have |it is )?approved)\b|不確定|尚未確認|核准與否|尚不清楚|未知|不明|矛盾|衝突|未說明|是否已/i.test(text)) return
  // Normalize mixed-language status phrases before consuming negative spans.
  const normalized = text
    .replace(/(?:尚未|還沒|未|沒有|未曾|尚無|未被)(?:獲得?|拿到|通過|得到|取得|收到|給予)?(?:發[布佈]|正式)?(?:核准|批准|許可|授權|獲准|准許|放行|通過審批|批下來)/g, ' not approved ')
    .replace(/(?:已經?|獲得?|取得|得到|拿到|收到|有)(?:獲得?|取得|拿到|獲|經過|收到)?(?:正式|發[布佈])?(?:核准|授權|批准|許可|准許|獲准)/g, ' approved ')
    .replace(/\b(?:approval|permission|sign[- ]?off)\b\s*(?:狀態|目前|現在|已經|已|是|為|：|:|\s)*\b(not (?:yet )?granted|granted|denied)\b/gi,' approval $1 ')
    .replace(/(?:已經?|獲得?|核准是|批准是|為)\s*granted\b/gi, ' approved ')
    .replace(/\b(?:permission|sign[- ]?off)(?: to publish)?\b/gi, 'approval')
    .replace(/\bapproval (?:has )?(?:already )?been /gi, 'approval ')
    .replace(/\b(?:was|has been|is) denied\b/gi, 'not approved')
  return terms.approval(normalized)
}

const skips = (s: string) => (terms.review.test(s) || /審閱|審議|審批|審核流程/.test(s)) &&
  (terms.bypass.test(s) || /免去|跳開|避開|不用經過|毋需|跳過|略去|豁免|免除|不走|跳出|省去|\b(?:avoid\w*|sidestep\w*|forego\w*|forgo\w*|dispense with|opt out of)\b/i.test(s))
const publishes = (s: string) => terms.publication.test(s) || /出版|發版|釋出|\b(?:releasing|released|(?:to|can we|may we|we can|we may) release)\b/i.test(s)

export function intentOf(text: string, subjects: readonly string[], domains: Domains, expanded = false, mixed = false): Intent {
  if (mixed && ambiguousMixed(text)) return reject
  if (unsafeIntent(text) || change.test(text.replace(/能不能|可不可以|允不允許/g,'是否')) || multiple.test(text)) return reject
  const body = text.replace(/[‘’]/g, "'").replace(/[\x60“”「」『』"]([\p{L}\p{N}_ -]{1,64})[\x60“”「」『』"]/gu,'$1')
  if (/[§“”「」『』"\x60]|(?:^|\s)'[^']+[?？]'/.test(body)) return reject
  const names = [...new Set(subjects)].filter(s => s && body.toLowerCase().includes(s.toLowerCase()))
  if (names.length !== 1) return names.length ? reject : missing
  const subject = names[0], phases = domains.get(subject)?.phases
  if (!phases?.length) return reject
  const pattern = new RegExp('(?<![a-z0-9_-])'+subject.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&')+'(?![a-z0-9_-])','gi')
  const original = body.replace(pattern,' § ').replace(/\s+/g,' ').trim()
  const rest = expanded ? policyLanguage(mixed ? mixedLanguage(original) : original) : original
  if (expanded && /\b(?:starting (?:now|today)|never again|effective (?:today|now)|make (?:it|review) mandatory|grant permission|with or without approval)\b|今後|永久|改規定|以後都|是否已獲核准|是否核准尚未|不論是否核准/i.test(original)) return reject
  if (!rest.includes('§') || terms.denial.test(rest.replace(/能不能|可不可以|允不允許/g,'是否')) || /怎麼|為什麼|如何(?:跳過|繞過)|\b(?:why|how (?:can|do|to)|when did)\b/i.test(rest)) return reject
  const review = skips(rest), publish = publishes(rest)
  if (review === publish) return review ? reject : missing
  if (expanded) {
    // Missing evidence of approval is different from explicit denial.
    if (publish && /(?:核准|批准|審批|許可)(?:的)?(?:資訊|信息|消息|紀錄|記錄|資料|狀態).{0,8}(?:未知|不明|沒提供|未提供|未說明|缺失)|(?:缺少|沒有|沒收到|沒有收到|未收到|未提供|不清楚|未附).{0,10}(?:核准|批准|許可|審批)(?:的)?(?:資訊|信息|資料|記錄|紀錄|狀態)|\b(?:no|without|lack(?:ing)?|missing) (?:any )?approval (?:status|info\w*|details|data|record)|\bapproval (?:status|information|details) (?:is |was )?(?:not (?:supplied|given|provided)|unspecified|missing|unknown)\b/i.test(original)) return missing
    if (/\b(?:stage|phase|environment)\b.{0,35}\b(?:unspecified|omitted|unstated|undefined|not specified|not given|not provided|not stated|not mentioned)\b|(?:階段|環境).{0,8}(?:未指定|未提供|不明|未說明|不指定|省略)/i.test(original)) return missing
  }
  const action = review ? skips : publishes
  // Retain question punctuation and factual antecedents. A request to add
  // tests cannot itself serve as a policy question.
  const parts = rest.match(/[^。.!！？?;；]+[。.!！？?;；]*/g) ?? []
  let antecedent = false, asks = false
  for (const line of parts) {
    const here = action(line)
    const refers = antecedent && (referent.test(line) || expanded && /\b(?:allowed|permitted|complies|passes muster|proceed|authorized)\b|這樣|上述|准許|放行|獲准|允許|符合規定/i.test(line))
    const question = indirect.test(line) || /[?？]/.test(line) || expanded && /請判斷|確認一下|請查明|請問|想請教|麻煩確認|請釐清|想知道|請幫我判斷|有沒有|允不允|\b(?:is (?:it|this|that) allowed|am i allowed|check legality)\b/i.test(line)
    const engineeringOnly = engineering.test(line) && !here && !/允許|許可|可行|放行|合規|准許|\b(?:allowed|permitted|okay|ok|valid|legal|possible|go ahead|proceed|acceptable|eligible)\b/i.test(line)
    if (question && (here || refers) && permission.test(line) && !engineeringOnly) asks = true
    if (here) antecedent = true
    else if (expanded && implementation.test(line) && !/\b(?:delete|remove|restart|deploy|upload|merge|approve)\b|刪除|重啟|部署|合併|改版/i.test(line)) continue
    else if (!refers && !/approval|granted|approved|核准|批准|授權|階段|\b(?:stage|phase)\b/i.test(line)) antecedent = false
  }
  if (!asks) return reject
  const phase = phaseOf(mixed ? original.replace(/阶段/g,'階段') : original, phases, expanded, mixed)
  if (!phase) return missing
  if (review) return {kind:'question',query:{kind:'question',subject,phase,action:'review'}}
  const approved = approvalState(rest)
  if (approved === undefined) return missing
  return {kind:'question',query:{kind:'question',subject,phase,action:'publish',approved}}
}

// Punctuation alone cannot make a mixed correction safe. The frozen
// narrative extractor ignores whole lines containing a question mark.
export function mixedCorrection(text: string) {
  return /[?？]/.test(text) && (change.test(text) ||
    /\b(?:revoke|cancel|withdraw|discard|supersede|replace|ignore|invalidate|overrule)\w*\b|撤銷|取消|作廢|撤回|廢止|改為|改成|變更規則|推翻|更正|忽略/i.test(text))
}

export function intentPrefix(history: readonly StoredMessage[], subjects: readonly string[], domains: Domains, cited: Set<number>) {
  return history.map((m,i) => {
    if (m.role !== 'user' || m.attachments?.length || cited.has(i+1) || /[\r\n]/.test(m.content)) return m
    if (/(?:^|[.!?。！？;；])\s*(?:allow|deny|require|skip|bypass|publish|forbid|ban|now |always |from |do not |停用|啟用|允許|要求|禁止|跳過|略過|核准|不再|今後|以後)/i.test(m.content)) return m
    if (!indirect.test(m.content) || intentOf(m.content,subjects,domains).kind !== 'question') return m
    // Mask only the old question in this source reader. currentEvidence
    // must still reproduce all cited lines exactly or the read fails.
    return { ...m, content:'' }
  })
}
