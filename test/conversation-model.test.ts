// The model a conversation goes on with when it is opened again (GitHub issue #2).
// Run with: node --test test/conversation-model.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { keptModel, modelNotResumed, modelToResume, readConversationModel } from '../src/shared/conversation-model.ts'
import type { StoredMessage } from '../src/shared/types.ts'

/** Two providers, the first in use with deepseek-flash; the third has no key that works. */
const settings = {
  providers: [
    { id: 'deepseek', ready: true },
    { id: 'anthropic', ready: true },
    { id: 'chatgpt', ready: false }
  ],
  activeProviderId: 'deepseek',
  model: 'deepseek-flash'
}
const answer = (provider: string, model: string): StoredMessage => ({ role: 'assistant', content: 'ok', origin: { provider, kind: 'openai-chat', model } })

test('a conversation is given back the model it keeps', () => {
  assert.deepEqual(modelToResume({ model: { provider: 'anthropic', model: 'claude-opus-5-5' }, messages: [] }, settings), { provider: 'anthropic', model: 'claude-opus-5-5' })
  // What it keeps comes before what wrote its last answer: the person picked it in the conversation since.
  assert.deepEqual(
    modelToResume({ model: { provider: 'deepseek', model: 'deepseek-pro' }, messages: [answer('anthropic', 'claude-opus-5-5')] }, settings),
    { provider: 'deepseek', model: 'deepseek-pro' }
  )
})

test('a conversation from before conversations kept their model goes on with the one that wrote its last answer', () => {
  const messages: StoredMessage[] = [
    { role: 'user', content: 'hi' },
    answer('deepseek', 'deepseek-flash'),
    { role: 'user', content: 'and now?' },
    answer('anthropic', 'claude-haiku-5-5'),
    { role: 'user', content: 'unanswered' }
  ]
  assert.deepEqual(modelToResume({ messages }, settings), { provider: 'anthropic', model: 'claude-haiku-5-5' })
  // One with no answer, or with answers that do not say who wrote them, has none.
  assert.equal(modelToResume({ messages: [{ role: 'user', content: 'hi' }] }, settings), null)
  assert.equal(modelToResume({ messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'old' }] }, settings), null)
})

test('the model in use stays where the provider of the kept one is gone or cannot be used, and the kept one is asked for even where it is in use', () => {
  // Asked for all the same: another conversation opened a moment before may be switching away from it just then.
  assert.deepEqual(modelToResume({ model: { provider: 'deepseek', model: 'deepseek-flash' }, messages: [] }, settings), { provider: 'deepseek', model: 'deepseek-flash' })
  assert.equal(modelToResume({ model: { provider: 'xai', model: 'grok-4.7' }, messages: [] }, settings), null, 'its provider was removed')
  assert.equal(modelToResume({ model: { provider: 'chatgpt', model: 'gpt-6.1-sol' }, messages: [] }, settings), null, 'signed out')
})

test('where a conversation does not go on with its own model, the person is told which it was and where its messages go now', () => {
  const now = {
    providers: [
      { id: 'deepseek', name: 'DeepSeek' },
      { id: 'anthropic', name: 'Claude' },
      { id: 'chatgpt', name: 'ChatGPT' }
    ],
    activeProviderId: 'deepseek',
    model: 'deepseek-flash',
    ready: true
  }
  const of = (provider: string, model: string) => ({ model: { provider, model }, messages: [] })
  // Its service cannot be used now, signed out or without a key that works.
  assert.deepEqual(modelNotResumed(of('chatgpt', 'gpt-6.1-sol'), now), { was: 'ChatGPT · gpt-6.1-sol', now: 'DeepSeek · deepseek-flash' })
  // Its service was removed: the name of the model is what is left to say.
  assert.deepEqual(modelNotResumed(of('xai', 'grok-4.7'), now), { was: 'grok-4.7', now: 'DeepSeek · deepseek-flash' })
  // The app could not switch to it just then, though its service is there. A conversation from before they kept a model has the one of its last answer.
  assert.deepEqual(modelNotResumed({ messages: [answer('anthropic', 'claude-opus-5-5')] }, now), { was: 'Claude · claude-opus-5-5', now: 'DeepSeek · deepseek-flash' })
  // Another model of the same service is another model.
  assert.deepEqual(modelNotResumed(of('deepseek', 'deepseek-pro'), now), { was: 'DeepSeek · deepseek-pro', now: 'DeepSeek · deepseek-flash' })
  // Nothing to tell: its own model is the one in use, it never had one, or none is in use, where the message box says what to do first.
  assert.equal(modelNotResumed(of('deepseek', 'deepseek-flash'), now), null)
  assert.equal(modelNotResumed({ messages: [{ role: 'user', content: 'hi' }] }, now), null)
  assert.equal(modelNotResumed(of('chatgpt', 'gpt-6.1-sol'), { ...now, ready: false }), null)
  assert.equal(modelNotResumed(of('chatgpt', 'gpt-6.1-sol'), { ...now, model: '' }), null)
  assert.deepEqual(keptModel(of('xai', 'grok-4.7')), { provider: 'xai', model: 'grok-4.7' })
  assert.equal(keptModel({ messages: [] }), undefined)
})

test('in the page a conversation is given its model back as it is opened, the box is held while that takes long, and the person is told where it cannot be', async () => {
  // Read from the page, which needs a window to run.
  const page = (await readFile(path.resolve('src/renderer/src/App.tsx'), 'utf8')).replace(/\r\n/g, '\n')
  const opening = page.slice(page.indexOf('  const openSession = async (id: string)'), page.indexOf('  /**\n   * A question of the model\'s is shown in its own conversation only.'))
  assert.ok(opening.length > 500, 'the opening of a conversation was found')
  // What was said of the conversation before, and waited for, ends as this one takes the page; then this one is seen to.
  for (const step of ['    toasts.dismissKey(NOT_RESUMED)\n    modelKnown()\n    leave(id)\n', '    void giveModelBack(session, opening)\n']) assert.ok(opening.includes(step), step)
  const giving = page.slice(page.indexOf('  const giveModelBack = async'), page.indexOf('  const openSession = async (id: string)'))
  // The app is asked, for the model or, where that is not to be had, for what it has in use by then; and what is said goes by its answer.
  let at = 0
  for (const step of [
    'if (!resume && !(known && keptModel(opened))) return',
    'modelAwaited()',
    'now = await (resume ? api.resumeModel(resume) : api.getSettings())',
    'now = await api.getSettings().catch(() => null)',
    'if (opening !== openings.current) return',
    'modelKnown()',
    'const told = modelNotResumed(opened, now ??',
    "kind: 'warning',",
    'sticky: true,',
    'key: NOT_RESUMED,'
  ]) {
    const found = giving.indexOf(step, at)
    assert.ok(found >= at, step)
    at = found + step.length
  }
  // The box is held only after a while, and never for good.
  assert.ok(page.includes('modelTimers.current = [window.setTimeout(() => setModelAsked(true), MODEL_ASKED_MS), window.setTimeout(modelKnown, MODEL_HELD_MS)]'))
  assert.ok(page.includes("|| (modelAsked ? ui('正在切换模型…') : '')\n"))
  const [, asked, held] = /const MODEL_ASKED_MS = (\d[\d_]*)\nconst MODEL_HELD_MS = (\d[\d_]*)\n/.exec(page) ?? []
  assert.deepEqual([Number(asked?.replaceAll('_', '')), Number(held?.replaceAll('_', ''))], [300, 10000])
})

test('what a session file says of its model is read as far as it makes sense', () => {
  assert.deepEqual(readConversationModel({ provider: 'anthropic', model: 'claude-opus-5-5', extra: 1 }), { provider: 'anthropic', model: 'claude-opus-5-5' })
  for (const odd of [undefined, null, 'deepseek', 5, {}, { provider: 'deepseek' }, { provider: '', model: 'x' }, { provider: 'deepseek', model: '  ' }, { provider: 7, model: 'x' }]) {
    assert.equal(readConversationModel(odd), undefined, JSON.stringify(odd))
  }
  assert.equal(readConversationModel({ provider: 'p', model: 'm'.repeat(300) })?.model.length, 200)
  // A file changed by hand that names a model for a session goes the same way.
  assert.equal(modelToResume({ model: { provider: 'anthropic' } as never, messages: [answer('deepseek', 'deepseek-pro')] }, settings)?.model, 'deepseek-pro')
})
