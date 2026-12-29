import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const source = [
  "import { audit } from './logger'",
  "import { format as show } from './presentation'",
  'function publish() { audit() } function display() { return show() }',
].join('\r\n')

test('Imports filters by block, symbol, alias and specifier and jumps both ways in read-only source', async t => {
  const { page, browse, mode, key, editor, dialog, input, rows, active, calls, errors } = await openBlockPicker(t, source, true)
  await page.setViewportSize({ width: 320, height: 420 })
  await browse()
  assert.ok(await mode('Summaries').isChecked())
  await key('Tab')
  await key('ArrowLeft')
  assert.ok(await mode('Imports').isChecked())
  assert.deepEqual(await rows.locator('> bdi').allInnerTexts(), ['publish → audit', 'display → format as show'])
  assert.deepEqual(await rows.locator('.symbol-location').allInnerTexts(), ['Import L1', 'Import L2'])
  await key('Shift+Tab')
  for (const query of ['display', 'format', 'show', './presentation']) {
    await input.fill(query)
    assert.equal(await rows.count(), 1)
    assert.equal(await rows.locator('small').innerText(), './presentation · Block L3')
  }
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  await active.filter({ hasText: 'import { format' }).waitFor()
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await browse()
  await mode('Imports').click()
  await input.fill('show')
  await key('Tab')
  assert.ok(await mode('Imports').evaluate(el => document.activeElement === el))
  await key('Shift+Enter')
  await active.filter({ hasText: 'function display' }).waitFor()
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'function display() { return show() }')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('five views fit a narrow picker and unsaved Python imports use the current declaration', async t => {
  const code = [
    'from .helpers import format as show',
    'def read(raw):',
    '    if not raw: return None',
    '    return decode(raw)',
    'def decode(raw): return show(raw)',
  ].join('\n')
  const { page, key, browse, mode, dialog, input, active, calls, errors } = await openBlockPicker(t, code, false, '/demo/read.py')
  await page.setViewportSize({ width: 320, height: 420 })
  await page.keyboard.insertText('# draft\n')
  await browse()
  await mode('Imports').click()
  assert.equal(await dialog.getByRole('radio').count(), 5)
  await input.fill('decode .helpers')
  assert.ok(await dialog.getByRole('option').evaluate(el => {
    const box = el.getBoundingClientRect()
    const list = el.parentElement.getBoundingClientRect()
    return box.top >= list.top && box.bottom <= list.bottom
  }))
  await key('Shift+Enter')
  await active.filter({ hasText: 'def decode' }).waitFor()
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'def decode(raw): return show(raw)')
  await browse()
  await mode('Imports').click()
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('removing import uses closes the picker and rejects a stale declaration jump', async t => {
  const { browse, mode, editor, dialog, input, active, errors } = await openBlockPicker(t, source)
  await browse()
  await mode('Imports').click()
  await editor.evaluate(async (node, search) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    view.dispatch({ changes: { from: view.state.doc.line(3).from, to: view.state.doc.length, insert: 'function display() {}' } })
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
  }, await input.elementHandle())
  await dialog.waitFor({ state: 'hidden' })
  assert.match(await active.innerText(), /import \{ audit/)
  await browse()
  assert.equal(await mode('Imports').count(), 0)
  assert.deepEqual(errors, [])
})

test('Rust import rows jump to use without reading the sibling file', async t => {
  const text = 'mod helper;\nuse self::helper::run;\nfn start() { run(); }'
  const { browse, mode, rows, input, active, calls, errors } = await openBlockPicker(t, text, false, '/demo/main.rs')
  await browse()
  await mode('Imports').click()
  await input.fill('start self::helper')
  await rows.click()
  await active.filter({ hasText: 'use self::helper::run;' }).waitFor()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
