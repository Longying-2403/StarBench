import type {DecisionHistory} from '../shared/decision-history.ts'
import type {StoredMessage} from '../shared/types.ts'
import {formatObservation} from './observation-format.ts'
import {estimateTokens} from '../shared/stats.ts'

// The vocabulary is scoped to the current decision history. Do not learn
// permanent synonyms from generated text or from the contents of files.
export function shortName(key:string,label:string){
  if(/^[\u3400-\u9fff]{2,}$/u.test(label)&&/^[\u3400-\u9fff]+$/u.test(key))
    return key.startsWith(label)||key.endsWith(label)
  if(!/^[a-z]{3,}$/u.test(label)||/^(?:the|and|for|with|value|values|new|old|set|use|now)$/.test(label))return false
  return key.split(' ').some(word=>word===label||(/^[a-z]{3,}$/.test(word)&&word+'s'===label))
}

// Only a complete, numbered page from the adjacent call can attest to a
// snapshot. A later read (including a failed read) supersedes that path.
// A snapshot is never evidence of execution, deployment or authorization.
export type Observation={source:number;key:string;value:string;line:string}
export function observedFiles(messages:readonly StoredMessage[],cut:number,history:DecisionHistory){
  return fileEvidence(messages,cut,history).map(o=>o.line)
}
export function fileEvidence(messages:readonly StoredMessage[],cut:number,history:DecisionHistory,structured=false,distinct=false){
  const seen=new Set<string>()
  const lines:Observation[]=[]
  const keys=new Set(history.fields.filter(f=>f.sent&&f.verified).map(f=>f.key))
  for(let i=cut-1;i>0&&lines.length<4;i--){
    const result=messages[i],request=messages[i-1]
    if(result.role!=='tool'||request.role!=='assistant'||request.tool_calls?.length!==1)continue
    const call=request.tool_calls[0]
    if(call.name!=='read_file'||!call.id||call.id!==result.tool_call_id)continue
    let path:unknown
    try{path=JSON.parse(call.arguments)?.path}catch{continue}
    if(typeof path!=='string'||path.length>80||!/^[-\w.]+(?:\/[-\w.]+)*$/.test(path)||
        path.split('/').some(s=>s==='..'||s==='.')||seen.has(path))continue
    seen.add(path)
    if(result.content.length>8192)continue
    const rows=result.content.split('\n')
    if(rows.pop()!=='[EOF]')continue
    const values=new Map<string,string>()
    if(!rows.every((row,index)=>{
      const part=/^(\d+)\t\s*([a-zA-Z\u3400-\u9fff][a-zA-Z0-9_ \u3400-\u9fff-]*?)\s*=\s*([+-]?\d+)\s*$/u.exec(row)
      if(!part||part[1]!==String(index+1)||!Number.isSafeInteger(Number(part[3])))return false
      const key=part[2].toLowerCase()
      if(values.has(key))return false
      values.set(key,part[3])
      return true
    }))continue
    for(const [key,value] of values){
      if(!keys.has(key))continue
      const line=structured||distinct?formatObservation(i+1,path,key,value,false):
        'Observed file [m'+(i+1)+'] '+path+' — '+key+' = '+value
      if(lines.length<4&&estimateTokens([...lines.map(o=>o.line),line].join('\n'))<=96)lines.push({source:i+1,key,value,line})
    }
  }
  // Upgrade only after reserving *all* baseline observations. Equal decimal
  // values never imply equal authority or identical revision history.
  if(distinct)for(const item of lines){
    const field=history.fields.find(f=>f.key===item.key&&f.verified&&f.sent)
    const latest=field?.versions.at(-1)
    if(!latest||latest.status!=='confirmed'||!latest.value||!Number.isSafeInteger(Number(latest.value))||
        !/^[+-]?\d+$/.test(latest.value)||!Number.isSafeInteger(latest.source)||latest.source<1||
        !Number.isSafeInteger(latest.line)||latest.line<1)continue
    const pair=JSON.stringify({field:item.key,
      approved:{value:latest.value,message:latest.source,line:latest.line},
      observed:{value:item.value,message:item.source,file:JSON.parse(item.line).file}})
    if(estimateTokens(lines.map(o=>o===item?pair:o.line).join('\n'))<=96)item.line=pair
  }
  return lines
}
