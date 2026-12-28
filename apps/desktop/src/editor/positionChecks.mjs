import assert from 'node:assert/strict'

export async function positionChecks(t, page, { mount, click, key, sample, latest }) {
  let id = 1200
  const open = (text, position, path = 'pin.ts', hit, locked = false, level = 4) =>
    mount(text, path, ++id, false, level, false, false, undefined, hit, locked, undefined, position, true)
  const current = () => page.evaluate(() => {
    const head = view.state.selection.main.head
    const row = view.state.doc.lineAt(head)
    return { line: row.number, column: head - row.from + 1, level: Number(view.dom.closest('.glimpse-editor').dataset.readingLevel) }
  })
  const reports = () => page.evaluate(() => positions)
  const visible = () => page.waitForFunction(() => {
    const caret = view.coordsAtPos(view.state.selection.main.head)
    const bounds = view.scrollDOM.getBoundingClientRect()
    return caret && caret.top >= bounds.top && caret.bottom <= bounds.bottom
  })

  await t.test('saved preview and summary reveal the caret without adding a jump or reopening other folds', async () => {
    for (const level of [2, 3]) {
      const position = { line: 4, column: 8, level }
      await open(sample + sample.replace('read', 'next'), position, 'read.ts', undefined, true)
      assert.deepEqual(await current(), position)
      assert.deepEqual(await reports(), [position])
      assert.equal(await page.locator('.cm-content').getAttribute('contenteditable'), 'false')
      assert.equal(await page.locator('.cm-line').filter({ hasText: 'const hidden' }).count(), 1)
      assert.ok(await page.evaluate(() => foldCount() > 0))
      assert.deepEqual(await page.evaluate(() => locations), [{ canBack: false, canForward: false }])
      await page.evaluate(() => pin(true, { line: 1, column: 1, level: 1 }))
      assert.deepEqual(await current(), position)
      assert.deepEqual(await reports(), [position])
      assert.equal(await latest(), undefined)
    }
  })

  await t.test('pinning live captures the main head and density, and tracks edits and undo once', async () => {
    await mount('a\r\n\t🌿end\rlast', 'live.txt', ++id)
    await page.evaluate(() => select([[0, 5]]))
    await page.evaluate(() => pin(true))
    assert.deepEqual(await reports(), [{ line: 2, column: 4, level: 4 }])
    await page.evaluate(() => {
      pin(true)
      select([[5, 5]])
      view.dispatch({ changes: { from: 0, insert: 'first\n' } })
    })
    assert.equal((await reports()).length, 2)
    assert.deepEqual((await reports()).at(-1), { line: 3, column: 4, level: 4 })
    await click('Undo')
    assert.deepEqual((await reports()).at(-1), { line: 2, column: 4, level: 4 })
    await page.evaluate(() => { pin(false); select([[0, 0]]) })
    assert.equal((await reports()).length, 3)
    await page.evaluate(() => pin(true))
    assert.deepEqual((await reports()).at(-1), { line: 1, column: 1, level: 4 })
  })

  await t.test('restoring an outline selects the owning Python method and reports level-only changes', async () => {
    const source = 'class A:\n    def get(self):\n        return 2\n\ndef other(): return 3'
    const position = { line: 3, column: 10, level: 1 }
    await open(source, position, 'outline.py')
    const row = page.locator('.glimpse-symbols [aria-current=true] span')
    assert.equal(await row.innerText(), 'get')
    assert.deepEqual(await current(), position)
    await key('j')
    assert.equal(await row.innerText(), 'other')
    await click('Preview')
    await click('Source')
    assert.deepEqual(await reports(), [position, ...[1, 3, 4].map(level => ({ line: 5, column: 1, level }))])
    assert.equal(await latest(), undefined)
  })

  await t.test('changed files clamp coordinates without splitting UTF-16 pairs or applying invalid pins', async () => {
    for (const [text, line, column, expectedLine, expectedColumn] of [
      ['a\r\n\t🌿end\rlast', 2, 4, 2, 4], ['abc\n🌿ok', 2, 2, 2, 1],
      ['long\rshort', 100, 100, 2, 6], ['', 30, 40, 1, 1], ['a\n', 2, 5, 2, 1],
    ]) {
      await open(text, { line, column, level: 2 }, 'plain.txt')
      const expected = { line: expectedLine, column: expectedColumn, level: 4 }
      assert.deepEqual(await current(), expected)
      assert.deepEqual(await reports(), [expected])
      assert.equal(await latest(), undefined)
    }
    await open(sample, { line: -2, column: 1, level: 2 })
    assert.deepEqual(await current(), { line: 1, column: 1, level: 4 })
  })

  await t.test('an explicit search hit wins over the saved outline position', async () => {
    const hit = { requestId: 10, line: 4, column: 9, query: 'hidden' }
    await open(sample, { line: 2, column: 3, level: 1 }, 'results.ts', hit, true, 2)
    assert.deepEqual(await page.evaluate(() => searchResults), [[10, null]])
    assert.equal(await page.evaluate(() => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)), 'hidden')
    assert.deepEqual(await reports(), [{ line: 4, column: 15, level: 2 }])
    await page.evaluate(() => window.jump())
    assert.deepEqual(await current(), (await reports())[0])
    assert.equal(await latest(), undefined)
  })

  await t.test('background parsing keeps a distant restored preview visible and unrelated folds intact', async () => {
    const source = Array.from({ length: 500 }, (_, i) => sample.replace('read', 'read' + i)).join('')
    const position = { line: 450 * 7 + 4, column: 9, level: 3 }
    const style = await page.addStyleTag({ content: '.glimpse-editor { height: 290px }' })
    try {
      await open(source, position)
      await page.waitForFunction(() => foldCount() === 499)
      await visible()
      assert.deepEqual(await reports(), [position])
      assert.deepEqual(await current(), position)
      assert.equal(await page.locator('.cm-line').filter({ hasText: 'const hidden' }).count(), 1)
      assert.equal(await latest(), undefined)
    } finally {
      await style.evaluate(node => node.remove())
    }
  })
}
