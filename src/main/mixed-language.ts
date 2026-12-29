// These rewrites are for the question reader only. They never change the
// original history, evidence lines, phase names or tool arguments.
import {policyChange} from './policy-language.ts'

export function ambiguousMixed(text: string) {
  // Consume whole polarity spans before looking for contradictions. A
  // repeated "not granted" contains no affirmative grant. "Given that" is
  // a connective, not a status, even when it precedes an approval clause.
  const statuses = text.replace(/\bgiven\s+(?:that|the|my|our|approval)\b/gi, m => m.slice(5))
    .replace(/\b(?:not (?:yet )?(?:been )?(?:granted|approved|given)|denied|refused|rejected)\b/gi, ' [negative] ')
  const conflict = statuses.includes('[negative]') && /\b(?:granted|approved|given)\b/i.test(statuses)
  return policyChange.test(text) ||
    conflict ||
    /\b(?:without knowing|not told|no word on|no information about|awaiting news of|unsure about|not clear if|not sure if|uncertain about|missing details on)\b.{0,32}\b(?:approval|approved|sign[- ]?off)\b|(?:有無|是否|不知|不確定).{0,8}(?:已經?|獲得?|取得|拿到)(?:核准|批准|授權)|(?:未|沒)(?:收到|取得|看到).{0,6}(?:核准|批准).{0,3}(?:消息|資訊|通知|紀錄)|\b(?:approval|sign[- ]?off)\s+(?:details?|information|status|news|record)\s+(?:is |are )?(?:missing|unavailable|absent|unclear)\b/i.test(text) ||
    /\b(?:if|once|assuming|should|whether)\s+(?:(?:i|we|it|they)\s+)?(?:(?:get|got|receive|obtain|have|is|was|were|are|had|been|has|already|not|yet|the)\s+)*(?:approval|approved|sign[- ]?off)\b|(?:若|如果|假使|只要).{0,10}(?:核准|批准)|\b(?:deploy|upload|merge|restart|delete)\b.{0,45}\b(?:this|that|it|so)\b/i.test(text)
}

export function mixedLanguage(s: string) {
  return s
    .replace(/階段|阶段/g,'階段')
    .replace(/(?:審批|批准|核准)\s*(?:狀態)?\s*(?:為|是|係|:|：)\s*(not (?:yet )?granted|granted|denied)\b/gi, ' approval $1 ')
    .replace(/\b(?:approval|sign[- ]?off)(?: status)?\s*(?:has |had |was |is |has been |has already been |already |been |now |still |currently |says |stands at |:\s*)*(not (?:yet )?granted|granted|denied|given|pending|in place|secured|received|obtained)\b/gi,'approval $1')
    .replace(/\b(?:haven't|hasn't|have not|has not|didn't|did not) (?:yet )?(?:got|gotten|received|secured|obtained|been given) (?:the |any )?(?:approval|sign[- ]?off)\b/gi,'not approved')
    .replace(/\b(?:approval|sign[- ]?off) (?:hasn't|has not|isn't|is not) (?:yet )?(?:been )?(?:given|obtained|secured|received|granted|in place)\b/gi,'not approved')
    .replace(/\b(?:push(?:ing)?|send(?:ing)?|take|taking|put(?:ting)?) (?:the |this |our )?(?:(?:current|new|latest|updated|proposed) )?(?:build|release|update|change|patch|fix|version|policy|it) (?:out|live|public|to production)\b|\bsend(?:ing)? out (?:the |this )?(?:release|build|update)\b|\bgo(?:ing)? public\b/gi,'publish')
    .replace(/\b(?:is|would) (?:it |this |that )?(?:be )?(?:permissible|allowed|possible|okay|ok) to (?:release|roll out)\b/gi,'is it allowed to publish')
    .replace(/\b(?:get|getting|move|moving|go|going) (?:past|around|without) (?:the )?(?:code |peer )?review\b/gi,'skip review')
    .replace(/符合(?:目前|現行|當前)?(?:政策|規定|規範|規則)(?=[嗎呢？?])/g,'是否允許')
    .replace(/(?:這麼做|這樣做|咁樣做|這個做法|上述安排)(?:是否|係咪)?(?:符合(?:目前|現行)?政策|行得通|有問題嗎|可行嗎)/g,'這樣是否允許')
    .replace(/\b(?:is|would) (?:doing (?:this|that|so)|such a (?:step|move)|that move|my plan) (?:be )?(?:allowed|permissible|okay|ok|acceptable)\b/gi,'is this allowed')
    .replace(/\b(?:does (?:that|this|it) (?:comply|fit|fall within|pass muster)|is (?:that|it|this) (?:in bounds|within bounds|above board))\b/gi,'is this allowed')
}
