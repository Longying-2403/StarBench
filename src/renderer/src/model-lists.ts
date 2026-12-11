// What the page knows of the models each service lists. A service is asked where its models
// matter: as the list of models is opened (ModelControl.tsx), and as 设置 → 模型 is (Settings.tsx).
// Its last answer is kept while the app runs, so that what was learned in one place shows at once
// in the other.

import { useCallback, useRef, useState } from 'react'
import { serviceDisplayText } from '../../shared/types.ts'
import type { ModelChoice, ProviderInfo } from '../../shared/types.ts'
import { errorText } from './util.ts'

const api = window.harness

/** What a service said of its models. */
export interface ModelList {
  /** What it lists, as far as it ever said. Null until it did. */
  models: ModelChoice[] | null
  /** Why it did not say so this time. The first line gives the reason in a few words (`HarnessApi.listModels`). */
  error?: string
}

/** The last answer of each service, by `listKey`. */
const answers = new Map<string, ModelChoice[]>()

/**
 * Tells the lists of models apart that a provider can have: another address has another list, and
 * so has another way of asking, and another account of a ChatGPT sign-in.
 */
export const listKey = (provider: ProviderInfo): string => [provider.id, provider.kind, provider.baseURL, provider.account?.email ?? ''].join('\n')

/** Why a service did not give its list, in a few words. */
export const listProblem = (error: string): string => serviceDisplayText(error.split('\n', 1)[0])

/** The lists of models as the place that uses this has asked for them, by provider id; and the way to ask. */
export function useModelLists(): { lists: Readonly<Record<string, ModelList>>; ask: (providers: readonly ProviderInfo[]) => void } {
  const [lists, setLists] = useState<Record<string, ModelList>>({})
  /** How often each provider was asked here: an answer to any but the last time comes too late. */
  const asked = useRef(new Map<string, number>())

  /** Asks those of the providers that can be used. What was learned before shows meanwhile. */
  const ask = useCallback((providers: readonly ProviderInfo[]): void => {
    for (const provider of providers) {
      if (!provider.ready) continue
      const key = listKey(provider)
      const turn = (asked.current.get(provider.id) ?? 0) + 1
      asked.current.set(provider.id, turn)
      const learn = (list: ModelList): void => {
        if (asked.current.get(provider.id) === turn) setLists((all) => ({ ...all, [provider.id]: list }))
      }
      learn({ models: answers.get(key) ?? null })
      api.listModels(provider.id).then(
        (models) => {
          answers.set(key, models)
          learn({ models })
        },
        (err) => learn({ models: answers.get(key) ?? null, error: errorText(err) })
      )
    }
  }, [])

  return { lists, ask }
}
