import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'List syntax issues'
const focused = locator => locator.evaluate(el => document.activeElement === el)
const broken = 'const x = "🌿"; const y = ; let z = ;'

async function setup(t, text, locked = false, path = '/tmp/reader.ts') {
  const app = await openReader(t, path, text, locked)
  const { page, command } = app
  const dialog = page.getByRole('dialog', { name: 'Syntax issues' })
  const input = dialog.getByRole('combobox')
  const options = dialog.getByRole('option')
  async function list() {
    await command(title)
    await dialog.waitFor()
    assert.ok(await focused(input))
  }
  return { ...app, dialog, input, options, list }
}

test('search distinguishes UTF-16 positions on the same line and rechecks unsaved corrections', async t => {
  const { page, editor, active, key, status, calls, errors, list, dialog, input, options } =
    await setup(t, 'const ok = 1;\r\n' + broken)
  await list()
  assert.match(await dialog.innerText(), /Local syntax check only.*Compiler diagnostics/)
  assert.deepEqual(await options.locator('.symbol-location').allInnerTexts(), ['L2 · C27', 'L2 · C37'])
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await input.fill('2:37')
  assert.equal(await options.count(), 1)
  assert.match(await active.innerText(), /const ok/)
  await key('Enter')
  assert.ok(await focused(editor))
  await page.keyboard.type('1')
  await status('Unsaved')
  assert.equal(await active.innerText(), broken.replace('z = ;', 'z = 1;'))
  await list()
  assert.equal(await options.count(), 1)
  await input.fill('const y')
  await key('Enter')
  await page.keyboard.type('0')
  assert.equal(await active.innerText(), 'const x = "🌿"; const y = 0; let z = 1;')
  await list()
  await dialog.getByText('No parser issues found.').waitFor()
  await key('Enter')
  assert.ok(await focused(input))
  await key('Escape')
  assert.ok(await focused(editor))
  await key('ControlOrMeta+z')
  await list()
  assert.equal(await options.count(), 1)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('read-only folded code stays folded through cancellation and reveals just the chosen site', async t => {
  const text = ['function a() {', '  const x = ;', '}', 'function b() {', '  const y = ;', '}'].join('\n')
  const { command, page, editor, key, list, options, active, calls, errors } = await setup(t, text, true)
  await command('Summary')
  const summary = page.getByRole('button', { name: 'Summary', exact: true })
  assert.ok(await focused(summary))
  const folds = editor.locator('.glimpse-fold')
  await folds.first().waitFor()
  assert.equal(await folds.count(), 2)
  await list()
  await key('ArrowDown')
  assert.match(await options.last().innerText(), /L5 · C13/)
  await key('Escape')
  assert.ok(await focused(summary))
  assert.equal(await folds.count(), 2)
  assert.match(await active.innerText(), /function a/)
  await list()
  await key('End')
  await key('Enter')
  await active.filter({ hasText: 'const y' }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await folds.count(), 1)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await command('Go Back')
  assert.match(await active.innerText(), /function a/)
  await assertCleanReadOnly(editor, text)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a document transaction invalidates open results before a stale click can jump', async t => {
  const { list, editor, dialog, options, active, status, errors } = await setup(t, 'const ok = 1;\nconst x = ;')
  await list()
  const stale = await options.first().elementHandle()
  await editor.evaluate(async (node, button) => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    view.dispatch({ changes: { from: view.state.doc.length - 1, insert: '1' } })
    button.click()
  }, stale)
  await dialog.waitFor({ state: 'hidden' })
  await status('Unsaved')
  assert.match(await active.innerText(), /const ok/)
  await list()
  await dialog.getByText('No parser issues found.').waitFor()
  assert.deepEqual(errors, [])
})

test('an over-limit buffer reports an incomplete check without selectable results', async t => {
  const { list, key, dialog, options, editor, errors } = await setup(t, '//' + 'a'.repeat(256_000), false, '/tmp/large.js')
  await list()
  await dialog.getByText('Parser check incomplete.').waitFor()
  assert.equal(await dialog.locator('.picker-footer').count(), 0)
  assert.equal(await options.count(), 0)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('plain text has no syntax list command', async t => {
  const { page, key, editor, errors } = await setup(t, broken, false, '/tmp/plain.txt')
  await key('Control+k')
  await page.getByLabel('Search commands').fill(title)
  await page.getByText('No matches', { exact: true }).waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('compact syntax results keep each recovery position and location visible on one row', async t => {
  const long = 'const value = 0; '.repeat(18) + 'const last = ;'
  const { page, list, options, key, editor, command, errors } = await setup(t, '  ' + broken + '\n' + long)
  await page.setViewportSize({ width: 320, height: 480 })
  await list()
  assert.equal(await options.count(), 3)
  const rows = await options.evaluateAll(nodes => nodes.map(node => {
    const row = node.getBoundingClientRect()
    const location = node.querySelector('.symbol-location').getBoundingClientRect()
    const marker = node.querySelector('.source-point i')?.getBoundingClientRect()
    return {
      fits: row.height <= 36 && location.right <= row.right && location.bottom <= row.bottom,
      visible: !!marker && marker.width > 0 && marker.left >= row.left && marker.right < location.left,
      before: node.querySelector('.source-point span')?.textContent,
    }
  }))
  assert.ok(rows.every(row => row.fits && row.visible))
  assert.equal(rows[0].before, broken.slice(0, 26))
  assert.equal(rows[1].before, broken.slice(0, 36))
  assert.ok(rows[2].before.endsWith('const last = '))
  await key('End')
  await key('Enter')
  assert.ok(await focused(editor))
  await command('Next syntax issue')
  await page.locator('.glimpse-syntax-status').filter({ hasText: 'Parser issue 1 of 3' }).waitFor()
  await page.waitForFunction(el => {
    const range = getSelection().getRangeAt(0)
    const gutter = el.closest('.cm-editor').querySelector('.cm-gutters')
    const caret = range.getBoundingClientRect().left
    return caret >= gutter.getBoundingClientRect().right + 48 && caret < el.closest('.cm-scroller').getBoundingClientRect().right
  }, await editor.elementHandle(), { timeout: 2000 })
  await command('Previous syntax issue')
  await page.keyboard.type('3')
  assert.equal(await editor.locator('.cm-line').last().textContent(), long.replace('last = ;', 'last = 3;'))
  assert.deepEqual(errors, [])
})
