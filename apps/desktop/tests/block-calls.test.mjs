import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const source = [
  'function collect() {',
  '  normalize(1)',
  '  return normalize(2)',
  '}',
  'function normalize(x: number) { return x }',
  'function other() { return normalize(3) }',
  'function external() { return missing() }',
].join('\r\n')

test('calls alone expose two keyboard modes, filter either symbol and jump to the chosen folded call', async t => {
  const { page, editor, command, key, browse, dialog, mode, rows, input, active, calls, errors } = await openBlockPicker(t, source, true)
  await page.setViewportSize({ width: 320, height: 420 })
  await command('Summary')
  await key('Escape')
  await browse()
  assert.ok(await mode('Summaries').isChecked())
  assert.equal(await dialog.getByRole('radio').count(), 2)
  await key('Tab')
  await key('ArrowRight')
  assert.ok(await mode('Local calls').isChecked())
  assert.deepEqual(await rows.locator('> bdi').allInnerTexts(),
    ['collect → normalize', 'collect → normalize', 'other → normalize'])
  assert.deepEqual(await rows.locator('.symbol-location').allInnerTexts(), ['Call L2', 'Call L3', 'Call L6'])
  assert.deepEqual(await rows.locator('small').allInnerTexts(), Array(3).fill('Definition L5'))
  await key('Shift+Tab')
  await input.fill('missing')
  await dialog.getByText('No matches').waitFor()
  await input.fill('normalize')
  assert.equal(await rows.count(), 3)
  await input.fill('collect')
  assert.equal(await rows.count(), 2)
  await key('ArrowDown')
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  assert.doesNotMatch(await editor.innerText(), /normalize\(2\)/)
  await key('Enter')
  await active.filter({ hasText: 'return normalize(2)' }).waitFor()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await command('Go Back')
  assert.match(await active.innerText(), /function collect/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('all four modes fit on narrow screens and Escape leaves a dirty buffer intact', async t => {
  const text = 'function read(raw) {\n  if (!raw) return null\n  return decode(raw)\n}'
  const { page, editor, browse, key, dialog, mode, rows, status, calls, errors } = await openBlockPicker(t, text)
  await page.setViewportSize({ width: 320, height: 420 })
  await browse()
  assert.equal(await mode('Local calls').count(), 0)
  await key('Escape')
  await key('ControlOrMeta+End')
  await page.keyboard.insertText('\nfunction decode(raw) { return JSON.parse(raw) }')
  await status('Unsaved')
  await browse()
  assert.equal(await dialog.getByRole('radio').count(), 4)
  await mode('Local calls').click()
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /read → decode/)
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  await key('Escape')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), text)
  await browse()
  assert.ok(await mode('Summaries').isChecked())
  assert.equal(await mode('Local calls').count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Enter targets the exact callee when two different calls share a line', async t => {
  const text = 'function run() { first("🌱"); second() }\nfunction first() {}\nfunction second() {}'
  const { page, browse, mode, rows, input, key, errors } = await openBlockPicker(t, text)
  await browse()
  await mode('Local calls').click()
  await input.fill('run second')
  assert.equal(await rows.count(), 1)
  await key('Enter')
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'second() }')
  assert.deepEqual(errors, [])
})
