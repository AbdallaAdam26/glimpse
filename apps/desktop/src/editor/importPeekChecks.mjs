import assert from 'node:assert/strict'
import { importNavigationChecks } from './importNavigationChecks.mjs'

export async function importPeekChecks(t, page, { mount, key, selection }) {
  let id = 19600
  const tip = page.locator('.glimpse-definition-peek[role=tooltip]')
  const peek = () => key('Alt+F12')
  const prefix = "import { read as load } from './lib'\n"
  const py = 'from .lib import read as load\n'
  const rs = 'mod lib;\nuse self::lib::load;\n'
  const text = prefix + 'function start() { return load() }'
  const result = { relativePath: 'src/lib.ts', line: 7, source: 'function read() {\r\n  return "<i>"', truncated: true }

  async function open(source = text, path = 'main.ts', locked = false) {
    await mount(source, path, ++id, false, 4, false, false, undefined, undefined, locked)
    await page.evaluate(() => {
      window.lookups = []
      window.opens = []
      withOpen(async (item, signal) => {
        await new Promise(resolve => lookups.push({ item, signal, resolve }))
        if (!signal.aborted) opens.push(item)
      })
      withPeek((item, signal) => new Promise(resolve => lookups.push({ item, signal, resolve })))
      const pos = view.state.doc.toString().lastIndexOf('load') + 1
      view.focus()
      select([[pos, pos]])
    })
  }

  const complete = (value = result, index = -1) => page.evaluate(([value, index]) =>
    lookups.at(index).resolve(value), [value, index])
  const items = () => page.evaluate(() => lookups.map(entry => entry.item))

  await t.test('Alt+F12 requests exact imported direct calls only on demand without Context or writes', async () => {
    for (const [source, path, specifier, imported, line] of [
      [text, 'start.ts', './lib', 'read', 1],
      ["import load from '../lib'\nconst start = () => load()", 'start.jsx', '../lib', 'default', 1],
      [py + 'def start(): return load()', 'src/main.py', '.lib', 'read', 1],
      [rs + 'fn start() { load(); }', 'src/main.rs', 'self::lib', 'load', 2],
    ]) {
      await open(source, path, true)
      const before = await selection()
      assert.deepEqual(await items(), [])
      await peek()
      assert.deepEqual(await items(), [{ specifier, imported, local: 'load', line }], path)
      await complete()
      assert.equal(await tip.locator('div').textContent(), 'src/lib.ts · Line 7 · Truncated')
      assert.equal(await tip.locator('pre').textContent(), result.source)
      assert.equal(await tip.locator('i').count(), 0)
      await key('Escape')
      await key('Shift+F12')
      assert.equal((await items()).length, 1)
      await key('F12')
      await complete(null)
      assert.deepEqual(await page.evaluate(() => opens), [{ specifier, imported, local: 'load', line }])
      assert.equal(await tip.count(), 0)
      assert.deepEqual(await selection(), before)
      assert.deepEqual(await page.evaluate(() => [sourceState(), changes, view.hasFocus]), [[source, 0, 0], [], true])
    }
  })

  await t.test('import peek excludes ambiguous bindings, nested calls, members, shadows and non-call reads', async () => {
    for (const [source, path] of [
      ...['function f(load) { load() }', 'function f() { return load }', 'function f() { load(); obj.load() }',
        'function f() { return outer(load()) }', 'function f() { function inner() { load() } }',
        'function f() { return "load()" }', 'function f() { load?.() }', 'function f() { load() }\nconst bad = (',
        "import { load } from './second'\nfunction f() { load() }"].map(body => [prefix + body, 'a.ts']),
      [text.replace('import ', 'import type '), 'a.ts'], [text.replace('./lib', 'package'), 'a.js'],
      [py + 'def f(load): return load()', 'a.py'], [py + 'def f(): return obj.load()', 'a.py'],
      [py + 'def f(): return load()', 'a.pyi'], [py + 'def f():\n  def inner(): return load()', 'a.py'],
      [rs + 'fn f() { let load = x; load(); }', 'main.rs'], [rs + 'fn f() { load(); let f = || load(); }', 'main.rs'],
      [rs + 'fn f() { load(); }', 'other.rs'], [text + ' '.repeat(128000), 'a.ts'],
    ]) {
      await open(source, path)
      await peek()
      await key('F12')
      assert.deepEqual(await items(), [], source.slice(0, 120))
    }
    await open()
    await key('Shift+ArrowRight')
    await peek()
    await key('F12')
    assert.deepEqual(await items(), [])
    await open()
    await page.evaluate(() => select([[0, 0], [view.state.selection.main.head, view.state.selection.main.head]]))
    await peek()
    await key('F12')
    assert.deepEqual(await items(), [])
    await open('function load() {}\nfunction f() { load() }')
    await peek()
    assert.equal(await tip.locator('pre').textContent(), 'function load() {}')
    await key('F12')
    assert.equal(await page.evaluate(() => view.state.selection.main.head), 'function '.length)
    await key('Shift+F12')
    assert.equal(await page.evaluate(() => view.state.selection.main.head), 'function load() {}\nfunction f() { '.length)
    assert.deepEqual(await items(), [])
  })

  await t.test('a scroll queued before Alt+F12 keeps the lookup, a later pan aborts it', async () => {
    await open(text + '\n' + 'x'.repeat(400))
    async function pan(left, activate) {
      await page.evaluate(([left, activate]) => {
        view.scrollDOM.addEventListener('scroll', () => { window.panLeft = view.scrollDOM.scrollLeft }, { once: true })
        view.scrollDOM.scrollLeft = left
        if (activate) view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'F12', altKey: true, bubbles: true, cancelable: true,
        }))
      }, [left, activate])
      await page.waitForFunction(left => window.panLeft === left, left)
    }
    await pan(5, true)
    assert.equal(await page.evaluate(() => lookups[0].signal.aborted), false)
    await pan(12, false)
    assert.equal(await page.evaluate(() => lookups[0].signal.aborted), true)
    await complete()
    assert.equal(await tip.count(), 0)
  })

  await t.test('import peek aborts stale requests and ignores late responses, including after unmount', async () => {
    for (const cancel of [
      () => key('Escape'), () => key('ArrowLeft'), () => page.keyboard.type('x'),
      () => page.evaluate(() => view.contentDOM.blur()),
      () => page.evaluate(() => view.scrollDOM.dispatchEvent(new Event('scroll'))),
      () => page.evaluate(() => withPeek(async () => null)),
      () => mount('new file', 'new.txt', ++id),
    ]) {
      await open()
      await peek()
      await cancel()
      assert.ok(await page.evaluate(() => lookups[0].signal.aborted), String(cancel))
      await complete()
      assert.equal(await tip.count(), 0)
    }
    await open()
    await peek()
    await peek()
    assert.deepEqual(await page.evaluate(() => lookups.map(e => e.signal.aborted)), [true, false])
    await complete()
    await complete({ ...result, source: 'stale' }, 0)
    assert.equal(await tip.locator('pre').textContent(), result.source)
    await peek()
    await complete(null)
    assert.equal(await tip.count(), 0)
  })

  await importNavigationChecks(t, page, { mount, key, open, complete, result })
}
