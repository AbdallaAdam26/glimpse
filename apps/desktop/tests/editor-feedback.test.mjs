import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

for (const mode of ['dark', 'light']) {
  test('compact Find and Replace fields distinguish hover and focus in ' + mode, async t => {
    const { page, click, key } = await launch(t, 'const value = 1', 320,
      { defaultLevel: 4, fontSize: 14 }, { mode, dark: {}, light: {} })
    await click('Find')
    await page.locator('.replace-toggle').click()
    await key('Tab')
    for (const name of ['search', 'replace']) {
      const field = page.locator('.cm-search input[name=' + name + ']')
      const border = () => field.evaluate(node => getComputedStyle(node).borderColor)
      await page.mouse.move(1, 1)
      const idle = await border()
      await field.hover()
      assert.notEqual(await border(), idle)
      await field.focus()
      assert.equal(await field.evaluate(node => getComputedStyle(node).outlineStyle), 'solid')
      await key('Tab')
      await page.mouse.move(1, 1)
      assert.equal(await border(), idle)
    }
  })
}

test('the reading level highlight moves with the source on the first frame', async t => {
  const { page } = await launch(t, 'function get() { return 1 }', 720)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const levels = page.locator('.glimpse-levels')
  const colors = await levels.evaluate(async group => {
    const [preview, source] = [...group.querySelectorAll('button')].slice(-2)
    const fill = button => getComputedStyle(button).backgroundColor
    const selected = fill(preview)
    const idle = fill(source)
    source.click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return { selected, idle, source: fill(source), preview: fill(preview) }
  })
  assert.notEqual(colors.idle, colors.selected)
  assert.equal(colors.source, colors.selected)
  assert.equal(colors.preview, colors.idle)
})
