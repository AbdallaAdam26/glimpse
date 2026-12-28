import assert from 'node:assert/strict'
import test from 'node:test'
import { validateExplanation } from '../src/intelligence/explanation.ts'

const source = 'function key() {\n  return "🌿"\n}'
const target = { requestId: 'a', revision: 0, from: 15, to: 15 + source.length }
const from = target.from + source.indexOf('return')
const behavior = { from, to: from + 6, text: 'Returns a leaf.' }
const response = { ...target, behavior, strengths: [], tradeoffs: [] }
const validate = value => validateExplanation(JSON.stringify(value), target, source, 4)

test('uses the trusted normalized UTF-16 range to derive one-based evidence lines', () => {
  assert.deepEqual(validate(response), { summary: { line: 5, text: behavior.text }, insights: [] })
  const claim = { from: target.from, to: target.to, text: 'Single return.' }
  assert.deepEqual(validate({ ...response, strengths: [claim] }).insights,
    [{ kind: 'strength', line: 4, text: claim.text }])
})

test('requires an exact request, revision and whole block with a bounded JSON envelope', () => {
  for (const raw of [null, {}, response, 'null', '[]', '{', JSON.stringify(response).padEnd(8193)]) {
    assert.equal(validateExplanation(raw, target, source, 4), undefined)
  }
  for (const change of [
    { requestId: 'b' }, { revision: 1 }, { revision: '0' }, { from: 16 }, { to: target.to - 1 },
    { action: 'open' }, { url: 'https://invalid.example' }, { path: '../other' }, { behavior: null },
    { strengths: undefined }, { tradeoffs: {} }, { strengths: Array(4).fill(behavior) },
  ]) assert.equal(validate({ ...response, ...change }), undefined)
  assert.equal(validateExplanation(JSON.stringify(response), target, source + ' ', 4), undefined)
})

test('rejects the whole result for any invalid claim, action or split surrogate', () => {
  const emoji = target.from + source.indexOf('🌿')
  for (const change of [
    { from: target.from - 1 }, { to: target.to + 1 }, { to: from }, { from: from + 7 },
    { from: from + 0.1 }, { to: String(from + 1) }, { from: from - 2, to: from },
    { to: emoji + 1 }, { from: emoji + 1, to: emoji + 2 },
    { text: '' }, { text: '  ' }, { text: 'x'.repeat(241) }, { text: '\u202efake' },
    { text: 'a\nb' }, { text: { html: '<img>' } }, { href: 'file:///a' }, { line: 42 },
    { onClick: 'open' }, { image: 'https://invalid.example' },
  ]) assert.equal(validate({ ...response, tradeoffs: [{ ...behavior, ...change }] }), undefined, JSON.stringify(change))
})
