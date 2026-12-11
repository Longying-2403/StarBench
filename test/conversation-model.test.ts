// The model a conversation goes on with when it is opened again (GitHub issue #2).
// Run with: node --test test/conversation-model.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modelToResume, readConversationModel } from '../src/shared/conversation-model.ts'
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

test('what a session file says of its model is read as far as it makes sense', () => {
  assert.deepEqual(readConversationModel({ provider: 'anthropic', model: 'claude-opus-5-5', extra: 1 }), { provider: 'anthropic', model: 'claude-opus-5-5' })
  for (const odd of [undefined, null, 'deepseek', 5, {}, { provider: 'deepseek' }, { provider: '', model: 'x' }, { provider: 'deepseek', model: '  ' }, { provider: 7, model: 'x' }]) {
    assert.equal(readConversationModel(odd), undefined, JSON.stringify(odd))
  }
  assert.equal(readConversationModel({ provider: 'p', model: 'm'.repeat(300) })?.model.length, 200)
  // A file changed by hand that names a model for a session goes the same way.
  assert.equal(modelToResume({ model: { provider: 'anthropic' } as never, messages: [answer('deepseek', 'deepseek-pro')] }, settings)?.model, 'deepseek-pro')
})
