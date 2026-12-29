import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'
import { openReferenceWorkspace, source } from './referenceFixture.mjs'

const base = { defaultLevel: 4, fontSize: 14 }
const text = 'function read(value) {\n  if (!value) return null\n  return JSON.parse(value)\n}'
const size = locator => locator.evaluate(el => getComputedStyle(el).fontSize)
const control = page => page.getByRole('combobox', { name: 'Explanation size' })
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('search and keyboard resize live local explanations and branch prose alone at narrow width', async t => {
  const { page, key, editor, click, calls, errors } = await launch(t, text, 320, base)
  await key('F8')
  const panel = page.locator('#context')
  const summary = panel.locator('.block-explanation [data-insight]').first()
  const citation = panel.locator('.block-explanation .source-link small').first()
  const code = editor.locator('.cm-line').first()
  assert.equal(await size(summary), '13px')
  const unchanged = await Promise.all([size(citation), size(code)])
  await click('Reading')
  await key('Control+f')
  await page.getByRole('searchbox').fill('f8 prose')
  await key('Enter')
  const choice = control(page)
  assert.ok(await choice.evaluate(el => document.activeElement === el))
  await key('2')
  assert.equal(await choice.inputValue(), '20')
  assert.deepEqual(await saved(page), { ...base, explanationSize: 20 })
  assert.equal(await size(summary), '20px')
  assert.deepEqual(await Promise.all([size(citation), size(code)]), unchanged)
  assert.ok(await page.locator('#reading').evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('Done')
  await panel.getByText('Strengths', { exact: true }).click()
  assert.equal(await size(panel.locator('[data-insight=strength]').first()), '20px')
  assert.ok(await panel.locator('.block-explanation').evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('Diagram')
  await click('Flow')
  await click('if (!value), line 2')
  const detail = panel.locator('.branch-details')
  const snippet = detail.locator('code')
  const jump = detail.getByRole('button')
  const original = await Promise.all([size(snippet), size(jump)])
  assert.equal(await size(detail.locator('p')), '20px')
  await click('Reading')
  await choice.selectOption('12')
  assert.equal(await size(detail.locator('p')), '12px')
  assert.deepEqual(await Promise.all([size(snippet), size(jump)]), original)
  await click('Reset')
  assert.equal(await size(detail.locator('p')), '13px')
  assert.equal(await choice.inputValue(), '13')
  assert.deepEqual(await saved(page), { defaultLevel: 3, fontSize: 14 })
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('inline summaries retain their size when F8 prose is enlarged', async t => {
  const { page, click, key, errors } = await launch(t, text, 360, { ...base, summaryPlacement: 'inline' })
  const widget = page.locator('.glimpse-inline-summary')
  const original = await size(widget)
  await click('Reading')
  await control(page).selectOption('19')
  await click('Done')
  assert.equal(await size(widget), original)
  await key('F8')
  assert.equal(await size(page.locator('.block-explanation [data-insight]').first()), '19px')
  assert.deepEqual(errors, [])
})

test('resizing imported insights leaves the source excerpt, line links and read count intact', async t => {
  const target = { relativePath: 'lib.ts', text: 'export ' + text.replace('read', 'helper') }
  const { primary, key, click, page, peek, requests, errors } = await openReferenceWorkspace(t, 1100, 'api.ts', source, target)
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  await click('Peek work')
  const insight = peek.locator('[data-insight]').first()
  const snippet = peek.locator('.peek-line code').first()
  const line = peek.locator('.source-link small').first()
  assert.equal(await size(insight), '13px')
  const original = await Promise.all([size(snippet), size(line)])
  await click('Reading')
  await control(page).selectOption('18')
  assert.equal(await size(insight), '18px')
  assert.deepEqual(await Promise.all([size(snippet), size(line)]), original)
  assert.equal((await requests('peek_workspace_import')).length, 1)
  assert.deepEqual(errors, [])
})

test('profiles load, save, export and apply independent explanation sizes and compact explicit defaults', async t => {
  const large = { ...base, explanationSize: 17 }
  const old = { name: 'Legacy', settings: base }
  const profile = { name: 'Large', settings: large }
  const { page, click, errors } = await start(t, '', 360, large)
  const log = await store(page, [old])
  const root = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--glimpse-explanation-size'))
  await click('Reading')
  assert.equal(await root(), '17px')
  await click('Profiles')
  await page.getByText(/Explanation size · 13 px/).waitFor()
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Explanation size · 17 px/).waitFor()
  assert.deepEqual((await log()).at(-1)[1].profiles, [old, profile])
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Large”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await page.getByLabel('Saved profile').selectOption(old.name)
  await click('Apply')
  assert.equal(await root(), '13px')
  assert.deepEqual(await saved(page), base)
  await click('Profiles')
  await page.getByLabel('Saved profile').selectOption(profile.name)
  await click('Apply')
  assert.equal(await root(), '17px')
  assert.deepEqual(await saved(page), large)
  assert.deepEqual(errors, [])
})

test('malformed explanation sizes fall back without a write and only whole pixels from 12 to 20 load', async t => {
  const { page, click, errors } = await start(t, '', 320, { ...base, explanationSize: 12.5 })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await control(page).inputValue(), '13')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.ok(await page.evaluate(async base => {
    const { readSettings, storedSettings } = await import('/src/readerSettings.ts')
    const read = explanationSize => readSettings({ ...base, explanationSize })
    for (let size = 12; size <= 20; size++) {
      const settings = read(size)
      if (settings?.explanationSize !== size) return false
      const stored = storedSettings(settings)
      if (size === 13 ? 'explanationSize' in stored : stored.explanationSize !== size) return false
    }
    return [11, 21, 12.5, '13', null, undefined, false, {}, []].every(value => !read(value))
  }, base))
  assert.deepEqual(errors, [])
})
