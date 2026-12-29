import {intentOf} from './intent-route.ts'
import {unsafeIntent} from './semantic-route.ts'
import {ambiguousMixed} from './mixed-language.ts'
import {implementation, strongQuestion} from './policy-language.ts'

type Domains = Parameters<typeof intentOf>[2]
const missing = {kind:'missing'} as const
const reject = {kind:'reject'} as const
export const unknownNotice = 'Verified unlisted phase. Keep UNKNOWN distinct from YES and NO.'

// A locative such as "for tomorrow" is not enough to extend a domain.
// Require a stage label or an identifier immediately beside the named subject.
function namedStage(text:string,subject:string,phase:string){
  if(!/^[a-z][\w-]{0,63}$/i.test(phase) ||
    /^(?:missing|unlisted|absent|unspecified|unknown|undisclosed|omitted|unavailable|uncertain|tomorrow|today|yesterday|please|yet|not|none|now|before|after|current|actual|target|name|is|remains|was|entirely|later|next|other|new|default|specific|listed|first|second|final|also|details)$/i.test(phase))return false
  const escaped=subject.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
  const id='(?<![\\w-])'+phase+'(?![\\w-])'
  const label='(?:\\b(?:stage|environment|phase)\\b|階段|阶段|環境)'
  const labeled=new RegExp(label+'\\s*(?:is\\s+|named\\s+|called\\s+|[=為是:：]\\s*)?'+id+'|'+id+'\\s*'+label,'i')
  const nearby=new RegExp(escaped+'\\s*(?:的|in\\s+|at\\s+|on\\s+|during\\s+|[,，:：]\\s*)?'+id+'(?=\\s*[,，:：。.!?？]|$)','i')
  return labeled.test(text)||nearby.test(text)
}

export function guardedIntent(text:string,subjects:readonly string[],domains:Domains){
  // The character pair 更正 can straddle 變更 and 正式. Normalize only
  // this noun phrase. Keep real corrections elsewhere in the same message.
  const wording=text.replace(/((?:這|該|此|那)(?:個|項)?)變更(?=正式(?:發[布佈]|上線|釋出))/g,'$1改動')
  if(unsafeIntent(wording)||ambiguousMixed(wording)||
    /\b(?:stage|phase|environment)\s+(?:is\s+)?(?:not known|uncertain|omitted|unspecified|not included|undetermined|not provided|missing)|未提供階段|不知.{0,4}階段|未說明階段|沒有指定階段/i.test(text))return reject
  const normalized=wording
    .replace(/^(?:(?:quick|short) )?(?:note|ticket|request|handoff) for (?:the )?(?:on-call|team|developers?|maintainers?)\s*:/i,'Request:')
    .replace(/\b(?:approval|sign[- ]off)(?: status)? (?:is |was |has been )?(?:recorded|marked|listed|shown|confirmed|reported|set) as (not granted|granted|denied|pending)\b/gi,'approval $1')
    .replace(/\b(?:approval|sign[- ]off) for (?:publish|publication|publishing) (?:is|was) (not granted|granted|denied)\b/gi,'approval $1 for publish')
    .replace(/\bmaking (?:the |this )?(?:build|release|patch|change|version) public\b/gi,'publishing')
    .replace(/\b(?:QA|engineering) (?:handoff|follow-up|note|ticket) for\b/gi,'request for')
    .replace(/\bfor the (?:sync job|retry logic|current sprint|implementation team)\b/gi,' ')
    .replace(/阶段/g,'階段')
  const answer=intentOf(normalized,subjects,domains,true,true)
  if(answer.kind!=='question'||answer.query.kind!=='question')return answer
  const {subject,phase}=answer.query
  if(!text.toLowerCase().includes(subject.toLowerCase()))return reject
  if(!domains.get(subject)?.phases.includes(phase)&&!namedStage(text,subject,phase))return missing
  return answer
}

// Older indirect questions may ask about a release without *stating*
// approval. They can be non-authoritative without being answerable.
// Require an explicit request plus a policy question, never a declaration.
export function priorInquiry(text:string,subjects:readonly string[],domains:Domains){
  if(!implementation.test(text)||!strongQuestion.test(text)||
    !/\b(?:whether|if)\b[^.?!]{0,80}\b(?:allowed|permissible|permitted|okay)\b|(?:是否|能否|可否).{0,18}(?:允許|准許|可行|合規)/i.test(text)||
    /\b(?:allowed|permitted|exempt|forbidden|may|cannot|shall|approved|denied|granted|except|only|unless|always|never)\b(?![.?!, ]*$)|(?:不准|例外|只能|已經核准|拒絕|應該)/i.test(text))return false
  if(!/\b(?:i (?:plan|intend) to|i(?:'m| am) planning to) publish\b|我(?:打算|計畫|想要)發[佈布]/i.test(text))return false
  const probe=(status:string)=>guardedIntent(text+' Approval '+status+'.',subjects,domains)
  const yes=probe('granted'), no=probe('denied')
  return yes.kind==='question'&&no.kind==='question'&&yes.query.kind==='question'&&no.query.kind==='question'&&
    yes.query.action==='publish'&&no.query.action==='publish'&&yes.query.approved&&!no.query.approved&&
    yes.query.subject===no.query.subject&&yes.query.phase===no.query.phase
}
