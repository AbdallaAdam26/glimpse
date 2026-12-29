import assert from 'node:assert/strict'

export async function densitySelectionChecks(t, page, { mount, selection, key, click }) {
  const source = ['function first() {', '  return 1', '}', '',
    'function middle(input: number) {', '  const a = input', '  const b = a', '  const c = b',
    '  const d = c', '  return d', '}', '', 'function last() {', '  return 3', '}'].join('\n')
  const position = { line: 5, column: 10, level: 3 }
  const head = source.indexOf('middle')
  let id = 81900
  async function open(locked) {
    await mount(source, 'levels.ts', ++id, false, 3, false, false, undefined, undefined, locked, undefined, position)
    await page.evaluate(() => view.focus())
  }
  const focus = () => page.evaluate(() => document.activeElement.dataset.level)
  const native = () => page.evaluate(() => {
    const s = document.getSelection()
    return [view.posAtDOM(s.anchorNode, s.anchorOffset), view.posAtDOM(s.focusNode, s.focusOffset)]
  })

  for (const locked of [true, false]) {
    await t.test('density switch preserves a focused declaration and toolbar navigation, locked=' + locked, async () => {
      await open(locked)
      assert.deepEqual(await native(), [head, head])
      await key('F6')
      assert.equal(await focus(), '3')
      for (const next of ['2', '4', '3']) {
        await key(next)
        assert.equal(await focus(), next)
        assert.deepEqual((await selection()).ranges, [{ anchor: head, head }])
        if (next === '2') assert.equal(await page.evaluate(() => foldCount()), 3)
      }
      await key('Escape')
      assert.ok(await page.evaluate(() => view.hasFocus))
      assert.deepEqual(await native(), [head, head])
      assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    })
  }

  await t.test('density switch keeps a reversed selection and unsaved undo in a locked buffer', async () => {
    await open(false)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n' } })
      lock(true)
      view.focus()
    })
    await key('Shift+ArrowLeft')
    const before = await selection()
    assert.deepEqual(before.ranges, [{ anchor: head, head: head - 1 }])
    await click('Summary')
    assert.equal(await focus(), '2')
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await native(), [head, head - 1])
    await key('Escape')
    assert.deepEqual(await native(), [head, head - 1])
    assert.deepEqual(await page.evaluate(() => sourceState()), [source + '\n', 1, 0])
    await page.evaluate(() => lock(false))
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })

  await t.test('density switch preserves hidden endpoints until source is visible again', async () => {
    await open(true)
    await key('F6')
    await key('4')
    await key('Escape')
    await page.evaluate(() => select([[view.state.doc.line(9).to, view.state.doc.line(6).from]]))
    const before = await selection()
    await key('F6')
    await key('2')
    assert.equal(await page.evaluate(() => foldCount()), 3)
    assert.deepEqual(await selection(), before)
    await key('4')
    await key('Escape')
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await native(), [before.ranges[0].anchor, before.ranges[0].head])
  })

  await t.test('density switch leaves an external selection alone', async test => {
    await open(true)
    await key('F6')
    const external = await page.evaluateHandle(() => {
      const other = document.body.appendChild(document.createElement('p'))
      other.textContent = 'outside'
      document.getSelection().setBaseAndExtent(other.firstChild, 7, other.firstChild, 0)
      return other
    })
    test.after(() => external.evaluate(node => node.remove()))
    await key('2')
    assert.equal(await focus(), '2')
    assert.deepEqual(await page.evaluate(() => {
      const s = document.getSelection()
      return [s.toString(), s.anchorOffset, s.focusOffset]
    }), ['outside', 7, 0])
    assert.deepEqual((await selection()).ranges, [{ anchor: head, head }])
  })
}
