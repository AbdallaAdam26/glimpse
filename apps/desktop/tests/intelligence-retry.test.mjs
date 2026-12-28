import assert from 'node:assert/strict'
import test from 'node:test'
import { mountWithClock, source } from './intelligence-fixture.mjs'

const retry = page => page.getByRole('button', { name: 'Retry', exact: true })
const targets = page => page.evaluate(() => requests.map(request => request.target))
const select = (page, options = {}) => page.evaluate(input => window.select(input), {
  text: source, enabled: true, ...options,
})

async function failed(t) {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400)
  await page.evaluate(() => requests[0].reject(new Error('private fixture error')))
  await page.getByText('Explanation unavailable.').waitFor()
  assert.equal(await retry(page).count(), 1)
  return page
}

test('manual keyboard retry dispatches once with a fresh ID and preserves source jumps', async t => {
  const page = await failed(t)
  await page.clock.runFor(30_000)
  assert.equal((await targets(page)).length, 1)
  await retry(page).press('Enter')
  await page.keyboard.press('Enter')
  assert.equal(await retry(page).count(), 0)
  assert.deepEqual(await page.getByRole('status').allTextContents(), ['Requesting explanation…'])
  const requests = await targets(page)
  assert.equal(requests.length, 2)
  const [first, next] = requests
  assert.notEqual(next.requestId, first.requestId)
  assert.deepEqual(next, { ...first, requestId: next.requestId })
  await page.evaluate(() => answer(1, 'Successful retry'))
  await page.getByText('Provider explanation').press('Enter')
  await page.getByRole('button', { name: /Successful retry/ }).press('Enter')
  await page.clock.runFor(16_000)
  assert.equal(await retry(page).count(), 0)
  assert.deepEqual(await page.evaluate(() => jumps), [4])
  assert.equal((await targets(page)).length, 2)
})

test('delimiter-only, out-of-range and repeated claims stay hidden until a valid manual retry', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400)
  const [first] = await targets(page)
  const behavior = { text: 'Rejected summary.', from: first.from, to: first.from + 8 }
  const from = source.replaceAll('\r\n', '\n').indexOf('JSON.parse')
  const claims = [
    { text: 'Rejected delimiter.', from: first.to - 1, to: first.to },
    { text: 'Rejected range.', from: first.from - 1, to: first.to },
    { text: ' Rejected   summary ', from, to: from + 10 },
  ]
  for (const tradeoff of claims) {
    await page.evaluate(({ behavior, tradeoff }) => {
      const { target, finish } = requests.at(-1)
      finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [tradeoff] }))
    }, { behavior, tradeoff })
    await retry(page).waitFor()
    assert.deepEqual(await page.getByRole('status').allTextContents(), ['Response failed validation.'])
    assert.doesNotMatch(await page.locator('#context').textContent(), /Rejected|Provider explanation/)
    assert.match(await page.getByRole('group', { name: 'Local parser evidence' }).innerText(), /JSON.parse/)
    await retry(page).press('Enter')
  }
  const attempts = await targets(page)
  assert.equal(attempts.length, 4)
  assert.equal(new Set(attempts.map(target => target.requestId)).size, 4)
  await page.evaluate(() => answer(3, 'Accepted result'))
  await page.getByText('Provider explanation').press('Enter')
  await page.getByRole('button', { name: /Accepted result/ }).press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [4])
  assert.equal(await page.getByRole('status').count(), 0)
})

test('invalid replies after cancellation and stale targets never show validation feedback', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(400)
  await page.getByRole('button', { name: 'Cancel' }).press('Enter')
  await page.evaluate(() => requests[0].finish('Rejected late payload'))
  assert.deepEqual(await page.getByRole('status').allTextContents(), ['Explanation cancelled.'])
  await retry(page).press('Space')
  await page.evaluate(() => {
    const { target } = requests[0]
    const behavior = { text: 'Rejected replay', from: target.from, to: target.to }
    requests[1].finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
  })
  await page.getByText('Requesting explanation…').waitFor({ state: 'detached' })
  await page.clock.runFor(16_000)
  assert.deepEqual(await page.getByRole('status').allTextContents(), [])
  assert.equal(await retry(page).count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Rejected|Provider explanation/)
})

test('a late response cannot replace a retry or cancel its deadline', async t => {
  const page = await mountWithClock(t)
  await select(page)
  await page.clock.runFor(15_400)
  await retry(page).press('Space')
  await page.evaluate(() => answer(0, 'Late result'))
  await page.clock.runFor(14_999)
  assert.deepEqual(await page.getByRole('status').allTextContents(), ['Requesting explanation…'])
  assert.equal(await retry(page).count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Late result/)
  await page.clock.runFor(1)
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, true])
  await retry(page).evaluate(button => { button.click(); button.click() })
  assert.equal((await targets(page)).length, 3)
  await page.evaluate(() => requests[2].finish('malformed'))
  await retry(page).waitFor()
  await page.clock.runFor(30_000)
  assert.equal((await targets(page)).length, 3)
})

test('workspace changes, revised flagged code, stale buffers and disabled resolvers discard retry', async t => {
  const page = await failed(t)
  const old = await retry(page).elementHandle()
  await page.evaluate(() => render({ workspace: { id: 'other', relativePath: 'sample.ts' } }))
  await old.evaluate(button => button.click())
  await page.clock.runFor(399)
  assert.equal(await retry(page).count(), 0)
  assert.equal((await targets(page)).length, 1)
  await page.clock.runFor(1)
  await page.evaluate(() => requests[1].finish('malformed'))
  await retry(page).waitFor()
  await select(page, { revision: 1, text: source.replace('  if', '  const password = "fixture"\n  if') })
  await page.clock.runFor(500)
  assert.equal(await retry(page).count(), 0)
  assert.equal((await targets(page)).length, 2)
  await select(page, { revision: 2 })
  await page.clock.runFor(400)
  await page.evaluate(() => requests[2].reject())
  await retry(page).waitFor()
  await page.evaluate(() => render({ text: 'different buffer' }))
  assert.equal(await retry(page).count(), 0)
  await select(page, { enabled: false })
  await page.clock.runFor(20_000)
  assert.equal(await retry(page).count(), 0)
  assert.equal((await targets(page)).length, 3)
})

test('a revision cancels a pending retry and an unrelated workspace path cannot dispatch', async t => {
  const page = await failed(t)
  await retry(page).click()
  await select(page, { revision: 1 })
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, true])
  await page.evaluate(() => answer(1, 'Previous revision'))
  await page.clock.runFor(399)
  assert.equal(await retry(page).count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Previous revision|Provider explanation/)
  await page.clock.runFor(1)
  assert.equal((await targets(page))[2].revision, 1)
  await page.evaluate(() => requests[2].reject())
  await retry(page).waitFor()
  await page.evaluate(() => render({ workspace: { id: 'project', relativePath: 'unrelated.ts' } }))
  await page.clock.runFor(16_000)
  assert.equal(await retry(page).count(), 0)
  assert.equal((await targets(page)).length, 3)
  assert.match(await page.locator('#context').textContent(), /JSON.parse/)
})
