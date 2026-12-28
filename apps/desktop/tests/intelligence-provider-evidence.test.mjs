import assert from 'node:assert/strict'
import test from 'node:test'
import selection from '../src-tauri/tests/fixtures/selection.json' with { type: 'json' }
import { mount } from './intelligence-fixture.mjs'

const { answer, firstLine, source } = selection
const text = ('const prefix = 1;\n\n\n' + source).replaceAll('\n', '\r\n')

async function open(t) {
  const page = await mount(t)
  await page.evaluate(input => select(input), { text, line: firstLine, revision: answer.revision, enabled: true })
  const { requestId, ...range } = await page.evaluate(() => requests[0].target)
  assert.deepEqual(range, { from: answer.from, to: answer.to, revision: answer.revision })
  await page.evaluate(value => requests[0].finish(JSON.stringify(value)), { ...answer, requestId })
  const heading = page.getByText('Provider explanation', { exact: true })
  await heading.press('Enter')
  const provider = page.locator('details').filter({ has: heading })
  const summary = provider.getByRole('button', { name: answer.behavior.text })
  return { page, heading, provider, summary, preview: provider.locator('.explanation-evidence') }
}

test('injected evidence previews the cited local line on focus and hover and jumps only on activation', async t => {
  const { page, provider, summary, preview } = await open(t)
  assert.equal(await preview.count(), 0)
  await summary.focus()
  assert.equal(await preview.count(), 1)
  assert.equal(await preview.locator('small').textContent(), 'L6')
  assert.equal(await preview.locator('code').textContent(), 'return name.trim();')
  await page.keyboard.press('Escape')
  assert.equal(await preview.count(), 0)
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  const strength = provider.getByRole('button', { name: /^Strength / })
  await strength.hover()
  assert.equal(await preview.locator('small').textContent(), 'L5')
  assert.equal(await preview.locator('code').textContent(), 'if (!name) return "🌱";')
  await page.mouse.move(319, 539)
  assert.equal(await preview.count(), 0)
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await strength.click()
  await provider.getByText('Trade-offs', { exact: true }).press('Space')
  const tradeoff = provider.getByRole('button', { name: /^Trade-off / })
  await tradeoff.focus()
  assert.equal(await preview.locator('code').textContent(), 'return name.trim();')
  await tradeoff.blur()
  assert.equal(await preview.count(), 0)
  await tradeoff.press('Enter')
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[5, 6], 1])
})

test('closing, replacing the resolver and editing clear provider previews', async t => {
  const { page, heading, summary, preview } = await open(t)
  await summary.focus()
  await preview.waitFor()
  await heading.press('Enter')
  await heading.press('Enter')
  assert.equal(await preview.count(), 0)
  await summary.focus()
  await preview.waitFor()
  await page.evaluate(answer => render({
    resolve: async target => JSON.stringify({ ...answer, requestId: target.requestId }),
  }), answer)
  await heading.waitFor()
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  await heading.press('Enter')
  assert.equal(await preview.count(), 0)
  await summary.focus()
  await preview.waitFor()
  await page.evaluate(text => render({ text: text.replace('trim', 'test') }), text)
  assert.equal(await heading.count(), 0)
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /return name\.trim\(\);/)
})

test('only the latest local or provider preview survives overlapping hover and focus', async t => {
  const { page, summary, preview } = await open(t)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await summary.focus()
  await preview.waitFor()
  await local.getByRole('button').first().hover()
  assert.equal(await preview.count(), 0)
  assert.equal(await local.locator('.explanation-evidence').count(), 1)
  await summary.blur()
  assert.equal(await local.locator('.explanation-evidence').count(), 1)
  await summary.focus()
  await page.mouse.move(319, 539)
  assert.equal(await preview.count(), 1)
  assert.equal(await page.locator('.explanation-evidence').count(), 1)
  await page.evaluate(() => render({ workspace: { id: 'changed', relativePath: 'sample.ts' } }))
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
})
