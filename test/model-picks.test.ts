// Which models of a provider show in the list of models: what is kept of the person's ticks, and
// what follows from it, with the service's list and without it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as settingsModel from '../src/main/settings-model.ts'
import { PICKS_MAX, addModel, isTyped, knownModels, newModels, pickLists, readPicks, removeModel, seen, showing, tick } from '../src/shared/model-picks.ts'
import type { ModelPicks } from '../src/shared/model-picks.ts'
import type { ProviderKind } from '../src/shared/types.ts'

const ids = (models: readonly { id: string }[]): string[] => models.map((model) => model.id)
const LISTED = [{ id: 'a', name: 'Model A' }, { id: 'b' }, { id: 'c' }]

test('while nothing was changed every model shows, the ones the service adds later among them', () => {
  const provider = { model: 'a' }
  assert.deepEqual(pickLists(provider, LISTED), { shown: LISTED, rest: [] })
  assert.deepEqual(ids(pickLists(provider, [...LISTED, { id: 'd' }]).shown), ['a', 'b', 'c', 'd'])
  assert.deepEqual(newModels(undefined, [...LISTED, { id: 'd' }]), [], 'and none of them is marked as new')
  assert.equal(showing()('anything'), true)
  // The model the provider is used with is there even where its service does not list it, or could not be asked.
  assert.deepEqual(ids(pickLists({ model: 'z' }, LISTED).shown), ['z', 'a', 'b', 'c'])
  assert.deepEqual(pickLists({ model: 'z' }, null), { shown: [{ id: 'z' }], rest: [] })
  assert.deepEqual(pickLists({ model: '' }, null), { shown: [], rest: [] })
})

test('a tick that is taken away leaves the others, and only the search finds its model', () => {
  const picks = tick({ model: 'a' }, LISTED, ['b'], false)
  assert.deepEqual(picks, { shown: ['a', 'c'], known: ['a', 'b', 'c'] })
  assert.deepEqual(pickLists({ model: 'a', picks }, LISTED), { shown: [LISTED[0], LISTED[2]], rest: [LISTED[1]] })
  // The model in use shows all the same, for as long as it is the one in use.
  assert.deepEqual(ids(pickLists({ model: 'b', picks }, LISTED, 'b').shown), ['a', 'b', 'c'])
  // Where the provider is not the one in use, its own model is one like any other.
  assert.deepEqual(pickLists({ model: 'b', picks }, LISTED).rest, [LISTED[1]])
  assert.deepEqual(ids(pickLists({ model: 'z', picks }, LISTED).rest), ['z', 'b'], 'and can be found where the service does not list it')
})

test('the ticks stay in the order of the list, however they were made', () => {
  let picks: ModelPicks = tick({ model: '' }, LISTED, ['a', 'b', 'c'], false)
  assert.deepEqual(picks, { shown: [], known: ['a', 'b', 'c'] }, 'nothing ticked is kept as such: it is not the same as nothing changed')
  assert.deepEqual(pickLists({ model: 'a', picks }, LISTED), { shown: [], rest: LISTED })
  picks = tick({ model: '', picks }, LISTED, ['c'], true)
  picks = tick({ model: '', picks }, LISTED, ['a'], true)
  assert.deepEqual(picks.shown, ['a', 'c'])
})

test('everything ticked is nothing changed, so that what comes later shows by itself', () => {
  let picks: ModelPicks = tick({ model: '' }, LISTED, ['b'], false)
  picks = tick({ model: '', picks }, LISTED, ['b'], true)
  assert.deepEqual(picks, {})
  // Models that were typed in stay, and are part of everything.
  picks = tick({ model: '', picks: { added: ['x'] } }, LISTED, ['x'], false)
  assert.deepEqual(picks, { shown: ['a', 'b', 'c'], added: ['x'], known: ['a', 'b', 'c', 'x'] })
  assert.deepEqual(tick({ model: '', picks }, LISTED, ['x'], true), { added: ['x'] })
  // So is the model the provider is used with, where its service does not list it.
  picks = tick({ model: 'z' }, LISTED, ['z'], false)
  assert.deepEqual(picks.shown, ['a', 'b', 'c'])
  assert.deepEqual(pickLists({ model: 'z', picks }, LISTED).rest, [{ id: 'z' }])
  assert.deepEqual(tick({ model: 'z', picks }, LISTED, ['z'], true), {})
})

test('what the service adds is new until the page was left, and does not show by itself', () => {
  const picks = tick({ model: '' }, LISTED, ['b'], false)
  const later = [{ id: 'd' }, ...LISTED, { id: 'e' }, { id: 'e' }]
  assert.deepEqual(newModels(picks, later), ['d', 'e'])
  assert.deepEqual(ids(pickLists({ model: '', picks }, later).shown), ['a', 'c'])
  // One that was ticked is still new as long as the page is open.
  const ticked = tick({ model: '', picks }, later, ['d'], true)
  assert.deepEqual(ticked.shown, ['d', 'a', 'c'])
  assert.deepEqual(newModels(ticked, later), ['d', 'e'])

  const left = seen(ticked, later)
  assert.deepEqual(newModels(left, later), [])
  assert.deepEqual(left.shown, ticked.shown)
  assert.equal(seen(left, later), left, 'there is nothing to keep where nothing was new')
  // What was seen once is not new again when the service left it out for a while.
  assert.deepEqual(newModels(seen(left, LISTED), later), [])

  // Without the list there is nothing to have seen; and where nothing was changed, nothing is kept.
  assert.equal(seen(picks, null), picks)
  const untouched: ModelPicks = { added: ['x'] }
  assert.equal(seen(untouched, LISTED), untouched)
  // A file that says what is ticked and not what was seen: nothing is called new before the page was looked at.
  assert.deepEqual(newModels({ shown: ['a'] }, later), [])
  assert.deepEqual(seen({ shown: ['a'] }, LISTED).known, ['a', 'b', 'c'])
})

test('models can be typed in by their id, and removed', () => {
  // Where nothing was changed they show like all the others, last.
  let picks = addModel({}, 'x')
  assert.deepEqual(picks, { added: ['x'] })
  assert.deepEqual(ids(pickLists({ model: '', picks }, LISTED).shown), ['a', 'b', 'c', 'x'])
  assert.equal(isTyped(picks, LISTED, 'x'), true)
  assert.equal(isTyped(picks, LISTED, 'a'), false)
  assert.equal(isTyped(picks, [...LISTED, { id: 'x' }], 'x'), false, 'it counts as a model of the service once that lists it')
  assert.deepEqual(removeModel({ model: '', picks }, LISTED, 'x'), {})

  // Among ticks they come with one, and their tick goes with them.
  picks = addModel(tick({ model: '' }, LISTED, ['b'], false), 'x')
  assert.deepEqual(picks, { shown: ['a', 'c', 'x'], added: ['x'], known: ['a', 'b', 'c'] })
  assert.deepEqual(newModels(picks, [...LISTED, { id: 'x' }]), [], 'one that was typed in is not new when the service lists it later')
  assert.deepEqual(removeModel({ model: '', picks }, LISTED, 'x'), { shown: ['a', 'c'], known: ['a', 'b', 'c'] })
  // The one that was not ticked was the only thing that had been changed.
  const unticked = tick({ model: '', picks: { added: ['x'] } }, LISTED, ['x'], false)
  assert.deepEqual(removeModel({ model: '', picks: unticked }, LISTED, 'x'), {})
  // One that is ticked, and no longer listed, can be typed in: it keeps its one tick.
  assert.deepEqual(addModel({ shown: ['gone', 'a'], known: ['a'] }, 'gone'), { shown: ['a', 'gone'], added: ['gone'], known: ['a'] })
})

test('without the list of the service, what is ticked and what was typed in is still there', () => {
  const picks: ModelPicks = { shown: ['a', 'x'], added: ['x', 'y'], known: ['a', 'b'] }
  assert.deepEqual(ids(knownModels({ model: '', picks }, null)), ['a', 'x', 'y'])
  assert.deepEqual(pickLists({ model: 'a', picks }, null), { shown: [{ id: 'a' }, { id: 'x' }], rest: [{ id: 'y' }] })
  // Ticks can be taken away and given back, and what everything is stays unknown: all of what is there is not everything.
  const all = tick({ model: '', picks }, null, ['y'], true)
  assert.deepEqual(all, { shown: ['a', 'x', 'y'], added: ['x', 'y'], known: ['a', 'b'] })
  assert.deepEqual(tick({ model: '', picks: all }, null, ['a'], false).shown, ['x', 'y'])
  assert.deepEqual(removeModel({ model: '', picks: all }, null, 'y'), { shown: ['a', 'x'], added: ['x'], known: ['a', 'b'] })

  // Where nothing was changed yet, a tick taken away would hide every model nobody knows of. So it stays.
  const untouched: ModelPicks = { added: ['x'] }
  assert.equal(tick({ model: 'z', picks: untouched }, null, ['x'], false), untouched)
  assert.deepEqual(tick({ model: 'z' }, null, ['z'], false), {})
  assert.deepEqual(removeModel({ model: 'z', picks: untouched }, null, 'x'), {}, 'but what was typed in can go')
})

test('what is ticked and left out by the service for a while stays ticked, out of sight', () => {
  const picks: ModelPicks = { shown: ['a', 'c'], known: ['a', 'b', 'c'] }
  const without = [LISTED[0], LISTED[1]]
  assert.deepEqual(ids(pickLists({ model: '', picks }, without).shown), ['a'])
  const changed = tick({ model: '', picks }, [...without, { id: 'd' }], ['d'], true)
  assert.deepEqual(changed.shown, ['a', 'd', 'c'])
  assert.deepEqual(ids(pickLists({ model: '', picks: changed }, [...LISTED, { id: 'd' }]).shown), ['a', 'c', 'd'])
})

test('a service that lists a model twice has it once', () => {
  const twice = [LISTED[0], { id: 'a', name: 'Again' }, LISTED[1]]
  assert.deepEqual(knownModels({ model: '' }, twice), [LISTED[0], LISTED[1]])
  assert.deepEqual(tick({ model: '' }, twice, ['a'], false), { shown: ['b'], known: ['a', 'b'] })
})

test('what comes from a file or from the page is read for what it is', () => {
  for (const nothing of [undefined, null, 7, 'a', [], ['a'], {}, { shown: 'a' }, { added: [] }, { known: ['a'] }]) {
    assert.equal(readPicks(nothing), undefined, JSON.stringify(nothing))
  }
  assert.deepEqual(readPicks({ shown: [] }), { shown: [] }, 'none of them shows')
  assert.deepEqual(readPicks({ shown: ['a', 'a', 7, '', '  ', null, 'b', 'x'.repeat(201)], added: ['x', 'x'], known: ['a', {}], more: true }), {
    shown: ['a', 'b'],
    added: ['x'],
    known: ['a']
  })
  // What was seen says nothing where everything shows.
  assert.deepEqual(readPicks({ added: ['x'], known: ['a'] }), { added: ['x'] })
  const many = Array.from({ length: PICKS_MAX + 10 }, (_, i) => `m${i}`)
  assert.equal(readPicks({ shown: many })?.shown?.length, PICKS_MAX)
  assert.equal(seen({ shown: [], known: many.slice(0, PICKS_MAX) }, [{ id: 'latest' }]).known?.length, PICKS_MAX)
  assert.equal(seen({ shown: [], known: many.slice(0, PICKS_MAX) }, [{ id: 'latest' }]).known?.[0], 'latest')
})

test('what cannot be kept of a list is neither in it nor new', () => {
  // A model whose id is too long to be kept is too long to be used. It would be new each time, and lose its tick with the first one that goes.
  const long = 'x'.repeat(201)
  const listed = [...LISTED, { id: long }, { id: ' ' }]
  assert.deepEqual(ids(knownModels({ model: '' }, listed)), ['a', 'b', 'c'])
  assert.deepEqual(pickLists({ model: '' }, listed), { shown: LISTED, rest: [] })
  const picks = tick({ model: '' }, listed, ['b'], false)
  assert.deepEqual(picks, { shown: ['a', 'c'], known: ['a', 'b', 'c'] })
  assert.deepEqual(newModels(picks, listed), [])
  assert.equal(seen(picks, listed), picks, 'and leaving the page has nothing to keep')
  assert.deepEqual(tick({ model: '', picks }, listed, ['b'], true), {}, 'without it, everything ticked is everything')
  const longest = 'y'.repeat(200)
  assert.deepEqual(newModels(picks, [...LISTED, { id: longest }]), [longest])

  // More models than are kept: those beyond what was seen would be new for ever, so none is.
  const many = Array.from({ length: PICKS_MAX + 200 }, (_, i) => ({ id: `m${i}` }))
  const full = seen(readPicks(tick({ model: '' }, many, ['m0'], false)) ?? {}, many)
  assert.equal(full.known?.length, PICKS_MAX)
  assert.deepEqual(newModels(full, many), [])
  assert.equal(seen(full, many), full)
  // One fewer than that, and what is new is told.
  assert.deepEqual(newModels({ shown: [], known: ids(many.slice(0, PICKS_MAX - 1)) }, many.slice(0, PICKS_MAX)), [`m${PICKS_MAX - 1}`])
})

const PICKS: ModelPicks = { shown: ['a'], added: ['x'], known: ['a', 'b'] }

test('the settings keep the ticks of each provider by itself, and hand them to the page', () => {
  const at = (id: string, more: object = {}) => ({ id, name: id, kind: 'openai-chat', baseURL: `https://${id}.example/v1`, model: 'a', ...more })
  const settings = settingsModel.readSettings({ providers: [at('one', { picks: PICKS }), at('two', { picks: { shown: 'a' } }), at('three')] })
  assert.deepEqual(
    settings.providers.map((p) => p.picks),
    [PICKS, undefined, undefined]
  )
  assert.equal('picks' in settings.providers[1], false, 'what cannot be read is not kept')
  assert.deepEqual(settingsModel.readSettings(settings), settings)
  assert.deepEqual(
    settingsModel.toPublic(settings).providers.map((p) => p.picks),
    [PICKS, undefined, undefined]
  )

  const set = settingsModel.setPicks(settings, 'two', { shown: ['b', 'b', 3], known: ['b'] })
  assert.deepEqual(set.providers[1].picks, { shown: ['b'], known: ['b'] })
  assert.deepEqual([set.providers[0], set.providers[2]], [settings.providers[0], settings.providers[2]])
  // Everything showing again leaves nothing to keep.
  assert.equal('picks' in settingsModel.setPicks(set, 'two', {}).providers[1], false)
  assert.equal('picks' in settingsModel.setPicks(set, 'two', null).providers[1], false)
  assert.throws(() => settingsModel.setPicks(settings, 'gone', PICKS), /no longer exists/)
  // A model can be used without a tick: which one is in use is no matter of the ticks.
  const used = settingsModel.selectModel(set, 'two', 'unticked').providers[1]
  assert.equal(used.model, 'unticked')
  assert.deepEqual(used.picks, { shown: ['b'], known: ['b'] })
})

test('the ticks go with the service they were made for', () => {
  const save = (from: ProviderKind, to: ProviderKind, baseURL: string): ModelPicks | undefined => {
    const settings = settingsModel.readSettings({ providers: [{ id: 'one', name: 'One', kind: from, baseURL: 'https://api.one.example/v1', model: 'a', picks: PICKS }] })
    return settingsModel.saveProvider(settings, { id: 'one', name: 'Renamed', kind: to, baseURL, model: 'b' }).providers[0].picks
  }
  assert.deepEqual(save('openai-chat', 'openai-chat', 'https://api.one.example/v1'), PICKS)
  assert.deepEqual(save('openai-chat', 'openai-responses', 'https://api.one.example/v2'), PICKS, 'the same service in another format, at another path')
  assert.equal(save('openai-chat', 'openai-chat', 'https://api.two.example/v1'), undefined, 'another service')
  // Gemini's own API and its OpenAI one call the same models differently.
  assert.equal(save('openai-chat', 'gemini', 'https://api.one.example/v1'), undefined)
  assert.equal(save('gemini', 'openai-chat', 'https://api.one.example/v1'), undefined)
  assert.deepEqual(save('gemini', 'gemini', 'https://api.one.example/v1beta'), PICKS)
})

test('each ChatGPT account has ticks of its own', () => {
  const baseURL = 'https://chatgpt.example'
  let { settings } = settingsModel.saveLogin(settingsModel.readSettings(undefined), undefined, { encrypted: 'YQ==', ready: true, baseURL })
  settings = settingsModel.setPicks(settings, 'chatgpt', PICKS)
  const picksAfter = (another?: boolean): ModelPicks | undefined => {
    const next = settingsModel.saveLogin(settings, 'chatgpt', { encrypted: 'Yg==', ready: true, baseURL, another })
    return next.settings.providers.find((p) => p.id === 'chatgpt')?.picks
  }
  // A token that was renewed, and the same account signing in again.
  assert.deepEqual(picksAfter(), PICKS)
  assert.deepEqual(picksAfter(false), PICKS)
  // Another account in its place, or added beside it.
  assert.equal(picksAfter(true), undefined)
  const beside = settingsModel.saveLogin(settings, undefined, { encrypted: 'Yw==', ready: true, baseURL })
  assert.deepEqual(beside.settings.providers.find((p) => p.id === 'chatgpt')?.picks, PICKS)
  assert.equal(beside.settings.providers.find((p) => p.id === beside.providerId)?.picks, undefined)
})
