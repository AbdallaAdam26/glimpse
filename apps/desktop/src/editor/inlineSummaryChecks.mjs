import assert from 'node:assert/strict'

export async function inlineSummaryChecks(t, page, { mount, click, selection }) {
  const button = page.locator('.glimpse-inline-summary')
  const text = 'function read(id: string) {\r\n  if (!id) return null\r\n  return lookup(id)\r\n}'
  const sentence = 'Returns null when id is falsy and otherwise returns the result of lookup.'
  const show = () => page.evaluate(() => inline())

  await t.test('trade-off hints require a summary and use the first nonempty in-block evidence line', async () => {
    const results = await page.evaluate(() => {
      const trade = (text, line) => ({ kind: 'tradeoff', text, line })
      const invalid = [
        { kind: 'strength', text: 'Other', line: 3 }, trade('Before', 1), trade('After', 5),
        trade(' ', 3), trade('Between', 2.5),
      ]
      const block = { line: 2, endLine: 4, insights: [...invalid, trade('First', 4), trade('Second', 2)] }
      const summary = { text: 'Summary', line: 3 }
      return [tradeoffHint(block), tradeoffHint({ ...block, summary, insights: invalid }),
        tradeoffHint({ ...block, summary }), tradeoffHint({ ...block, summary, insights: [] })]
    })
    assert.deepEqual(results, [undefined, undefined, { text: 'First', line: 4 }, undefined])
  })

  await t.test('inline trade-off toggles on the same folded block without changing the sentence or caret', async () => {
    const source = 'function parse(raw: string) {\r\n  return JSON.parse(raw)\r\n}'
    await mount(source, 'parse.ts', 18004, false, 2, true)
    const before = await page.evaluate(() => {
      view.dom.closest('.glimpse-editor').style.width = '210px'
      view.focus()
      select([[10, 10]])
      inline()
      return [contexts.length, foldCount(), view.state.selection.toJSON()]
    })
    assert.ok(before[1] > 0)
    const summary = 'Returns the result of JSON.parse.'
    const title = summary + ' Trade-off on line 2: Malformed input can make JSON.parse throw a SyntaxError.'
    const glyph = () => button.evaluate(el => getComputedStyle(el, '::before').content)
    assert.equal(await glyph(), '"△"')
    assert.equal(await button.textContent(), summary)
    assert.equal(await button.getAttribute('title'), title)
    assert.equal(await button.getAttribute('aria-label'), title + ' Open Context')
    assert.ok(await button.evaluate(el => el.scrollWidth > el.clientWidth && el.offsetHeight === 24))
    await page.evaluate(() => inline(undefined, 2, false))
    assert.equal(await glyph(), 'none')
    assert.equal(await button.getAttribute('title'), summary)
    assert.equal(await button.getAttribute('aria-label'), summary + ' Open Context')
    await button.click()
    await page.evaluate(() => inline(undefined, 3))
    assert.equal(await glyph(), '"△"')
    await button.press('Enter')
    assert.deepEqual(await page.evaluate(() => opened), [2, 3])
    assert.deepEqual(await page.evaluate(() => [contexts.length, foldCount(), view.state.selection.toJSON()]), before)
    assert.deepEqual(await page.evaluate(() => [sourceState(), changes]), [[source, 0, 0], []])
  })

  await t.test('inline summary is a single accessible button above folded source without selection or Context churn', async () => {
    await mount(text, 'read.ts', 18001, false, 2, true)
    assert.equal(await button.count(), 0)
    const before = await page.evaluate(() => {
      view.dom.closest('.glimpse-editor').style.width = '230px'
      view.focus()
      select([[10, 4]])
      return [contexts.length, foldCount(), view.state.selection.toJSON()]
    })
    assert.ok(before[1] > 0)
    await show()
    assert.equal(await button.getAttribute('aria-label'), sentence + ' Open Context')
    assert.ok(await button.evaluate(el => el.scrollWidth > el.clientWidth &&
      el.getBoundingClientRect().bottom <= el.parentElement.querySelector('.cm-line').getBoundingClientRect().top))
    await page.evaluate(() => inline(contexts.at(-1), 2))
    await button.click()
    assert.deepEqual(await page.evaluate(() => [opened, view.hasFocus]), [[2], true])
    await button.press('Enter')
    assert.deepEqual(await page.evaluate(() => opened), [2, 2])
    assert.deepEqual(await page.evaluate(() => [contexts.length, foldCount(), view.state.selection.toJSON()]), before)
    await page.evaluate(() => inline(null))
    assert.equal(await button.count(), 0)
    assert.deepEqual(await page.evaluate(() => [sourceState(), changes]), [[text, 0, 0], []])
  })

  await t.test('inline summary clears stale content immediately and leaves typing, copy and undo intact', async () => {
    const source = 'function one() { return 1 }'
    await mount(source, 'one.js', 18002, false, 4, true)
    await show()
    assert.equal(await button.textContent(), 'Returns 1.')
    const copied = await page.evaluate(() => {
      view.focus()
      select([[view.state.doc.length, 0]])
      const clipboardData = new DataTransfer()
      view.contentDOM.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }))
      select([[24, 25]])
      return clipboardData.getData('text/plain')
    })
    assert.equal(copied, source)
    await page.keyboard.type('2')
    assert.equal(await button.count(), 0)
    await page.evaluate(() => inline(contexts[0]))
    assert.equal(await button.count(), 0)
    const caret = await selection()
    await show()
    assert.equal(await button.textContent(), 'Returns 2.')
    assert.deepEqual(await selection(), caret)
    await click('Undo')
    assert.equal(await button.count(), 0)
    await show()
    assert.equal(await button.textContent(), 'Returns 1.')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })

  await t.test('summary refresh at the first character keeps immediate typing in the source', async () => {
    const source = 'function one() { return 1 }'
    await mount(source, 'one.js', 18004, false, 4, true)
    await page.evaluate(() => view.focus())
    await show()
    await page.keyboard.type(' ')
    await show()
    assert.equal(await button.textContent(), 'Returns 1.')
    await page.keyboard.type(' ')
    assert.equal(await page.evaluate(() => view.state.selection.main.head), 2)
    assert.deepEqual(await page.evaluate(() => changes), [' ' + source, '  ' + source])
  })

  await t.test('inline summaries skip hidden nested declarations and follow read-only navigation', async () => {
    const source = 'function outer() {\n  function inner() { return 1 }\n  return inner()\n}\nfunction last() { return 2 }'
    await mount(source, 'nested.ts', 18003, false, 4, true, false, undefined, undefined, true)
    await page.evaluate(() => {
      const pos = view.state.doc.line(2).from + 12
      select([[pos, pos]])
      inline()
    })
    assert.equal(await button.textContent(), 'Returns 1.')
    const before = await selection()
    await click('Summary')
    assert.equal(await page.evaluate(() => contexts.at(-1).summary.text), 'Returns 1.')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await selection(), before)
    assert.equal(await button.count(), 0)
    await click('Source')
    assert.equal(await button.textContent(), 'Returns 1.')
    await page.evaluate(() => jump({ line: 5, requestId: 1 }))
    assert.equal(await button.count(), 0)
    await show()
    assert.equal(await button.textContent(), 'Returns 2.')
    await button.click()
    assert.deepEqual(await page.evaluate(() => [opened, view.state.readOnly, sourceState()]), [[1], true, [source, 0, 0]])
  })
}
