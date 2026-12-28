import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { attachmentRange } from './attachmentRange.ts'
import { contextBudget } from './contextBudget.ts'

const { outputFiles } = await build({
  stdin: {
    resolveDir: import.meta.dirname,
    contents: "export { contextSource } from './contextExcerpts'; export { contextOmissions } from './contextOmissions'",
  },
  bundle: true, format: 'esm', write: false,
})
const { contextSource, contextOmissions } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'))

test('combined preview lines include attachment separators and preserve all unselected bytes', () => {
  const primary = '🌿\r\n  password = "fixture"  \rkeep\te\u0301'
  const text = 'skip\n  API_KEY: "example"\r\n\r\n終\naccessToken = "fixture"\nafter'
  const item = { request: { relativePath: 'a.txt' }, text, range: attachmentRange(text, 2, 5) }
  const source = contextSource(primary, [item])
  const lines = [2, 5, 8]
  assert.deepEqual(contextOmissions(source, new Set()), { source, lines })
  const selected = new Set([8, 2])
  const result = contextOmissions(source, selected)
  const expected = '🌿\r\n[omitted]\rkeep\te\u0301\n\n  API_KEY: "example"\r\n\r\n終\n[omitted]'
  assert.deepEqual(result, { source: expected, lines })
  assert.equal(contextBudget(result.source, 0).bytes, Buffer.byteLength(expected))
  assert.deepEqual([...selected], [8, 2])
  assert.equal(contextSource(primary, [item]), source)
})

test('multiple warnings on one line produce a single choice and preserve final separators', () => {
  const both = 'password = "-----BEGIN ' + 'PRIVATE KEY-----"'
  for (const ending of ['', '\r', '\n', '\r\n']) {
    assert.deepEqual(contextOmissions(both + ending, new Set([1])), {
      source: '[omitted]' + ending, lines: [1],
    })
  }
  assert.deepEqual(contextOmissions('', new Set()), { source: '', lines: [] })
})

test('unknown, invalid or stale lines reject the entire omission set', () => {
  const source = 'apiKey = "fixture"\nplain\n'
  for (const invalid of [0, -1, 1.5, '1', NaN, Infinity, 2, 3, 100]) {
    assert.equal(contextOmissions(source, new Set([1, invalid])), null)
  }
  assert.equal(contextOmissions('apiKey = value\nplain\n', new Set([1])), null)
})

test('only lines reported within the detector limit can be omitted', () => {
  const source = 'password = "fixture"\n'.repeat(11)
  const lines = Array.from({ length: 10 }, (_, i) => i + 1)
  assert.deepEqual(contextOmissions(source, new Set(lines)), {
    lines, source: '[omitted]\n'.repeat(10) + 'password = "fixture"\n',
  })
  assert.equal(contextOmissions(source, new Set([1, 11])), null)
})
