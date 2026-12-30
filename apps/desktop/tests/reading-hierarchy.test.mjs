import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const focused = locator => locator.evaluate(el => el === document.activeElement)
const exposed = locator => locator.evaluate(el => {
  const box = el.getBoundingClientRect()
  const panel = el.closest('dialog').getBoundingClientRect()
  return box.top >= panel.top && box.bottom <= panel.bottom &&
    el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
})

for (const mode of ['dark', 'light']) test(`Reading keeps common settings in reach and focus visible in ${mode}`, async t => {
  const { page, key, click, errors } = await launch(t, 'const value = 1', 320,
    { defaultLevel: 3, fontSize: 14 }, { mode, dark: {}, light: {} })
  await click('Reading')
  assert.equal(await page.locator('html').getAttribute('data-theme'), mode)
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const search = dialog.getByRole('searchbox')
  const appearance = dialog.getByRole('button', { name: 'Appearance' })
  const local = dialog.getByLabel('Local explanations only')
  assert.ok(await focused(dialog.getByLabel('Default level')))
  for (const control of [search, dialog.getByLabel('Preview lines'), dialog.getByLabel('Text size'), appearance]) {
    assert.ok(await exposed(control), String(control))
  }
  for (const width of [1120, 768, 320]) {
    await page.setViewportSize({ width, height: 540 })
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.ok(await exposed(appearance))
  }
  for (let i = 0; i < 40 && !await focused(local); i++) {
    await key('Tab')
    const active = dialog.locator(':focus')
    assert.ok(await exposed(active), await active.evaluate(el => el.outerHTML))
  }
  assert.ok(await focused(local))
  assert.ok(await exposed(search))
  await key('Control+f')
  await search.fill('local-only')
  await key('Enter')
  assert.ok(await focused(local))
  await key('Space')
  assert.ok(await local.isChecked())
  await key('Escape')
  assert.ok(await focused(search))
  await search.fill('privacy')
  assert.ok(await local.isChecked())
  await key('Escape')
  await key('Escape')
  assert.ok(await focused(page.getByRole('button', { name: 'Reading', exact: true })))
  assert.deepEqual(await page.evaluate(() => window.preferences.slice(1)), [])
  assert.deepEqual(errors, [])
})

test('Appearance opens directly from the initial Reading view without changing preferences', async t => {
  const { page, key, click, errors } = await launch(t, 'const value = 1', 1120, { defaultLevel: 3, fontSize: 14 })
  await click('Reading')
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const appearance = dialog.getByRole('button', { name: 'Appearance' })
  const box = await appearance.boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('dialog', { name: 'Appearance' }).waitFor()
  await key('Escape')
  await click('Reading')
  assert.ok(await focused(dialog.getByLabel('Default level')))
  await key('Escape')
  assert.deepEqual(await page.evaluate(() => window.preferences.slice(1)), [])
  assert.deepEqual(errors, [])
})

test('Reading search reaches either end of filtered controls and keeps Done in reach', async t => {
  const { page, key, click, errors } = await launch(t, 'const value = 1', 320, { defaultLevel: 3, fontSize: 14 })
  await page.setViewportSize({ width: 320, height: 540 })
  await click('Reading')
  const panel = page.getByRole('dialog', { name: 'Reading settings' })
  const done = panel.getByRole('button', { name: 'Done' })
  assert.ok(await exposed(done))
  await key('Control+f')
  const search = panel.getByRole('searchbox')
  await search.fill('typography')
  await key('ArrowDown')
  assert.ok(await focused(panel.getByLabel('Font family')))
  await key('Control+f')
  await key('ArrowUp')
  const ligatures = panel.getByLabel('Ligatures')
  assert.ok(await focused(ligatures))
  assert.ok(await ligatures.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2))
  await key('Escape')
  assert.ok(await focused(search))
  await search.fill('no-such-setting')
  await key('ArrowDown')
  assert.ok(await focused(search))
  await key('Escape')
  await panel.getByRole('button', { name: 'Reading keys' }).focus()
  assert.ok(await exposed(done))
  await done.press('Enter')
  assert.ok(await focused(page.getByRole('button', { name: 'Reading', exact: true })))
  assert.deepEqual(await page.evaluate(() => window.preferences.slice(1)), [])
  assert.deepEqual(errors, [])
})

test('save failures stay visible at every section and remain described after closing', async t => {
  const { page, click } = await launch(t, 'const value = 1', 320, { defaultLevel: 3, fontSize: 14 })
  await click('Reading')
  await page.evaluate(() => { window.failSave = true })
  const dialog = page.locator('#reading')
  await dialog.getByLabel('Default level').selectOption('4')
  const retry = dialog.getByRole('button', { name: 'Retry save' })
  await retry.waitFor()
  for (const [width, height] of [[320, 320], [680, 540], [1152, 800]]) {
    await page.setViewportSize({ width, height })
    for (const section of ['General', 'Connections']) {
      if (width < 680) await dialog.getByRole('combobox', { name: 'Section', exact: true }).selectOption({ label: section })
      else await click(section)
      assert.ok(await exposed(retry))
      assert.ok(await exposed(dialog.getByRole('button', { name: 'Done' })))
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
    }
  }
  await click('Done')
  await dialog.waitFor({ state: 'detached' })
  assert.match(await page.locator('#settings-error').textContent(), /Couldn’t save settings/)
})
