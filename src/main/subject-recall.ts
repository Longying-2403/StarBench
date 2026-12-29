import type {StoredMessage} from '../shared/types.ts'
import {currentEvidence} from './context-current.ts'
import {owner,focusSubjects} from './context-scope.ts'
import {truthIntro} from './context-truth.ts'

export const recallFields=['Architecture','Latest rejection','Exception','Dependency','Work','Conflict'] as const
export type RecallField=typeof recallFields[number]
type Snapshot={sent:string;currentSources?:readonly {topic:string;at:{source:number;line:number}}[]}

// For explicit read-only recall requests. A missing or ambiguous citation
// leaves the full stored summary alone. No model text is parsed into answers.
export function isolateRecall(history:readonly StoredMessage[],saved:Snapshot,subject:string,
    fields:readonly RecallField[]){
  if(!subject.trim()||!fields.length||new Set(fields).size!==fields.length||fields.some(f=>!recallFields.includes(f)))return
  const {sent,currentSources}=saved
  const current=currentEvidence(history,history.length,480,true,true)
  if(!current.text||!currentSources||!sent.includes(current.text)||sent.split(truthIntro).length!==2||
    sent.split(current.text).length!==2||current.links.length!==currentSources.length)return
  const lines=current.text.split('\n')
  if(lines[0]!==truthIntro||lines.length%2!==1)return
  const matched=focusSubjects(current.text,subject).split('\n')
  const kept=[truthIntro],found=new Set<string>()
  for(let i=1;i<lines.length;i+=2){
    if(lines[i]==='Historical only')continue
    const point=/^\[m(\d+) L(\d+)\] (.+)$/.exec(lines[i+1])
    const clause=point&&owner.exec(point[3])
    if(!point||!clause)return
    const name=clause[1].trim()
    const prefix='Subject [NEUTRAL] '+name+' | '
    if(!lines[i].startsWith(prefix))return
    const [topic,rule]=lines[i].slice(prefix.length).split(' | ')
    const linked=currentSources.filter(l=>l.at.source===+point[1]&&l.at.line===+point[2])
    if(linked.length!==1||linked[0].topic!==topic)return
    if(name!==subject)continue
    if(!matched[i].startsWith('Subject [MATCHED] '))return
    if(!fields.some(f=>f===topic))continue
    // The Exception field of this read contract is review bypass only.
    if(topic==='Exception'&&rule==='Publish')continue
    if(topic==='Exception'&&(!/^(?:Bypass review|略過審查) (?:ONLY|EXCEPT) [\w-]+$/i.test(rule??'')||
        !lines[i].includes('unlisted=UNKNOWN')))return
    if(found.has(topic))return
    found.add(topic)
    kept.push(lines[i],lines[i+1])
  }
  if(found.size!==fields.length)return
  const output=sent.replace(current.text,()=>kept.join('\n')).split('\n')
  if(output[0]!=='<conversation-summary>'||output.at(-1)!=='</conversation-summary>')return
  let card
  try{card=JSON.parse(output[2])}catch{return}
  if(card?.v!==1||!Array.isArray(card.goal)||!Array.isArray(card.decisions))return
  for(const key of ['goal','decisions','unresolved','next'])delete card[key]
  output[2]=JSON.stringify(card)
  return output.join('\n')
}
