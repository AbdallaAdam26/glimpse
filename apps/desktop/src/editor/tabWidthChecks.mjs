import assert from 'node:assert/strict'

const display = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'all' }
const widths = { default: 8, javascript: 2, typescript: 4, python: 2, rust: 4 }

export async function tabWidthChecks(t, page, { mount, click, sample }) {
  let id = 8800
  const open = (text, path, tabWidths, level = 4, context = false) =>
    mount(text, path, ++id, false, level, context, false, { ...display, tabWidths })
  const update = (tabWidths, reference) => page.evaluate(([next, ref]) =>
    setDisplay(next, ref && { ...ref, display: next }), [{ ...display, tabWidths }, reference])
  const sizes = () => page.locator('.cm-content').evaluateAll(nodes => nodes.map(node =>
    [view.constructor.findFromDOM(node).state.tabSize, Number(getComputedStyle(node).tabSize)]))

  await t.test('tab stops resolve mixed-case language variants, declarations, inheritance and legacy settings', async () => {
    for (const [suffix, width] of Object.entries({
      Js: 2, JSX: 2, Mjs: 2, cJS: 2, tS: 4, TsX: 4, cts: 4, MTS: 4, 'd.Ts': 4, 'd.CtS': 4,
      Py: 2, PYI: 2, Rs: 4, txt: 8, json: 8, css: 8,
    })) {
      await open('\tx', 'src/file.' + suffix, widths)
      assert.deepEqual(await sizes(), [[width, width]], suffix)
    }
    await open('\tx', 'lib.RS', { default: 2 })
    assert.deepEqual(await sizes(), [[2, 2]])
    for (const tabWidths of [{ javascript: 8 }, {}, undefined]) {
      await update(tabWidths)
      assert.deepEqual(await sizes(), [[4, 4]])
    }
    await page.evaluate(() => setDisplay(undefined))
    assert.deepEqual(await sizes(), [[4, 4]])
  })

  await t.test('live independent tab stops resize visible whitespace without changing edits, folds or selection', async () => {
    const text = '\tconst a = 1\r\n' + sample
    const reference = { path: 'ref.PyI', text: '\tx: int\n\ty: int' }
    await open(text, 'main.TSX', widths, 2)
    await update(widths, reference)
    assert.deepEqual(await sizes(), [[4, 4], [2, 2]])
    const before = await page.evaluate(() => {
      const node = document.querySelector('.glimpse-reference .cm-content')
      window.tabRef = view.constructor.findFromDOM(node)
      tabRef.dispatch({ selection: { anchor: 4, head: 1 } })
      view.dispatch({ changes: { from: 7, insert: 'x' } })
      select([[9, 1], [view.state.doc.length, view.state.doc.length]])
      window.tabState = () => [sourceState(), view.state.selection.toJSON(), foldCount(), changes,
        tabRef.state.doc.toString(), tabRef.state.selection.toJSON(), tabRef.state.readOnly, tabRef.dom.isConnected]
      return tabState()
    })
    assert.equal(before[2], 1)
    assert.deepEqual(before[3], [text.replace('const a', 'const xa')])
    const pixels = () => page.locator('.cm-highlightTab').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().width))
    const narrow = await pixels()
    assert.equal(narrow.length, 3)
    assert.ok(narrow.every(width => width > 0))
    await update({ default: 8, typescript: 2 }, reference)
    assert.deepEqual(await sizes(), [[2, 2], [8, 8]])
    const wide = await pixels()
    assert.ok(wide[0] < narrow[0] && wide[1] > narrow[1] && wide[2] > narrow[2])
    assert.deepEqual(await page.evaluate(() => tabState()), before)
    await click('Undo')
    assert.equal(await page.evaluate(() => sourceState()[0]), text)
    await update({ typescript: 8 }, reference)
    await click('Redo')
    assert.equal(await page.evaluate(() => sourceState()[0]), text.replace('const a', 'const xa'))
  })

  await t.test('isolated blocks update tab stops in place with absolute source lines and exact source', async () => {
    const path = 'lib.Rs'
    const text = '\r\nfn f() {\r\n\twork();\r\n}'
    await open(text, path, widths, 4, true)
    await page.evaluate(() => jump({ line: 2, requestId: 1 }))
    await page.waitForFunction(() => contexts.at(-1)?.name === 'f')
    const render = rust => page.evaluate(args => isolate(...args),
      [path, text, undefined, { ...display, lineNumbers: 'off', tabWidths: { rust } }])
    await render(8)
    const host = page.locator('.glimpse-isolated')
    const width = () => host.locator('.cm-content').evaluate(el => getComputedStyle(el).tabSize)
    assert.equal(await width(), '8')
    await page.evaluate(() => {
      window.previousIsland = island
      island.dispatch({ selection: { anchor: 1, head: 3 } })
    })
    await render(2)
    assert.equal(await width(), '2')
    assert.deepEqual(await host.locator('.cm-lineNumbers .cm-gutterElement:visible').allTextContents(), ['2', '3', '4'])
    assert.deepEqual(await page.evaluate(() => [island === previousIsland, island.state.selection.main.head,
      island.state.readOnly, isolatedText(), changes]), [true, 3, true, text.slice(2), []])
    await page.evaluate(() => isolate())
  })
}
