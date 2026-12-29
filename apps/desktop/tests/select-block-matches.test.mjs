import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { launch } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'Select matches in current block'

async function snapshot(editor, transaction) {
  return editor.evaluate(async (node, transaction) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    if (transaction) view.dispatch(transaction)
    const { ranges, mainIndex } = view.state.selection
    return { text: view.state.doc.toString(), mainIndex, ranges: ranges.map(({ from, to, anchor, head }) => ({ from, to, anchor, head })) }
  }, transaction)
}

async function search({ page, key }) {
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill(title)
  return palette
}

async function unavailable(app) {
  const before = await snapshot(app.editor)
  const palette = await search(app)
  await palette.getByText('No matches').waitFor()
  await app.key('Escape')
  assert.deepEqual(await snapshot(app.editor), before)
}

test('folded matches include strings and comments, keep reversed primary and restore it with Go Back', async t => {
  const block = 'function tag(tagInput) {\n  // tag and TAG\n  return "tag" + tagInput\n}'
  const text = block + '\nfunction next() {\n  return "tag"\n}'
  const app = await launch(t, text, 320, { defaultLevel: 2, fontSize: 14, blockSummaries: false })
  const { editor, key, status, calls, errors } = app
  const folds = editor.locator('.glimpse-fold')
  await folds.nth(1).waitFor()
  const start = text.indexOf('tagInput')
  const original = await snapshot(editor, { selection: { anchor: start + 3, head: start } })
  const palette = await search(app)
  await palette.getByRole('option', { selected: true }).getByText(title).waitFor()
  assert.ok(await palette.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  const { ranges, mainIndex } = await snapshot(editor)
  assert.deepEqual(ranges.map(row => row.from), Array.from(block.matchAll(/tag/g), match => match.index))
  assert.ok(ranges.every(row => text.slice(row.from, row.to) === 'tag'))
  assert.equal(mainIndex, 1)
  assert.deepEqual(ranges[mainIndex], original.ranges[0])
  assert.equal(await folds.count(), 1)
  assert.match(await editor.innerText(), /tag and TAG/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await unavailable(app)
  await key('Alt+ArrowLeft')
  assert.deepEqual(await snapshot(editor), original)
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('unsaved literal punctuation matches stay inside the block and typing is separately undoable', async t => {
  const text = 'def read():\n    return "a.b axb"\n\nother = "a.b"'
  const { page, key, editor, command, status, errors } = await openReader(t, '/demo/main.py', text)
  await key('ArrowDown')
  await key('End')
  await page.keyboard.insertText('  # a.b')
  const edited = text.replace('axb"', 'axb"  # a.b')
  const anchor = text.indexOf('a.b')
  await snapshot(editor, { selection: { anchor, head: anchor + 3 } })
  await command(title)
  assert.equal((await snapshot(editor)).ranges.length, 2)
  assert.equal((await snapshot(editor)).text, edited)
  await key('x')
  assert.equal((await snapshot(editor)).text, 'def read():\n    return "x axb"  # x\n\nother = "a.b"')
  await key('ControlOrMeta+z')
  assert.equal((await snapshot(editor)).text, edited)
  await status('Unsaved')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal((await snapshot(editor)).text, text)
  assert.deepEqual(errors, [])
})

test('empty, unique, multiline, overlapping and over-limit selections stay unavailable in read-only source', async t => {
  const text = 'fn read() {\n    use_text("aaa ' + 'x '.repeat(101) + 'y '.repeat(100) + '");\n}'
  const app = await openReader(t, '/demo/lib.rs', text, true)
  const { editor, command, errors } = app
  await unavailable(app)
  for (const term of ['read', '{\n', 'aa', 'x']) {
    const anchor = text.indexOf(term)
    await snapshot(editor, { selection: { anchor, head: anchor + term.length } })
    await unavailable(app)
  }
  const anchor = text.indexOf('y')
  await snapshot(editor, { selection: { anchor, head: anchor + 1 } })
  await command(title)
  assert.equal((await snapshot(editor)).ranges.length, 100)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await assertCleanReadOnly(editor, text)
  assert.deepEqual(errors, [])
})

test('editing while the palette is open invalidates the previous match command', async t => {
  const text = 'function read(item) { return item }'
  const app = await openReader(t, '/demo/read.js', text)
  const { editor, key, errors } = app
  const anchor = text.indexOf('item')
  await snapshot(editor, { selection: { anchor, head: anchor + 4 } })
  const palette = await search(app)
  await palette.getByText(title, { exact: true }).waitFor()
  await snapshot(editor, { changes: { from: text.length, insert: '\n' } })
  await palette.getByText('No matches').waitFor()
  await key('Escape')
  assert.equal((await snapshot(editor)).ranges.length, 1)
  await (await search(app)).getByText(title, { exact: true }).waitFor()
  await key('Enter')
  assert.equal((await snapshot(editor)).ranges.length, 2)
  assert.deepEqual(errors, [])
})
