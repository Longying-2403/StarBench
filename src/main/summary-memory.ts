import type {MemorySources, StateCard} from '../shared/tool-view.ts'
import type {StoredMessage} from '../shared/types.ts'
import {SummaryError} from './summary-recovery.ts'

type Rule = NonNullable<StateCard['constraints']>[number]

// Only a previously persisted local index can restore earlier citations.
// continuingCard rechecks the full set against the source user messages.
export function restoreRules(card?:StateCard,index?:MemorySources):Rule[] {
  const rules=card?.constraints??[]
  if(!index) return rules
  const invalid=()=>new SummaryError('constraint','Invalid local citation index')
  if(!Array.isArray(index.constraints)||index.constraints.length!==rules.length) throw invalid()
  return rules.flatMap((r,i)=>{
    const ids=index.constraints[i]
    if(!Array.isArray(ids)||ids.at(-1)!==r.source||ids.some((id,j)=>!Number.isSafeInteger(id)||id<1||(j>0&&id<=ids[j-1]))) throw invalid()
    return ids.map(source=>({source,text:r.text}))
  })
}

export function groupRules(rules:Rule[],messages:StoredMessage[],index?:MemorySources) {
  const groups=new Map<string,Set<number>>()
  for(const {text,source} of rules){
    const sources=groups.get(text)??new Set<number>()
    sources.add(source)
    groups.set(text,sources)
  }
  const ordered=Array.from(groups,([text,ids])=>{
    const sources=[...ids].sort((a,b)=>a-b)
    return {text,sources,source:sources.at(-1)!}
  })
  // In a single message respect user line order, independent of draft order.
  const line=(r:typeof ordered[number])=>{
    const m=messages[r.source-1]
    return m?.role==='user'?m.content.split(/\r?\n/).findLastIndex(s=>s.trim()===r.text):-1
  }
  ordered.sort((a,b)=>a.source-b.source||line(a)-line(b))
  if(index) index.constraints=ordered.map(r=>r.sources)
  return ordered.map(({source,text})=>({source,text}))
}

export function groupChecks(checks:StateCard['checks'],messages:StoredMessage[],index?:MemorySources) {
  const kept:StateCard['checks']=[]
  const ids:number[][]=[]
  let last:string|undefined
  for(const check of checks){
    const m=messages[check.source-1]
    const v=m?.role==='tool'?m.viewV1:undefined
    const key=v?.complete&&v.scope&&v.sessionId&&v.commandKey&&v.digest&&v.exitCode===check.exit
      ? JSON.stringify([v.sessionId,v.scope,v.commandKey,v.digest,check.exit]) : undefined
    if(key&&key===last){
      ids.at(-1)!.push(check.source)
      kept[kept.length-1]=check
    }else{
      ids.push([check.source])
      kept.push(check)
    }
    last=key
  }
  if(index) index.checks=ids
  return kept
}
