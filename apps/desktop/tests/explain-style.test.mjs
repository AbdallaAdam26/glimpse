import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 2, fontSize: 16, contextSide: 'left' }
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('Explain style defaults to Editorial and preserves older preferences when changed', async t => {
  const { page, click, errors } = await start(t, '', 320, legacy)
  await click('Reading')
  const style = page.getByRole('combobox', { name: 'Explain style', exact: true })
  assert.equal(await style.inputValue(), 'editorial')
  const search = page.getByRole('searchbox', { name: 'Search reading settings' })
  await search.fill('interactive')
  await style.selectOption('interactive')
  assert.match(await page.locator('#explain-style-hint').innerText(), /simulated example/)
  assert.deepEqual(await saved(page), { ...legacy, explainStyle: 'interactive' })
  await search.fill('')
  await style.selectOption('visual')
  assert.deepEqual(await saved(page), { ...legacy, explainStyle: 'visual' })
  await style.selectOption('editorial')
  assert.deepEqual(await saved(page), legacy)
  assert.deepEqual(errors, [])
})

test('saved styles reload, travel with profiles and reset to Editorial', async t => {
  const current = { ...legacy, explainStyle: 'visual' }
  const { page, click, errors } = await start(t, '', 940, current)
  const log = await store(page, [{ name: 'Old', settings: legacy }])
  await click('Reading')
  const style = page.getByRole('combobox', { name: 'Explain style', exact: true })
  assert.equal(await style.inputValue(), 'visual')
  await click('Profiles')
  await page.getByText('Explain style · Editorial').waitFor()
  await page.getByLabel('New profile name').fill('Diagrams')
  await click('Save current')
  await page.getByText('Explain style · Visual').waitFor()
  assert.deepEqual((await log()).at(-1)[1].profiles.at(-1), { name: 'Diagrams', settings: current })
  await page.getByLabel('Saved profile').selectOption('Old')
  await click('Apply')
  assert.equal(await style.inputValue(), 'editorial')
  await style.selectOption('interactive')
  await click('Reset')
  assert.equal(await style.inputValue(), 'editorial')
  assert.equal((await saved(page)).explainStyle, undefined)
  assert.deepEqual(errors, [])
})
