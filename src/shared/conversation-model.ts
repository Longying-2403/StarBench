// The model a conversation goes on with (GitHub issue #2): each conversation keeps the model it was
// last sent to, or that the person picked in it since (`Session.model`), and is given it back when
// it is opened again. A new chat starts with the model picked last, wherever that was. One that
// came with a conversation was not picked: it is in use until a new chat begins, another
// conversation brings its own, one is picked or the app is closed (`resume` in main/settings-model.ts).

import type { ConversationModel, ProviderInfo, Session, Settings } from './types.ts'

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
  const kept = keptModel(session)
  if (!kept) return null
  return settings.providers.some((provider) => provider.id === kept.provider && provider.ready) ? kept : null
}

/**
 * The model a conversation keeps: the one its file names, or, for one from before conversations
 * kept it, the one that wrote its last answer. Undefined where it never had one.
 */
export function keptModel(session: Pick<Session, 'model' | 'messages'>): ConversationModel | undefined {
  return readConversationModel(session.model) ?? lastAnswerModel(session.messages)
}

/**
 * What the person is told where a conversation does not go on with its own model: which that
 * was, and which its messages go to from here on, each by its service and its name. The two can
 * be of different services, and what was written for the one is not always meant for the other.
 * `settings` are those the app has once the conversation is opened. Null where there is nothing
 * to tell: the conversation never had a model, the one in use is its own, or none is in use at
 * all, where the message box says what is to be done first.
 */
export function modelNotResumed(
  session: Pick<Session, 'model' | 'messages'>,
  settings: Pick<Settings, 'activeProviderId' | 'model' | 'ready'> & { providers: readonly Pick<ProviderInfo, 'id' | 'name'>[] }
): { was: string; now: string } | null {
  const kept = keptModel(session)
  if (!kept || !settings.ready || !settings.model) return null
  if (kept.provider === settings.activeProviderId && kept.model === settings.model) return null
  const named = (provider: string, model: string): string => {
    const service = settings.providers.find((one) => one.id === provider)?.name
    return service ? `${service} · ${model}` : model
  }
  return { was: named(kept.provider, kept.model), now: named(settings.activeProviderId, settings.model) }
}

/** The model that wrote the last answer of a conversation, where the answer says. */
function lastAnswerModel(messages: Session['messages']): ConversationModel | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.role === 'assistant' && message.origin) return readConversationModel(message.origin)
  }
  return undefined
}
