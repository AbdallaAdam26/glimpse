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

test('reload focuses the size limit when an empty list cannot accept a revision', async t => {
  const source = '//' + 'x'.repeat(2 * 1024 * 1024)
  const { page, open, view, key, writes } = await local(t, { source, texts: [], width: 320 })
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    let failed = false
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'list_local_revisions' && !failed) {
        failed = true
        throw 'Local revision directory unavailable.'
      }
      return invoke(cmd, args)
    }
  })
  await page.getByRole('button', { name: 'File menu', exact: true }).click()
  await open()
  const reload = view.getByRole('button', { name: 'Reload local revisions' })
  await reload.press('Enter')
  const hint = view.getByText('The editor text exceeds 2 MiB.')
  await hint.waitFor()
  await focused(hint)
  assert.equal(await hint.evaluate(node => getComputedStyle(node).outlineStyle), 'solid')
  assert.ok(await view.getByRole('button', { name: 'Save local revision' }).isDisabled())
  await key('Escape')
  await view.waitFor({ state: 'hidden' })
  assert.deepEqual(await writes(), [])
})
