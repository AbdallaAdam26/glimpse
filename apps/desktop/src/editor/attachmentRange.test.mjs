import assert from 'node:assert/strict'
import test from 'node:test'
import { attachmentLineCount, attachmentRange } from './attachmentRange.ts'

test('attachment ranges preserve original whitespace, mixed separators and UTF-8 bytes', () => {
  const source = '  café\r\n\t🌿\re\u0301\n終  '
  const text = 'skip\r' + source + '\r\nnext\n'
  assert.equal(attachmentLineCount(text), 6)
  assert.deepEqual(attachmentRange(text, 2, 5), { source, bytes: 24, line: 2, endLine: 5 })
  assert.deepEqual(attachmentRange(text, 3, 3), { source: '\t🌿', bytes: 5, line: 3, endLine: 3 })
  assert.equal(attachmentRange(text, 1, 6).source, text.slice(0, -1))
})

test('attachment lines exclude only the phantom line after a final separator', () => {
  for (const eol of ['\r', '\n', '\r\n']) {
    for (const ending of ['', eol]) {
      const text = ['first', '', 'last'].join(eol) + ending
      assert.equal(attachmentLineCount(text), 3)
      assert.equal(attachmentRange(text, 1, 2).source, 'first' + eol)
      assert.equal(attachmentRange(text, 2, 2), null)
      assert.equal(attachmentRange(text, 2, 3).source, eol + 'last')
      assert.equal(attachmentRange(text, 3, 3).source, 'last')
      assert.equal(attachmentRange(text, 3, 4), null)
    }
    assert.equal(attachmentLineCount(eol), 1)
    assert.equal(attachmentRange(eol, 1, 1), null)
    assert.equal(attachmentLineCount('first' + eol + eol), 2)
  }
})

test('attachments reject malformed files even outside the requested range', () => {
  for (const text of ['', null, undefined, 4, {}, 'ok\n\0', 'ok\n\uDFFF', '\uD800\nend', 'ok\n\uD800x']) {
    assert.equal(attachmentLineCount(text), 0)
    assert.equal(attachmentRange(text, 1, 1), null)
  }
  for (const n of [0, -1, 1.5, NaN, Infinity, 2 ** 53, null, undefined, true, '1', 3]) {
    assert.equal(attachmentRange('a\nb', n, 2), null)
    assert.equal(attachmentRange('a\nb', 1, n), null)
  }
  assert.equal(attachmentRange('a\nb', 2, 1), null)
})

test('attachment limit is inclusive and applies to the full UTF-8 file', () => {
  const limit = 128 * 1024
  for (const text of ['a'.repeat(limit), '🌿'.repeat(limit / 4)]) {
    assert.equal(attachmentLineCount(text), 1)
    assert.deepEqual(attachmentRange(text, 1, 1), { source: text, bytes: limit, line: 1, endLine: 1 })
    assert.equal(attachmentLineCount(text + 'x'), 0)
    assert.equal(attachmentRange(text + 'x', 1, 1), null)
    assert.equal(attachmentRange('a\n' + text, 1, 1), null)
  }
})
