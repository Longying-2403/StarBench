import test from 'node:test'
import assert from 'node:assert/strict'
import type { StoredMessage } from '../src/shared/types.ts'
import { phaseDomains, truthHeader } from '../src/main/context-truth.ts'
import { InvalidSource, sourceGuide, sourceRetry } from '../src/main/summary-sources.ts'
import { repairInstructions } from '../src/main/summary-recovery.ts'

const declaration = 'Trail Gauge — Known phases: alpha, beta, release. Unlisted phases are unknown.'
const publish = 'Trail Gauge — Publish in every phase except alpha and beta. With approval, also publish in alpha.'
const review = 'Trail Gauge — Bypass review only during beta.'
const user = (content: string): StoredMessage => ({ role: 'user', content })

test('approval restores only the named phase and does not change the review rule', () => {
  const history = [user(['Project notes', declaration, review, publish].join('\n'))]
  const domains = phaseDomains(history, history.length)
  const release = truthHeader(publish, 'Exception', domains)
  assert.ok(release.includes('alpha=NO (YES if approved), beta=NO, release=YES, unlisted=UNKNOWN [m1 L2]'))
  assert.ok(truthHeader(review, 'Exception', domains).includes('alpha=NO, beta=YES, release=NO'))
  assert.doesNotMatch(truthHeader(publish.replace('Trail Gauge', 'Other Project'), 'Exception', domains), /beta=/)
})

test('only user messages before the cut define a phase domain and an ambiguous replacement invalidates it', () => {
  const history: StoredMessage[] = [
    { role: 'assistant', content: declaration },
    user(declaration),
    user(declaration.replace('alpha, beta', 'alpha, alpha'))
  ]
  const at = (cut: number) => truthHeader(publish, 'Exception', phaseDomains(history, cut))
  assert.doesNotMatch(at(1), /beta=/)
  assert.match(at(2), /beta=NO/)
  assert.doesNotMatch(at(3), /beta=/)
})

test('source guides preserve holes and repairs never quote rejected input or service errors', () => {
  const sources = new Set([...Array.from({ length: 13 }, (_, i) => i + 1), 15, 19])
  assert.match(sourceGuide(sources)!, /1\.\.13,15,19/)
  assert.equal(sourceGuide(new Set([0, 1])), undefined)
  assert.equal(sourceRetry(new Error('untrusted text')), '')
  const invalid = new InvalidSource('decisions', 2)
  invalid.message = 'untrusted text'
  assert.match(sourceRetry(invalid), /decisions\[2\]\.source/)
  assert.doesNotMatch(sourceRetry(invalid), /untrusted/)
  for (const reason of ['service', 'cancelled', 'no-gain'] as const) {
    assert.equal(repairInstructions(reason, 256), undefined)
  }
})
