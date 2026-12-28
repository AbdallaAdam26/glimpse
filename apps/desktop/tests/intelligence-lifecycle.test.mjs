import assert from 'node:assert/strict'
import test from 'node:test'
import { mountWithClock, source } from './intelligence-fixture.mjs'

const timeout = 15_000
const pending = 'Requesting explanation…'
const unavailable = 'Explanation unavailable.'
const select = (page, revision = 0, options = {}) => page.evaluate(input => window.select(input), {
  text: source, enabled: true, revision, ...options,
})
const statuses = page => page.getByRole('status').allTextContents()
const signals = page => page.evaluate(() => requests.map(request => request.signal.aborted))

test('only dispatched work shows a status and a delayed answer preserves local navigation', async t => {
  const page = await mountWithClock(t)
  await select(page, 0, { enabled: false })
  await page.clock.runFor(500)
  assert.deepEqual(await statuses(page), [])
  await select(page)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await local.getByText('Strengths', { exact: true }).press('Enter')
  const link = local.getByRole('button', { name: /skips/ })
  await link.focus()
  await page.clock.runFor(399)
  assert.deepEqual(await statuses(page), [])
  assert.deepEqual(await signals(page), [])
  await page.clock.runFor(1)
  assert.deepEqual(await signals(page), [false])
  assert.deepEqual(await statuses(page), [pending])
  assert.ok(await link.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [3])
  await page.clock.runFor(timeout - 1)
  assert.deepEqual(await statuses(page), [pending])
  await page.evaluate(() => answer(0, 'Delayed answer'))
  await page.getByText('Provider explanation').waitFor()
  await page.clock.runFor(timeout)
  assert.deepEqual(await statuses(page), [])
  assert.deepEqual(await signals(page), [false])
  await page.getByText('Provider explanation').press('Enter')
  await page.getByRole('button', { name: /Delayed answer/ }).press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [3, 4])
})

test('a hung resolver is aborted at the deadline and a late answer cannot replace the failure', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400 + timeout - 1)
  assert.deepEqual(await signals(page), [false])
  await page.clock.runFor(1)
  assert.deepEqual(await signals(page), [true])
  assert.deepEqual(await statuses(page), [unavailable])
  await page.evaluate(() => answer(0, 'Too late'))
  await page.clock.runFor(timeout)
  assert.deepEqual(await statuses(page), [unavailable])
  assert.doesNotMatch(await page.locator('#context').textContent(), /Too late|Provider explanation/)
  assert.deepEqual(await signals(page), [true])
  await select(page, 1)
  assert.deepEqual(await statuses(page), [])
  await page.clock.runFor(400)
  assert.deepEqual(await statuses(page), [pending])
  await page.clock.runFor(timeout)
  assert.deepEqual(await signals(page), [true, true])
  assert.deepEqual(await statuses(page), [unavailable])
})

test('malformed and rejected replies share a generic status without exposing payloads', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400)
  await page.evaluate(() => requests[0].reject(new Error('private failure')))
  await page.getByText(unavailable).waitFor()
  assert.deepEqual(await statuses(page), [unavailable])
  assert.doesNotMatch(await page.locator('#context').textContent(), /private failure/)
  await select(page, 1)
  await page.clock.runFor(400)
  await page.evaluate(() => requests[1].finish('{"private":"truncated'))
  await page.getByText(unavailable).waitFor()
  await page.clock.runFor(timeout)
  assert.deepEqual(await statuses(page), [unavailable])
  assert.deepEqual(await signals(page), [true, false])
  assert.doesNotMatch(await page.locator('#context').textContent(), /private|truncated/)
  assert.match(await page.locator('#context').textContent(), /JSON.parse/)
})

test('supersession, late rejection, flagged text and stale snapshots stay silent', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400)
  await select(page, 1)
  await page.evaluate(() => requests[0].reject(new Error('obsolete')))
  await page.clock.runFor(399)
  assert.deepEqual(await statuses(page), [])
  await page.clock.runFor(timeout - 399)
  assert.deepEqual(await signals(page), [true, false])
  assert.deepEqual(await statuses(page), [pending])
  await select(page, 2, { text: source.replace('  if', '  const password = "fixture"\n  if') })
  await page.clock.runFor(timeout)
  assert.deepEqual(await statuses(page), [])
  assert.deepEqual(await signals(page), [true, true])
  await select(page, 3)
  await page.clock.runFor(400)
  await page.evaluate(() => render({ text: 'stale buffer' }))
  await page.clock.runFor(timeout)
  assert.deepEqual(await statuses(page), [])
  assert.deepEqual(await signals(page), [true, true, true])
})

test('unmount clears the active deadline even when the resolver never settles', async t => {
  const page = await mountWithClock(t)
  await page.evaluate(timeout => {
    const schedule = window.setTimeout
    const cancel = window.clearTimeout
    window.deadlines = new Set()
    window.setTimeout = (fn, delay, ...args) => {
      const timer = schedule(fn, delay, ...args)
      if (delay === timeout) deadlines.add(timer)
      return timer
    }
    window.clearTimeout = timer => {
      deadlines.delete(timer)
      cancel(timer)
    }
  }, timeout)
  await select(page)
  await page.clock.runFor(400)
  assert.equal(await page.evaluate(() => deadlines.size), 1)
  await select(page, 1)
  assert.equal(await page.evaluate(() => deadlines.size), 0)
  await page.clock.runFor(400)
  assert.equal(await page.evaluate(() => deadlines.size), 1)
  await page.evaluate(() => unmount())
  assert.equal(await page.evaluate(() => deadlines.size), 0)
  assert.deepEqual(await signals(page), [true, true])
  await page.clock.runFor(timeout)
  assert.equal(await page.locator('#context').textContent(), '')
})
