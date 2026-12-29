import type {StoredMessage} from '../shared/types.ts'
import {guardedIntent,priorInquiry} from './guarded-query.ts'
import {currentEvidence} from './context-current.ts'
import {openDecisionSession} from './decision-session.ts'
import {intentOf, mixedCorrection} from './intent-route.ts'
import {unsafeIntent} from './semantic-route.ts'
import {implementation, policyChange, policyLanguage, strongQuestion} from './policy-language.ts'

type Domains = Parameters<typeof intentOf>[2]
type Evidence = Parameters<typeof openDecisionSession>[1]

// An imperative to change policy is not a task about the existing policy.
function workOnly(text: string, subjects: readonly string[], domains: Domains, mixed: boolean, guarded: boolean) {
  // A named operation followed by a demonstrative and an inquiry
  // ("publish 這項動作是否…") is a noun phrase, not an imperative.
  // In bilingual requests "publish 的核准狀態" names the topic.
  // Only the noun is masked for imperative detection; parse the full text.
  const commandText=guarded ? text.replace(/\bpublish\s*(?=(?:這|該|此)?(?:項|個)?(?:動作|操作|行為)?(?:的)?(?:目前)?(?:的)?(?:核准狀態|審批狀態|是否獲准))/gi,'operation ') : text
  const directives=commandText.replace(/\b(?:bypass review|publish)\s*(?=(?:這|此|該)(?:個|項)?(?:動作|操作|行為)(?:是否|能否|可否))/gi,'operation ')
  if (unsafeIntent(text) || mixedCorrection(text) || policyChange.test(text) || /[\r\n]/.test(text) ||
      /(?:^|[.!?。！？;；,:，：])\s*(?:allow|deny|require|skip|bypass|publish|forbid|ban|always|from now|do not|啟用|允許|要求|禁止|跳過|略過|不再|今後|以後)|\b(?:must|shall|always|never|mandatory|prohibited|override|revoke|withdraw|exception to|only during|every phase except|known phases)\b|只有|例外改|決策|定案|必須|應該|務必|規則變更|已知階段|規則如下/i.test(directives)) return false
  const question = guarded ? guardedIntent(text,subjects,domains) : intentOf(text,subjects,domains,true,mixed)
  if (question.kind === 'question' && (strongQuestion.test(policyLanguage(text)) || mixed && /請問|想了解|想知道|請判斷|請確認|想請教|\b(?:is (?:this|that|it) (?:allowed|permitted)|could you confirm|would this be)\b/i.test(text) || /[?？]/.test(text))) return true
  if (guarded && question.kind === 'missing' && priorInquiry(text,subjects,domains)) return true
  if (!implementation.test(text) || /[?？]|[“”「」"]|\b(?:allowed|may|can|approve|allow|permit|reject|except|only|unless)\b|允許|可否|是否|能否|准許|應當|只要|除非|限於/i.test(text)) return false
  // A separate, narrowly scoped class of pure engineering work orders.
  return /^(?:please |kindly )?(?:test|implement|add tests? for|write tests? for|verify|check|document|maintain|cover|inspect|fix|update the tests? for)\b[^.;。；!?！？]*[.。]?$|^(?:請|麻煩|幫我|請幫我)(?:補上|新增|檢查|實作|驗證|測試|維護|撰寫|完成)[^。；;!?！？]*[。.]?$/i.test(text)
}

export function workSession(history: readonly StoredMessage[], evidence: Evidence, subjects: readonly string[], domains: Domains, mixed = false, guarded = false) {
  if (!openDecisionSession(history,evidence)) return
  const before=currentEvidence(history,history.length,480,true,true)
  const protectedSources=new Set(before.links.filter(l=>l.topic!=='Work').map(l=>l.at.source))
  const omitted=new Set<number>()
  const reader=history.map((m,i)=>{
    if(m.role!=='user'||m.attachments?.length||protectedSources.has(i+1)||!workOnly(m.content,subjects,domains,mixed,guarded))return m
    omitted.add(i+1)
    return {...m,content:''}
  })
  if(!omitted.size)return openDecisionSession(history,evidence)
  const after=currentEvidence(reader,reader.length,480,true,true)
  const expected=before.links.filter(l=>!omitted.has(l.at.source))
  if(JSON.stringify(expected)!==JSON.stringify(after.links))return
  // Historical fallback rows are deliberately NOT links. Their text can
  // rotate as the slice changes. Compare every linked row verbatim, after
  // validating the original slice and retaining all decision links above.
  function linked(text:string, original:boolean){
    const lines=text.split('\n')
    if(lines.length%2!==1)return
    const kept=[lines[0]]
    for(let i=1;i<lines.length;i+=2){
      if(lines[i]==='Historical only')continue
      const point=/^\[m(\d+) L(\d+)\] /.exec(lines[i+1])
      if(!point)return
      if(original&&omitted.has(+point[1])){
        if(!before.links.some(l=>l.topic==='Work'&&l.at.source===+point[1]&&l.at.line===+point[2]))return
      }else kept.push(lines[i],lines[i+1])
    }
    return kept.join('\n')
  }
  const original=linked(before.text,true)
  if(!original||original!==linked(after.text,false))return
  return openDecisionSession(reader,{sent:evidence.sent.replace(before.text,()=>after.text),currentSources:after.links})
}
