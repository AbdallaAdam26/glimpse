import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, launch } from './fixture.mjs'
import { setup } from './appearanceFixture.mjs'

const source = ['function title(name: string) {', '  const text = name.trim()', '  if (!text) return "Untitled"',
  '  return format(text)', '}', '', 'function format(text: string) {', '  return text.toUpperCase()', '}'].join('\n')

async function withRecovery(t, mode) {
  const app = await setup(t, { mode, dark: {}, light: {} }, 320)
  const { page, key, editor } = app
  await page.evaluate(text => {
    window.next.text = text
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => cmd === 'load_recovery'
      ? Promise.resolve({ revision: 'prior', text: 'const prior = true', savedAt: 1700000000000 })
      : invoke(cmd, args)
  }, source)
  await key('Control+o')
  await editor.waitFor(initialLoad)
  const notice = page.locator('.notice').filter({ hasText: 'Recovery draft available' })
  await notice.waitFor()
  return { ...app, notice }
}

test('narrow Appearance reclaims the hidden recovery notice and summary space, then restores both on Escape', async t => {
  const { page, key, editor, open, dialog, notice, writes, errors } = await withRecovery(t, 'dark')
  const summary = page.locator('.block-summary button')
  await summary.waitFor()
  const original = await editor.elementHandle()
  await open()
  for (const [width, height] of [[320, 540], [360, 640], [760, 580]]) {
    await page.setViewportSize({ width, height })
    const pane = await dialog.locator('.studio').boundingBox()
    const code = await page.locator('.cm-scroller').boundingBox()
    assert.ok(Math.abs(code.y + code.height - pane.y) < 1, 'source should meet the studio at ' + width)
    const fifth = await editor.locator('.cm-line').nth(4).boundingBox()
    assert.ok(fifth.y + fifth.height <= pane.y)
    assert.ok(await dialog.locator('.studio').evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  await key('Escape')
  await notice.getByRole('button', { name: 'Dismiss' }).waitFor()
  assert.ok(await summary.isVisible())
  assert.ok(await original.evaluate(el => el.isConnected))
  assert.equal((await editor.locator('.cm-line').allTextContents()).join('\n'), source)
  assert.ok(await page.getByRole('button', { name: 'Reading', exact: true }).evaluate(el => el === document.activeElement))
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})

test('a live file preview resizes from wide to short without losing the draft, validation or footer actions', async t => {
  const { page, key, open, dialog, notice, field, writes, errors } = await withRecovery(t, 'light')
  await page.setViewportSize({ width: 1120, height: 690 })
  await open()
  const studio = dialog.locator('.studio')
  const button = name => dialog.getByRole('button', { name, exact: true })
  const code = await page.locator('.workspace').boundingBox()
  assert.ok(Math.abs(code.x + code.width - (await studio.boundingBox()).x) < 1)
  assert.ok(await button('Compare').isDisabled())
  await button('Dark').hover()
  await button('Dark').click()
  await page.setViewportSize({ width: 320, height: 420 })
  assert.ok(await studio.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth))
  await button('Compare').press('Space')
  assert.ok(await button('Apply').isDisabled())
  await key('Enter')
  assert.equal(await button('Dark').getAttribute('aria-pressed'), 'true')
  await field('Keyword').fill('#123')
  assert.ok(await dialog.locator('.palette-fields').evaluate(el => el.scrollTop > 0))
  await dialog.getByRole('alert').waitFor()
  assert.ok(await button('Apply').isDisabled())
  await button('Cancel').focus()
  assert.ok(await button('Cancel').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  await key('Enter')
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await notice.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})

test('live palette switches repaint the selected mode and actions in the same frame', async t => {
  const { page, open, dialog, key, editor } = await withRecovery(t, 'dark')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 720, height: 813 })
  await open()
  const colors = await dialog.evaluate(async node => {
    const light = node.querySelector('.studio-mode button:nth-child(2)')
    light.click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    const paint = selector => getComputedStyle(node.querySelector(selector))
    return {
      active: getComputedStyle(light).backgroundColor,
      previous: paint('.studio-mode button').backgroundColor,
      compare: paint('.studio-compare').color,
      icon: paint('.studio-mode button[aria-pressed=true] svg').color,
    }
  })
  assert.equal(colors.active, 'rgb(255, 255, 255)')
  assert.equal(colors.previous, 'rgba(0, 0, 0, 0)')
  assert.equal(colors.compare, colors.icon)
  await key('Escape')
  await editor.waitFor()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
})

test('a hidden expanded diagram yields the entire preview area after resizing', async t => {
  const { page, click, key, dialog, open } = await withRecovery(t, 'dark')
  await page.setViewportSize({ width: 720, height: 813 })
  await key('F8')
  await click('Diagram')
  await click('Expand diagram')
  await open()
  for (const width of [720, 1280, 720, 320]) {
    await page.setViewportSize({ width, height: 813 })
    const pane = await dialog.locator('.studio').boundingBox()
    const source = await page.locator('.source-split').boundingBox()
    if (width <= 760) {
      assert.ok(source.height > 0)
      assert.ok(Math.abs(source.y + source.height - pane.y) < 1)
    }
  }
  await key('Escape')
  await click('Restore diagram size')
  await page.getByRole('button', { name: 'Expand diagram' }).waitFor()
})

test('folded code changes palette alongside the preview', async t => {
  const { page, click } = await launch(t, source, 720, { defaultLevel: 2, fontSize: 14 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const fold = page.locator('.glimpse-fold').first()
  await fold.waitFor()
  await click('Reading')
  await click('Appearance')
  await page.getByRole('button', { name: 'Light', exact: true }).waitFor()
  const painted = await fold.evaluate(async marker => {
    document.querySelector('.studio-mode button:nth-child(2)').click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return getComputedStyle(marker).backgroundColor
  })
  assert.equal(painted, 'rgb(243, 244, 246)')
})
