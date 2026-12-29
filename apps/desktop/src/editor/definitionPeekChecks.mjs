import assert from 'node:assert/strict'

export async function definitionPeekChecks(t, page, { mount, key, selection }) {
  let id = 5000
  const tip = page.locator('.cm-tooltip.glimpse-definition-peek')
  const open = (text, path = 'file.ts', level = 4, locked = false) =>
    mount(text, path, ++id, false, level, false, false, undefined, undefined, locked)
  const caret = (line, column = 1) => page.evaluate(([line, column]) => {
    view.focus()
    const pos = view.state.doc.line(line).from + column
    select([[pos, pos]])
  }, [line, column])
  const peek = () => key('Alt+F12')
  const source = () => tip.locator('pre').textContent()
  const closed = async () => assert.equal(await tip.count(), 0)

  await t.test('Alt+F12 reads exact folded TS source in read-only mode and Escape preserves the caret', async () => {
    const definition = 'export function read<T>(x: T) {\r\n  const html = "<i>"\n  return x\r\n}'
    const text = '\n' + definition + '\nread<string>("x")'
    await open(text, 'example.ts', 2, true)
    await caret(6)
    const before = await selection()
    const folds = await page.evaluate(() => foldCount())
    assert.ok(folds > 0)
    await closed()
    await peek()
    assert.equal(await source(), definition)
    assert.equal(await tip.getAttribute('role'), 'tooltip')
    assert.equal(await tip.locator('div').textContent(), 'Definition · Line 2')
    assert.equal(await tip.locator('i').count(), 0)
    assert.ok(await page.evaluate(() => view.hasFocus && view.state.readOnly))
    await key('Escape')
    await closed()
    assert.deepEqual(await selection(), before)
    assert.equal(await page.evaluate(() => foldCount()), folds)
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
  })

  await t.test('JS peek follows edits and undo and closes on selection, scroll and Find', async () => {
    const text = 'const run = () => 1; const extra = 2\nrun()\n' + '\n'.repeat(100)
    await open(text, 'example.js')
    await page.locator('.glimpse-buffer').evaluate(el => { el.style.height = '180px' })
    await caret(2, 0)
    await peek()
    assert.equal(await source(), 'const run = () => 1;')
    await key('ArrowRight')
    await closed()
    await peek()
    await page.evaluate(() => view.dispatch({ changes: { from: 18, to: 19, insert: '9' } }))
    await closed()
    await peek()
    assert.equal(await source(), 'const run = () => 9;')
    await key('ControlOrMeta+z')
    await closed()
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
    await caret(2, 3)
    await peek()
    assert.equal(await source(), 'const run = () => 1;')
    await page.evaluate(() => { view.scrollDOM.scrollTop = 10 })
    await tip.waitFor({ state: 'detached' })
    await peek()
    assert.equal(await source(), 'const run = () => 1;')
    await key('ControlOrMeta+f')
    await closed()
    await page.locator('.cm-search input[name=search]').waitFor()
    await peek()
    await closed()
    await key('Escape')
  })

  await t.test('Python peek uses the direct call only, excluding shadows and stubs', async () => {
    const definition = 'async def café(x):\n    return x'
    await open([definition, 'café(1)', 'def local(café): return café(2)', 'obj.café()', '# café()', '"café()"'].join('\n'), 'a.py')
    await caret(3)
    await peek()
    assert.equal(await source(), definition)
    for (const [line, column] of [[1, 12], [4, 26], [5, 5], [6, 3], [7, 2]]) {
      await caret(line, column)
      await peek()
      await closed()
    }
    for (const [path, text] of [
      ['x.py', 'def run(): ...\nrun()'], ['x.pyi', 'def run(): pass\nrun()'],
      ['x.js', 'function run() {}\nrun()\nrun = other'], ['x.ts', 'function run() {}\nrun()\nfunction run() {}'],
      ['x.ts', 'function run() {}\nrun()\nconst bad = ('], ['x.js', 'function run() {}\nobj.run()'],
      ['x.js', 'function run() {}\nrun()\n' + ' '.repeat(128000)],
    ]) {
      await open(text, path)
      await caret(2, text.includes('obj.') ? 5 : 1)
      await peek()
      await closed()
    }
  })

  await t.test('only an explicit shortcut at a single call caret shows the bounded declaration', async () => {
    const lines = ['function go() {', ...Array.from({ length: 10 }, (_, i) => '  log(' + i + ')'), '}']
    await open('go()\n' + lines.join('\n'))
    await caret(1)
    await key('Shift+ArrowRight')
    await peek()
    await closed()
    await page.evaluate(() => select([[0, 0], [2, 2]]))
    await peek()
    await closed()
    await caret(1)
    await key('Alt+Shift+F12')
    await closed()
    await peek()
    assert.equal(await source(), lines.slice(0, 7).join('\n'))
    assert.match(await tip.locator('div').textContent(), /Truncated/)
    await page.evaluate(() => view.contentDOM.blur())
    await closed()
  })

  await t.test('peek remains visible for a call inside the right edge inset', async () => {
    const size = page.viewportSize()
    const style = await page.addStyleTag({ content: 'body { margin: 0 }' })
    try {
      await open(' '.repeat(30) + 'run()\nfunction run() { return 1 }')
      await caret(1, 32)
      const x = await page.evaluate(() => view.coordsAtPos(32).left)
      const width = Math.ceil(x) + 4
      await page.setViewportSize({ width, height: 440 })
      await peek()
      await page.waitForFunction(() => document.querySelector('.glimpse-definition-peek')?.getBoundingClientRect().top >= 0)
      const box = await tip.boundingBox()
      assert.ok(box.x >= 0 && box.x + box.width <= width)
      await key('Escape')
      await closed()
    } finally {
      await style.evaluate(node => node.remove())
      await page.setViewportSize(size)
    }
  })

  await t.test('peek fits a small window and marks clipped Unicode excerpts explicitly', async () => {
    const size = page.viewportSize()
    try {
      await page.setViewportSize({ width: 320, height: 360 })
      const prefix = 'function run() { return "'
      const definition = prefix + 'x'.repeat(479 - prefix.length) + '😀" }'
      await open('run()\n' + definition)
      await caret(1)
      await peek()
      assert.equal(await source(), definition.slice(0, 479))
      assert.equal(await tip.locator('div').textContent(), 'Definition · Line 2 · Truncated')
      await page.waitForFunction(() => document.querySelector('.glimpse-definition-peek')?.getBoundingClientRect().top >= 0)
      const box = await tip.boundingBox()
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 321 && box.y + box.height <= 361, JSON.stringify(box))
      assert.ok(box.x >= 7 && box.x + box.width <= 313, JSON.stringify(box))
      assert.equal(await tip.locator('pre').evaluate(el => el.scrollWidth <= el.clientWidth), true)
      await key('Escape')
      await closed()
      assert.ok(await page.evaluate(() => view.hasFocus))
    } finally {
      await page.setViewportSize(size)
    }
  })
}
