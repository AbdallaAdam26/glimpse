import assert from 'node:assert/strict'
import test from 'node:test'
import { sample } from './sampleFixture.mjs'

for (const [width, height] of [[360, 420], [720, 480], [1100, 520]]) {
  test('opening callers reveals the first link at ' + width, async t => {
    const { page, key, panel } = await sample(t, width)
    await page.setViewportSize({ width, height })
    await key('F8')
    await panel.getByText('Behavior (5)', { exact: true }).click()
    await panel.locator('details[open] .source-link').first().waitFor()
    await page.mouse.move(0, 0)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const heading = panel.locator('.callers summary')
    await heading.evaluate(node => node.scrollIntoView({ block: 'end' }))
    const arrow = () => heading.evaluate(node => getComputedStyle(node, '::before').transform)
    const closed = await arrow()
    if (width === 720) await heading.click()
    else {
      await heading.focus()
      await key('Enter')
    }
    const first = panel.locator('.callers button').first()
    await first.waitFor()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.notEqual(await arrow(), closed)
    assert.ok(await first.evaluate(node => {
      const area = node.closest('#context[data-short] .context-views') ?? node.closest('#context section')
      const { top, bottom } = area.getBoundingClientRect()
      return node.getBoundingClientRect().bottom <= bottom + 1 &&
        node.parentNode.querySelector('summary').getBoundingClientRect().top >= top - 1
    }))
  })
}
