import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: [import.meta.dirname + '/importInsights.ts'],
  bundle: true, format: 'esm', write: false,
})
const { importInsights } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('imported JS insights use full module bindings, original evidence lines and the exact export', () => {
  const parse = 'export function decode(raw: string) {\r\n  return JSON.parse(raw)\r}'
  const before = 'export function caller() { throw new Error() }\n'
  const after = '\nexport function other() { return 3 }'
  const source = before + parse + after
  assert.deepEqual(importInsights(source, 'src/lib.ts', 'decode'), {
    summary: { text: 'Returns the result of JSON.parse.', line: 3 },
    insights: [
      { kind: 'behavior', line: 3, text: 'Parses raw as JSON.' },
      { kind: 'tradeoff', line: 3, text: 'Malformed input can make JSON.parse throw a SyntaxError.' },
    ],
    partial: false,
  })
  for (const changed of [
    'import JSON from "./codec"\n' + source, source + '\nconst JSON = codec', source + '\nJSON.parse = custom',
    source.replace('raw: string', 'raw: string, JSON: Codec'),
  ]) {
    const result = importInsights(changed, 'src/lib.ts', 'decode')
    assert.ok(result?.summary)
    assert.equal(result.insights, undefined)
  }
  const guarded = 'export function decode(raw) {\n  try { return JSON.parse(raw) } catch { return null }\n}'
  assert.deepEqual(importInsights(guarded, 'lib.js', 'decode'), {
    summary: { text: 'Parses raw as JSON and returns null if parsing throws.', line: 2 },
    insights: [
      { kind: 'behavior', line: 2, text: 'Parses raw as JSON.' },
      { kind: 'tradeoff', line: 2, text: 'The null fallback is indistinguishable from a valid JSON null result.' },
    ], partial: false,
  })
  assert.equal(importInsights(source, 'src/lib.ts', 'other').summary.text, 'Returns 3.')
})

test('direct default and named function expressions preserve module offsets and partial evidence', () => {
  for (const [declaration, imported] of [
    ['export default function (x) { return x }', 'default'],
    ['export default (x: string) => x', 'default'],
    ['export const read = function wrapped(x) { return x }', 'read'],
    ['export const read = (x: string) => x', 'read'],
  ]) {
    const source = 'const label = <b>🌿</b>\nexport function sibling() { return 3 } ' + declaration
    assert.deepEqual(importInsights(source, 'component.tsx', imported)?.summary, { line: 2, text: 'Returns x.' })
  }
  const long = '/**' + 'a'.repeat(801) + '*/\nexport function read(raw) { return JSON.parse(raw) }'
  const result = importInsights(long, 'lib.mjs', 'read')
  assert.equal(result.partial, true)
  assert.equal(result.summary, undefined)
  assert.equal(result.insights[0].line, 2)
})

test('Python and Rust imports explain only the resolved module function', () => {
  const python = ['def other(): return ignored()', 'def read(x):', '    if x is None: return None',
    '    return fetch(x)'].join('\r\n')
  assert.deepEqual(importInsights(python, 'pkg/helper.py', 'read'), {
    summary: { text: 'Returns None when x is None and otherwise returns the result of fetch.', line: 3 },
    insights: [{ kind: 'strength', line: 3, text: 'The early return skips the fallback call to fetch.' }],
    partial: false,
  })
  const awaits = ['async def first(): return 1', 'async def second(): return 2',
    'async def read():', '    await first()', '    return await second()'].join('\n')
  assert.deepEqual(importInsights(awaits, 'helper.py', 'read').insights.map(i => [i.kind, i.line]),
    [['behavior', 4], ['tradeoff', 5]])
  const rust = 'fn other() {}\rpub fn read() -> Option<u8> {\n let x = fetch()?;\r\n Some(x)\n}'
  const summary = { text: 'Uses ? after fetch() to propagate an early exit.', line: 3 }
  assert.deepEqual(importInsights(rust, 'src/helper.rs', 'read'), {
    summary, insights: [{ kind: 'behavior', ...summary }], partial: false,
  })
})

test('imported explanations omit non-functions, ambiguity, nested evidence, malformed and oversized modules', () => {
  const source = 'export function read() { return 1 }'
  for (const [path, examples] of [
    ['lib.ts', ['export class read { get() { return 1 } }', 'export const read = 1', 'export let read = () => 1',
      'export {read} from "./other"', 'export const read = () => 1, other = 2',
      'export function read() { function inner(x) { return JSON.parse(x) } }',
      source + '\nread = other', source + '\n' + source, source + '\nfunction broken( {',
      source + '\n//\ud800', source + ' '.repeat(128000), source + '\n' + 'f();'.repeat(6000)]],
    ['lib.py', ['class read:\n    def method(self): return value', 'def read(): ...', 'def read(:',
      'def read(): return value\nread = replacement', 'def read(): return value\ndef read(): return other']],
    ['lib.rs', ['fn read() { fetch()?; }', 'pub fn read() { fetch()?;', 'pub fn read() { fetch()?; }\nfn read() {}']],
    ['lib.txt', [source]], ['../lib.js', [source]], ['lib.d.ts', [source]],
  ]) for (const text of examples) assert.equal(importInsights(text, path, 'read'), null, text.slice(0, 80))
})
