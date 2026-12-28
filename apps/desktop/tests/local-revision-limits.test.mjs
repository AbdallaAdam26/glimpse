import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, original } from './localRevisionFixture.mjs'

test('ten entries block saving until an explicit deletion, including empty text in read-only mode', async t => {
  const { page, click, view, open, editor, select, writes, errors } = await setup(t, {
    locked: true, texts: Array(10).fill(''),
  })
  await open()
  await view.getByText('Empty local revision').waitFor()
  const save = view.getByRole('button', { name: 'Save local revision' })
  const restore = view.getByRole('button', { name: 'Restore to editor' })
  assert.ok(await save.isDisabled())
  assert.ok(await restore.isDisabled())
  await click('Compare with editor')
  await view.getByText('− Local revision').waitFor()
  assert.deepEqual(await writes(), [])
  await click('Delete revision')
  await click('Delete permanently')
  await save.click()
  await click('Save locally')
  await view.getByText('Local revision saved.').waitFor()
  assert.equal(await select.locator('option').count(), 10)
  assert.ok(await save.isDisabled())
  assert.equal(await page.evaluate(() => window.local.rows[0].text), original)
  assert.deepEqual((await writes()).map(([cmd]) => cmd), ['delete_local_revision', 'save_local_revision'])
  await click('Close')
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.deepEqual(errors, [])
})

test('combined UTF-8 limits allow exactly 2 MiB and never evict an entry', async t => {
  const { click, open, view, select, writes, errors } = await setup(t, {
    source: 'é', texts: ['x', 'y'.repeat(2 * 1024 * 1024 - 2)],
  })
  await open()
  const save = view.getByRole('button', { name: 'Save local revision' })
  await view.getByText(/Not enough space/).waitFor()
  assert.ok(await save.isDisabled())
  assert.deepEqual(await writes(), [])
  await click('Delete revision')
  await click('Delete permanently')
  await save.click()
  await click('Save locally')
  await view.getByText('Local revision saved.').waitFor()
  assert.ok(await save.isDisabled())
  assert.equal(await select.locator('option').count(), 2)
  assert.deepEqual((await writes()).map(([cmd]) => cmd), ['delete_local_revision', 'save_local_revision'])
  assert.deepEqual(errors, [])
})
