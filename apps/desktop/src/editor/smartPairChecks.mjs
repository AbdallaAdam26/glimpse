import assert from 'node:assert/strict'

export async function smartPairChecks(t, page, { mount, key, sample, click, selection }) {
  let id = 9300
  const open = async (path, text = '', level = 4) => {
    await mount(text, path, ++id, false, level, false, false, undefined, undefined, false, undefined, undefined, false, false, true)
    await page.evaluate(() => view.focus())
  }
  const toggle = enabled => page.evaluate(enabled => setPairs(enabled), enabled)
  const type = text => page.keyboard.type(text)
  const state = () => page.evaluate(() => [sourceState()[0], view.state.selection.ranges.map(r => [r.anchor, r.head])])
  const text = () => page.evaluate(() => sourceState()[0])

  await t.test('smart pairs are opt-in, toggle without remounting and drop old overtype markers', async () => {
    await mount('', 'default.js', ++id, false, 4)
    await page.evaluate(() => { window.pairView = view; view.focus() })
    await type('(')
    assert.equal(await text(), '(')
    await key('Backspace')
    await toggle(true)
    await type('(')
    assert.deepEqual(await state(), ['()', [[1, 1]]])
    await toggle(false)
    await toggle(true)
    await type(')')
    assert.equal(await text(), '())')
    await toggle(false)
    await key('Backspace')
    await key('Backspace')
    assert.equal(await text(), ')')
    assert.ok(await page.evaluate(() => pairView.dom.isConnected && pairView.hasFocus))
  })

  await t.test('leaving the pair line or disabling smart pairs restores ordinary typing', async () => {
    await open('a.js', '\nnext')
    await type('(')
    await key('ArrowDown')
    await key('ArrowUp')
    assert.deepEqual(await state(), ['()\nnext', [[1, 1]]])
    await type(')')
    assert.equal(await text(), '())\nnext')
    await open('a.js')
    await type('[')
    await toggle(false)
    await key('Backspace')
    assert.equal(await text(), ']')
    await key('ArrowRight')
    await type('{')
    assert.equal(await text(), ']{')
  })

  await t.test('typed language pairs overtype their closer, delete together and undo without completions', async () => {
    for (const [path, pair] of [
      ['a.JsX', '``'], ['a.tsx', '{}'], ['a.mts', '[]'], ['a.PY', "''"], ['a.pyi', '()'], ['a.Rs', '""'],
    ]) {
      await open(path)
      await type(pair[0])
      assert.deepEqual(await state(), [pair, [[1, 1]]], path)
      await key('Backspace')
      assert.equal(await text(), '', path)
      await type(pair)
      assert.deepEqual(await state(), [pair, [[2, 2]]], path)
      assert.equal(await page.locator('.cm-tooltip-autocomplete').count(), 0)
    }
    await open('edit.ts')
    await type('[')
    await toggle(false)
    await key('ControlOrMeta+z')
    assert.equal(await text(), '')
    await toggle(true)
    await key('ControlOrMeta+Shift+z')
    assert.equal(await text(), '[]')
    await open('plain.txt')
    await type('(')
    assert.equal(await text(), '(')
  })

  await t.test('Rust lifetimes and labels keep literal apostrophes while brackets still pair', async () => {
    await open('main.RS')
    const source = "fn read<'a>(x: &'a str) -> &'a str "
    await type(source)
    assert.equal(await text(), source)
    await type('{')
    assert.equal(await text(), source + '{}')
    await open('main.rs')
    await type("'outer: loop ")
    assert.equal(await text(), "'outer: loop ")
  })

  await t.test('smart pairs wrap reverse selections, preserve multicursors and release selected text', async () => {
    await open('a.ts', 'one\r\ntwo')
    await page.evaluate(() => select([[3, 0], [4, 7]]))
    await type('(')
    assert.deepEqual(await state(), ['(one)\r\n(two)', [[4, 1], [7, 10]]])
    const before = await selection()
    await toggle(false)
    assert.deepEqual(await selection(), before)
    await toggle(true)
    await page.evaluate(() => select([[4, 4], [10, 10]]))
    await type('[')
    assert.deepEqual(await state(), ['(one[])\r\n(two[])', [[5, 5], [13, 13]]])
    await key('Backspace')
    assert.equal(await text(), '(one)\r\n(two)')
  })

  await t.test('smart pairs ignore Find and read-only input', async () => {
    await open('a.py')
    await key('ControlOrMeta+f')
    const find = page.locator('.cm-search [name=search]')
    await find.pressSequentially('(')
    assert.equal(await find.inputValue(), '(')
    await key('Escape')
    await type('(')
    await page.evaluate(() => lock(true))
    await key('Backspace')
    await type('[')
    assert.deepEqual(await state(), ['()', [[1, 1]]])
    await page.evaluate(() => lock(false))
    await key('Backspace')
    assert.equal(await text(), '')
  })

  await t.test('smart pairs leave composing input untouched', { skip: process.env.ENGINE === 'webkit' }, async () => {
    await open('input.ts')
    const session = await page.context().newCDPSession(page)
    try {
      await session.send('Input.imeSetComposition', { text: '(', selectionStart: 1, selectionEnd: 1 })
      assert.ok(await page.evaluate(() => view.compositionStarted))
      assert.equal(await text(), '(')
      await session.send('Input.insertText', { text: '(' })
    } finally {
      await session.detach()
    }
    assert.equal(await text(), '(')
  })

  await t.test('wrapping a folded selection reveals it first and requires a second keystroke', async () => {
    await open('a.ts', sample, 2)
    await key('ControlOrMeta+a')
    const before = await selection()
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await type('(')
    assert.equal(await text(), sample)
    assert.equal(await page.evaluate(() => foldCount()), 0)
    assert.deepEqual(await selection(), before)
    await type('(')
    assert.equal(await text(), '(' + sample + ')')
    await click('Undo')
    assert.equal(await text(), sample)
  })
}
