import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 3, fontSize: 14 }
const source = [
  'function total(net: number) {',
  '  if (!net) return 0',
  '  const tax = fee(net)',
  '  const extra = 2',
  '  const amount = net + tax',
  '  log(amount)',
  '  return amount + extra',
  '}',
].join('\n')
const control = page => page.getByRole('combobox', { name: 'Preview lines' })
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('Preview lines validates integers only, falls back without writing and compacts explicit defaults', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...legacy, previewLines: '5' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await control(page).inputValue(), '3')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  const results = await page.evaluate(base => import('/src/readerSettings.ts').then(({ readSettings, storedSettings }) => {
    const read = previewLines => readSettings({ ...base, previewLines })
    return [
      [0, 6, -1, 2.5, '3', null, true, [], {}].every(value => !read(value)),
      [1, 2, 3, 4, 5].map(value => read(value)?.previewLines),
      storedSettings(read(3)),
    ]
  }), legacy)
  assert.deepEqual(results, [true, [1, 2, 3, 4, 5], legacy])
  assert.deepEqual(errors, [])
})

test('keyboard changes update only Preview folds and preserve the open editor, dirty text and undo', async t => {
  const prefs = { ...legacy, smartPairs: true }
  const { page, click, key, editor, status, calls, errors } = await launch(t, source, 320, prefs)
  const mounted = await editor.elementHandle()
  const lines = editor.locator('.cm-line')
  assert.equal(await lines.count(), 5)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await click('Reading')
  const select = control(page)
  assert.equal(await select.inputValue(), '3')
  await key('Tab')
  assert.ok(await select.evaluate(el => document.activeElement === el))
  await key('1')
  assert.deepEqual(await saved(page), { ...prefs, previewLines: 1 })
  assert.equal(await lines.count(), 3)
  assert.match(await lines.first().innerText(), /export function total/)
  assert.match(await lines.last().innerText(), /}/)
  await select.selectOption('5')
  assert.equal(await lines.count(), 7)
  assert.deepEqual(await saved(page), { ...prefs, previewLines: 5 })
  await click('Done')
  await click('Source')
  await click('Reading')
  await select.selectOption('3')
  assert.deepEqual(await saved(page), prefs)
  assert.equal(await editor.innerText(), 'export ' + source)
  await click('Done')
  await click('Summary')
  const summary = await editor.innerText()
  await click('Reading')
  await select.selectOption('2')
  assert.equal(await editor.innerText(), summary)
  await click('Done')
  await click('Preview')
  assert.equal(await lines.count(), 4)
  await click('Reading')
  await click('Reset')
  assert.deepEqual(await saved(page), legacy)
  assert.equal(await lines.count(), 5)
  await click('Done')
  assert.ok(await mounted.evaluate(el => el.isConnected))
  await click('Undo')
  await status('Saved')
  await click('Source')
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('named profiles save, export and reapply the count while legacy profiles restore three', async t => {
  const settings = { ...legacy, previewLines: 4 }
  const { page, click, editor, errors } = await launch(t, source, 360, settings)
  const old = { name: 'Legacy', settings: legacy }
  const profile = { name: 'Review', settings }
  const log = await store(page, [old])
  const lines = editor.locator('.cm-line')
  assert.equal(await lines.count(), 6)
  await click('Reading')
  await click('Profiles')
  await page.getByText(/Preview lines · 3/).waitFor()
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Preview lines · 4/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [old, profile] }])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Review”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  for (const entry of [old, profile]) {
    await page.getByLabel('Saved profile').selectOption(entry.name)
    await click('Apply')
    assert.deepEqual(await saved(page), entry.settings)
    assert.equal(await lines.count(), (entry.settings.previewLines ?? 3) + 2)
    if (entry === old) await click('Profiles')
  }
  assert.deepEqual(errors, [])
})
