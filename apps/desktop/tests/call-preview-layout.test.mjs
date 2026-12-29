import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, sample } from './sampleFixture.mjs'

test('Call path previews clear the visible tree, connectors and sites through keyboard scroll and resize', async t => {
  const { page, editor, summaries, panel, key, click, requests, errors } = await sample(t, 320)
  await summaries.first().press('Enter')
  await panel.getByRole('button', { name: 'Show requireAuth at line 1' }).waitFor()
  await click('Diagram')
  await click('Call path')
  const graph = panel.getByRole('region', { name: 'Call path for requireAuth' })
  const middle = graph.getByRole('button', { name: 'Go to definition of validateSession at line 6' })
  const leaf = graph.getByRole('button', { name: 'Go to definition of readCache at line 15' })
  const tip = page.locator('.call-purpose')
  const source = () => editor.evaluate(el => [el.parentElement.scrollTop, el.querySelector('.cm-activeLine').textContent])
  const check = async button => {
    assert.equal(await tip.innerText(), await button.getAttribute('aria-description'))
    const layout = await graph.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const preview = document.querySelector('.call-purpose')
      const box = preview.getBoundingClientRect()
      const tree = el.querySelector('.call-tree').getBoundingClientRect()
      const clip = el.getBoundingClientRect()
      return {
        readable: box.width > 0 && box.height > 0 && box.left >= 0 && box.right <= innerWidth &&
          box.top >= 0 && box.bottom <= innerHeight && preview.scrollWidth <= preview.clientWidth &&
          preview.scrollHeight <= preview.clientHeight,
        clear: box.bottom <= Math.max(clip.top, tree.top) || box.top >= Math.min(clip.bottom, tree.bottom) ||
          box.right <= tree.left || box.left >= tree.right,
        fits: el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth,
      }
    })
    assert.deepEqual(layout, { readable: true, clear: true, fits: true })
  }
  await middle.waitFor()
  const before = await source()
  await middle.hover()
  await check(middle)
  await page.mouse.move(0, 0)
  await tip.waitFor({ state: 'detached' })
  await middle.focus()
  await key('ArrowDown')
  assert.equal(await tip.count(), 0)
  await key('ArrowDown')
  assert.ok(await focused(leaf))
  await check(leaf)
  assert.deepEqual(await source(), before)
  const pan = await graph.evaluate(el => el.scrollTop)
  assert.ok(pan > 0)
  await graph.evaluate(el => { el.scrollTop = 0 })
  await tip.waitFor({ state: 'hidden' })
  await graph.evaluate((el, top) => { el.scrollTop = top }, pan)
  await tip.waitFor()
  await check(leaf)
  assert.ok(await focused(leaf))
  await page.setViewportSize({ width: 1100, height: 660 })
  await check(leaf)
  await middle.hover()
  await check(middle)
  await click('Expand diagram')
  await leaf.focus()
  await page.setViewportSize({ width: 320, height: 540 })
  await check(leaf)
  await key('Escape')
  assert.ok(await focused(leaf))
  await check(leaf)
  await key('Escape')
  await tip.waitFor({ state: 'detached' })
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})
