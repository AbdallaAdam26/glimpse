import assert from 'node:assert/strict'
import test from 'node:test'
import { Text } from '@codemirror/state'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    resolveDir: import.meta.dirname,
    contents: "export { rememberContext, isolatedSource } from './contextSnapshot'; export { explanationSource } from './explanationSource'",
  },
  bundle: true, format: 'esm', write: false,
})
const { rememberContext, isolatedSource, explanationSource } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

function selection(text, overrides = {}) {
  const path = 'fixture.ts'
  const doc = Text.of(text.split(/\r\n?|\n/))
  const range = { kind: 'block', label: 'read', line: 1, endLine: doc.lines, from: 0, to: doc.length, ...overrides }
  const block = {
    name: 'read', kind: 'function', signature: 'function read()', revision: 7,
    line: range.line, endLine: range.endLine, sourceRanges: [range], partial: false, facts: [],
  }
  rememberContext(block, path, doc)
  return [path, text, block]
}

test('explanation rejects whitespace and BOM-only selections without changing isolation', () => {
  for (const text of [' ', '\t\r\n', '\u0085', '\uFEFF\u2003\u0085\n']) {
    const args = selection(text)
    assert.equal(isolatedSource(...args).source, text)
    assert.equal(explanationSource(...args), undefined)
  }
  assert.equal(explanationSource(...selection('\uFEFFx')).source, '\uFEFFx')
})

test('explanation first line cannot exceed the preceding UTF-16 units plus one', () => {
  assert.equal(explanationSource(...selection('x', { line: 2 })), undefined)
  assert.equal(explanationSource(...selection('\r\n\r\nx', { from: 2, line: 3 })).line, 3)
})

test('explanation offsets count normalized UTF-16 units and reject NUL and split surrogate pairs', () => {
  const text = '🌿\r\n🍃\r\nx\ry'
  assert.deepEqual(explanationSource(...selection(text, { from: 3, line: 2 })),
    { source: '🍃\nx\ny', from: 3, to: 9, line: 2, revision: 7 })
  for (const value of ['x\0y', '\uD800x', 'x\uDC00', '']) {
    assert.equal(explanationSource(...selection(value)), undefined)
  }
  assert.equal(explanationSource(...selection('🌿x', { from: 1 })), undefined)
  assert.equal(explanationSource(...selection('x🌿', { to: 2 })), undefined)
  assert.equal(explanationSource(...selection(text, { to: text.length })), undefined)
})

test('UTF-16 and UTF-8 limits apply independently after line normalization', () => {
  const ascii = 'a'.repeat(128_000)
  assert.equal(explanationSource(...selection(ascii)).to, 128_000)
  assert.equal(explanationSource(...selection(ascii + 'x')), undefined)
  const both = 'a'.repeat(124_927) + 'é'.repeat(3072) + '\r\n'
  assert.equal(Buffer.byteLength(both), 128 * 1024 + 1)
  assert.equal(explanationSource(...selection(both)).to, 128_000)
  assert.equal(explanationSource(...selection(both.replace('a', 'é'))), undefined)
})
