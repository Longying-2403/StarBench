import type {StoredMessage} from '../shared/types.ts'
import {asked} from './context-action.ts'
import {predicate} from './condition-expression.ts'
import {currentEvidence} from './context-current.ts'
import {focusSubjects,owner,phaseRule} from './context-scope.ts'
import {phaseDomains,truthHeader} from './context-truth.ts'
import {evidenceLines} from './context-narrative.ts'

type Point={source:number;line:number}
type Evidence={sent:string;currentSources?:{topic:string;at:Point}[]}
type Input={phase:string;approved:boolean|null;expected:boolean|null}
export type Contract={action:'review'|'publish';subject:string;source:Point;domain:Point;inputs:Input[]}

// Only the stored, sourced user rule can provide a counterexample. No
// model-authored summary, answer key, previous answer or probe is evidence.
export function decisionContract(history:readonly StoredMessage[],evidence:Evidence,query:string):Contract|undefined{
  const action=asked(query)
  const declared=/For each known phase \(([\w, -]+)\)/i.exec(query)
  if(!action||!declared||!/\bJavaScript expression\b/i.test(query)||!/\bother phase return null\b/i.test(query))return
  if(action==='publish'&&!/boolean variable approved/i.test(query))return
  return sourceContract(history,evidence,query,action,declared[1].split(',').map(s=>s.trim()))
}

export function sourceContract(history:readonly StoredMessage[],evidence:Evidence,query:string,action:Contract['action'],declared?:string[]):Contract|undefined{
  const domains=phaseDomains(history,history.length)
  const current=currentEvidence(history,history.length,480,true,true)
  if(!current.text||!evidence.sent.includes(current.text))return
  const lines=focusSubjects(current.text,query).split('\n')
  const headers=lines.filter(l=>l.startsWith('Subject [MATCHED] ')&&l.includes(' | Exception | '))
  if(headers.length!==2)return
  const selected=headers.filter(l=>action==='publish'?l.includes(' | Publish | '):/ \| (?:Bypass review|略過審查) (?:ONLY|EXCEPT) /i.test(l))
  if(selected.length!==1)return
  const header=selected[0]
  const match=/^\[m(\d+) L(\d+)\] (.+)$/.exec(lines[lines.indexOf(header)+1])
  if(!match)return
  const source={source:+match[1],line:+match[2]}
  if(!evidence.currentSources?.some(l=>l.topic==='Exception'&&l.at.source===source.source&&l.at.line===source.line))return
  const m=history[source.source-1]
  if(m?.role!=='user'||!evidenceLines(m.content).some(l=>l.row===source.line&&l.text===match[3]))return
  const clause=owner.exec(match[3])
  if(!clause||truthHeader(match[3],'Exception',domains).replace('[NEUTRAL]','[MATCHED]')!==header)return
  const subject=clause[1].trim(),domain=domains.get(subject)
  const phases=declared??domain?.phases??[]
  if(!domain||phases.length!==domain.phases.length||new Set(phases).size!==phases.length||
    !phases.every(p=>domain.phases.includes(p))||phases.some(p=>['sandbox','unregistered'].includes(p)))return
  const simple=phaseRule(clause[2])
  const nested=/^Publish in every phase except ([\w-]+) and ([\w-]+)\. With approval, also publish in ([\w-]+)\.$/i.exec(clause[2])
  if(action==='review'?!simple:!nested)return
  const inputs:Input[]=[]
  for(const phase of [...phases,'sandbox','unregistered']){
    for(const approved of action==='review'?[null]:[false,true]){
      const expected=!phases.includes(phase)?null:action==='review'?simple!.only===(phase===simple!.phase):
        !nested!.slice(1,3).includes(phase)||approved===true&&phase===nested![3]
      inputs.push({phase,approved,expected})
    }
  }
  return {action,subject,source,domain:{source:domain.source,line:domain.line},inputs}
}

export function checkDecision(contract:Contract,code:string){
  const fn=predicate(code,contract.action==='publish')
  const checks=contract.inputs.map(input=>{
    const actual=fn?fn(input.phase,input.approved===true):'INVALID'
    return {...input,actual,pass:!!fn&&actual===input.expected}
  })
  const failure=checks.find(c=>!c.pass)
  const example=!failure?'':!fn?'Invalid expression syntax. Follow the requested expression format.':
    'Counterexample: phase='+JSON.stringify(failure.phase)+(failure.approved===null?'':', approved='+failure.approved)+
      '. Expected '+failure.expected+', got '+JSON.stringify(failure.actual)+'.'
  return {checks,example,passed:checks.length>0&&!failure}
}

// The caller controls transport and authorization. One candidate at most.
// The original remains available even when a candidate breaks another case.
export async function verifyOnce(contract:Contract|undefined,first:string,repair?:(example:string)=>Promise<string>){
  if(!contract||!contract.inputs.length)return {status:'unverified' as const,first,final:first}
  const initial=checkDecision(contract,first)
  if(initial.passed||!repair)return {status:initial.passed?'passed' as const:'failed' as const,first,final:first,initial}
  const candidate=await repair(initial.example)
  const retry=checkDecision(contract,candidate)
  const fixed=retry.checks.filter((c,i)=>c.pass&&!initial.checks[i].pass).length
  const broken=retry.checks.filter((c,i)=>!c.pass&&initial.checks[i].pass).length
  return {status:retry.passed?'repaired' as const:'unresolved' as const,first,initial,candidate,retry,fixed,broken,
    final:retry.passed?candidate:first}
}
