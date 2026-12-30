import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, source } from './intelligence-fixture.mjs'

const policy = { providers: [
  { id: 'chatgpt', status: 'disabled' }, { id: 'claude', status: 'unsupported' },
  { id: 'opencode', status: 'unsupported' }, { id: 'opencode-go', status: 'disabled' },
] }

async function review(t, reply) {
  t.after(async () => {
    const expected = ['explanation_preflight']
    if (reply === policy) expected.push('go_status', 'go_status')
    assert.deepEqual(await page.evaluate(() => [commands, requests.length]), [expected, 0])
  })
  const page = await mount(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(({ source, reply }) => {
    window.commands = []
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      commands.push(command)
      if (command === 'go_status') return { connected: false, sessionId: null }
      return reply
    } }
    select({ text: source, path: '/project/sample.ts' })
    render({ workspace: { id: 'project', relativePath: 'sample.ts' } })
  }, { source, reply })
  await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
  return page
}

test('Go explains provider-managed billing before connecting and only checks local status', async t => {
  const page = await review(t, policy)
  const details = page.locator('.go-details')
  const summary = details.locator(':scope > summary')
  await summary.waitFor()
  assert.doesNotMatch(await details.innerText(), /extra charges|opencode.ai/)
  await summary.click()
  await details.getByText('Not connected').waitFor()
  const text = await details.innerText()
  assert.match(text, /OpenCode manages billing.*Use balance.*charge beyond your subscription/)
  assert.match(text, /extra charges may apply/)
  assert.doesNotMatch(text, /sign in|account|subscription-only/i)
  const info = details.locator('.go-info > summary')
  assert.equal(await details.getByRole('link').count(), 0)
  await info.press('Enter')
  const link = details.getByRole('link')
  const url = details.getByRole('textbox', { name: 'Billing controls URL' })
  const expected = 'https://opencode.ai/docs/console/go/#usage-beyond-limits'
  assert.equal(await link.getAttribute('href'), expected)
  assert.equal(await url.inputValue(), expected)
  const selected = () => url.evaluate(el => el.readOnly && el === document.activeElement &&
    el.selectionStart === 0 && el.selectionEnd === el.value.length)
  await link.press('Tab')
  await page.waitForFunction(el => el.selectionEnd === el.value.length, await url.elementHandle())
  assert.ok(await selected())
  await link.focus()
  await url.click()
  assert.ok(await selected())
  assert.ok(await details.getByRole('button', { name: 'Connect', exact: true }).isDisabled())
  for (const width of [320, 1200, 320]) {
    await page.setViewportSize({ width, height: 480 })
    assert.ok(await details.evaluate(el => el.open && el.scrollWidth <= el.clientWidth))
  }
  await page.keyboard.press('Escape')
  assert.ok(await info.evaluate(el => document.activeElement === el && !el.parentElement.open))
  await page.keyboard.press('Escape')
  assert.ok(await summary.evaluate(el => document.activeElement === el && !el.parentElement.open))
  await page.keyboard.press('Space')
  assert.ok(await details.evaluate(el => el.open))
})

test('unverified policy offers neither Go details nor a manual route', async t => {
  const page = await review(t, { providers: policy.providers.slice(0, 3) })
  await page.getByText('Unable to verify AI access.').waitFor()
  assert.equal(await page.locator('.go-details').count(), 0)
  await page.getByRole('button', { name: 'Review source' }).click()
  assert.doesNotMatch(await page.locator('.access-review').innerText(), /OpenCode Go|manual handoff|Preview AI prompt/i)
})
