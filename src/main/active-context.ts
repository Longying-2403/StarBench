import type { StoredMessage, ToolCall } from '../shared/types.ts'
import type { ToolView } from '../shared/tool-view.ts'
import { estimateTokens } from '../shared/stats.ts'
import { cutAt } from '../shared/well-formed.ts'
import { digest, readResult, saveResult, searchResult } from './result-store.ts'
import type { ToolDefinition } from './tools.ts'
import type { ContextCost, Rates } from './context-cost.ts'

export interface ActiveContext {
  root: string
  sessionId: string
  scope: string
  capture: boolean
  filter: boolean
  dedupe: boolean
  diff: boolean
  priority: boolean
  cards: boolean
  budget: boolean
  index: boolean
  verify: boolean
  economy: boolean
  continuity: boolean
  adaptive: boolean
  fidelity?: boolean
  decisions?: boolean
  validity?: boolean
  renewal?: boolean
  recovery?: boolean
  compactRepair?: boolean
  fieldRepair?: boolean
  capacity?: boolean
  capacityJson?: boolean
  memoryDedup?: boolean
  stableSummary?: boolean
  stableClauses?: boolean
  stableBrief?: boolean
  stableSources?: boolean
  semanticDecisions?: boolean
  semanticDelivery?: boolean
  reconcile?: boolean
  decisionAliases?: boolean
  targetPriority?: boolean
  signedValues?: boolean
  distinctOrigins?: boolean
  narrative?: boolean
  currentDecisions?: boolean
  scopedDecisions?: boolean
  truthTables?: boolean
  decisionFocus?: boolean
  decisionRead?: 'check' | 'joint' | 'natural-check' | 'natural' | 'routing' | 'routing-check' | 'intent' | 'intent-check' | 'meaning' | 'sources' | 'mixed' | 'guarded'
  schemaRetry?: boolean
  actionView?: import('./context-action.ts').ActionView
  rates?: Rates
}

export function policy(flags: string | undefined, root: string, sessionId: string, destination: string, rates?: Rates): ActiveContext | undefined {
  const set = new Set(flags?.split(','))
  const decisionRead = set.has('stable-guarded') ? 'guarded' : set.has('stable-mixed') ? 'mixed' : set.has('stable-work-split') ? 'sources' : set.has('stable-meaning') ? 'meaning' :
    set.has('stable-intent') ? 'intent' : set.has('stable-intent-check') ? 'intent-check' :
    set.has('stable-routing') ? 'routing' : set.has('stable-routing-check') ? 'routing-check' :
    set.has('stable-natural') ? 'natural' : set.has('stable-natural-check') ? 'natural-check' :
    set.has('stable-joint') ? 'joint' : set.has('stable-check') ? 'check' : undefined
  if (decisionRead) set.add('stable-truth')
  if (set.has('stable-action-split') || set.has('stable-action-lean')) set.add('stable-truth')
  if (set.has('stable-action-route') || set.has('stable-action-only') || set.has('stable-action-mark')) set.add('stable-truth')
  if (set.has('stable-truth')) set.add('stable-scope')
  if (set.has('stable-scope')) set.add('stable-current')
  if (set.has('stable-current')) set.add('stable-narrative')
  if (set.has('stable-narrative')) set.add('stable-origins')
  if (set.has('stable-origins')) set.add('stable-signed')
  if (set.has('stable-signed')) set.add('stable-targets')
  if (set.has('stable-targets')) set.add('stable-aliases')
  if (set.has('stable-aliases')) set.add('stable-reconcile')
  if (set.has('stable-reconcile')) set.add('stable-delivery')
  if (set.has('stable-delivery')) set.add('stable-semantic')
  if (set.has('stable-semantic')) set.add('stable-sources')
  if (set.has('stable-sources')) set.add('stable-brief')
  if (set.has('stable-brief')) set.add('stable-clauses')
  if (set.has('stable-clauses')) set.add('stable-summary')
  if (set.has('stable-summary')) set.add('memory-dedup')
  if (set.has('memory-dedup')) set.add('capacity-json')
  if (set.has('capacity-json')) set.add('capacity')
  if (set.has('recovery-compact') || set.has('recovery-fields') || set.has('capacity')) set.add('recovery')
  if (set.has('recovery')) set.add('renewal')
  if (set.has('renewal')) set.add('validity')
  if (set.has('validity')) set.add('decisions')
  if (set.has('decisions')) set.add('fidelity')
  if (set.has('fidelity')) set.add('adaptive')
  if (set.has('adaptive')) {
    for (const key of ['index', 'verify', 'continuity', 'budget']) set.add(key)
  }
  if (set.has('index')) set.add('filter')
  if (set.has('verify')) set.add('diff')
  if (set.has('continuity')) set.add('cards')
  const on = (name: string) => set.has('all') || set.has(name)
  if (!['capture', 'filter', 'dedupe', 'diff', 'priority', 'cards', 'budget'].some(on)) return
  return {
    root,
    sessionId,
    scope: digest(destination),
    index: set.has('index'),
    verify: set.has('verify'),
    economy: set.has('economy'),
    continuity: set.has('continuity'),
    adaptive: set.has('adaptive'),
    fidelity: set.has('fidelity'),
    decisions: set.has('decisions'),
    validity: set.has('validity'),
    renewal: set.has('renewal'),
    recovery: set.has('recovery'),
    compactRepair: set.has('recovery-compact'),
    fieldRepair: set.has('recovery-fields'),
    capacity: set.has('capacity'),
    capacityJson: set.has('capacity-json'),
    memoryDedup: set.has('memory-dedup'),
    stableSummary: set.has('stable-summary'),
    stableClauses: set.has('stable-clauses'),
    stableBrief: set.has('stable-brief'),
    stableSources: set.has('stable-sources'),
    semanticDecisions: set.has('stable-semantic'),
    semanticDelivery: set.has('stable-delivery'),
    reconcile: set.has('stable-reconcile'),
    decisionAliases: set.has('stable-aliases'),
    targetPriority: set.has('stable-targets'),
    signedValues: set.has('stable-signed'),
    distinctOrigins: set.has('stable-origins'),
    narrative: set.has('stable-narrative'),
    currentDecisions: set.has('stable-current'),
    scopedDecisions: set.has('stable-scope'),
    truthTables: set.has('stable-truth'),
    ...(set.has('stable-truth') && set.has('decision-focus') ? { decisionFocus: true } : {}),
    ...(decisionRead ? { decisionRead } : {}),
    ...(set.has('stable-schema-retry') ? {schemaRetry:true} : {}),
    actionView: set.has('stable-action-lean') ? 'lean' : set.has('stable-action-split') ? 'split' :
      set.has('stable-action-route') ? 'route' : set.has('stable-action-only') ? 'only' : set.has('stable-action-mark') ? 'mark' : undefined,
    rates,
    capture: on('capture') || on('filter') || on('dedupe') || on('diff'),
    filter: on('filter'),
    dedupe: on('dedupe') || on('diff'),
    diff: on('diff'),
    priority: on('priority') || on('cards'),
    cards: on('cards'),
    budget: on('budget')
  }
}

export type Capture =
  | { kind: 'page'; raw: string; source: string; path: string; encoding: string; range: [number, number]; whole: boolean; force: boolean }
  | { kind: 'log'; raw: string; command: string; ms: number; exitCode?: number; reason?: string }
  | { kind: 'search'; raw: string; reason?: string }

export type Result = Extract<StoredMessage, { role: 'tool' }>
export const toolText = (m: Result): string => m.cleared ?? m.viewV1?.text ?? m.content

// Re-evaluate dependencies against the selected suffix, never against the session on disk.
export function visibleResults(history: readonly StoredMessage[], first = 0): Map<Result, string> {
  const bases = new Map<string, ToolView>()
  const text = new Map<Result, string>()
  for (let i = first; i < history.length; i++) {
    const m = history[i]
    if (m.role === 'compaction' && m.summary) bases.clear()
    if (m.role !== 'tool') continue
    const v = m.viewV1
    let value = toolText(m)
    if (v && m.cleared === undefined) {
      if (v.kind === 'page' && v.range && v.text === m.content) bases.set(v.resultId, v)
      if (v.kind === 'unchanged' || v.kind === 'diff' || v.kind === 'overlap') {
        const base = v.baseId && bases.get(v.baseId)
        if (
          !base ||
          base.scope !== v.scope ||
          base.sessionId !== v.sessionId ||
          base.resource !== v.resource ||
          (v.kind === 'overlap' && overlapText(base, v, m.content) !== v.text) ||
          (v.kind === 'unchanged' && !samePageRows(base, v, m.content)) ||
          (v.kind === 'diff' && !base.whole)
        )
          value = m.content
      }
    }
    text.set(m, value)
  }
  return text
}

export function commandSummary(log: Extract<Capture, { kind: 'log' }>, indexed = false): string | undefined {
  if (log.reason || log.exitCode === undefined || /[;&|><\n\r$()]/.test(log.command) || log.raw.length > 2_000_000) return
  const node = /^node(?:\.exe)?\s+--test(?:\s|$)/i.test(log.command)
  const tsc = /^(?:npx\s+)?tsc(?:\.cmd)?(?:\s|$)/i.test(log.command)
  if (!node && !tsc) return
  const lines = log.raw.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/)
  const status = ['exit ' + log.exitCode, log.ms + ' ms']
  if (node) {
    const counts = new Map<string, number>()
    for (const line of lines) {
      const match = /^[ℹ#]\s+(tests|pass|fail|skipped|cancelled|todo)\s+(\d+)\s*$/.exec(line)
      if (match) {
        if (counts.has(match[1])) return
        counts.set(match[1], Number(match[2]))
      }
    }
    if (!['tests', 'pass', 'fail', 'skipped'].every((k) => counts.has(k))) return
    const failed = counts.get('fail')! + (counts.get('cancelled') ?? 0)
    if (
      failed > 0 !== (log.exitCode !== 0) ||
      counts.get('tests') !== failed + counts.get('pass')! + counts.get('skipped')! + (counts.get('todo') ?? 0)
    )
      return
    for (const [key, value] of counts) status.push(key + ' ' + value)
    if (!counts.get('tests')) status.push('NO TESTS RUN')
  }
  const errors = lines.findIndex((line) => /error TS\d+|^not ok |^✖|AssertionError|^Error:/i.test(line))
  if (errors >= 0 !== (log.exitCode !== 0)) return
  const warnings = lines.filter((line) => /\bwarn(?:ing)?s?\b/i.test(line))
  const artifacts = lines.filter((line) => /^(?:TSFILE:|artifact:|output:)/i.test(line))
  if (tsc && errors < 0 && !artifacts.length && !warnings.length) return
  status.push('warning lines ' + warnings.length)
  if (indexed) {
    status.push('lines ' + (lines.length - Number(lines.at(-1) === '')))
    const selected = new Set<number>()
    let warned = 0, produced = 0
    lines.forEach((line, i) => {
      if ((errors >= 0 && i >= errors - 1 && i < errors + 12) || i >= lines.length - 8 ||
          (/\bwarn(?:ing)?s?\b/i.test(line) && warned++ < 5) || (/^(?:TSFILE:|artifact:|output:)/i.test(line) && produced++ < 5)) selected.add(i)
    })
    return [status.join(' | '), ...Array.from(selected, i => (i + 1) + '\t' + lines[i])].join('\n')
  }
  const first = errors < 0 ? [] : lines.slice(Math.max(0, errors - 1), errors + 12)
  return [status.join(' | '), ...first, ...warnings.slice(0, 5), ...artifacts.slice(0, 5), ...lines.slice(-8)].join('\n')
}

// One bounded hunk. Large or distant changes naturally fall back to a normal read.
export function verifiedDiff(before: string[], after: string[], path: string): string | undefined {
  const started = performance.now()
  let left = 0,
    right = 0
  while (left < before.length && left < after.length && before[left] === after[left]) left++
  if (left === before.length && left === after.length) return
  while (right < Math.min(before.length, after.length) - left && before.at(-right - 1) === after.at(-right - 1)) right++
  const from = Math.max(0, left - 3),
    tail = Math.max(0, right - 3)
  const old = before.slice(from, before.length - tail),
    next = after.slice(from, after.length - tail)
  const hunk = [
    ...before.slice(from, left).map((s) => ' ' + s),
    ...before.slice(left, before.length - right).map((s) => '-' + s),
    ...after.slice(left, after.length - right).map((s) => '+' + s),
    ...before.slice(before.length - right, before.length - tail).map((s) => ' ' + s)
  ]
  const oldLines = hunk.filter((s) => s[0] !== '+').map((s) => s.slice(1))
  const newLines = hunk.filter((s) => s[0] !== '-').map((s) => s.slice(1))
  const applied = before.slice()
  if (JSON.stringify(oldLines) !== JSON.stringify(old)) return
  applied.splice(from, old.length, ...newLines)
  if (JSON.stringify(applied) !== JSON.stringify(after) || performance.now() - started > 100) return
  return ['--- a/' + path, '+++ b/' + path, '@@ -' + (from + 1) + ',' + old.length + ' +' + (from + 1) + ',' + next.length + ' @@', ...hunk].join(
    '\n'
  )
}

function samePageRows(base: ToolView, current: ToolView, content: string): boolean {
  if (!base.range || !current.range || !base.revision || base.revision !== current.revision) return false
  const [start, end] = current.range
  if (base.range[0] > start || base.range[1] < end) return false
  const previous = base.text.split('\n')
  const rows = content.split('\n')
  rows.pop() // The continuation can differ for a subrange.
  const offset = start - base.range[0]
  return rows.length === end - start + 1 && rows.every((row, i) => row === previous[offset + i])
}

// Only compare numbered rows visible in the transcript. A different revision can still
// share rows, but a moved line, an edit or even a whitespace change ends the run.
function overlapText(base: ToolView, current: ToolView, content: string): string | undefined {
  if (!base.range || !current.range || !base.complete || !current.complete || !base.resource ||
      base.encoding !== current.encoding) return
  const [from, to] = base.range
  const [start, end] = current.range
  if (![from, to, start, end].every(Number.isSafeInteger)) return
  const old = base.text.split('\n')
  const rows = content.split('\n')
  if (old.length !== to - from + 2 || rows.length !== end - start + 2) return
  let best = -1, size = 0, run = 0
  for (let n = Math.max(from, start); n <= Math.min(to, end); n++) {
    const row = rows[n - start]
    run = row.startsWith(n + '\t') && row === old[n - from] ? run + 1 : 0
    if (run > size) {
      size = run
      best = n - run + 1
    }
  }
  if (!size) return
  const note = `[Lines ${best}-${best + size - 1} identical to prior read ${from}-${to} of this file. Read again for full text.]`
  rows.splice(best - start, size, note)
  return rows.join('\n')
}

function selectFile(view: ToolView, file: Extract<Capture, { kind: 'page' }>, prior: readonly StoredMessage[], env: ActiveContext, relative: string) {
  const [start, requestedEnd] = file.range
  const lines = view.text.split('\n')
  const note = lines.pop()
  // readFilePage can fit fewer complete rows than the archive contains.
  const end = env.adaptive ? start + lines.length - 1 : requestedEnd
  if (env.adaptive) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start < 1 || !lines.length || end > requestedEnd) return
    if (note === '[EOF]') {
      if (end !== requestedEnd && !(end + 1 === requestedEnd && file.source.endsWith('\n'))) return
    } else {
      const match = /^\[Lines (\d+)-(\d+) of (\d+)\. Continue read_file with offset=(\d+)\.\]$/.exec(note ?? '')
      if (!match || +match[1] !== start || +match[2] !== end || +match[3] <= end || +match[4] !== end + 1) return
    }
  }
  if (
    file.encoding !== 'utf8' ||
    !file.raw ||
    !view.complete ||
    lines.length !== end - start + 1 ||
    !(note === '[EOF]' || note?.startsWith('[Lines ')) ||
    lines.some((s, i) => !s.startsWith(String(start + i) + '\t'))
  )
    return
  view.resource = digest(JSON.stringify([file.path, relative, file.encoding]))
  view.revision = digest(file.source)
  view.range = [start, end]
  const eol = file.source.includes('\r\n') ? 'CRLF' : 'LF'
  view.whole = file.whole && note === '[EOF]' && !/\r(?!\n)/.test(file.source) && !(eol === 'CRLF' && /(?<!\r)\n/.test(file.source))
  view.encoding = file.encoding + '-' + eol + (file.source.endsWith('\n') ? '-terminated' : '-no-final-newline')
  if (!env.dedupe || file.force) return
  for (let i = prior.length - 1; i >= 0; i--) {
    const prev = prior[i]
    if (prev.role === 'compaction' && prev.summary) break
    if (prev.role !== 'tool' || prev.cleared !== undefined) continue
    const base = prev.viewV1
    if (!base?.range || base.sessionId !== view.sessionId || base.scope !== view.scope || base.resource !== view.resource) continue
    if (env.adaptive && (base.range[1] < start || base.range[0] > end)) continue
    if (base.kind === 'unchanged' && base.range[0] === start && base.range[1] === end) return
    if (base.kind !== 'page' || base.text !== prev.content) {
      // Never chain a reference or skip a newer overlapping view to cite a stale page.
      if (env.adaptive) return
      continue
    }
    let candidate: string | undefined
    let kind: ToolView['kind'] = 'unchanged'
    if (base.revision === view.revision && base.range[0] <= start && base.range[1] >= end) {
      if (env.adaptive && !samePageRows(base, view, view.text)) return
      candidate = env.adaptive
        ? `[unchanged ${JSON.stringify(relative)} lines ${start}-${end}. Read again for full text.]\n${note}`
        : env.verify
          ? `[verified unchanged ${JSON.stringify(relative)} lines ${start}-${end}. Use mode=full to repeat.]`
          : `[unchanged ${JSON.stringify(relative)} lines ${start}-${end}; see prior read ${base.resultId}. Use read_file force=true to repeat.]`
    } else if (env.diff && view.whole && base.whole && base.encoding === view.encoding && !/[\r\n]/.test(relative)) {
      kind = 'diff'
      const diff = verifiedDiff(
        base.text
          .split('\n')
          .slice(0, -1)
          .map((s) => s.slice(s.indexOf('\t') + 1)),
        lines.map((s) => s.slice(s.indexOf('\t') + 1)),
        relative
      )
      if (diff) candidate = '[diff ' + base.revision?.slice(0, 12) + ' -> ' + view.revision.slice(0, 12) + ' ' + view.encoding +
        (env.adaptive ? '. Read again for full text.' : '') + ']\n' + diff
    } else if (env.adaptive && !view.whole) {
      kind = 'overlap'
      candidate = overlapText(base, view, view.text)
    }
    if (candidate && estimateTokens(candidate) < estimateTokens(view.text)) {
      view.kind = kind
      view.baseId = base.resultId
      view.text = candidate
    }
    return
  }
}

export async function makeView(
  env: ActiveContext,
  capture: Capture,
  call: ToolCall,
  content: string,
  history: readonly StoredMessage[],
  max?: number,
  cost?: ContextCost
) {
  const view = await saveResult(env.root, env.sessionId, env.scope, capture.raw, 'reason' in capture ? capture.reason : undefined)
  view.kind = capture.kind
  view.text = content
  let args: { path?: string; verbatim?: boolean; mode?: string } = {}
  try {
    args = JSON.parse(call.arguments) ?? {}
  } catch {
    /* keep the bounded original */
  }
  if (capture.kind === 'page' && typeof args.path === 'string')
    selectFile(view, env.verify && args.mode === 'full' ? { ...capture, force: true } : capture, history, env, args.path)
  if (capture.kind === 'log') {
    view.commandKey = digest(env.scope + capture.command)
    view.exitCode = capture.exitCode
    if (env.filter && view.complete && !args.verbatim) {
      const summary = commandSummary(capture, env.index)
      const text = summary && summary + '\n[read_tool_result ' + view.resultId +
        (env.index ? ' by line or search_tool_result by literal text]' : ' offset=1]')
      if (text && estimateTokens(text) < estimateTokens(content) && estimateTokens(text) <= (max ?? Infinity)) {
        view.text = text
        view.kind = 'summary'
      }
    }
  }
  if (env.economy && (view.baseId || view.kind === 'summary')) {
    const gain = cost?.gain(estimateTokens(content) - estimateTokens(view.text), capture.kind === 'log')
    if (gain === undefined || gain <= 0) {
      view.kind = capture.kind
      view.text = content
      delete view.baseId
    }
  }
  if (
    env.filter &&
    view.digest &&
    (capture.kind === 'search' || capture.kind === 'log') &&
    view.kind !== 'summary' &&
    (capture.raw.length > content.length || !view.complete || content.includes('[truncated ') ||
      (env.adaptive && content.includes('[cut here to fit the model')))
  ) {
    const hint = '\n[read_tool_result ' + view.resultId + ' offset=1' + (view.complete ? '' : ' partial') + ']'
    if (estimateTokens(content + hint) <= (max ?? Infinity)) view.text = content + hint
    else if (max && max > estimateTokens(hint) + 32) {
      const status = capture.kind === 'log' && capture.exitCode !== undefined ? '\n[exit code ' + capture.exitCode + ']' : ''
      const room = max - estimateTokens(hint + status) - 6
      let left = 0,
        right = content.length
      while (left < right) {
        const mid = Math.ceil((left + right) / 2)
        if (estimateTokens(content.slice(0, mid)) <= room) left = mid
        else right = mid - 1
      }
      view.text = cutAt(content, left) + '…' + status + hint
    }
  }
  return view
}

export const continueTool: ToolDefinition = {
  name: 'read_tool_result',
  description: 'Read more lines of a retained tool result. Use its id, 1-based offset and optional code point charOffset.',
  parameters: {
    type: 'object',
    properties: { resultId: { type: 'string' }, offset: { type: 'integer' }, limit: { type: 'integer' }, charOffset: { type: 'integer' } },
    required: ['resultId', 'offset']
  }
}

export const searchTool: ToolDefinition = {
  name: 'search_tool_result',
  description: 'Find exact case-sensitive text in a retained result. Returns numbered snippets. No regex. Use offset for the next matching line.',
  parameters: {
    type: 'object',
    properties: {
      resultId: { type: 'string' }, query: { type: 'string', maxLength: 128 },
      limit: { type: 'integer', minimum: 1, maximum: 12 }, offset: { type: 'integer', minimum: 1 }
    },
    required: ['resultId', 'query']
  }
}

export async function continueResult(env: ActiveContext, history: StoredMessage[], call: ToolCall, max?: number): Promise<string> {
  try {
    const args = JSON.parse(call.arguments)
    const { resultId, offset, limit = 100, charOffset = 0 } = args
    if (!history.some((m) => m.role === 'tool' && m.cleared === undefined && m.viewV1?.resultId === resultId &&
        m.viewV1?.sessionId === env.sessionId && m.viewV1.scope === env.scope && m.viewV1.text.includes('read_tool_result ' + resultId)))
      throw new Error()
    if (call.name === searchTool.name) {
      if (!env.index || Object.keys(args).some(k => !['resultId', 'query', 'offset', 'limit'].includes(k))) throw new Error()
      return await searchResult(env.root, env.sessionId, history, resultId, env.scope, args.query, args.limit, offset)
    }
    const page = await readResult(
      env.root,
      env.sessionId,
      history,
      resultId,
      offset,
      limit,
      charOffset,
      env.scope,
      Math.max(1, Math.min(23000, (max ?? 23050) - 50))
    )
    return (
      page.text +
      '\n[From line ' +
      offset +
      ', ' +
      (page.next ? 'continue offset=' + page.next.offset + ' charOffset=' + page.next.charOffset : 'end of saved output') +
      ']'
    )
  } catch {
    return 'Error: tool result unavailable or range invalid.'
  }
}
