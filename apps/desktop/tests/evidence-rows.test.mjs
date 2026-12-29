import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 3, fontSize: 14 }
const source = ['one', 'two'].map(name => [
  'function ' + name + '() {',
  ...Array.from({ length: 12 }, (_, i) => '  ' + name + i + '()'),
  '}',
].join('\n')).join('\n')
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)
const focused = item => item.evaluate(node => node === document.activeElement)
const rows = page => page.getByRole('list', { name: 'Source evidence' }).getByRole('listitem')

test('compact evidence loads independently of Preview, expands by keyboard and resets on block or count change', async t => {
  const prefs = { ...legacy, previewLines: 1 }
  const { page, editor, click, key, calls, errors } = await launch(t, source, 360, { ...prefs, evidenceRows: 3 })
  const control = page.getByLabel('Evidence rows')
  const more = page.getByRole('button', { name: 'Show 9 more' })
  await key('F8')
  await more.waitFor()
  assert.equal(await rows(page).count(), 3)
  await more.press('Space')
  assert.equal(await rows(page).count(), 12)
  assert.ok(await focused(page.getByRole('button', { name: 'call one3, line 5' })))
  await key('Enter')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /one3/)
  await click('Next block')
  await more.waitFor()
  assert.equal(await rows(page).count(), 3)
  await more.click()
  await click('Reading')
  await page.getByRole('searchbox').fill('context rows')
  await key('Enter')
  assert.ok(await focused(control))
  assert.equal(await control.inputValue(), '3')
  await control.selectOption('10')
  assert.deepEqual(await saved(page), { ...prefs, evidenceRows: 10 })
  await click('Done')
  assert.equal(await rows(page).count(), 10)
  const twoMore = page.getByRole('button', { name: 'Show 2 more' })
  await twoMore.press('Enter')
  assert.ok(await focused(page.getByRole('button', { name: 'call two10, line 26' })))
  await page.getByRole('button', { name: 'Show fewer' }).press('Enter')
  assert.ok(await focused(twoMore))
  await click('Reading')
  await control.selectOption('5')
  assert.deepEqual(await saved(page), prefs)
  await control.selectOption('3')
  await click('Reset')
  assert.deepEqual(await saved(page), legacy)
  assert.equal(await control.inputValue(), '5')
  await click('Done')
  assert.equal(await rows(page).count(), 5)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('invalid evidence counts fall back without writes and explicit five serializes sparsely', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...legacy, evidenceRows: '3' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await page.getByLabel('Evidence rows').inputValue(), '5')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  const result = await page.evaluate(base => import('/src/readerSettings.ts').then(({ readSettings, storedSettings }) => {
    const read = evidenceRows => readSettings({ ...base, evidenceRows })
    return [
      [undefined, null, -1, false, '0', 1, 4, 5.5, 11, '5', true, [3], {}].every(value => !read(value)),
      [0, 3, 5, 10].map(value => read(value)?.evidenceRows),
      storedSettings(read(5)),
    ]
  }), legacy)
  assert.deepEqual(result, [true, [0, 3, 5, 10], legacy])
  assert.deepEqual(errors, [])
})

test('named profiles apply and export ten rows while old profiles restore five', async t => {
  const settings = { ...legacy, evidenceRows: 10 }
  const { page, key, click, errors } = await launch(t, source, 360, settings)
  const old = { name: 'Legacy', settings: legacy }
  const profile = { name: 'Review', settings }
  const log = await store(page, [old])
  await key('F8')
  await rows(page).first().waitFor()
  assert.equal(await rows(page).count(), 10)
  await click('Reading')
  await click('Profiles')
  await page.getByText(/Evidence rows · 5/).waitFor()
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Evidence rows · 10/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [old, profile] }])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Review”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  for (const entry of [old, profile]) {
    await page.getByLabel('Saved profile').selectOption(entry.name)
    await click('Apply')
    assert.deepEqual(await saved(page), entry.settings)
    await click('Done')
    assert.equal(await rows(page).count(), entry.settings.evidenceRows ?? 5)
    if (entry === old) {
      await click('Reading')
      await click('Profiles')
    }
  }
  assert.deepEqual(errors, [])
})

test('On demand keeps source links and definitions keyboard accessible and resets on navigation', async t => {
  const text = [
    'function start() {',
    '  prepare()',
    '  finish()',
    '}',
    'function finish() { return true }',
    'function empty() {}',
  ].join('\n')
  const { page, key, click, editor, calls, errors } = await launch(t, text, 960,
    { defaultLevel: 4, fontSize: 14, evidenceRows: 0 })
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const show = panel.getByRole('button', { name: 'Show source evidence (2)' })
  const hide = panel.getByRole('button', { name: 'Hide source evidence (2)' })
  const list = panel.getByRole('list', { name: 'Source evidence' })
  const highlight = editor.locator('.cm-evidenceLine')
  const active = editor.locator('.cm-activeLine')
  assert.equal(await show.getAttribute('aria-expanded'), 'false')
  assert.equal(await list.count(), 0)
  await show.press('Enter')
  assert.equal(await hide.getAttribute('aria-expanded'), 'true')
  assert.equal(await hide.getAttribute('aria-controls'), await list.getAttribute('id'))
  assert.ok(await focused(list.getByRole('button', { name: 'call prepare, line 2' })))
  assert.match(await highlight.innerText(), /prepare/)
  const second = list.getByRole('button', { name: 'call finish, line 3' })
  const definition = list.getByRole('button', { name: 'Go to definition of finish at line 5' })
  await second.hover()
  assert.equal(await highlight.innerText(), '  finish()')
  assert.match(await active.innerText(), /function start/)
  await key('Tab')
  await key('Tab')
  assert.ok(await focused(definition))
  assert.match(await highlight.innerText(), /function finish/)
  await key('Tab')
  assert.ok(await focused(hide))
  await key('Space')
  assert.ok(await focused(show))
  assert.equal(await highlight.count(), 0)
  await key('Space')
  await second.press('Enter')
  assert.equal(await active.innerText(), '  finish()')
  await definition.press('Enter')
  assert.match(await active.innerText(), /function finish/)
  await panel.getByRole('button', { name: 'Show source evidence (1)' }).waitFor()
  await panel.getByRole('button', { name: 'Back' }).press('Enter')
  await show.waitFor()
  assert.equal(await list.count(), 0)
  assert.equal(await active.innerText(), '  finish()')
  await click('Next block')
  await click('Next block')
  await panel.getByRole('button', { name: 'Show empty at line 6' }).waitFor()
  assert.equal(await panel.getByRole('button', { name: /source evidence/i }).count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('On demand saves zero and round trips through portable and named profiles at narrow width', async t => {
  const { page, key, click, errors } = await launch(t, source, 320, legacy)
  const settings = { ...legacy, evidenceRows: 0 }
  const profile = { name: 'Quiet', settings }
  const log = await store(page, [])
  await page.evaluate(value => { window.incoming = value; window.exported = true }, profile)
  await key('F8')
  await rows(page).first().waitFor()
  await click('Reading')
  await page.getByRole('searchbox').fill('on demand')
  await key('Enter')
  const control = page.getByLabel('Evidence rows')
  assert.ok(await focused(control))
  await control.selectOption({ label: 'On demand' })
  assert.deepEqual(await saved(page), settings)
  await click('Done')
  const show = page.getByRole('button', { name: 'Show source evidence (12)' })
  await show.waitFor()
  await click('Reading')
  await click('Reset')
  assert.deepEqual(await saved(page), legacy)
  await click('Profiles')
  await click('Import profile')
  const preview = page.getByRole('dialog', { name: 'Import profile' })
  await preview.getByText('On demand', { exact: true }).waitFor()
  await click('Add as new')
  await page.getByText(/Evidence rows · On demand/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [profile] }])
  await click('Export selected')
  await page.getByText(/Exported “Quiet”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await click('Apply')
  assert.deepEqual(await saved(page), settings)
  await click('Done')
  await show.waitFor()
  assert.equal(await rows(page).count(), 0)
  assert.ok(await show.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
})
