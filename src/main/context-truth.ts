import { evidenceLines } from './context-narrative.ts'
import { phaseRule, scopedHeader, owner } from './context-scope.ts'
import type { StoredMessage } from '../shared/types.ts'

type Domain = {source:number; line:number; phases:string[]}
export const truthIntro='Current user evidence by subject. Prefer MATCHED to ANOTHER. Respect later corrections. Phase tables describe user rules only, never tool permissions.'

// Require an explicit closed set with an unknown case. An unsupported
// replacement must invalidate an older declaration, not silently reuse it.
export function phaseDomains(messages:readonly StoredMessage[],cut:number) {
  const domains=new Map<string,Domain>()
  for(let i=Math.min(cut,messages.length)-1;i>=0;i--){
    const m=messages[i]
    if(m.role!=='user')continue
    for(const {text,row} of evidenceLines(m.content)){
      const match=owner.exec(text)
      if(!match||!/^(?:known phases\b|已知階段)/i.test(match[2]))continue
      const key=match[1].trim()
      const last=domains.get(key)
      if(last){
        if(last.source===i+1)last.phases=[]
        continue
      }
      const domain=/^Known phases: (.+)\. Unlisted phases are unknown\.$/i.exec(match[2]) ??
        /^已知階段[：:]\s*(.+)。未列階段為未知。$/.exec(match[2])
      const phases=domain?.[1].split(/[,，、]/).map(v=>v.trim())??[]
      const valid=phases.length>=2&&phases.length<=8&&phases.every(v=>/^[a-z][a-z0-9_-]{0,23}$/i.test(v)&&
        !/^(?:unknown|yes|no|other|all|none|except|only|and|or)$/i.test(v))&&
        new Set(phases.map(v=>v.toLowerCase())).size===phases.length
      domains.set(key,{source:i+1,line:row,phases:valid?phases:[]})
    }
  }
  return domains
}

export function truthHeader(text:string,label:string,domains:ReadonlyMap<string,Domain>){
  if(label!=='Exception')return scopedHeader(text,label)
  const match=owner.exec(text)
  if(!match)return label
  const name=match[1].trim()
  const base='Subject [NEUTRAL] '+name+' | Exception'
  const d=domains.get(name)
  if(!d?.phases.length)return base
  const simple=phaseRule(match[2])
  const nested=/^([a-z]+(?: [a-z]+){0,3}) in every phase except ([\w-]+) and ([\w-]+)\. With approval, also ([a-z]+(?: [a-z]+){0,3}) in ([\w-]+)\.$/i.exec(match[2])
  let action:string
  let values:string[]
  if(simple&&d.phases.includes(simple.phase)&&!/\b(?:may|maybe|should|would|could|might|can|must|possibly|proposed|pending|fail)\b|可能|建議|暫定/i.test(simple.action)){
    action=simple.action+' '+(simple.only?'ONLY':'EXCEPT')+' '+simple.phase
    values=d.phases.map(p=>(p===simple.phase)===simple.only?'YES':'NO')
  }else if(nested){
    const [,verb,a,b,again,restored]=nested
    if(verb.toLowerCase()!==again.toLowerCase()||a===b||![a,b].includes(restored)||
       !d.phases.includes(a)||!d.phases.includes(b)||!phaseRule(verb+' only during '+a+'.')||
       /\b(?:may|maybe|should|would|could|might|can|must|possibly|proposed|pending|fail)\b/i.test(verb))return base
    action=verb
    values=d.phases.map(p=>p===restored?'NO (YES if approved)':p===a||p===b?'NO':'YES')
  }else return base
  return base+' | '+action+' | '+d.phases.map((p,i)=>p+'='+values[i]).join(', ')+
    ', unlisted=UNKNOWN [m'+d.source+' L'+d.line+']'
}
