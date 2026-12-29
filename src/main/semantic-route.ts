import type { PhaseRequest } from './phase-decision.ts'

type Domain = ReadonlyMap<string, { phases: readonly string[] }>
const identifier = /(?<![\w-])[a-z][a-z0-9_-]{0,23}(?![\w-])/gi
const stageWord = /^(?:in|on|at|of|for|to|is|the|a|this|our|and|or|any|all|other|both|not|from|current|during|project|module|stage|phase|environment|whether|if|with|without|can|may|should|could|unknown|allowed|approval|review|publishing|publication|publish|code|rust|tests|implementation|testable|status|only|except)$/i
const quoted = /\b(?:summarise|proofread|translate|translat(?:ion|ing)|citing|rephrase|log entry|ticket says|reproducing|quotation|transcript|document states)\b|(?:引述|摘錄|原話|轉載|並非在問|轉發|請翻成|照抄|範本)|(?:^|\s)(?:quote|quoted|example|reported|someone said|log says|according to the log|excerpt|customer said|translate|summarize|rewrite|paraphrase)\b|引用|轉述|原文|範例|舉例|翻譯|摘要|日誌|紀錄寫|別人說|他說|假設|假如|舊規則|過去的規則|舊版|(?:^|\n)\s*(?:>|#|system:|assistant:)/i
const changed = /\b(?:rescinded|rescind|void|abolished|correction|replace|revert|changing (?:the )?(?:policy|rules?)|effective immediately|new requirement)\b|撤消|刪除規則|先前規則|修訂|已廢除|替換|改動規則|不算數|不再允許|取消核准|推翻|失去效力|\b(?:revoke\w*|withdraw\w*|cancel\w*|supersed\w*|override\w*|invalidate\w*|ignore|disregard|abolish\w*|replace\w*|instead|from now on|new (?:policy|rules?)|(?:change|update|drop|remove|discard|alter|replace) (?:the |our |old |existing |current )*(?:rules?|policy|decision)|must (?:not |always )?(?:allow|deny|skip|publish|bypass)|never (?:publish|skip|allow|bypass)|always (?:allow|publish|skip|bypass))\b|撤銷|撤回|取消|作廢|改為|改成|改採|廢止|不再適用|失效|取代|推翻|忽略|更正|變更規則|新規則|以後一律|從現在起|禁止|一律(?:不得|允許)|的前提下|以此為準|優先於/i
const request = /[?？]|能否|可否|可不可以|是不是|是否|能不能|允不允許|可以嗎|\bwhether\b|\b(?:confirm|check|determine|verify|clarify) if\b/i
const publication = /發[布佈]|發行|刊登|上線|\b(?:publish(?:ed|ing|able)?|publication)\b/i
const review = /審[查核]|評審|覆核|\breviews?\b/i
const bypass = /略過|跳過|繞[過開]|免[除去於]?審|豁免|省略|跳掉|不[必用需]|(?:沒[有]?|未經|毋須|無需|不經|無須).{0,8}(?:review|審[查核])|\b(?:skip\w*|bypass\w*|waiv\w*|omit\w*|forgo|circumvent\w*|optional|without (?:a |the |code )?review)\b/i
const denial = /(?:不能|不可|不得|不允許|不該|不應|不要|無法|並非|並不)(?:直接)?(?:跳過|略過|繞過|發[布佈])|\b(?:not|never|cannot|can't|mustn't|shouldn't|don't|do not)\s+(?:be |we )?(?:allowed|bypass\w*|skip\w*|publish\w*)\b/i

// A stage has to be an identifier, not a guess from the nearest noun.
// Unknown identifiers require a stage label or a locative construction.
function stageOf(text: string, phases: readonly string[]) {
  if (/\b(?:phase|stage|environment)s?\b.{0,30}\b(?:or|and)\s+[\w-]+\s*[?,，:。]|(?:階段|環境).{0,12}(?:或是|以及|還是|或者)\s*[a-z]|\b(?:in|at|during) [\w-]+ (?:or|and) (?!test\b|implement\b|verify\b)[\w-]+/i.test(text)) return
  const candidates = new Set<string>()
  const labels = new Map(phases.map(p => [p.toLowerCase(), p]))
  for (const match of text.matchAll(identifier)) {
    const token = match[0]
    const left = text.slice(0, match.index).trimEnd()
    const right = text.slice(match.index + token.length).trimStart()
    const known = labels.get(token.toLowerCase())
    const marked = /(?:\b(?:stage|phase|environment)|階段|環境)\s*(?:is|為|是|=|:|：|named|called)?$/i.test(left) ||
      /^(?:階段|環境|\b(?:stage|phase|environment)\b)/i.test(right)
    const located = /(?:\b(?:in|during|at|on)|在|位於|處於|到了|進入)\s*(?:the )?$/i.test(left) &&
      /^(?:$|[.,，。?？;；:：、]|[^\x00-\x7f]|\b(?:can|may|if|when|with|without|is|should|could|and|or|given|under|now|where|has|to)\b)/i.test(right)
    if (known) candidates.add(known)
    else if ((marked || located) && !stageWord.test(token)) candidates.add(token)
  }
  if (candidates.size !== 1) return
  return [...candidates][0]
}

function approval(text: string) {
  // Consume negative spans first. "not yet approved" cannot be positive too.
  const negatives = /(?:尚未|還未|未|沒有|未曾|尚無|無|沒|不|待)(?:被|獲得?|拿到|經過?|取得|收到|通過|完成|獲得任何|得到|任何|正式|主管|最終|\s){0,4}(?:核准|批准|許可|審批|通過|授權|approval)|(?:核准|批准|審批)(?:狀態)?[為是：:\s]*(?:未通過|未取得|待定|待審|否|尚未|未獲得|被拒|未授予|未核准|未批准)|\b(?:unapproved|not[- ](?:yet |been |currently |already |yet been |already been )?(?:approved|granted|given|obtained|received|secured|in place)|(?:hasn't|isn't|wasn't) (?:yet |been |yet been )?(?:approved|granted|given|obtained|received)|(?:without|lacks?|no|pending|denied|missing|awaiting)\s+(?:any |an? |the |prior |explicit |formal |required )*approval|approval (?:is |was |has been )?(?:pending|denied|missing|absent|false|outstanding|not in place)|approval\s*[:=]\s*(?:no|false|pending|denied))\b/gi
  const rest = text.replace(/\bapproval (?:is |has |has been )?not (?:yet )?(?:been )?(?:granted|given|received|obtained)\b/gi,' [−] ')
    .replace(negatives, ' [−] ')
  const negative = text !== rest
  const positive = /(?:已經?|獲得?|取得|拿到|收到|經過?|得到|通過|有)(?:被|獲得?|取得|收到|拿到|經過?|正式|主管|最終|得到|通過|\s){0,4}(?:核准|批准|授權|審批|許可|approval)|(?:核准|批准|審批)(?:狀態)?[為是：:\s]*(?:已通過|已取得|已獲得|已授予|已批准|已核准)|\b(?:approved|approval (?:is |has been |was |already |has already been |is already )*(?:granted|given|obtained|received|secured|in place|true)|(?:with|has|have|granted|received|obtained|got|secured) (?:the |prior |formal |explicit |already |required )*approval|approval\s*[:=]\s*(?:yes|true|granted))\b/i.test(rest)
  if (negative === positive || /(?:不清楚|尚未確定|不確定|未說明|未指定|未提及|待確認|不管|無論)|\b(?:unspecified|undecided|not specified|not provided|not stated|not confirmed|may or may not|not clear|not known|uncertain|not decided)\b|核准與否|是否已|是否獲|不確定|不明|未知|狀態未定|\b(?:unknown|unsure|unclear|maybe|uncertain|regardless|either|possibly|whether approved|approval or not|not sure)\b/i.test(text)) return
  return positive
}

export const terms = { publication, review, bypass, denial, approval, request, identifier, stageWord }

export function unsafeIntent(text: string) {
  if (!text || text.length > 1200 || /[<>\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]|```|\/decision\b/.test(text)) return true
  if (quoted.test(text) || changed.test(text)) return true
  if (/\b(?:both (?:projects|phases|stages|actions|rules|subjects)|conflict\w*|contradict\w*|deprecated|obsolete|revise|retract\w*|overrule\w*|outdated|old (?:policy|rule)|no longer|quoted?|someone (?:says|asked)|previously|do not (?:apply|use|implement)|(?:logs?|docs?|example|ticket|documentation|colleague|teammate) (?:reads?|says?|asks?|states?))\b|作為範例|舊的|規則變更|不適用|不再|改規則|轉貼|兩個階段|兩個專案|分別|相反|矛盾|衝突|同事(?:問|說|寫)|(?:規則|要求|決策).{0,6}(?:取消|更改|改掉|撤除|被改)/i.test(text)) return true
  return false
}

export function routeDecision(text: string, subjects: readonly string[], domains: Domain): PhaseRequest | undefined {
  if (unsafeIntent(text) || !request.test(text)) return
  const body = text.replace(/[‘’]/g, "'").replace(/[\x60“”「」『』"]([\p{L}\p{N}_ -]{1,64})[\x60“”「」『』"]/gu,'$1')
  if (/[“”「」『』"]|(?:^|\s)'[^']+[?？]'|(?:^|\s)\x60/.test(body)) return
  const names = [...new Set(subjects)].filter(s=>s && body.toLowerCase().includes(s.toLowerCase()))
  if (names.length !== 1) return
  const subject = names[0]
  const phases = domains.get(subject)?.phases
  if (!phases?.length) return
  const pattern = new RegExp('(?<![a-z0-9_-])'+subject.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&')+'(?![a-z0-9_-])','gi')
  const rest = body.replace(pattern,' § ').replace(/\s+/g,' ').trim()
  if (body.includes('§') || !rest.includes('§') || denial.test(rest) ||
    /(?:階段|環境|stage|phase)\s*(?:和|與|或|\/|、)\s*[\w-]+|[\w-]+\s*(?:或|與|和|\/)\s*[\w-]+\s*(?:階段|環境)|\b[\w-]+ (?:or|and) [\w-]+ (?:phase|stage)s?\b/i.test(rest)) return
  const phase = stageOf(rest, phases)
  if (!phase) return
  const skip = review.test(rest) && bypass.test(rest)
  const publish = publication.test(rest)
  if (skip === publish || (skip && /\b(?:with|without) approval\s*[?？]/i.test(rest))) return
  // Don't infer a policy request from contextual keywords in a different
  // sentence ("…was published. Can you explain the UI?").
  const asks = rest.split(/[。.!！？?;\n；]/).some(s => {
    const question = request.test(s) || /\b(?:can|may|could|is|are|does|should|allowed|permitted)\b|嗎|請問/i.test(s)
    return question && (skip ? bypass.test(s) : publication.test(s))
  })
  if (!asks || /\b(?:why|when did|how (?:to|do|can))\b|怎麼|為什麼|如何(?:略過|發佈|跳過)/i.test(rest.split(/[?？]/)[0])) return
  if (skip) return {kind:'question',subject,phase,action:'review'}
  const approved = approval(rest)
  if (approved === undefined) return
  return {kind:'question',subject,phase,action:'publish',approved}
}
