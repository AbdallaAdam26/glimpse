import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from './intelligence-go-fixture.mjs'

async function fullyVisible(locator) {
  const ratio = await locator.evaluate(node => new Promise(resolve => {
    new IntersectionObserver(([entry], observer) => {
      observer.disconnect()
      resolve(entry.intersectionRatio)
    }).observe(node)
  }))
  assert.ok(ratio > 0.99, locator + ' visible fraction ' + ratio)
}

const source = 'function first() {\n  return 42 // ' + 'example '.repeat(22) + '\n}\nfunction other() { return 5 }'

for (const [width, height] of [[320, 420], [360, 540], [761, 420], [1100, 760]]) {
  test('Go retry warning and multiline evidence stay visible at ' + width, async t => {
    const { page, summary, access, send, approve, button, editor } = await setup(t, true, source)
    await page.setViewportSize({ width, height })
    await summary.press('Enter')
    await approve.focus()
    await fullyVisible(approve.locator('..'))
    await send()
    await page.waitForFunction(() => go.replies.length === 1)
    await page.evaluate(() => go.replies[0].resolve('invalid'))
    await fullyVisible(access.getByRole('alert').filter({ hasText: /validation/ }))
    assert.equal(await approve.isChecked(), false)
    assert.ok(await button('Retry').isDisabled())
    await send('Retry')
    await page.waitForFunction(() => go.replies.length === 2)
    await page.evaluate(() => {
      const reply = go.replies[1]
      const answer = JSON.parse(reply.answer)
      answer.behavior.text = 'Returns the same fixed number on every call without reading any arguments or changing global state.'
      answer.strengths[0].text = 'The result is predictable because the function always returns the same value.'
      answer.tradeoffs = [{ ...answer.strengths[0], text: 'Changing the result requires editing the function.' }]
      reply.resolve(JSON.stringify(answer))
    })
    const group = access.getByRole('group', { name: 'OpenCode Go explanation' })
    const claim = group.getByRole('button', { name: /Block summary/ })
    const preview = group.locator('.explanation-evidence')
    await fullyVisible(claim)
    await claim.hover()
    await fullyVisible(preview)
    await group.getByText('Strengths', { exact: true }).press('Enter')
    const point = group.getByRole('button', { name: /The result is predictable/ })
    await point.hover()
    await fullyVisible(preview)
    await point.press('Enter')
    await editor.locator('.cm-activeLine').filter({ hasText: 'return 42' }).waitFor()
    assert.ok(await editor.evaluate(node => document.activeElement === node))
  })
}

test('reviewing a long Go selection scrolls the code with the keyboard before approval', async t => {
  const text = 'function first() {\n' + ('  // ' + 'example '.repeat(22) + '\n').repeat(12) + '  return 42\n}'
  const { page, access, summary, approve, calls } = await setup(t, true, text)
  await page.setViewportSize({ width: 320, height: 420 })
  await summary.press('Enter')
  const code = access.getByLabel('OpenCode Go selection', { exact: true })
  const frame = access.locator('.go-send .review-lines')
  await code.focus()
  await fullyVisible(frame)
  const gutter = frame.locator('span[aria-hidden]')
  const start = await gutter.boundingBox()
  await code.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('.go-send .review-lines').scrollLeft > 0)
  assert.equal((await gutter.boundingBox()).x, start.x)
  await code.press('ArrowDown')
  await page.waitForFunction(() => document.querySelector('.go-send .review-lines').scrollTop > 0)
  await code.press('ArrowUp')
  await code.press('ArrowLeft')
  await page.waitForFunction(() => {
    const frame = document.querySelector('.go-send .review-lines')
    return frame.scrollLeft === 0 && frame.scrollTop === 0
  })
  assert.ok(await code.evaluate(node => node === document.activeElement))
  assert.equal(await approve.isChecked(), false)
  assert.ok(!(await calls()).some(([command]) => command === 'go_explain'))
})

test('Context keeps the focused approval visible when it moves between the side and bottom', async t => {
  const { page, summary, approve } = await setup(t, true, source)
  await page.setViewportSize({ width: 1120, height: 720 })
  const handle = page.getByRole('separator', { name: 'Resize Context' })
  const waitForLayout = orientation => handle.and(page.locator('[aria-orientation="' + orientation + '"]')).waitFor()
  await waitForLayout('vertical')
  await summary.press('Enter')
  await approve.focus()
  for (const [width, height] of [[320, 420], [761, 420], [720, 420], [1120, 720]]) {
    await page.setViewportSize({ width, height })
    await waitForLayout(width <= 760 ? 'horizontal' : 'vertical')
    await fullyVisible(approve)
    assert.ok(await approve.evaluate(node => node === document.activeElement))
    assert.equal(await approve.isChecked(), false)
  }
})
