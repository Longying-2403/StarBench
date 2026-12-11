// The model a conversation goes on with (GitHub issue #2): each conversation keeps the model it was
// last sent to, or that the person picked in it since (`Session.model`), and is given it back when
// it is opened again. A new chat starts with the model picked last, wherever that was. One that
// came with a conversation was not picked: it is in use until a new chat begins, another
// conversation brings its own, one is picked or the app is closed (`resume` in main/settings-model.ts).

import type { ConversationModel, ProviderInfo, Session } from './types.ts'

/** The model a conversation keeps, as its file has it: a provider and a model named, or nothing. */
export function readConversationModel(value: unknown): ConversationModel | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { provider, model } = value as Record<string, unknown>
  if (typeof provider !== 'string' || !provider.trim() || typeof model !== 'string' || !model.trim()) return undefined
  return { provider, model: model.slice(0, 200) }
}

/**
 * The model a conversation goes on with when it is opened: the one it keeps, or, for one from
 * before conversations kept it, the one that wrote its last answer. Null where its provider is
 * gone or cannot be used now, or where the conversation never had one: the model in use then
 * stays as it is. Given also where it is in use already: the page asks for it all the same, so
 * that of two conversations opened one right after the other, the one opened last has its way
 * (the main process takes the asks one after the other), whatever the page held a moment before.
 */
export function modelToResume(
  session: Pick<Session, 'model' | 'messages'>,
  settings: { providers: readonly Pick<ProviderInfo, 'id' | 'ready'>[] }
): ConversationModel | null {
  const kept = readConversationModel(session.model) ?? lastAnswerModel(session.messages)
  if (!kept) return null
  return settings.providers.some((provider) => provider.id === kept.provider && provider.ready) ? kept : null
}

/** The model that wrote the last answer of a conversation, where the answer says. */
function lastAnswerModel(messages: Session['messages']): ConversationModel | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.role === 'assistant' && message.origin) return readConversationModel(message.origin)
  }
  return undefined
}
