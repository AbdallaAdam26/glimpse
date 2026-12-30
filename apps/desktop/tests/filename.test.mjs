import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

for (const mode of ['source', 'text', 'breadcrumbs', 'quiet']) {
  test('the title retains the filename ending in ' + mode, async t => {
    const file = 'resolveCustomerAccountPermissionsForDepartment02.' + (mode === 'text' ? 'txt' : 'ts')
    const path = '/tmp/Project/' + file
    const { page, editor, key, errors } = await start(t, 'function total() {\n  return 42\n}', 720,
      { defaultLevel: 4, fontSize: 14, symbolBreadcrumbs: mode === 'breadcrumbs' })
    await page.evaluate(path => { window.next.path = path }, path)
    await key('Control+o')
    await editor.waitFor()
    await key('ArrowDown')
    await page.keyboard.insertText(' ')
    if (mode === 'quiet') {
      await key('Control+k')
      await page.getByRole('combobox').fill('Enter distraction-free mode')
      await page.getByRole('option').first().click()
      await page.locator('[data-quiet]').waitFor()
    }
    if (mode === 'breadcrumbs') await page.locator('.symbol-trail').waitFor()
    const label = page.locator('.filepath strong')
    const pathButton = page.getByRole('button', { name: 'Full path for ' + file })
    assert.equal(await label.textContent(), file)
    for (const width of [320, 460, 600, 640, 720, 1120]) {
      await page.setViewportSize({ width, height: 480 })
      await page.mouse.move(10, 420)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.ok(await label.evaluate(el => {
        const range = document.createRange()
        const end = el.querySelector('bdi')?.lastChild ?? el.firstChild
        range.setStart(end, end.length - 6)
        range.setEnd(end, end.length)
        const tail = range.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        return tail.width > 0 && tail.left >= box.left && tail.right <= box.right + 1 &&
          el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth
      }), String(width))
      if (mode === 'quiet') continue
      const original = await label.boundingBox()
      await pathButton.hover()
      assert.deepEqual(await label.boundingBox(), original)
      const background = () => pathButton.evaluate(el => getComputedStyle(el).backgroundColor)
      const hover = await background()
      await page.mouse.down()
      assert.notEqual(await background(), hover)
      await page.mouse.up()
      const detail = page.getByRole('region', { name: 'Full file path' })
      await detail.waitFor()
      assert.equal(await detail.textContent(), path)
      await key('Escape')
      assert.ok(await pathButton.evaluate(el => el === document.activeElement))
      await editor.focus()
    }
    assert.deepEqual(errors, [])
  })
}
