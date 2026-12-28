import assert from 'node:assert/strict'
import test from 'node:test'
import { accessPolicy } from '../src/intelligence/accessPolicy.ts'

test('only a complete offline policy with unique known providers can be displayed', () => {
  const a = { id: 'chatgpt', status: 'disabled' }
  const b = { id: 'claude', status: 'unsupported' }
  const c = { id: 'opencode', status: 'unsupported' }
  assert.deepEqual(accessPolicy({ providers: [b, c, a] }), [
    { name: 'Claude', status: 'Unsupported' },
    { name: 'OpenCode', status: 'Unsupported' },
    { name: 'ChatGPT', status: 'Disabled' },
  ])
  for (const providers of [
    null, {}, [], [a, b], [a, b, c, c], [a, b, b], [a, b, null],
    [a, b, { ...c, url: 'https://invalid.example' }], [a, b, { ...c, id: 'other' }],
    [a, b, { ...c, status: 'enabled' }], [a, { ...b, status: 'disabled' }, c],
    [a, b, Object.assign(Object.create(c), { action: 'open', status: 'unsupported' })],
    [{ ...a, status: 'unsupported' }, b, c],
  ]) assert.equal(accessPolicy({ providers }), null)
  for (const reply of [null, {}, 'disabled', { providers: [a, b, c], permission: true }]) {
    assert.equal(accessPolicy(reply), null)
  }
})
