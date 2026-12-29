import type {DecisionHistory} from '../shared/decision-history.ts'
import type {StateCard} from '../shared/tool-view.ts'
import {shortName,type Observation} from './decision-aliases.ts'
import {SummaryError} from './summary-recovery.ts'

const sections=['goal','decisions','unresolved','next'] as const
type Section=typeof sections[number]
export type Narrative=Pick<StateCard,Section>
export type Correction={section:Section;index:number;key:string;previous:string;value:string;source:number;line:number;observedSource?:number}

// A match must occupy a whole clause. Do not infer names from abbreviated
// labels, positional tuples, examples, old values, arithmetic or ranges.
const uncertain=/[?？]|\b(?:was|were|before|previous|formerly|old|prior|history|historical|propos\w*|reject\w*|example|draft|not|never|unless|if|when|would|could|should|may|might|either|or|pending|possibly|until|from|instead)\b|先前|原本|舊值|之前|曾經|例如|範例|否決|提案|建議|假設|如果|若|暫時|暫定|待定|不要|未確認|不得|禁止|尚未|或者/iu
const prefix=/^(?:(?:restore|reinstate)(?: the)?(?: original| initial)?|keep|current|set|use|retain)\s+|^(?:目前|當前|当前|維持|保持|沿用|恢復|恢复)\s*/iu
const assignment=/(?:\s*(?:=|:|：|改為|改为|改成|設為|设为|調整成|调整成|改回最初值|改回原值|改回|為|为)|\s+(?:is now|is|now|changed to|has changed to|set to|to))\s*$/iu

// Include inactive and unsent names when ruling out ambiguity. Labels are
// compared as strings, never executed or interpolated into regular expressions.
function matchField(stem:string, fields:DecisionHistory['fields'],aliases=false) {
  const norm=stem.trim().replace(/\s+/g,' ').toLowerCase()
  const names=new Set<string>()
  for(const label of [norm,norm.replace(prefix,'')]){
    if(/\s$/u.test(stem)||/[\u3400-\u9fff]$/u.test(label))names.add(label)
    const key=label.replace(assignment,'').trim()
    if(key!==label)names.add(key)
  }
  const matches=fields.filter(f=>names.has(f.key)||(aliases&&[...names].some(label=>shortName(f.key,label))))
  if(matches.length!==1)return
  const field=matches[0],v=field.versions.at(-1)
  if(field.verified&&field.sent&&v?.status==='confirmed'&&v.value&&/^[+-]?\d+$/.test(v.value)&&
      Number.isSafeInteger(Number(v.value))&&Number.isSafeInteger(v.source)&&v.source>0)
    return {key:field.key,value:v.value,source:v.source,line:v.line}
}

// Run on a freshly validated draft. Keep the model's source for surrounding
// prose. A replacement from another message carries its own provenance.
export function reconcileFacts(card:Narrative,history:DecisionHistory,roles?:readonly string[],observed?:readonly Observation[]):Correction[]{
  const changes:Correction[]=[]
  for(const section of sections){
    for(const [index,entry] of card[section].entries()){
      if(/["'“”‘’「」『』\x60<>]|(?:^|\n)\s*~~~|\d,\d{3}\b/u.test(entry.text))continue
      const role=roles?.[entry.source-1]
      if(roles&&role!=='user'){
        // Preserve the old version. A generated answer is not a file edit.
        if(section==='decisions'&&/\d/.test(entry.text)&&!/^\[(?:Draft|Report) m\d+\]/.test(entry.text)){
          const label=role==='assistant'?'Draft':'Report'
          entry.text='['+label+' m'+entry.source+'] '+entry.text
          if(entry.text.length>1500)throw new SummaryError('length','Tagged entry exceeds limit.')
        }
        continue
      }
      const historical=/(?:\b(?:implemented|existing|file|code|baseline|deployed|draft|v\d+|observed|legacy|currently running)\b|實作|实现|前版|舊版|程式碼|檔案|部署|現行|\[(?:Draft|Report) m\d+\])/iu
      if(roles&&!observed&&historical.test(entry.text))continue
      if(observed&&/\[(?:Draft|Report) m\d+\]/u.test(entry.text))continue
      const revised=entry.text.split(/([;；。\n]|\.(?=\s|$))/u).map(sentence=>{
        if(uncertain.test(sentence)||(observed&&historical.test(sentence)))return sentence
        return sentence.split(/([,，、])/u).map(part=>{
          // A citation by itself grants no authority. Only route the exact
          // value of a file observation retained in this same handoff.
          const citation=observed?/\s*(?:\(m(\d+)\)|\[m(\d+)\])(\s*)$/u.exec(part):null
          const plain=citation?part.slice(0,citation.index):part
          const integer=/([+-]?\d+)(\s*)$/u.exec(plain)
          if(!integer||!Number.isSafeInteger(Number(integer[1])))return part
          const stem=plain.slice(0,integer.index)
          const fact=matchField(stem,history.fields,!!roles&&!history.omittedFields)
          if(!fact||Number(fact.value)===Number(integer[1]))return part
          if(citation){
            const source=Number(citation[1]??citation[2])
            if(!observed?.some(o=>o.source===source&&o.key===fact.key&&o.value===integer[1]))return part
            changes.push({section,index,previous:integer[1],...fact,observedSource:source})
            return stem+fact.value+' (verified m'+fact.source+')'+citation[3]
          }
          changes.push({section,index,previous:integer[1],...fact})
          const cite=entry.source===fact.source?'':' (verified m'+fact.source+')'
          return stem+fact.value+cite+integer[2]
        }).join('')
      }).join('')
      if(revised.length>1500)throw new SummaryError('length','Corrected summary exceeds entry limit.')
      entry.text=revised
    }
  }
  return changes
}
