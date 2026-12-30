import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

async function sample(t, width, height, mode) {
  const app = await start(t, '', width, { defaultLevel: 3, fontSize: 14 }, { mode, dark: {}, light: {} })
  const { page, editor, key, click } = app
  await page.setViewportSize({ width, height })
  await click('Explore sample')
  await editor.locator('.glimpse-file-summary').nth(2).waitFor()
  await key('F8')
  await click('Previous block')
  await page.getByRole('button', { name: /Show requireAuth/ }).waitFor()
  await click('Diagram')
  const context = page.locator('#context')
  const size = await context.boundingBox()
  await click('Flow')
  const flow = page.getByRole('region', { name: 'Branch flow for requireAuth' })
  await flow.waitFor()
  return { ...app, flow, context, size }
}

async function overview(flow) {
  const result = await flow.evaluate(panel => {
    const frame = panel.getBoundingClientRect()
    const buttons = [...panel.querySelectorAll('button')]
    return {
      count: buttons.length,
      overflow: panel.scrollWidth > panel.clientWidth || document.body.scrollWidth > innerWidth,
      clipped: buttons.filter(button => {
        const box = button.getBoundingClientRect()
        return box.top < frame.top || box.bottom > Math.min(frame.bottom, innerHeight) ||
          box.left < frame.left || box.right > frame.right || button.scrollWidth > button.clientWidth
      }).map(button => button.getAttribute('aria-label')),
    }
  })
  assert.deepEqual(result, { count: 5, overflow: false, clipped: [] })
}

test('compact Flow keeps the full JSON fallback in view with enlarged explanations', async t => {
  const text = 'function read(value) {\n  if (!value) return null\n  return JSON.parse(value)\n}'
  const { page, key, click, errors } = await launch(t, text, 320, { defaultLevel: 4, fontSize: 14, explanationSize: 20 })
  await key('F8')
  await click('Diagram')
  await click('Flow')
  const flow = page.locator('.branch-flow[data-overview]')
  await overview(flow)
  assert.ok(await flow.locator('.flow-tree > .flow-exit button').evaluate(node =>
    node.getBoundingClientRect().bottom <= innerHeight - 3))
  assert.deepEqual(errors, [])
})

for (const [width, height, mode] of [[320, 540, 'dark'], [1280, 720, 'light']]) {
  test('first Flow shows both requireAuth outcomes at ' + width + ' without resizing Context', async t => {
    const { page, editor, key, flow, context, size, errors, calls } = await sample(t, width, height, mode)
    await overview(flow)
    assert.deepEqual(await context.boundingBox(), size)
    assert.equal(await context.getAttribute('data-expanded'), null)
    const source = await page.locator('.cm-scroller').boundingBox()
    assert.ok(source.y + source.height <= size.y || source.x + source.width <= size.x)
    const no = flow.getByRole('button', { name: 'No · !cookie, to line 3' })
    await no.press('Space')
    assert.equal(await no.getAttribute('aria-pressed'), 'true')
    await overview(flow)
    await key('End')
    await key('Enter')
    const show = flow.getByRole('button', { name: 'Show source at line 3' })
    await show.waitFor()
    await key('Tab')
    assert.ok(await show.evaluate(node => node === document.activeElement))
    await key('Enter')
    await editor.locator('.cm-activeLine').filter({ hasText: 'return validateSession(cookie, cache, now)' }).waitFor()
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    await key('Escape')
    await page.locator('#context').waitFor({ state: 'hidden' })
    assert.deepEqual(await calls(), [])
    assert.deepEqual(errors, [])
  })
}

test('the compact fork respects an explicit split, keeps arrows on exits and restores focus after details', async t => {
  const { page, flow, click, key, context, errors } = await sample(t, 320, 640, 'light')
  const handle = page.getByRole('separator', { name: 'Resize Context' })
  await handle.press('ArrowUp')
  const resized = await context.boundingBox()
  await click('Relationships')
  await click('Flow')
  await overview(flow)
  assert.deepEqual(await context.boundingBox(), resized)
  const yes = flow.getByRole('button', { name: 'Yes · !cookie, to line 2' })
  await yes.hover()
  await yes.click()
  assert.equal(await yes.getAttribute('aria-pressed'), 'true')
  const exit = flow.getByRole('button', { name: 'return false, line 2' })
  await exit.press('Enter')
  await flow.getByRole('region', { name: 'Branch details at line 2' }).waitFor()
  assert.ok(await flow.locator('.flow-route svg line').evaluateAll(lines => lines.length === 2 && lines.every(line => {
    const arrow = line.getBoundingClientRect()
    const button = line.closest('.flow-route').querySelector('button')
    const target = document.getElementById(button.getAttribute('aria-describedby')).getBoundingClientRect()
    return arrow.right < target.left && target.left - arrow.right < 8 && Math.abs(arrow.y - target.y - target.height / 2) < 1
  })))
  await key('Escape')
  assert.ok(await exit.evaluate(node => node === document.activeElement))
  await overview(flow)
  await flow.getByText(/Returns false when cookie/).scrollIntoViewIfNeeded()
  assert.ok(await flow.evaluate(el => el.scrollTop > 0))
  await yes.press('Space')
  await page.setViewportSize({ width: 1280, height: 720 })
  await context.locator('[role=separator][aria-orientation=vertical]').waitFor()
  await overview(flow)
  await page.setViewportSize({ width: 320, height: 640 })
  await context.locator('[role=separator][aria-orientation=horizontal]').waitFor()
  assert.ok(await yes.evaluate(el => el === document.activeElement && el.getAttribute('aria-pressed') === 'true'))
  assert.deepEqual(await context.boundingBox(), resized)
  assert.deepEqual(errors, [])
})
