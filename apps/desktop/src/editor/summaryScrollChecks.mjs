import assert from 'node:assert/strict'

export async function summaryScrollChecks(t, page, { mount, key }) {
  const text = ['function lookup() {', '  return Promise.allSettled([first(), second()])', '}',
    '// ' + 'word '.repeat(120), 'function ready() { return true }'].join('\n')
  const frame = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const metrics = () => page.evaluate(() => {
    const scroller = view.scrollDOM
    const gutter = scroller.querySelector('.cm-gutters').getBoundingClientRect()
    const button = scroller.querySelector('.glimpse-file-summary').getBoundingClientRect()
    return {
      gap: button.left - gutter.right, width: gutter.width,
      fits: button.right <= scroller.getBoundingClientRect().left + scroller.clientWidth,
      height: button.height, code: view.lineBlockAt(view.state.doc.line(4).from).top,
      scroll: scroller.scrollLeft, head: view.state.selection.main.head,
    }
  })

  for (const width of [320, 1100]) {
    await t.test('File summaries stay beside the sticky gutter when panning at ' + width + 'px', async () => {
      await mount(text, 'scroll.ts', 76100 + width, false, 2)
      await page.evaluate(width => {
        document.querySelector('.glimpse-editor').style.width = width + 'px'
        fileRows(1)
      }, width)
      const first = page.locator('.glimpse-file-summary').first()
      await first.waitFor()
      await frame()
      const initial = await metrics()
      assert.equal(initial.gap, 0)
      assert.equal(initial.fits, true)
      assert.equal(initial.height, 24)
      assert.equal(initial.scroll, 0)
      await page.evaluate(() => { view.scrollDOM.scrollLeft = 640 })
      await frame()
      assert.deepEqual(await metrics(), { ...initial, gap: 0, scroll: 640, fits: true })
      await first.click()
      assert.deepEqual(await page.evaluate(() => opened), [[1, 1, 0]])
      assert.equal((await metrics()).scroll, 640)
      if (width === 1100) {
        const resize = async (lineNumbers, wrap) => {
          await page.evaluate(({ lineNumbers, wrap }) => {
            document.querySelector('.glimpse-editor').style.width = '320px'
            setDisplay({ lineNumbers, wrap, activeLine: true, whitespace: 'off' })
          }, { lineNumbers, wrap })
          await frame()
          return metrics()
        }
        const compact = await resize('off', false)
        assert.ok(compact.width < initial.width)
        assert.deepEqual(compact, { ...initial, width: compact.width, scroll: 640, gap: 0, fits: true })
        assert.deepEqual(await resize('absolute', false), { ...initial, scroll: 640 })
        const wrapped = await resize('relative', true)
        assert.ok(wrapped.width > compact.width)
        assert.equal(wrapped.scroll, 0)
        assert.equal(wrapped.gap, 0)
        assert.equal(wrapped.fits, true)
        assert.equal(wrapped.height, 24)
        assert.equal(wrapped.head, initial.head)
        const restored = await resize('absolute', false)
        assert.deepEqual(restored, { ...initial, scroll: 640 })
      }
      const folds = await page.evaluate(() => foldOffsets())
      assert.equal(folds.length, 2)
      await first.focus()
      await key('Shift+Enter')
      assert.deepEqual(await page.evaluate(() => [view.hasFocus, foldOffsets(), opened, changes]),
        [true, folds.slice(1), [[1, 1, 0]], []])
      await page.evaluate(() => document.querySelector('.glimpse-editor').style.removeProperty('width'))
    })
  }
}
