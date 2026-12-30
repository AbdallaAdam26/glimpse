import assert from 'node:assert/strict'

const layout = { outline: 'o', summary: 's', preview: 'p', source: 'e', nextBlock: '1', previousBlock: '2', browseBlocks: '3' }

export async function readingKeyChecks(t, page, { mount, key, latest }) {
  const source = 'function first() {\n  return 1\n}\nfunction last() {\n  return 2\n}'
  const configure = keys => page.evaluate(keys => setReadingKeys(keys), keys)
  const level = () => page.locator('.glimpse-editor').getAttribute('data-reading-level')
  const line = () => page.evaluate(() => view.state.doc.lineAt(view.state.selection.main.head).number)
  const active = () => page.evaluate(() => document.activeElement.dataset.level)

  await t.test('Custom keys update level hints, navigation and outline Browse while preserving fixed keys', async () => {
    await mount(source, 'layout.ts', 'layout', false, 4)
    await configure(layout)
    await page.evaluate(() => {
      window.browseRequests = 0
      setBrowseShortcut(() => window.browseRequests++)
      lock(true)
      setDistractionFree(true)
      view.focus()
    })
    await key('F6')
    assert.equal(await active(), '4')
    assert.deepEqual(await page.locator('[data-level]').evaluateAll(buttons =>
      buttons.map(b => [b.firstChild.textContent, b.getAttribute('aria-keyshortcuts')])),
    ['o', 's', 'p', 'e'].map(k => [k, k]))
    assert.match(await page.locator('[data-level="4"]').getAttribute('title'), /1 for next block, 2 for previous block.*3 to browse/)
    await key('j')
    assert.equal(await line(), 1)
    await key('1')
    assert.equal(await line(), 4)
    await key('Space')
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await key('2')
    assert.equal(await line(), 1)
    await key('ArrowDown')
    assert.equal(await line(), 4)
    await key('ArrowUp')
    assert.equal(await line(), 1)
    await key('o')
    await key('1')
    await page.waitForSelector('.glimpse-symbols button:focus')
    assert.match(await page.locator('.glimpse-symbols').getAttribute('aria-description'), /3 to browse/)
    await key('b')
    await page.keyboard.down('3')
    await page.keyboard.down('3')
    await page.keyboard.up('3')
    assert.equal(await page.evaluate(() => browseRequests), 1)
    assert.equal(await level(), '1')
    for (const [shortcut, number] of [['s', '2'], ['p', '3'], ['e', '4']]) {
      await key(shortcut)
      assert.equal(await active(), number)
    }
    await key('Escape')
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.equal(await latest(), undefined)
  })

  await t.test('A pending read-only DOM selection cannot undo F6 navigation at the next measurement', async () => {
    await mount(source, 'pending.ts', 'pending-layout', false, 4)
    await configure(layout)
    await page.evaluate(() => {
      lock(true)
      setDistractionFree(true)
      view.focus()
    })
    await key('F6')
    await key('j')
    assert.equal(await active(), '4')
    assert.equal(await line(), 1)
    const lines = await page.evaluate(async () => {
      const current = () => view.state.doc.lineAt(view.state.selection.main.head).number
      const button = document.activeElement
      document.getSelection().collapse(view.contentDOM.querySelector('.cm-line'), 0)
      button.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }))
      const immediate = current()
      await new Promise(resolve => view.requestMeasure({ read: () => current(), write: resolve }))
      return [immediate, current()]
    })
    assert.deepEqual(lines, [4, 4])
    assert.equal(await active(), '4')
    await key('Escape')
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.equal(await line(), 4)
    assert.equal(await latest(), undefined)
  })

  await t.test('Live remapping keeps focus, manual folds, selection, typing and undo intact', async () => {
    await mount(source, 'live.js', 'live-layout', false, 4)
    await configure(layout)
    await page.evaluate(() => view.focus())
    await page.keyboard.type('ospe123')
    assert.equal(await latest(), 'ospe123' + source)
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: ' ' } })
      select([[4, 1]])
      window.beforeKeys = view
    })
    await key('F6')
    await key('Space')
    const state = () => page.evaluate(() => [view === beforeKeys, view.state.selection.toJSON(), foldCount(), sourceState()])
    const before = await state()
    assert.equal(before[2], 1)
    await configure({ ...layout, summary: 'x' })
    assert.equal(await active(), '4')
    assert.deepEqual(await state(), before)
    await key('s')
    await key('Shift+x')
    assert.equal(await active(), '4')
    assert.deepEqual(await state(), before)
    assert.ok(await page.evaluate(() => [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]
      .every(options => document.activeElement.dispatchEvent(new KeyboardEvent('keydown',
        { key: 'x', bubbles: true, cancelable: true, ...options })))))
    assert.equal(await level(), '4')
    await key('x')
    assert.equal(await level(), '2')
    await configure({ ...layout, summary: 'p' })
    await key('4')
    assert.equal(await level(), '4')
    await configure(undefined)
    assert.equal(await page.locator('[data-level="1"]').getAttribute('aria-keyshortcuts'), '1')
    await key('F6')
    assert.ok(await page.evaluate(() => view.hasFocus))
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source)
  })
}
