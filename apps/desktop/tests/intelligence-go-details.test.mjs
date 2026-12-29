import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, source } from './intelligence-fixture.mjs'

const policy = { providers: [
  { id: 'chatgpt', status: 'disabled' }, { id: 'claude', status: 'unsupported' },
  { id: 'opencode', status: 'unsupported' }, { id: 'opencode-go', status: 'disabled' },
] }

async function review(t, reply) {
  t.after(async () => assert.deepEqual(await page.evaluate(() => [commands, requests.length]), [['explanation_preflight'], 0]))
  const page = await mount(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(({ source, reply }) => {
    window.commands = []
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      commands.push(command)
      return reply
    } }
    select({ text: source, path: '/project/sample.ts' })
    render({ workspace: { id: 'project', relativePath: 'sample.ts' } })
  }, { source, reply })
  await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
  return page
}

test('Go explains the billing blocker before technical details without activating a route', async t => {
  const page = await review(t, policy)
  const details = page.locator('.go-details')
  const summary = details.locator('summary')
  await summary.waitFor()
  assert.doesNotMatch(await details.innerText(), /extra charges|opencode.ai/)
  await summary.click()
  const text = await details.innerText()
  assert.match(text, /extra charges.*subscription-only/)
  assert.match(text, /manual handoff.*copy and paste.*never enables Go/)
  assert.ok(text.indexOf('extra charges') < text.indexOf('Use balance'))
  assert.doesNotMatch(text, /sign in|connected|account/i)
  for (const width of [320, 1200, 320]) {
    await page.setViewportSize({ width, height: 480 })
    assert.ok(await details.evaluate(el => el.open && el.scrollWidth <= el.clientWidth))
  }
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
