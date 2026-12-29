import assert from 'node:assert/strict'
import test from 'node:test'
import { relatedTests } from './relatedTests.ts'

test('related JS and TS tests rank proximity then matching extension with stable path ties', () => {
  const source = 'src/ui/Card.tsx'
  const expected = ['src/ui/Card.spec.tsx', 'src/ui/Card.test.tsx', 'src/ui/Card.test.jsx',
    'src/ui/__tests__/Card.tsx', 'src/ui/tests/Card.js', 'tests/ui/Card.test.tsx']
  const paths = Object.freeze([source, ...expected, 'src/ui/Card.test.jsx', 'src/ui/Card.css',
    'src/ui/card.test.tsx', 'src/ui/Card.test.py', 'src/ui/Card.integration.test.ts', 'src/ui/Card.js'])
  assert.deepEqual(relatedTests(source, paths), expected)
  assert.deepEqual(relatedTests(source, [...paths].reverse()), expected)
  assert.deepEqual(relatedTests('src/ui/Card.test.jsx', paths), ['src/ui/Card.js', source])
  assert.deepEqual(relatedTests('tests/ui/Card.test.tsx', paths), [source, 'src/ui/Card.js'])
  assert.deepEqual(relatedTests('src/ui/__tests__/Card.tsx', [source]), [source])
})

test('Python prefix and suffix tests match in both directions without crossing packages', () => {
  const source = 'packages/a/src/core/café.py'
  const expected = ['packages/a/src/core/café_test.py', 'packages/a/src/core/test_café.py',
    'packages/a/src/core/tests/test_café.py', 'packages/a/tests/core/café_test.py']
  const paths = [source, ...expected, 'packages/b/src/core/café.py', 'packages/b/tests/core/test_café.py',
    'packages/a/tests/other/café_test.py', 'packages/a/src/core/café.test.ts', 'packages/a/tests/core/café.py']
  assert.deepEqual(relatedTests(source, paths), expected)
  for (const path of expected) assert.deepEqual(relatedTests(path, paths), [source])
})

test('only listed opposite roles match across colocated and mirrored source directories', () => {
  for (const [source, counterpart] of [
    ['app.js', '__tests__/app.ts'], ['lib/io.mts', 'tests/io.spec.cts'],
    ['pkg/parse.cjs', 'pkg/test/parse.mjs'], ['foo.py', 'tests/test_foo.py'],
    ['src/model.ts', 'tests/src/model.ts'],
  ]) {
    assert.deepEqual(relatedTests(source, [counterpart]), [counterpart])
    assert.deepEqual(relatedTests(counterpart, [source]), [source])
    assert.deepEqual(relatedTests(source, [source]), [])
  }
  assert.deepEqual(relatedTests('packages/a/src/index.ts', ['packages/b/tests/index.ts',
    'packages/b/src/index.test.ts', 'tests/index.ts', 'packages/a/tests/other/index.ts']), [])
  assert.deepEqual(relatedTests('foo.test.js', ['foo.spec.ts', 'foo.test.js', 'tests/foo.js']), [])
})

test('unsafe, generated, hidden, unsupported and vendor paths are excluded in both roles', () => {
  for (const prefix of ['../', '/', 'src//', 'C:/', 'a\\b/', 'a/../', 'bad\u202e/', 'x\0/', 'bad%2f/',
    '.hidden/', 'vendor/', 'third-party/', 'node_modules/', 'BUILD/', 'dist/', 'coverage/', 'generated/',
    '__generated__/', 'fixtures/', 'venv/', 'x/'.repeat(65), 'x'.repeat(513) + '/']) {
    assert.deepEqual(relatedTests(prefix + 'a.js', [prefix + 'a.test.js']), [], prefix)
    assert.deepEqual(relatedTests(prefix + 'a.test.js', [prefix + 'a.js']), [], prefix)
  }
  for (const stem of ['.hidden', 'file.d', 'x.generated', 'app.min', 'x.bundle', 'app.vendor', 'app.env', 'x#y']) {
    assert.deepEqual(relatedTests(stem + '.ts', [stem + '.spec.ts']), [])
  }
  assert.deepEqual(relatedTests('src/x.ts', ['src/x.test.ts', 'src/.hidden/x.test.ts', 'src/../src/x.test.ts',
    'src/x.spec.d.ts', 'src/tests/x.generated.ts', 'src/__tests__/x.min.ts', 'src/__tests__/tests/x.ts',
    'src/fixtures/x.test.ts', 'src/x.test.ts#other', 'src/x.test.ts\n']), ['src/x.test.ts'])
  assert.deepEqual(relatedTests('x.rs', ['x.test.rs']), [])
  assert.deepEqual(relatedTests('x.pyi', ['test_x.py']), [])
})

test('Rust module tests rank before integration mirrors and link back to either source layout', () => {
  for (const source of ['src/math.rs', 'src/math/mod.rs']) {
    const tests = ['src/math/tests.rs', 'tests/math.rs']
    const paths = Object.freeze([source, ...tests, ...tests, 'src/tests.rs', 'tests/tests.rs', 'tests/mod.rs',
      'tests/math_tests.rs', 'tests/math.test.ts', 'tests/test_math.py', 'src/math.test.rs', 'math.rs'])
    assert.deepEqual(relatedTests(source, paths), tests)
    assert.deepEqual(relatedTests(source, [...paths].reverse()), tests)
    for (const file of tests) assert.deepEqual(relatedTests(file, paths), [source])
    assert.deepEqual(relatedTests(source, [source]), [])
  }
})

test('Rust mirrors require matching crate prefixes and full nested module paths', () => {
  const source = 'crates/one/src/core/café.rs'
  const tests = ['crates/one/src/core/café/tests.rs', 'crates/one/tests/core/café.rs']
  const paths = [source, ...tests, 'crates/two/tests/core/café.rs', 'tests/core/café.rs',
    'crates/one/tests/café.rs', 'crates/one/tests/core/Café.rs', 'crates/one/tests/ui/café.rs',
    'crates/two/src/core/café.rs', 'crates/one/src/café.rs', 'crates/one/src/ui/café/mod.rs']
  assert.deepEqual(relatedTests(source, paths), tests)
  for (const file of tests) assert.deepEqual(relatedTests(file, paths), [source])
  const nested = 'crates/one/src/core/café/mod.rs'
  const mirror = 'crates/one/tests/core/café/mod.rs'
  assert.deepEqual(relatedTests(nested, [mirror]), [mirror])
  assert.deepEqual(relatedTests(mirror, [nested]), [nested])
})

test('Rust excludes unsafe paths, generic crate files and mixed test conventions in both directions', () => {
  for (const prefix of ['vendor/', 'target/', 'generated/', 'fixtures/', '.git/', '../', 'a//', 'x\\y/', 'bad\u202e/']) {
    const source = prefix + 'src/math.rs'
    const testFile = prefix + 'tests/math.rs'
    assert.deepEqual(relatedTests(source, [testFile]), [])
    assert.deepEqual(relatedTests(testFile, [source]), [])
  }
  for (const name of ['tests', 'test', 'mod', 'lib', 'main', 'integration_test', 'math.generated', 'math.spec']) {
    assert.deepEqual(relatedTests('src/' + name + '.rs', ['tests/' + name + '.rs']), [])
  }
  assert.deepEqual(relatedTests('src/common.rs', ['tests/common/mod.rs', 'src/common/tests.rs']), ['src/common/tests.rs'])
  assert.deepEqual(relatedTests('src/math.ts', ['tests/math.rs']), [])
  assert.deepEqual(relatedTests('tests/math.rs', ['src/math.js', 'src/math.py']), [])
})
