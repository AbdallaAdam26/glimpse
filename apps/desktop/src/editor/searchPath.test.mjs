import assert from 'node:assert/strict'
import test from 'node:test'
import { matchesSearchPath, pathFilterError } from './searchPath.ts'

test('only the empty path filter matches every path and spaces stay literal', () => {
  assert.equal(pathFilterError(''), null)
  assert.equal(matchesSearchPath('src/main.rs', ''), true)
  assert.equal(pathFilterError('  '), null)
  assert.equal(matchesSearchPath('src/main.rs', ' '), false)
  assert.equal(matchesSearchPath('src/a  b.ts', '  '), true)
  assert.equal(matchesSearchPath('src/a b.ts', '  '), false)
  assert.equal(matchesSearchPath('src/ main .rs', ' main '), true)
  assert.equal(matchesSearchPath('src/main.rs', ' main '), false)
})

test('workspace paths use case-sensitive literal substrings without patterns or normalization', () => {
  const path = 'pkg/src/🌿café.rs.bak'
  for (const filter of ['src/', '.rs', 'g/s', '🌿café', path]) {
    assert.equal(matchesSearchPath(path, filter), true, filter)
  }
  for (const filter of ['Src/', '.RS', '*.rs', 'src/.*', '[a-z]', 'src\\', 'src/../src/', 'cafe\u0301']) {
    assert.equal(matchesSearchPath(path, filter), false, filter)
  }
  assert.equal(matchesSearchPath('dir/[a-z].ts', '[a-z]'), true)
})

test('path filters allow exactly 128 UTF-8 bytes and reject longer filters even on exact matches', () => {
  for (const value of ['a'.repeat(128), 'é'.repeat(64), '🌿'.repeat(32), '終'.repeat(42) + 'é']) {
    assert.equal(Buffer.byteLength(value), 128)
    assert.equal(pathFilterError(value), null)
    assert.equal(matchesSearchPath('dir/' + value, value), true)
    assert.match(pathFilterError(value + 'x'), /128 UTF-8 bytes/)
    assert.equal(matchesSearchPath(value + 'x', value + 'x'), false)
  }
})

test('invalid path filters fail closed for line breaks, NUL and unpaired surrogates', () => {
  for (const value of ['a\rb', 'a\nb', '\r\n', '\0', '🌿\uD800', '\uDFFFx']) {
    assert.ok(pathFilterError(value))
    assert.equal(matchesSearchPath(value, value), false)
  }
})
