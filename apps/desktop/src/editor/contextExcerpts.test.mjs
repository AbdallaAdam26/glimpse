import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { attachmentRange } from './attachmentRange.ts'
import { contextBudget } from './contextBudget.ts'

const { outputFiles } = await build({
  entryPoints: [import.meta.dirname + '/contextExcerpts.ts'],
  bundle: true, format: 'esm', write: false,
})
const { maxExcerpts, contextSource } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

function excerpt(relativePath, text, first = 1, last = first) {
  return { request: { relativePath }, text, range: attachmentRange(text, first, last) }
}

test('context preserves the primary and appends four mixed excerpts in insertion order', () => {
  const primary = '  first\r\nsecond\t'
  assert.equal(maxExcerpts, 4)
  assert.equal(contextSource(primary, []), primary)
  assert.equal(contextSource('', []), '')
  const items = [
    excerpt('z.txt', 'omit\r\n  🌿\r\né\r終\nafter', 2, 4),
    excerpt('src/a.ts', 'export function run() {}\r\n'),
    excerpt('b.txt', '\tvalue  \n\nend', 1, 2),
    excerpt('src/z.txt', 'e\u0301'),
  ]
  items[1].request.specifier = './a'
  const source = contextSource(primary, Object.freeze(items))
  assert.equal(source, primary + '\n\n  🌿\r\né\r終\n\nexport function run() {}\n\n\tvalue  \n\n\ne\u0301')
  assert.equal(contextBudget(source, 0).bytes, Buffer.byteLength(primary) + 8 +
    items.reduce((sum, item) => sum + item.range.bytes, 0))
  assert.equal(contextSource(primary, [...items, excerpt('extra.txt', 'extra')]), null)
})

test('duplicate paths across imported and manual excerpts reject the entire selection', () => {
  const manual = excerpt('src/a.ts', 'one\ntwo')
  const imported = excerpt('src/a.ts', manual.text, 2)
  imported.request.specifier = './a'
  assert.equal(contextSource('primary', [manual, imported]), null)
  assert.equal(contextSource('primary', [manual, manual]), null)
  assert.equal(contextSource('primary', [excerpt('', 'one')]), null)
})

test('stale source, bytes, coordinates and invalid files never produce partial context', () => {
  const first = excerpt('a', 'one')
  const item = excerpt('b', 'skip\r\n🌿\r\nlast', 2, 3)
  for (const change of [{ text: 'skip\r\n🌙\r\nlast' }, { text: 'skip\r\n🌿\nlast' },
    { text: item.text + '\0' }, { text: item.text + 'x'.repeat(128 * 1024) }, { range: null },
    ...[{ line: 1 }, { endLine: 4 }, { line: 2.5 }, { bytes: item.range.source.length }, { source: 'other' }]
      .map(fields => ({ range: { ...item.range, ...fields } }))]) {
    assert.equal(contextSource('primary', [first, { ...item, ...change }]), null)
  }
})

test('exact UTF-8 limits include every separator without clipping source', () => {
  const items = [excerpt('a', '🌿'), excerpt('b', 'é')]
  const primary = 'x'.repeat(8192 - 10)
  assert.equal(contextBudget(contextSource(primary, items), 8).allowed, true)
  assert.equal(contextBudget(contextSource(primary + 'x', items), 8).overBytes, 1)
  const full = '🌿'.repeat(32768)
  const files = Array.from({ length: 4 }, (_, i) => excerpt(String(i), full))
  assert.equal(contextBudget(contextSource('x', files), 0).bytes, 4 * 128 * 1024 + 9)
})
