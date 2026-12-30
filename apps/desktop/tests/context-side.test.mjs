import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 14 }
const left = { ...legacy, contextSide: 'left' }
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('Context opens on the saved side and profiles preserve only an explicit left preference', async t => {
  const { page, key, click, errors } = await launch(t, 'function value() { return 42 }', 1000, left)
  const old = { name: 'Legacy', settings: legacy }
  const profile = { name: 'Left panel', settings: left }
  const log = await store(page, [old])
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const startX = (await page.locator('.workspace').boundingBox()).x
  const evidence = panel.getByRole('list', { name: 'Source evidence' })
  await panel.getByRole('button', { name: 'Show source evidence (1)' }).press('Enter')
  await evidence.getByRole('button', { name: 'return 42, line 1' }).waitFor()
  assert.equal((await panel.boundingBox()).x, startX)
  await click('Reading')
  const side = page.getByLabel('Context side')
  assert.equal(await side.inputValue(), 'left')
  await click('Profiles')
  await page.getByText(/Context side · Right/).waitFor()
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Context side · Left/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [old, profile] }])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Left panel”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await page.getByLabel('Saved profile').selectOption(old.name)
  await click('Apply')
  assert.deepEqual(await saved(page), legacy)
  assert.ok((await panel.boundingBox()).x > startX)
  await click('Profiles')
  await page.getByLabel('Saved profile').selectOption(profile.name)
  await click('Apply')
  assert.equal((await panel.boundingBox()).x, startX)
  assert.deepEqual(await saved(page), left)
  await side.selectOption('right')
  assert.deepEqual(await saved(page), legacy)
  await side.selectOption('left')
  await click('Reset')
  assert.equal(await side.inputValue(), 'right')
  assert.deepEqual(await saved(page), { defaultLevel: 3, fontSize: 14 })
  assert.deepEqual(errors, [])
})

test('explicit right and malformed Context sides are rejected without writing defaults', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...legacy, contextSide: 'right' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await page.getByLabel('Context side').inputValue(), 'right')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.ok(await page.evaluate(async base => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return ['right', 'Left', 'left ', null, undefined, 0, false, {}, []]
      .every(contextSide => !readSettings({ ...base, contextSide }))
  }, legacy))
  assert.deepEqual(errors, [])
})
