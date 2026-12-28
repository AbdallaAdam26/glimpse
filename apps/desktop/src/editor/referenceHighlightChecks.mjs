import assert from 'node:assert/strict'

export async function referenceHighlightChecks(t, page, { mount, key, click, selection }) {
  let id = 4200
  const marks = page.locator('.glimpse-reference-highlight')
  const lines = () => marks.evaluateAll(nodes => nodes.map(node => view.state.doc.lineAt(view.posAtDOM(node)).number))
  const open = (text, path = 'file.ts', level = 4, locked = false) =>
    mount(text, path, ++id, false, level, false, false, undefined, undefined, locked)
  const choose = (line, token, backwards = false) => page.evaluate(({ line, token, backwards }) => {
    const row = view.state.doc.line(line)
    const index = row.text.indexOf(token)
    if (index < 0) throw Error(token)
    const from = row.from + index
    const range = [from, from + token.length]
    select([backwards ? range.reverse() : range])
  }, { line, token, backwards })

  await t.test('whole identifier keyboard selections highlight only verified local sites in the main reader', async () => {
    const text = ['export function read<T>(x: T) { return x }', 'read(1)', 'const use = () => read<string>("x")',
      '// read()', 'const s = "read()"', 'function other(read) { read() }', 'obj.read()', 'const alias = read',
      'const longer = reader()', 'read.call(obj)', 'new read()', 'enum Kind { read, value = read() }'].join('\r\n')
    await open(text)
    await page.evaluate(() => { view.focus(); select([[view.state.doc.line(2).from, view.state.doc.line(2).from]]) })
    assert.equal(await marks.count(), 0)
    for (let i = 0; i < 3; i++) await key('Shift+ArrowRight')
    assert.equal(await marks.count(), 0)
    await key('Shift+ArrowRight')
    assert.deepEqual(await lines(), [1, 3])
    assert.deepEqual(await marks.allTextContents(), ['read', 'read'])
    assert.equal(await page.evaluate(() => getSelection().toString()), 'read')
    const tint = () => marks.first().evaluate(el => getComputedStyle(el).backgroundColor)
    const color = await tint()
    assert.notEqual(color, 'rgba(0, 0, 0, 0)')
    await page.locator('.glimpse-editor').evaluate(el => el.style.setProperty('--accent', '#008800'))
    assert.notEqual(await tint(), color)
    await key('ArrowRight')
    assert.equal(await marks.count(), 0)
    await choose(1, 'read', true)
    assert.deepEqual(await lines(), [2, 3])
    const before = await selection()
    await page.evaluate(() => lock(true))
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await lines(), [2, 3])
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
    for (const n of [4, 5, 6, 7, 8, 9, 10, 11]) {
      await choose(n, 'read')
      assert.equal(await marks.count(), 0, 'line ' + n)
    }
  })

  await t.test('reference marks stay out of search selections and the independent reference pane', async () => {
    const text = 'function run() {}\nrun()'
    await open(text, 'reader.ts')
    await page.evaluate(text => {
      const target = { line: 2, column: 1, query: 'run', requestId: 1 }
      jump(undefined, false, undefined, undefined, target, { path: 'other.ts', text, target })
    }, text)
    assert.equal(await marks.count(), 0)
    await choose(1, 'run')
    assert.deepEqual(await lines(), [2])
    assert.equal(await page.locator('.glimpse-reference .glimpse-reference-highlight').count(), 0)
  })

  await t.test('Python identifiers use Unicode positions, exact calls and scope-aware exclusions', async () => {
    const text = ['def café(x): return café(x)', 'café(1)', 'def read(): return café(2)',
      'def local(café): return café(3)', 'def obj(): return lib.café()', 'other = café', 's = "café()"',
      'def changed():\n    café = f\n    return café()', '# café()', 'def outer(café):\n    def inner(): return café()'].join('\n')
    await open(text, 'file.py', 4, true)
    await choose(1, 'café')
    assert.deepEqual(await lines(), [1, 2, 3])
    await choose(3, 'café', true)
    assert.deepEqual(await lines(), [1, 1, 2])
    for (const n of [4, 5, 6, 7, 9, 10, 11, 13]) {
      await choose(n, 'café')
      assert.equal(await marks.count(), 0, 'line ' + n)
    }
    assert.equal(await page.evaluate(() => view.state.readOnly), true)
  })

  await t.test('reference highlights preserve folds and clear on multiple selections, Find, edit and undo', async () => {
    const text = 'const run = () => 1\nfunction other() {\n  return run()\n}\nrun()'
    await open(text, 'file.js', 2)
    const folds = () => page.evaluate(() => foldCount())
    const count = await folds()
    assert.ok(count > 0)
    await choose(1, 'run')
    assert.deepEqual(await lines(), [5])
    assert.equal(await folds(), count)
    await page.evaluate(() => select([[6, 9], [0, 1]]))
    assert.equal(await marks.count(), 0)
    await choose(1, 'run')
    await click('Find')
    assert.equal(await marks.count(), 0)
    await key('Escape')
    await choose(5, 'run')
    assert.deepEqual(await lines(), [1])
    const before = await selection()
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\n// change' } }))
    assert.deepEqual(await selection(), before)
    assert.equal(await marks.count(), 0)
    await click('Undo')
    assert.equal(await marks.count(), 0)
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
    await choose(1, 'run')
    assert.deepEqual(await lines(), [5])
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\nrun = other' } }))
    await choose(5, 'run')
    assert.equal(await marks.count(), 0)
  })

  await t.test('invalid, ambiguous, dynamic and stub sources never produce reference marks', async () => {
    const js = 'function run() {}\nrun()'
    const py = 'def run(): return 1\nrun()'
    for (const [path, text] of [
      ['x.d.ts', js], ['x.d.mts', js], ['x.pyi', py], ['x.txt', js], ['x.ts', js + '\nfunction run() {}'],
      ['x.js', js + '\nrun = other'], ['x.js', js + '\neval(source)'], ['x.jsx', js + '\nconst b = ('],
      ['x.ts', 'import { run } from "./other"\nrun()'], ['x.py', py + '\ndef run(): pass'],
      ['x.py', py + '\nfrom lib import *'], ['x.py', py + '\nrun = other'], ['x.py', py + '\nbroken = ('],
      ['x.py', '@trace\ndef run(): return 1\nrun()'], ['x.py', 'def run(): ...\nrun()'],
    ]) {
      await open(text, path)
      await choose(text.startsWith('@') ? 2 : 1, 'run')
      assert.equal(await marks.count(), 0, text)
    }
  })

  await t.test('reference scan and output limits fail closed for large inputs', async () => {
    for (const [path, prefix] of [['x.ts', 'function run(){}\n'], ['x.py', 'def run(): pass\n']]) {
      await open(prefix + 'run()\n'.repeat(128), path)
      await choose(1, 'run')
      assert.ok(await marks.count() > 0)
      await open(prefix + 'run()\n'.repeat(129), path)
      await choose(1, 'run')
      assert.equal(await marks.count(), 0)
      await open(prefix + 'run()\n' + (path.endsWith('py') ? '#' : '//') + 'x'.repeat(128000), path)
      await choose(1, 'run')
      assert.equal(await marks.count(), 0)
    }
  })
}
