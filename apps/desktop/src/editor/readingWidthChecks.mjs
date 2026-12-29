import assert from 'node:assert/strict'

const defaults = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }

export async function readingWidthChecks(t, page, { mount, sample, key, settle }) {
  const text = '// ' + 'word '.repeat(52) + '\r\n' + sample
  const display = async (readingWidth, wrap = false) => {
    await page.evaluate(({ display, text }) => {
      setDisplay(display, { path: 'ref.ts', text, level: 2, display })
    }, { display: { ...defaults, readingWidth, wrap }, text })
    await settle()
  }
  const resize = async (main, ref) => {
    await page.evaluate(([main, ref]) => {
      document.querySelector('.glimpse-editor').style.width = main + 'px'
      document.querySelector('.glimpse-reference').style.width = ref + 'px'
    }, [main, ref])
    await settle()
  }
  const panes = () => page.evaluate(() => Array.from(document.querySelectorAll('.cm-content'), content => {
    const editor = view.constructor.findFromDOM(content)
    const scroll = editor.scrollDOM
    const pane = editor.dom.getBoundingClientRect()
    const rect = scroll.getBoundingClientRect()
    const gutters = scroll.querySelector('.cm-gutters').getBoundingClientRect().width
    return {
      centered: Math.abs(rect.left - pane.left - (pane.right - rect.right)) < 1,
      full: rect.width === pane.width,
      fits: rect.width <= pane.width,
      columns: (rect.width - gutters - 8) / editor.defaultCharacterWidth,
      overflow: scroll.scrollWidth - scroll.clientWidth,
      rows: Math.round(editor.lineBlockAt(0).height / editor.defaultLineHeight),
      selection: editor.state.selection.toJSON(),
      folds: content.querySelectorAll('.glimpse-fold').length,
      readOnly: editor.state.readOnly,
    }
  }))

  await t.test('reading width centers each pane, follows resize and keeps horizontal scrolling and edits', async () => {
    await mount(text, 'main.ts', 8691, false, 2)
    await display(undefined)
    await resize(1240, 1180)
    await page.evaluate(() => {
      view.focus()
      select([[4, 4]])
    })
    await page.keyboard.type('x')
    await page.evaluate(() => select([[16, 8]]))
    const before = await panes()
    assert.equal(before.length, 2)
    assert.deepEqual(before.map(p => p.readOnly), [false, true])
    assert.ok(before.every(p => p.full && p.folds === 1))
    for (const width of [80, 100, 120]) {
      await display(width)
      const after = await panes()
      assert.deepEqual(after.map(p => p.selection), before.map(p => p.selection))
      for (const p of after) {
        assert.ok(p.centered && p.fits && !p.full && p.folds === 1, JSON.stringify(p))
        assert.ok(Math.abs(p.columns - width) < 4, JSON.stringify(p))
        assert.ok(p.overflow > 100 && p.rows === 1)
      }
    }
    await page.evaluate(() => { view.scrollDOM.scrollLeft = 90 })
    await display(80)
    assert.equal(await page.evaluate(() => view.scrollDOM.scrollLeft), 90)
    await resize(320, 1180)
    assert.deepEqual((await panes()).map(p => p.full), [true, false])
    await resize(1240, 340)
    assert.deepEqual((await panes()).map(p => p.full), [false, true])
    await display(undefined)
    assert.ok((await panes()).every(p => p.full && p.fits))
    assert.equal(await page.evaluate(() => changes.at(-1)), text.slice(0, 4) + 'x' + text.slice(4))
    assert.ok(await page.evaluate(() => view.hasFocus))
    await key('ControlOrMeta+z')
    assert.equal(await page.evaluate(() => changes.at(-1)), text)
  })

  await t.test('wrapped gutter rows follow rapid pane resizes while code stays folded', async () => {
    await mount(text, 'wrap.ts', 8693, false, 2, false, false, { ...defaults, wrap: true })
    await display(undefined, true)
    for (const widths of [[320, 1040], [1040, 320], [360, 960]]) {
      const rows = await page.evaluate(async widths => {
        const panes = Array.from(document.querySelectorAll('.glimpse-editor, .glimpse-reference'))
        await new Promise(requestAnimationFrame)
        panes.forEach((pane, i) => { pane.style.width = widths[i] + 'px' })
        await new Promise(requestAnimationFrame)
        return panes.map(pane => {
          const lines = Array.from(pane.querySelectorAll('.cm-line'))
          const numbers = Array.from(pane.querySelectorAll('.cm-lineNumbers .cm-gutterElement'))
            .filter(el => getComputedStyle(el).visibility === 'visible')
          return {
            labels: numbers.map(el => el.textContent),
            drift: lines.map((el, i) => Math.abs(el.getBoundingClientRect().top - numbers[i].getBoundingClientRect().top)),
            folds: pane.querySelectorAll('.glimpse-fold').length,
          }
        })
      }, widths)
      assert.equal(rows.length, 2)
      for (const row of rows) {
        assert.deepEqual(row.labels, ['1', '2', '9'])
        assert.equal(row.folds, 1)
        assert.equal(row.drift.length, 3)
        assert.ok(row.drift.every(delta => delta < 0.5), JSON.stringify(row))
      }
    }
  })

  await t.test('reading width reflows wrapped lines without changing wrap or constraining Find', async () => {
    await mount(text, 'wrap.ts', 8692, false, 2, false, false, { ...defaults, readingWidth: 80, wrap: true })
    await display(80, true)
    await resize(1240, 1180)
    const narrow = await panes()
    assert.ok(narrow.every(p => p.rows >= 4 && p.overflow <= 1), JSON.stringify(narrow))
    await display(120, true)
    const wide = await panes()
    assert.ok(wide.every((p, i) => p.rows < narrow[i].rows && p.rows > 1 && p.overflow <= 1), JSON.stringify(wide))
    await resize(320, 340)
    await page.waitForFunction(() => [...document.querySelectorAll('.cm-content')].every(el => {
      const editor = view.constructor.findFromDOM(el)
      return editor.lineBlockAt(0).height > editor.defaultLineHeight * 5
    }))
    assert.ok((await panes()).every(p => p.full && p.overflow <= 1))
    await page.evaluate(() => view.focus())
    await key('ControlOrMeta+f')
    await resize(1240, 340)
    assert.ok(await page.evaluate(() => view.dom.querySelector('.cm-panels').clientWidth > view.scrollDOM.clientWidth))
    await key('Escape')
  })
}
