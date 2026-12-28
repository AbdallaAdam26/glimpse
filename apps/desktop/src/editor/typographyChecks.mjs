import assert from 'node:assert/strict'

const wrapped = { wrap: true, lineNumbers: 'off', activeLine: false, whitespace: 'off' }
const family = 'Courier, "Courier New", ui-monospace, Menlo, monospace'

export async function typographyChecks(t, page, { mount, key, selection, latest, sample }) {
  const apply = (font = '', leading = '', ligatures = '') => page.evaluate(values => {
    for (const [key, value] of Object.entries(values)) {
      document.documentElement.style.setProperty('--glimpse-code-' + key, value)
    }
  }, { font, leading, ligatures })
  const check = async (selector, font, leading, ligatures) => {
    const style = await page.locator(selector).first().evaluate(el => {
      const css = getComputedStyle(el)
      return [css.fontFamily, parseFloat(css.lineHeight) / parseFloat(css.fontSize), css.fontVariantLigatures]
    })
    assert.equal(style[0], font)
    assert.ok(Math.abs(style[1] - leading) < 0.01)
    assert.equal(style[2], ligatures)
  }
  const measured = leading => page.waitForFunction(leading =>
    [...document.querySelectorAll('.cm-content')].every(node => {
      const editor = view.constructor.findFromDOM(node)
      return Math.abs(editor.defaultLineHeight - leading * parseFloat(getComputedStyle(node).fontSize)) < 0.1
    }), leading)

  await t.test('typography updates both panes without changing folds, caret, unsaved source or undo', async () => {
    await mount(sample, 'main.ts', 1901, false, 2)
    await page.evaluate(text => {
      view.dispatch({ changes: { from: 0, insert: ' ' } })
      select([[10, 7]])
      jump(undefined, false, undefined, undefined, undefined, { path: 'ref.ts', text })
    }, sample)
    await page.locator('.glimpse-reference .cm-content').focus()
    await key('Control+Alt+[')
    await key('Shift+ArrowRight')
    const before = await selection()
    const reference = await page.evaluateHandle(() =>
      view.constructor.findFromDOM(document.querySelector('.glimpse-reference .cm-content')))
    const refSelection = await reference.evaluate(ref => ref.state.selection.toJSON())
    assert.equal(await page.locator('.glimpse-fold').count(), 2)
    await check('.cm-line', 'ui-monospace, Menlo, monospace', 1.65, 'none')
    await apply(family, '1.9', 'normal')
    await measured(1.9)
    for (const host of ['.glimpse-editor', '.glimpse-reference']) {
      await check(host + ' .cm-line', family, 1.9, 'normal')
      assert.equal(await page.locator(host + ' .glimpse-fold').count(), 1)
    }
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await reference.evaluate(ref => ref.state.selection.toJSON()), refSelection)
    assert.ok(await reference.evaluate(ref => ref.hasFocus && ref.state.readOnly && view.dom.isConnected))
    await reference.dispose()
    assert.equal(await latest(), ' ' + sample)
    await page.locator('.glimpse-editor .cm-content').focus()
    await key('ControlOrMeta+z')
    assert.equal(await latest(), sample)
    await page.evaluate(() => jump())
    await page.getByRole('button', { name: 'Symbol outline' }).click()
    await check('.glimpse-symbols button', family, 1.9, 'normal')
    await apply()
  })

  await t.test('plain wrapped lines retain their logical scroll position and match live line metrics', async () => {
    const text = Array.from({ length: 300 }, (_, i) => i + ' ' + 'hello world '.repeat(12)).join('\n')
    await mount(text, 'wrap.txt', 1902, false, 4, false, false, wrapped)
    const style = await page.addStyleTag({ content: '.glimpse-editor { width: 400px; height: 300px }' })
    const anchor = () => page.evaluate(() => {
      const top = view.scrollDOM.scrollTop
      const block = view.lineBlockAtHeight(top)
      return [block.from, top - block.top]
    })
    try {
      await measured(1.65)
      await page.evaluate(() => { view.scrollDOM.scrollTop = 3540 })
      await page.waitForFunction(() => view.viewport.from > 0)
      const [from, offset] = await anchor()
      assert.ok(from > 0)
      for (const [font, leading] of [[family, 1.9], ['Monaco, ui-monospace, Menlo, monospace', 1.4],
        ['Menlo, ui-monospace, monospace', 1.65]]) {
        await apply(font, String(leading), 'none')
        await measured(leading)
        await check('.cm-line', font, leading, 'none')
        const [pos, delta] = await anchor()
        assert.equal(pos, from)
        assert.ok(Math.abs(delta - offset) < 2)
        const [actual, height, row] = await page.evaluate(pos => {
          const line = view.domAtPos(pos).node
          const element = line.nodeType === 1 ? line : line.parentElement
          return [element.closest('.cm-line').getBoundingClientRect().height, view.lineBlockAt(pos).height, view.defaultLineHeight]
        }, pos)
        assert.ok(actual > row && Math.abs(actual - height) < 1)
      }
    } finally {
      await style.evaluate(el => el.remove())
      await apply()
    }
  })

  await t.test('disk and checkpoint typography preserves active changes, collapsed lines and read-only state', async () => {
    const middle = 'unchanged\n'.repeat(32)
    for (const baseline of ['disk', 'checkpoint']) {
      await page.evaluate(props => compare(props), {
        baseline, path: 'file.ts', disk: 'old\r\n' + middle + 'before', buffer: 'new\n' + middle + 'after',
      })
      const next = page.getByRole('button', { name: 'Next change' })
      await next.press('Enter')
      const before = await page.evaluate(() => diff.state.selection.main.head)
      assert.ok(before > 0)
      await apply(family, '1.4', 'normal')
      await measured(1.4)
      for (const line of ['.cm-deletedLine', '.cm-changedLine']) await check(line, family, 1.4, 'normal')
      assert.equal(await page.locator('.cm-collapsedLines').count(), 1)
      assert.equal(await page.locator('.disk-navigation [role=status]').innerText(), 'Change 2 of 2')
      assert.ok(await next.evaluate(node => node === document.activeElement))
      assert.deepEqual(await page.evaluate(() => [diff.state.selection.main.head, diff.state.readOnly]), [before, true])
      await apply()
      await measured(1.65)
    }
    await page.evaluate(() => compare(null))
  })
}
