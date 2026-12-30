import assert from 'node:assert/strict'
import test from 'node:test'
import { attempt, connectCli, goWorkspace, setup } from './intelligence-go-fixture.mjs'

function connections({ page, click }) {
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const toggle = dialog.getByRole('button', { name: 'OpenCode Go', exact: true })
  const panel = dialog.getByRole('region', { name: 'OpenCode Go session' })
  const button = name => panel.getByRole('button', { name, exact: true })
  async function open(status = 'Not connected') {
    await click('Reading')
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    await toggle.press('Enter')
    await panel.getByText(status, { exact: true }).waitFor()
    assert.equal(await panel.locator('pre, .go-send, .go-answer').count(), 0)
    assert.equal(await button('Send selection').count(), 0)
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  async function close() {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.locator('.go-settings').waitFor({ state: 'detached' })
  }
  return { open, close, panel, button }
}

test('Settings connects the CLI without reading a selection and Context starts with fresh consent', async t => {
  const app = await goWorkspace(t)
  const { page, calls, checks, context, review, summary, approve, access, button } = app
  const settings = connections(app)
  await page.setViewportSize({ width: 320, height: 720 })
  await settings.open()
  const route = settings.panel.locator('.go-routes label:has(:checked)')
  const background = () => route.evaluate(node => getComputedStyle(node).backgroundColor)
  await page.mouse.move(1, 1)
  const idle = await background()
  await route.hover()
  assert.notEqual(await background(), idle)
  await connectCli(settings.panel)
  await settings.panel.getByText('CLI available', { exact: true }).waitFor()
  assert.match(await settings.panel.innerText(), /F8.*Review AI access/)
  assert.equal(await settings.panel.getByLabel('OpenCode Go selection').count(), 0)
  assert.deepEqual(await checks(), [])
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_connect_cli'])
  await settings.close()
  await context()
  await review.press('Enter')
  await summary.press('Enter')
  await access.getByText('CLI available', { exact: true }).waitFor()
  assert.equal(await approve.isChecked(), false)
  assert.ok(await button('Send selection').isDisabled())
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_connect_cli', 'go_status'])
})

test('closing Settings removes the key and cancels a delayed connection before key dispatch', async t => {
  const app = await goWorkspace(t)
  const { page, calls, checks } = app
  const { open, close, button, panel } = connections(app)
  await open()
  const key = panel.getByLabel('Console key')
  const billing = panel.getByLabel(/extra charges/)
  await key.fill('fixture')
  await billing.check()
  await close()
  await open()
  assert.equal(await key.inputValue(), '')
  assert.equal(await billing.isChecked(), false)
  await key.fill('fixture')
  await billing.check()
  await page.evaluate(() => { go.delayBegin = true })
  await button('Connect').press('Enter')
  await page.waitForFunction(() => !!go.releaseBegin)
  await close()
  await page.evaluate(() => go.releaseBegin())
  await page.waitForFunction(() => go.calls.some(([cmd]) => cmd === 'go_disconnect'))
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_status', 'go_begin', 'go_disconnect'])
  assert.deepEqual((await calls()).at(-1), ['go_disconnect', { attemptId: attempt(1) }])
  assert.deepEqual(await checks(), [])
})

test('Settings disconnect revokes Context approval, cancels pending CLI work and ignores late success', async t => {
  const app = await setup(t)
  const { page, calls, summary, access, approve, button, send } = app
  const settings = connections(app)
  await summary.press('Enter')
  await approve.check()
  assert.ok(await button('Send selection').isEnabled())
  await settings.open('Connected')
  await settings.button('Disconnect').click()
  await settings.panel.getByText('Not connected', { exact: true }).waitFor()
  await connectCli(settings.panel)
  await settings.panel.getByText('CLI available', { exact: true }).waitFor()
  await settings.close()
  await access.getByText('CLI available', { exact: true }).waitFor()
  assert.equal(await approve.isChecked(), false)
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  const { route, selection } = (await calls()).at(-1)[1]
  assert.equal(route, 'cli')
  await settings.open('CLI available')
  await settings.button('Disconnect').press('Enter')
  await settings.panel.getByText('Not connected', { exact: true }).waitFor()
  await page.waitForFunction(() => go.calls.some(([cmd]) => cmd === 'go_cancel'))
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  await settings.close()
  await access.getByText('Not connected', { exact: true }).waitFor()
  assert.equal(await access.getByText('OpenCode Go explanation').count(), 0)
  assert.equal(await button('Send selection').count(), 0)
  const history = await calls()
  assert.deepEqual(history.filter(([cmd]) => cmd === 'go_cancel'), [['go_cancel', { requestId: selection.requestId }]])
  assert.equal(history.filter(([cmd]) => cmd === 'go_explain').length, 1)
})

for (const surface of ['Settings', 'Context']) {
  test(surface + ' shows keyboard focus and the full connection error in short windows', async t => {
    const app = surface === 'Settings' ? await goWorkspace(t) : await setup(t, false)
    const { page } = app
    await page.setViewportSize({ width: 320, height: 420 })
    if (surface === 'Settings') await connections(app).open()
    else await app.summary.click()
    const panel = page.getByRole('region', { name: 'OpenCode Go session' })
    const local = panel.getByRole('radio', { name: 'Local CLI' })
    await local.check()
    await panel.locator('.go-info summary').focus()
    await app.key('Shift+Tab')
    for (const arrow of ['ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(arrow)
      const selected = panel.getByRole('radio', { checked: true })
      assert.ok(await selected.evaluate(node => {
        const style = getComputedStyle(node.parentElement)
        return node === document.activeElement && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2
      }))
    }
    for (const reason of ['cli_unavailable', 'unavailable']) {
      await page.evaluate(reason => { go.fail = reason }, reason)
      await connectCli(panel)
      const alert = panel.getByRole('alert')
      await alert.waitFor()
      for (const target of [alert, panel.locator('.go-actions [role=status]')]) {
        const ratio = await target.evaluate(node => new Promise(resolve => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect()
            resolve(entry.intersectionRatio)
          })
          observer.observe(node)
        }))
        assert.ok(ratio > 0.99, 'Clipped connection feedback at ' + ratio)
      }
    }
    assert.ok(await panel.getByRole('button', { name: 'Check session' }).isVisible())
    assert.ok(await panel.getByRole('button', { name: 'Disconnect' }).isVisible())
  })
}
