import type {StoredMessage} from '../shared/types.ts'
import {sourceContract,checkDecision,type Contract} from './decision-verification.ts'
import {owner} from './context-scope.ts'
import {evidenceLines} from './context-narrative.ts'
import {truthIntro} from './context-truth.ts'

export const phaseGuidance='Check membership before applying any rule. For unlisted phases use the requested unknown value. Within the list, ONLY includes just its target, EXCEPT excludes just its targets. Approval reinstates only the explicitly named exception.'
type Target={subject:string;action:Contract['action']}
export type PhaseRequest=Target&(
  | {kind:'expression';phases:readonly string[]}
  | {kind:'question';phase:string;action:'review';approved?:never}
  | {kind:'question';phase:string;action:'publish';approved:boolean}
)
type Evidence=Parameters<typeof sourceContract>[1]

// An explicit, read-only interface. The caller supplies a typed question,
// never a model-proposed answer, a tool permission or a free-form instruction.
export function decidePhase(history:readonly StoredMessage[],evidence:Evidence,r:PhaseRequest){
  if(!r.subject.trim()||!['review','publish'].includes(r.action)||
    evidence.sent.split(truthIntro).length!==2)return
  if(r.kind==='question'){
    if(!/^[a-z][\w-]{0,63}$/i.test(r.phase)||
      (r.action==='publish'?typeof r.approved!=='boolean':r.approved!==undefined))return
  }else if(r.kind!=='expression'||!r.phases.length)return
  const contract=sourceContract(history,evidence,r.subject,r.action,r.kind==='expression'?[...r.phases]:undefined)
  if(!contract||contract.subject!==r.subject)return
  const {source,domain,inputs}=contract
  // A malformed replacement may have been omitted by the memory extractor.
  // Reject ambiguous or newer statements about the requested action.
  const affected=r.action==='review'?/\b(?:review (?:bypass|rules?|is|must)|(?:bypass|skip|no|require) (?:the )?review)\b|審查/i:/\b(?:publish(?:ing|ed|es)?|publication)\b|發[佈布]/i
  for(let i=source.source-1;i<history.length;i++){
    const m=history[i]
    if(m.role!=='user')continue
    for(const {text,row} of evidenceLines(m.content)){
      if(i+1===source.source&&row===source.line)continue
      const parts=owner.exec(text)
      const scoped=parts?.[1].trim().toLowerCase()===r.subject.toLowerCase()
      const body=parts?.[2]??text
      if(parts&&!scoped)continue
      if(affected.test(body)||scoped&&r.action==='review'&&/\breview\b/i.test(body)||
        /\b(?:withdraw|cancel|ignore|revoke|invalidate)\b.*\b(?:rules?|exceptions?|decisions?)\b|(?:取消|撤回|廢止).*(?:規則|例外|決策)/i.test(body))return
    }
  }
  const rows=inputs.filter(v=>v.expected!==null)
  const phases=[...new Set(rows.map(v=>v.phase))]
  if(!phases.length)return
  if(r.kind==='question'){
    const match=rows.find(v=>v.phase===r.phase&&v.approved===(r.approved??null))
    if(!match&&phases.includes(r.phase))return
    const value=match?.expected??null
    return {source,domain,value,answer:value===null?'UNKNOWN':value?'YES':'NO',
      reason:value===null?'outside-domain':r.approved?'approved':'listed'}
  }
  let answer='null'
  for(const phase of phases.slice().reverse()){
    const outcomes=rows.filter(v=>v.phase===phase)
    const yes=outcomes.find(v=>v.approved===true)?.expected
    const base=outcomes.find(v=>!v.approved)?.expected
    if(typeof base!=='boolean'||r.action==='publish'&&typeof yes!=='boolean')return
    const result=yes===undefined||yes===base?String(base):yes?'approved':'!approved'
    answer='phase === '+JSON.stringify(phase)+' ? '+result+' : '+answer
  }
  if(!checkDecision(contract,answer).passed)return
  return {source,domain,answer,reason:'enumerated'}
}
