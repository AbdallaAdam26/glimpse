import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 16, smartPairs: true }
const standard = { outline: '1', summary: '2', preview: '3', source: '4', nextBlock: 'j', previousBlock: 'k', browseBlocks: 'b' }
const custom = { outline: 'o', summary: 's', preview: 'p', source: '0', nextBlock: 'k', previousBlock: 'j', browseBlocks: 'g' }
const text = 'function first() {\n  return 1\n}\nfunction second() {\n  return 2\n}'
const writes = page => page.evaluate(() => window.preferences.slice(1))
const focused = locator => locator.evaluate(el => el === document.activeElement)

test('keyboard drafts allow swaps, reject invalid keys and update hints only on Apply', async t => {
  const { page, editor, click, key, status, errors } = await launch(t, text, 320, legacy)
  await page.setViewportSize({ width: 320, height: 420 })
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const toggle = dialog.getByRole('button', { name: 'Reading keys' })
  const apply = dialog.getByRole('button', { name: 'Apply keys' })
  const field = label => dialog.getByRole('textbox', { name: label + ' key', exact: true })
  const source = page.locator('[data-level="4"]')
  await key('g')
  await status('Unsaved')
  await click('Reading')
  await dialog.getByRole('searchbox').fill('F6 shortcuts')
  await key('Enter')
  assert.ok(await focused(toggle))
  await key('Space')
  await key('Tab')
  assert.ok(await focused(field('Outline')))
  await key('o')
  for (const invalid of ['', 'P', '!', 'zz', 'ß']) {
    await field('Summary').fill(invalid)
    assert.ok(await apply.isDisabled())
    assert.equal(await field('Summary').getAttribute('aria-invalid'), 'true')
  }
  await field('Summary').fill('s')
  await field('Preview').fill('p')
  await field('Source').fill('0')
  await field('Next block').fill('k')
  await dialog.getByRole('alert').getByText(/different key/).waitFor()
  assert.ok(await apply.isDisabled())
  assert.ok(await dialog.getByRole('alert').evaluate(element => {
    const viewport = element.closest('.reading-content').getBoundingClientRect()
    const error = element.getBoundingClientRect()
    return error.top >= viewport.top && error.bottom <= viewport.bottom
  }))
  await field('Previous block').fill('j')
  await field('Browse block summaries').fill('g')
  assert.deepEqual(await writes(page), [])
  assert.equal(await source.getAttribute('aria-keyshortcuts'), '4')
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  await apply.press('Enter')
  assert.ok(await focused(toggle))
  assert.deepEqual(await writes(page), [['save_reader_settings', { settings: { ...legacy, readingKeys: custom } }]])
  assert.equal(await source.getAttribute('aria-keyshortcuts'), '0')
  await click('Done')
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), text)
  await key('g')
  assert.equal(await editor.innerText(), 'g' + text)
  await key('ControlOrMeta+z')
  await key('F6')
  await key('g')
  await page.getByRole('dialog', { name: 'Block summaries' }).waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('loaded keys drive F6, palette labels and search while reset omits defaults', async t => {
  const { page, click, key, editor, errors } = await launch(t, text, 800, { ...legacy, readingKeys: custom })
  await key('F6')
  await key('s')
  await editor.locator('.glimpse-fold').first().waitFor()
  await key('0')
  await key('k')
  await editor.locator('.cm-activeLine').filter({ hasText: 'second' }).waitFor()
  await key('ArrowUp')
  await editor.locator('.cm-activeLine').filter({ hasText: 'first' }).waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  await key('Control+k')
  const input = page.getByRole('combobox')
  const options = page.getByRole('option')
  for (const [binding, label] of Object.entries({
    O: 'Symbol outline', S: 'Summary', P: 'Preview', 0: 'Source', K: 'Next block', J: 'Previous block',
    G: 'Browse block summaries', Space: 'Toggle fold',
  })) {
    await input.fill('f6 ' + binding.toLowerCase())
    assert.deepEqual(await options.locator('> bdi').allTextContents(), [label])
    assert.equal(await options.locator('kbd').innerText(), 'F6 ' + binding)
  }
  await input.fill('F6 B')
  assert.equal(await options.count(), 0)
  await key('Escape')
  await click('Reading')
  await click('Reading keys')
  await page.getByLabel('Next block key').fill('x')
  await click('Done')
  assert.deepEqual(await writes(page), [])
  await click('Reading')
  await click('Reading keys')
  assert.equal(await page.getByLabel('Next block key').inputValue(), 'k')
  await click('Reset keys')
  assert.deepEqual(await writes(page), [['save_reader_settings', { settings: legacy }]])
  await click('Done')
  await editor.focus()
  await key('F6')
  await key('b')
  await page.getByRole('dialog', { name: 'Block summaries' }).waitFor()
  assert.deepEqual(errors, [])
})

test('malformed layouts fail closed and old profiles use sparse default keys', async t => {
  const { page, click, errors } = await start(t, '', 360, { ...legacy, readingKeys: null })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  const result = await page.evaluate(async ({ legacy, standard }) => {
    const { readSettings, storedSettings } = await import('/src/readerSettings.ts')
    const invalid = [null, false, [], {}, { ...standard, extra: 'x' }]
    for (const action of Object.keys(standard)) {
      const partial = { ...standard }
      delete partial[action]
      invalid.push(partial)
    }
    for (const key of ['j', '!', 'A', 'ab', 'π', ' ', '', null, 1]) invalid.push({ ...standard, outline: key })
    return [
      invalid.every(readingKeys => !readSettings({ ...legacy, readingKeys })),
      readSettings(legacy).readingKeys,
      storedSettings(readSettings({ ...legacy, readingKeys: standard })),
    ]
  }, { legacy, standard })
  assert.deepEqual(result, [true, standard, legacy])
  assert.deepEqual(await writes(page), [])
  assert.deepEqual(errors, [])
})

test('applying and exporting a named profile preserves its complete layout', async t => {
  const { page, click, errors } = await start(t, '', 360, legacy)
  const profile = { name: 'Navigation', settings: { ...legacy, readingKeys: custom } }
  const log = await store(page, [profile])
  await page.evaluate(() => { window.exported = true })
  await click('Reading')
  await click('Profiles')
  await page.getByText(/Reading keys · Outline O .*Browse block summaries G/).waitFor()
  await click('Export selected')
  await page.getByText(/Exported/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await click('Apply')
  assert.deepEqual(await writes(page), [['save_reader_settings', { settings: profile.settings }]])
  await click('Reading keys')
  assert.equal(await page.getByLabel('Outline key').inputValue(), 'o')
  await click('Reset')
  assert.deepEqual((await writes(page)).at(-1), ['save_reader_settings', { settings: { defaultLevel: 3, fontSize: 14 } }])
  assert.deepEqual(errors, [])
})
