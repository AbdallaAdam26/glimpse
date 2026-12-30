import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

test('The command marker follows the keyboard while the pointer rests on another row', async t => {
  const { page, key } = await start(t, '', 360)
  await key('Control+k')
  const input = page.getByRole('combobox')
  const options = page.getByRole('option')
  const marker = row => row.evaluate(el => getComputedStyle(el).boxShadow)
  await options.nth(1).hover()
  assert.notEqual(await marker(options.first()), await marker(options.nth(1)))
  await key('ArrowDown')
  await options.first().hover()
  assert.equal(await input.getAttribute('aria-activedescendant'), await options.nth(1).getAttribute('id'))
  assert.equal(await marker(options.first()), 'none')
  assert.notEqual(await marker(options.nth(1)), 'none')
  await key('End')
  assert.equal(await options.last().getAttribute('aria-selected'), 'true')
  assert.notEqual(await marker(options.last()), 'none')
  await key('Escape')
  await page.locator('.picker').waitFor({ state: 'hidden' })
})

test('Forced colors keep keyboard focus and selection visible without shadows', async t => {
  const { page, key } = await start(t, '', 720)
  await page.emulateMedia({ forcedColors: 'active' })
  if (!await page.evaluate(() => matchMedia('(forced-colors: active)').matches)) {
    return t.skip('Forced colors unavailable in this engine')
  }
  await key('Control+k')
  const input = page.getByRole('combobox')
  const selected = page.locator('.picker [aria-selected=true]')
  await key('ArrowDown')
  for (const control of [input, selected]) {
    const outline = await control.evaluate(el => getComputedStyle(el).outlineStyle)
    assert.notEqual(outline, 'none')
  }
})

test('Command categories stay searchable without repeating the title', async t => {
  const { page, key } = await start(t, '', 960)
  await key('Control+k')
  const input = page.getByRole('combobox')
  const commands = page.getByRole('option')
  for (const [category, title] of [['Files', 'Find in Files'], ['Settings', 'Reading settings']]) {
    await input.fill(category)
    const row = commands.filter({ hasText: title })
    await row.hover()
    assert.equal(await row.locator('small').count(), 0)
  }
  assert.equal(await commands.filter({ hasText: 'Appearance' }).locator('small').textContent(), 'Settings')
})

test('Closing the welcome palette restores a usable keyboard target', async t => {
  const { page, key } = await start(t, '', 720)
  const commands = page.getByRole('button', { name: 'Commands' })
  const close = page.getByRole('button', { name: 'Close picker' })
  await key('Control+k')
  await close.waitFor()
  await key('Escape')
  assert.ok(await commands.evaluate(el => el === document.activeElement))
  await page.locator('.open-file').focus()
  await key('Control+k')
  await close.click()
  assert.ok(await page.locator('.open-file').evaluate(el => el === document.activeElement))
  await commands.click()
  await close.click()
  assert.ok(await commands.evaluate(el => el === document.activeElement))
})

test('File commands keep a consistent row height and return focus to the toolbar after a click', async t => {
  const { page, key, editor } = await start(t, 'fn main() {}', 720)
  await key('Control+o')
  await editor.waitFor()
  const commands = page.getByRole('button', { name: 'Commands' })
  await commands.click()
  const rows = page.getByRole('option')
  await rows.first().waitFor()
  const heights = await rows.evaluateAll(items => items.map(el => el.getBoundingClientRect().height))
  assert.ok(heights.length > 10)
  assert.deepEqual([...new Set(heights)], [28])
  await key('Escape')
  assert.ok(await commands.evaluate(el => el === document.activeElement))
})
