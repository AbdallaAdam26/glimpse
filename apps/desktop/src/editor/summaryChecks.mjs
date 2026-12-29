import assert from 'node:assert/strict'
import { defaultSummaryChecks } from './defaultSummaryChecks.mjs'
import { singleGuardChecks } from './singleGuardChecks.mjs'
import { conditionalSummaryChecks } from './conditionalSummaryChecks.mjs'
import { tryCatchChecks } from './tryCatchChecks.mjs'
import { objectReturnChecks } from './objectReturnChecks.mjs'
import { methodChainChecks } from './methodChainChecks.mjs'
import { numericGuardChecks } from './numericGuardChecks.mjs'
import { multiGuardChecks } from './multiGuardChecks.mjs'

export async function summaryChecks(t, page, { mount, click, selection }) {
  let key = 1000
  let request = 0
  const current = () => page.evaluate(() => contexts.at(-1))
  const summary = async () => (await current())?.summary
  const open = (source, path = 'summary.ts', level = 4) => mount(source, path, ++key, false, level, true)
  const jump = line => page.evaluate(value => window.jump(value), { line, requestId: ++request })

  await defaultSummaryChecks(t, page, { open, current, click })
  await conditionalSummaryChecks(t, page, { open, summary, jump, click })
  await tryCatchChecks(t, page, { open, summary, current, click })
  await objectReturnChecks(t, page, { open, summary, jump, click })
  await methodChainChecks(t, page, { open, summary, jump, click })
  await multiGuardChecks(t, page, { open, current, jump, click })
  await numericGuardChecks(t, { open, summary })
  await singleGuardChecks(t, page, { open, current, jump, click })

  await t.test('summaries use the folded source and follow the cursor without changing selection or text', async () => {
    await open(['/** Always returns a valid session. */', 'function read(id: string) {',
      '  if (!id) { return null }', '  return lookup(id)', '}', '',
      'const scale = (x: number) => x * 2', '',
      'function fail() {', '  throw new TypeError("bad")', '}'].join('\r\n'), 'folded.ts', 2)
    assert.equal(await summary(), undefined)
    await jump(2)
    const before = await selection()
    const guard = { line: 3, text: 'Returns null when id is falsy and otherwise returns the result of lookup.' }
    assert.deepEqual(await summary(), guard)
    assert.equal(await page.evaluate(() => foldCount()), 4)
    await click('Preview')
    await click('Source')
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await summary(), guard)
    await jump(7)
    assert.deepEqual(await summary(), { line: 7, text: 'Returns x * 2.' })
    await jump(10)
    assert.deepEqual(await summary(), { line: 10, text: 'Throws a TypeError.' })
    await jump(6)
    assert.equal(await current(), null)
    assert.deepEqual(await page.evaluate(() => changes), [])
  })

  await t.test('summaries distinguish returned values, wrappers, guards, and awaited calls', async () => {
    const cases = [
      ['const get = item => item.name', 'Returns item.name.'],
      ['const ready = value => !value', 'Returns !value.'],
      ['const decode = x => JSON.parse(x)', 'Returns the result of JSON.parse.'],
      ['function send(x) { bus.emit(x) }', 'Calls bus.emit.'],
      ['function f() { /* return other() */ return true }', 'Returns true.'],
      ['function f(x) { if (x) throw err; else return 1 }', 'Throws err when x is truthy and otherwise returns 1.'],
      ['function f(x) { if (x < 0) return }', 'Returns without a value when x < 0.'],
      ['async function load() { await refresh() }', 'Awaits the result of refresh.'],
      ['async function load() { const x = await get(); return x }', 'Awaits and returns the result of get.'],
      ['const load = async () => await api.read()', 'Awaits and returns the result of api.read.'],
    ]
    await open(cases.map(([code]) => code).join('\n'), 'wrappers.js')
    for (const [index, [, text]] of cases.entries()) {
      await jump(index + 1)
      assert.deepEqual(await summary(), { text, line: index + 1 })
    }
    await open('function read(key) {\n const entry = cache.get(key)\n if (entry === undefined) return null\n return JSON.parse(entry)\n}')
    assert.deepEqual(await summary(), {
      text: 'Returns null when entry === undefined and otherwise returns the result of JSON.parse.', line: 3,
    })
    await open('class App {\n  name() { return this.title }\n}', 'app.tsx')
    await jump(2)
    assert.deepEqual(await summary(), { line: 2, text: 'Returns this.title.' })
  })

  await t.test('unsupported, nested, malformed, partial and excessive inputs have no summary', async () => {
    for (const source of [
      'function f() { /* throw new Error() */ }',
      'function f(x) { if (x) save(); return 1 }',
      'function f(x) { try { return read() } catch { log(); return 0 } }',
      'function f() { return xs.map(x => secret(x)) }',
      'function f() { return left /* always approved */ + right }',
      'function f() { return read?.() }',
      'function f() { return\n read() }',
      'function f() { throw\nerr }',
      'function* f() { return 1 }',
      'function f() { return 1 }\nfunction broken(',
      'function f() { return ' + 'x'.repeat(180) + ' }',
      'function f() { ' + ' '.repeat(4096) + 'return 1 }',
      'function f() { return call(' + 'x(),'.repeat(40) + ') }',
    ]) {
      await open(source)
      assert.equal(await summary(), undefined, source.slice(0, 80))
    }
    assert.equal((await current()).partial, true)
    await open('function outer(){\n function inner(){ return hidden() }\n}')
    assert.equal(await summary(), undefined)
    await jump(2)
    assert.deepEqual(await summary(), { line: 2, text: 'Returns the result of hidden.' })
    await jump(3)
    assert.equal(await summary(), undefined)
  })

  await t.test('returning focus with the browser selection outside the editor keeps the source caret', async () => {
    await open('function read(){ return 42 }')
    await page.evaluate(() => {
      view.focus()
      select([[24, 24]])
      document.querySelector('.glimpse-tools button').focus()
      view.contentDOM.focus()
      document.getSelection().collapse(document.body, 0)
    })
    assert.equal(await page.evaluate(() => view.contentDOM.contains(document.getSelection().anchorNode)), true)
    await page.keyboard.insertText('1')
    assert.equal(await page.evaluate(() => changes.at(-1)), 'function read(){ return 142 }')
    assert.equal((await summary()).text, 'Returns 142.')
  })

  await t.test('summaries clear on edits, refresh through history, and abandon pending parses', async () => {
    await open('function f(){ return first() }')
    const replace = text => page.evaluate(insert => view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 },
    }), text)
    assert.equal((await summary()).text, 'Returns the result of first.')
    await replace('function f(){ return broken(')
    assert.equal(await summary(), undefined)
    await click('Undo')
    assert.equal((await summary()).text, 'Returns the result of first.')
    await click('Redo')
    assert.equal(await summary(), undefined)
    await replace('function f(){ return stale() }\n' + 'void 0;\n'.repeat(16000))
    await replace('function f(){\n return latest()\n}')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.deepEqual(await summary(), { line: 2, text: 'Returns the result of latest.' })
    assert.equal((await current()).revision, 5)
    await open('function f(){ return latest() }', 'plain.txt')
    assert.equal(await current(), null)
  })
}
