import type {StoredMessage} from '../shared/types.ts'
import {currentEvidence} from './context-current.ts'
import {decidePhase,type PhaseRequest} from './phase-decision.ts'
import {isolateRecall,type RecallField} from './subject-recall.ts'
import {truthIntro} from './context-truth.ts'

type Evidence=Parameters<typeof decidePhase>[1]

// The two readers share an immutable source boundary, not their output.
// A projected handoff cannot replace the source for a later phase decision.
export function openDecisionSession(history:readonly StoredMessage[],evidence:Evidence){
  const {sent,currentSources}=evidence
  if(!currentSources?.length||sent.split(truthIntro).length!==2)return
  const current=currentEvidence(history,history.length,480,true,true)
  if(!current.text||sent.split(current.text).length!==2||currentSources.length!==current.links.length)return
  for(const {topic,at} of current.links){
    if(currentSources.filter(l=>l.topic===topic&&l.at.source===at.source&&l.at.line===at.line).length!==1)return
  }
  const links=JSON.stringify(currentSources)
  const boundary=history.map(m=>m.role==='user'?m.content:null)
  const valid=()=>history.length===boundary.length&&evidence.sent===sent&&JSON.stringify(evidence.currentSources)===links&&
    boundary.every((text,i)=>text===(history[i].role==='user'?history[i].content:null))
  return Object.freeze({
    recall(subject:string,fields:readonly RecallField[]){
      if(valid())return isolateRecall(history,evidence,subject,fields)
    },
    decide(request:PhaseRequest){
      if(valid())return decidePhase(history,evidence,request)
    }
  })
}
