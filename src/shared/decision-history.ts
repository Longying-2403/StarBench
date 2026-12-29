export interface DecisionVersion {
  source: number
  line: number
  quote: string
  version: number
  previous?: number
  kind: 'set' | 'cancel' | 'restore' | 'withdraw' | 'review'
  status?: 'confirmed' | 'pending' | 'withdrawn' | 'historical'
  value?: string
  from?: number
}

export interface DecisionHistory {
  fields: { key: string; versions: DecisionVersion[]; omitted: number; sent: boolean; verified?: boolean }[]
  unresolved: number
  omittedFields: number
  tokens: number
}
