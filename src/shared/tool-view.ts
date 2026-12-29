/** Optional, versioned local metadata. Never serialize this object into a model request. */
export interface ToolView {
  sessionId: string
  resultId: string
  scope: string
  kind: 'page' | 'summary' | 'unchanged' | 'overlap' | 'diff' | 'log' | 'search'
  text: string
  bytes: number
  complete: boolean
  reason?: string
  digest?: string
  encoding: string
  resource?: string
  revision?: string
  range?: [number, number]
  whole?: boolean
  baseId?: string
  commandKey?: string
  exitCode?: number
}
export interface ResultPage {
  text: string
  next?: { offset: number; charOffset: number }
}
type Fact = { source: number; text: string }
/** Local source numbers aligned with the card. Never send this index to the model. */
export interface MemorySources {
  constraints: number[][]
  checks: number[][]
}
export interface StateCard {
  v: 1
  /** Verbatim user lines, oldest first. A later correction takes precedence. */
  constraints?: Fact[]
  goal: Fact[]
  decisions: Fact[]
  unresolved: Fact[]
  next: Fact[]
  checks: { source: number; exit: number }[]
  searchRefs: string[]
  changedFiles: string[]
  readFiles: string[]
  pendingCalls: string[]
}
