import assert from 'node:assert/strict'
import test from 'node:test'
import { a, focused, setup } from './pinFixture.mjs'

async function open(t) {
  const { page, quick, key, errors } = await setup(t, 320)
  await page.setViewportSize({ width: 320, height: 650 })
  await page.evaluate(a => {
    window.files[a] = 'function read() { return 42 }'
    window.writes = []
    window.checks = 0
    window.reads = 0
    Object.defineProperty(navigator, 'clipboard', { value: {
      readText() { window.reads++ },
      async write([item]) {
        const blob = await item.getType('text/plain')
        if (window.fail) throw Error('fixture failure')
        writes.push(await blob.text())
      },
    } })
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (command, args) => {
      if (command !== 'explanation_preflight') return invoke(command, args)
      window.checks++
      if (window.hold) await new Promise(resolve => { window.release = resolve })
      return { providers: ['chatgpt', 'claude', 'opencode', 'opencode-go'].map((id, i) =>
        ({ id, status: i === 0 || i === 3 ? 'disabled' : 'unsupported' })) }
    }
  }, a)
  await quick(a)
  await key('F8')
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Review AI access').press('Enter')
  await button('Review source').press('Enter')
  const preview = page.getByText('Preview AI prompt', { exact: true })
  await preview.press('Enter')
  const region = page.getByRole('region', { name: 'Manual AI handoff' })
  return {
    page, key, errors, preview, region, consent: region.getByRole('checkbox'),
    prompt: region.getByLabel('Selection prompt'), input: region.getByRole('textbox'),
    copy: button('Copy prompt'), check: button('Check response'),
  }
}

function inView(locator) {
  return locator.evaluate(el => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      resolve(entry.intersectionRatio > .98)
    })
    observer.observe(el)
  }))
}

test('narrow handoff recovers from copy and validation failure without losing text or consent boundaries', async t => {
  const { page, key, errors, preview, region, consent, prompt, input, copy, check } = await open(t)
  const text = await prompt.textContent()
  assert.ok(await copy.isDisabled())
  await consent.check()
  await page.evaluate(() => { window.fail = true })
  await copy.click()
  const failure = region.getByText(/Copy failed/)
  await failure.waitFor()
  assert.ok(await focused(copy))
  assert.ok(await inView(failure))
  assert.ok(await prompt.isVisible())
  await page.evaluate(() => { window.fail = false })
  await key('Enter')
  await region.getByText('Prompt copied.').waitFor()
  assert.ok(await focused(input))
  assert.ok(await inView(check))
  assert.ok(await inView(input))
  assert.ok(await inView(copy))
  assert.ok(await prompt.isHidden())
  assert.ok(await copy.isDisabled())
  assert.ok(!await consent.isChecked())
  const draft = '{"behavior":"fixture"}'
  await input.fill(draft)
  await input.evaluate(el => el.setSelectionRange(5, 5))
  await key('Control+Enter')
  assert.equal(await input.getAttribute('aria-invalid'), 'true')
  assert.deepEqual(await input.evaluate(el => [el.value, el.selectionStart, el.selectionEnd]), [draft, 5, 5])
  assert.ok(await inView(region.getByRole('alert')))
  assert.ok(await inView(input))
  const recall = region.getByText('Review copied prompt')
  await recall.press('Space')
  assert.equal(await prompt.innerText(), text)
  await prompt.press('Escape')
  assert.ok(await focused(recall))
  assert.ok(await prompt.isHidden())
  assert.equal(await input.inputValue(), draft)
  assert.ok(await copy.isDisabled())
  await consent.click()
  assert.ok(await inView(copy))
  assert.ok(await copy.isEnabled())
  await consent.uncheck()
  const target = JSON.parse(text.split('\n').find(line => line.startsWith('{"requestId"')))
  const from = target.from + text.split('\n')[1].indexOf('return')
  const behavior = { text: 'Returns 42.', from, to: from + 9 }
  await input.fill(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
  await key('Meta+Enter')
  const result = page.getByRole('group', { name: 'Pasted explanation' })
  assert.ok(await focused(result))
  await key('Escape')
  assert.ok(await focused(preview))
  assert.deepEqual(await page.evaluate(() => [writes, reads, checks]), [[text], 0, 3])
  assert.deepEqual(errors, [])
})

test('Escape after pointer copy restores a visible focus ring and cancels pending data', async t => {
  const { page, key, errors, preview, consent, copy } = await open(t)
  await consent.check()
  await page.evaluate(() => { window.hold = true })
  await copy.click()
  await page.waitForFunction(() => !!window.release)
  await key('Escape')
  await page.evaluate(() => release())
  assert.ok(await focused(preview))
  assert.ok(await inView(preview))
  assert.notEqual(await preview.evaluate(el => getComputedStyle(el).outlineStyle), 'none')
  assert.deepEqual(await page.evaluate(() => [writes, reads, checks]), [[], 0, 2])
  assert.deepEqual(errors, [])
})

test('the compact handoff keeps the invalid draft and validation message visible together', async t => {
  const { page, input, region, check } = await open(t)
  await page.setViewportSize({ width: 320, height: 570 })
  await input.fill('{}')
  await check.hover()
  await input.press('Control+Enter')
  assert.equal(await input.inputValue(), '{}')
  assert.ok(await focused(input))
  assert.ok(await inView(region.getByRole('alert')))
  assert.ok(await inView(input))
})
