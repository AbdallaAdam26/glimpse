import assert from 'node:assert/strict'

const defaults = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }
const transparent = 'rgba(0, 0, 0, 0)'

export async function cursorStyleChecks(t, page, { mount, sample, key, settle }) {
  const display = async (cursorStyle, reference) => {
    await page.evaluate(({ prefs, reference }) => setDisplay(prefs, reference && {
      path: 'locked.ts', text: reference, display: prefs,
    }), { prefs: { ...defaults, cursorStyle }, reference })
    await settle()
  }
  const primary = page.locator('.glimpse-editor')
  async function check(style, pane = primary) {
    const metrics = await pane.evaluate(el => {
      const content = el.querySelector('.cm-content')
      const editor = view.constructor.findFromDOM(content)
      const cursor = el.querySelector('.cm-cursor-primary')
      const css = cursor && getComputedStyle(cursor)
      return {
        native: getComputedStyle(content).caretColor, locked: editor.state.readOnly,
        layers: el.querySelectorAll('.cm-cursorLayer').length,
        cursors: el.querySelectorAll('.cm-cursor').length,
        left: css?.borderLeftWidth, bottom: css?.borderBottomWidth, color: css?.borderBottomColor,
        width: cursor?.getBoundingClientRect().width, column: editor.defaultCharacterWidth,
      }
    })
    if (!style && !metrics.locked) {
      assert.equal(metrics.layers, 0)
      assert.notEqual(metrics.native, transparent)
      return
    }
    assert.equal(metrics.native, transparent)
    assert.equal(metrics.layers, 1)
    assert.equal(metrics.cursors, 1)
    assert.equal(metrics.left, style === 'wide' ? '3px' : style === 'underline' ? '0px' : '1px')
    assert.equal(metrics.bottom, style === 'underline' ? '2px' : '0px')
    if (style === 'underline') {
      assert.ok(Math.abs(metrics.width - metrics.column) < 1, JSON.stringify(metrics))
      assert.notEqual(metrics.color, transparent)
    }
  }

  await t.test('live caret styles preserve edits, reverse selection, folds, scroll, focus and undo', async () => {
    const source = sample + '\n' + 'void 0;\n'.repeat(100)
    await mount(source, 'cursor.ts', 2850, false, 2)
    await page.evaluate(() => {
      window.caretEditor = view
      view.dom.closest('.glimpse-editor').style.height = '300px'
      view.focus()
    })
    await check()
    await page.keyboard.type(' ')
    await page.evaluate(() => select([[10, 4]]))
    await settle()
    const unchanged = () => page.evaluate(() => [
      caretEditor === view && view.dom.isConnected && view.hasFocus, sourceState(), foldOffsets(),
      view.state.selection.toJSON(), view.scrollDOM.scrollTop,
    ])
    const before = await unchanged()
    assert.equal(before[0], true)
    assert.equal(before[2].length, 1)
    for (const style of ['wide', 'underline', undefined]) {
      await display(style)
      await check(style)
      assert.deepEqual(await unchanged(), before)
    }
    await page.evaluate(() => { view.scrollDOM.scrollTop = 480 })
    await settle()
    const scrolled = await unchanged()
    assert.equal(scrolled.at(-1), 480)
    await display('wide')
    assert.deepEqual(await unchanged(), scrolled)
    await key('ControlOrMeta+z')
    assert.equal(await page.evaluate(() => changes.at(-1)), source)
  })

  await t.test('locked and reference views share one drawn layer and restore the standard caret', async () => {
    await mount(sample, 'lock.ts', 2851, false, 4, false, false, { ...defaults, cursorStyle: 'wide' })
    await page.evaluate(() => view.focus())
    await settle()
    await check('wide')
    await page.evaluate(() => lock(true))
    await settle()
    await check('wide')
    await display('underline', sample)
    await check('underline')
    const ref = page.locator('.glimpse-reference')
    await ref.locator('.cm-content').focus()
    await settle()
    await check('underline', ref)
    assert.ok(await primary.locator('.cm-cursor').isHidden())
    await display(undefined, sample)
    await check(undefined, ref)
    await page.evaluate(() => view.focus())
    await check()
    await page.keyboard.type('x')
    assert.deepEqual(await page.evaluate(() => changes), [])
    await page.evaluate(() => lock(false))
    await check()
    await display('wide')
    await page.evaluate(() => select([[1, 1], [4, 4]]))
    await settle()
    assert.equal(await primary.locator('.cm-cursor').count(), 2)
    assert.equal(await primary.locator('.cm-cursor-secondary').count(), 1)
  })

  await t.test('custom carets stay visible in forced colors and preserve IME input',
    { skip: process.env.ENGINE === 'webkit' }, async () => {
      await mount('', 'ime.txt', 2852)
      await page.evaluate(() => view.focus())
      const session = await page.context().newCDPSession(page)
      try {
        await page.emulateMedia({ forcedColors: 'active' })
        await display('underline')
        assert.ok(await primary.locator('.cm-cursor-primary').isHidden())
        assert.notEqual(await primary.locator('.cm-line').evaluate(node => getComputedStyle(node).caretColor), transparent)
        await page.evaluate(() => lock(true))
        await settle()
        assert.ok(await primary.locator('.cm-cursor-primary').isVisible())
        await page.evaluate(() => lock(false))
        await page.emulateMedia({ forcedColors: 'none' })
        await settle()
        await check('underline')
        await session.send('Input.imeSetComposition', { text: '字', selectionStart: 1, selectionEnd: 1 })
        assert.ok(await page.evaluate(() => view.compositionStarted))
        await display('wide')
        assert.ok(await page.evaluate(() => view.compositionStarted))
        await check('wide')
        await session.send('Input.insertText', { text: '字' })
        assert.deepEqual(await page.evaluate(() => [view.state.doc.toString(), view.state.selection.main.head]), ['字', 1])
      } finally {
        await session.detach()
        await page.emulateMedia({ forcedColors: 'none' })
      }
    })
}
