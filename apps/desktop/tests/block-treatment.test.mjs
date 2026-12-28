import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 3, fontSize: 14 }
const control = page => page.getByRole('combobox', { name: 'Block treatment' })

test('block treatment rejects unknown values without persisting fallback settings', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...legacy, blockTreatment: 'Minimal' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await control(page).inputValue(), 'minimal')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  const invalid = await page.evaluate(async base => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return [null, false, 1, ' guides', 'constructor', '__proto__', {}, ['minimal']]
      .filter(blockTreatment => readSettings({ ...base, blockTreatment }))
  }, legacy)
  assert.deepEqual(invalid, [])
  assert.deepEqual(errors, [])
})

test('profiles preview, save, export and restore block treatments with sparse defaults', async t => {
  const old = { name: 'Legacy', settings: legacy }
  const profile = { name: 'Review', settings: { ...legacy, blockTreatment: 'bordered' } }
  const { page, click, errors } = await start(t, '', 320, profile.settings)
  const log = await store(page, [old])
  await click('Reading')
  assert.equal(await control(page).inputValue(), 'bordered')
  await click('Profiles')
  await page.getByText(/Block treatment · Minimal/).waitFor()
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Block treatment · Bordered/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [old, profile] }])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Review”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  for (const entry of [old, profile]) {
    await page.getByLabel('Saved profile').selectOption(entry.name)
    await click('Apply')
    assert.equal(await control(page).inputValue(), entry.settings.blockTreatment ?? 'minimal')
    assert.deepEqual(await page.evaluate(() => window.preferences.at(-1)[1].settings), entry.settings)
    if (entry === old) await click('Profiles')
  }
  await click('Reset')
  assert.equal(await control(page).inputValue(), 'minimal')
  assert.deepEqual(await page.evaluate(() => window.preferences.at(-1)[1].settings), legacy)
  assert.deepEqual(errors, [])
})
