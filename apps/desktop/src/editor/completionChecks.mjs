import assert from 'node:assert/strict'

const source = Array.from({ length: 200 }, (_, i) =>
  'function fn' + String(i).padStart(3, '0') + '(x) {\n  x++\n  x++\n  x += 3\n  x++\n  return x\n}').join('\n')

export async function completionChecks(t, page) {
  async function partial(action) {
    const initial = await page.evaluate(({ source, action }) => {
      const now = Date.now
      const start = now()
      let ticks = 0
      try {
        Date.now = () => start + Math.floor(ticks++ / 24)
        mount([source, 'many.js', action, false, 3])
      } finally {
        Date.now = now
      }
      const count = foldCount()
      const { doc } = view.state
      if (action === 'custom') {
        view.contentDOM.querySelector('.glimpse-fold').click()
        for (const index of [180, 181]) {
          const from = doc.line(index * 7 + 2).to
          const to = doc.line(index * 7 + 6).to
          setFold(from, to)
          if (index === 181) setFold(from, to, true)
        }
        view.dispatch({ selection: { anchor: doc.line(182 * 7 + 4).from + 2 } })
      } else if (action === 'edit') {
        view.dispatch({ changes: { from: 0, insert: ' ' }, userEvent: 'input.type' })
      } else if (action === 'unfold') {
        view.focus()
        view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
          key: ']', code: 'BracketRight', ctrlKey: true, altKey: true, bubbles: true, cancelable: true,
        }))
      } else {
        jump(undefined, false, { action, requestId: 123 })
        if (action === 'outline') jump(undefined, false, { action: 'back', requestId: 124 })
      }
      return count
    }, { source, action })
    assert.ok(initial > 0 && initial < 180)
    return initial
  }

  await t.test('partial Preview preserves opened regions, a custom fold and a distant caret', async () => {
    await partial('custom')
    await page.waitForFunction(() => parsed() && foldCount() === 197)
    const result = await page.evaluate(() => {
      const { doc, selection } = view.state
      return {
        folds: foldOffsets().map(([a, b]) => [doc.lineAt(a).number, doc.lineAt(b).number]),
        cursor: selection.main.head === doc.line(182 * 7 + 4).from + 2,
        changes,
      }
    })
    const expected = []
    for (let i = 1; i < 200; i++) {
      if (i === 181 || i === 182) continue
      expected.push(i === 180 ? [i * 7 + 2, i * 7 + 6] : [i * 7 + 3, i * 7 + 5])
    }
    assert.deepEqual(result, { folds: expected, cursor: true, changes: [] })
  })

  for (const action of ['source', 'outline', 'unfold', 'edit']) {
    await t.test('partial Preview stops on ' + action, async () => {
      const initial = await partial(action)
      await page.waitForFunction(() => parsed())
      assert.equal(await page.evaluate(() => foldCount()), action === 'edit' || action === 'outline' ? initial : 0)
      assert.equal(await page.evaluate(() => view.state.doc.toString()), action === 'edit' ? ' ' + source : source)
    })
  }
}
