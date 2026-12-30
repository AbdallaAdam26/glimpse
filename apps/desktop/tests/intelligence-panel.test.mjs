import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, mountWithClock, source } from './intelligence-fixture.mjs'

test('the active parser supplies keyboard-accessible local evidence and resets disclosures on edit', async t => {
  const page = await mount(t)
  await page.evaluate(text => select({ text }), source)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await local.getByText('Local parser evidence').waitFor()
  assert.equal(await local.locator('details[open]').count(), 0)
  for (const [label, name] of [['Strengths', /skips/], ['Trade-offs', /SyntaxError/]]) {
    const toggle = local.locator('summary').filter({ hasText: label })
    if (label === 'Trade-offs') {
      assert.match(await toggle.locator('.risk-preview').innerText(), /SyntaxError/)
    }
    await toggle.press('Enter')
    assert.ok(await toggle.evaluate(el => el === document.activeElement && el.parentElement.open))
    await local.getByRole('button', { name }).press('Space')
  }
  assert.deepEqual(await page.evaluate(() => jumps), [3, 4])
  assert.ok(await local.evaluate(node => node.scrollWidth <= node.clientWidth))
  await page.evaluate(text => select({ text, revision: 1 }), source.replace('raw: string', 'raw: any'))
  assert.equal(await local.locator('details[open]').count(), 0)
  await page.evaluate(text => select({ text, expandTradeoffs: true }), source)
  await local.getByRole('button', { name: /SyntaxError/ }).waitFor()
  await page.evaluate(() => select({ text: 'function decode() {}', line: 1 }))
  assert.equal(await page.locator('#context').innerHTML(), '')
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('Strengths arrival opens only local evidence and keeps the original resolver schedule', async t => {
  const page = await mountWithClock(t)
  await page.evaluate(text => {
    render({ expandStrengths: true })
    select({ text, enabled: true })
  }, source)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  const strength = local.getByRole('button', { name: /skips/ })
  const toggle = local.getByText('Strengths', { exact: true })
  assert.ok(await strength.isVisible())
  assert.equal(await local.locator('details[open]').count(), 1)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 0])
  await strength.press('Enter')
  await page.clock.runFor(399)
  await toggle.press('Space')
  assert.equal(await local.locator('details[open]').count(), 0)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[3], 0])
  await page.clock.runFor(1)
  await page.evaluate(() => {
    const { target, finish } = requests[0]
    const { from, to } = target
    const behavior = { from, to, text: 'Decodes the input.' }
    const strengths = [{ from, to, text: 'Checks the input first.' }]
    finish(JSON.stringify({ ...target, behavior, strengths, tradeoffs: [] }))
  })
  const heading = page.getByText('Provider explanation', { exact: true })
  await heading.press('Enter')
  const provider = page.locator('details').filter({ has: heading })
  assert.equal(await local.locator('details[open]').count(), 0)
  await toggle.press('Enter')
  assert.ok(await strength.isVisible())
  await page.clock.runFor(500)
  assert.ok(await provider.getByText('Strengths', { exact: true }).isVisible())
  assert.equal(await provider.locator('details[open]').count(), 0)
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [false])
})

test('only the latest result appears and markup stays inert with client-owned line jumps', async t => {
  const page = await mountWithClock(t)
  const open = path => page.evaluate(({ text, path }) => select({ text, path, enabled: true }), { text: source, path })
  await open('first.ts')
  await page.clock.runFor(400)
  await open('second.ts')
  await page.clock.runFor(400)
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, false])
  const attack = '<img src="https://invalid.example/x"> [go](javascript:alert(1))'
  await page.evaluate(text => answer(1, text), attack)
  const heading = page.getByText('Provider explanation')
  await heading.press('Enter')
  await page.evaluate(() => answer(0, 'Obsolete'))
  await page.getByText(attack, { exact: true }).click()
  assert.equal(await page.locator('img, a, iframe, object, #context script').count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Obsolete/)
  assert.deepEqual(await page.evaluate(() => jumps), [4])
  await page.evaluate(text => select({ text, revision: 1, path: 'second.ts', enabled: true }), source)
  assert.equal(await heading.count(), 0)
  await page.clock.runFor(400)
  await page.evaluate(() => requests[2].reject(new Error('private error')))
  await page.getByText('Local parser evidence').waitFor()
  assert.doesNotMatch(await page.locator('#context').textContent(), /private error|Provider explanation/)
})

test('mismatched snapshots and cleared selection cancel work without dispatching another request', async t => {
  const page = await mountWithClock(t)
  await page.evaluate(text => select({ text, enabled: true }), source)
  await page.clock.runFor(400)
  await page.evaluate(() => render({ text: 'different buffer' }))
  await page.clock.runFor(400)
  await page.evaluate(() => render({ block: null }))
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true])
  assert.equal(await page.locator('#context').innerHTML(), '')
})

test('partial parser evidence remains available locally and never starts a resolver', async t => {
  const page = await mountWithClock(t)
  const text = 'function value() { return 42 }\n' + Array.from({ length: 20 }, (_, i) =>
    'function call' + i + '() { value() }').join('\n')
  await page.evaluate(text => select({ text, line: 1, enabled: true }), text)
  await page.getByText('Local parser evidence · Partial').waitFor()
  await page.getByRole('button', { name: /Returns 42.*line 1/ }).click()
  await page.clock.runFor(400)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[1], 0])
})

test('replacing the resolver for the same snapshot cancels the old call and rejects replay', async t => {
  const page = await mountWithClock(t)
  await page.evaluate(text => select({ text, enabled: true }), source)
  await page.clock.runFor(400)
  await page.evaluate(() => render({
    resolve: (target, signal) => new Promise(finish => requests.push({ target, signal, finish })),
  }))
  await page.clock.runFor(400)
  const [old, next] = await page.evaluate(() => requests.map(r => r.target))
  assert.notEqual(old.requestId, next.requestId)
  assert.deepEqual({ ...old, requestId: next.requestId }, next)
  await page.evaluate(() => {
    const { target } = requests[0]
    const behavior = { text: 'Replayed', from: target.from, to: target.to }
    requests[1].finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
    answer(0, 'Cancelled')
  })
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, false])
  assert.doesNotMatch(await page.locator('#context').textContent(), /Replayed|Cancelled|Provider explanation/)
  assert.equal(await page.getByRole('status').count(), 0)
})

test('the editor byte limit gates resolver metadata while source stays local', async t => {
  const page = await mountWithClock(t)
  const head = 'function read() { /*'
  const tail = '*/ return 42 }'
  const remaining = 128 * 1024 - head.length - tail.length
  const body = '🌿'.repeat(Math.floor(remaining / 4)) + 'a'.repeat(remaining % 4)
  const open = extra => page.evaluate(text => select({ text, line: 1, enabled: true }), head + body + extra + tail)
  await open('')
  await page.clock.runFor(1000)
  const target = await page.evaluate(() => requests[0].target)
  assert.deepEqual(target, { requestId: target.requestId, revision: 0, from: 0, to: head.length + body.length + tail.length })
  await open('a')
  await page.clock.runFor(1000)
  await page.getByRole('button', { name: /Returns 42/ }).waitFor()
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true])
})

const policy = { providers: [
  { id: 'chatgpt', status: 'disabled' },
  { id: 'claude', status: 'unsupported' },
  { id: 'opencode', status: 'unsupported' },
  { id: 'opencode-go', status: 'disabled' },
] }
const workspace = { id: 'project', relativePath: 'src/sample.ts' }
const file = { path: '/project/src/sample.ts', text: source.replace('!raw', 'raw === "🌿"') }

async function access(t) {
  const page = await mount(t)
  await page.evaluate(({ file, workspace }) => {
    window.checks = []
    window.__TAURI_INTERNALS__ = {
      invoke: (command, args) => new Promise((finish, reject) => checks.push({ command, args, finish, reject })),
    }
    select(file)
    render({ workspace: { ...workspace, extra: 'ignored' } })
  }, { file, workspace })
  return {
    page,
    button: page.getByRole('button', { name: 'Review AI access' }),
    review: page.getByRole('region', { name: 'AI access' }),
    finish: (index, reply = policy) => page.evaluate(([i, value]) => checks[i].finish(value), [index, reply]),
  }
}

test('access review is keyboard-only capable and sends exactly workspace identity after activation', async t => {
  const { page, button, review, finish } = await access(t)
  await button.focus()
  assert.equal(await page.evaluate(() => checks.length), 0)
  await button.press('Enter')
  await review.getByText('Checking local policy…').waitFor()
  assert.deepEqual(await page.evaluate(() => checks.map(({ command, args }) => [command, args])),
    [['explanation_preflight', { ...workspace, path: file.path }]])
  await finish(0)
  const policyToggle = review.locator('.go-automatic > summary')
  await policyToggle.waitFor()
  assert.ok(await review.getByText('ChatGPT').isHidden())
  await policyToggle.press('Enter')
  await review.getByText('ChatGPT').waitFor()
  const bytes = Buffer.byteLength(file.text.split('\r\n').slice(1).join('\n'))
  assert.ok((await review.innerText()).includes('L2–5 · ' + bytes + ' UTF-8 bytes (LF)'))
  assert.deepEqual(await review.locator('dt, dd').allTextContents(), [
    'ChatGPT', 'Disabled', 'Claude', 'Unsupported', 'OpenCode ACP', 'Unsupported', 'OpenCode Go', 'Manual approval required',
  ])
  assert.match(await review.innerText(), /OpenCode Go · Connect or review/)
  assert.equal(await review.getByText('opencode.ai', { exact: true }).isVisible(), false)
  assert.doesNotMatch(await review.innerText(), /account|connected|signed in|quota|balance|remaining|eligible/i)
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.match(await review.innerText(), /No automatic sharing/)
  assert.match(await review.innerText(), /grants no permissions/)
  assert.doesNotMatch(await review.innerText(), /sample.ts|decode|🌿|JSON.parse/)
  assert.doesNotMatch(await review.innerText(), /Possible sensitive text/)
  assert.equal(await page.evaluate(() => requests.length), 0)
  await button.press('Escape')
  assert.equal(await review.count(), 0)
  assert.ok(await button.evaluate(el => document.activeElement === el))
})

test('Go session disclosure uses only a local status check after verification', async t => {
  const { page, button, review, finish } = await access(t)
  const details = review.locator('.go-details')
  const summary = details.locator(':scope > summary')
  await button.press('Enter')
  await review.getByText('Checking local policy…').waitFor()
  assert.equal(await review.locator('details').count(), 0)
  await finish(0)
  await summary.waitFor()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => checks.length === 2)
  await finish(1, { connected: false, sessionId: null })
  await details.getByText('Not connected').waitFor()
  assert.doesNotMatch(await details.innerText(), /zero-day retention/)
  const info = details.locator('.go-info > summary')
  await info.press('Space')
  const prose = await details.innerText()
  assert.match(prose, /opencode.ai.*No source is sent/)
  assert.match(prose, /Use balance.*beyond your subscription/)
  assert.match(prose, /zero-day retention.*region and training policy/)
  assert.ok(await details.getByRole('button', { name: 'Connect', exact: true }).isDisabled())
  assert.equal(await details.locator('input[type=password]').count(), 1)
  await page.keyboard.press('Escape')
  assert.ok(await info.evaluate(el => document.activeElement === el && !el.parentElement.open))
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth))
  await page.keyboard.press('Escape')
  assert.ok(await summary.evaluate(el => el === document.activeElement && !el.parentElement.open))
  await page.keyboard.press('Space')
  assert.ok(await details.evaluate(el => el.open))
  await page.waitForFunction(() => checks.length === 3)
  assert.deepEqual(await page.evaluate(() => checks.map(check => check.command)),
    ['explanation_preflight', 'go_status', 'go_status'])
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('Go details reset on dismissal, a new revision and workspace changes', async t => {
  const { page, button, review, finish } = await access(t)
  const details = review.locator('.go-details')
  for (let index = 0; index < 3; index++) {
    await button.click()
    await review.getByText('Checking local policy…').waitFor()
    assert.equal(await review.locator('details').count(), 0)
    await finish(index * 2)
    await details.waitFor()
    assert.equal(await details.evaluate(el => el.open), false)
    await details.locator(':scope > summary').click()
    assert.ok(await details.evaluate(el => el.open))
    if (index === 0) await button.click()
    if (index === 1) await page.evaluate(file => select({ ...file, revision: 1 }), file)
    if (index === 2) await page.evaluate(workspace => render({ workspace: { ...workspace, id: 'other' } }), workspace)
    assert.doesNotMatch(await page.locator('#context').textContent(), /opencode\.ai|qwen3/)
  }
})

test('preflight refusals and unexpected provider replies show no policy or error details', async t => {
  const { page, button, review, finish } = await access(t)
  await button.press('Space')
  await page.evaluate(() => checks[0].reject('sensitive error'))
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.doesNotMatch(await review.innerText(), /sensitive error|ChatGPT/)
  await button.click()
  await button.click()
  await finish(1, { ...policy, permission: 'granted' })
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.doesNotMatch(await review.innerText(), /granted|ChatGPT|Claude|OpenCode/)
  await button.click()
  await button.click()
  await finish(2, { providers: policy.providers.slice(0, 3) })
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.equal(await review.locator('dt, dd').count(), 0)
  assert.doesNotMatch(await review.innerText(), /OpenCode|paid overflow/)
  await button.click()
  await button.click()
  await finish(3, { providers: [...policy.providers.slice(0, 3), { ...policy.providers[3], host: 'invalid.example' }] })
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.equal(await review.locator('details').count(), 0)
  assert.doesNotMatch(await review.textContent(), /invalid.example|opencode\.ai|OpenCode/)
})

test('dismissal and workspace, block and file changes discard pending preflight replies', async t => {
  const { page, button, review, finish } = await access(t)
  await button.click()
  await button.press('Escape')
  await button.click()
  await finish(0)
  await review.getByText('Checking local policy…').waitFor()
  await page.evaluate(workspace => render({ workspace: { ...workspace, id: 'other' } }), workspace)
  await finish(1)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  await button.click()
  await page.evaluate(file => select({ ...file, revision: 1 }), file)
  await finish(2)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  await button.click()
  await page.evaluate(file => select({ ...file, path: '/other/src/sample.ts' }), file)
  await finish(3)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  assert.doesNotMatch(await page.locator('#context').textContent(), /ChatGPT|Claude|OpenCode/)
})

test('review requires a current complete block and matching workspace path even without insights', async t => {
  const { page, button } = await access(t)
  for (const invalid of [null, { ...workspace, id: '' }, { ...workspace, relativePath: '../sample.ts' },
    { ...workspace, relativePath: 'other.ts' }]) {
    await page.evaluate(workspace => render({ workspace }), invalid)
    assert.equal(await button.count(), 0)
  }
  await page.evaluate(({ workspace, file }) => render({ workspace, text: file.text.replace('raw', 'foo') }), { workspace, file })
  assert.equal(await button.count(), 0)
  await page.evaluate(file => select({ ...file, text: '/** ' + 'x'.repeat(810) + ' */\nfunction read() { return 42 }' }), file)
  await page.getByText(/Local parser evidence · Partial/).waitFor()
  assert.equal(await button.count(), 0)
  await page.evaluate(file => select({ ...file, text: '\nfunction read() {}' }), file)
  await button.waitFor()
  assert.equal(await page.evaluate(() => checks.length), 0)
})

test('source review mounts only on request, numbers the measured block and keeps warning values out of labels', async t => {
  const { page, button, review, finish } = await access(t)
  const lines = [
    'function review() {',
    '  const password = "fixture-only"',
    '',
    '  const header = "-----BEGIN PRIVATE KEY-----"',
    '  const apiKey = ""',
    '  const accessToken = config.value',
    '  const html = "<img src=https://invalid.example/a>🌿"',
    '  return html',
    '}',
  ]
  const text = ['const before = 0', '', ...lines, 'const after = 1'].join('\r\n').replace('only"\r\n', 'only"\r')
  await page.evaluate(input => {
    select(input)
    render({ dirty: true })
  }, { ...file, text, line: 3 })
  assert.doesNotMatch(await page.locator('#context').textContent(), /Possible sensitive text/)
  await button.press('Enter')
  assert.match(await review.innerText(), /Possible sensitive text.*Provider explanations blocked/)
  const toggle = review.getByRole('button', { name: 'Review source' })
  const preview = review.getByRole('region', { name: 'Source review' })
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await review.locator('pre').count(), 0)
  assert.doesNotMatch(await review.textContent(), /fixture-only|PRIVATE KEY/)
  await toggle.press('Space')
  const code = preview.getByLabel('Reviewed source')
  assert.equal(await code.textContent(), lines.join('\n'))
  assert.deepEqual((await preview.locator('[aria-hidden=true]').textContent()).split('\n'),
    lines.map((_, index) => String(index + 3)))
  assert.ok((await review.innerText()).includes('L3–11 · ' + Buffer.byteLength(lines.join('\n')) + ' UTF-8 bytes (LF)'))
  assert.deepEqual(await preview.getByRole('listitem').allTextContents(),
    ['L4 · Possible credential', 'L6 · Possible private key'])
  assert.match(await review.innerText(), /No automatic sharing · Unsaved changes/)
  assert.match(await preview.innerText(), /may miss sensitive text/)
  assert.equal(await preview.locator('img, a, iframe, input, script, pre button').count(), 0)
  assert.equal(await preview.getByRole('button').count(), 2)
  const credential = preview.getByRole('button', { name: 'Jump to line 4 · Possible credential', exact: true })
  const header = preview.getByRole('button', { name: 'Jump to line 6 · Possible private key', exact: true })
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth))
  await finish(0)
  await review.locator('.go-automatic > summary').press('Enter')
  await review.getByText('ChatGPT').waitFor()
  await toggle.press('Tab')
  assert.ok(await code.evaluate(el => document.activeElement === el))
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('.review-lines').scrollLeft > 0)
  await header.hover()
  assert.ok(await code.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Tab')
  assert.ok(await credential.evaluate(el => document.activeElement === el))
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  assert.ok(await header.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Space')
  await credential.click()
  assert.deepEqual(await page.evaluate(() => jumps), [4, 6, 4])
  assert.equal(await code.textContent(), lines.join('\n'))
  assert.match(await review.innerText(), /Unsaved changes/)
  await page.keyboard.press('Escape')
  assert.ok(await toggle.evaluate(el => document.activeElement === el))
  assert.equal(await review.locator('pre').count(), 0)
  assert.equal(await button.getAttribute('aria-expanded'), 'true')
  await toggle.press('Enter')
  assert.equal(await code.textContent(), lines.join('\n'))
  assert.equal(await page.evaluate(() => checks.length), 1)
  await page.evaluate(() => render({ dirty: false }))
  await review.getByText('No automatic sharing · Disk unverified').waitFor()
  assert.deepEqual(await page.evaluate(() => checks.map(({ command, args }) => [command, args])),
    [['explanation_preflight', { ...workspace, path: file.path }]])
})

test('source review sizes the exact LF selection beside its save state at narrow widths', async t => {
  const { page, button, review, finish } = await access(t)
  await page.setViewportSize({ width: 230, height: 540 })
  const first = 'function label() {\n\n  return "🌿雪é"\n}'
  const second = 'function next() { return "λ" }'
  const text = ['const prefix = "🌿"', first, second, 'const suffix = 0'].join('\n').replaceAll('\n', '\r\n')
  const preview = review.getByRole('region', { name: 'Source review' })
  for (const [line, dirty, block, count] of [[2, true, first, '4 lines'], [6, false, second, '1 line']]) {
    await page.evaluate(({ input, dirty }) => {
      select(input)
      render({ dirty })
    }, { input: { ...file, text, line }, dirty })
    assert.equal(await preview.count(), 0)
    await button.press('Enter')
    const toggle = review.getByRole('button', { name: 'Review source' })
    const state = dirty ? 'Unsaved changes' : 'Disk unverified'
    if (!dirty) {
      assert.ok(await review.getByRole('group', { name: 'Source inspection' }).isVisible())
      await finish(1)
      await review.getByText('No automatic sharing · Disk unverified').waitFor()
    }
    const range = line === 2 ? 'L2–5' : 'L6'
    const size = range + ' · ' + Buffer.byteLength(block) + ' UTF-8 bytes (LF) · ' + count
    for (const expanded of [true, false, true]) {
      await toggle.press('Space')
      assert.equal(await preview.isVisible(), expanded)
      const visible = await review.innerText()
      for (const field of ['No automatic sharing', state, 'UTF-8 bytes', range, count]) {
        assert.equal(visible.split(field).length - 1, 1, field)
      }
      const group = review.getByRole('group', { name: dirty ? 'Source inspection' : 'Manual handoff' })
      assert.equal(await group.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).innerText),
        'No automatic sharing · ' + state + '\n' + size)
    }
    assert.equal(await preview.getByLabel('Reviewed source').textContent(), block)
    assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.doesNotMatch(await preview.innerText(), /tokens|price|sent/i)
  }
  assert.deepEqual(await page.evaluate(() => checks.map(({ command, args }) => [command, args])), [
    ['explanation_preflight', { ...workspace, path: file.path }],
    ['explanation_preflight', { ...workspace, path: file.path }],
  ])
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('a revised block clears expanded source and warnings, even with a late policy reply', async t => {
  const { page, button, review, finish } = await access(t)
  const lines = Array.from({ length: 12 }, (_, index) => '  password = "example-' + index + '"')
  const text = ['','function review() {', ...lines, '}'].join('\n')
  await page.evaluate(input => select(input), { ...file, text })
  await button.click()
  const toggle = review.getByRole('button', { name: 'Review source' })
  await toggle.click()
  assert.equal(await review.getByRole('listitem').count(), 10)
  const oldWarning = await review.getByRole('button', { name: 'Jump to line 3 · Possible credential', exact: true }).elementHandle()
  assert.match(await review.innerText(), /first 10 warnings/)
  assert.equal(await review.locator('pre').textContent(), text.slice(1))
  await page.evaluate(input => select(input), { ...file, text: '\nfunction review() { return 1 }', revision: 1 })
  await finish(0)
  assert.equal(await oldWarning.evaluate(el => el.isConnected), false)
  await oldWarning.evaluate(el => el.click())
  assert.deepEqual(await page.evaluate(() => jumps), [])
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  assert.doesNotMatch(await page.locator('#context').textContent(), /example-0|Possible credential|ChatGPT/)
  await button.click()
  assert.doesNotMatch(await review.innerText(), /Possible sensitive text/)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  assert.equal(await review.locator('pre').textContent(), 'function review() { return 1 }')
  assert.equal(await review.getByRole('listitem').count(), 0)
  assert.equal(await review.getByRole('button', { name: /Jump to line/ }).count(), 0)
  assert.match(await review.innerText(), /may miss sensitive text/)
  assert.equal(await page.evaluate(() => checks.length), 2)
})
