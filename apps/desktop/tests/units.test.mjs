import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'],
  banner: { js: 'globalThis.navigator ??= { platform: "" };' },
  external: ['react'],
  stdin: { resolveDir: import.meta.dirname + '/../src', loader: 'ts', contents: `
    export { clamp, readPreferences } from './preferences'
    export { shortcutFor } from './shortcuts'
    export { rankFiles } from './shell/rank'
    export { parameters, shorten } from './explain/local'
    export { answer, assertion, condition } from './explain/plain'
    export { subjectFor } from './explain/subject'
    export { detectIndent } from './code/indent'
    export { languageName } from './code/languageName'
  ` },
  plugins: [{ name: 'react', setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'stub' }))
    build.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const useState = 0, useEffect = 0' }))
  } }],
})
const { clamp, readPreferences, shortcutFor, rankFiles, parameters, shorten, answer, assertion, condition, detectIndent, subjectFor, languageName } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('Saved preferences survive, and damaged ones fall back to safe values', () => {
  const defaults = readPreferences(null)
  assert.equal(defaults.depth, 'simple')
  assert.deepEqual(readPreferences('not json'), defaults)
  assert.deepEqual(readPreferences('null'), defaults)
  assert.deepEqual(readPreferences('{"fontSize":"big","wrap":1,"depth":"x","extra":true}'), defaults)
  const saved = readPreferences('{"fontSize":900,"panelWidth":1,"depth":"deep","wrap":true}')
  assert.deepEqual([saved.fontSize, saved.panelWidth, saved.depth, saved.wrap], [22, 280, 'deep', true])
  assert.equal(clamp('fontSize', 12.6), 13)
})

test('Shortcuts use Command on a Mac and Control elsewhere', () => {
  const press = (key, more = {}) => ({ key, code: 'Key' + key.toUpperCase(), metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...more })
  assert.equal(shortcutFor(press('p', { metaKey: true }), true), 'files')
  assert.equal(shortcutFor(press('p', { ctrlKey: true }), true), undefined)
  assert.equal(shortcutFor(press('p', { ctrlKey: true }), false), 'files')
  assert.equal(shortcutFor(press('F', { metaKey: true, shiftKey: true }), true), 'text')
  assert.equal(shortcutFor(press('f', { metaKey: true }), true), undefined)
  assert.equal(shortcutFor(press('∫', { metaKey: true, altKey: true, code: 'KeyB' }), true), 'panel')
  assert.equal(shortcutFor(press('-', { ctrlKey: true, code: 'Minus' }), true), 'back')
  assert.equal(shortcutFor(press('_', { ctrlKey: true, shiftKey: true, code: 'Minus' }), true), 'forward')
  assert.equal(shortcutFor(press('p'), true), undefined)
})

test('File search puts names before folders and hides loose matches when there are close ones', () => {
  const paths = ['src/app/session-store.ts', 'src/session.ts', 'src/session/index.ts', 'docs/old-session.md', 'src/sees.ts']
  assert.deepEqual(rankFiles(paths, 'Session.ts'), ['src/session.ts'])
  assert.deepEqual(rankFiles(paths, 'session'), ['src/session.ts', 'src/app/session-store.ts', 'docs/old-session.md', 'src/session/index.ts'])
  assert.deepEqual(rankFiles(paths, 'app store'), ['src/app/session-store.ts'])
  assert.ok(rankFiles(paths, 'sssn').includes('src/session.ts'))
  assert.deepEqual(rankFiles(paths, 'zzz'), [])
  assert.equal(rankFiles(paths, '', 2).length, 2)
})

test('Parameter names come out of signatures in every parsed language', () => {
  for (const [signature, names] of [
    ['function f(a: Map<string, number>, { b, c }: X, ...rest: T[])', ['a', 'rest']],
    ['const f = (done: (error: Error) => void, retries = 3) =>', ['done', 'retries']],
    ['def f(self, name: str = "a, b", *args, **kwargs):', ['name', 'args', 'kwargs']],
    ['fn f(&self, mut path: &Path, count: usize) -> Result<(), E>', ['path', 'count']],
    ['constructor(private readonly store: Store)', ['store']],
    ['function f()', []], ['class A', []],
  ]) assert.deepEqual(parameters(signature), names, signature)
})

test('The panel explains a highlight, then the block around the caret, then the file', () => {
  const text = 'const a = 1\nfunction run() {\n  go()\n}\n'
  const block = { name: 'run', line: 2, endLine: 4 }
  const items = [{ name: 'run', kind: 'function', line: 2, endLine: 4 }]
  const pick = (line, selection, current = block) => subjectFor('/a/run.ts', text, { line, selection }, current, items)
  assert.deepEqual([pick(1).kind, pick(1).title, pick(1).to], ['file', 'run.ts', 5])
  assert.deepEqual([pick(3).kind, pick(3).title, pick(3).code], ['block', 'run', 'function run() {\n  go()\n}'])
  const inside = pick(3, { from: 3, to: 3, text: 'go()' })
  assert.deepEqual([inside.kind, inside.title, inside.block], ['lines', 'Line 3', block])
  assert.equal(pick(4, { from: 2, to: 4, text: 'function run() {\n  go()\n}' }).kind, 'block')
  assert.equal(pick(4, { from: 1, to: 4, text: text.trim() }).block, block)
  assert.equal(pick(3, { from: 3, to: 3, text: 'go' }).kind, 'block', 'one word is not a question')
})

test('Languages are named for the explanation', () => {
  assert.equal(languageName('/a/b.ts'), 'TypeScript')
  assert.equal(languageName('/a/b.py'), 'Python')
  assert.equal(typeof languageName('/a/Makefile'), 'string')
})

test('Conditions become everyday words only when the meaning is certain', () => {
  for (const [text, said] of [
    ['!session || typeof session !== "object"', '`session` is empty or false, or `session` isn’t an object'],
    ['!("expiresAt" in session)', '`session` has no `expiresAt`'],
    ['entry === undefined', '`entry` is missing'], ['value is not None', '`value` isn’t missing'],
    ['items.length === 0', '`items` is empty'], ['a.b > 3', '`a.b` is more than `3`'],
    ['user.isAdmin', '`user.isAdmin` is true'], ['not ready(x)', '`ready(x)` isn’t true'],
    ['x.is_none()', '`x` is missing'], ['!x.is_empty()', '`x` isn’t empty'], ['x.is_some()', '`x` isn’t missing'],
    ['a || b || c || d', undefined], ['!(a && b)', undefined], ['0 < x < 9', undefined], ['x => x > 1', undefined],
    ['name === "a || b"', '`name` is `"a || b"`'],
  ]) assert.equal(condition(text), said, text)
  assert.equal(condition('ready', true), '`ready` is true')
})

test('Results are described without guessing', () => {
  for (const [value, said] of [['false', 'no'], ['True', 'yes'], ['', 'nothing'], ['null', 'nothing'],
    ['expiry > now', 'yes if `expiry` is more than `now`, and no otherwise'], ['a > b ? 1 : 2', '`a > b ? 1 : 2`'],
    ['first || last', '`first || last`'], ['x => x > 1', '`x => x > 1`']]) assert.equal(answer(value), said, value)
})

test('The short version keeps checks and results before plain calls', () => {
  const steps = ['do', 'do', 'check', 'do', 'repeat', 'do', 'do', 'end'].map((kind, index) => ({ kind, from: index + 1 }))
  assert.deepEqual(shorten(steps).map(step => step.from), [3, 5, 8])
  assert.equal(shorten(steps.slice(0, 6)).length, 6)
})

test('Tab uses the indentation a file already has', () => {
  assert.equal(detectIndent('a {\n  b {\n    c\n  }\n}'), '  ')
  assert.equal(detectIndent('/**\n * Note\n */\nfn a() {\n    b();\n}\nfn c() {\n    d();\n}'), '    ')
  assert.equal(detectIndent('func a() {\n\tb()\n}'), '\t')
  assert.equal(detectIndent(''), '  ')
})

test('Assertions say what has to be true', () => {
  const said = [
    ['assert_eq', 'read(a, 4).unwrap(), "x"', '`read(a, 4)` equals `"x"`'],
    ['assert_eq', 'read::<u8, Vec<u16>>(), 1 << 2', '`read::<u8, Vec<u16>>()` equals `1 << 2`'],
    ['assert_ne', 'a, b', '`a` is different from `b`'],
    ['assert', 'check("x", 3).is_err()', '`check("x", 3)` fails'],
    ['assert', '!names.is_empty(), "no names"', '`names` isn’t empty'],
    ['assert', 'saved.connected', '`saved.connected` is true'],
    ['assert', 'a.is_ok() && b.is_ok()', '`a.is_ok()` is true, and `b.is_ok()` is true'],
  ]
  for (const [macro, source, expected] of said) assert.equal(assertion(macro, source), expected)
})
