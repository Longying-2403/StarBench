import type { StepUsage } from '../shared/stats.ts'

/** Same currency per million tokens, supplied for one explicit provider/model. */
export type Rates = { hit: number; miss: number; output: number }

export function validRates(r?: Rates): r is Rates {
  return !!r && [r.hit, r.miss, r.output].every(n => Number.isFinite(n) && n >= 0) &&
    r.miss > 0 && r.hit <= r.miss && r.output > 0
}

export function estimatedFee(r: Rates | undefined, u?: StepUsage) {
  if (!validRates(r) || !u || u.cacheWrite || u.cacheRead === undefined || u.input === undefined || u.output === undefined ||
      ![u.cacheRead, u.input, u.output].every(n => Number.isSafeInteger(n) && n >= 0)) return
  return (r.hit * u.cacheRead + r.miss * u.input + r.output * u.output) / 1e6
}

// Turn-local only. The ratio is a proxy for the next request, never a claim of a cache hit.
export class ContextCost {
  private recent: { hit: number; total: number }[] = []
  rates?: Rates
  constructor(rates?: Rates) {
    if (validRates(rates)) this.rates = rates
  }
  observe(u?: StepUsage) {
    if (!u || estimatedFee(this.rates, u) === undefined || !((u.input ?? 0) + (u.cacheRead ?? 0))) {
      this.recent = []
      return
    }
    this.recent.push({ hit: u.cacheRead!, total: u.cacheRead! + u.input! })
    if (this.recent.length > 3) this.recent.shift()
  }
  gain(saved: number, log: boolean): number | undefined {
    const r = this.rates
    if (!r || !this.recent.length) return
    const hit = this.recent.reduce((sum, x) => sum + x.hit, 0) / this.recent.reduce((sum, x) => sum + x.total, 0)
    // Trial assumptions: allow for a lost prefix block, plus tool definitions and one lookup for logs.
    const allowance = 128 * hit * (r.miss - r.hit) + (log ? 384 * r.miss + 96 * r.output : 0)
    return (saved * (hit * r.hit + (1 - hit) * r.miss) - allowance) / 1e6
  }
}
