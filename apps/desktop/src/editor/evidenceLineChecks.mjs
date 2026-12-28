import assert from 'node:assert/strict'

export async function evidenceLineChecks(t, page, { mount, key }) {
  const show = line => page.evaluate(line => setEvidence(line), line)
  const marked = page.locator('.cm-line.cm-evidenceLine')
  const rendered = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const snapshot = () => page.evaluate(() => ({
    source: sourceState(), selection: view.state.selection.toJSON(), folds: foldOffsets(),
    scroll: [view.scrollDOM.scrollTop, view.scrollDOM.scrollLeft], height: view.contentDOM.getBoundingClientRect().height,
    reports: [changes.length, contexts.length, locations.length],
  }))

  await t.test('Evidence preserves focus, selection, existing reference marks and layout without scrolling', async () => {
    const source = 'function read() {}\r\nread()\r\n' + 'other()\r\n'.repeat(300)
    await mount(source, 'lines.ts', 33801, false, 4, true)
    await page.evaluate(() => {
      view.focus()
      const start = view.state.doc.line(2).from
      select([[start + 4, start]])
    })
    const references = page.locator('.glimpse-reference-highlight')
    assert.equal(await references.count(), 1)
    await rendered()
    const before = await snapshot()
    await show(1)
    assert.equal(await marked.locator('.glimpse-reference-highlight').count(), 1)
    const tint = () => marked.evaluate(el => getComputedStyle(el).backgroundImage)
    const initial = await tint()
    assert.notEqual(initial, 'none')
    await page.locator('.glimpse-editor').evaluate(el => el.style.setProperty('--accent', '#008800'))
    assert.notEqual(await tint(), initial)
    try {
      await page.emulateMedia({ forcedColors: 'active' })
      assert.equal(await marked.evaluate(el => getComputedStyle(el).outlineStyle), 'dashed')
    } finally {
      await page.emulateMedia({ forcedColors: 'none' })
    }
    assert.equal(await page.evaluate(() => view.hasFocus), true)
    assert.deepEqual(await snapshot(), before)
    const control = page.getByRole('button', { name: 'Source', exact: true })
    await control.focus()
    await show(2)
    assert.deepEqual(await marked.allTextContents(), ['read()'])
    await show(290)
    await rendered()
    assert.equal(await control.evaluate(el => document.activeElement === el), true)
    assert.deepEqual(await snapshot(), before)
    await show(1)
    await show(undefined)
    assert.equal(await marked.count(), 0)
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('Read-only evidence ignores invalid and folded lines and tracks manual folds', async () => {
    const text = 'function read() {\n  start()\n  work()\n  return done()\n}'
    await mount(text, 'locked.js', 33802, false, 2, true, false, undefined, undefined, true)
    const before = await snapshot()
    assert.equal(before.folds.length, 1)
    await show(1)
    assert.equal(await page.locator('.cm-activeLine.cm-evidenceLine').count(), 1)
    for (const line of [3, 0, -1, 1.5, 6, NaN, Infinity]) {
      await show(line)
      assert.equal(await marked.count(), 0)
    }
    assert.deepEqual(await snapshot(), before)
    await show(3)
    await page.evaluate(([from, to]) => setFold(from, to, true), before.folds[0])
    assert.deepEqual(await marked.allTextContents(), ['  work()'])
    await page.evaluate(([from, to]) => setFold(from, to), before.folds[0])
    assert.equal(await marked.count(), 0)
    assert.deepEqual(await snapshot(), before)
    assert.equal(await page.evaluate(() => view.state.readOnly), true)
  })

  await t.test('Edits and undo clear evidence without reviving stale lines or consuming history', async () => {
    const text = 'first()\r\nsecond()'
    await mount(text, 'edit.js', 33803, false, 4)
    await page.evaluate(() => view.focus())
    await show(2)
    assert.equal(await marked.count(), 1)
    await key('x')
    assert.equal(await marked.count(), 0)
    await page.evaluate(() => window.jump())
    assert.equal(await marked.count(), 0)
    assert.deepEqual(await page.evaluate(() => sourceState()), ['x' + text, 1, 0])
    await show(1)
    assert.equal(await marked.count(), 1)
    await key('ControlOrMeta+z')
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
    assert.equal(await marked.count(), 0)
  })
}
