import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const source = [
  '// 🌙 origin',
  'function second() {}',
  'function third() {}',
  'function fourth() {}',
].join('\r\n')
const title = 'Browse jump history'
const focused = locator => locator.evaluate(node => node === document.activeElement)

async function setup(t, readOnly = false) {
  const app = await openReader(t, '/tmp/history.ts', source, readOnly)
  const { page, key, picker, command } = app
  const dialog = page.getByRole('dialog', { name: 'Jump history' })
  const rows = dialog.getByRole('option')
  const input = dialog.getByRole('combobox')
  const selection = () => page.evaluate(() => getSelection().toString())
  async function jump(name) {
    await key('Control+Shift+p')
    await picker.getByRole('combobox').fill(name)
    await key('Enter')
    await picker.waitFor({ state: 'hidden' })
  }
  async function browse() {
    await command(title)
    await rows.first().waitFor()
    assert.ok(await focused(input))
  }
  async function unavailable() {
    await key('Control+k')
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await palette.getByRole('combobox').fill(title)
    await palette.getByText('No matches').waitFor()
    await key('Escape')
  }
  return { ...app, dialog, input, rows, jump, browse, selection, unavailable }
}

test('multi-step history restores exact selections and retains intermediate jumps in both directions', async t => {
  const { page, key, dialog, editor, jump, browse, input, rows, active, selection, unavailable, calls, errors } = await setup(t)
  await unavailable()
  await key('Shift+End')
  assert.equal(await selection(), '// 🌙 origin')
  for (const name of ['second', 'third', 'fourth']) await jump(name)
  await browse()
  assert.deepEqual(await rows.locator('small').allInnerTexts(), ['Back · 1 jump', 'Back · 2 jumps', 'Back · 3 jumps'])
  assert.deepEqual(await rows.locator('.symbol-location').allInnerTexts(), ['L3 · C1', 'L2 · C1', 'L1 · C13'])
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await input.fill('origin')
  assert.equal(await rows.count(), 1)
  await key('Enter')
  assert.ok(await focused(editor))
  assert.equal(await selection(), '// 🌙 origin')
  await browse()
  assert.deepEqual(await rows.locator('small').allInnerTexts(), ['Forward · 1 jump', 'Forward · 2 jumps', 'Forward · 3 jumps'])
  await input.fill('4:1')
  assert.equal(await rows.count(), 1)
  await key('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /fourth/)
  for (const name of ['third', 'second', 'origin']) {
    await key('Alt+ArrowLeft')
    assert.ok((await active.innerText()).includes(name))
  }
  await key('Alt+ArrowRight')
  assert.match(await active.innerText(), /second/)
  await browse()
  await input.fill('line 3')
  await rows.click()
  assert.ok(await focused(editor))
  await page.keyboard.insertText('// ')
  assert.equal(await active.innerText(), '// function third() {}')
  await unavailable()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('read-only cancellation keeps the live selection and a restore from the file bar focuses source', async t => {
  const { editor, key, browse, jump, selection, calls, errors, click, page, active } = await setup(t, true)
  await jump('third')
  await key('Shift+End')
  await browse()
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await selection(), 'function third() {}')
  await click('Commands')
  await page.getByRole('combobox', { name: 'Search commands' }).fill(title)
  await key('Enter')
  await page.getByRole('option', { name: /origin/ }).waitFor()
  await key('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /origin/)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await key('Alt+ArrowRight')
  assert.equal(await selection(), 'function third() {}')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

async function clickStaleRow(editor, rows, edit) {
  const stale = await rows.first().elementHandle()
  await editor.evaluate(async (node, { button, edit }) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const { revealPosition } = await import('/src/editor/navigation.ts')
    const view = EditorView.findFromDOM(node)
    if (edit) view.dispatch({ changes: { from: view.state.doc.length, insert: ' // edited' } })
    else revealPosition(view, view.state.doc.line(2).from)
    button.click()
  }, { button: stale, edit })
}

test('a source transaction dismisses history before a stale row can restore', async t => {
  const { editor, jump, browse, dialog, rows, active, status, unavailable, errors } = await setup(t)
  await jump('fourth')
  await browse()
  await clickStaleRow(editor, rows, true)
  await dialog.waitFor({ state: 'hidden' })
  await status('Unsaved')
  assert.match(await active.innerText(), /fourth.*edited/)
  await unavailable()
  assert.deepEqual(errors, [])
})

test('a superseded history entry cannot replay after a newer jump', async t => {
  const { editor, jump, browse, dialog, rows, key, active, calls, errors } = await setup(t)
  await jump('fourth')
  await browse()
  await clickStaleRow(editor, rows, false)
  await dialog.getByRole('alert').filter({ hasText: /history changed/i }).waitFor()
  assert.equal(await rows.count(), 0)
  await key('Escape')
  assert.match(await active.innerText(), /second/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /fourth/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
