import assert from 'node:assert/strict'

export async function focusChecks(t, page, { mount, click, selection, key, latest }) {
  const lines = page.locator('.glimpse-buffer .cm-line')
  const opacity = () => lines.evaluateAll(rows => rows.map(row => Number(getComputedStyle(row).opacity)))
  const dimmed = async () => (await opacity()).flatMap((alpha, i) => alpha < 1 ? [i + 1] : [])
  const set = value => page.evaluate(level => setDimming(level), value)
  const at = n => page.evaluate(line => {
    const pos = view.state.doc.line(line).from
    select([[pos, pos]])
  }, n)
  const source = [
    'const before = 0', 'class Store {', '  @trace()', '  async read() {',
    '    const get = () => {', '      return 1', '    }', '    return get()', '  }', '}', 'const after = 2',
  ].join('\r\n')

  await t.test('focus dimming follows decorated methods and nested arrows independently of Context', async () => {
    await mount(source, 'store.ts', 951, false, 4)
    await at(3)
    assert.deepEqual(await dimmed(), [])
    await set('subtle')
    assert.deepEqual(await dimmed(), [1, 2, 10, 11])
    const subtle = (await opacity())[0]
    await set('medium')
    const medium = (await opacity())[0]
    assert.ok(medium >= 0.8 && medium < subtle && subtle < 1)
    await at(6)
    assert.deepEqual(await dimmed(), [1, 2, 3, 4, 8, 9, 10, 11])
    await at(8)
    assert.deepEqual(await dimmed(), [1, 2, 10, 11])
    await at(11)
    assert.deepEqual(await dimmed(), [])
    assert.equal(await latest(), undefined)
    assert.deepEqual(await page.evaluate(() => contexts), [])
  })

  await t.test('Python decorators and nested functions use the current parse and clear after malformed edits', async () => {
    const code = [
      'class A:', '    @staticmethod', '    async def read():', '        @cache',
      '        def inner():', '            return 2', '        return inner()', '', 'done = True',
    ].join('\n')
    await mount(code, 'a.py', 952, false, 4, false, false, undefined, undefined, false, 'medium')
    await at(2)
    assert.deepEqual(await dimmed(), [1, 8, 9])
    await at(4)
    assert.deepEqual(await dimmed(), [1, 2, 3, 7, 8, 9])
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(6).to, insert: '(' } }))
    assert.deepEqual(await dimmed(), [])
    await click('Undo')
    assert.equal(await latest(), code)
    assert.deepEqual(await dimmed(), [1, 2, 3, 7, 8, 9])
    await at(8)
    assert.deepEqual(await dimmed(), [])
  })

  await t.test('TypeScript edits move the active range and invalid syntax clears it through redo', async () => {
    await mount('export function f() {\n  return 1\n}\nconst after = 2', 'edit.ts', 957, false, 4)
    await set('subtle')
    assert.deepEqual(await dimmed(), [4])
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(2).from, insert: '  log()\n' } }))
    assert.deepEqual(await dimmed(), [5])
    await page.evaluate(() => {
      const from = view.state.doc.line(4).from
      view.dispatch({ changes: { from, to: from + 1 } })
    })
    assert.deepEqual(await dimmed(), [])
    await click('Undo')
    assert.deepEqual(await dimmed(), [5])
    await click('Redo')
    assert.deepEqual(await dimmed(), [])
  })

  await t.test('selections, multiple cursors, Find and forced colors keep source fully visible', async () => {
    await mount('function read() { return 1 }\nconst value = 1', 'simple.js', 953, false, 4)
    await set('medium')
    assert.deepEqual(await dimmed(), [2])
    await page.evaluate(() => select([[view.state.doc.length, 1]]))
    assert.deepEqual(await dimmed(), [])
    await page.evaluate(() => select([[1, 1], [4, 4]]))
    assert.deepEqual(await dimmed(), [])
    await at(1)
    await page.evaluate(() => view.focus())
    await key('ControlOrMeta+f')
    await page.locator('.cm-search input[name=search]').pressSequentially('return')
    await page.locator('.cm-searchMatch').first().waitFor()
    assert.deepEqual(await dimmed(), [])
    await key('Escape')
    assert.deepEqual(await dimmed(), [2])
    try {
      await page.emulateMedia({ forcedColors: 'active' })
      assert.deepEqual(await dimmed(), [])
    } finally {
      await page.emulateMedia({ forcedColors: 'none' })
    }
    assert.deepEqual(await dimmed(), [2])
    await set('off')
    assert.deepEqual(await dimmed(), [])
    await mount('function read() { return 1 }\nvalue', 'plain.txt', 954)
    await set('medium')
    assert.deepEqual(await dimmed(), [])
  })

  await t.test('scrolling refreshes visible dimmed rows without moving the viewport or cursor', async () => {
    const rows = Array.from({ length: 600 }, (_, i) => 'const value' + i + ' = "' + 'x'.repeat(120) + '"')
    await mount(['function first() { return 1 }', ...rows].join('\n'), 'scroll.ts', 956, false, 4)
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))
    const position = () => page.evaluate(() => [view.scrollDOM.scrollTop, view.scrollDOM.scrollLeft, view.state.selection.main.head])
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.height = '300px'
      root.style.width = '460px'
    })
    await settle()
    await page.evaluate(() => { view.scrollDOM.scrollTop = 2800; view.scrollDOM.scrollLeft = 110 })
    await settle()
    const before = await position()
    assert.ok(before[0] > 0 && before[1] > 0)
    await set('medium')
    await settle()
    await page.locator('.cm-line.glimpse-dim-medium').first().waitFor({ state: 'attached' })
    assert.deepEqual(await position(), before)
    assert.ok((await dimmed()).length > 0)
    await page.evaluate(() => { view.scrollDOM.scrollTop = 8300 })
    await settle()
    const moved = await position()
    assert.ok(moved[0] > before[0])
    assert.ok((await dimmed()).length > 0)
    assert.ok(await lines.count() < rows.length)
    await set('off')
    await settle()
    assert.deepEqual(await position(), moved)
    assert.deepEqual(await dimmed(), [])
  })

  await t.test('live focus preferences preserve folded controls, unsaved source, selection and undo', async () => {
    await mount('function a() {\n return 1\n}\nfunction b() {\n return 2\n}\nlet x', 'fold.js', 955, false, 2)
    await page.evaluate(() => view.dispatch({ changes: { from: 9, insert: 'x' } }))
    const before = await selection()
    const folds = () => page.evaluate(() => foldCount())
    assert.equal(await folds(), 2)
    await set('medium')
    assert.equal(await folds(), 2)
    assert.deepEqual(await dimmed(), [3])
    assert.deepEqual(await selection(), before)
    assert.equal(await page.evaluate(() => changes.length), 1)
    await click('Undo')
    assert.equal(await latest(), 'function a() {\n return 1\n}\nfunction b() {\n return 2\n}\nlet x')
    assert.equal(await folds(), 2)
  })
}
