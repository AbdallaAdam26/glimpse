import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const source = 'function total() {\r\n\treturn 3\r\n}'
const legacy = { defaultLevel: 4, fontSize: 14 }
const display = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }
const size = node => node.evaluate(el => Number(getComputedStyle(el).tabSize))
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('live TypeScript override, inheritance and tab reset preserve actual tabs, undo and CRLF', async t => {
  const { page, click, key, editor, path, calls, errors, status } = await launch(t, source, 320, legacy)
  await page.setViewportSize({ width: 320, height: 380 })
  const original = await editor.elementHandle()
  const indent = () => editor.getByText('return', { exact: true }).evaluate(el =>
    el.getBoundingClientRect().left - el.closest('.cm-line').getBoundingClientRect().left)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  assert.equal(await size(editor), 4)
  const before = await indent()
  await click('Reading')
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const base = dialog.getByLabel('Default tab width')
  const ts = dialog.getByLabel('TypeScript tab width')
  const heading = dialog.locator('.tab-widths summary')
  await heading.evaluate(node => node.scrollIntoView({ block: 'end' }))
  await heading.focus()
  await key('Enter')
  await page.waitForFunction(() => {
    const bounds = document.querySelector('#reading .reading-content').getBoundingClientRect()
    const group = document.querySelector('#reading .tab-widths')
    return group.querySelector('summary').getBoundingClientRect().top >= bounds.top - 1 &&
      group.querySelector('select').getBoundingClientRect().bottom <= bounds.bottom + 1
  }, null, { timeout: 1500 })
  await key('Tab')
  assert.ok(await base.evaluate(el => el === document.activeElement))
  await base.selectOption('8')
  assert.equal(await size(editor), 8)
  assert.ok(await indent() > before)
  assert.equal(await ts.locator('option:checked').innerText(), 'Inherit (8)')
  await ts.selectOption('2')
  assert.equal(await size(editor), 2)
  assert.ok(await indent() < before)
  await dialog.getByLabel('JavaScript tab width').selectOption('4')
  await base.selectOption('4')
  assert.equal(await size(editor), 2)
  assert.deepEqual(await saved(page), { ...legacy, display: { ...display, tabWidths: { default: 4, typescript: 2, javascript: 4 } } })
  await ts.selectOption('')
  assert.equal(await size(editor), 4)
  assert.deepEqual(await saved(page), { ...legacy, display: { ...display, tabWidths: { default: 4, javascript: 4 } } })
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight))
  await click('Reset tab widths')
  assert.deepEqual(await saved(page), legacy)
  await click('Done')
  assert.ok(await original.evaluate(el => el.isConnected))
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await key('Control+s')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}], ['save_file', { path, original: source, text: 'export ' + source }]])
  assert.deepEqual(errors, [])
})

test('portable profiles preview, save, export and apply all overrides including explicit defaults', async t => {
  const { page, click, editor, key, errors } = await launch(t, source, 320, legacy)
  const log = await store(page, [])
  const tabWidths = { default: 8, javascript: 8, typescript: 2, python: 4, rust: 2 }
  const profile = { name: 'Code', settings: { ...legacy, display: { ...display, wrap: true, tabWidths } } }
  await page.evaluate(value => { window.incoming = value; window.exported = true }, profile)
  await click('Reading')
  await click('Profiles')
  await click('Import profile')
  const preview = page.getByRole('dialog', { name: 'Import profile' })
  const summary = 'Default 8 · JavaScript 8 · TypeScript 2 · Python 4 · Rust 2'
  await preview.getByText(summary, { exact: true }).waitFor()
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await preview.locator('dt').evaluateAll(labels =>
    labels.every(label => label.clientWidth >= 90 && label.scrollWidth <= label.clientWidth)))
  await click('Add as new')
  await page.getByText('Tab widths · ' + summary, { exact: false }).waitFor()
  assert.equal(await size(editor), 4)
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [profile] }])
  await click('Export selected')
  await page.getByText(/Exported “Code”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await click('Apply')
  assert.equal(await size(editor), 2)
  assert.deepEqual(await saved(page), profile.settings)
  await click('Done')
  await key('F8')
  await click('Isolate block')
  assert.equal(await size(page.getByLabel('Isolated source')), 2)
  await key('Escape')
  await click('Reading')
  await page.locator('#reading summary').click()
  await click('Reset tab widths')
  assert.deepEqual(await saved(page), { ...legacy, display: { ...display, wrap: true } })
  assert.deepEqual(errors, [])
})

test('invalid tab maps fail closed, empty maps compact and loaded widths follow file changes', async t => {
  const { page, editor, click, key, errors } = await start(t, source, 360, { ...legacy, display: { ...display, tabWidths: { rust: 3 } } })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  const result = await page.evaluate(async ({ display, legacy }) => {
    const { readSettings, storedSettings } = await import('/src/readerSettings.ts')
    const read = tabWidths => readSettings({ ...legacy, display: { ...display, tabWidths } })
    const invalid = [false, null, [], 8, { default: 0 }, { js: 2 }, { Rust: 4 }, { rust: '4' },
      { python: true }, { javascript: null }, { default: 2, typescript: 16 }, { toString: 4 }]
    return [invalid.every(tabs => !read(tabs)), storedSettings(read({}))]
  }, { display, legacy })
  assert.deepEqual(result, [true, legacy])
  await page.locator('#reading summary').click()
  await page.getByLabel('Default tab width').selectOption('8')
  await page.getByLabel('Python tab width').selectOption('2')
  await page.getByLabel('Rust tab width').selectOption('4')
  await click('Done')
  for (const [path, expected] of [['/tmp/a.pyi', 2], ['/tmp/b.RS', 4], ['/tmp/c.txt', 8]]) {
    await page.evaluate(path => { window.next = { path, text: '\tdata' } }, path)
    await key('Control+o')
    await editor.and(page.getByLabel(path, { exact: true })).waitFor()
    assert.equal(await size(editor), expected)
  }
  await click('Reading')
  await click('Reset')
  assert.equal(await size(editor), 4)
  assert.deepEqual(await saved(page), { defaultLevel: 3, fontSize: 14 })
  assert.deepEqual(errors, [])
})
