import type { StoredMessage } from '../shared/types.ts'
import { estimateTokens } from '../shared/stats.ts'
import type { ActiveContext, Capture } from './active-context.ts'

// 1.25 times the initial 5,964-token short-task peak, rounded up to a power of two.
// This is a trial crossover, not a model limit. Small windows move it closer.
const SHORT_HEADROOM = 8192
export type Load = {
  used: number
  threshold?: number
  summarized: boolean
  steps: number
}

export function loadOf(history: readonly StoredMessage[], used: number, threshold?: number): Load {
  let steps = 0
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i]
    if (m.role === 'compaction' && m.summary) return { used, threshold, summarized: true, steps }
    if (m.role === 'assistant' && m.tool_calls?.length) steps++
  }
  return { used, threshold, summarized: false, steps }
}

/** Choose only for this unsent tool result. Nothing on disk or in a prior message is promoted. */
export function forResult(env: ActiveContext, load: Load, capture: Capture, output: string): ActiveContext | undefined {
  const start = Math.min(SHORT_HEADROOM, (load.threshold ?? Infinity) / 4)
  const tokens = estimateTokens(output)
  const projected = load.used + tokens
  const pressure = load.threshold !== undefined && projected >= load.threshold * 0.6
  const continuing = load.summarized || load.steps >= 6
  if (capture.kind === 'page') {
    // Keep a recoverable base for a large first read, without changing its visible contents.
    if (continuing || projected >= start || tokens >= start / 2) return env
    return
  }
  // A clipped output needs a route back to the retained range, even on the first tool call.
  const clipped = capture.reason || capture.raw.length > output.length ||
    output.includes('[truncated ') || output.includes('[cut here to fit the model')
  if (clipped) return env
  if (capture.kind === 'search') return
  // A summary can add a round trip. Keep inexpensive, complete logs in the request.
  if (pressure || (continuing && tokens >= 512) || tokens >= start) return env
  return
}
