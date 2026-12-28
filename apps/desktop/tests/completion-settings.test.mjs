import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 14, smartPairs: true }
const enabled = { ...legacy, localCompletions: true }
const toggle = page => page.getByRole('checkbox', { name: 'Local completions' })
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('only literal true enables local completions and invalid settings never rewrite preferences', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...legacy, localCompletions: false })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await toggle(page).isChecked(), false)
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.ok(await page.evaluate(async settings => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return [null, false, 1, 0, 'true', [], {}].every(localCompletions => !readSettings({ ...settings, localCompletions }))
  }, legacy))
  assert.deepEqual(errors, [])
})

test('profiles retain opt-in independently of pairs and omit it on disable, legacy apply and reset', async t => {
  const { page, click, key, errors } = await launch(t, 'const item = 1', 320, enabled)
  const old = { name: 'Legacy', settings: legacy }
  const profile = { name: 'Editing', settings: enabled }
  const log = await store(page, [old])
  await click('Reading')
  const checkbox = toggle(page)
  assert.ok(await checkbox.isChecked())
  await checkbox.press('Space')
  assert.deepEqual(await saved(page), legacy)
  await key('Space')
  assert.deepEqual(await saved(page), enabled)
  await click('Profiles')
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Local completions · On/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [old, profile] }])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Editing”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await page.getByLabel('Saved profile').selectOption(old.name)
  await page.getByText(/Local completions · Off/).waitFor()
  await click('Apply')
  assert.deepEqual(await saved(page), legacy)
  assert.equal(await checkbox.isChecked(), false)
  await click('Profiles')
  await page.getByLabel('Saved profile').selectOption(profile.name)
  await click('Apply')
  assert.ok(await checkbox.isChecked())
  assert.deepEqual(await saved(page), enabled)
  await click('Reset')
  assert.equal(await checkbox.isChecked(), false)
  assert.deepEqual(await saved(page), { defaultLevel: 3, fontSize: 14 })
  assert.deepEqual(errors, [])
})
