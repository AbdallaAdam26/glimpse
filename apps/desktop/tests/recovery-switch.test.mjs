import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, prior } from './recoveryFixture.mjs'

for (const delay of ['load_recovery', 'save_recovery']) {
  test('new open ignores late ' + delay + ' and starts with recovery off', async t => {
    const saving = delay === 'save_recovery'
    const { page, enable, drafts, key, click, review, advance, editor, view, preview, errors } =
      await setup(t, { delay, text: saving ? null : prior })
    if (saving) {
      await enable()
      await page.keyboard.insertText('unsaved')
      await advance()
    }
    await page.waitForFunction(() => !!window.resumeDraft)
    await page.evaluate(() => {
      window.delayDraft = undefined
      window.next = { path: '/second.ts', text: 'second' }
      window.record = { revision: 'new', text: 'second draft', savedAt: 1700000000000 }
    })
    await key('Control+o')
    if (saving) await click('Discard and open…')
    await page.getByLabel('/second.ts', { exact: true }).waitFor()
    await page.getByText(/Recovery draft available/).waitFor()
    await page.evaluate(() => window.resumeDraft())
    await editor.focus()
    await page.keyboard.insertText('changed')
    await advance()
    await review()
    assert.equal(await preview.textContent(), 'second draft')
    assert.ok(await view.getByRole('button', { name: 'Enable recovery' }).isEnabled())
    assert.deepEqual((await drafts()).filter(([, args]) => args.path === '/second.ts'), [
      ['load_recovery', { path: '/second.ts' }],
    ])
    assert.deepEqual(errors, [])
  })
}

test('locking interrupts pending recovery and disabling prevents writes after unlocking', async t => {
  const { page, key, enable, review, click, advance, drafts, view, errors } = await setup(t)
  await enable()
  await page.keyboard.insertText('changed')
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('Enable read-only mode')
  await key('Enter')
  const unlock = page.getByRole('button', { name: /Read-only · Enable editing/ })
  await unlock.waitFor()
  await advance()
  await review()
  await view.getByText('Paused in read-only mode').waitFor()
  await click('Disable recovery')
  await click('Close')
  await unlock.click()
  await page.locator('.cm-content[contenteditable=true]').waitFor()
  await advance()
  assert.equal((await drafts()).length, 1)
  assert.deepEqual(errors, [])
})
