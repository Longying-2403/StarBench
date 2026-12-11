import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as model from '../src/main/settings-model.ts'
import type { StoredSettings } from '../src/main/settings-model.ts'
import type { ProviderInput } from '../src/shared/types.ts'

/** One and Two, each with a key; Two's `two-b` was picked last. */
function picked(): StoredSettings {
  const settings = model.readSettings({
    providers: [
      { id: 'one', name: 'One', kind: 'openai-chat', baseURL: 'https://one.example/v1', model: 'one-b', encryptedKey: 'KEY1' },
      { id: 'two', name: 'Two', kind: 'openai-chat', baseURL: 'https://two.example/v1', model: 'two-a', encryptedKey: 'KEY2' }
    ],
    activeProviderId: 'one'
  })
  return model.selectModel(settings, 'two', 'two-b')
}

/** What messages go to, as the page is told. */
const inUse = (settings: StoredSettings): string => {
  const shown = model.toPublic(settings)
  const provider = shown.providers.find((p) => p.id === shown.activeProviderId)
  assert.equal(provider?.model, shown.model, 'the provider in use is told with the model in use')
  const { id, model: name } = model.activeProvider(settings)
  assert.equal(`${id}/${name}`, `${shown.activeProviderId}/${shown.model}`, 'and messages go to what the page is told')
  return `${id}/${name}`
}

/** What a new chat that begins now goes to. */
const newChat = (settings: StoredSettings): string => inUse(model.resume(settings, null))

/** The form of a provider, as the page fills it in from what it was told. */
function formOf(settings: StoredSettings, id: string): ProviderInput {
  const provider = model.toPublic(settings).providers.find((p) => p.id === id)
  assert.ok(provider)
  const { name, kind, baseURL, model: shown } = provider
  return { id, name, kind, baseURL, model: shown }
}

test('a conversation that is opened brings its model with it, and a new chat has the one picked last', () => {
  const before = picked()
  const opened = model.resume(before, { provider: 'one', model: 'one-a' })
  assert.equal(inUse(opened), 'one/one-a')
  // Nothing that was picked has changed, neither the provider nor the model of either one.
  assert.deepEqual(model.resume(opened, null), before)
  assert.deepEqual([opened.activeProviderId, ...opened.providers], [before.activeProviderId, ...before.providers])
  assert.equal(newChat(opened), 'two/two-b')

  // From one conversation to the next, also to another model of the provider picked last, and back.
  let settings = model.resume(opened, { provider: 'two', model: 'two-a' })
  assert.equal(inUse(settings), 'two/two-a')
  settings = model.resume(settings, { provider: 'one', model: 'one-c' })
  assert.equal(inUse(settings), 'one/one-c')
  assert.deepEqual(model.resume(settings, null), before)
  assert.deepEqual(model.resume(before, null), before, 'with none brought, there is nothing to do')
})

test('a model picked anywhere is the one new chats have, in a conversation too', () => {
  // Picked while a conversation is open, in the place of what it brought.
  let settings = model.selectModel(model.resume(picked(), { provider: 'one', model: 'one-a' }), 'one', 'one-c')
  assert.equal(inUse(settings), 'one/one-c')
  assert.equal(newChat(settings), 'one/one-c')
  // Also the very model the conversation brought: it was in use, but not picked.
  settings = model.selectModel(model.resume(picked(), { provider: 'one', model: 'one-a' }), 'one', 'one-a')
  assert.equal(inUse(settings), 'one/one-a')
  assert.equal(newChat(settings), 'one/one-a')
  // Picked in a new chat that nothing was sent in, it waits while other conversations are looked at.
  settings = model.selectModel(model.resume(picked(), null), 'one', 'one-d')
  settings = model.resume(model.resume(settings, { provider: 'two', model: 'two-a' }), { provider: 'one', model: 'one-a' })
  assert.equal(newChat(settings), 'one/one-d')

  assert.throws(() => model.resume(settings, { provider: 'ghost', model: 'm' }), /no longer exists/)
  assert.throws(() => model.resume(settings, { provider: 'one', model: '  ' }), /No model/)
})

test('what is chosen for the model in use is kept for that model, and the one picked last stays picked', () => {
  let settings = model.resume(picked(), { provider: 'one', model: 'one-a' })
  settings = model.setEffort(settings, 'high')
  settings = model.setFast(settings, true)
  settings = model.setSearch(settings, true)
  settings = model.setWindow(settings, 'one', 'one-a', 32_768)
  const [one] = settings.providers
  assert.deepEqual([one.model, one.efforts, one.fast, one.search, one.windows], ['one-b', { 'one-a': 'high' }, ['one-a'], ['one-a'], { 'one-a': 32_768 }])
  assert.deepEqual(settings.providers[1], picked().providers[1], 'the other provider is left alone')
  assert.equal(model.windowOf(model.activeProvider(settings)), 32_768)
  const shown = model.toPublic(settings)
  assert.deepEqual([shown.reasoningEffort, shown.fastMode, shown.webSearch], ['high', true, true])
  assert.equal(newChat(settings), 'two/two-b')
  const fresh = model.toPublic(model.resume(settings, null))
  assert.deepEqual([fresh.reasoningEffort, fresh.fastMode, fresh.webSearch], ['default', false, false])

  // Each of them can be taken back as well.
  settings = model.setSearch(model.setFast(model.setEffort(settings, 'default'), false), false)
  assert.deepEqual([settings.providers[0].model, settings.providers[0].efforts, settings.providers[0].fast, settings.providers[0].search], ['one-b', undefined, undefined, undefined])

  // Those of the model picked last come back with it.
  const set = model.resume(model.setEffort(picked(), 'low'), { provider: 'two', model: 'two-a' })
  assert.equal(model.toPublic(set).reasoningEffort, 'default')
  assert.equal(model.toPublic(model.resume(set, null)).reasoningEffort, 'low')
})

test('saving the form of a provider picks a model only where the model was changed there', () => {
  const opened = model.resume(picked(), { provider: 'one', model: 'one-a' })
  assert.equal(formOf(opened, 'one').model, 'one-a', 'the form has the model in use')
  assert.equal(formOf(opened, 'two').model, 'two-b')

  // Only its name was changed.
  let settings = model.saveProvider(opened, { ...formOf(opened, 'one'), name: 'Uno' })
  assert.deepEqual([settings.providers[0].name, settings.providers[0].model], ['Uno', 'one-b'])
  assert.equal(inUse(settings), 'one/one-a')
  assert.equal(newChat(settings), 'two/two-b')
  assert.equal(newChat(model.saveProvider(model.resume(model.selectModel(opened, 'one', 'one-b'), { provider: 'one', model: 'one-a' }), formOf(opened, 'one'))), 'one/one-b')

  // Another model is in use at once, as ever. It is picked with that provider, and the provider picked last stays the other one.
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), model: 'one-c' })
  assert.equal(inUse(settings), 'one/one-c')
  assert.equal(settings.providers[0].model, 'one-c')
  assert.equal(newChat(settings), 'two/two-b')
  // With the provider picked last, it is the model new chats have, whichever conversation is open.
  settings = model.resume(picked(), { provider: 'two', model: 'two-a' })
  settings = model.saveProvider(settings, { ...formOf(settings, 'two'), model: 'two-c' })
  assert.deepEqual([inUse(settings), newChat(settings)], ['two/two-c', 'two/two-c'])
  settings = model.saveProvider(opened, { ...formOf(opened, 'two'), model: 'two-c' })
  assert.deepEqual([inUse(settings), newChat(settings)], ['one/one-a', 'two/two-c'])
  // Back to the one picked last, which the form did not have.
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), model: 'one-b' })
  assert.deepEqual([inUse(settings), settings.providers[0].model], ['one/one-b', 'one-b'])

  // Emptied, no model is in use. That is not filled up with one of another provider.
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), model: '' })
  assert.deepEqual([inUse(settings), settings.providers[0].model, newChat(settings)], ['one/', '', 'two/two-b'])
  settings = model.saveProvider(settings, formOf(settings, 'one'))
  assert.deepEqual([inUse(settings), settings.providers[0].model], ['one/', ''])

  // Another service by now does not know the model picked with the one before: it gets what its form has.
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), baseURL: 'https://other.example/v1' }, 'KEY3')
  assert.deepEqual([inUse(settings), settings.providers[0].model], ['one/one-a', 'one-a'])
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), kind: 'gemini' })
  assert.equal(settings.providers[0].model, 'one-a')
  // The same service at another path, or spoken to in another way, is the same service.
  settings = model.saveProvider(opened, { ...formOf(opened, 'one'), kind: 'openai-responses', baseURL: 'https://one.example/v2' })
  assert.equal(settings.providers[0].model, 'one-b')

  // With nothing brought, the form works as ever.
  settings = model.saveProvider(picked(), { ...formOf(picked(), 'two'), model: 'two-c' })
  assert.deepEqual([inUse(settings), newChat(settings), settings.resumed], ['two/two-c', 'two/two-c', undefined])
})

test('a ChatGPT sign-in keeps the model picked with it as well', () => {
  const before = model.readSettings({
    providers: [{ id: 'chatgpt', name: 'ChatGPT', kind: 'openai-responses', baseURL: 'https://chatgpt.com/backend-api/codex', model: 'gpt-b', auth: 'chatgpt', encryptedLogin: 'L1', signedIn: true }]
  })
  const opened = model.resume(before, { provider: 'chatgpt', model: 'gpt-a' })
  assert.equal(inUse(opened), 'chatgpt/gpt-a')
  assert.equal(newChat(model.saveProvider(opened, { ...formOf(opened, 'chatgpt'), name: 'Mine' })), 'chatgpt/gpt-b')
  assert.equal(newChat(model.saveProvider(opened, { ...formOf(opened, 'chatgpt'), model: 'gpt-c' })), 'chatgpt/gpt-c')

  // Signed out and in again, also to another account: what is in use and what was picked stay as they are.
  const out = model.dropLogin(opened, 'chatgpt')
  assert.deepEqual([inUse(out), newChat(out)], ['chatgpt/gpt-a', 'chatgpt/gpt-b'])
  for (const another of [false, true]) {
    const { settings } = model.saveLogin(out, 'chatgpt', { encrypted: 'L2', ready: true, baseURL: 'https://chatgpt.com/backend-api/codex', another })
    assert.deepEqual([inUse(settings), newChat(settings)], ['chatgpt/gpt-a', 'chatgpt/gpt-b'])
  }
})

test('trying out a form tries the model it has', () => {
  const opened = model.resume(picked(), { provider: 'one', model: 'one-a' })
  assert.equal(model.asSaved(opened, formOf(opened, 'one')).model, 'one-a')
  assert.equal(model.asSaved(opened, { ...formOf(opened, 'one'), model: 'one-c' }).model, 'one-c')
  assert.equal(model.asSaved(opened, formOf(opened, 'two')).model, 'two-b')
})

test('a provider that is taken away takes along what a conversation brought of it', () => {
  // In use goes back to what was picked last.
  let settings = model.removeProvider(model.resume(picked(), { provider: 'one', model: 'one-a' }), 'one')
  assert.equal(inUse(settings), 'two/two-b')
  // One added later under the same id is another one.
  settings = model.saveProvider(settings, { name: 'One', kind: 'openai-chat', baseURL: 'https://new.example/v1', model: 'new' }, 'KEY3')
  assert.equal(settings.providers.at(-1)?.id, 'one')
  assert.deepEqual([inUse(settings), newChat(settings)], ['two/two-b', 'two/two-b'])

  // The provider picked last taken away while a conversation of another one is open: that stays in use, and new chats move on to a provider that is there.
  settings = model.removeProvider(model.resume(picked(), { provider: 'one', model: 'one-a' }), 'two')
  assert.deepEqual([inUse(settings), newChat(settings)], ['one/one-a', 'one/one-b'])
  assert.equal(model.removeProvider(settings, 'ghost'), settings)
})

test('a provider that cannot be used any more is not left for another one without a word', () => {
  // The key of the provider picked last is gone. A new chat still goes there, and the page says what is missing.
  const opened = model.resume(picked(), { provider: 'one', model: 'one-a' })
  const keyless = model.saveProvider(opened, formOf(opened, 'two'), null)
  assert.equal(model.toPublic(keyless).ready, true)
  assert.equal(newChat(keyless), 'two/two-b')
  assert.equal(model.toPublic(model.resume(keyless, null)).ready, false)

  // The first provider that can be used, where none can, is put to use in the place of what a conversation brought.
  const none = model.saveProvider(keyless, formOf(keyless, 'one'), null)
  assert.equal(inUse(none), 'one/one-a')
  let settings = model.saveProvider(none, { name: 'Three', kind: 'openai-chat', baseURL: 'https://three.example/v1', model: 'three-a' }, 'KEY3')
  assert.deepEqual([inUse(settings), newChat(settings)], ['three/three-a', 'three/three-a'])
  ;({ settings } = model.saveLogin(none, undefined, { encrypted: 'L1', ready: true, baseURL: 'https://chatgpt.com/backend-api/codex' }))
  assert.deepEqual([inUse(settings), newChat(settings)], ['chatgpt/', 'chatgpt/'])
  // Where some can be used, one that is added changes nothing.
  settings = model.saveProvider(opened, { name: 'Three', kind: 'openai-chat', baseURL: 'https://three.example/v1', model: 'three-a' }, 'KEY3')
  assert.deepEqual([inUse(settings), newChat(settings)], ['one/one-a', 'two/two-b'])
})

test('the file never says what a conversation brought', () => {
  const opened = model.resume(picked(), { provider: 'one', model: 'one-a' })
  assert.deepEqual(model.readSettings(JSON.parse(JSON.stringify(opened))), picked())
})
