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
