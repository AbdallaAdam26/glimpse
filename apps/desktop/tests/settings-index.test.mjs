import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './appearanceFixture.mjs'

test('section navigation, search and palette previews preserve the applied theme until Apply', async t => {
  const { page, click, key, color, writes, errors } = await setup(t, { mode: 'dark', dark: {}, light: {} })
  await page.setViewportSize({ width: 1120, height: 800 })
  await click('Reading')
  const panel = page.getByRole('dialog', { name: 'Reading settings' })
  const index = panel.getByRole('navigation', { name: 'Settings sections' })
  await index.getByRole('button', { name: 'Privacy' }).click()
  assert.ok(await panel.getByRole('heading', { name: 'Privacy' }).evaluate(node => document.activeElement === node))
  await key('Tab')
  assert.ok(await panel.getByLabel('Local explanations only').evaluate(node => document.activeElement === node))
  await key('Control+f')
  await page.keyboard.insertText('font')
  assert.equal(await index.count(), 0)
  await key('Escape')
  await index.waitFor()
  await click('Appearance')
  const themes = page.getByRole('group', { name: 'Theme previews' })
  await themes.getByRole('button', { name: 'Ink Blue' }).click()
  assert.equal(await color('bg'), '#101928')
  await click('Cancel')
  assert.equal(await color('bg'), '#111316')
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})

test('connection controls load on demand and forget unfinished credentials when settings close', async t => {
  const { page, click, key, errors } = await setup(t, { mode: 'dark', dark: {}, light: {} })
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.statusChecks = 0
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd !== 'go_status') return invoke(cmd, args)
      window.statusChecks++
      return Promise.resolve({ connected: false, sessionId: null })
    }
  })
  await click('Reading')
  await click('Connections')
  assert.equal(await page.evaluate(() => window.statusChecks), 0)
  await click('OpenCode Go')
  const field = page.locator('.go-settings input[type=password]')
  await field.fill('synthetic-value')
  await key('Escape')
  await page.locator('#reading').waitFor({ state: 'hidden' })
  await click('Reading')
  await click('OpenCode Go')
  assert.equal(await field.inputValue(), '')
  assert.equal(await page.evaluate(() => window.statusChecks), 2)
  assert.deepEqual(errors, [])
})

test('compact section selector tracks jumps and yields to the sidebar after resizing', async t => {
  const { page, click, key, errors } = await setup(t, undefined, 320)
  await click('Reading')
  const dialog = page.locator('#reading')
  const nav = dialog.getByRole('navigation', { name: 'Settings sections' })
  const selector = nav.getByRole('combobox', { name: 'Section' })
  assert.equal(await selector.locator('option').count(), 9)
  assert.ok(await nav.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.equal(await nav.getByRole('button').count(), 0)
  await selector.selectOption({ label: 'Code & editing' })
  const heading = dialog.getByRole('heading', { name: 'Code & editing' })
  assert.ok(await heading.evaluate(el => document.activeElement === el))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Block treatment').evaluate(el => document.activeElement === el))
  await page.setViewportSize({ width: 680, height: 540 })
  assert.equal(await selector.count(), 0)
  assert.equal(await nav.getByRole('button', { name: 'Code & editing' }).getAttribute('aria-current'), 'location')
  await page.setViewportSize({ width: 320, height: 540 })
  assert.equal(await selector.locator('option:checked').textContent(), 'Code & editing')
  await key('Control+f')
  await page.keyboard.insertText('font')
  assert.equal(await nav.count(), 0)
  await key('Escape')
  await selector.waitFor()
  assert.deepEqual(errors, [])
})

test('Settings paints the current section on the first frame with motion enabled', async t => {
  const { page, click } = await setup(t, { mode: 'dark', dark: {}, light: {} }, 720)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 720, height: 813 })
  await click('Reading')
  const sections = page.getByRole('navigation', { name: 'Settings sections' })
  const general = sections.getByRole('button', { name: 'General' })
  const selected = await general.evaluate(node => getComputedStyle(node).backgroundColor)
  const moves = await sections.evaluate(async nav => {
    const buttons = [...nav.querySelectorAll('button')]
    const results = []
    for (const button of buttons.slice(1).reverse()) {
      button.click()
      await new Promise(resolve => requestAnimationFrame(resolve))
      results.push([button.textContent, button.getAttribute('aria-current'), getComputedStyle(button).backgroundColor])
    }
    return results
  })
  for (const [name, current, color] of moves) {
    assert.equal(current, 'location', name)
    assert.equal(color, selected, name)
  }
})
