import type { DecisionVersion } from '../shared/decision-history.ts'

type Chains = ReadonlyMap<string,DecisionVersion[]>
type Change = Pick<DecisionVersion,'kind'|'value'|'from'> & {key:string}

const noChange = /\b(?:if|perhaps|might|possibly|may|could|consider\w*|suggest\w*|propos\w*|reject\w*|example|would|should|suppose|rumou?r|hypothetical|draft only|ignore|do not|don't|didn't|not yet|not approved|not changing|not cancel\w*|not revoked|not withdrawn|not void)\b|建議|建议|假設|假设|假如|如果|或許|或许|也許|也许|可能|例如|比方|提案|否決|否决|不採用|不采纳|先不要|別改|别改|沒有取消|没有取消|未取消|不撤|不要撤|不取消|[?？]/iu
const keep = /維持|维持|照舊|照旧|不變|不变|不動|不动|沿用|保留|\b(?:unchanged|as is|leave .+ alone|keep .+ as|kept the|stays? put|no change)\b/i
const withdraw = /取消|撤銷|撤销|撤下|撤掉|作廢|作废|無效|无效|失效|解約|解约|解掉|廢止|废止|空缺|留白|暫停使用|停用|不再使用|\b(?:cancel(?:led|ed)?|void(?:ed)?|invalid(?:ated)?|revok\w*|withdraw(?:n)?|withdrew|rescind\w*|scrap\w*|drop(?:ped)?|terminat\w*|vacant|no longer (?:valid|active|in force)|discontinued)\b/i
const change = /改了|改成|改用|改為|改为|換|换|改回|改到|更改|變更|变更|更正|重訂|重新|接手|調整|调整|待定|待確認|待确认|重選|取代|還沒定|未定|有變|有变|回到|恢復|恢复|\b(?:changed?|changing|switch\w*|move[ds]?|replac\w*|reassign\w*|rebook\w*|updat\w*|instead|pending|uncertain|undecided|on hold|take[sn]? over|restore\w*|revert\w*|back to|back at|back in force|signed again|decided on|now use)\b/i
const restore = /恢復|恢复|改回|回到|重新啟用|重新启用|重新簽|繼續有效|\b(?:revert\w*|restor\w*|reinstat\w*|back to|back at|back in force|signed again|switched back|return\w* to)\b/i
const initial = /最初|最早|初始|開頭|开头|原本|原始|\b(?:first booking|original(?:ly)?|initial|opening)\b/i
const firstChange = /第一次(?:換|换|變更|变更|改|更正)|\bfirst (?:change|correction|time we changed)\b/i
const disagree = /待定|未確認|未确认|尚未|待確認|待确认|不確定|不确定|有爭議|有争议|\b(?:unconfirmed|uncertain|pending|conflicting|undecided|disputed|on hold)\b/i
const quoted = /["“”「」『』\x60]|^['>]|^(?:quote|轉述|转述|引述|範例|示例)\b/i
const normalize=(s:string)=>s.trim().replace(/ +/g,' ').toLowerCase()
const scalar=/^[\p{L}\d_][\p{L}\d_.%-]{0,47}$/u
const name=/^[\p{L}][\p{L}\d _.-]{0,47}$/u

// Match whole Latin names and prefer the longer span when two fields overlap.
function mentions(chains:Chains,line:string) {
  const hits:{key:string;start:number;end:number}[]=[]
  for(const key of chains.keys()) {
    const start=line.indexOf(key)
    if(start<0) continue
    const end=start+key.length
    if((/^\w/.test(key) && /\w/.test(line[start-1]??'')) ||
       (/\w$/.test(key) && /\w/.test(line[end]??''))) continue
    hits.push({key,start,end})
  }
  hits.sort((a,b)=>a.start-b.start || b.end-a.end)
  return hits.filter((h,i)=>!hits.slice(0,i).some(p=>p.end>h.start)).map(h=>h.key)
}

// Accept a narrow set of complete declarations, never an arbitrary word near a verb.
function declaration(clause:string):Change|undefined {
  const en=/^(?:we |i )?(?:chose|selected|picked|confirmed|booked|use) (\S+) (?:for|as) (?:the |our )?(.+)$/i.exec(clause)
  const match=/^(?:把|將|将|the )?(.+?)(?:現在用|现在用|就用|選用|选用|已改為|已改为|定為|定为|改成|改用|換成|换成|換到|换到|改到|已改成|確定用|确定用| (?:has been |was |is )?(?:changed to|switched to|moved to|will use|will be|goes to) )\s*(\S+)$/i.exec(clause)
  const key=normalize(en?.[2]??match?.[1]??'')
  const value=en?.[1]??match?.[2]
  if(!name.test(key) || !value || !scalar.test(value) || /^(?:unknown|pending|none|tbd|cancelled|撤銷|未定|待定)$/i.test(value)) return
  return {key,kind:'set',value}
}

function interpret(key:string,versions:DecisionVersion[],clause:string):Change|undefined {
  if(noChange.test(clause) || keep.test(clause.replace(/[，,]\s*(?:其[他餘余]|別的|其他安排|everything else|the rest).*$/i,''))) return
  if(disagree.test(clause) && !withdraw.test(clause)) return {key,kind:'review'}
  if(restore.test(clause) || firstChange.test(clause)) {
    const original=versions.find(v=>v.kind==='set')
    let target:DecisionVersion|undefined
    if(firstChange.test(clause)) target=versions.find(v=>v.kind==='set' && v.value!==original?.value)
    else if(initial.test(clause)) target=original
    else if(/上一次|上個|上一版|前一版|\bprevious\b/i.test(clause)) target=versions.at(-2)
    else if(/解約|解约|撤銷前|取消前|terminated earlier|before (?:the )?cancellation/i.test(clause)) {
      const i=versions.findLastIndex(v=>v.kind==='withdraw' || v.kind==='cancel')
      if(i>0) target=versions[i-1]
    }
    return target?.value ? {key,kind:'restore',from:target.version,value:target.value} : {key,kind:'review'}
  }
  // Only a single explicit replacement after a change verb can establish a new code.
  const codes=clause.match(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z][A-Za-z0-9_-]{1,39}\b/g)??[]
  if(codes.length===1 && !withdraw.test(clause) && /換到|换到|改用|換成|换成|改為|改为|接手|訂在|订在|改成|改到|\b(?:to|with|at|takes over|now use|instead)\b/i.test(clause) && change.test(clause))
    return {key,kind:'set',value:codes[0]}
  if(withdraw.test(clause)) return {key,kind:'withdraw'}
  if(change.test(clause)) return {key,kind:'review'}
}

export function ignoredStatement(raw:string) {
  return quoted.test(raw) || noChange.test(raw) ||
    /\b(?:did not|not (?:change[ds]?|switch\w*|move[ds]?|withdraw|revoke|terminate\w*|drop\w*)|unless|hypothetically)\b|未撤|未變更|尚未取消|不更改|沒有改|没有改|不要改|不作廢|不作废/i.test(raw)
}

// A replacement can end a withdrawal. Require one subject and one identifier
// in the same user line. A new issue is not a reference to the original code.
function reissued(chains:Chains,keys:string[],raw:string):Change|undefined {
  if(keys.length!==1 || ignoredStatement(raw)) return
  const key=keys[0],last=chains.get(key)?.at(-1)
  if(last?.status!=='pending' && last?.status!=='withdrawn') return
  if(/草[稿案]|暫|暂|預計|预计|候選|候选|未|沒|没|不|拒絕|拒绝|假消息|誤傳|传闻|傳言|作廢|作废|撤銷|撤销|取消|\b(?:draft|interim|provisional|tentative|candidate|fake|denied|not|no|waiting|awaiting|either|or|will|would|expected|pending|cancelled|revoked|invalid|void)\b/i.test(raw)) return
  const issue=/(?:已|剛|刚|重新|正式)?(?:核發|核发|發給|发给|簽發|签发|補發|补发|換發|换发|核准|重新確認|重新确认)|\b(?:re-?issued|issued|renewed|re-?confirmed|re-?approved|re-?authorized)\b/i.exec(raw)
  if(!issue) return
  const codes=raw.match(/\b(?=[a-z\d_-]*\d)[a-z][a-z\d_-]{1,39}\b/gi)??[]
  if(codes.length!==1 || raw.indexOf(codes[0])<=issue.index) return
  return {key,kind:'set',value:codes[0]}
}

export function naturalChanges(chains:Chains,raw:string,renewal=false):Change[] {
  if(quoted.test(raw)) return []
  const changes:Change[]=[]
  // A second sentence can refer to one unambiguous named subject in the same line.
  const context=mentions(chains,normalize(raw))
  const issued=renewal && reissued(chains,context,raw)
  if(issued) return [issued]
  if(context.length===1 && !noChange.test(raw) && initial.test(raw) &&
      /[。.]\s*(?:I |we )?(?:switched (?:us |it )?back to it|went back to it|改回去|換回去)/i.test(raw)) {
    const key=context[0]
    const target=chains.get(key)!.find(v=>v.kind==='set')
    return [target?.value ? {key,kind:'restore',from:target.version,value:target.value} : {key,kind:'review'}]
  }
  for(const sentence of raw.split(/[。！？!?；;]|\.(?:\s+|$)/u)) {
    if(!sentence.trim() || ignoredStatement(sentence)) continue
    const keys=mentions(chains,normalize(sentence))
    if(keys.length===2 && /前者|後者|后者|\b(?:former|latter)\b/i.test(sentence)) {
      for(const part of sentence.split(/[，,]|\band\b/i)) {
        const former=/前者|\bformer\b/i.test(part), latter=/後者|后者|\blatter\b/i.test(part)
        if(former===latter) continue
        const key=keys[former?0:1]
        const parsed=interpret(key,chains.get(key)!,part)
        if(parsed) changes.push(parsed)
      }
      continue
    }
    const single=declaration(sentence.trim())
    if(single && !keys.length && !/^(?:前者|後者|后者|it|this|that|the former|the latter)$/i.test(single.key)) {
      changes.push(single)
      continue
    }
    if(keys.length===1) {
      const key=keys[0]
      const parsed=single?.key===key ? single : interpret(key,chains.get(key)!,sentence)
      if(parsed) changes.push(parsed)
    } else if(keys.length>1) {
      for(const part of sentence.split(/[，,]|\band\b/i)) {
        const local=mentions(chains,normalize(part))
        if(local.length!==1) continue
        const parsed=interpret(local[0],chains.get(local[0])!,part)
        if(parsed) changes.push(parsed)
      }
    }
  }
  return changes
}
