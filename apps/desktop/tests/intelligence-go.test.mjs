import assert from 'node:assert/strict'
import test from 'node:test'
import { a, focused } from './pinFixture.mjs'
import { workspace, identity } from './explanationFixture.mjs'

const first = 'function first() {\n  return 42\n}'
const sample = first.replaceAll('\n', '\r\n') + '\r\nfunction second() { return 7 }'
const sessionId = '00000000-0000-4000-8000-000000000001'

const attempt = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0')

async function setup(t, connected = true, text = sample) {
  const app = await workspace(t, text)
  const { page, access, review, context } = app
  await page.evaluate(({ connected, sessionId }) => {
    window.go = { connected, calls: [], replies: [], attempts: 0 }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.startsWith('go_')) return invoke(cmd, args)
      const status = () => ({ connected: go.connected, sessionId: go.connected ? sessionId : null })
      if (cmd === 'go_begin') {
        go.calls.push([cmd, args])
        const id = '10000000-0000-4000-8000-' + String(++go.attempts).padStart(12, '0')
        if (go.delayBegin) await new Promise(resolve => { go.releaseBegin = resolve })
        return id
      }
      if (cmd === 'go_connect') {
        go.calls.push([cmd, Object.keys(args).sort(), args.key === 'fixture', args.billingAcknowledged, args.attemptId])
        if (go.fail) throw go.fail
        if (go.hold) return new Promise(resolve => { go.done = resolve })
        go.owner = args.attemptId
        go.connected = true
        return status()
      }
      go.calls.push([cmd, args])
      if (cmd === 'go_status') return go.status ?? status()
      if (cmd === 'go_disconnect') {
        if (!args?.attemptId || args.attemptId === go.owner) go.connected = false
        return
      }
      if (cmd === 'go_cancel') return
      if (cmd !== 'go_explain') throw 'unexpected'
      const { source, firstLine, complete, ...target } = args.selection
      const from = target.from + source.indexOf('return')
      const answer = JSON.stringify({ ...target, behavior: { text: 'Returns <img> as text.', from, to: from + 6 },
        strengths: [{ text: 'Uses a literal.', from, to: from + 8 }], tradeoffs: [] })
      return new Promise((resolve, reject) => go.replies.push({ resolve, reject, answer }))
    }
  }, { connected, sessionId })
  await context()
  await review.press('Enter')
  const summary = access.locator('.go-details > summary')
  const button = name => access.getByRole('button', { name, exact: true })
  const approve = access.getByRole('checkbox', { name: /workspace permission/ })
  const calls = () => page.evaluate(() => go.calls)
  async function send(name = 'Send selection') {
    assert.ok(await button(name).isDisabled())
    await approve.press('Space')
    await button(name).press('Enter')
    await button('Cancel').waitFor()
  }
  await summary.waitFor()
  assert.deepEqual(await calls(), [])
  return { ...app, summary, button, approve, calls, send }
}

test('session-only key and independent consent precede a validated, line-linked Go answer', async t => {
  const { page, summary, access, button, send, calls, editor } = await setup(t, false)
  await page.setViewportSize({ width: 320, height: 640 })
  await summary.press('Enter')
  const key = access.getByLabel('Console key')
  const connect = button('Connect')
  await key.fill('fixture ')
  assert.equal(await key.getAttribute('type'), 'password')
  await access.getByLabel(/extra charges/).check()
  assert.ok(await connect.isDisabled())
  await key.fill('fixture')
  await connect.press('Enter')
  await access.getByText('Connected', { exact: true }).waitFor()
  assert.equal(await key.count(), 0)
  assert.deepEqual((await calls()).slice(1), [
    ['go_begin', { kind: 'connect' }],
    ['go_connect', ['attemptId', 'billingAcknowledged', 'key'], true, true, attempt(1)],
  ])
  assert.equal(await access.getByLabel('OpenCode Go selection').textContent(), first)
  assert.match(await access.innerText(), /selected source, instructions, request ID, revision and UTF-16 offsets.*no filenames or paths/)
  assert.match(await access.getByRole('checkbox').evaluate(el => el.labels[0].innerText), /workspace permission.*privacy and regional requirements/)
  await button('Check session').click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  const [, args] = (await calls()).at(-1)
  const { requestId, revision } = args.selection
  assert.match(requestId, /^\d+(-\d+){3}$/)
  assert.ok(Number.isSafeInteger(revision))
  assert.deepEqual((await calls()).at(-2), ['go_begin', { kind: 'explain', sessionId, requestId }])
  assert.deepEqual(args, { ...identity(a), attemptId: attempt(2), sessionId, approved: true, privacyApproved: true, selection: {
    requestId, revision, firstLine: 1, source: first, from: 0, to: first.length, complete: true,
  } })
  assert.doesNotMatch(await access.innerText(), /No source shared|Local only|fixture/)
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  const result = access.getByRole('group', { name: 'OpenCode Go explanation' })
  await result.waitFor()
  assert.ok(await focused(result))
  assert.equal(await result.locator('img').count(), 0)
  assert.ok(await access.evaluate(el => el.scrollWidth <= el.clientWidth))
  await result.getByRole('button', { name: /Block summary.*Returns/ }).press('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: 'return 42' }).waitFor()
  assert.ok(await focused(editor))
})

test('physical Escape cancels after pointer send, retry needs fresh approval and ignores late replies', async t => {
  const { page, summary, button, approve, access, calls, send } = await setup(t)
  await summary.click()
  await approve.check()
  await button('Send selection').click()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.keyboard.press('Escape')
  await button('Retry').waitFor()
  const previous = (await calls())[2][1].selection.requestId
  assert.deepEqual((await calls()).at(-1), ['go_cancel', { requestId: previous }])
  await send('Retry')
  await page.waitForFunction(() => go.replies.length === 2)
  assert.notEqual((await calls()).at(-1)[1].selection.requestId, previous)
  await page.evaluate(() => {
    go.replies[0].resolve(go.replies[0].answer)
    go.replies[1].resolve('{"private":"fixture"}')
  })
  await access.getByText(/failed validation/).waitFor()
  assert.doesNotMatch(await access.innerText(), /fixture|Returns <img>/)
  await send('Retry')
  await page.waitForFunction(() => go.replies.length === 3)
  await page.evaluate(() => go.replies[2].reject('limit'))
  await access.getByText(/usage limit reached/).waitFor()
  assert.equal(await button('Retry').count(), 0)
  await button('Disconnect').press('Enter')
  await access.getByText('Not connected').waitFor()
  assert.deepEqual((await calls()).map(c => c[0]), [
    'go_status', 'go_begin', 'go_explain', 'go_cancel', 'go_begin', 'go_explain', 'go_begin', 'go_explain', 'go_disconnect',
  ])
})

test('selection changes cancel pending requests and suppress stale responses', async t => {
  const { page, editor, access, summary, send, calls } = await setup(t)
  await summary.click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await editor.getByText('second', { exact: true }).click()
  await access.waitFor({ state: 'hidden' })
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  assert.equal((await calls()).at(-1)[0], 'go_cancel')
  assert.equal(await page.getByText(/Returns <img>/).count(), 0)
})

test('cancelling the final workspace check never dispatches and a denied retry stays local', async t => {
  const { page, summary, button, send, calls, access, release } = await setup(t)
  await summary.click()
  await page.evaluate(() => { window.holdReview = true })
  await send()
  await page.waitForFunction(() => !!window.releaseReview)
  await button('Cancel').click()
  await release()
  await page.evaluate(() => { window.excluded = true })
  await access.getByLabel(/workspace permission/).press('Space')
  await button('Retry').press('Enter')
  await access.getByText(/Check the saved file/).waitFor()
  assert.deepEqual((await calls()).map(c => c[0]), ['go_status', 'go_begin', 'go_cancel', 'go_begin', 'go_cancel'])
  assert.match(await access.innerText(), /No automatic sharing/)
  assert.doesNotMatch(await access.innerText(), /Local only|No source shared/)
})

test('session errors stay generic and cancellation clears a connecting session', async t => {
  const { page, summary, button, access, calls } = await setup(t, false)
  await page.evaluate(() => { go.status = { connected: true, sessionId: 'invalid' } })
  await summary.click()
  await access.getByText('Session unknown').waitFor()
  assert.equal(await button('Send selection').count(), 0)
  await page.evaluate(() => { go.status = null; go.fail = 'private fixture' })
  await button('Check session').click()
  async function connect() {
    await access.getByLabel('Console key').fill('fixture')
    await access.getByLabel(/extra charges/).check()
    await button('Connect').click()
  }
  await connect()
  await access.getByText(/OpenCode Go is unavailable/).waitFor()
  assert.doesNotMatch(await access.innerText(), /private fixture/)
  await page.evaluate(() => { go.fail = null; go.hold = true })
  await button('Check session').click()
  await connect()
  await button('Cancel connection').press('Enter')
  await page.evaluate(sessionId => go.done({ connected: true, sessionId }), sessionId)
  await access.getByText('Not connected').waitFor()
  assert.equal(await access.getByLabel('Console key').inputValue(), '')
  assert.equal((await calls()).at(-1)[0], 'go_disconnect')
})

test('dirty, flagged and externally changed files keep session management but never offer a send', async t => {
  const { page, access, button, editor, summary, status, review, calls } = await setup(t, true,
    'function first() { const password = "fixture"; return 42 }\nfunction second() { return 7 }')
  await summary.click()
  await access.getByText(/Sensitive text flagged/).waitFor()
  assert.equal(await button('Send selection').count(), 0)
  assert.doesNotMatch(await access.innerText(), /fixture/)
  await editor.getByText('7', { exact: true }).dblclick()
  await page.keyboard.insertText('9')
  await status('Unsaved')
  await review.press('Enter')
  await summary.press('Enter')
  await access.getByText(/Save this file/).waitFor()
  assert.equal(await button('Send selection').count(), 0)
  await page.evaluate(() => { window.disk = 'modified' })
  await page.keyboard.press('Control+s')
  await status('Saved')
  await access.getByText(/Changed on disk/).waitFor()
  assert.equal(await button('Send selection').count(), 0)
  assert.ok(await button('Disconnect').isEnabled())
  assert.deepEqual((await calls()).map(c => c[0]), ['go_status', 'go_status'])
})

test('disconnect clears the active result scope and suppresses late completion', async t => {
  const { page, access, button, summary, calls, send } = await setup(t)
  await summary.click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await button('Disconnect').click()
  await access.getByText('Not connected').waitFor()
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  assert.deepEqual((await calls()).map(c => c[0]), ['go_status', 'go_begin', 'go_explain', 'go_disconnect', 'go_cancel'])
  assert.equal(await access.getByText('OpenCode Go explanation').count(), 0)
  assert.equal(await access.getByLabel('Console key').inputValue(), '')
})

test('stale responses stay hidden and a revoked session returns to connection without fallback', async t => {
  const { page, access, button, summary, calls, send } = await setup(t)
  await summary.click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.evaluate(() => go.replies[0].resolve(JSON.stringify({ ...JSON.parse(go.replies[0].answer), revision: 998 })))
  await access.getByText(/selection or session changed/).waitFor()
  assert.equal(await button('Retry').count(), 0)
  assert.doesNotMatch(await access.innerText(), /Returns <img>/)
  await button('Check session').press('Enter')
  await send()
  await page.waitForFunction(() => go.replies.length === 2)
  await page.evaluate(() => go.replies[1].reject('disconnected'))
  await access.getByText(/Session ended/).waitFor()
  assert.ok(await button('Connect').isDisabled())
  assert.deepEqual((await calls()).map(c => c[0]), ['go_status', 'go_begin', 'go_explain', 'go_status', 'go_begin', 'go_explain'])
})

test('invalid authorization clears the session and reconnecting needs fresh approvals', async t => {
  const { page, access, button, summary, calls, send, approve } = await setup(t)
  await summary.click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.evaluate(() => {
    go.connected = false
    go.replies[0].reject('invalid_key')
  })
  await access.getByText(/Check your Console key/).waitFor()
  assert.equal(await button('Retry').count(), 0)
  assert.equal(await button('Send selection').count(), 0)
  const key = access.getByLabel('Console key')
  assert.equal(await key.inputValue(), '')
  await key.fill('fixture')
  assert.ok(await button('Connect').isDisabled())
  await access.getByLabel(/extra charges/).check()
  await button('Connect').click()
  await approve.waitFor()
  assert.equal(await approve.isChecked(), false)
  assert.ok(await button('Send selection').isDisabled())
  assert.equal((await calls()).filter(([name]) => name === 'go_explain').length, 1)
})

test('dismissal before reservation resolves never passes the key or disconnects a later session', async t => {
  const { page, summary, access, button, calls } = await setup(t, false)
  async function connect() {
    await summary.press('Enter')
    await access.getByLabel('Console key').fill('fixture')
    await access.getByLabel(/extra charges/).check()
    await button('Connect').click()
  }
  await page.evaluate(() => { go.delayBegin = true })
  await connect()
  await page.waitForFunction(() => !!go.releaseBegin)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { go.delayBegin = false })
  await connect()
  await access.getByText('Connected', { exact: true }).waitFor()
  await page.evaluate(() => go.releaseBegin())
  await page.waitForFunction(() => go.calls.some(([name]) => name === 'go_disconnect'))
  assert.deepEqual((await calls()).at(-1), ['go_disconnect', { attemptId: attempt(1) }])
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'go_connect').map(call => call.at(-1)), [attempt(2)])
  await button('Check session').click()
  await access.getByText('Connected', { exact: true }).waitFor()
})

test('late connect cleanup targets the cancelled attempt after reconnect', async t => {
  const { page, summary, access, button, calls } = await setup(t, false)
  await summary.click()
  async function connect() {
    await access.getByLabel('Console key').fill('fixture')
    await access.getByLabel(/extra charges/).check()
    await button('Connect').press('Enter')
  }
  await page.evaluate(() => { go.hold = true })
  await connect()
  await page.waitForFunction(() => !!go.done)
  await button('Cancel connection').click()
  await page.evaluate(() => { go.hold = false })
  await connect()
  await access.getByText('Connected', { exact: true }).waitFor()
  await page.evaluate(sessionId => go.done({ connected: true, sessionId }), sessionId)
  await page.waitForFunction(() => go.calls.filter(([cmd]) => cmd === 'go_disconnect').length === 2)
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'go_disconnect'), [
    ['go_disconnect', { attemptId: attempt(1) }], ['go_disconnect', { attemptId: attempt(1) }],
  ])
  assert.equal(await page.evaluate(() => go.connected), true)
})

test('cancellation on either side of a delayed reservation prevents sending the selection', async t => {
  const { page, summary, button, send, calls, access } = await setup(t)
  await summary.click()
  await page.evaluate(() => { go.delayBegin = true })
  await send()
  await page.waitForFunction(() => !!go.releaseBegin)
  await button('Cancel').click()
  const [, { requestId }] = (await calls())[1]
  await page.evaluate(() => go.releaseBegin())
  await page.waitForFunction(() => go.calls.length >= 4)
  assert.deepEqual((await calls()).slice(1), [
    ['go_begin', { kind: 'explain', sessionId, requestId }],
    ['go_cancel', { requestId }], ['go_cancel', { requestId }],
  ])
  assert.match(await access.innerText(), /Cancelled before sending/)
  assert.ok(await button('Retry').isDisabled())
})

test('reopening review after success describes current sharing controls without claiming history', async t => {
  const { page, review, access, summary, send, calls, approve, button } = await setup(t)
  await summary.press('Enter')
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  await access.getByRole('group', { name: 'OpenCode Go explanation' }).waitFor()
  await review.press('Enter')
  await access.waitFor({ state: 'hidden' })
  await review.press('Enter')
  await summary.waitFor()
  assert.doesNotMatch(await access.innerText(), /Local only|No source shared/)
  assert.match(await access.innerText(), /No automatic sharing/)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_explain'])
  await summary.press('Enter')
  await access.getByText('Connected', { exact: true }).waitFor()
  assert.equal(await access.locator('dt').filter({ hasText: /^OpenCode Go$/ }).evaluate(el => el.nextElementSibling.textContent),
    'Manual approval required')
  assert.equal(await approve.isChecked(), false)
  assert.ok(await button('Send selection').isDisabled())
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_explain', 'go_status'])
})

async function refocus({ page, access }) {
  await page.evaluate(() => {
    window.holdDisk = true
    window.events['tauri://focus']({ event: 'tauri://focus' })
  })
  await access.getByText(/Checking disk/).waitFor()
  await page.waitForFunction(() => !!window.releaseDisk)
  return async status => {
    await page.evaluate(value => {
      window.releaseDisk(value)
      delete window.releaseDisk
      window.holdDisk = false
    }, status)
    await access.getByText(status === 'unchanged' ? /Disk matches save/ : /Check the file on disk/).waitFor()
  }
}

test('disk refocus preserves pending and completed answers until a confirmed change', async t => {
  const app = await setup(t)
  const { page, access, summary, send, button, calls } = app
  const answer = access.getByRole('group', { name: 'OpenCode Go explanation' })
  await summary.press('Enter')
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  const finishPending = await refocus(app)
  assert.ok(await button('Cancel').isEnabled())
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_explain'])
  await finishPending('unchanged')
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  await answer.waitFor()
  const link = answer.getByRole('button', { name: /Block summary.*Returns/ })
  await link.focus()
  const finishAnswer = await refocus(app)
  assert.ok(await focused(link))
  await finishAnswer('unchanged')
  assert.ok(await focused(link))
  const finishChange = await refocus(app)
  await finishChange('modified')
  assert.equal(await answer.count(), 0)
  assert.equal(await button('Send selection').count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_explain'])
})

test('disk refocus gates approved sends and retries without dispatching on completion', async t => {
  const app = await setup(t)
  const { page, summary, approve, button, calls } = app
  await summary.click()
  for (const name of ['Send selection', 'Retry']) {
    await approve.check()
    const action = button(name)
    assert.ok(await action.isEnabled())
    const before = await calls()
    const finish = await refocus(app)
    assert.ok(await action.isDisabled())
    await finish('unchanged')
    assert.ok(await action.isEnabled())
    assert.deepEqual(await calls(), before)
    if (name === 'Send selection') {
      await action.click()
      await page.waitForFunction(() => go.replies.length === 1)
      await page.evaluate(() => go.replies[0].reject('unavailable'))
      await button('Retry').waitFor()
    }
  }
})

test('disk refocus cancels only after replacement and discards the late answer', async t => {
  const app = await setup(t)
  const { page, summary, access, send, calls } = app
  await summary.click()
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  const finish = await refocus(app)
  assert.equal((await calls()).at(-1)[0], 'go_explain')
  await finish('replaced')
  const requestId = (await calls())[2][1].selection.requestId
  assert.deepEqual((await calls()).at(-1), ['go_cancel', { requestId }])
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  const restored = await refocus(app)
  await restored('unchanged')
  assert.equal(await access.getByRole('group', { name: 'OpenCode Go explanation' }).count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['go_status', 'go_begin', 'go_explain', 'go_cancel'])
})
