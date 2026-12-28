import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const title = 'Browse block summaries'
const focused = locator => locator.evaluate(el => el === document.activeElement)
const sample = [
  'function read(id: string) {',
  '  if (!id) return null',
  '  return lookup(id)',
  '}',
  'function count() {',
  '  return 42',
  '}',
].join('\r\n')

async function setup(t, text = sample, locked = false, path = '/tmp/sample.ts') {
  const app = await openReader(t, path, text, locked)
  const { page, command } = app
  const dialog = page.getByRole('dialog', { name: 'Block summaries' })
  const search = dialog.getByRole('combobox')
  const rows = dialog.getByRole('option')
  async function browse() {
    await command(title)
    await dialog.waitFor()
    assert.ok(await focused(search))
  }
  return { ...app, dialog, search, rows, browse }
}

test('keyboard browsing searches folded code locally, cancels in place and jumps only on selection', async t => {
  const { page, command, editor, active, dialog, key, rows, search, browse, calls, errors } = await setup(t, sample, true)
  await page.setViewportSize({ width: 320, height: 420 })
  await command('Reading settings')
  await page.getByRole('checkbox', { name: 'Block summaries', exact: true }).uncheck()
  await key('Escape')
  await command('Summary')
  await key('Escape')
  await key('ArrowRight')
  const folds = editor.locator('.glimpse-fold')
  await folds.first().waitFor()
  await browse()
  await rows.getByText('Returns 42.', { exact: true }).waitFor()
  assert.deepEqual(await rows.locator('> bdi').allInnerTexts(), ['read', 'count'])
  assert.deepEqual(await rows.locator('.symbol-location').allInnerTexts(), ['L1', 'L5'])
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await rows.first().locator('small').evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await search.fill('lookup')
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /read/)
  await search.fill('count')
  assert.equal(await rows.count(), 1)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await folds.count(), 2)
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'u')
  await browse()
  await rows.getByText('count', { exact: true }).waitFor()
  await key('ArrowDown')
  await key('Enter')
  await active.filter({ hasText: 'function count' }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.equal(await page.getByRole('complementary', { name: 'Context' }).count(), 0)
  await command('Go Back')
  assert.match(await active.innerText(), /function read/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('unsaved same-line declarations use exact offsets and refresh after undo', async t => {
  const { page, editor, key, search, rows, browse, calls, status, errors } = await setup(t, 'function old() { return 1 }')
  await key('End')
  await page.keyboard.insertText(' function fresh() { return 27 }')
  await status('Unsaved')
  await browse()
  await search.fill('fresh 27')
  await rows.getByText('Returns 27.').waitFor()
  assert.equal(await rows.count(), 1)
  await key('Enter')
  assert.ok(await focused(editor))
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'function fresh() { return 27 }')
  await key('ControlOrMeta+z')
  await status('Saved')
  await browse()
  await rows.getByText('old', { exact: true }).waitFor()
  assert.equal(await rows.count(), 1)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('changing the document during review closes the list and rejects the previous selection', async t => {
  const { browse, editor, rows, dialog, active, errors } = await setup(t)
  await browse()
  const stale = await rows.getByText('count', { exact: true }).elementHandle()
  await editor.evaluate(async (node, old) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    const from = view.state.doc.line(5).from
    view.dispatch({ changes: { from, to: view.state.doc.length, insert: 'function other() { return 3 }' } })
    old.click()
  }, stale)
  await dialog.waitFor({ state: 'hidden' })
  assert.match(await active.innerText(), /function read/)
  await browse()
  await rows.getByText('other', { exact: true }).waitFor()
  assert.equal(await rows.getByText('count', { exact: true }).count(), 0)
  assert.deepEqual(errors, [])
})

test('a supported file without functions has a distinct empty state', async t => {
  const { browse, dialog, rows, key, editor, errors } = await setup(t, 'value = 42', false, '/tmp/value.py')
  await browse()
  await dialog.getByText('No functions or methods found.').waitFor()
  assert.equal(await rows.count(), 0)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('partial results remain searchable past the first page and omit unsupported sentences', async t => {
  const text = Array.from({ length: 101 }, (_, i) => 'function item' + i + '() {}').join('\n')
  const { browse, dialog, rows, search, key, active, errors } = await setup(t, text)
  await browse()
  await dialog.getByText(/Partial results/).waitFor()
  assert.equal(await rows.first().getAttribute('aria-setsize'), '100')
  assert.equal(await rows.first().locator('small').count(), 0)
  await search.fill('item100')
  await dialog.getByText('No matches').waitFor()
  await search.fill('item99')
  assert.equal(await rows.count(), 1)
  await key('Enter')
  await active.filter({ hasText: 'item99' }).waitFor()
  assert.deepEqual(errors, [])
})

test('incomplete parsing reports unavailability and never offers stale entries', async t => {
  const { page, editor, key, dialog, browse, rows, errors } = await setup(t, 'fn run() {', false, '/tmp/file.rs')
  await browse()
  await dialog.getByRole('alert').filter({ hasText: /unavailable/ }).waitFor()
  assert.equal(await rows.count(), 0)
  await key('Escape')
  assert.ok(await focused(editor))
  await key('End')
  await page.keyboard.insertText(' 42 }')
  await browse()
  await rows.getByText('run', { exact: true }).waitFor()
  assert.equal(await dialog.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})
