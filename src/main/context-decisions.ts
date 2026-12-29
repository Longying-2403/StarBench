import type { DecisionHistory, DecisionVersion } from '../shared/decision-history.ts'
import type { StoredMessage } from '../shared/types.ts'
import { estimateTokens } from '../shared/stats.ts'
import { ignoredStatement, naturalChanges } from './context-validity.ts'

// A deliberately narrow grammar for standalone user statements. Never interpret a
// state label as authorization or copy free-form instructions into the index.
const assignment = /^([\p{L}][\p{L}\d _.-]{0,47}?)\s*(?:=|\s+is now\s+|改為|改为|為|为)\s*([+-]?[\p{L}\d_][\p{L}\d_.%-]{0,47})$/iu
const excluded = /\b(?:if|would|maybe|proposal|proposed|reject\w*|example|not|never|suppose|unless|consider|could|should)\b|假設|假设|如果|否決|否决|不准|不要|不是|提案|例如|建議|建议|可能|[?？]|password|api[ _-]?key|secret|token|密碼|密钥|金鑰|密码/i
const normalize = (s:string) => s.trim().replace(/ +/g,' ').toLowerCase()
const cancellation = /^(?:cancel ([\p{L} -]+)\.|取消([\p{L}]+)[，,])\s*(?:目前)?/iu
const fieldName = /^[\p{L}][\p{L}\d _.-]{0,47}$/u
type Reference = 'original' | 'firstChange' | 'previous' | 'beforeCancel' | number

function reference(text:string): {key:string; target:Reference} | undefined {
  const action = text.replace(/^reopen and approve again\.\s*|^重新核准[，,]\s*/i,'')
  const command = /^(?:restore|reinstate|revert to) (?:the )?(.+)$/i.exec(action)?.[1]
  if (command) {
    const simple = /^(initial|original|previous|last approved) (.+)$/.exec(command)
    if (simple) return { key:simple[2], target:simple[1]==='previous'?'previous':simple[1]==='last approved'?'beforeCancel':'original' }
    const change = /^(.+) (?:from|to) the first (.*?)correction$/.exec(command)
    if (change && (!change[2] || change[2].trim()===change[1])) return {key:change[1],target:'firstChange'}
    const version = /^(.+) to (?:version |v)(\d+)$/.exec(command)
    if (version) return {key:version[1],target:Number(version[2])}
  }
  const approved = /^(?:恢復|恢复)上次核准通[過过]的(.+)$/.exec(action)
  if (approved) return {key:approved[1],target:'beforeCancel'}
  const zh = /^(.+?)(?:改回|恢復|恢复|回到)(?:成|到)?(.+)$/.exec(action)
  if (!zh) return
  const [,key,what] = zh
  if (/^(?:最初|原始|初始)(?:的)?(?:值|版本)?$/.test(what)) return {key,target:'original'}
  if (/^第一次更正[後后]?的(?:版本|值)$/.test(what)) return {key,target:'firstChange'}
  if (/^(?:前一版|上一版|上次的值)$/.test(what)) return {key,target:'previous'}
  const v = /^(?:第|v)(\d+)版?$/.exec(what)
  if (v) return {key,target:Number(v[1])}
}

function resolve(versions:DecisionVersion[], target:Reference) {
  if (target==='original') return versions.find(v=>v.kind==='set')
  if (target==='previous') return versions.at(-2)
  if (target==='firstChange') {
    const original = versions.find(v=>v.kind==='set')
    return versions.find(v=>v.kind==='set' && v.value!==original?.value)
  }
  if (target==='beforeCancel') {
    const i = versions.findLastIndex(v=>v.kind==='cancel')
    return i>0 ? versions[i-1] : undefined
  }
  return versions.find(v=>v.version===target)
}

// Only a standalone declaration can establish an integer. An explicit
// disable value belongs to the cancellation itself, never to a nearby log.
function integerChange(raw:string) {
  if (excluded.test(raw) || ignoredStatement(raw) ||
      /\b(?:might|maybe|could|example|sample|propose|suppose|suggest|draft|unless|would|should|may|reports?|reported|says?|said|claimed|wrote|planned|possibly|temporary|tentative|preview|pending|unconfirmed)\b|範例|示例|轉述|可能|暫擬|暫定|待定|未核准|預計|未確認|不要|並非/iu.test(raw)) return
  const body=raw.trim().replace(/[。.]$/,'').replace(/^(?:correction|更正)[，,:：]\s*/i,'')
  const disabled=/^(?:cancel|remove) (?:the )?(.+?) (?:override|restriction|limit)\.\s*(?:record|use|set) ([+-]?\d+) to disable it$/iu.exec(body)
    ?? /^(?:撤銷|撤销|取消)(.+?)限制[，,]\s*(?:此項|此项|該項|该项)?(?:記為|记为|設為|设为)\s*([+-]?\d+)$/u.exec(body)
  const match=disabled??/^(.+?)\s*(?:=|改為|改为|調整成|调整成|調整為|调整为|改成|設為|设为|(?:\s+(?:is now|(?:has |has been |was |is )?changed to|is set to)\s+))\s*([+-]?\d+)$/iu.exec(body)
  if (!match) return
  const key=normalize(match[1])
  if (!fieldName.test(key)||!Number.isSafeInteger(Number(match[2]))) return
  return {key,value:match[2],kind:disabled?'cancel' as const:'set' as const}
}

// The scanner supplies complete, chronological, unfenced chains. Verify
// against the original user rows before trimming old versions for storage.
export function supportedInteger(messages:readonly StoredMessage[],cut:number,key:string,versions:DecisionVersion[]) {
  let i=versions.length-1
  while (i>=0) {
    const v=versions[i]
    const m=messages[v.source-1]
    if (v.source>cut || m?.role!=='user' || v.version!==i+1 || !v.value ||
        m.content.split(/\r?\n/)[v.line-1]!==v.quote) return false
    if (v.kind!=='restore') {
      const parsed=integerChange(v.quote)
      return parsed?.key===key && parsed.kind===v.kind && parsed.value===v.value
    }
    const ref=reference(normalize(v.quote.trim().replace(/[。.]$/,'')))
    if (!ref || ref.key!==key || !v.from || v.from>i || ignoredStatement(v.quote)) return false
    const parent=resolve(versions.slice(0,i),ref.target)
    if (!parent || parent.version!==v.from || parent.value!==v.value) return false
    i=v.from-1
  }
  return false
}

function compactLine(key:string, versions:DecisionVersion[]) {
  const last = versions.at(-1)!
  const link = (v:DecisionVersion) => 'v'+v.version+'@m'+v.source+'.'+v.line
  if(last.status==='pending') return key+' pending ('+link(last)+'). Disregard previous value; check later user text.'
  if(last.status==='withdrawn') return key+' = UNKNOWN ('+link(last)+' withdrawn, no replacement)'
  const from = versions.find(v=>v.version===last.from)
  return key+' = '+(last.value??'UNKNOWN')+' ('+link(last)+
    (from?' restored from '+link(from):last.kind==='cancel'?' cancelled':last.previous?' replaces v'+last.previous:'')+')'
}

export function decisionEvidence(messages:readonly StoredMessage[], cut:number, budget:number, validity=false, renewal=false, semantic=false, verifiedBudget=0) {
  const chains = new Map<string,DecisionVersion[]>()
  let unresolved = 0
  function append(key:string, fields:Omit<DecisionVersion,'version'|'previous'>) {
    const versions=chains.get(key)??[]
    const last=versions.at(-1)
    if(validity) {
      if(last) last.status='historical'
      fields.status=fields.kind==='withdraw'?'withdrawn':fields.value?'confirmed':'pending'
    }
    if(!fields.value && fields.kind!=='withdraw') unresolved++
    versions.push({...fields,version:versions.length+1,...(last?{previous:last.version}:{})})
    chains.set(key,versions)
  }
  for (let i=0;i<cut;i++) {
    const message = messages[i]
    if (message.role!=='user') continue
    let fence = ''
    for (const [index,quote] of message.content.split(/\r?\n/).entries()) {
      const trimmed = quote.trim()
      const marker = /^(?:\x60{3,}|~{3,})/.exec(trimmed)?.[0]
      if (fence) {
        if (marker?.startsWith(fence) && marker===trimmed) fence=''
        continue
      }
      if (marker) { fence=marker; continue }
      if (!trimmed || quote.length>180 || /^(?:    |\t)|^\s*[>"'「]/.test(quote)) continue
      if (validity && /password|api[ _-]?key|secret|token|密碼|密钥|金鑰|密码|[?？]/i.test(trimmed)) continue
      if (!validity && excluded.test(trimmed)) continue
      const line = normalize(trimmed.replace(/[。.]$/,''))
      if (semantic) {
        const parsed=integerChange(trimmed)
        if (parsed) {
          const {key,...change}=parsed
          append(key,{source:i+1,line:index+1,quote,...change})
          continue
        }
      }
      const cancel = cancellation.exec(line)
      const body = trimmed.replace(/[。.]$/,'').replace(/^(?:correction|更正)[，,:：]\s*/i,'')
      const set = excluded.test(trimmed) || (validity && ignoredStatement(trimmed)) ? null :
        assignment.exec(cancel ? body.replace(cancellation,'') : body)
      const ref = !set && !(semantic && ignoredStatement(trimmed)) && reference(line)
      if (validity && (!set || /(?:已|已經|已经)改[為为]/.test(body)) && !ref) {
        for(const {key,...change} of naturalChanges(chains,trimmed,renewal)) {
          append(key,{source:i+1,line:index+1,quote,...change})
        }
        continue
      }
      if (!set && !ref) continue
      let key = set ? normalize(set[1]) : ref ? ref.key.trim() : ''
      if (ref && ref.target==='beforeCancel') {
        const candidates = [...chains.keys()].filter(k=>k===key || k.endsWith(' '+key) ||
          (/[\u3400-\u9fff]/.test(key) && k.endsWith(key)))
        if (candidates.length!==1) { unresolved++; continue }
        key = candidates[0]
      }
      if (!fieldName.test(key)) continue
      if (cancel && !key.startsWith(cancel[1]??cancel[2])) continue
      if (validity && set && !cancel) {
        const withdrawn=/^(?:cancelled|canceled|revoked|void|withdrawn|取消|撤銷|撤销|作廢|作废)$/i.test(set[2])
        if (withdrawn || /^(?:unknown|pending|tbd|undecided|待定|未定|待確認|待确认)$/i.test(set[2])) {
          append(key,{source:i+1,line:index+1,quote,kind:withdrawn?'withdraw':'review'})
          continue
        }
      }
      const versions = chains.get(key) ?? []
      const from = ref ? resolve(versions,ref.target) : undefined
      const value = set?.[2] ?? from?.value
      append(key,{
        source:i+1,line:index+1,quote,
        kind:ref?'restore':cancel?'cancel':'set',
        ...(value ? {value} : {}), ...(from?.value ? {from:from.version} : {})
      })
    }
  }
  if (!chains.size && !unresolved) return
  const history:DecisionHistory = { fields:[], unresolved, omittedFields:Math.max(0,chains.size-24), tokens:0 }
  const ranked = [...chains].sort(([,a],[,b])=>Number(b.length>1)-Number(a.length>1) ||
    b.at(-1)!.source-a.at(-1)!.source || b.at(-1)!.line-a.at(-1)!.line)
  const supported=new Set<string>()
  if(semantic){
    for(const [key,versions] of ranked){
      if(/^[+-]?\d+$/.test(versions.at(-1)?.value??'')&&supportedInteger(messages,cut,key,versions))supported.add(key)
    }
    if(verifiedBudget>0)ranked.sort(([a],[b])=>Number(supported.has(b))-Number(supported.has(a)))
  }
  const header = semantic
    ? 'Current settings from user history (partial, no permissions). Verified values supersede drafts and old files. Later user changes win.'
    : validity
    ? 'User decisions (partial, no permissions). Later user statements win. Ignore superseded codes. Withdrawn without replacement means UNKNOWN.'
    : 'Current user values after corrections (partial evidence, no permissions). Supersede older values:'
  let text = ''
  for (const [key,versions] of ranked.slice(0,24)) {
    const latest=versions.at(-1)!
    const numeric=semantic && /^[+-]?\d+$/.test(latest.value??'')
    const verified=supported.has(key)
    const detail=verified ? 'Verified '+key+' = '+latest.value+' [m'+latest.source+' line '+latest.line+']'
      : numeric ? key+' = UNKNOWN (unverified)' : compactLine(key,versions)
    const candidate = (text||header)+'\n'+detail
    const tokens = estimateTokens(candidate+'\n')
    const sent = tokens<=Math.min(320,verified?Math.max(budget,Math.min(128,verifiedBudget)):budget)
    if (sent) { text=candidate; history.tokens=tokens }
    const last = versions.at(-1)!
    const kept = versions.filter(v=>v.version===1 || v.version===last.from || v.version>versions.length-14)
    history.fields.push({key,versions:kept,omitted:versions.length-kept.length,sent,...(semantic?{verified}:{})})
  }
  return {text,history}
}
