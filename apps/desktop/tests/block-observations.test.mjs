import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const source = [
  'function decode(raw: string) {',
  '  if (!raw) return null',
  '  return JSON.parse(raw)',
  '}',
  'async function load() {',
  '  await prepare()',
  '  return await finish()',
  '}',
].join('\r\n')

async function setup(t, text = source, locked = false) {
  const app = await openReader(t, '/tmp/read.ts', text, locked)
  const { page, command } = app
  const dialog = page.getByRole('dialog', { name: 'Block summaries' })
  const mode = name => dialog.getByRole('radio', { name, exact: true })
  const input = dialog.getByRole('combobox')
  const rows = dialog.getByRole('option')
  async function browse() {
    await command('Browse block summaries')
    await rows.first().waitFor()
    assert.ok(await input.evaluate(node => node === document.activeElement))
  }
  return { ...app, browse, dialog, mode, input, rows }
}

test('keyboard modes filter the same folded read-only file and jump only on Enter', async t => {
  const { page, editor, key, command, browse, dialog, mode, input, rows, active, calls, errors } = await setup(t, source, true)
  await page.setViewportSize({ width: 320, height: 420 })
  await command('Summary')
  await key('Escape')
  await browse()
  assert.ok(await mode('Summaries').isChecked())
  await key('End')
  await key('Tab')
  await key('ArrowRight')
  assert.ok(await mode('Strengths').isChecked())
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /decode.*early return skips.*JSON.parse.*L2/s)
  await key('ArrowRight')
  assert.ok(await mode('Trade-offs').isChecked())
  assert.equal(await rows.count(), 2)
  assert.equal(await rows.first().getAttribute('aria-selected'), 'true')
  assert.match(await rows.first().innerText(), /decode.*Malformed input.*L3/s)
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  await key('Shift+Tab')
  await input.fill('load wait')
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /load.*finish.*L7/s)
  assert.equal(await editor.locator('.glimpse-fold').count(), 2)
  assert.match(await active.innerText(), /function decode/)
  await key('Enter')
  await active.filter({ hasText: 'return await finish()' }).waitFor()
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'return await finish()')
  assert.equal(await editor.locator('.glimpse-fold').count(), 1)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('the query persists across views, Escape preserves the caret and reopening defaults to Summaries', async t => {
  const { page, editor, key, browse, dialog, mode, input, active, calls, errors } = await setup(t)
  await key('ArrowRight')
  await browse()
  await input.fill('malformed')
  await mode('Strengths').click()
  await dialog.getByText('No matches').waitFor()
  await mode('Trade-offs').click()
  assert.equal(await input.inputValue(), 'malformed')
  await dialog.getByText(/Malformed input/).waitFor()
  await key('Escape')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'u')
  await browse()
  assert.ok(await mode('Summaries').isChecked())
  await key('Tab')
  await key('ArrowRight')
  await key('Enter')
  await active.filter({ hasText: 'if (!raw)' }).waitFor()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('only evidenced blocks enable switching and a missing category has its own empty state', async t => {
  const { page, editor, key, browse, dialog, mode, rows, status, errors } = await setup(t, 'function value() { return 42 }')
  await browse()
  assert.equal(await dialog.getByRole('radiogroup').count(), 0)
  await key('Escape')
  await key('End')
  await page.keyboard.insertText('\nfunction parse(raw) { return JSON.parse(raw) }')
  await status('Unsaved')
  await browse()
  await mode('Strengths').click()
  await dialog.getByText('No strengths found.').waitFor()
  assert.equal(await rows.count(), 0)
  await mode('Trade-offs').click()
  assert.equal(await rows.count(), 1)
  assert.equal(await rows.first().locator('> bdi').innerText(), 'parse')
  await key('Escape')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await key('ControlOrMeta+z')
  await status('Saved')
  await browse()
  assert.equal(await dialog.getByRole('radiogroup').count(), 0)
  assert.deepEqual(errors, [])
})

test('partial results keep separate trade-offs from one function with their own evidence lines', async t => {
  const text = [
    'async function collect(raw) {',
    '  const value = JSON.parse(raw)',
    '  await prepare()',
    '  return await finish(value)',
    '}',
    'function ' + 'x'.repeat(129) + '() {}',
  ].join('\n')
  const { key, browse, dialog, mode, rows, input, active, errors } = await setup(t, text)
  await browse()
  await mode('Trade-offs').click()
  await dialog.getByText(/Partial results/).waitFor()
  assert.deepEqual(await rows.locator('> bdi').allInnerTexts(), ['collect', 'collect'])
  assert.deepEqual(await rows.locator('.symbol-location').allInnerTexts(), ['L2', 'L4'])
  await input.fill('collect prepare')
  assert.equal(await rows.count(), 1)
  await key('Enter')
  await active.filter({ hasText: 'return await finish(value)' }).waitFor()
  assert.deepEqual(errors, [])
})
