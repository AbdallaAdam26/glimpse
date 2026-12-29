import assert from 'node:assert/strict'
import test from 'node:test'
import { mountWithClock, source } from './intelligence-fixture.mjs'

const mode = (page, localOnly) => page.evaluate(localOnly => render({ localOnly }), localOnly)
const signals = page => page.evaluate(() => requests.map(request => request.signal.aborted))

async function setup(t, localOnly) {
  const page = await mountWithClock(t)
  await page.evaluate(({ text, localOnly }) => {
    window.lines = []
    window.checks = []
    window.__TAURI_INTERNALS__ = {
      invoke: command => new Promise(finish => checks.push({ command, finish })),
    }
    render({ localOnly, workspace: { id: 'project', relativePath: 'sample.ts' }, onEvidenceLine: line => lines.push(line) })
    select({ text, enabled: true })
  }, { text: source, localOnly })
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  const summary = local.getByRole('button', { name: /^Block summary/ })
  const review = page.getByRole('button', { name: 'Review AI access' })
  return { page, local, summary, review }
}

async function onlyLocal(page) {
  assert.equal(await page.getByRole('group', { name: 'Local parser evidence' }).count(), 1)
  assert.equal(await page.getByRole('status').count(), 0)
  assert.equal(await page.getByRole('button', { name: /^(Retry|Cancel|Review AI access)$/ }).count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Provider explanation|Review source|Checking local policy/)
}

test('local only skips review and dispatch while hover and keyboard navigation stay live', async t => {
  const { page, local, summary } = await setup(t, true)
  await page.clock.runFor(16_000)
  await onlyLocal(page)
  await summary.hover()
  const excerpt = local.locator('.explanation-evidence code')
  assert.equal(await excerpt.textContent(), 'if (!raw) return null')
  await mode(page, false)
  await page.clock.runFor(399)
  await mode(page, true)
  await page.clock.runFor(1000)
  assert.equal(await excerpt.textContent(), 'if (!raw) return null')
  assert.deepEqual(await page.evaluate(() => [lines, jumps, checks.length, requests.length]), [[3], [], 0, 0])
  await page.mouse.move(319, 530)
  await summary.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [3])
  await onlyLocal(page)
})

test('local only aborts pending work, discards late responses and invalidates retry', async t => {
  const { page, review } = await setup(t)
  await review.press('Enter')
  await page.getByRole('button', { name: 'Review source' }).press('Enter')
  await page.clock.runFor(400)
  assert.deepEqual(await signals(page), [false])
  await mode(page, true)
  assert.deepEqual(await signals(page), [true])
  await onlyLocal(page)
  await page.evaluate(() => checks[0].finish(null))
  await mode(page, false)
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  await page.clock.runFor(400)
  await page.evaluate(() => answer(0, 'Old result'))
  assert.deepEqual(await signals(page), [true, false])
  assert.doesNotMatch(await page.locator('#context').textContent(), /Old result|Provider explanation/)
  await page.evaluate(() => requests[1].reject())
  const retry = await page.getByRole('button', { name: 'Retry' }).elementHandle()
  await mode(page, true)
  await retry.evaluate(button => button.click())
  await page.clock.runFor(16_000)
  await onlyLocal(page)
  assert.deepEqual(await signals(page), [true, true])
  assert.equal(await page.evaluate(() => checks.length), 1)
})

test('local only clears displayed provider evidence and never restores it on re-enable', async t => {
  const { page, summary } = await setup(t, false)
  await page.clock.runFor(400)
  await page.evaluate(() => answer(0, 'First explanation'))
  await page.getByText('Provider explanation').press('Enter')
  await page.getByRole('button', { name: /First explanation/ }).focus()
  assert.deepEqual(await page.evaluate(() => lines), [4])
  await mode(page, true)
  await onlyLocal(page)
  assert.deepEqual(await page.evaluate(() => lines), [4, undefined])
  await mode(page, false)
  await page.clock.runFor(399)
  assert.deepEqual(await signals(page), [true])
  await page.clock.runFor(1)
  await page.evaluate(() => answer(1, 'Second explanation'))
  await page.getByText('Provider explanation').press('Enter')
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /First explanation/)
  await summary.focus()
  await mode(page, true)
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  assert.deepEqual(await page.evaluate(() => lines), [4, undefined, 3])
  await onlyLocal(page)
})

test('local only also blocks a standalone resolver and ignores its late rejection', async t => {
  const page = await mountWithClock(t)
  await page.evaluate(text => {
    render({ localOnly: true })
    select({ text, enabled: true })
  }, source)
  await page.clock.runFor(1000)
  assert.deepEqual(await signals(page), [])
  await mode(page, false)
  await page.clock.runFor(400)
  await mode(page, true)
  await page.evaluate(() => requests[0].reject(new Error('obsolete failure')))
  await page.clock.runFor(16_000)
  assert.deepEqual(await signals(page), [true])
  await onlyLocal(page)
})
