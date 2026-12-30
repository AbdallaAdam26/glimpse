import assert from 'node:assert/strict'

export async function toolbarChecks(t, page, { mount, sample, key }) {
  const tools = page.getByRole('group', { name: 'Editor actions' })
  const buttons = tools.getByRole('button')
  const levels = tools.locator('[data-level]')
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
  const positions = () => levels.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().left))
  const label = () => tools.locator('.glimpse-levels span:visible').allTextContents()
  const resize = width => page.locator('.glimpse-editor').evaluate((el, px) => { el.style.width = px + 'px' }, width)
  const layout = () => tools.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    const controls = [...el.querySelectorAll('button')]
    return {
      width: bounds.width,
      rows: new Set(controls.map(node => node.getBoundingClientRect().top)).size,
      fits: controls.every(node => {
        const box = node.getBoundingClientRect()
        return box.width >= 24 && box.height >= 24 && box.left >= bounds.left && box.right <= bounds.right &&
          box.bottom <= bounds.bottom && node.scrollWidth <= node.clientWidth
      }),
    }
  })

  for (const locked of [false, true]) {
    await t.test('320px toolbar keeps all levels and actions together, read-only=' + locked, async () => {
      await mount(sample, 'toolbar.ts', 'toolbar-' + locked, false, 4, false, false, undefined, undefined, locked)
      await resize(320)
      assert.equal(await buttons.count(), 6)
      for (const name of ['Symbol outline', 'Summary', 'Preview', 'Source', 'Fold all', 'Find']) {
        const button = tools.getByRole('button', { name, exact: true })
        assert.ok(await button.isVisible(), name)
        assert.equal(await button.isDisabled(), false)
        if (name === 'Fold all' || name === 'Find') assert.ok((await button.getAttribute('title')).startsWith(name))
      }
      await page.evaluate(() => view.focus())
      await key('F6')
      const keys = await positions()
      for (const level of ['4', '3', '2', '1']) {
        await key(level)
        const active = tools.locator('[aria-pressed=true]')
        assert.equal(await active.getAttribute('aria-keyshortcuts'), level)
        assert.match(await active.getAttribute('title'), /F6 to navigate/)
        assert.ok(await active.locator('span').isVisible())
        assert.deepEqual(await positions(), keys)
        assert.equal((await label()).length, 1)
        assert.deepEqual(await layout(), { width: 320, rows: 1, fits: true })
      }
    })

    await t.test('Enlarged tools keep related actions together, read-only=' + locked, async () => {
      await mount(sample, 'large.ts', 'large-' + locked, false, 4)
      await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: ' ' } }))
      if (locked) await page.evaluate(() => lock(true))
      await resize(320)
      await page.evaluate(() => view.focus())
      await key('F6')
      await key('2')
      for (const size of [14, 24, 28]) {
        await buttons.evaluateAll((nodes, px) => nodes.forEach(el => { el.style.fontSize = px + 'px' }), size)
        const rows = await buttons.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().top))
        assert.deepEqual(await layout(), { width: 320, rows: size === 14 ? 1 : 2, fits: true })
        assert.equal(rows[4], rows[5])
        assert.equal(rows[6], rows[7])
        assert.equal(rows[4] > rows[3], size > 14)
        assert.ok(await levels.nth(1).evaluate(button => {
          const label = button.querySelector('span')
          const group = button.parentElement
          return button.matches(':focus-visible') && label.scrollWidth <= label.clientWidth &&
            label.getBoundingClientRect().left > group.lastElementChild.getBoundingClientRect().right &&
            label.getBoundingClientRect().right <= group.getBoundingClientRect().right
        }))
      }
      for (let i = 0; i < 3; i++) await key(tab)
      const firstAction = tools.getByRole('button', { name: locked ? 'Fold all' : 'Undo', exact: true })
      assert.ok(await firstAction.evaluate(el => el.matches(':focus-visible')))
      await key('Escape')
      assert.ok(await page.evaluate(() => view.hasFocus))
    })
  }

  await t.test('History controls appear together on first edit and follow undo, redo and source lock', async () => {
    await mount(sample, 'history.ts', 'history-tools', false, 4)
    await resize(320)
    const undo = tools.getByRole('button', { name: 'Undo' })
    const redo = tools.getByRole('button', { name: 'Redo' })
    const persistentTools = () => tools.getByRole('button', { name: /^(Fold all|Find)$/ })
      .evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()))
    const anchored = await persistentTools()
    assert.equal(anchored.length, 2)
    const before = await positions()
    assert.equal(await undo.count(), 0)
    assert.equal(await redo.count(), 0)
    await page.evaluate(() => view.focus())
    await key('x')
    assert.equal(await buttons.count(), 8)
    assert.deepEqual(await layout(), { width: 320, rows: 1, fits: true })
    assert.deepEqual(await positions(), before)
    assert.deepEqual(await persistentTools(), anchored)
    assert.ok(await redo.isDisabled())
    await undo.click()
    assert.ok(await undo.isDisabled())
    await redo.click()
    assert.ok(await redo.isDisabled())
    await page.evaluate(() => lock(true))
    assert.ok(await undo.isDisabled() && await redo.isDisabled())
    await page.evaluate(() => lock(false))
    assert.ok(await undo.isEnabled())
    assert.deepEqual(await page.evaluate(() => sourceState()), ['x' + sample, 1, 0])
  })

  await t.test('Compact level names follow hover and keyboard focus without switching levels', async () => {
    await mount(sample, 'compact.ts', 'toolbar-compact', false, 4)
    await resize(320)
    const keys = await positions()
    const summary = levels.nth(1)
    const background = () => summary.evaluate(el => getComputedStyle(el).backgroundColor)
    const idle = await background()
    await summary.hover()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const hovered = await background()
    assert.notEqual(hovered, idle)
    assert.deepEqual(await label(), ['Summary'])
    await page.mouse.down()
    assert.notEqual(await background(), hovered)
    await page.mouse.up()
    assert.equal(await summary.getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await positions(), keys)
    await page.evaluate(() => view.focus())
    await key('F6')
    await key(tab)
    assert.deepEqual(await label(), ['Preview'])
    assert.equal(await summary.getAttribute('aria-pressed'), 'true')
    await page.mouse.move(0, 0)
    await key('Escape')
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.deepEqual(await label(), ['Summary'])
  })

  await t.test('Toolbar shows all wide labels and wraps without clipping at double text size', async () => {
    await mount(sample, 'wide.ts', 'toolbar-wide', false, 4)
    for (const width of [720, 1120]) {
      await resize(width)
      assert.deepEqual(await layout(), { width, rows: 1, fits: true })
      assert.deepEqual(await label(), ['Outline', 'Summary', 'Preview', 'Source'])
    }
    await resize(320)
    await buttons.evaluateAll(nodes => nodes.forEach(el => { el.style.fontSize = '24px' }))
    const zoomed = await layout()
    assert.ok(zoomed.rows > 1 && zoomed.fits, JSON.stringify(zoomed))
  })
}
