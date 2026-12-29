import assert from 'node:assert/strict'
import test from 'node:test'
import { blockChoices } from '../src/navigation/blockChoices.ts'
import { openBlockPicker } from './blockPickerFixture.mjs'

const text = [
  'function run() {',
  '  first()',
  '  return second()',
  '}',
  'function first() { return "🌱" } function second() { return 2 }',
].join('\r\n')

test('search Shift+Enter selects the right same-line definition from folded read-only code', async t => {
  const { page, editor, key, command, browse, mode, input, dialog, active, calls, errors } = await openBlockPicker(t, text, true)
  await page.setViewportSize({ width: 320, height: 420 })
  await command('Summary')
  await key('Escape')
  await browse()
  const hint = dialog.getByText(/Shift\+Enter/)
  assert.equal(await hint.count(), 0)
  await mode('Local calls').click()
  await hint.waitFor()
  await input.fill('second')
  assert.equal(await dialog.getByRole('option').count(), 1)
  await input.fill('returns 2.')
  assert.equal(await dialog.getByRole('option').count(), 1)
  assert.match(await dialog.getByRole('option').innerText(), /run → second/)
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth))
  await key('Shift+Enter')
  await active.filter({ hasText: 'function second' }).waitFor()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.doesNotMatch(await editor.innerText(), /return second/)
  for (let i = 0; i < 6; i++) await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'second')
  await command('Go Back')
  assert.match(await active.innerText(), /function run/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('mode control Shift+Enter follows unsaved definitions and clicking still follows the call', async t => {
  const { page, editor, key, browse, mode, active, rows, status, errors } = await openBlockPicker(t, 'function run() { return work() }')
  await key('End')
  await page.keyboard.insertText('\nfunction work() { return 4 }')
  await status('Unsaved')
  await browse()
  await mode('Local calls').click()
  await rows.first().click()
  await active.filter({ hasText: 'function run' }).waitFor()
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'work() }')
  await browse()
  await key('Tab')
  await key('ArrowRight')
  assert.ok(await mode('Local calls').evaluate(node => node === document.activeElement))
  await key('Shift+Enter')
  await active.filter({ hasText: 'function work' }).waitFor()
  await status('Unsaved')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), 'function run() { return work() }')
  assert.deepEqual(errors, [])
})

test('Python definitions use the supplied Unicode identifier position', async t => {
  const source = 'def run():\n    return café()\ndef café(): return 1'
  const { page, key, browse, mode, active, errors } = await openBlockPicker(t, source, true, '/tmp/read.py')
  await browse()
  await mode('Local calls').press('Space')
  await key('Shift+Enter')
  await active.filter({ hasText: 'def café' }).waitFor()
  await key('Shift+End')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'café(): return 1')
  assert.deepEqual(errors, [])
})

test('a call without a target offset forwards only its verified line', () => {
  const calls = [{ name: 'work', line: 2, offset: 18, targetLine: 5 }]
  const items = [{ name: 'run', line: 1, offset: 0, calls }]
  const jumps = []
  const [choice] = blockChoices({ items, partial: false }, 'calls', (...args) => jumps.push(args))
  choice.onShiftEnter()
  assert.deepEqual(jumps, [[5, undefined]])
})

test('an edit invalidates Shift+Enter before an outdated definition can open', async t => {
  const { browse, mode, input, editor, dialog, active, errors } = await openBlockPicker(t, text)
  await browse()
  await mode('Local calls').click()
  await input.fill('second')
  await editor.evaluate(async (node, search) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    view.dispatch({ changes: { from: view.state.doc.line(5).from, to: view.state.doc.length, insert: 'function other() {}' } })
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
  }, await input.elementHandle())
  await dialog.waitFor({ state: 'hidden' })
  assert.match(await active.innerText(), /function run/)
  await browse()
  assert.equal(await mode('Local calls').count(), 0)
  assert.deepEqual(errors, [])
})

test('only complete, unique targets contribute a summary, with identifier offsets inside the declaration', () => {
  const target = { name: 'work', line: 4, offset: 50, summary: 'Returns true.' }
  const next = { name: 'other', line: 4, offset: 90, summary: 'Returns false.' }
  function detail(targetOffset, declarations = [target, next], partial = false) {
    const calls = [{ name: 'work', line: 2, offset: 18, targetLine: 4, targetOffset }]
    const items = [{ name: 'run', line: 1, offset: 0, calls }, ...declarations]
    return blockChoices({ items, partial }, 'calls', () => {})[0].detail
  }
  const label = 'Definition L4'
  for (const offset of [undefined, 50, 59]) assert.equal(detail(offset), label + ' · Returns true.')
  for (const offset of [49, 90, 95]) assert.equal(detail(offset), label)
  assert.equal(detail(59, [target], true), label)
  assert.equal(detail(59, [next]), label)
  assert.equal(detail(59, [{ ...target, line: 5 }]), label)
  assert.equal(detail(59, [{ ...target, summary: undefined }]), label)
  assert.equal(detail(59, [target, { ...next, name: 'work' }]), label)
})
