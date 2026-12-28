import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { store } from './profileFixture.mjs'
import { link, setup } from './referenceFixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 14 }
const standard = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }
const control = page => page.getByRole('combobox', { name: 'Reading width' })
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

async function viewport(editor, columns) {
  const size = await editor.evaluate(el => {
    const scroller = el.closest('.cm-scroller')
    const frame = scroller.closest('.cm-editor').getBoundingClientRect()
    const rect = scroller.getBoundingClientRect()
    const gutter = scroller.querySelector('.cm-gutters').getBoundingClientRect()
    const context = document.createElement('canvas').getContext('2d')
    const style = getComputedStyle(el)
    context.font = style.fontSize + ' ' + style.fontFamily
    return {
      margin: frame.width - rect.width,
      offset: rect.left - frame.left - (frame.right - rect.right),
      columns: (rect.width - gutter.width) / context.measureText('0').width,
    }
  })
  assert.ok(Math.abs(size.offset) < 2, JSON.stringify(size))
  if (columns) {
    assert.ok(size.margin > 10 && Math.abs(size.columns - columns) < 6, JSON.stringify(size))
  } else assert.ok(Math.abs(size.margin) < 2, JSON.stringify(size))
}

test('width is independent of wrapping and preserves dirty source and undo', async t => {
  const text = 'const words = "' + 'wide '.repeat(60) + '"'
  const { page, editor, click, calls, status, errors } = await launch(t, text, 1440, legacy)
  const width = control(page)
  const scroller = page.locator('.cm-scroller')
  const line = editor.locator('.cm-line')
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  const single = (await line.boundingBox()).height
  await click('Reading')
  assert.equal(await width.inputValue(), '')
  await viewport(editor)
  for (const columns of [80, 100, 120]) {
    await width.selectOption(String(columns))
    assert.deepEqual(await saved(page), { ...legacy, display: { ...standard, readingWidth: columns } })
    await viewport(editor, columns)
  }
  assert.ok(await scroller.evaluate(el => { el.scrollLeft = 120; return el.scrollLeft > 0 }))
  const wrap = page.getByLabel('Wrap long lines')
  await wrap.check()
  assert.ok((await line.boundingBox()).height > single)
  await width.selectOption('')
  assert.deepEqual(await saved(page), { ...legacy, display: { ...standard, wrap: true } })
  await viewport(editor)
  await wrap.uncheck()
  assert.deepEqual(await saved(page), legacy)
  await click('Done')
  assert.equal(await editor.innerText(), 'export ' + text)
  await click('Undo')
  await status('Saved')
  assert.equal(await editor.innerText(), text)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('each split centers independently and fits stacked narrow panes without remounting', async t => {
  const { page, click, primary, reference, peek, selected, errors } = await setup(t, 2600)
  await click('Peek work')
  await link(peek).click()
  assert.equal(await selected(), 'helper')
  await click('Close context')
  const editors = [primary, reference]
  const mounted = await Promise.all(editors.map(editor => editor.elementHandle()))
  await click('Reading')
  await control(page).selectOption('80')
  for (const editor of editors) await viewport(editor, 80)
  await click('Done')
  await page.setViewportSize({ width: 1440, height: 720 })
  const handle = page.getByRole('separator', { name: 'Resize source and reference' })
  await handle.press('End')
  await viewport(primary, 80)
  await viewport(reference)
  await handle.press('Home')
  await viewport(primary)
  await viewport(reference, 80)
  await page.setViewportSize({ width: 360, height: 720 })
  await click('Reading')
  await control(page).selectOption('120')
  await click('Done')
  await page.locator('.split-handle[aria-orientation=horizontal]').waitFor()
  for (const editor of editors) await viewport(editor)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  for (const node of mounted) assert.ok(await node.evaluate(el => el.isConnected))
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  await click('Close reference')
  await primary.waitFor()
  assert.deepEqual(errors, [])
})

test('loaded width survives tab reset and profile export, and applying it preserves folds', async t => {
  const source = 'function skim() {\n  return 42\n}'
  const display = { ...standard, readingWidth: 80, cursorStyle: 'wide' }
  const profile = { name: 'Skim', settings: { ...legacy, display } }
  const { page, editor, click, errors } = await launch(t, source, 1280,
    { ...legacy, display: { ...display, tabWidths: { default: 8 } } })
  const log = await store(page, [])
  await viewport(editor, 80)
  await click('Summary')
  const fold = editor.locator('.glimpse-fold')
  await fold.waitFor()
  await click('Reading')
  await page.locator('#reading summary').click()
  await click('Reset tab widths')
  assert.deepEqual(await saved(page), profile.settings)
  await click('Profiles')
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Reading width · 80 columns/).waitFor()
  await page.getByText(/Cursor appearance · Wide/).waitFor()
  await page.evaluate(() => { window.exported = true })
  await click('Export selected')
  await page.getByText(/Exported “Skim”/).waitFor()
  assert.deepEqual((await log()).at(-1), ['export_reader_profile', { profile }])
  await click('Back')
  await click('Reset')
  assert.equal(await control(page).inputValue(), '')
  assert.equal(await page.getByLabel('Cursor appearance').inputValue(), '')
  await viewport(editor)
  await click('Profiles')
  await click('Apply')
  await viewport(editor, 80)
  assert.deepEqual(await saved(page), profile.settings)
  await click('Done')
  assert.equal(await fold.count(), 1)
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
  assert.deepEqual(errors, [])
})
