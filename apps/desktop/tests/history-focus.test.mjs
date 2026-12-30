import assert from 'node:assert/strict'
import test from 'node:test'
import { setup as local } from './localRevisionFixture.mjs'
import { setup as checkpoint, draft } from './checkpointFixture.mjs'

async function focused(button) {
  assert.ok(await button.evaluate(node => node === document.activeElement), await button.innerText())
}

for (const [name, setup, actions] of [
  ['Local revisions', local, ['Save local revision', 'Delete revision']],
  ['Local checkpoint', checkpoint, ['Replace checkpoint', 'Clear checkpoint']],
]) {
  test(name + ' returns focus to the initiating action on cancellation', async t => {
    const { view, open, key, click, writes } = await setup(t, { text: draft })
    await open()
    await focused(view.getByRole('button', { name, exact: true }))
    for (const action of actions) {
      const trigger = view.getByRole('button', { name: action })
      await trigger.click()
      await key('Escape')
      await focused(trigger)
      await key('Enter')
      await click('Cancel')
      await focused(trigger)
    }
    assert.deepEqual(await writes(), [])
  })
}

test('Canceling deletion after a save leaves focus on Delete revision', async t => {
  const { open, click, view, key, select } = await local(t)
  await open()
  await click('Save local revision')
  await click('Save locally')
  await view.getByText('Local revision saved.').waitFor()
  await click('Delete revision')
  await key('Escape')
  await focused(view.getByRole('button', { name: 'Delete revision' }))
  assert.ok((await select.boundingBox()).height >= 28)
})

for (const texts of [[], ['Earlier text']]) {
  test(`Reload returns focus to ${texts.length ? 'the revision selector' : 'Save when empty'}`, async t => {
    const { page, open, click, view, select } = await local(t, { texts })
    await open()
    await page.evaluate(() => { window.local.revision += '+' })
    await click('Save local revision')
    await click('Save locally')
    await click('Reload local revisions')
    const target = texts.length ? select : view.getByRole('button', { name: 'Save local revision' })
    await target.waitFor()
    await focused(target)
  })
}

test('a delayed revision reload respects focus moved to Close', async t => {
  const { page, open, click, view, select } = await local(t)
  await open()
  await page.evaluate(() => {
    window.local.revision += '+'
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'list_local_revisions') await new Promise(resolve => { window.resumeList = resolve })
      return invoke(cmd, args)
    }
  })
  await click('Save local revision')
  await click('Save locally')
  await click('Reload local revisions')
  await page.waitForFunction(() => window.resumeList !== undefined)
  const close = view.getByRole('button', { name: 'Close', exact: true })
  await close.focus()
  await page.evaluate(() => window.resumeList())
  await select.waitFor()
  await focused(close)
})
