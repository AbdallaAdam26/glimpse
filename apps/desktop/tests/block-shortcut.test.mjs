import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'
import { openReader } from './readerFixture.mjs'

const text = 'function first() { return 1 }\nfunction second() { return 2 }'
const focused = node => node === document.activeElement

test('F6 then B opens a narrow distraction-free picker and Escape returns to ordinary typing', async t => {
  const { page, command, editor, key, dialog, input, rows, status, errors, calls } = await openBlockPicker(t, text)
  await page.setViewportSize({ width: 320, height: 400 })
  await command('Enter distraction-free mode')
  await key('ArrowRight')
  await key('F6')
  await key('b')
  await rows.first().waitFor()
  assert.ok(await input.evaluate(focused))
  assert.equal(await input.inputValue(), '')
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  await key('Escape')
  assert.ok(await editor.evaluate(focused))
  assert.equal(await page.getByRole('group', { name: 'Editor actions' }).count(), 0)
  await key('b')
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'fb' + text.slice(1))
  assert.equal(await dialog.count(), 0)
  await key('ControlOrMeta+z')
  assert.equal(await editor.innerText(), text)
  await command('Exit distraction-free mode')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('read-only F6 then B filters and jumps only on Enter', async t => {
  const { key, active, editor, input, rows, calls, errors } = await openBlockPicker(t, text, true)
  await key('F6')
  await key('b')
  await input.fill('second')
  await rows.getByText('second', { exact: true }).waitFor()
  assert.match(await active.innerText(), /first/)
  await key('Enter')
  await active.filter({ hasText: 'second' }).waitFor()
  assert.ok(await editor.evaluate(focused))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('plain text has no F6 B command and keeps b as input', async t => {
  const { key, page, editor, status, errors } = await openReader(t, '/tmp/read.txt', 'ook')
  await key('Control+k')
  await page.getByRole('combobox').fill('F6 B')
  assert.equal(await page.getByRole('option').count(), 0)
  await key('Escape')
  await key('b')
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'book')
  assert.deepEqual(errors, [])
})
