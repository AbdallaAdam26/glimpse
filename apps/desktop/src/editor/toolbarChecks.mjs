import assert from 'node:assert/strict'

export async function toolbarChecks(t, page, { mount, sample, key }) {
  const tools = page.getByRole('group', { name: 'Editor actions' })
  const buttons = tools.getByRole('button')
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
      assert.equal(await buttons.count(), 8)
      for (const name of ['Symbol outline', 'Summary', 'Preview', 'Source', 'Fold all', 'Find', 'Undo', 'Redo']) {
        const button = tools.getByRole('button', { name, exact: true })
        assert.ok(await button.isVisible(), name)
        assert.equal(await button.isDisabled(), locked && ['Undo', 'Redo'].includes(name))
      }
      await page.evaluate(() => view.focus())
      await key('F6')
      for (const level of ['4', '3', '2', '1']) {
        await key(level)
        const active = tools.locator('[aria-pressed=true]')
        assert.equal(await active.getAttribute('aria-keyshortcuts'), level)
        assert.match(await active.getAttribute('title'), /F6 to navigate/)
        assert.ok(await active.locator('span').isVisible())
        assert.deepEqual(await layout(), { width: 320, rows: 1, fits: true })
      }
    })
  }

  await t.test('Toolbar shows all wide labels and wraps without clipping at double text size', async () => {
    await mount(sample, 'wide.ts', 'toolbar-wide', false, 4)
    await resize(840)
    assert.deepEqual(await layout(), { width: 840, rows: 1, fits: true })
    assert.deepEqual(await tools.locator('.glimpse-levels span:visible').allTextContents(),
      ['Outline', 'Summary', 'Preview', 'Source'])
    await resize(320)
    await buttons.evaluateAll(nodes => nodes.forEach(el => { el.style.fontSize = '24px' }))
    const zoomed = await layout()
    assert.ok(zoomed.rows > 1 && zoomed.fits, JSON.stringify(zoomed))
  })
}
