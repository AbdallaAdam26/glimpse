import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

test('history previews are isolated from edits, file commands and stale replies', async t => {
  const { page, path, editor, click, key, status, calls, errors } = await launch(t, 'current')
  await page.keyboard.type('x')
  await click('History')
  await page.getByText(/Cleared when you open another file/).waitFor()
  await page.getByText('No saved revisions for this file.').waitFor()
  await click('Close')
  await page.evaluate(() => {
    window.entries = [
      { id: 'slow', savedAt: 1700000005000, size: 12 },
      { id: 'missing', savedAt: 1700000002000, size: 16 },
      { id: 'old', savedAt: 1700000000000, size: 15 },
    ]
  })
  await click('History')
  await page.waitForFunction(() => !!window.finishRead)
  const select = page.getByRole('combobox', { name: 'Revision' })
  const preview = page.getByLabel('Revision preview')
  await select.selectOption('old')
  assert.equal(await preview.textContent(), '<b>previous</b>')
  await page.evaluate(() => window.finishRead('stale'))
  await preview.focus()
  await page.keyboard.type('oops')
  await key('Meta+s')
  await key('Control+o')
  assert.equal(await preview.textContent(), '<b>previous</b>')
  assert.deepEqual(await calls(), [
    ['open_file', {}], ['list_history', { path }], ['list_history', { path }],
    ['read_history', { path, id: 'slow' }], ['read_history', { path, id: 'old' }],
  ])
  await select.selectOption('missing')
  await page.getByText(/Revision unavailable/).waitFor()
  assert.equal(await preview.count(), 0)
  await key('Escape')
  await status('Unsaved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['xcurrent'])
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})
