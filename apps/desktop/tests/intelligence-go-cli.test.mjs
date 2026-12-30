import assert from 'node:assert/strict'
import test from 'node:test'
import { identity } from './explanationFixture.mjs'
import { a, focused } from './pinFixture.mjs'
import { attempt, connectCli, first, sessionId, setup } from './intelligence-go-fixture.mjs'

test('CLI is opt-in, restores the route and sends only the approved selection with validated citations', async t => {
  const { page, access, summary, calls, send, review, editor } = await setup(t, false)
  await summary.press('Enter')
  await access.getByLabel('Console key').fill('fixture')
  await access.getByLabel(/extra charges/).check()
  await connectCli(access)
  const ready = access.getByText('CLI available', { exact: true })
  await ready.waitFor()
  assert.deepEqual(await calls(), [
    ['go_status', {}],
    ['go_begin', { kind: 'connect' }],
    ['go_connect_cli', { attemptId: attempt(1), billingAcknowledged: true, archiveAcknowledged: true }],
  ])
  await review.press('Enter')
  await review.press('Enter')
  await summary.press('Enter')
  await ready.waitFor()
  assert.equal(await access.getByLabel('OpenCode Go selection').textContent(), first)
  assert.match(await access.innerText(), /qwen3.8-flash.*opencode.ai.*Local CLI/)
  assert.match(await access.innerText(), /archived transcript/)
  await access.locator('.go-info > summary').press('Enter')
  assert.match(await access.innerText(), /Access and remaining usage are unverified/)
  await page.keyboard.press('Escape')
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  const history = await calls()
  assert.deepEqual(history.map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_connect_cli', 'go_status', 'go_begin', 'go_explain'])
  const args = history.at(-1)[1]
  const { revision, requestId } = args.selection
  assert.match(requestId, /^\d+(-\d+){3}$/)
  assert.ok(Number.isSafeInteger(revision))
  assert.deepEqual(history.at(-2), ['go_begin', { kind: 'explain', sessionId, requestId }])
  assert.deepEqual(args, {
    ...identity(a), route: 'cli', sessionId, attemptId: attempt(2), approved: true, privacyApproved: true,
    selection: { requestId, revision, firstLine: 1, from: 0, to: first.length, source: first, complete: true },
  })
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  const result = access.getByRole('group', { name: 'OpenCode Go explanation' })
  const claim = result.getByRole('button', { name: /Block summary.*Returns <img>.*line 2/ })
  await claim.waitFor()
  assert.ok(await focused(result))
  assert.equal(await result.locator('img').count(), 0)
  await claim.hover()
  assert.equal(await result.locator('mark').textContent(), 'return')
  await claim.focus()
  await page.keyboard.press('Escape')
  await result.locator('mark').waitFor({ state: 'detached' })
  assert.ok(await focused(claim))
  await page.keyboard.press('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: 'return 42' }).waitFor()
  assert.ok(await focused(editor))
  assert.deepEqual(await calls(), history)
})

test('CLI absence and authorization failures require reconnect, quota refusal stops without fallback', async t => {
  const { page, access, summary, button, send, calls, approve } = await setup(t, false)
  await summary.click()
  await page.evaluate(() => { go.fail = 'cli_unavailable' })
  await connectCli(access)
  const failure = access.getByText(/Check the local installation/)
  await failure.waitFor()
  const visible = await failure.evaluate(el => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      resolve(entry.intersectionRatio)
    })
    observer.observe(el)
  }))
  assert.ok(visible > 0.99, `Connection guidance only ${visible} visible`)
  assert.equal(await button('Send selection').count(), 0)
  await page.evaluate(() => { go.fail = null })
  await connectCli(access)
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.evaluate(() => {
    go.connected = false
    go.replies[0].reject('cli_auth')
  })
  await access.getByText(/Check your CLI sign-in/).waitFor()
  assert.equal(await button('Retry').count(), 0)
  assert.equal(await approve.count(), 0)
  await connectCli(access)
  await send()
  await page.waitForFunction(() => go.replies.length === 2)
  await page.evaluate(() => go.replies[1].reject('limit'))
  await access.getByText(/usage limit reached/).waitFor()
  assert.equal(await button('Retry').count(), 0)
  assert.equal(await approve.count(), 0)
  const history = await calls()
  assert.equal(history.filter(([cmd]) => cmd === 'go_connect').length, 0)
  assert.deepEqual(history.filter(([cmd]) => cmd === 'go_explain').map(([, args]) => args.route), ['cli', 'cli'])
})

test('a CLI connect cannot silently accept a direct session or an unknown native route', async t => {
  const { page, access, summary, button, calls } = await setup(t, false)
  await summary.click()
  await page.evaluate(() => { go.hold = true })
  await connectCli(access)
  await page.waitForFunction(() => !!go.done)
  await page.evaluate(sessionId => go.done({ connected: true, sessionId }), sessionId)
  await access.getByText('Session unknown').waitFor()
  assert.deepEqual((await calls()).at(-1), ['go_disconnect', { attemptId: attempt(1) }])
  await page.evaluate(sessionId => { go.status = { connected: true, sessionId, route: 'other' } }, sessionId)
  await button('Check session').press('Enter')
  await access.getByText('Session unknown').waitFor()
  assert.equal(await button('Send selection').count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_connect_cli', 'go_disconnect', 'go_status'])
})
