import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultReadingKeys, isReadingKeys } from './readingKeys.ts'

test('reading keys require exactly seven distinct lowercase ASCII letters or digits', () => {
  const defaults = { outline: '1', summary: '2', preview: '3', source: '4', nextBlock: 'j', previousBlock: 'k', browseBlocks: 'b' }
  assert.deepEqual(defaultReadingKeys, defaults)
  assert.ok(isReadingKeys(defaults))
  assert.ok(isReadingKeys({ ...defaults, outline: 'z', nextBlock: '0', browseBlocks: '9' }))
  for (const invalid of [null, undefined, [], Object.values(defaults), '1234jkb', {}, { ...defaults, extra: 'x' }]) {
    assert.equal(isReadingKeys(invalid), false)
  }
  for (const action of Object.keys(defaults)) {
    const rest = { ...defaults }
    delete rest[action]
    assert.equal(isReadingKeys(rest), false)
    assert.equal(isReadingKeys({ ...rest, unknown: defaults[action] }), false)
    for (const value of [Object.values(rest)[0], null, undefined, 9, ['x'], '', ' ', 'xy', 'X', 'x\n', 'é', '１', '-']) {
      assert.equal(isReadingKeys({ ...rest, [action]: value }), false)
    }
  }
})
