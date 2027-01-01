import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'browser',
  stdin: { resolveDir: join(import.meta.dirname, '../src'), loader: 'ts', contents: `
    export { Text } from '@codemirror/state'
    export { exportedNames, suggestionsAt } from './editor/suggestions'
    export { problemsIn, unreadable } from './editor/problems'
    export { readingLanguage } from './editor/languages'` },
})
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

function read(path, source) {
  const reader = app.readingLanguage(path)
  return [app.Text.of(source.split('\n')), (reader.language ?? reader).parser.parse(source)]
}

/** The names offered at ▸. */
function offered(path, marked, asked = true) {
  const at = marked.indexOf('▸')
  const [doc, tree] = read(path, marked.replace('▸', ''))
  return app.suggestionsAt(doc, tree, at, path, asked)
}

const offers = [
  ['a.ts', 'const total = 1\nfunction f(towel) {\n  return to▸\n}\nfunction g(tower) {}', ['total', 'towel', 'f', 'g'], ['tower']],
  ['a.ts', 'class A { save() {} go() { this.▸ } }', ['save', 'go'], ['return']],
  ['a.ts', 'user.email; user.name\nuser.▸', ['email', 'name'], ['user', 'return']],
  ['a.tsx', 'function Card() {}\nconst a = <Ca▸', ['Card'], []],
  ['a.py', 'total = 1\ndef f(towel):\n    return to▸\n', ['total', 'towel'], ['return']],
  ['a.py', 'def f(a):\n    ret▸\n', ['return'], []],
  ['a.py', 'class A:\n    def save(self): pass\n    def go(self):\n        self.▸\n', ['save', 'go'], ['return']],
  ['a.rs', 'struct K;\nimpl K { fn make() {} }\nfn f(towel: u8) { let total = 1; to▸ }', ['towel', 'total', 'K'], ['make']],
  ['a.rs', 'struct K;\nimpl K { fn make() {} }\nfn f() { K::▸ }', ['make'], ['f']],
  ['a.go', 'package a\nfunc total() {}\nfunc f(towel int) {\n\tto▸\n}', ['total', 'towel'], []],
  ['a.go', 'package a\ntype M struct{}\nfunc (m *M) Send() {}\nfunc (m *M) Go() {\n\tm.▸\n}', ['Send'], ['f']],
  ['A.java', 'class A { int total; void f(int towel) { to▸ } }', ['total', 'towel'], []],
  ['a.c', 'int total(void) { return 1; }\nint f(int towel) { return to▸; }', ['total', 'towel'], []],
  ['a.php', '<?php function f($total) { $towel = 1; return $to▸; }', ['$total', '$towel'], []],
]

test('Suggestions are the names that count at the caret', () => {
  for (const [path, source, wanted, unwanted] of offers) {
    const names = offered(path, source)?.options.map(({ label }) => label) ?? []
    assert.deepEqual(wanted.filter(name => !names.includes(name)), [], path + ' misses names: ' + source)
    assert.deepEqual(unwanted.filter(name => names.includes(name)), [], path + ' offers too much: ' + source)
  }
})

test('Suggestions stay away while writing text, numbers, new names and finished words', () => {
  for (const source of ['const total = 1\n// to▸', 'const total = 1\nconst a = "to▸"', 'const to▸', 'function f(to▸) {}', 'const total = 1\ntotal▸', 'f(1).to▸', 'const total = 1\nt▸']) {
    assert.equal(offered('a.ts', source, false), null, source)
  }
  assert.deepEqual(offered('a.ts', 'import { re▸ } from "./cache"').file, { specifier: './cache' })
  assert.deepEqual(offered('a.ts', 'import * as cache from "./cache"\ncache.▸').file, { specifier: './cache' })
  assert.deepEqual(offered('a.py', 'from .cache import re▸').file, { specifier: '.cache' })
})

test('An import offers every name the other file exports', () => {
  const names = (path, source) => app.exportedNames(...read(path, source), path)
  assert.deepEqual(names('a.ts', `
export interface User { id: string }
export type Id = string
export enum Kind { A }
export abstract class Store { save() {} }
export const a = 1, { b, c: d, ...rest } = x, f = (g) => { const h = 1 }
export async function go(p) {}
const hidden = 1, late = 2
export { hidden as shown, type Id as Key, late, x as default /* , no */ }
export type { T } from './t'
export * as all from './m'
export * from './n'
export default function main() {}
`).sort(), ['Id', 'Key', 'Kind', 'Store', 'T', 'User', 'a', 'all', 'b', 'd', 'f', 'go', 'late', 'rest', 'shown'])
  assert.deepEqual(names('a.py', 'from .b import c\nlimit = 1\n_own = 2\ndef go(a): pass\nclass A:\n    def save(self): pass\n'), ['limit', 'go', 'A'])
})

/** What is marked, as the marked code followed by the message. */
function marks(path, source, known) {
  const [doc, tree] = read(path, source)
  return app.problemsIn(doc, tree, path, known).map(({ from, to, message }) => doc.lineAt(from).number + ' ' + source.slice(from, to) + ' → ' + message)
}

test('Broken code is marked where it breaks', () => {
  const broken = [
    ['a.ts', 'f(1\ng()', ['1 ( → “(” is never closed.']],
    ['a.ts', 'f())', ['1 ) → “)” has nothing to close.']],
    ['a.ts', 'function a() {\n  if (x) {\n    go()\n}\nfunction b() {\n}', ['2 { → “{” is never closed.']],
    ['a.ts', 'const a = `${b}`\nf([1, 2)', ['2 [ → “[” is never closed.']],
    ['a.ts', 'const a = \nconst b = "abc\nf()', ['2 "abc → This text is never closed with ".']],
    ['a.ts', 'const a =\n', ['1 = → Something is missing after “=”.']],
    ['a.py', 'def f(a)\n    return a\n', ['1 ) → This line needs a “:” at the end.']],
    ['a.py', 'if x:\nprint(1)\n', ['1 : → The code under this line needs to be indented.']],
    ['a.rs', '#![allow(x)]\nfn a() { let x = (1; }', ['2 ( → “(” is never closed.']],
    ['a.go', 'package a\nfunc b() {\n\tx := \n}', ['3 := → Something is missing after “:=”.']],
    ['A.java', 'class A {\n  void a() {\n    f(1;\n  }\n}', ['3 ( → “(” is never closed.']],
    ['a.c', 'int f(void) {\n  g(1;\n}', ['2 ( → “(” is never closed.']],
    ['a.php', '<?php\nfunction f() {\n  g(1;\n}', ['3 ( → “(” is never closed.']],
  ]
  assert.deepEqual(broken.map(([path, source]) => marks(path, source)), broken.map(([, , expected]) => expected))
})

test('Working code is never marked', () => {
  const fine = [
    ['a.go', 'package a\n\ntype T struct {\n\tA [4]byte /* a */\n\tB int\n}\n\nfunc f() {\n\tx = true // b\n\n\t// c\n\ty()\n\tfor range 3 {\n\t}\n}\n'],
    ['A.java', 'class A { Map<String, List<B>> c = Map.of(); }'],
    ['a.py', 'def f():\n    yield\n    return\n'],
    ['a.ts', 'const a = `${b} (`; const c = /[(]/; const d = "{" // (\n'],
    ['a.rs', '#![allow(x)]\n#[test]\nfn a() { let b = \'(\'; }\n'],
  ]
  for (const [path, source] of fine) assert.deepEqual(marks(path, source), [], source)
  // Syntax the parser doesn't know yet was there before the edit, so it isn't the edit's fault.
  const odd = 'import EventEmitter = require("events")\n'
  assert.notDeepEqual(marks('a.ts', odd), [])
  assert.deepEqual(marks('a.ts', odd + 'f()', app.unreadable(...read('a.ts', odd))), [])
})
