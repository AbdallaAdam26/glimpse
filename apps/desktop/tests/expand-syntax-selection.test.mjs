import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { openReader } from './readerFixture.mjs'
import { link, setup } from './referenceFixture.mjs'

const title = 'Expand syntax selection'
const focused = editor => editor.evaluate(node => document.activeElement === node)

async function selection(editor) {
  return editor.evaluate(async node => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const { state } = EditorView.findFromDOM(node)
    const { from, to } = state.selection.main
    return { from, text: state.doc.sliceString(from, to) }
  })
}

async function search({ page, key }, query = title) {
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill(query)
  return palette
}

test('repeated palette expansion in read-only Summary opens only the selected function and Back retraces it', async t => {
  const block = 'function read() {\n  const item = 1\n  return item\n}'
  const text = block + '\nfunction next() {\n  return hidden\n}'
  const app = await openReader(t, '/demo/main.ts', text, true)
  const { editor, key, command, calls, errors } = app
  await command('Summary')
  await key('Escape')
  const folds = editor.locator('.glimpse-fold')
  await folds.nth(1).waitFor()
  await editor.getByText('read', { exact: true }).click()
  const caret = await selection(editor)
  const palette = await search(app, 'Ctrl+I')
  const option = palette.getByRole('option', { selected: true })
  await option.getByText(title, { exact: true }).waitFor()
  assert.match(await option.locator('kbd').innerText(), /^(⌘|Ctrl\+)I$/)
  assert.ok(await palette.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  assert.ok(await focused(editor))
  const name = { from: block.indexOf('read'), text: 'read' }
  assert.deepEqual(await selection(editor), name)
  assert.equal(await folds.count(), 2)
  await command(title)
  assert.deepEqual(await selection(editor), { from: 0, text: block })
  assert.equal(await folds.count(), 1)
  assert.match(await editor.innerText(), /return item/)
  assert.doesNotMatch(await editor.innerText(), /return hidden/)
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await search(app)
  await palette.getByText('No matches').waitFor()
  await key('Escape')
  await key('Alt+ArrowLeft')
  assert.deepEqual(await selection(editor), name)
  await key('Alt+ArrowLeft')
  assert.deepEqual(await selection(editor), caret)
  await assertCleanReadOnly(editor, text)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('expanding a top-level JavaScript expression preserves unsaved edits and undo', async t => {
  const text = 'const total = left + right'
  const { page, editor, key, command, status, errors } = await openReader(t, '/demo/value.js', text)
  await key('End')
  await page.keyboard.insertText('Value')
  await status('Unsaved')
  await editor.getByText('rightValue', { exact: true }).click()
  await key('ControlOrMeta+i')
  assert.equal((await selection(editor)).text, 'rightValue')
  await command(title)
  assert.equal((await selection(editor)).text, 'left + rightValue')
  await status('Unsaved')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), text)
  assert.deepEqual(errors, [])
})

for (const [path, text] of [
  ['check.py', 'def read(value):\n    return value'],
  ['check.rs', 'fn read(value: i32) -> i32 { value }'],
]) {
  test('the palette selects syntax in ' + path, async t => {
    const { editor, command, errors } = await openReader(t, '/demo/' + path, text)
    await editor.getByText('read', { exact: true }).click()
    await command(title)
    assert.deepEqual(await selection(editor), { from: text.indexOf('read'), text: 'read' })
    assert.ok(await focused(editor))
    assert.deepEqual(errors, [])
  })
}

test('reference focus excludes expansion without changing primary selection', async t => {
  const app = await setup(t)
  const { key, click, primary, reference, peek, errors } = app
  const before = await selection(primary)
  await click('Peek work')
  await link(peek).click()
  await reference.getByText('helper', { exact: true }).click()
  const referenceBefore = await selection(reference)
  const palette = await search(app)
  await palette.getByText('No matches').waitFor()
  await key('Escape')
  assert.ok(await focused(reference))
  assert.deepEqual(await selection(reference), referenceBefore)
  assert.deepEqual(await selection(primary), before)
  assert.deepEqual(errors, [])
})

test('plain text has no syntax expansion command', async t => {
  const app = await openReader(t, '/demo/plain.txt', 'const item = 1')
  const palette = await search(app)
  await palette.getByText('No matches').waitFor()
  await app.key('Escape')
  assert.ok(await focused(app.editor))
  assert.deepEqual(app.errors, [])
})
