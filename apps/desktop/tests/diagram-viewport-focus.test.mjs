import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { focused, sample } from './sampleFixture.mjs'

async function inView(button) {
  await button.page().waitForFunction(el => {
    const rect = el.getBoundingClientRect()
    const hit = (x, y) => el.contains(document.elementFromPoint(x, y))
    return rect.bottom <= innerHeight - 4 && el === document.activeElement &&
      hit(rect.left + rect.width / 2, rect.top + 2) &&
      hit(rect.left + rect.width / 2, rect.bottom - 2)
  }, await button.elementHandle())
}

const destinations = [
  ['Call path', 'Call from validateSession to readCache at line 7'],
  ['Relationships', 'call readCache'],
  ['Callers', 'Declaration validateSession at line 6'],
]

test('stacking and restoring keeps keyboard destinations visible across diagram views', async t => {
  const { page, panel, editor, key, click, errors, requests } = await sample(t, 1120)
  const button = name => panel.getByRole('button', { name, exact: true })
  for (const [view, label] of destinations) {
    await page.setViewportSize({ width: 1120, height: 690 })
    const target = button(label)
    await key('F8')
    await click('Diagram')
    await button(view).press('Enter')
    await panel.locator('.block-diagram button').first().press('End')
    await inView(target)
    for (const height of [540, 430]) {
      await page.setViewportSize({ width: 320, height })
      await page.waitForFunction(short => {
        const frame = document.querySelector('#context')
        return frame.clientWidth === 320 && frame.hasAttribute('data-short') === short
      }, height === 430)
      await inView(target)
    }
    await button('Expand diagram').press('Space')
    await button('Restore diagram size').waitFor()
    await target.press('Escape')
    await button('Expand diagram').waitFor()
    await inView(target)
    assert.equal(await button(view).getAttribute('aria-pressed'), 'true')
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
    await key('Escape')
    assert.ok(await focused(editor))
  }
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('a visible Call path anchor keeps its saved scroll offset on Back and resize', async t => {
  const source = [
    'function start() { left(); right() }',
    'function left() { return leaf() }',
    'function right() { return leaf() }',
    'function leaf() { return 1 }',
  ].join('\n')
  const { page, key, click, errors } = await launch(t, source, 320, { defaultLevel: 4, fontSize: 14 })
  await key('F8')
  await click('Diagram')
  await click('Call path')
  const graph = page.getByRole('region', { name: 'Call path for start' })
  const node = graph.getByRole('button', { name: 'Go to definition of left at line 2' })
  await node.focus()
  const saved = await node.evaluate(el => {
    const panel = el.closest('.call-path')
    panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top - 5
    return panel.scrollTop
  })
  assert.ok(saved > 0)
  await key('Enter')
  await page.getByRole('button', { name: 'Back', exact: true }).press('Enter')
  await inView(node)
  const scroll = () => graph.evaluate(el => el.scrollTop)
  assert.equal(await scroll(), saved)
  const before = await graph.boundingBox()
  await page.setViewportSize({ width: 320, height: 580 })
  await page.waitForFunction(height => document.querySelector('.call-path').clientHeight > height, before.height)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await inView(node)
  assert.equal(await scroll(), saved)
  assert.deepEqual(errors, [])
})
