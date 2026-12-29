import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = 'function total() { return read() }'
const focused = target => target.evaluate(el => document.activeElement === el)

async function failedSave(t, width) {
  const app = await launch(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, status } = app
  await page.evaluate(() => { window.conflict = true })
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('Control+s')
  const notice = page.locator('.notice.recovery')
  await notice.getByRole('alert').waitFor()
  return { ...app, notice, dismiss: notice.getByRole('button', { name: 'Dismiss' }) }
}

for (const method of ['Enter', 'click']) test(method + ' on failed-save Dismiss preserves the caret and the very next character', async t => {
  const { editor, key, status, dismiss, notice, errors } = await failedSave(t, method === 'Enter' ? 320 : 1120)
  await notice.locator('summary').press('Enter')
  await notice.getByRole('region', { name: 'Full path' }).press('Escape')
  if (method === 'Enter') {
    await dismiss.focus()
    await key('Enter')
  } else await dismiss.click()
  const target = await editor.evaluate(el => document.activeElement === el ? 'editor' : document.activeElement.tagName)
  await key('q')
  assert.equal(target, 'editor')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['export q' + source])
  assert.ok(await notice.isHidden())
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('Dismiss returns to the active Outline control without switching levels', async t => {
  const { page, dismiss, key, errors } = await failedSave(t, 1120)
  const outline = page.locator('#primary-source [data-level="1"]')
  await outline.click()
  await dismiss.press('Space')
  assert.ok(await focused(outline))
  assert.equal(await outline.getAttribute('aria-pressed'), 'true')
  await key('4')
  await page.locator('#primary-source [data-reading-level="4"]').waitFor()
  assert.deepEqual(errors, [])
})

test('dismissing a background notice leaves the active Reading dialog in control', async t => {
  const { page, click, dismiss, key, errors } = await failedSave(t, 320)
  await click('Reading')
  const level = page.getByLabel('Default level')
  assert.ok(await focused(level))
  await dismiss.dispatchEvent('click')
  assert.ok(await focused(level))
  await key('Escape')
  assert.ok(await page.locator('#reading').isHidden())
  assert.deepEqual(errors, [])
})

test('Dismiss leaves the expanded diagram usable while primary source is inert', async t => {
  const { page, click, dismiss, key, errors } = await failedSave(t, 1120)
  await key('F8')
  await click('Diagram')
  await click('Expand diagram')
  await dismiss.press('Enter')
  assert.ok(await focused(page.getByRole('button', { name: 'Restore diagram size' })))
  await key('Escape')
  await page.getByRole('button', { name: 'Expand diagram' }).waitFor()
  assert.deepEqual(errors, [])
})
