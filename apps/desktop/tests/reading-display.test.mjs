import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 16 }
const standard = { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }
const custom = { wrap: true, lineNumbers: 'relative', activeLine: false, whitespace: 'all' }
const text = 'const first = 1  \r\nconst second = 2\r\nconst third = 3'

function controls(page) {
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  return {
    dialog, wrap: dialog.getByLabel('Wrap long lines'), numbers: dialog.getByLabel('Line numbers'),
    active: dialog.getByLabel('Highlight active line'), whitespace: dialog.getByLabel('Whitespace'),
    saved: () => page.evaluate(() => window.preferences.at(-1)),
  }
}

test('legacy settings gain complete display options and omit them again at defaults', async t => {
  const { page, click, key, errors } = await start(t, text, 360, legacy)
  const { dialog, wrap, numbers, active, whitespace, saved } = controls(page)
  await click('Reading')
  assert.equal(await numbers.inputValue(), 'absolute')
  assert.equal(await whitespace.inputValue(), 'off')
  assert.equal(await active.isChecked(), true)
  assert.equal(await wrap.isChecked(), false)
  await wrap.focus()
  await key('Space')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: { ...legacy, display: { ...standard, wrap: true } } }])
  await numbers.selectOption('relative')
  await active.uncheck()
  await whitespace.selectOption('all')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: { ...legacy, display: custom } }])
  await numbers.selectOption('absolute')
  await active.check()
  await wrap.uncheck()
  await whitespace.selectOption('off')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: legacy }])
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  assert.deepEqual(errors, [])
})

test('live display changes and reset keep the editor, active level, source and undo history', async t => {
  const { page, editor, click, key, status, calls, errors } = await launch(t, text, 360, { ...legacy, display: custom })
  const { wrap, numbers, active, whitespace, saved } = controls(page)
  const initial = await editor.elementHandle()
  const gutter = page.locator('.cm-lineNumbers')
  await editor.locator('.cm-highlightSpace').first().waitFor()
  assert.ok(await editor.evaluate(el => el.classList.contains('cm-lineWrapping')))
  assert.equal(await editor.locator('.cm-activeLine').count(), 0)
  await key('ArrowDown')
  assert.deepEqual(await gutter.locator('.cm-gutterElement:visible').allTextContents(), ['1', '2', '1'])
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await click('Reading')
  assert.ok(await wrap.isChecked())
  assert.equal(await numbers.inputValue(), 'relative')
  assert.equal(await whitespace.inputValue(), 'all')
  assert.equal(await active.isChecked(), false)
  await whitespace.selectOption('trailing')
  await editor.locator('.cm-trailingSpace').waitFor()
  await numbers.selectOption('off')
  await gutter.waitFor({ state: 'hidden' })
  await active.check()
  await editor.locator('.cm-activeLine').waitFor()
  await wrap.uncheck()
  assert.ok(await editor.evaluate(el => !el.classList.contains('cm-lineWrapping')))
  await page.getByLabel('Text size').selectOption('21')
  const display = { ...standard, lineNumbers: 'off', whitespace: 'trailing' }
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: { defaultLevel: 4, fontSize: 21, display } }])
  await click('Reset')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: { defaultLevel: 3, fontSize: 14 } }])
  await click('Done')
  await gutter.waitFor()
  assert.equal(await editor.locator('.cm-trailingSpace, .cm-highlightSpace').count(), 0)
  assert.ok(await initial.evaluate(el => el === document.querySelector('.cm-content')))
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
  assert.match(await editor.innerText(), /export const second/)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('invalid, incomplete or extended display settings fail as a unit without writing defaults', async t => {
  const { page, click, errors } = await start(t, text, 720, { ...legacy, display: { wrap: true } })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await page.getByLabel('Text size').inputValue(), '14')
  assert.equal(await controls(page).wrap.isChecked(), false)
  const rejected = await page.evaluate(async ({ legacy, standard }) => {
    const { readSettings } = await import('/src/readerSettings.ts')
    const invalid = [null, false, [], {}, { ...standard, wrap: 1 }, { ...standard, activeLine: 'true' },
      { ...standard, lineNumbers: 'Relative' }, { ...standard, whitespace: 'spaces' }, { ...standard, extra: true }]
    for (const cursorStyle of [null, false, 1, '', 'standard', 'Wide', 'constructor', ['wide']]) invalid.push({ ...standard, cursorStyle })
    for (const readingWidth of [null, false, '80', 0, 81, 100.5, 121, [120]]) invalid.push({ ...standard, readingWidth })
    for (const key of Object.keys(standard)) {
      const partial = { ...standard }
      delete partial[key]
      invalid.push(partial)
    }
    return invalid.every(display => !readSettings({ ...legacy, display })) &&
      !readSettings({ ...legacy, display: standard, extra: 'unknown' })
  }, { legacy, standard })
  assert.ok(rejected)
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})

test('late display preferences apply without replacing edits and failed saves retry the same snapshot', async t => {
  const { page, editor, click, status, errors } = await launch(t, text, 800, 'pending')
  const { numbers, dialog, saved } = controls(page)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await page.evaluate(value => window.loaded(value), { ...legacy, display: custom })
  await editor.locator('.cm-highlightSpace').first().waitFor()
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '3')
  await click('Reading')
  await page.evaluate(() => { window.failSave = true })
  await numbers.selectOption('off')
  await dialog.getByRole('alert').waitFor()
  assert.equal(await page.locator('.cm-lineNumbers').count(), 0)
  await page.evaluate(() => { window.failSave = false })
  await click('Retry save')
  await dialog.getByRole('alert').waitFor({ state: 'hidden' })
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: {
    ...legacy, display: { ...custom, lineNumbers: 'off' },
  } }])
  await click('Done')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('explicit display defaults compact on save and controls stay reachable in a short window', async t => {
  const { page, click, key, errors } = await launch(t, text, 360, { ...legacy, display: standard })
  await page.setViewportSize({ width: 360, height: 360 })
  await click('Reading')
  const { dialog, saved } = controls(page)
  await dialog.getByLabel('Default level').selectOption('2')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: { defaultLevel: 2, fontSize: 16 } }])
  const done = dialog.getByRole('button', { name: 'Done' })
  for (const label of ['Preview lines', 'Font family', 'Text size', 'Line spacing', 'Ligatures', 'Line numbers',
    'Whitespace', 'Reading width', 'Cursor appearance', 'Wrap long lines', 'Highlight active line']) {
    await key('Tab')
    assert.ok(await dialog.getByLabel(label).evaluate(el => el === document.activeElement), label)
  }
  await key('Tab')
  assert.ok(await dialog.locator('.tab-widths summary').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Symbol breadcrumbs').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Block summaries').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Summary placement').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('File summaries').evaluate(el => el === document.activeElement && !el.checked))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Trade-off hints').evaluate(el => el === document.activeElement && el.checked))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Evidence rows').evaluate(el => el === document.activeElement && el.value === '5'))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Context side').evaluate(el => el === document.activeElement && el.value === 'right'))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Explanation size').evaluate(el => el === document.activeElement && el.value === '13'))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Local explanations only').evaluate(el => el === document.activeElement && !el.checked))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Peek insights').evaluate(el => el === document.activeElement && el.checked))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Block treatment').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Focus dimming').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Auto-close pairs').evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Local completions').evaluate(el => el === document.activeElement && !el.checked))
  await key('Tab')
  assert.ok(await dialog.getByRole('button', { name: 'Reading keys' }).evaluate(el => el === document.activeElement))
  await key('Tab')
  assert.ok(await dialog.getByRole('button', { name: 'OpenCode Go' }).evaluate(el => el === document.activeElement))
  for (let i = 0; i < 3; i++) await key('Tab')
  assert.ok(await done.evaluate(el => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight))
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('keyboard cursor choices update the live caret and preserve edits, position and undo', async t => {
  const { page, editor, key, click, status, errors, calls } = await launch(t, text, 360, legacy)
  const initial = await editor.elementHandle()
  const { dialog, saved } = controls(page)
  const cursor = dialog.getByLabel('Cursor appearance')
  await key('ArrowRight')
  await page.keyboard.insertText('x')
  await status('Unsaved')
  await click('Reading')
  assert.equal(await cursor.inputValue(), '')
  await cursor.focus()
  for (const [cursorStyle, edge] of [['wide', 'borderLeftWidth'], ['underline', 'borderBottomWidth']]) {
    if (cursorStyle === 'wide') await key('w')
    else await cursor.selectOption(cursorStyle)
    assert.equal(await cursor.inputValue(), cursorStyle)
    const caret = page.locator('[data-cursor-style="' + cursorStyle + '"] .cm-cursor')
    await caret.waitFor({ state: 'attached' })
    assert.ok(await caret.evaluate((el, edge) => parseFloat(getComputedStyle(el)[edge]) > 1, edge))
    assert.deepEqual(await saved(), ['save_reader_settings', { settings: { ...legacy, display: { ...standard, cursorStyle } } }])
  }
  await cursor.selectOption('')
  assert.equal(await cursor.inputValue(), '')
  assert.deepEqual(await saved(), ['save_reader_settings', { settings: legacy }])
  await click('Done')
  assert.equal(await page.locator('[data-cursor-style]').count(), 0)
  assert.ok(await initial.evaluate(el => el === document.querySelector('.cm-content')))
  await editor.focus()
  assert.match(await editor.innerText(), /^cxonst/)
  assert.equal(await editor.evaluate(el => {
    const range = getSelection().getRangeAt(0).cloneRange()
    range.setStart(el, 0)
    return range.toString()
  }), 'cx')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
