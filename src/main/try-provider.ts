// Tries a provider out as its form has it, before it is saved (the 测试 button of the form), in
// two steps the page takes one after the other. First the service is asked for its models, which
// shows whether it can be reached, and with most services whether it takes the key. Then the model
// of the form is sent a few words and has to answer, which shows the rest: that the key may be
// used, that there is money or quota left, and that the model is there. The second step costs a
// few tokens. It is no part of any conversation: it is counted on the usage page alone, and not
// told to the plugins that watch requests (trace.ts), each of which has its conversation.
// What may be sent to which address is settled before this: the connection is made by the rules
// of saving (`trialConnection` in store.ts).
// Nothing in this file depends on Electron.

import { isLocalAddress } from '../shared/types.ts'
import type { StepMeasure } from '../shared/stats.ts'
import type { ProviderTestResult, ProviderTestStep } from '../shared/types.ts'
import { ui } from '../shared/ui-text.ts'
import { ReplyStopped, askAside } from './agent.ts'
import { adapterFor } from './providers/index.ts'
import type { Connection } from './providers/index.ts'
import { offersNoList, problemOf } from './service-problem.ts'
import { titleEffort } from './title.ts'

/** What the model is told and asked. Short, and answered in a word: nobody reads the answer. */
const SYSTEM = 'This message only checks that the connection works. Reply with the single word OK.'
const ASKED = 'Reply with OK.'

/** How long the model is given to answer, in milliseconds. One on the person's own computer may have to be loaded first, which takes its time. */
const WAIT_MS = { away: 60_000, local: 180_000 }

export interface TryOptions {
  /** Hears what the second step cost, where the app keeps count. */
  measured?: (measure: StepMeasure) => void
  /** Ends the step: the form was left or changed, and nobody waits for the answer any more. */
  signal?: AbortSignal
  /** How long the model is given, for tests. */
  waitMs?: number
}

async function tryList(connection: Connection, options: TryOptions): Promise<ProviderTestResult> {
  try {
    const { length } = await adapterFor(connection.kind).listModels(connection, options.signal ? { signal: options.signal } : {})
    // An address that answers with a page of some kind comes out as an empty list, and so says as little as one without a list.
    return length ? { models: length } : { models: 0, unlisted: true }
  } catch (err) {
    // Given up on: what the request failed with then says nothing of the service.
    if (options.signal?.aborted) return { problem: { reason: ui('测试中断了') } }
    return { problem: problemOf(err, connection, 'list'), ...(offersNoList(err) ? { unlisted: true } : {}) }
  }
}

async function tryModel(connection: Connection, options: TryOptions): Promise<ProviderTestResult> {
  const wait = options.waitMs ?? (isLocalAddress(connection.baseURL) ? WAIT_MS.local : WAIT_MS.away)
  const late = AbortSignal.timeout(wait)
  const signal = options.signal ? AbortSignal.any([late, options.signal]) : late
  const began = Date.now()
  /** Given up on, a request either fails or comes back with what had arrived of the answer: neither is one. */
  const givenUp = (): ProviderTestResult => ({ problem: { reason: late.aborted ? ui('等了 {0} 秒，还没有回答', Math.round(wait / 1000)) : ui('测试中断了') } })
  try {
    const answer = await askAside({
      // As little thinking as the service lets it, as for the name of a conversation: there is nothing to think about.
      connection: { ...connection, reasoningEffort: titleEffort(connection) },
      system: SYSTEM,
      text: ASKED,
      signal,
      // What the first try comes to is what is to be shown. Tried again by itself, a limit that was reached would look like a service that does not answer.
      once: true,
      measured: options.measured
    })
    if (signal.aborted) return givenUp()
    return { ms: Date.now() - began, ...(answer.trim() ? {} : { silent: true }) }
  } catch (err) {
    if (signal.aborted) return givenUp()
    // Cut short or declined: not an answer to make use of, and as good a sign that everything works as any.
    if (err instanceof ReplyStopped) return { ms: Date.now() - began, stopped: err.pageMessage ?? err.message }
    return { problem: problemOf(err, connection, 'model') }
  }
}

/** Takes one step of trying a provider out. What the service refuses is in the answer; it does not reject. */
export function tryProvider(connection: Connection, step: ProviderTestStep, options: TryOptions = {}): Promise<ProviderTestResult> {
  return step === 'list' ? tryList(connection, options) : tryModel(connection, options)
}
