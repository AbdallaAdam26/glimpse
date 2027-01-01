import assert from 'node:assert/strict'
import { pythonImportChecks } from './pythonImportChecks.mjs'

export async function importChecks(t, page, mount) {
  await pythonImportChecks(t, page, mount)
  let key = 100
  const current = () => page.evaluate(() => contexts.at(-1)?.imports)
  const jump = line => page.evaluate(line => window.jump({ line, requestId: line }), line)
  async function open(lines, line = lines.length, path = 'reader.ts') {
    await mount(lines.join('\n'), path, ++key, false, 2, true)
    await jump(line)
    assert.ok(await page.evaluate(() => contexts.at(-1)?.name))
    return current()
  }
  const locate = (...args) => page.evaluate(args => window.findExport(...args), args)

  await t.test('import bindings survive long declarations, folded bodies and fact truncation', async () => {
    const rows = await open([
      'import View, {', '  /*' + 'x'.repeat(140) + '*/ read as get, label, ignored, type T',
      '} from "../ui/view.tsx"', 'import { default as other } from "./other"',
      'function render(): T {', '  ' + 'noop();'.repeat(40),
      '  get(); get(); other();', '  const data = {label}', '  return <View label={get()} />', '}',
    ], 5, 'reader.tsx')
    assert.equal(await page.evaluate(() => contexts.at(-1).partial), true)
    assert.deepEqual(rows, [
      { specifier: '../ui/view.tsx', imported: 'read', local: 'get', line: 1 },
      { specifier: './other', imported: 'default', local: 'other', line: 4 },
      { specifier: '../ui/view.tsx', imported: 'label', local: 'label', line: 1 },
      { specifier: '../ui/view.tsx', imported: 'default', local: 'View', line: 1 },
    ])
  })

  await t.test('large import lists report truncation without duplicate references', async () => {
    const names = Array.from({ length: 35 }, (_, i) => 'item' + i)
    const rows = await open(['import {' + names.join(',') + '} from "./items"',
      'function items(){ return [item0, ' + names.join(',') + '] }'])
    assert.deepEqual(rows.map(row => row.local), names.slice(0, 32))
    assert.equal(await page.evaluate(() => contexts.at(-1).partial), true)
  })

  await t.test('nested scopes and edits invalidate import evidence', async () => {
    const header = 'import {run as read} from "./io"'
    const row = { specifier: './io', imported: 'run', local: 'read', line: 1 }
    assert.deepEqual(await open([header, 'function outer(){', '  function inner(read){ return read() }',
      '  function use(){ return read() }', '  return read()', '}'], 2), [row])
    await jump(3)
    assert.equal(await current(), undefined)
    await jump(4)
    assert.deepEqual(await current(), [row])
    await page.evaluate(() => {
      for (const name of ['aa', 'bb']) {
        const from = view.state.doc.toString().indexOf('./') + 2
        view.dispatch({ changes: { from, to: from + 2, insert: name } })
      }
    })
    assert.deepEqual(await current(), [{ ...row, specifier: './bb' }])
    assert.equal(await open([header, 'function outer(){ return () => read() }']), undefined)
    assert.equal(await open([header, 'function f(){ const {read} = obj; return read() }']), undefined)
  })

  await t.test('unsupported, ambiguous and type-only imports are absent', async () => {
    for (const decl of [
      'import type {read} from "./io"', 'import {type f as read} from "./io"',
      'import * as read from "./io"', 'import read from "./io"; const read = x',
      'import read from "./io"; function bad( {}',
      ...['pkg', '/io', './io.json', './io?raw', './.env', './a/../io', './%2fio', './x\\\\io',
        './io#x', './io.d.ts', './node_modules/io'].map(path => 'import read from "' + path + '"'),
    ]) {
      assert.equal(await open([decl, 'function f(){ return read() }']), undefined, decl)
    }
    assert.equal(await open(['import read from "./io"', 'function f(){ const x: typeof read = obj.read; return import("./io") }']), undefined)
  })

  await t.test('direct exports use exact one-based declaration ranges', async () => {
    const source = ['// header', 'export async function run() {', '  return 1', '}',
      'export default function View() {', '  return <div />', '}', ''].join('\r\n')
    assert.deepEqual(await locate(source, 'src/view.tsx', 'run'), { line: 2, endLine: 4 })
    assert.deepEqual(await locate(source, 'src/view.tsx', 'default'), { line: 5, endLine: 7 })
    assert.equal(await locate(source, 'src/view.tsx', 'View'), null)
    assert.deepEqual(await locate('export const x = 1;\nexport {x as y}', 'm.js', 'x'), { line: 1, endLine: 1 })
    for (const [source, name] of [['export const x = () =>\n  1;', 'x'], ['export default () => {\n}', 'default'],
      ['export class X {\n}', 'X'], ['export default function () {\n}', 'default']]) {
      assert.deepEqual(await locate(source, 'file.js', name), { line: 1, endLine: 2 })
    }
  })

  await t.test('malformed, indirect, ambiguous and oversized exports return null', async () => {
    for (const source of ['export function x() {', 'export const x=1; export function x(){}',
      'const x=1; export {x}', 'export {x} from "./other"', 'export type x = string',
      'export const x=2; export {y as x}', 'export const x=2; export * as x from "./bad"',
      'export function x(){}; const {x}=y;', 'export const x=2; /*', 'export const x=1;' + ' '.repeat(256000)]) {
      assert.equal(await locate(source, 'file.ts', 'x'), null)
    }
    assert.equal(await locate('export default function x(){}; const x=1', 'file.js', 'default'), null)
    assert.equal(await locate('export default 1; export default 2;', 'file.js', 'default'), null)
    assert.equal(await locate('export const x=1', 'file.txt', 'x'), null)
  })
}
