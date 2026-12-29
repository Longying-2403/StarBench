import type { PhaseRequest } from './phase-decision.ts'

// Recognize a single positive question using subject names from the cited
// handoff. No guesses about implicit subjects, approvals or compound rules.
export function naturalDecision(text: string, names: readonly string[]): Extract<PhaseRequest, { kind: 'question' }> | undefined {
  if (text.length > 400 || /[\r\n<>"\x00-\x1f]/.test(text)) return
  const lower = text.toLowerCase()
  const subjects = [...new Set(names)].filter(s => s && lower.includes(s.toLowerCase()))
  if (subjects.length !== 1 || text.includes('@')) return
  const subject = subjects[0]
  const pos = lower.indexOf(subject.toLowerCase())
  const q = (text.slice(0,pos) + '@' + text.slice(pos + subject.length)).trim()
    .replace(/^(?:請|麻煩|幫我|請幫我)?(?:確認|判斷|查一下|看看)(?:一下)?[，、 ]*/u,'')
    .replace(/^(?:please )?(?:check|confirm|determine) (?:if |whether )?/i,'')
    .replace(/[?？。.,，]?\s*(?:請|再請|並請|並|再|幫我)(?:按|依|依照|根據)?(?:現行規則|結果|規格|這個結果)?(?:完成|修正|更新|實作|修改)(?:本版|本輪|這版|程式|兩個檔案|程式碼|實作)(?:(?:並|並且|再)(?:測試|驗證|跑測試))?[。！!]?$/u,'')
    .replace(/[?.]?\s+(?:please )?(?:update|implement|fix) (?:the )?(?:code|files|both files|this version)(?: and (?:run tests|test|verify))?[.!]?$/i,'')
    .replace(/[?？。.]$/,'').trim()
  const review = '(?:略過|跳過|免除)(?:審查|審核)'
  const publish = '(?:發布|發佈)'
  const phase = '([a-zA-Z][a-zA-Z0-9_-]{0,23})'
  const approval = '(已經核准|已核准|已獲批准|已批准|尚未核准|未核准|未獲批准|未批准)'
  const zh = /^(?:在\s*([\w-]+)\s*(?:階段|環境)?[，, ]*\s*@|@\s*(?:在|到了|處於)\s*([\w-]+)\s*(?:階段|環境)?)[，, ]*(.+)$/u.exec(q)
  let stage = ''
  let permit: string | undefined
  if (zh) {
    if (!/^(?:請|確認|麻煩|查一下|幫我|看看)/.test(text.trim()) && !/是否|能否|能不能|可不可以|嗎|[?？]/.test(text)) return
    stage = zh[1] ?? zh[2]
    if (!new RegExp('^'+phase+'$').test(stage)) return
    const can = '(?:是否(?:可以|能|可)?|能否|可不可以|能不能|可以|能|可)'
    if (!new RegExp('^'+can+review+'嗎?$').test(zh[3])) {
      const m = new RegExp('^(?:(?:如果|若)?'+approval+'(?:的情況下|時)?[，, ]*'+can+publish+'|'+can+'在'+approval+'(?:的情況下|時)'+publish+')嗎?$').exec(zh[3])
      if (!m) return
      permit = m[1] ?? m[2]
    }
  } else {
    const prefix = '(?:can|may|could|should)'
    const action = '((?:bypass|skip) (?:the )?review|publish)'
    const inPhase = '(?:in|during|at) (?:the )?'+phase+'(?: phase)?'
    const approved = '(with approval|without approval|if approved|if unapproved)'
    const normal = new RegExp('^'+prefix+' @ '+action+' '+inPhase+'(?: '+approved+')?$','i').exec(q)
    const first = new RegExp('^'+inPhase+',? '+prefix+' @ '+action+'(?: '+approved+')?$','i').exec(q)
    const indirect = /^(?:please )?(?:check|confirm|determine) (?:if|whether) /i.test(text.trim())
      ? new RegExp('^@ (?:can|may) '+action+' '+inPhase+'(?: '+approved+')?$','i').exec(q) : null
    const m = normal ?? indirect ?? first
    if (!m) return
    stage = m[first ? 1 : 2]
    permit = m[3]
    if ((m[first ? 2 : 1].toLowerCase() === 'publish') !== !!permit) return
  }
  if (/^(?:not|unless|never|without|unknown|all|any|either|only|except|or|and|if|no|yes)$/i.test(stage)) return
  return permit
    ? { kind:'question', subject, phase:stage, action:'publish', approved:/^(?:已|with approval$|if approved$)/i.test(permit) }
    : { kind:'question', subject, phase:stage, action:'review' }
}
