import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OwnFiles } from '../src/main/own-files.ts'
import type { OwnFilesState } from '../src/shared/own-files.ts'

test('checkpoint failures are visible once per conversation, including after a new window opens', async () => {
  const events: OwnFilesState[] = []
  const files = new OwnFiles(state => events.push(state))
  const fail = (id: string) => assert.rejects(files.checkpoint(id, id, Promise.reject(new Error('busy'))), /busy/)
  await fail('first')
  await fail('first')
  assert.equal(events.length, 1)
  await fail('second')
  assert.deepEqual(files.state().unsaved?.map(s => s.id), ['first', 'second'])
  await files.checkpoint('first', 'first', Promise.resolve())
  assert.deepEqual(files.state().unsaved?.map(s => s.id), ['second'])
  files.clearCheckpoint('second')
  files.clearCheckpoint('second')
  assert.equal(files.state().unsaved, undefined)
  assert.equal(events.length, 4)
})
