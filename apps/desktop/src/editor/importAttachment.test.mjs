import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: [import.meta.dirname + '/importAttachment.ts'],
  bundle: true, format: 'esm', write: false,
})
const { importAttachment } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('import attachments preserve exact declaration lines, whitespace and UTF-8 bytes across mixed endings', () => {
  for (const [path, imported, before, source, after] of [
    ['src/view.tsx', 'default', '// header', 'export default function View() {\r\n  return <div>🍊</div>\r}  ', 'other()'],
    ['lib.mjs', 'run', 'const x = 2', '  export const run = () =>\n  x;\t', 'const next = run()'],
    ['lib.jsx', 'default', '', 'export default () => <div />;', 'next()'],
    ['lib.ts', 'Box', 'type Value = string', 'export class Box {\r  value = "é"\n}', 'export class Other {}'],
    ['pkg/io.py', 'read', '# header', '@trace\rasync def read():\r\n    if ready:\n        return "🌿"  ', 'other()'],
    ['pkg/io.py', 'read', '', 'def read(x): return f"Hi {x}"', 'after = 3'],
    ['pkg/io.py', 'read', '', 'def read(): return "hello\\n"', 'after = 3'],
    ['pkg/io.py', 'Box', '', 'class Box:\r\n    def get(self): return 1', 'class Next: pass'],
    ['src/helper.rs', 'run', 'fn private() {}', '  pub fn run() {\n    let x = "🌿";\r\n}\t', 'pub fn other() {}'],
  ]) {
    const text = before + '\r\n' + source + '\r' + after
    assert.deepEqual(importAttachment(text, path, imported), {
      source, bytes: Buffer.byteLength(source), line: 2, endLine: 1 + source.split(/\r\n?|\n/).length,
    }, path)
  }
})

test('import attachments exclude neighbors even on the first or last line of a multiline declaration', () => {
  for (const [path, sources] of [
    ['m.js', ['other(); export function run() {}', 'export function run() {\n} other()',
      '/* note */ export const run = 1', 'export const run = 1; // note', 'export function run() {};',
      'export const run = 1, other = 2', 'export const other = 1,\n run = 2', 'export const {run, other} = obj']],
    ['m.py', ['def run(): return 1; other()', 'def run():\n    return 1 # other',
      'def run():\n    if ok:\n        return 1 # other', 'def run(): return 1; other = 2']],
    ['m.rs', ['fn other() {} pub fn run() {}', 'pub fn run() {\n} fn other() {}',
      '/* note */ pub fn run() {}', 'pub fn run() {} // other']],
  ]) for (const source of sources) assert.equal(importAttachment(source, path, 'run'), null, source)
})

test('indirect, ambiguous, incomplete and unsupported imported definitions fail closed', () => {
  for (const [path, sources] of [
    ['m.ts', ['export function run() {', 'export function run(): number;', 'export type run = number',
      'export { run } from "./other"', 'export function run() {}\nexport const run = 1',
      'export const run = 1\nexport { other as run }', 'export const run = 1\nconst bad = (']],
    ['m.py', ['def run():', 'def run(): ...', 'def run(): pass\ndef run(): pass',
      'def run(): return 1\nrun = other', 'def parent():\n    def run(): pass']],
    ['m.rs', ['fn run() {}', 'pub fn run() {', 'pub fn run() {}\npub fn run() {}',
      '#[cfg(test)]\npub fn run() {}', 'impl M { pub fn run() {} }']],
  ]) for (const source of sources) assert.equal(importAttachment(source, path, 'run'), null, source)
  for (const source of ['export default run;', 'export default one(), two();', 'export default foobar()']) {
    assert.equal(importAttachment(source, 'm.js', 'default'), null)
  }
  for (const path of ['../m.js', '/m.js', 'm.d.ts', 'm.txt', null]) {
    assert.equal(importAttachment('export const run = 1', path, 'run'), null)
  }
})

test('full-file attachment limits apply before extraction even for a one-line export', () => {
  const source = 'export const run = 1'
  const prefix = source + '\n// 🌿'
  const full = prefix + 'x'.repeat(128 * 1024 - Buffer.byteLength(prefix))
  assert.deepEqual(importAttachment(full, 'm.js', 'run'), { source, bytes: Buffer.byteLength(source), line: 1, endLine: 1 })
  for (const text of [full + 'x', source + '\n//\0', source + '\n//\ud800', null, '']) {
    assert.equal(importAttachment(text, 'm.js', 'run'), null)
  }
})
