import assert from 'node:assert/strict'
import { promiseAllChecks } from './promiseAllChecks.mjs'

export async function insightChecks(t, page, mount) {
  let key = 500
  const current = () => page.evaluate(() => contexts.at(-1))
  const at = async line => {
    await page.evaluate(line => window.jump({ line, requestId: line }), line)
    return current()
  }
  const open = async (source, level = 4, path = 'insights.ts') => {
    await mount(source, path, ++key, false, level, true)
    return current()
  }
  const tradeoffs = block => block.insights?.filter(item => item.kind === 'tradeoff') ?? []

  await promiseAllChecks(t, page, { open, at, current })

  await t.test('guard and throw explanations use real lines across reading levels', async () => {
    const source = [
      'function read(id: string) {', '  if (!id) { return null }', '  return lookup(id)', '}',
      'function validate(id: string) {', '  if (!id) throw new TypeError("required")',
      '  return read(id)', '}', 'function fail() { throw new Error("bad") }',
    ].join('\r\n')
    const plain = await open(source)
    assert.deepEqual(plain.insights, [
      { kind: 'behavior', line: 2, text: 'Returns null when id is falsy.' },
      { kind: 'strength', line: 2, text: 'The early return skips the call to lookup.' },
    ])
    assert.deepEqual(plain.callers, [{ name: 'validate', line: 7, excerpt: 'return read(id)' }])
    for (const level of [2, 3, 1]) {
      const folded = await open(source, level)
      assert.deepEqual(folded.insights, plain.insights)
      assert.deepEqual(folded.callers, plain.callers)
    }
    assert.deepEqual((await at(5)).insights, [{ kind: 'behavior', line: 6, text: 'Throws a TypeError when id is falsy.' }])
    assert.deepEqual((await at(9)).insights, [{ kind: 'behavior', line: 9, text: 'Throws an Error.' }])
  })

  await t.test('JSON.parse requires an unshadowed global and the enclosing catch matters', async () => {
    const block = await open([
      'function parse(raw: string) {', '  return JSON.parse(raw)', '}',
      'function caught(raw) { try { return JSON.parse(raw) } catch { return null } }',
      'function local(JSON, raw) { return JSON.parse(raw) }',
      'function later(raw) { return JSON.parse(raw); var JSON = custom }',
      'function other(raw) { try { log() } catch { return JSON.parse(raw) } }',
      'function outer() { function nested(raw) { return JSON.parse(raw) } }',
      'function fake(raw) { return codec.JSON.parse(raw) }',
      'function text() { /* JSON.parse(raw) */ }',
      'function valid() { return JSON.parse("123") }',
    ].join('\n'))
    assert.deepEqual(block.insights, [
      { kind: 'behavior', line: 2, text: 'Parses raw as JSON.' },
      { kind: 'tradeoff', line: 2, text: 'Malformed input can make JSON.parse throw a SyntaxError.' },
    ])
    assert.deepEqual(tradeoffs(await at(4)), [
      { kind: 'tradeoff', line: 4, text: 'The null fallback is indistinguishable from a valid JSON null result.' },
    ])
    for (const line of [5, 6, 8, 9, 10, 11]) assert.deepEqual(tradeoffs(await at(line)), [], 'line ' + line)
    assert.equal(tradeoffs(await at(7))[0].line, 7)
    for (const before of ['import JSON from "other"', 'const JSON = codec', 'JSON.parse = custom', 'globalThis.JSON.parse = custom']) {
      await open(before + '\nfunction test(raw) { return JSON.parse(raw) }')
      assert.equal((await at(2)).insights, undefined, before)
    }
  })

  await t.test('guard after setup links to the conditional and avoids unsupported branch claims', async () => {
    const block = await open([
      'function decode(id) {', '  const raw = load(id)', '  if (!raw) return null', '  return JSON.parse(raw)', '}',
      'function dead(raw) { return 42; JSON.parse(raw) }',
      'function cases(x) { if (x) return 1; else return 2 }',
      'function conditional(x) { if (test(x)) return null; return x }',
      'function last(x) { if (!x) return null }',
    ].join('\n'))
    assert.deepEqual(block.insights.map(item => [item.kind, item.line]),
      [['behavior', 3], ['strength', 3], ['behavior', 4], ['tradeoff', 4]])
    assert.deepEqual((await at(6)).insights, [{ kind: 'behavior', line: 6, text: 'Returns 42.' }])
    assert.equal((await at(7)).insights, undefined)
    assert.equal((await at(8)).insights, undefined)
    assert.deepEqual((await at(9)).insights.map(item => item.kind), ['behavior'])
  })

  await t.test('only consecutive awaited calls receive a sequencing trade-off', async () => {
    const block = await open([
      'async function run() {', '  const a = await first()', '  return await second(a)', '}',
      'async function branches(x) { if(x) await a(); else await b() }',
      'async function nested() { await first(); async function other() { await second() } }',
      'async function started(a,b) { await a; await b }',
      'async function together(){ await Promise.all([first(), second()]) }',
      'async function condition(x) { await first(); if (x) await second() }',
    ].join('\n'), 2, 'async.js')
    const timing = tradeoffs(block)
    assert.equal(timing.length, 1)
    assert.equal(timing[0].line, 3)
    assert.match(timing[0].text, /second.*first/)
    assert.doesNotMatch(timing[0].text, /independent|parallel|should|must/i)
    assert.deepEqual(tradeoffs(await at(8)), [
      { kind: 'tradeoff', line: 8, text: 'If any input rejects, the combined promise rejects.' },
    ])
    for (const line of [5, 6, 7, 9]) assert.deepEqual(tradeoffs(await at(line)), [], 'line ' + line)
  })

  await t.test('callers resolve exact targets, nearest named owners and call-site lines only', async () => {
    const lines = [
      'const read = (id: string) => id, other = () => read("abc")',
      'function outer(){ function inner(){ read("x") } }',
      'function callback(){ xs.map(x => read(x)) }',
      'function param(read){ read("x") }',
      'function shadow(){ const { read } = api; read() }',
      'function member(){ api.read() }',
      'class C { load(){', '  read("x"); read("y")', '} }',
      'const Card = () => <div>{read("z")}</div>',
      'function usesOther(){ other() }',
      'function local(){ function read(){} read() }',
      'read("outside")',
    ]
    const block = await open(lines.join('\n'), 2, 'owners.tsx')
    assert.deepEqual(block.callers, [
      { name: 'other', line: 1, excerpt: lines[0] }, { name: 'inner', line: 2, excerpt: lines[1] },
      { name: 'load', line: 8, excerpt: lines[7].trim() }, { name: 'Card', line: 10, excerpt: lines[9] },
    ])
    for (const extra of ['function read() {}', 'read = replacement', 'import {read} from "./mod"', 'function broken( {']) {
      const ambiguous = await open('function read() {}\nfunction caller(){ read() }\n' + extra)
      assert.equal(ambiguous.callers, undefined, extra)
    }
  })

  await t.test('changed bindings invalidate callers and explanations, undo recomputes both', async () => {
    const original = await open('function read(raw) { return JSON.parse(raw) }\nfunction load() { read(text) }')
    await page.evaluate(() => {
      const from = view.state.doc.length
      view.dispatch({ changes: { from, insert: '\nconst JSON = other\nread = replacement' } })
    })
    const changed = await current()
    assert.equal(changed.revision, 1)
    assert.equal(changed.insights, undefined)
    assert.equal(changed.callers, undefined)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await current(), { ...original, revision: 2 })
    const large = await open('function small(){}\n' + Array.from({ length: 40 }, (_, i) => 'function fn' + i + '(){ small() }').join('\n'))
    assert.equal(large.callers.length, 12)
    assert.equal(large.partial, true)
    assert.equal(large.insights, undefined)
  })
}
