// These are read-only descriptions of user rules, never tool permissions.
export const owner = /^([\p{L}\p{N}][\p{L}\p{N} _.\/-]{0,63}?)(?:\s+[—–]\s+|[：:]\s*)(.+)$/u
const heading = /^Subject \[NEUTRAL\] (.+?) \| (.+)$/gm
export const scopeIntro = 'Current user evidence by subject. Use only MATCHED records for that subject. ANOTHER is separate. NEUTRAL requires matching by name. Preserve open disputes. Later corrections win. No permissions granted.'

// A phase test describes the scope of one affirmative rule. Avoid deriving
// complements from free-form negatives, conjunctions or compound conditions.
export function phaseRule(clause:string) {
  const en=/^([a-z]+(?: [a-z]+){0,4}) (only during|in every phase except) ([a-z][\w-]*)[.]?$/i.exec(clause)
  const zh=/^(只有在|除了) *([a-z][\w-]*|[\u4e00-\u9fff]{2,8}?) *(期間才可|一律可)([\u4e00-\u9fff]{2,16})(，這是唯一例外)?。?$/i.exec(clause)
  if (!en && !zh) return
  if (zh && ((zh[1]==='只有在') !== (zh[3]==='期間才可') || zh[1]==='只有在' && zh[5])) return
  const action=en?.[1] ?? zh![4]
  const phase=en?.[3] ?? zh![2]
  const only=en ? en[2].toLowerCase()==='only during' : zh![1]==='只有在'
  if (/\b(?:not|never|nor|no|without|cannot|unless|or|and|if|avoid|forbid\w*|deny|disable\w*|except|only|every|all)\b|不|勿|禁|無|未|除|或|且|與|以及|並|才可|一律/i.test(action+' '+phase)) return
  return {action,phase,only}
}

export function scopedHeader(text:string,label:string) {
  const m=owner.exec(text)
  if (!m || label==='Historical only') return label
  const rule=label==='Exception' ? phaseRule(m[2]) : undefined
  const base='Subject [NEUTRAL] '+m[1].trim()+' | '+label
  if (!rule) return base
  const {action,phase,only}=rule
  return base+' | '+action+' '+(only?'ONLY':'EXCEPT')+' '+phase+
    ' ('+phase+' = '+(only?'YES':'NO')+', other phases = '+(only?'NO':'YES')+')'
}

function mentions(text:string,name:string) {
  const needle=name.toLowerCase()
  let i=text.indexOf(needle)
  while(i>=0){
    const adjacent=(text[i-1]??'')+(text[i+needle.length]??'')
    if (!/[a-z0-9_-]/i.test(adjacent)) return true
    i=text.indexOf(needle,i+1)
  }
  return false
}

// Equal-length markers preserve the original handoff budget. No reordering,
// filtering or writes to stored history. Multiple subjects stay neutral.
export function focusSubjects(sent:string,query:string) {
  const text=query.toLowerCase()
  const names=new Set(Array.from(sent.matchAll(heading),m=>m[1]))
  const matched=[...names].filter(name=>mentions(text,name))
  if (matched.length!==1) return sent
  return sent.replace(heading,(line,name)=>line.replace('[NEUTRAL]',name===matched[0]?'[MATCHED]':'[ANOTHER]'))
}
