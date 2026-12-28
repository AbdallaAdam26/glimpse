import assert from 'node:assert/strict'
import { contextBudget } from './contextBudget.ts'

export async function rangeChecks(t, page, { mount, click, latest }) {
  let key = 500
  const read = () => page.evaluate(() => contexts.at(-1))
  const open = async (text, needle, level = 4, path = 'ranges.ts') => {
    await mount(text, path, ++key, false, level, true)
    await page.evaluate(needle => {
      const pos = view.state.doc.toString().indexOf(needle)
      if (pos < 0) throw Error(needle)
      select([[pos, pos]])
    }, needle)
    return read()
  }
  const slices = (text, block) => page.evaluate(({ text, ranges }) => ranges.map(range =>
    [range.kind, sliceSource(text, range)]), { text, ranges: block.sourceRanges })

  await t.test('normalized offsets preserve individual CRLF, CR, LF and Unicode boundaries', async () => {
    const units = ['🌿', '\r\n', 'x', '\r', 'e', '\u0301', '\n', '\r\n', '🎨']
    const text = units.join('')
    const positions = units.map((_, i) => units.slice(0, i).join('').replace(/\r\n/g, '\n').length)
    positions.push(text.replace(/\r\n/g, '\n').length)
    const parts = await page.evaluate(({ text, positions }) =>
      positions.slice(1).map((to, i) => sliceSource(text, { from: positions[i], to })), { text, positions })
    assert.deepEqual(parts, units)
    assert.deepEqual(await page.evaluate(() => [-1, 0.5, 4].map(from =>
      sliceSource('a\r\nb', { from, to: 4 }))), ['', '', ''])
  })

  await t.test('folded methods include exact declarations, full docs and referenced imports after clipped facts', async () => {
    const docs = '/** 🌿 ' + 'detail '.repeat(160) + '\r\n * End. */'
    const imported = 'import {\r  load as get,\n  save\r\n} from "package";'
    const helper = 'export const finish = (x: Item) => (\r\n  x.id\n);'
    const method = 'async read(id: ' + ' '.repeat(330) + 'Item) {\r\n' +
      '    noop();'.repeat(40) + '\r    const value = await get(id)\n' +
      '    save(value); save(value);\r\n    return finish(value)\n  }'
    const type = 'import type { Item } from "./model";'
    const source = [imported, type, 'import unused from "./unused"', helper,
      'class Store {', '  ' + docs, '  ' + method, '}'].join('\r\n')
    const block = await open(source, 'async read', 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.equal(block.partial, true)
    assert.equal(block.rangesPartial, false)
    assert.deepEqual(await slices(source, block), [
      ['block', method], ['documentation', docs], ['import', type], ['import', imported], ['definition', helper],
    ])
    await click('Source')
    assert.deepEqual((await read()).sourceRanges, block.sourceRanges)
  })

  await t.test('folded block budgets follow edits and undo without clipping or counting adjacent source', async () => {
    const template = 'export function read() {\r\n  const x = "🌿"\r  return x\n}'
    const active = template.replace('🌿', '🌿' + 'x'.repeat(8192 - Buffer.byteLength(template)))
    const source = 'const a = 1;\r\n' + active + 'const b = 2;'
    const initial = await open(source, 'read()', 2)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await slices(source, initial), [['block', active]])
    await click('Source')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('🌿')
      view.dispatch({ changes: [{ from: 0, insert: '\n' }, { from, insert: '終' }] })
    })
    await click('Summary')
    assert.equal(await page.evaluate(() => foldCount()), 1)
    const edited = await read()
    assert.equal(edited.line, 3)
    const entries = await slices(await latest(), edited)
    assert.deepEqual(entries, [['block', active.replace('🌿', '終🌿')]])
    assert.deepEqual(contextBudget(entries[0][1], 8), { bytes: 8195, limitBytes: 8192, overBytes: 3, allowed: false })
    await click('Source')
    await click('Undo')
    assert.deepEqual(await slices(await latest(), await read()), [['block', active]])
  })

  await t.test('clearing a line between CR and LF preserves both block boundaries after folding', async () => {
    const active = 'function read() {\r  run()\n  return "🌿"\r\n}'
    const source = active + 'const next = 1;'
    await open(source, 'read()')
    await page.evaluate(() => {
      const { from, to } = view.state.doc.line(2)
      view.dispatch({ changes: { from, to } })
    })
    await click('Summary')
    const text = await latest()
    assert.equal(text, source.replace('  run()\n', '\r\n'))
    const normalized = text.replace(/\r\n?/g, '\n')
    assert.equal(normalized, await page.evaluate(() => view.state.doc.toString()))
    assert.deepEqual(await slices(text, await read()), [['block', text.slice(0, text.indexOf('const next'))]])
    await click('Source')
    await click('Undo')
    assert.equal(await latest(), source)
  })

  await t.test('adjacent declarations and wrapped arrows never absorb neighboring source', async () => {
    const helper = 'export const helper = ((x: number) => x) satisfies F;'
    const active = 'export function run() { return helper(2) + helper(3) }'
    const source = '/* 🌿 */ ' + helper + active + 'function unrelated(){}'
    const block = await open(source, 'return helper')
    assert.deepEqual(await slices(source, block), [['block', active], ['definition', helper]])
    const multi = 'const a = () => 1, b = (() => a()) as T, c = () => 2;'
    assert.deepEqual(await slices(multi, await open(multi, 'b =')), [
      ['block', 'b = (() => a()) as T'], ['definition', 'const a = () => 1'],
    ])
    const wrapped = 'export default (\n  (x: number) => x\n) satisfies T;'
    const result = await open(wrapped, 'x: number')
    assert.equal(result.endLine, 3)
    assert.deepEqual(await slices(wrapped, result), [['block', wrapped]])
  })

  await t.test('shadowing, duplicate bindings, nested calls and overlapping definitions are excluded', async () => {
    const active = 'function run(load, helper) { load(); helper(); dup(); obj.api(); run(); outer(); const fn = () => api() }'
    const source = ['import load from "pkg"', 'function helper(){}', 'function dup(){}', 'function dup(){}',
      'function api(){}', 'function outer(){', active, '}'].join('\n')
    assert.deepEqual(await slices(source, await open(source, 'function run')), [['block', active]])
    const generic = 'import type { T } from "pkg"; function id<T>(x:T){return x}'
    assert.equal((await open(generic, 'function id')).sourceRanges.length, 1)
  })

  await t.test('typed arrow signatures include only real imports, excluding qualified members', async () => {
    const types = 'import type * as API from "./api";'
    const active = 'export const read: (id: API.User) => string = id => id.name;'
    const source = [types, 'import type { User } from "./other";', active].join('\n')
    assert.deepEqual(await slices(source, await open(source, 'id.name')), [['block', active], ['import', types]])
    const method = 'function read(id: API.User) { return id.name }'
    const next = source.replace(active, method)
    assert.deepEqual(await slices(next, await open(next, 'id.name')), [['block', method], ['import', types]])
  })

  await t.test('invalid syntax suppresses ranges until a new valid revision, including undo', async () => {
    const source = 'function run(){ return 42 }'
    const initial = await open(source, 'run')
    await page.evaluate(() => view.dispatch({ changes: { from: 16, insert: 'let = ; ' } }))
    const invalid = await read()
    assert.equal(invalid?.sourceRanges, undefined)
    await click('Undo')
    const restored = await read()
    assert.equal(restored.revision, initial.revision + 2)
    assert.deepEqual(await slices(await latest(), restored), [['block', source]])
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '// top\n' } }))
    const moved = await read()
    assert.equal(moved.sourceRanges[0].line, 2)
    assert.deepEqual(await slices(await latest(), moved), [['block', source], ['documentation', '// top']])
    assert.equal((await open(source + '\nfunction broken( {', 'run'))?.sourceRanges, undefined)
    assert.equal(await open(source, 'run', 4, 'notes.txt'), null)
  })

  await t.test('oversized supporting declarations are omitted whole and the primary stays complete', async () => {
    const names = Array.from({ length: 22 }, (_, index) => 'call' + index)
    const big = 'x'.repeat(70000)
    const active = 'function run(){ huge(); ' + names.join('(); ') + '(); return "' + big + '" }'
    const source = [active, 'function huge(){ return "' + big + '" }',
      ...names.map(name => 'function ' + name + '(){}')].join('\n')
    const block = await open(source, 'run')
    assert.equal(block.rangesPartial, true)
    assert.ok(block.sourceRanges.length <= 17)
    const entries = await slices(source, block)
    assert.deepEqual(entries[0], ['block', active])
    assert.ok(entries.slice(1).every(([, text]) => /^function call\d+\(\)\{\}$/.test(text)))
  })
}
