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
