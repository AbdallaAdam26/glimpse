import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { launch } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'Select current block'

async function search({ page, key }) {
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill(title)
  return palette
}

async function selection(editor) {
  return editor.evaluate(async node => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const { state } = EditorView.findFromDOM(node)
    return state.selection.ranges.map(({ from, to }) => [from, state.doc.sliceString(from, to)])
  })
}

test('selecting a folded block with summaries off reveals only its source and preserves Go Back', async t => {
  const block = 'function read() {\n  const item = 1\n  return item\n}'
  const other = 'function next() {\n  const hidden = 2\n  return hidden\n}'
  const app = await launch(t, block + '\n' + other, 320, { defaultLevel: 2, fontSize: 14, blockSummaries: false })
  const { page, editor, key, status, calls, errors } = app
  await page.evaluate(() => {
    window.writes = 0
    const write = async () => { window.writes++ }
    Object.defineProperty(navigator, 'clipboard', { value: { write, writeText: write } })
  })
  const folds = editor.locator('.glimpse-fold')
  await folds.nth(1).waitFor()
  await key('ArrowRight')
  const before = await selection(editor)
  const palette = await search(app)
  await palette.getByRole('option', { selected: true }).getByText(title).waitFor()
  assert.ok(await palette.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  assert.deepEqual(await selection(editor), [[0, block]])
  assert.equal(await folds.count(), 1)
  assert.match(await editor.innerText(), /return item/)
  assert.doesNotMatch(await editor.innerText(), /return hidden/)
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await key('Alt+ArrowLeft')
  assert.deepEqual(await selection(editor), before)
  assert.equal(await page.evaluate(() => window.writes), 0)
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('selecting an unsaved function keeps its exact bounds and the edit undoable', async t => {
  const source = 'function run() { return 1 } function other() { return 3 }'
  const { editor, page, key, command, calls, status, errors } = await openReader(t, '/demo/main.js', source)
  await editor.getByText('other', { exact: true }).click()
  await key('End')
  await key('ArrowLeft')
  await key('ArrowLeft')
  await page.keyboard.insertText('2')
  await status('Unsaved')
  await command(title)
  assert.deepEqual(await selection(editor), [[source.indexOf('function other'), 'function other() { return 32 }']])
  await status('Unsaved')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

for (const [path, prefix, block] of [
  ['/demo/read.py', 'class Reader:\n    ', '@staticmethod\n    def read(value):\n        return value'],
  ['/demo/read.rs', '', 'fn read(value: i32) -> i32 {\n    value\n}'],
]) {
  test('read-only selection matches the complete block in ' + path, async t => {
    const { editor, command, calls, errors } = await openReader(t, path, prefix + block + '\n', true)
    await editor.getByText('read', { exact: true }).click()
    await command(title)
    assert.deepEqual(await selection(editor), [[prefix.length, block]])
    assert.equal(await editor.getAttribute('contenteditable'), 'false')
    await assertCleanReadOnly(editor, prefix + block + '\n')
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('the palette excludes multiple selections, unrelated source and incomplete blocks', async t => {
  const app = await openReader(t, '/demo/app.ts', 'function run(item) { return item }\nconst outside = 1')
  const { editor, key, command, page, errors } = app
  async function unavailable() {
    const before = await selection(editor)
    const palette = await search(app)
    await palette.getByText('No matches').waitFor()
    await key('Escape')
    assert.deepEqual(await selection(editor), before)
  }
  await editor.getByText('item', { exact: true }).first().click()
  await command('Select next occurrence')
  await command('Select next occurrence')
  assert.equal((await selection(editor)).length, 2)
  await unavailable()
  await editor.getByText('outside', { exact: true }).click()
  await unavailable()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function first() {} function second() {}')
  await key('ControlOrMeta+a')
  await key('Shift+ArrowLeft')
  await unavailable()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function broken() { return (')
  await key('Home')
  await unavailable()
  assert.deepEqual(errors, [])
})

for (const [reason, suffix] of [
  ['unrelated invalid syntax', 'def broken('],
  ['an over-limit document', '#' + 'x'.repeat(128000)],
]) {
  test('F8 can inspect a valid function but selection stays hidden with ' + reason, async t => {
    const app = await openReader(t, '/demo/read.py', 'def read():\n    return 42\n\n' + suffix)
    const { page, key, editor, errors, calls } = app
    await key('F8')
    await page.getByRole('button', { name: 'Isolate block' }).waitFor()
    const before = await selection(editor)
    const palette = await search(app)
    assert.equal(await palette.getByRole('option').count(), 0)
    assert.ok(await palette.getByText('No matches').isVisible())
    await key('Escape')
    assert.deepEqual(await selection(editor), before)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}
