import assert from 'node:assert/strict'
import test from 'node:test'
import { contextBudget } from './contextBudget.ts'

test('context budgets include the exact threshold and count each excess UTF-8 byte', () => {
  for (const limit of [8, 32, 128]) {
    const limitBytes = limit * 1024
    const prefix = 'a'.repeat(limitBytes - 4)
    for (const [suffix, delta] of [['終', -1], ['🌿', 0], ['🌿\n', 1], ['🌿\n\n終', 5]]) {
      assert.deepEqual(contextBudget(prefix + suffix, limit), {
        bytes: limitBytes + delta, limitBytes, overBytes: Math.max(0, delta), allowed: delta <= 0,
      })
    }
  }
})

test('context budgets retain mixed line endings, separators and combining characters', () => {
  const source = ['é\r\n🌿', 'e\u0301\r終\n'].join('\n\n')
  assert.deepEqual(contextBudget(source, 8), { bytes: 18, limitBytes: 8192, overBytes: 0, allowed: true })
})

test('unlimited context still reports the full encoded size', () => {
  for (const source of ['', '🌿'.repeat(32769)]) {
    assert.deepEqual(contextBudget(source, 0), {
      bytes: Buffer.byteLength(source), limitBytes: 0, overBytes: 0, allowed: true,
    })
  }
})

test('invalid context limits never authorize a selection', () => {
  for (const limit of [-1, 1, 8.5, 64, 256, NaN, Infinity, '8', '0', false, null, undefined]) {
    assert.deepEqual(contextBudget('🌿', limit), { bytes: 4, limitBytes: 0, overBytes: 4, allowed: false })
    assert.equal(contextBudget('', limit).allowed, false)
  }
})
