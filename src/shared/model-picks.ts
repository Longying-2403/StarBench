// Which models of a provider show in the list of models (ModelControl.tsx). A service lists every
// model it has, each dated version among them, and the list gets long; so the person can tick the
// ones that are to show (设置 → 模型 → 可用模型). Here is what is kept of that and what follows
// from it, for the main process and the page alike.
//
// A tick is about the list and nothing else. A model without one can be used all the same: the
// search of the list finds it, and a conversation that goes on with it is given it back.
//
// `listed` is, throughout, what the service lists: null where its list could not be had.

import type { ModelChoice, ProviderInfo } from './types.ts'

/** What the person chose of one provider's models. Absent, like each of its parts, while there is nothing to keep. */
export interface ModelPicks {
  /**
   * The models that are ticked, in the order they are listed in. Absent while nothing was
   * changed, which is also what everything ticked amounts to: then all of the provider's models
   * show, and so do the ones its service adds later.
   */
  shown?: string[]
  /** The models the person typed in by their id, since the service does not list them. Each stays until it is removed, ticked or not. */
  added?: string[]
  /**
   * Beside `shown` only: what the person has seen of the service's list. What the service lists
   * beyond it is new (`newModels`), and does not show until it is ticked.
   */
  known?: string[]
}

/** What the models of a provider follow from, beside its service's list: the model it is used with, and what was chosen of them. */
export type PickedFrom = Pick<ProviderInfo, 'model' | 'picks'>

/** The longest id that is kept: the length a model in use is held to (settings-model.ts). */
const ID_MAX = 200
/** At most this many models are kept in each of the lists. The last ones are left out. */
export const PICKS_MAX = 5000

/** Whether an id can be kept. One that cannot is too long to be used as well, so its model is in none of the lists. */
const fits = (id: string): boolean => id.trim() !== '' && id.length <= ID_MAX

/** The ids of models in a list that came from outside, each once. Undefined for what is no list. */
function readIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const ids = value.filter((id): id is string => typeof id === 'string' && fits(id))
  return [...new Set(ids)].slice(0, PICKS_MAX)
}

/** What was chosen of a provider's models, as settings.json has it or the page sends it. Undefined when there is nothing to keep. */
export function readPicks(value: unknown): ModelPicks | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  const picks = tidy({ shown: readIds(raw.shown), added: readIds(raw.added), known: readIds(raw.known) })
  return Object.keys(picks).length ? picks : undefined
}

/** Without the parts that say nothing. An empty list of ticked models does say something: that none of them shows. */
function tidy({ shown, added, known }: ModelPicks): ModelPicks {
  return { ...(shown ? { shown } : {}), ...(added?.length ? { added } : {}), ...(shown && known ? { known } : {}) }
}

/**
 * The models of a provider that are known of: the one it is used with, where that is not among
 * the others; those its service lists (`fits`), or, without its list, those that are ticked; and
 * those that were typed in.
 */
export function knownModels({ model, picks = {} }: PickedFrom, listed: readonly ModelChoice[] | null): ModelChoice[] {
  const models = new Map<string, ModelChoice>()
  for (const choice of listed ?? (picks.shown ?? []).map((id) => ({ id }))) if (fits(choice.id) && !models.has(choice.id)) models.set(choice.id, choice)
  for (const id of picks.added ?? []) if (!models.has(id)) models.set(id, { id })
  return model && !models.has(model) ? [{ id: model }, ...models.values()] : [...models.values()]
}

/** Whether a model is one the person typed in, and its service does not list. */
export function isTyped(picks: ModelPicks, listed: readonly ModelChoice[] | null, id: string): boolean {
  return (picks.added ?? []).includes(id) && !listed?.some((model) => model.id === id)
}

/** Which of a provider's models show: a question to ask for each of them. */
export function showing(picks: ModelPicks = {}): (id: string) => boolean {
  if (!picks.shown) return () => true
  const ticked = new Set(picks.shown)
  return (id) => ticked.has(id)
}

/**
 * What the service lists that the person has not seen yet. Where nothing was ever changed there is
 * nothing to say: all of it shows. Nor is there once no more can be kept of what was seen: what is
 * beyond that would be new for ever.
 */
export function newModels(picks: ModelPicks = {}, listed: readonly ModelChoice[] | null): string[] {
  if (!listed || !picks.shown || !picks.known || picks.known.length >= PICKS_MAX) return []
  const seen = new Set([...picks.known, ...(picks.added ?? [])])
  return [...new Set(listed.map((model) => model.id))].filter((id) => fits(id) && !seen.has(id))
}

/**
 * What the list of models has of a provider: `shown`, the models in it, and `rest`, the ones only
 * its search finds. `inUse` is the model in use, where this is the provider in use: it shows
 * without a tick as well, until another one is used.
 */
export function pickLists(provider: PickedFrom, listed: readonly ModelChoice[] | null, inUse?: string): { shown: ModelChoice[]; rest: ModelChoice[] } {
  const ticked = showing(provider.picks)
  const shown: ModelChoice[] = []
  const rest: ModelChoice[] = []
  for (const model of knownModels(provider, listed)) (ticked(model.id) || model.id === inUse ? shown : rest).push(model)
  return { shown, rest }
}

/**
 * Ticks models, or takes their ticks away. Everything ticked is kept as "nothing changed", but
 * only where the service's list is there: without it nobody knows what everything is. For the
 * same reason no tick can be taken away without the list where nothing was changed before.
 */
export function tick(provider: PickedFrom, listed: readonly ModelChoice[] | null, ids: readonly string[], on: boolean): ModelPicks {
  const { picks = {} } = provider
  if (!picks.shown && !listed) return picks
  const all = knownModels(provider, listed).map((model) => model.id)
  const ticked = new Set(picks.shown ?? all)
  for (const id of ids) {
    if (on) ticked.add(id)
    else ticked.delete(id)
  }
  if (listed && all.every((id) => ticked.has(id))) return tidy({ added: picks.added })
  const inList = new Set(all)
  return tidy({
    // What is ticked and not in the list just now stays ticked: a service may leave a model out for a while.
    shown: [...all.filter((id) => ticked.has(id)), ...[...ticked].filter((id) => !inList.has(id))],
    added: picks.added,
    // What is there as the first tick goes has been seen: what counts as new is what comes after it.
    known: picks.shown ? picks.known : all
  })
}

/** Adds a model by its id, ticked. Whoever calls this has seen to it that the model is not there yet. */
export function addModel(picks: ModelPicks, id: string): ModelPicks {
  return tidy({ ...picks, added: [...(picks.added ?? []), id], shown: picks.shown && [...picks.shown.filter((ticked) => ticked !== id), id] })
}

/** Takes out a model that was typed in, and its tick with it. What is left may be everything ticked (`tick`). */
export function removeModel({ model, picks = {} }: PickedFrom, listed: readonly ModelChoice[] | null, id: string): ModelPicks {
  const without = (ids: string[] | undefined): string[] | undefined => ids?.filter((one) => one !== id)
  return tick({ model, picks: tidy({ ...picks, added: without(picks.added), shown: without(picks.shown) }) }, listed, [], true)
}

/** The person has looked through the list and left it: nothing in it is new any more. The same object where nothing was. */
export function seen(picks: ModelPicks, listed: readonly ModelChoice[] | null): ModelPicks {
  if (!picks.shown || !listed) return picks
  const before = new Set(picks.known ?? [])
  // What was seen once stays seen, also where the service leaves it out for a while.
  const known = [...new Set([...listed.map((model) => model.id).filter(fits), ...before])].slice(0, PICKS_MAX)
  return picks.known && known.length === before.size && known.every((id) => before.has(id)) ? picks : { ...picks, known }
}
