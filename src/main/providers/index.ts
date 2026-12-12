// The model services the app can talk to, by the format they speak. They are only reached through
// here, so that nothing they report holds a key or a password (secrets.ts).

import type { ProviderKind } from '../../shared/types.ts'
import { ui } from '../../shared/ui-text.ts'
import { InterfaceError } from '../interface-language.ts'
import { anthropicAdapter } from './anthropic.ts'
import { chatAdapter } from './chat.ts'
import { geminiAdapter } from './gemini.ts'
import { responsesAdapter } from './responses.ts'
import { modelRequestError } from './redirect.ts'
import { hiding, unusable, withoutSecrets } from './secrets.ts'
import type { Connection, ProviderAdapter } from './types.ts'

/** Asks a service for something. An error that comes of it holds neither the key nor a password. */
async function discreetly<T>(connection: Connection, ask: () => Promise<T>): Promise<T> {
  const problem = unusable(connection)
  if (problem) throw new InterfaceError(() => ui('{0}，所以请求没有发出去。请到设置里修改这个服务。', ui(problem)))
  try {
    return await ask()
  } catch (err) {
    throw withoutSecrets(modelRequestError(err, connection.baseURL), hiding(connection))
  }
}

/**
 * An adapter without the secrets in what it reports: in its errors, and in what a service says
 * without failing, which is why it did not take the level of thinking, and why a reply ended.
 */
const discreet = (adapter: ProviderAdapter): ProviderAdapter => ({
  complete: (request) =>
    discreetly(request.connection, async () => {
      const { connection, onEffortRefused, probe } = request
      const hide = (said: string): string => hiding(connection)(said)
      const reply = await adapter.complete({
        ...request,
        ...(onEffortRefused ? { onEffortRefused: (said) => onEffortRefused(hide(said)) } : {}),
        ...(probe ? { probe: { ...probe, finished: (reason) => probe.finished(hide(reason)) } } : {})
      })
      return reply.stopped === undefined ? reply : {
        ...reply, stopped: hide(reply.stopped), ...(reply.pageReason !== undefined ? { pageReason: hide(reply.pageReason) } : {})
      }
    }),
  listModels: (connection, options) => discreetly(connection, () => adapter.listModels(connection, options)),
  modelInfo: (connection) => discreetly(connection, () => adapter.modelInfo(connection))
})

const ADAPTERS: Record<ProviderKind, ProviderAdapter> = {
  'openai-chat': discreet(chatAdapter),
  'openai-responses': discreet(responsesAdapter),
  anthropic: discreet(anthropicAdapter),
  gemini: discreet(geminiAdapter)
}

export function adapterFor(kind: ProviderKind): ProviderAdapter {
  return ADAPTERS[kind]
}

export type { Connection, ListOptions, ModelReply, ModelRequest, ProviderAdapter } from './types.ts'
