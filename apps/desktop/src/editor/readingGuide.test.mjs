import assert from 'node:assert/strict'
import test from 'node:test'
import { readingGuide } from './readingGuide.ts'

const readme = (text, relativePath = 'README.md') => ({ relativePath, text })
const steps = (paths, doc = null) => readingGuide(paths, doc).steps.map(step => step.relativePath)
const description = text => readingGuide([], readme(text)).description
const intro = 'Atlas checks sessions for the café API.'

test('folder guide ranks listed hints deterministically without changing the file list', () => {
  const paths = Object.freeze(['src/index.ts', 'src/auth.ts', 'README.txt', 'README.md', 'src/main.ts',
    'src/middleware.ts', 'src/main.ts', 'src/middleware.test.ts', 'pkg/src/main.ts', 'src/cli.ts'])
  const doc = readme('# Atlas\n\n' + intro)
  const guide = readingGuide(paths, doc)
  assert.deepEqual(steps(paths, doc), ['README.md', 'src/main.ts', 'src/middleware.ts'])
  assert.deepEqual(readingGuide([...paths].reverse(), doc), guide)
  assert.equal(guide.description, intro)
  assert.ok(guide.steps.every(step => step.reason.startsWith('Hint') && step.reason.length <= 40))
  assert.deepEqual(steps(['z/main.ts', 'a/main.ts', 'lib/index.js']), ['a/main.ts'])
  assert.deepEqual(steps(paths, readme(intro, 'README.txt'))[0], 'README.txt')
})

test('folder guide uses only available evidence and never pads the reading path', () => {
  assert.deepEqual(readingGuide([], null), { steps: [] })
  assert.deepEqual(readingGuide(['lock.json', 'config.ts', 'images/icon.svg', 'utils.py'], null), { steps: [] })
  assert.deepEqual(readingGuide([], readme(intro)), { description: intro, steps: [] })
  assert.deepEqual(readingGuide([], readme(intro, 'nested/README.md')), { steps: [] })
  assert.deepEqual(steps(['README', 'src/App.tsx', 'test/login.spec.ts']), ['README', 'src/App.tsx', 'test/login.spec.ts'])
  assert.deepEqual(steps(['bin/cli.mjs', 'tests/test_login.py']), ['bin/cli.mjs', 'tests/test_login.py'])
  assert.deepEqual(steps(['pkg/__main__.py', 'pkg/session.py']), ['pkg/__main__.py', 'pkg/session.py'])
  assert.deepEqual(steps(['src/main.rs', 'src/cli.rs']), ['src/main.rs'])
  assert.deepEqual(steps(['main_test.go']), ['main_test.go'])
})

test('folder guide excludes unsafe, generated, dependency and example paths', () => {
  const paths = ['../main.ts', '/main.js', 'src//app.js', 'C:/main.ts', 'src\\main.ts', '.hidden/index.js',
    'src/../app.py', 'src/\u202emain/main.py', 'src/\u0000/main.js', 'bad\n/index.ts', 'src/main.min.js',
    'src/index.d.ts', 'src/test.generated.ts', 'tests/main.ts', 'docs/index.tsx', 'vendor/main.rs',
    'BUILD/cli.js', 'src/generated/main.ts', 'third_party/app.js', 'samples/app.py', 'node_modules/a/index.js',
    'examples/test.js', 'dist/main.js', 'fixtures/middleware.ts', 'coverage/app.js', 'src/README.md']
  assert.deepEqual(steps(paths), [])
})

test('folder guide extracts plain introductory prose across Markdown wrappers and mixed endings', () => {
  const lines = ['\uFEFF---', 'layout: page', '---', '# Atlas', '', '[![CI](badge.svg)](build)',
    '![Test](image.png)', '<!--', 'Private draft for another project.', '-->', '## Overview', '',
    'Atlas checks sessions', 'for the café API.', '', '## Usage', 'Run the command.']
  assert.equal(description(lines.join('\r\n')), intro)
  assert.equal(description('Atlas\r=====\r\r' + intro), intro)
  assert.equal(description('# Atlas\n~~~sh\nThis is inside code.\n~~~\n' + intro), intro)
  assert.equal(description('这是一个本地阅读器。'), '这是一个本地阅读器。')
})

test('folder guide omits markup, code, unsafe text and uncertain or excessive excerpts', () => {
  for (const text of ['# Atlas', '# Atlas\n## Installation\nRun the local installer.', '![badge](icon)',
    '[Visit the site](https://example.invalid)', '<script>Read the file</script>', 'Check **this** text.',
    'Use `foo` for this.', '    This is indented code.', '```js\nThis is inside code.',
    'npm install this', 'echo hello world', 'javascript: run this', 'foo.example.invalid', 'from helpers import foo', 'const answer = 42', 'Read https://example.invalid now.',
    'This text contains \u202eoverrides.', 'A hidden\0 separator.', 'Token: example value', '---\ntitle: Ignore this',
    'Long word '.repeat(40), '\n'.repeat(90) + intro, '<!--\n' + intro]) {
    assert.equal(description(text), undefined, text)
  }
})

test('exact package main takes the entry slot once and preserves README and feature order', () => {
  const paths = Object.freeze(['src/middleware.ts', 'index.js', 'README.md', 'package.json', 'src/auth.ts',
    'src/middleware.ts', 'main.ts', 'test/session.test.ts'])
  const expected = {
    description: intro,
    steps: [
      { relativePath: 'README.md', reason: 'Hint · Root README' },
      { relativePath: 'src/middleware.ts', reason: 'From package.json · main' },
      { relativePath: 'src/auth.ts', reason: 'Hint · Named auth' },
    ],
  }
  assert.deepEqual(readingGuide(paths, readme(intro), 'src/middleware.ts'), expected)
  assert.deepEqual(readingGuide([...paths].reverse(), readme(intro), './src/middleware.ts'), expected)
  for (const ext of ['js', 'jsx', 'cjs', 'mjs', 'ts', 'tsx', 'cts', 'mts']) {
    const path = 'src/café.' + ext
    assert.deepEqual(readingGuide(['package.json', 'main.js', path], null, path).steps,
      [{ relativePath: path, reason: 'From package.json · main' }])
  }
})

test('package main needs both scanned paths and never resolves modules or guesses spelling', () => {
  const paths = ['index.ts', 'lib/start.js', 'pkg/package.json']
  const root = [...paths, 'package.json']
  const fallback = readingGuide(paths, null)
  assert.deepEqual(readingGuide(paths, null, 'lib/start.js'), fallback)
  for (const value of [undefined, null, 5, '', 'lib/start', 'lib/Start.js', ' lib/start.js', 'lib/start.js ',
    'lib/missing.js', '././lib/start.js', 'lib/../lib/start.js', '/lib/start.js', 'lib//start.js', 'lib']) {
    assert.deepEqual(readingGuide(root, null, value), fallback, String(value))
  }
})

test('package main rejects unsafe or unrelated paths while retaining existing filename hints', () => {
  for (const path of ['dist/start.js', 'src/.cache/start.ts', '.hidden.js', 'src/../start.js', 'src//start.js',
    'src/start.d.ts', 'src/start.d.cts', 'src/start.min.js', 'src/start.bundle.js', 'src/generated/start.mjs',
    'vendor/start.ts', 'node_modules/start.js', 'third-party/start.ts', 'tests/start.js', '__tests__/start.ts',
    'src/start.test.js', 'src/start.spec.ts', 'e2e/start.js', 'fixtures/start.js', 'src/start.py', 'src/start.rs',
    'scripts/start', 'lib/start.js?x.js', 'lib/start#x.js', 'lib/%2e%2e/start.js', 'lib/start\u202e.js',
    'lib/start\u0000.js', 'lib/start\\x.js', '/start.js', 'C:/start.js', 'x'.repeat(512) + '.ts']) {
    const paths = ['package.json', 'main.js', path]
    assert.deepEqual(readingGuide(paths, null, path), readingGuide(paths, null), path)
  }
})

test('package entry priority is exports, main, module, then filename regardless of scan order', () => {
  const main = 'lib/start.cjs'
  const module = 'src/café.mts'
  const exported = 'src/public.ts'
  const paths = ['package.json', 'main.js', main, module, exported]
  const entry = (relativePath, field) => [{ relativePath, reason: 'From package.json · ' + field }]
  for (const files of [paths, [...paths].reverse()]) {
    assert.deepEqual(readingGuide(files, null, main, module, exported).steps, entry(exported, 'exports'))
    assert.deepEqual(readingGuide(files, null, main, module, 'missing.ts').steps, entry(main, 'main'))
    assert.deepEqual(readingGuide(files, null, 'lib/start', module, 'src/Public.ts').steps, entry(module, 'module'))
    assert.deepEqual(readingGuide(files, null, module, module, module).steps, entry(module, 'exports'))
    assert.deepEqual(readingGuide(files, null, undefined, 'src/café', 'src/public'), readingGuide(files, null))
  }
  const nested = ['pkg/package.json', ...paths.slice(1)]
  assert.deepEqual(readingGuide(nested, null, main, module, exported), readingGuide(nested, null))
})

test('excluded manifest targets fall through independently and retain ordinary guide hints', () => {
  for (const unsafe of ['dist/public.js', 'src/.hidden.ts', 'tests/setup.ts', 'vendor/entry.js',
    'src/public.d.ts', 'src/public.min.js', 'src/a%20b.js', 'src/entry.py', '../entry.ts', 'src/a\u202e.ts']) {
    const paths = ['package.json', 'index.js', unsafe, 'src/start.js']
    assert.deepEqual(readingGuide(paths, null, unsafe, 'src/start.js', unsafe).steps,
      [{ relativePath: 'src/start.js', reason: 'From package.json · module' }])
    assert.deepEqual(readingGuide(paths, null, undefined, unsafe, unsafe), readingGuide(paths, null))
  }
  const paths = ['README.md', 'package.json', 'src/auth.ts', 'src/middleware.ts', 'src/auth.ts', 'main.ts']
  assert.deepEqual(readingGuide(paths, readme(intro), 'src/middleware.ts', 'main.ts', 'src/auth.ts'), {
    description: intro,
    steps: [
      { relativePath: 'README.md', reason: 'Hint · Root README' },
      { relativePath: 'src/auth.ts', reason: 'From package.json · exports' },
      { relativePath: 'src/middleware.ts', reason: 'Hint · Named middleware' },
    ],
  })
})
