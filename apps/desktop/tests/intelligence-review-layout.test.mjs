import assert from 'node:assert/strict'
import test from 'node:test'
import { a, focused, setup } from './pinFixture.mjs'

function inView(item) {
  return item.evaluate(el => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      resolve(entry.intersectionRatio > .98)
    })
    observer.observe(el)
  }))
}

async function openReview(t, mode = 'ready', text = 'function read() { return 42 }') {
  t.after(async () => {
    assert.deepEqual(errors, [])
    const expected = ['explanation_preflight']
    if (mode !== 'denied') expected.push(['check_active_disk', { path: '/project/' + a }])
    if (mode === 'session') expected.push('go_status')
    assert.deepEqual(await page.evaluate(() => actions), expected)
  })
  const { page, quick, key, errors } = await setup(t, 320)
  await page.evaluate(({ mode, a, text }) => {
    window.actions = []
    Object.defineProperty(navigator, 'clipboard', { value: {
      readText: () => actions.push('read'),
      writeText: () => actions.push('write'),
      write: () => actions.push('write'),
    } })
    window.files[a] = mode === 'warning' ? 'function read() { const password = "fixture" }' : text
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command === 'go_status') {
        actions.push(command)
        return { connected: false, sessionId: null }
      }
      if (command === 'check_active_disk') {
        actions.push([command, args])
        return 'unchanged'
      }
      if (command !== 'explanation_preflight') return invoke(command, args)
      actions.push(command)
      if (mode === 'denied') return null
      return { providers: [
        { id: 'chatgpt', status: 'disabled' }, { id: 'claude', status: 'unsupported' },
        { id: 'opencode', status: 'unsupported' }, { id: 'opencode-go', status: 'disabled' },
      ] }
    }
  }, { mode, a, text })
  await quick(a)
  await key('F8')
  const trigger = page.getByRole('button', { name: 'Review AI access' })
  await trigger.press('Enter')
  const access = page.getByRole('region', { name: 'AI access', exact: true })
  const source = access.getByRole('button', { name: 'Review source' })
  await access.getByText(mode === 'denied' ? 'Unable to verify AI access.' : 'Selection review').waitFor()
  return { page, access, source, key, trigger }
}

test('narrow F8 review shows direct status and the manual route before any source or billing details', async t => {
  const { page, access, source, key, trigger } = await openReview(t, 'session')
  const hint = access.getByText('for manual handoff')
  for (const item of [access.getByText('Selection review'), source, hint]) {
    assert.ok(await inView(item))
  }
  assert.equal(await access.locator('pre, textarea, input').count(), 0)
  assert.doesNotMatch(await access.innerText(), /Use balance|paid overflow|return 42/)
  await key('Tab')
  assert.ok(await focused(source))
  await key('Space')
  assert.equal(await access.getByLabel('Reviewed source').textContent(), 'function read() { return 42 }')
  await access.getByText('Preview AI prompt').press('Enter')
  assert.ok(await access.getByRole('button', { name: 'Copy prompt' }).isDisabled())
  await key('Escape')
  await key('Escape')
  assert.ok(await focused(source))
  await key('Tab')
  const summary = access.locator('.go-details > summary')
  assert.ok(await focused(summary))
  await key('Enter')
  await access.getByText('Not connected').waitFor()
  assert.match(await access.innerText(), /Use balance/)
  const billing = access.locator('.go-info > summary')
  await billing.evaluate(node => node.scrollIntoView({ block: 'end' }))
  await billing.press('Enter')
  await access.locator('.go-info p').first().waitFor()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.ok(await inView(billing))
  assert.ok(await inView(access.locator('.go-info p').first()))
  await key('Escape')
  const policy = access.locator('.go-automatic > summary')
  assert.ok(await access.locator('dl').isHidden())
  await policy.evaluate(node => node.scrollIntoView({ block: 'end' }))
  await policy.click()
  await access.locator('dl').waitFor()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.ok(await inView(policy))
  assert.ok(await inView(access.locator('dl dt').first()))
  await summary.focus()
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 600 })
    await page.waitForFunction(el => el.clientWidth > 240, await access.elementHandle())
    assert.ok(await access.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('dt, dd')].every(row => row.clientHeight <= Math.ceil(parseFloat(getComputedStyle(row).lineHeight)))))
  }
  await key('Escape')
  assert.ok(await focused(summary))
  await key('Escape')
  assert.ok(await focused(trigger))
})

for (const mode of ['warning', 'denied']) {
  test('source remains reviewable without advertising a manual route on ' + mode, async t => {
    const { access, source } = await openReview(t, mode)
    assert.doesNotMatch(await access.innerText(), /manual handoff|fixture/i)
    await source.click()
    assert.ok(await access.getByLabel('Reviewed source').isVisible())
    assert.doesNotMatch(await access.innerText(), /Preview AI prompt|manual handoff/i)
    if (mode === 'warning') assert.match(await access.innerText(), /Possible credential/)
  })
}

test('Tab reaches the manual route without scrolling through a long source review', async t => {
  const text = ['function read() {', ...Array.from({ length: 25 }, (_, i) => '  const item' + i + ' = ' + i),
    '  return item0', '}'].join('\n')
  const { access, source, key } = await openReview(t, 'ready', text)
  await source.press('Enter')
  assert.ok(await inView(access.getByText('No automatic sharing · Disk matches save')))
  await key('Tab')
  assert.ok(await focused(access.getByLabel('Reviewed source')))
  await key('Tab')
  const prompt = access.getByText('Preview AI prompt')
  assert.ok(await focused(prompt))
  assert.ok(await inView(prompt))
  assert.equal(await access.getByLabel('Selection prompt').count(), 0)
  await key('Escape')
  assert.ok(await focused(source))
})
