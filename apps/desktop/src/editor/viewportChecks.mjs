import assert from 'node:assert/strict'

const source = Array.from({ length: 60 }, (_, i) => 'function f' + i + '() {\n  return ' + i + '\n}').join('\n')
const narrow = { width: 320, height: 540 }
const wide = { width: 1280, height: 800 }

export async function viewportChecks(t, page, { mount, click, key, selection, settle }) {
  const original = page.viewportSize()
  for (const width of [320, 1120]) {
    await t.test('failed save, dismissal and retry keep the final row visible at ' + width + 'px', async () => {
      const text = source + '\n// ' + 'long line '.repeat(24)
      await mount(text, 'dirty.ts', 'save-' + width, false, 2)
      const resize = async height => {
        await page.evaluate(([width, height]) => {
          const root = view.dom.closest('.glimpse-editor')
          root.style.width = width + 'px'
          root.style.height = height + root.offsetHeight - view.scrollDOM.clientHeight + 'px'
        }, [width, height])
        await settle()
      }
      const heights = width === 320 ? [[410, 316], [258, 200]] : [[652, 589], [680, 617]]
      await resize(heights[0][0])
      await page.evaluate(() => {
        view.focus()
        view.dispatch({ selection: { anchor: view.state.doc.length }, scrollIntoView: true })
      })
      await settle()
      await page.keyboard.insertText('unsaved')
      await settle()
      await page.evaluate(() => {
        const end = view.state.doc.length
        select([[end, end - 7]])
        view.scrollDOM.scrollTo(view.scrollDOM.scrollWidth, view.scrollDOM.scrollHeight)
      })
      await settle()
      const before = await selection()
      const left = await page.evaluate(() => view.scrollDOM.scrollLeft)
      assert.ok(left > 0)
      for (const [normal, failed] of heights) {
        for (const height of [normal, failed, normal, failed, normal]) {
          await resize(height)
          const actual = await page.evaluate(() => {
            const s = view.scrollDOM
            const line = view.contentDOM.querySelector('.cm-activeLine')
            const rect = line.getBoundingClientRect()
            const top = s.getBoundingClientRect().top
            return [s.clientHeight, rect.top >= top && rect.bottom <= top + s.clientHeight,
              s.scrollLeft, foldCount(), view.state.sliceDoc(view.state.selection.main.from)]
          })
          assert.deepEqual(actual, [height, true, left, 60, 'unsaved'])
          assert.deepEqual(await selection(), before)
        }
      }
      assert.deepEqual(await page.evaluate(() => sourceState()), [text + 'unsaved', 1, 0])
    })
  }

  const row = (name = 'f43') => page.evaluate(name => {
    const line = [...view.contentDOM.querySelectorAll('.cm-line')].find(el => el.textContent.startsWith('function ' + name + '('))
    if (!line) return null
    const rect = line.getBoundingClientRect()
    const bounds = view.scrollDOM.getBoundingClientRect()
    return rect.top >= bounds.top && rect.bottom <= bounds.top + view.scrollDOM.clientHeight
      ? rect.top - bounds.top : null
  }, name)

  for (const action of ['fold', 'resize', 'manual']) {
    await t.test('Find on line 130 preserves the reading position during ' + action, async () => {
      try {
        await page.setViewportSize(action === 'fold' ? narrow : wide)
        await mount(source, 'viewport.ts', 'viewport-' + action, false, 4)
        await page.evaluate(() => {
          view.dom.closest('.glimpse-editor').style.height = 'calc(100vh - 80px)'
        })
        await click('Find')
        await page.locator('input[name=search]').pressSequentially('f43')
        await key('Enter')
        await key('Escape')
        await settle()
        assert.equal(await page.evaluate(() => getSelection().toString()), 'f43')
        if (action === 'fold') await key('ArrowRight')
        await settle()
        const before = await selection()
        const top = await row()
        assert.ok(top > 200)
        let reading
        if (action === 'manual') {
          await page.evaluate(() => { view.scrollDOM.scrollTop = view.lineBlockAt(view.state.doc.line(31).from).top })
          await settle()
          assert.equal(await row(), null)
          reading = await row('f10')
          assert.ok(reading > 0)
        }
        if (action !== 'fold') {
          const scroll = await page.evaluate(() => view.scrollDOM.scrollTop)
          await page.setViewportSize(narrow)
          await settle()
          if (action === 'manual') assert.equal(await page.evaluate(() => view.scrollDOM.scrollTop), scroll)
          else assert.notEqual(await row(), null)
        }
        if (action !== 'resize') {
          await click('Fold all')
          await settle()
          assert.equal(await page.evaluate(() => foldCount()), 60)
          if (action === 'manual') {
            assert.equal(await row(), null)
            assert.ok(Math.abs(await row('f10') - reading) < 1)
          } else {
            assert.ok(Math.abs(await row() - top) < 1)
          }
        }
        assert.deepEqual(await selection(), before)
        assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
      } finally {
        await page.setViewportSize(original)
      }
    })
  }
}
