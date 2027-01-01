import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'browser',
  stdin: { resolveDir: join(import.meta.dirname, '../src'), loader: 'ts', contents: `
    export { Text } from '@codemirror/state'
    export { definitionAt } from './editor/definition'
    export { readingLanguage } from './editor/languages'` },
})
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

/** Follows the name after ▸ and says where it leads: to the name after ◂, or how else to find it. */
function follow(path, marked) {
  const clicked = marked.replace('◂', '').indexOf('▸')
  const expected = marked.replace('▸', '').indexOf('◂')
  const source = marked.replace(/[▸◂]/g, '')
  const reader = app.readingLanguage(path)
  const doc = app.Text.of(source.split('\n'))
  const found = app.definitionAt(doc, (reader.language ?? reader).parser.parse(source), clicked, path)
  if (!found) return null
  if (found.kind === 'here') return found.at === expected || 'line ' + doc.lineAt(found.at).number
  const { from, to, kind, ...rest } = found
  return Object.values(rest).filter(value => value !== undefined).join(' ')
}

const cases = {
  'a.ts': [
    ['function ◂one() {}\n▸one()', true],
    ['const ◂x = 1\nfunction f() { return ▸x }', true],
    ['const x = 1\nfunction f(◂x) { return ▸x }', true],
    ['const x = 1\n{ const ◂x = 2; ▸x }', true],
    ['class A { ◂save() {} go() { this.▸save() } }', true],
    ['class A { save() {} }\nclass B { ◂save() {} go() { this.▸save() } }', true],
    ['type ◂T = string\nlet a: ▸T', true],
    ['try {} catch (◂error) { log(▸error) }', true],
    ['const go = ◂user => ▸user.name', true],
    ['import { a as b } from "./x"\n▸b()', 'b ./x a'],
    ['import thing from "./x"\n▸thing()', 'thing ./x default'],
    ['import * as all from "./x"\nall.▸read()', 'read ./x read'],
    ['import { ▸a } from "./x"', 'a ./x a'],
    ['import { a } from "▸./x"', './x ./x '],
    ['other.▸save()', null], ['▸console.log()', null], ['const ▸x = 1', null], ['// ▸one', null],
  ],
  'a.tsx': [['function ◂Card() {}\nconst a = <▸Card/>', true], ['const a = <▸div/>', null]],
  'a.py': [
    ['def ◂one(): pass\n▸one()', true],
    ['total = 1\ndef f(◂total):\n  return ▸total', true],
    ['def f(a, b=1):\n  ◂x, y = a\n  return ▸x', true],
    ['def f(a):\n  for ◂row in a:\n    print(▸row)', true],
    ['x = [▸k for ◂k in y]', true],
    ['with a as ◂b:\n  ▸b.go()', true],
    ['class A:\n  def ◂save(self): pass\n  def go(self): self.▸save()', true],
    ['def ◂save(): pass\nclass A:\n  def save(self): pass\n  def go(self): ▸save()', true],
    ['from .store import read as r\n▸r()', 'r .store read'],
    ['from shop.store import read\n▸read()', 'read store.py'],
    ['import store\nstore.▸read()', 'read store.py'],
    ['▸print(1)', null], ['f(▸key=1)', null],
  ],
  'a.rs': [
    ['fn ◂one() {}\nfn two() { ▸one() }', true],
    ['fn f(z: u8) { let ◂z = z + 1; go(▸z) }', true],
    ['fn f(◂z: u8) { let z = ▸z + 1; }', true],
    ['struct ◂K;\nfn f(k: ▸K) {}', true],
    ['struct K;\nimpl K { fn ◂go(&self) {} fn run(&self) { self.▸go() } }', true],
    ['struct K;\nimpl K { fn ◂new() {} }\nfn f() { K::▸new() }', true],
    ['fn f() { String::▸new() }', 'new String'],
    ['use crate::store::read;\nfn f() { ▸read() }', 'read'],
    ['fn f(k: K) { k.▸go() }', null],
  ],
  'a.go': [
    ['package a\nfunc ◂one() {}\nfunc two() { ▸one() }', true],
    ['package a\nfunc f(◂x int) int { return ▸x }', true],
    ['package a\nfunc total() {}\nfunc f() { ◂total := total(); use(▸total) }', true],
    ['package a\nfunc ◂total() {}\nfunc f() { total := ▸total(); use(total) }', true],
    ['package a\ntype M struct{}\nfunc (m *M) ◂Send() {}\nfunc (m *M) Go() { m.▸Send() }', true],
    ['package a\nimport "shop/store"\nfunc f() { store.▸Read() }', 'Read store/'],
    ['package a\nfunc f() { ▸other() }', 'other'],
    ['package a\nfunc f(s S) { s.▸Send() }', null],
  ],
  'A.java': [
    ['class A { void ◂go() {} void run() { ▸go(); } }', true],
    ['class A { void ◂go() {} void run() { this.▸go(); } }', true],
    ['class A { int ◂x; int f() { return ▸x; } }', true],
    ['class A { void f(String ◂s) { use(▸s); } }', true],
    ['class A { void f() { Mailer.▸make(); } }', 'make Mailer'],
    ['class A { void f(▸Mailer m) {} }', 'Mailer'],
    ['class A { void f(B b) { b.▸go(); } }', null],
  ],
  'a.c': [
    ['int ◂one(void) { return 1; }\nint two(void) { return ▸one(); }', true],
    ['int f(const char *◂key) { return use(▸key); }', true],
    ['int f(void) { int ◂x = 1; return ▸x; }', true],
    ['int one(void);\nint f(void) { return ▸one(); }', 'one'],
    ['#define ◂LIMIT 4\nint f(void) { return ▸LIMIT; }', true],
    ['typedef struct { int a; } ◂item;\nvoid f(▸item *a) {}', true],
    ['#include "▸lib/shop.h"', 'lib/shop.h lib/shop.h'],
  ],
  'a.cpp': [['class K { void ◂go() {} void run() { this->▸go(); } };', true]],
  'a.php': [
    ['<?php function ◂one() {}\n▸one();', true],
    ['<?php function f(◂$key) { return ▸$key; }', true],
    ['<?php function f() { ◂$x = 1; return ▸$x; }', true],
    ['<?php function f($a) { foreach ($a as ◂$b) { go(▸$b); } }', true],
    ['<?php class A { function ◂go() {} function run() { $this->▸go(); } }', true],
    ['<?php class A { static function ◂go() {} function run() { self::▸go(); } }', true],
    ['<?php $a = new ▸Mailer();', 'Mailer'],
    ['<?php $b->▸go();', null],
  ],
}

for (const [path, rows] of Object.entries(cases)) {
  test('Names lead to their definitions in ' + path, () => {
    const wrong = rows.map(([source, expected]) => [source, follow(path, source), expected]).filter(([, got, expected]) => got !== expected)
    assert.deepEqual(wrong, [])
  })
}
