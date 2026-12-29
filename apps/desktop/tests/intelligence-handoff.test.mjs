import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, source } from './intelligence-fixture.mjs'

const workspace = { id: 'project', relativePath: 'sample.ts' }
const path = '/project/sample.ts'
const selected = source.slice(source.indexOf('function')).replaceAll('\r\n', '\n')

async function setup(t, text = source) {
  t.after(async () => {
    assert.deepEqual(await page.evaluate(() => [reads, requests.length]), [0, 0])
    for (const call of await page.evaluate(() => checks)) {
      assert.deepEqual(call, { command: 'explanation_preflight', args: { ...workspace, path } })
    }
  })
  const page = await mount(t)
  await page.evaluate(workspace => {
    window.writes = []
    window.checks = []
    window.reads = 0
    Object.defineProperty(navigator, 'clipboard', { value: {
      readText() { window.reads++ },
      async writeText(text) {
        if (window.failed) throw Error('private failure')
        writes.push(text)
      },
    } })
    window.__TAURI_INTERNALS__ = {
      async invoke(command, args) {
        checks.push({ command, args })
        if (window.hold) await new Promise(resolve => { window.release = resolve })
        if (window.denied) return { providers: [] }
        return { providers: ['chatgpt', 'claude', 'opencode', 'opencode-go'].map((id, i) =>
          ({ id, status: i === 0 || i === 3 ? 'disabled' : 'unsupported' })) }
      },
    }
    render({ workspace })
  }, workspace)
  const select = (text, revision = 0) => page.evaluate(input => window.select(input), { text, path, revision })
  await select(text)
  const button = name => page.getByRole('button', { name, exact: true })
  const preview = page.getByText('Preview AI prompt', { exact: true })
  const prompt = page.getByLabel('Selection prompt')
  const input = page.getByRole('textbox', { name: 'Paste JSON response' })
  const consent = page.getByRole('checkbox')
  const copy = button('Copy prompt')
  const check = button('Check response')
  async function review() {
    await button('Review AI access').press('Enter')
    await button('Review source').press('Enter')
  }
  async function open() {
    await review()
    await preview.press('Enter')
  }
  return { page, button, preview, prompt, input, consent, copy, check, review, open, select }
}

function response(prompt) {
  const target = JSON.parse(prompt.split('\n').find(line => line.startsWith('{"requestId"')))
  const from = target.from + selected.indexOf('JSON.parse')
  return JSON.stringify({ ...target, behavior: { from, to: from + 10, text: 'Parses <img src=x> as text.' },
    strengths: [{ text: 'Skips empty input.', from: target.from + selected.indexOf('if'), to: from }],
    tradeoffs: [] })
}

test('workspace handoff previews only the verified selection, copies once and links inert claims', async t => {
  const { page, review, preview, prompt, copy, consent, input, check } = await setup(t)
  await review()
  assert.equal(await prompt.count(), 0)
  await preview.press('Space')
  const text = await prompt.textContent()
  assert.ok(text.includes('\n' + selected + '\n'))
  assert.doesNotMatch(text, /prefix|sample.ts|project|🌿/)
  assert.ok(await copy.isDisabled())
  assert.ok(await check.isDisabled())
  await consent.press('Space')
  assert.deepEqual(await page.evaluate(() => writes), [])
  await copy.press('Enter')
  await page.getByText('Prompt copied.').waitFor()
  assert.deepEqual(await page.evaluate(() => writes), [text])
  assert.ok(await copy.isDisabled())
  await input.fill(response(text))
  await check.press('Enter')
  const result = page.getByRole('group', { name: 'Pasted explanation' })
  assert.ok(await result.evaluate(el => el === document.activeElement))
  assert.equal(await result.locator('img, a, textarea').count(), 0)
  await result.getByRole('button', { name: /Parses <img.*line 4/ }).press('Enter')
  await result.getByText('Strengths').press('Enter')
  await result.getByRole('button', { name: /Skips empty input.*line 3/ }).press('Space')
  assert.deepEqual(await page.evaluate(() => jumps), [4, 3])
  await page.keyboard.press('Escape')
  assert.equal(await result.count(), 0)
  assert.ok(await preview.evaluate(el => el === document.activeElement))
})

test('cancel resets consent and target, malformed, oversized and stale replies recover locally', async t => {
  const { page, open, preview, prompt, consent, input, check } = await setup(t)
  await open()
  const old = response(await prompt.textContent())
  await consent.check()
  await input.fill(old)
  await input.press('Escape')
  await preview.click()
  assert.ok(!await consent.isChecked())
  assert.equal(await input.inputValue(), '')
  await input.fill(old)
  await check.click()
  const alert = page.locator('.handoff-error')
  assert.match(await alert.innerText(), /different prompt/)
  await input.fill('x'.repeat(8193))
  assert.match(await alert.innerText(), /8,192/)
  assert.ok(await check.isDisabled())
  const valid = response(await prompt.textContent())
  for (const raw of ['not JSON', valid.replace('{"requestId"', '{"revision":0,"requestId"'), valid.replace('Skips empty input.', '??')]) {
    await input.fill(raw)
    await check.click()
    assert.match(await alert.innerText(), /Check the JSON/)
    assert.ok(await input.evaluate(el => el === document.activeElement))
  }
  await input.fill(valid)
  await check.click()
  await page.getByText('Pasted explanation', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => writes), [])
})

test('late workspace checks cannot write after dismissal, edits, grant replacement or local-only mode', async t => {
  const { page, open, select, consent, copy, prompt, button } = await setup(t)
  for (const change of [
    () => page.getByText('Cancel handoff', { exact: true }).click(),
    () => select(source.replace('raw: string', 'raw: any'), 1),
    () => page.evaluate(workspace => render({ workspace }), { ...workspace, id: 'other' }),
    () => page.evaluate(() => render({ localOnly: true })),
  ]) {
    await page.evaluate(workspace => render({ workspace, block: null }), workspace)
    await select(source)
    await open()
    await consent.check()
    await page.evaluate(() => { window.hold = true })
    await copy.click()
    await page.waitForFunction(() => !!window.release)
    await change()
    assert.equal(await prompt.count(), 0)
    await page.evaluate(() => { window.hold = false; release(); delete window.release })
    assert.deepEqual(await page.evaluate(() => writes), [])
  }
  assert.equal(await button('Review AI access').count(), 0)
})

test('warnings and invalid preflight withhold handoff and revoked copy or clipboard errors can recover', async t => {
  const flagged = source.replace('  if', '  const password = "fixture"\n  if')
  const { page, select, review, preview, open, copy, consent, prompt } = await setup(t, flagged)
  await review()
  await page.getByText('OpenCode Go', { exact: true }).waitFor()
  assert.equal(await preview.count(), 0)
  await select(source, 1)
  await page.evaluate(() => { window.denied = true })
  await review()
  await page.getByText('Unable to verify AI access.').waitFor()
  assert.equal(await preview.count(), 0)
  await select(source, 2)
  await page.evaluate(() => { window.denied = false })
  await open()
  for (const denied of [true, false]) {
    await consent.check()
    await page.evaluate(denied => { window.denied = denied; window.failed = !denied }, denied)
    await copy.click()
    await page.getByText(/Copy failed/).waitFor()
    assert.deepEqual(await page.evaluate(() => writes), [])
    assert.doesNotMatch(await page.locator('#context').textContent(), /private failure/)
    await consent.uncheck()
  }
  await page.evaluate(() => { window.failed = false })
  await consent.check()
  await copy.click()
  await page.getByText('Prompt copied.').waitFor()
  assert.deepEqual(await page.evaluate(() => writes), [await prompt.textContent()])
})

test('deferred clipboard data waits for current authorization and is discarded on cancel', async t => {
  const { page, open, consent, copy, prompt, preview } = await setup(t)
  await page.evaluate(() => {
    window.ClipboardItem = class {
      constructor(parts) { this.data = parts['text/plain'] }
    }
    navigator.clipboard.write = async ([item]) => {
      window.attempted = true
      writes.push(await (await item.data).text())
    }
    navigator.clipboard.writeText = async () => writes.push('unexpected fallback')
  })
  await open()
  await consent.check()
  await page.evaluate(() => { window.hold = true })
  await copy.click()
  await page.waitForFunction(() => window.attempted && !!window.release)
  assert.deepEqual(await page.evaluate(() => writes), [])
  await copy.press('Escape')
  await page.evaluate(() => { window.hold = false; release() })
  await preview.press('Enter')
  await consent.check()
  await copy.press('Enter')
  await page.getByText('Prompt copied.').waitFor()
  assert.deepEqual(await page.evaluate(() => writes), [await prompt.textContent()])
})

test('a checked result disappears with the reviewed selection and cannot be replayed', async t => {
  const { page, select, open, prompt, input, check } = await setup(t)
  await open()
  const old = response(await prompt.textContent())
  await input.fill(old)
  await check.press('Enter')
  const result = page.getByRole('group', { name: 'Pasted explanation' })
  await result.waitFor()
  await select(source, 1)
  assert.equal(await result.count(), 0)
  await open()
  await input.fill(old)
  await check.click()
  assert.match(await page.locator('.handoff-error').innerText(), /different prompt/)
  assert.equal(await result.count(), 0)
})

function fence(json) {
  return '```json\n' + json + '\n```'
}

test('one JSON fence keeps checked links and accepts the exact raw size limit', async t => {
  const { page, open, prompt, input, check } = await setup(t)
  await open()
  const answer = fence(response(await prompt.textContent())).padEnd(8192)
  await input.fill(answer)
  await check.press('Enter')
  const result = page.getByRole('group', { name: 'Pasted explanation' })
  assert.ok(await result.isVisible())
  await result.getByRole('button', { name: /Parses <img.*line 4/ }).press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [4])
  assert.deepEqual(await page.evaluate(() => writes), [])
})

test('handoff rejects extra payloads and unsupported wrappers, preserving the draft for keyboard repair', async t => {
  const { page, open, prompt, input, check } = await setup(t)
  await open()
  const valid = response(await prompt.textContent())
  const wrapped = fence(valid)
  const alert = page.locator('.handoff-error')
  for (const raw of [
    valid + valid, wrapped + '\n' + wrapped, fence(valid + '\n' + valid),
    'Here you go\n' + wrapped, wrapped + '\nMore', valid + '\nMore',
    wrapped.replace('json', 'javascript'), wrapped.replace('json', ''), wrapped.slice(0, -1),
    fence(valid.replace('{"requestId"', '{"revision":0,"requestId"')),
    fence(valid.replace('Skips empty input.', '??')),
  ]) {
    await input.fill(raw)
    await input.evaluate(el => el.setSelectionRange(4, 4))
    await check.press('Enter')
    assert.match(await alert.innerText(), /Check the JSON/)
    assert.equal(await input.inputValue(), raw)
    assert.deepEqual(await input.evaluate(el => [document.activeElement === el, el.selectionStart, el.selectionEnd]), [true, 4, 4])
    assert.equal(await input.getAttribute('aria-invalid'), 'true')
  }
  await input.fill(wrapped.padEnd(8193))
  assert.match(await alert.innerText(), /8,192/)
  assert.ok(await check.isDisabled())
  assert.equal(await input.inputValue(), fence(valid.replace('Skips empty input.', '??')))
  await input.fill('  ' + wrapped.replace('json', 'JSON').replaceAll('\n', '\r\n') + '\n')
  assert.equal(await alert.innerText(), '')
  await check.click()
  assert.ok(await page.getByRole('group', { name: 'Pasted explanation' }).isVisible())
  assert.deepEqual(await page.evaluate(() => [writes.length, checks.length]), [0, 1])
})

test('fenced responses still require the current target and meaningful citations', async t => {
  const { page, open, prompt, input, check, select } = await setup(t)
  await open()
  const old = response(await prompt.textContent())
  await select(source, 1)
  await open()
  const current = JSON.parse(response(await prompt.textContent()))
  const brace = { ...current.behavior, from: current.to - 1, to: current.to }
  for (const [answer, message] of [
    [old, /different prompt/],
    [JSON.stringify({ ...current, behavior: brace }), /citations/],
    [JSON.stringify(current) + '\nMore', /without commentary/],
  ]) {
    await input.fill(fence(answer))
    await check.click()
    assert.match(await page.locator('.handoff-error').innerText(), message)
    assert.equal(await input.inputValue(), fence(answer))
    assert.equal(await page.getByRole('group', { name: 'Pasted explanation' }).count(), 0)
  }
  await input.press('Escape')
  assert.deepEqual(await page.evaluate(() => [writes.length, jumps.length]), [0, 0])
})
