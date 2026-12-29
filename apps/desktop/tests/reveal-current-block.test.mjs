import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { start } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'Reveal current block'
const source = await readFile(new URL('../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
const focused = editor => editor.evaluate(node => node === document.activeElement)
const selection = editor => editor.evaluate(async node => {
  const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
  const { EditorView } = await import(url)
  return EditorView.findFromDOM(node).state.selection.toJSON()
})

async function unavailable({ key, page }) {
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await key('Control+k')
  await palette.getByRole('combobox').fill(title)
  await palette.getByText('No matches').waitFor()
  await key('Escape')
}

for (const [path, text] of [
  ['read.rs', 'fn read() -> i32 {\n    42\n}\nfn other() -> i32 {\n    99\n}'],
  ['read.py', 'def read():\n    return 42\n\ndef other():\n    return 99'],
]) {
  test('read-only ' + path + ' resumes Summary from Outline with the original selection', async t => {
    const app = await openReader(t, '/demo/' + path, text, true)
    const { editor, page, key, click, command, calls, errors } = app
    await click('Summary')
    await key('Escape')
    await key('ArrowRight')
    await key('Shift+ArrowLeft')
    const before = await selection(editor)
    assert.deepEqual(before.ranges, [{ anchor: 1, head: 0 }])
    await key('F6')
    await key('1')
    await page.getByRole('group', { name: 'Symbols and line ranges' }).waitFor()
    await command(title)
    await page.locator('.glimpse-editor[data-reading-level="2"]').waitFor()
    assert.match(await editor.innerText(), /42/)
    assert.doesNotMatch(await editor.innerText(), /99/)
    assert.deepEqual(await selection(editor), before)
    assert.ok(await focused(editor))
    await unavailable(app)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('F8 opens the full session declaration and keeps the previous selection and caller in Back history', async t => {
  const { page, editor, active, key, click, status, calls, errors } = await openReader(t, '/demo/session.ts', source)
  await page.setViewportSize({ width: 1150, height: 800 })
  await key('F8')
  await click('Go to definition of validateSession at line 6')
  await click('Summary')
  await key('Escape')
  await key('ArrowRight')
  await key('Shift+ArrowRight')
  const before = await selection(editor)
  assert.equal(await editor.locator('.glimpse-fold').count(), 3)
  await page.getByRole('button', { name: 'Show validateSession at line 6' }).press('Enter')
  assert.ok(await focused(editor))
  assert.equal(await active.textContent(), source.split('\n')[5])
  assert.ok((await editor.innerText()).includes(source.split('\n').slice(5, 13).join('\n')))
  assert.equal(await editor.locator('.glimpse-fold').count(), 2)
  assert.doesNotMatch(await editor.innerText(), /JSON.parse|if \(!cookie\)/)
  assert.equal((await selection(editor)).ranges[0].head, source.indexOf('function validateSession'))
  await key('Alt+ArrowLeft')
  assert.deepEqual(await selection(editor), before)
  await click('Back')
  assert.match(await active.textContent(), /return validateSession/)
  await click('Source')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), source.split('\n'))
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('palette reveals an unsaved block without changing the caret, level or undo stack', async t => {
  const app = await openReader(t, '/demo/reader.js', 'function read() {\n  return 42\n}\nfunction other() {\n  return 99\n}')
  const { editor, page, command, status, click, key, calls, errors } = app
  await unavailable(app)
  await key('ArrowDown')
  await key('End')
  await page.keyboard.insertText('0')
  await status('Unsaved')
  await key('ControlOrMeta+Home')
  await key('ArrowRight')
  await click('Summary')
  await key('Escape')
  const before = await selection(editor)
  await command(title)
  assert.deepEqual(await selection(editor), before)
  assert.ok(await focused(editor))
  assert.match(await editor.innerText(), /return 420/)
  assert.doesNotMatch(await editor.innerText(), /return 99/)
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
  await status('Unsaved')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.match(await editor.innerText(), /return 42\n/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('the sample declaration reveals folded guards at Preview without opening another panel', async t => {
  const { page, editor, click, key, calls, errors } = await start(t, '', 320, { defaultLevel: 3, fontSize: 14 })
  await click('Explore sample')
  await editor.locator('.glimpse-file-summary').nth(2).waitFor()
  assert.doesNotMatch(await editor.innerText(), /const expiry = session.expiresAt/)
  await key('F8')
  await click('Show validateSession at line 6')
  assert.ok(await focused(editor))
  assert.match(await editor.innerText(), /const expiry = session.expiresAt/)
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '3')
  assert.deepEqual(await calls(), [])
  assert.deepEqual(errors, [])
})

test('F8 reveals the second declaration on a shared line without landing on the first', async t => {
  const text = 'function first() { return 1 } function second() {\n  return 2\n}'
  const { page, editor, click, key, errors } = await openReader(t, '/demo/shared.ts', text)
  await page.setViewportSize({ width: 1080, height: 640 })
  await editor.getByText('second', { exact: true }).click()
  await click('Summary')
  await key('Escape')
  const before = await selection(editor)
  await key('F8')
  await click('Show second at line 1')
  assert.equal((await selection(editor)).ranges[0].head, text.indexOf('function second'))
  assert.match(await editor.innerText(), /return 2/)
  assert.doesNotMatch(await editor.innerText(), /return 1/)
  await key('Alt+ArrowLeft')
  assert.deepEqual(await selection(editor), before)
  assert.deepEqual(errors, [])
})

test('incomplete syntax keeps the declaration jump but cannot reveal hidden source', async t => {
  const text = 'function first() {\n  return 42\n}\nfunction broken('
  const app = await openReader(t, '/demo/broken.js', text)
  const { key, click, editor, errors } = app
  await click('Summary')
  await key('Escape')
  await key('ArrowRight')
  await unavailable(app)
  await key('F8')
  await click('Show first at line 1')
  assert.ok(await focused(editor))
  assert.equal((await selection(editor)).ranges[0].head, 0)
  assert.doesNotMatch(await editor.innerText(), /return 42/)
  assert.deepEqual(errors, [])
})
