import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './appearanceFixture.mjs'

async function openSettings(t, height) {
  const { page, click, key } = await setup(t, { mode: 'light', dark: {}, light: {} })
  await page.setViewportSize({ width: 720, height })
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => cmd === 'go_status'
      ? Promise.resolve({ connected: false, sessionId: null }) : invoke(cmd, args)
  })
  await click('Reading')
  return { page, click, key }
}

for (const [section, label, selector] of [
  ['Connections', 'OpenCode Go', '.go-routes'],
  ['Shortcuts', 'Reading keys', '.reading-keys input'],
]) {
  test(section + ' reveals controls without waiting for animation frames', async t => {
    const { page, click, key } = await openSettings(t, section === 'Shortcuts' ? 813 : 540)
    await click(section)
    const toggle = page.getByRole('button', { name: label, exact: true })
    await toggle.focus()
    await page.evaluate(() => { window.requestAnimationFrame = () => 1 })
    await key('Enter')
    const field = page.locator(selector).last()
    await field.waitFor()
    assert.ok(await field.evaluate(node => {
      const panel = node.closest('.reading-content').getBoundingClientRect()
      const box = node.getBoundingClientRect()
      return box.top >= panel.top && box.bottom <= panel.bottom
    }))
    assert.ok(await toggle.evaluate(node => node === document.activeElement))
  })
}

test('the selected connection follows the form on the first frame with motion enabled', async t => {
  const { page, click } = await openSettings(t, 813)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await click('Connections')
  await click('OpenCode Go')
  const routes = page.locator('.go-routes')
  await routes.waitFor()
  await page.mouse.move(1, 1)
  const paint = await routes.evaluate(async group => {
    const [api, cli] = group.querySelectorAll('label')
    const fill = node => getComputedStyle(node).backgroundColor
    const selected = fill(api)
    const idle = fill(cli)
    cli.click()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return { idle, selected, api: fill(api), cli: fill(cli) }
  })
  assert.notEqual(paint.selected, paint.idle)
  assert.equal(paint.cli, paint.selected)
  assert.equal(paint.api, paint.idle)
  await page.getByRole('button', { name: 'Connect local CLI' }).waitFor()
  assert.equal(await page.locator('.go-settings input[type=checkbox]:checked').count(), 0)
})
