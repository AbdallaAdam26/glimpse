import assert from 'node:assert/strict'
import test from 'node:test'
import { accessPolicy } from '../src/intelligence/accessPolicy.ts'

const chat = { id: 'chatgpt', status: 'disabled' }
const claude = { id: 'claude', status: 'unsupported' }
const acp = { id: 'opencode', status: 'unsupported' }
const go = { id: 'opencode-go', status: 'disabled' }
const providers = [chat, claude, acp, go]

test('offline policy distinguishes OpenCode ACP from approval-only OpenCode Go', () => {
  assert.deepEqual(accessPolicy({ providers }), [
    { name: 'ChatGPT', status: 'Disabled' },
    { name: 'Claude', status: 'Unsupported' },
    { name: 'OpenCode ACP', status: 'Unsupported' },
    { name: 'OpenCode Go', status: 'Manual approval required' },
  ])
})

test('incomplete and unexpected policies fail closed without account or permission claims', () => {
  for (const rows of [
    null, {}, [], [chat, claude, acp], [...providers, go], [chat, claude, acp, acp],
    [chat, claude, go, acp], [chat, claude, acp, null],
    [chat, claude, acp, { ...go, account: 'connected' }],
    [chat, claude, acp, { ...go, id: 'other' }],
    [chat, claude, acp, Object.assign(Object.create(go), { action: 'open', status: 'disabled' })],
  ]) assert.equal(accessPolicy({ providers: rows }), null)
  for (const [i, provider] of providers.entries()) {
    for (const status of ['disabled', 'unsupported', 'enabled', 'connected', null]) {
      if (status === provider.status) continue
      assert.equal(accessPolicy({ providers: providers.with(i, { ...provider, status }) }), null)
    }
  }
  for (const reply of [null, {}, 'disabled', { providers, permission: true }, { providers, quota: 42 }]) {
    assert.equal(accessPolicy(reply), null)
  }
})
