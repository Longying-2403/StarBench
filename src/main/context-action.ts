import {conciseHandoff} from './context-lean.ts'
import {estimateTokens} from '../shared/stats.ts'
import {owner} from './context-scope.ts'
import {truthIntro} from './context-truth.ts'

export type ActionView='mark'|'only'|'route'|'split'|'lean'
type Source={topic:string;at:{source:number;line:number}}

export function asked(query:string){
  const review=/\b(?:review\s+bypass|bypass(?:ing)?\s+(?:the\s+)?review|review\s+(?:(?:be|is)\s+)?bypassed)\b|(?:略過|跳過)審查/i.test(query)
  const publish=/\b(?:publish(?:ed|ing)?|publication)\b|發[佈布]/i.test(query)
  if(review===publish||/\b(?:all (?:rules|decisions)|both (?:actions|rules)|compare|architecture|six strings)\b|所有規則|比較|架構/i.test(query))return
  return review?'review':'publish'
}

// Called only after subject matching. Never discard arbitrary summary lines,
// old conversation turns, unresolved rules, or entries without paired sources.
export function actionView(sent:string,query:string,mode:ActionView|undefined,links?:readonly Source[]){
  if(mode==='lean')sent=conciseHandoff(sent)
  if(mode==='split'||mode==='lean')mode=asked(query)==='review'?'route':'only'
  if(mode==='route'){
    // Keep context for implementation requests, including ambiguous code edits.
    if(/\b(?:implement|implementing|code|function|expression|javascript|typescript|rust|refactor|patch|program)\b|實作|實現|撰寫|程式|函式|運算式|代碼|重構/i.test(query))return sent
    mode='only'
  }
  if(!links||mode!=='mark'&&mode!=='only')return sent
  const target=asked(query)
  if(!target)return sent
  const lines=sent.split('\n')
  const start=lines.indexOf(truthIntro)
  if(start<0||lines.lastIndexOf(truthIntro)!==start)return sent
  const positions=new Map<string,number>()
  let subject='',end=start+1
  while(/^Subject \[(?:MATCHED|ANOTHER|NEUTRAL)\] |^Historical only$/.test(lines[end])){
    const header=lines[end],ref=/^\[m(\d+) L(\d+)\] (.+)$/.exec(lines[end+1])
    if(!ref)return sent
    if(/^Subject \[MATCHED\].+ \| Exception(?: \||$)/.test(header)){
      const entry=owner.exec(ref[3])
      if(!entry||!links.some(l=>l.topic==='Exception'&&l.at.source===+ref[1]&&l.at.line===+ref[2]))return sent
      const name=entry[1].trim()
      if(subject&&subject!==name)return sent
      subject=name
      const prefix='Subject [MATCHED] '+subject+' | Exception | '
      if(!header.startsWith(prefix)||!/, unlisted=UNKNOWN \[m\d+ L\d+\]$/.test(header))return sent
      const rule=header.slice(prefix.length).split(' | ')[0]
      const action=/^(?:Bypass review|略過審查) (?:ONLY|EXCEPT) [\w-]+$/i.test(rule)?'review':
        /^Publish(?: (?:ONLY|EXCEPT) [\w-]+)?$/i.test(rule)?'publish':''
      if(!action||positions.has(action))return sent
      positions.set(action,end)
    }
    end+=2
  }
  if(positions.size!==2)return sent
  if(mode==='only'){
    lines.splice(positions.get(target==='review'?'publish':'review')!,2)
  }else{
    for(const [action,i] of positions)lines[i]=lines[i].replace(' | Exception | ',action===target?' | Exception [TARGET] | ':' | Exception [OTHER] | ')
    if(estimateTokens(lines.slice(start,end).join('\n'))>480)return sent
  }
  return lines.join('\n')
}
