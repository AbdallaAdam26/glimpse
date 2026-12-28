import assert from 'node:assert/strict'

export async function importNavigationChecks(t, page, { mount, key, open, complete, result }) {
  const tip = page.locator('.glimpse-definition-peek')
  const signals = () => page.evaluate(() => lookups.map(entry => entry.signal.aborted))

  await t.test('F12 opens from dirty source without changing caret, folds, history or focus', async () => {
    const text = [
      "import { load } from './lib'", 'function other() {', '  return 0', '}',
      'function start() {', '  return load()', '}',
    ].join('\r\n')
    await mount(text, 'dirty.ts', 19800, false, 2)
    const snapshot = () => page.evaluate(() => ({
      source: sourceState(), changes, folds: foldCount(), selection: view.state.selection.toJSON(),
      focus: view.hasFocus, locations,
    }))
    await page.evaluate(() => {
      window.calls = []
      withOpen(async (item, signal) => calls.push([item, signal.aborted]))
      view.focus()
      const pos = view.state.doc.line(6).from + 10
      select([[pos, pos]])
      view.dispatch({ changes: { from: view.state.doc.length, insert: ' ' } })
    })
    const before = await snapshot()
    assert.deepEqual(before.source, [text + ' ', 1, 0])
    assert.equal(before.folds, 1)
    await key('F12')
    assert.deepEqual(await page.evaluate(() => calls), [[{ specifier: './lib', local: 'load', imported: 'load', line: 1 }, false]])
    assert.deepEqual(await snapshot(), before)
    assert.equal(await tip.count(), 0)
    await key('ControlOrMeta+z')
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
  })

  await t.test('pending F12 is invalidated before a stale reference can open', async () => {
    for (const cancel of [
      () => key('Escape'), () => key('ArrowRight'), () => key('Shift+ArrowLeft'), () => page.keyboard.type('x'),
      () => page.evaluate(() => view.contentDOM.blur()), () => page.evaluate(() => withOpen(async () => {})),
      () => mount('new file', 'next.txt', 19801),
    ]) {
      await open()
      await key('F12')
      assert.deepEqual(await signals(), [false])
      await cancel()
      assert.deepEqual(await signals(), [true], String(cancel))
      await complete(null)
      assert.deepEqual(await page.evaluate(() => opens), [])
    }
  })

  await t.test('F12 and Alt+F12 supersede each other and only the last request wins', async () => {
    await open()
    for (const shortcut of ['Alt+F12', 'F12', 'F12', 'Alt+F12']) await key(shortcut)
    assert.deepEqual(await signals(), [true, true, true, false])
    await complete()
    await complete(null, 1)
    await complete(null, 2)
    await complete({ ...result, source: 'old' }, 0)
    assert.equal(await tip.locator('pre').textContent(), result.source)
    assert.deepEqual(await page.evaluate(() => opens), [])
    await key('F12')
    assert.equal(await tip.count(), 0)
    await complete(null)
    assert.equal(await page.evaluate(() => opens.length), 1)
  })
}
