import assert from 'node:assert/strict'
import test from 'node:test'
import { changes } from '../src/gitReview/changes.ts'
import { launch } from './fixture.mjs'

test('Git comparison distinguishes empty files, final newline, repeated lines and mixed endings', () => {
  assert.deepEqual(changes('', ''), { added: 0, removed: 0, rows: [] })
  const delta = changes('a\nb\na\n', 'a\nc\na\n')
  assert.deepEqual(delta.rows.map(row => [row.side, row.line, row.text]), [['HEAD', 2, 'b'], ['Editor', 2, 'c']])
  assert.deepEqual(changes('a\r\nb\n', 'a\nb').rows.map(row => row.ending), ['CRLF', 'LF', 'LF', 'No newline'])
  assert.equal(changes('', '🌙\n').added, 1)
  assert.equal(changes('a\n', '').removed, 1)
})

test('Git comparison bounds input and preview independently', () => {
  assert.equal(changes('a'.repeat(300_001), ''), undefined)
  assert.equal(changes('', 'a\n'.repeat(10_001)), undefined)
  const delta = changes('', 'added\n'.repeat(201))
  assert.equal(delta.rows.length, 200)
  assert.equal(delta.added, 201)
})

for (const width of [320, 1280]) test('Git only reads the active file on request at ' + width, async t => {
  const { page, editor, click, key, path, errors, calls } = await launch(t, 'const limit = 20\nreturn limit\n', width,
    { defaultLevel: 4, fontSize: 14 })
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'compare_active_git') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (window.unavailable) throw 'Git unavailable'
      return { branch: window.branch ?? 'feature/limits', commit: 'ab'.repeat(20), text: 'const limit = 10\nreturn limit\n' }
    }
  })
  await page.keyboard.insertText('export ')
  const before = await editor.innerText()
  if (width === 320) await click('File menu')
  await click('History')
  await click('Git')
  const panel = page.getByRole('region', { name: 'Local Git comparison' })
  await panel.getByText(/Includes unsaved edits/).waitFor()
  const reads = async () => (await calls()).filter(([name]) => name === 'compare_active_git')
  assert.deepEqual(await reads(), [])
  await panel.getByRole('button', { name: 'Compare with HEAD' }).press('Enter')
  await panel.getByText('1 added · 1 removed').waitFor()
  assert.deepEqual(await reads(), [['compare_active_git', { expectedPath: path }]])
  const preview = panel.getByLabel(/Changed lines/)
  assert.match(await preview.innerText(), /export const limit = 20/)
  assert.equal(await panel.locator('[contenteditable=true]').count(), 0)
  assert.ok(await panel.evaluate(el => [el, el.closest('dialog'), document.documentElement].every(
    node => node.scrollWidth <= node.clientWidth + 1)))
  const branch = 'feature/' + 'payment-discounts-'.repeat(10)
  await page.evaluate(branch => { window.branch = branch }, branch)
  await click('Refresh comparison')
  const label = panel.getByText(branch)
  assert.equal(await label.getAttribute('title'), branch)
  assert.ok(await label.evaluate(el => el.clientHeight <= 24 && el.scrollWidth > el.clientWidth))
  await page.evaluate(() => { window.unavailable = true })
  await click('Refresh comparison')
  await panel.getByRole('alert').waitFor()
  assert.equal(await preview.count(), 0)
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await editor.innerText(), before)
  assert.equal((await calls()).filter(([cmd]) => cmd === 'save_file').length, 0)
  assert.deepEqual(errors, [])
})
