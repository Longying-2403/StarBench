import test from 'node:test'
import assert from 'node:assert/strict'
import {compressionFlags} from '../src/shared/compression-profile.ts'
import {policy} from '../src/main/active-context.ts'
import {readSettings,compactionOf,setCompaction,toPublic} from '../src/main/settings-model.ts'
import {runTurn,compactConversation,type TurnOptions} from '../src/main/agent.ts'
import {ToolRegistry} from '../src/main/tools.ts'

import {sessionText} from '../src/main/session-files.ts'
import type {Session,StoredMessage} from '../src/shared/types.ts'

function stream(parts:any[],usage:any){
  return new Response([...parts.map(c=>({choices:[c]})),{model:'deepseek-flash',usage,choices:[]}].map(
    e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}})
}
test('preserves old settings, explicit rollback beats launch flags, null restores inheritance',()=>{
  const old=readSettings({compaction:{auto:false,cap:6000,share:.62}})
  const inherited='stable-guarded'
  const before=compactionOf(old)
  assert.equal(compressionFlags(before,inherited),inherited)
  const on=setCompaction(old,{profile:'verified'})
  const persisted=readSettings(JSON.parse(JSON.stringify(on)))
  assert.deepEqual(toPublic(persisted).compaction,{...before,profile:'verified'})
  const flags=compressionFlags(compactionOf(persisted),inherited)
  const core=policy(flags,'.','trial','model')
  assert.ok(core?.truthTables&&core.schemaRetry&&!core.decisionRead)
  const off=setCompaction(persisted,{profile:'classic'})
  assert.equal(compressionFlags(compactionOf(off),inherited),undefined)
  assert.equal(compactionOf(setCompaction(off,{auto:true})).profile,'classic')
  assert.deepEqual(compactionOf(setCompaction(off,{profile:null})),before)
  assert.deepEqual(compactionOf(readSettings({compaction:{profile:'stable-guarded'}})),{auto:true,cap:null,share:.8})
  for(const v of ['stable-guarded',false,{},''])assert.throws(()=>setCompaction(old,{profile:v}))
})

test('disabled and below-cap turns stay intact, manual works while auto is off',async()=>{
  const original=globalThis.fetch
  let summaries=0,work=0
  globalThis.fetch=async(_url,init)=>{
    const body=JSON.parse(String(init?.body))
    const summarizing=body.messages.some((m:any)=>m.content.startsWith('<record>'))
    if(summarizing)summaries++
    else work++
    const content=summarizing?JSON.stringify({v:1,goal:[{source:1,text:'維護計算檔案'}],decisions:[],next:[],unresolved:[]}):'done'
    return stream([{index:0,delta:{role:'assistant',content},finish_reason:'stop'}],
      {prompt_tokens:700,completion_tokens:60,prompt_cache_hit_tokens:0,prompt_cache_miss_tokens:700})
  }
  function options(auto:boolean,size:number):TurnOptions{
    const settings=compactionOf(setCompaction(readSettings({}),{profile:'verified',auto,cap:6000}))
    const messages:StoredMessage[]=[
      {role:'user',content:'維護計算檔案\n'+'abc '.repeat(size)},
      {role:'assistant',content:'Ready.'},
      {role:'user',content:'check'}
    ]
    return {messages,signal:new AbortController().signal,workspace:'test',tools:new ToolRegistry(),alwaysAllowed:new Set(),
      activeContext:policy(compressionFlags(settings),'.','trial','model'),room:{settings,window:128000},
      connection:{provider:'test',model:'deepseek-flash',kind:'openai-chat',apiKey:'mock',baseURL:'http://127.0.0.1:1',reasoningEffort:'default'},
      checkpoint:()=>{},requestPermission:async()=> 'deny',emit:()=>{}}
  }
  try{
    const short=options(true,20),disabled=options(false,8500)
    await runTurn(short)
    await runTurn(disabled)
    assert.equal(work,2)
    assert.equal(summaries,0)
    assert.equal(disabled.messages.some(t=>t.role==='compaction'),false)
    const report=await compactConversation(disabled)
    assert.equal(report.done,true,JSON.stringify({report,summaries,work}))
    assert.equal(summaries,1)
    assert.ok(disabled.messages.some(t=>t.role==='compaction'&&t.trigger==='manual'&&t.summary?.card))
  }finally{globalThis.fetch=original}
})

test('a decision not restated after rollback is recoverable from stored history',async()=>{
  const original=globalThis.fetch
  let history:StoredMessage[]=[]
  let count=0
  globalThis.fetch=async(_url,init)=>{
    const body=JSON.parse(String(init?.body))
    const summary=body.messages.some((m:any)=>m.content.startsWith('<record>'))
    const record=body.messages.find((m:any)=>m.content.startsWith('<record>'))?.content??''
    const source=Number([...record.matchAll(/^\[m(\d+)\] \[user\]/gm)].at(-1)?.[1])
    const content=!summary?'ok':++count===2?'Maintenance continues.':
      JSON.stringify({v:1,goal:[{source,text:'維護計算檔案'}],decisions:[],next:[],unresolved:[]})
    return stream([{index:0,delta:{role:'assistant',content},finish_reason:'stop'}],
      {prompt_tokens:700,completion_tokens:60,prompt_cache_hit_tokens:0,prompt_cache_miss_tokens:700})
  }
  const rule='Northern Clip — 計算架構定案，改採 Cinema。'
  try{
    for(const profile of ['verified','classic','verified'] as const){
      const previous=history.filter(t=>t.role==='compaction').map(t=>JSON.stringify(t.summary))
      const settings=compactionOf(setCompaction(readSettings({}),{profile,cap:6000}))
      history.push({role:'user',content:(history.length?'':rule+'\n')+'維護計算檔案\n'+'abc '.repeat(8500)},
        {role:'assistant',content:'Received.'},{role:'user',content:'Check Northern Clip.'})
      await runTurn({messages:history,signal:new AbortController().signal,workspace:'test',tools:new ToolRegistry(),alwaysAllowed:new Set(),
        activeContext:policy(compressionFlags(settings,'stable-guarded'),'.','trial','model'),room:{settings,window:128000},
        connection:{provider:'test',model:'deepseek-flash',kind:'openai-chat',apiKey:'mock',baseURL:'http://127.0.0.1:1',reasoningEffort:'default'},
        checkpoint:()=>{},requestPermission:async()=> 'deny',emit:()=>{}})
      history=JSON.parse(sessionText({messages:history} as Session)).messages
      const marks=history.filter(t=>t.role==='compaction')
      assert.equal(marks.length,previous.length+1)
      assert.deepEqual(marks.slice(0,-1).map(t=>JSON.stringify(t.summary)),previous)
      const summary=marks.at(-1)!.summary!
      assert.equal(!!summary.card,profile==='verified')
      if(profile==='verified')assert.ok(summary.sent.includes('[m1 L1] '+rule))
    }
    assert.equal(count,3)
  }finally{globalThis.fetch=original}
})
