import assert from 'node:assert/strict'

export async function referenceNavigationChecks(t, page, { mount, key, selection }) {
  let id = 5500
  const open = (text, path, level = 4, locked = false) =>
    mount(text, path, ++id, false, level, false, false, undefined, undefined, locked)
  const set = (...ranges) => page.evaluate(ranges => {
    view.focus()
    select(ranges)
  }, ranges)
  const caret = pos => set([pos, pos])
  const folds = () => page.evaluate(() => foldCount())
  const history = action => page.evaluate(command => jump(undefined, false, command), { action, requestId: ++id })
  const check = async pos => {
    assert.deepEqual(await selection(), { ranges: [{ anchor: pos, head: pos }], main: 0 })
    assert.ok(await page.evaluate(() => view.hasFocus))
  }
  const stay = async () => {
    const before = await selection()
    for (const shortcut of ['F12', 'Shift+F12']) {
      await key(shortcut)
      assert.deepEqual(await selection(), before)
    }
  }

  await t.test('TS F12 and Shift+F12 preserve read-only, exact history and unrelated folds', async () => {
    const text = ['export function read<T>(x: T) { return x }', 'const first = () => read<number>(1)',
      'function other() { return read(2) }', 'read(3)'].join('\n')
    const declaration = text.indexOf('read')
    const first = text.indexOf('read<number>')
    const second = text.indexOf('read(2)')
    const last = text.indexOf('read(3)')
    await open(text, 'x.ts', 2, true)
    await caret(last + 2)
    assert.equal(await folds(), 3)
    await key('Alt+F12')
    assert.equal(await page.locator('.glimpse-definition-peek').count(), 1)
    await key('F12')
    await check(declaration)
    assert.equal(await page.locator('.glimpse-definition-peek').count(), 0)
    assert.equal(await folds(), 3)
    await key('Shift+F12')
    await check(first)
    assert.equal(await folds(), 2)
    await key('Shift+F12')
    await check(second)
    assert.equal(await folds(), 1)
    await key('Shift+F12')
    await check(last)
    await key('Shift+F12')
    await check(first)
    for (const pos of [last, second, first, declaration, last + 2]) {
      await history('back')
      await check(pos)
    }
    await history('forward')
    await check(declaration)
    assert.ok(await page.evaluate(() => view.state.readOnly))
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
  })

  await t.test('Python cycles recursive and same-line calls in source order, skipping shadows', async () => {
    const text = ['def café(x):', '    return café(x)', 'def other(café): return café(1)', 'café(2) + café(3)'].join('\n')
    await open(text, 'x.py', 2)
    const start = text.indexOf('café')
    await caret(start + 4)
    const count = await folds()
    assert.ok(count > 0)
    for (const call of ['café(x)\ndef', 'café(2)', 'café(3)', 'café(x)\ndef']) {
      await key('Shift+F12')
      await check(text.indexOf(call))
    }
    assert.equal(await folds(), count - 1)
    await key('F12')
    await check(start)
    await caret(text.indexOf('café(1)'))
    await stay()
  })

  await t.test('JS navigation invalidates stale groups on edit and undo without changing undo depth', async () => {
    const text = 'const run = () => 1\nrun()'
    await open(text, 'x.js')
    await caret(text.lastIndexOf('run') + 1)
    await key('F12')
    await check(6)
    await key('Shift+F12')
    await check(text.lastIndexOf('run'))
    await key('Shift+F12')
    await check(text.lastIndexOf('run'))
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\nrun = other' } }))
    await stay()
    assert.deepEqual(await page.evaluate(() => locations.at(-1)), { canBack: false, canForward: false })
    await key('ControlOrMeta+z')
    await caret(text.lastIndexOf('run'))
    await key('F12')
    await check(6)
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
  })

  await t.test('navigation excludes selections, active search, indirect calls, stubs and unsafe bindings', async () => {
    const text = 'function run() {}\nrun()\nobj.run()\n"run()"\n// run()\nfunction local(run) { run() }'
    await open(text, 'x.js')
    await set([21, 18])
    await stay()
    await set([10, 10], [19, 19])
    await stay()
    for (const pos of [text.indexOf('obj.') + 4, text.indexOf('"') + 1, text.indexOf('//') + 3, text.lastIndexOf('run')]) {
      await caret(pos)
      await stay()
    }
    await key('ControlOrMeta+f')
    await page.locator('.cm-search').waitFor()
    await caret(19)
    await stay()
    await key('Escape')
    assert.deepEqual(await page.evaluate(() => locations.at(-1)), { canBack: false, canForward: false })
    for (const [path, source] of [
      ['x.ts', 'function run() {}\nfunction run() {}\nrun()'],
      ['x.ts', 'function run() {}\nconst x = (\nrun()'],
      ['x.py', 'def run(): ...\nrun()'], ['x.pyi', 'def run(): pass\nrun()'],
      ['x.js', 'function run() {}\n' + 'run()\n'.repeat(129)],
    ]) {
      await open(source, path)
      await caret(source.lastIndexOf('run'))
      await stay()
    }
  })
}
