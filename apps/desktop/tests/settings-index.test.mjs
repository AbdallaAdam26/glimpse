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
