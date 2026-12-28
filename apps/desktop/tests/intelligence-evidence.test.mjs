import assert from 'node:assert/strict'
import test from 'node:test'
import { mount, source } from './intelligence-fixture.mjs'

async function setup(t, text = source) {
  const page = await mount(t)
  await page.evaluate(text => select({ text, expandTradeoffs: true }), text)
  const group = page.getByRole('group', { name: 'Local parser evidence' })
  const summary = group.getByRole('button', { name: /^Block summary/ })
  const tradeoff = group.getByRole('button', { name: /SyntaxError/ })
  const excerpt = group.locator('.explanation-evidence')
  return { page, group, summary, tradeoff, excerpt }
}

test('focus previews one cited line, Escape and blur dismiss it, Enter still jumps', async t => {
  const { page, summary, tradeoff, excerpt } = await setup(t)
  assert.equal(await excerpt.count(), 0)
  await summary.focus()
  assert.equal(await excerpt.locator('small').innerText(), 'L3')
  assert.equal(await excerpt.locator('code').textContent(), 'if (!raw) return null')
  await tradeoff.focus()
  assert.equal(await excerpt.count(), 1)
  assert.equal(await excerpt.locator('small').innerText(), 'L4')
  assert.equal(await excerpt.locator('code').textContent(), 'return JSON.parse(raw)')
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await page.keyboard.press('Escape')
  assert.equal(await excerpt.count(), 0)
  assert.ok(await tradeoff.evaluate(node => node === document.activeElement))
  await summary.focus()
  await summary.blur()
  assert.equal(await excerpt.count(), 0)
  await tradeoff.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [4])
})

test('hover preserves link position and focus, wraps a long line and never reads neighboring source', async t => {
  const declaration = 'function read() { return 42 /* <img src=https://invalid.example/> ' + '🌿'.repeat(90) + ' */ }'
  const { page, group, summary, excerpt } = await setup(t, '\n' + declaration + ' function neighbor() {}')
  const before = await summary.boundingBox()
  await summary.hover()
  const code = await excerpt.locator('code').textContent()
  assert.ok(code.endsWith('…') && code.length <= 160 && code.isWellFormed())
  assert.equal(await excerpt.locator('img, a, button').count(), 0)
  assert.ok(await group.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await summary.boundingBox(), before)
  assert.ok(await page.evaluate(() => document.activeElement === document.body))
  assert.deepEqual(await page.evaluate(() => [jumps, requests]), [[], []])
  await page.mouse.move(319, 530)
  assert.equal(await excerpt.count(), 0)
  await summary.click()
  assert.deepEqual(await page.evaluate(() => jumps), [2])
  await page.evaluate(() => select({ text: '\nfunction read() { return 42 } function neighbor() {}' }))
  assert.equal(await excerpt.count(), 0)
  await summary.blur()
  await summary.focus()
  assert.equal(await excerpt.locator('code').textContent(), 'function read() { return 42 }')
})

test('stale inputs, same-name replacements and incomplete contexts cannot retain or restore excerpts', async t => {
  const { page, summary, excerpt } = await setup(t)
  await summary.focus()
  await excerpt.waitFor()
  await page.evaluate(text => render({ text: text.replace('raw', 'arg') }), source)
  assert.equal(await excerpt.count(), 0)
  await summary.blur()
  await summary.focus()
  assert.equal(await excerpt.count(), 0)
  await page.evaluate(text => render({ text }), source)
  assert.equal(await excerpt.count(), 0)
  await summary.blur()
  await summary.focus()
  await excerpt.waitFor()
  await page.evaluate(text => select({ text }), source)
  assert.equal(await excerpt.count(), 0)
  await summary.blur()
  await summary.focus()
  await excerpt.waitFor()
  await page.evaluate(text => select({ text, revision: 1 }), source.replace('null', 'false'))
  assert.equal(await excerpt.count(), 0)
  await page.evaluate(() => select({ text: '/** ' + 'x'.repeat(810) + ' */\nfunction read() { return 42 }' }))
  await page.getByRole('button', { name: /Returns 42/ }).focus()
  assert.equal(await excerpt.count(), 0)
  assert.ok(await page.evaluate(() => document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))))
})

test('workspace changes clear hover without preflight and provider evidence stays outside local insights', async t => {
  const { page, summary, excerpt } = await setup(t)
  await page.evaluate(() => {
    window.calls = []
    window.__TAURI_INTERNALS__ = { invoke: command => calls.push(command) }
    render({ workspace: { id: 'a', relativePath: 'sample.ts' } })
  })
  await summary.hover()
  await excerpt.waitFor()
  await page.evaluate(() => render({ workspace: { id: 'b', relativePath: 'sample.ts' } }))
  assert.equal(await excerpt.count(), 0)
  assert.deepEqual(await page.evaluate(() => [calls, jumps, requests]), [[], [], []])
  await page.evaluate(text => select({ text, enabled: true }), source)
  await page.waitForFunction(() => requests.length === 1)
  await page.evaluate(() => answer(0, 'Provider claim'))
  await page.getByText('Provider explanation').click()
  await page.getByRole('button', { name: /Provider claim/ }).focus()
  assert.equal(await excerpt.count(), 0)
  assert.equal(await page.locator('details .explanation-evidence code').textContent(), 'return JSON.parse(raw)')
  assert.deepEqual(await page.evaluate(() => [calls, jumps]), [[], []])
})

test('validated lines follow focus and hover without replaying on callback changes', async t => {
  const { page, summary, tradeoff, excerpt } = await setup(t)
  await page.evaluate(() => {
    window.lines = []
    render({ onEvidenceLine: line => lines.push(['first', line]) })
  })
  await summary.focus()
  assert.deepEqual(await page.evaluate(() => lines), [['first', 3]])
  await page.evaluate(() => render({ onEvidenceLine: line => lines.push(['current', line]) }))
  await tradeoff.hover()
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  assert.equal(await excerpt.locator('small').textContent(), 'L4')
  await summary.blur()
  assert.deepEqual(await page.evaluate(() => lines), [['first', 3], ['current', 4]])
  await page.mouse.move(319, 530)
  await summary.focus()
  await page.keyboard.press('Escape')
  assert.deepEqual(await page.evaluate(() => lines.slice(2)), [
    ['current', undefined], ['current', 3], ['current', undefined],
  ])
  assert.deepEqual(await page.evaluate(() => [jumps, requests]), [[], []])
  await tradeoff.press('Enter')
  await page.evaluate(() => unmount())
  assert.deepEqual(await page.evaluate(() => [lines.slice(-2), jumps]), [[['current', 4], ['current', undefined]], [4]])
})

test('scope changes clear the highlight once and stale or partial source cannot report a line', async t => {
  const { page, summary } = await setup(t)
  await page.evaluate(() => {
    window.lines = []
    render({ workspace: { id: 'a', relativePath: 'sample.ts' }, onEvidenceLine: line => lines.push(line) })
  })
  await summary.hover()
  await page.evaluate(() => render({ workspace: { id: 'b', relativePath: 'sample.ts' } }))
  assert.deepEqual(await page.evaluate(() => lines), [3, undefined])
  await summary.focus()
  await page.evaluate(() => render({ text: 'different buffer' }))
  await summary.blur()
  await summary.focus()
  await page.evaluate(() => select({ text: '/** ' + 'x'.repeat(810) + ' */\nfunction read() { return 42 }' }))
  await page.getByRole('button', { name: /Returns 42/ }).focus()
  await page.evaluate(() => unmount())
  assert.deepEqual(await page.evaluate(() => lines), [3, undefined, 3, undefined])
})

test('detaching the reporter clears its line and a new scope never inherits an active excerpt', async t => {
  const { page, summary, excerpt } = await setup(t)
  await summary.focus()
  await excerpt.waitFor()
  await page.evaluate(() => {
    window.lines = []
    render({ onEvidenceLine: line => lines.push(line) })
    render({ onEvidenceLine: undefined })
  })
  assert.deepEqual(await page.evaluate(() => lines), [3, undefined])
  assert.equal(await excerpt.count(), 1)
  await page.evaluate(() => render({ path: 'other.ts', onEvidenceLine: line => lines.push(line) }))
  assert.equal(await excerpt.count(), 0)
  assert.deepEqual(await page.evaluate(() => lines), [3, undefined])
})
