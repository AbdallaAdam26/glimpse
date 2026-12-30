import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './recoveryFixture.mjs'

test('recovery comparison scrolls independently and keeps both actions in view', async t => {
  const source = Array.from({ length: 100 }, (_, i) => 'const line' + i + ' = 1').join('\n')
  const { page, review, view, click, key, advance, errors } = await setup(t, {
    source, text: source.replaceAll('= 1', '= 2'),
  })
  await page.setViewportSize({ width: 320, height: 640 })
  await click('File menu')
  await review()
  await click('Compare with editor')
  const scroll = view.locator('.disk-diff .cm-scroller')
  await scroll.waitFor()
  const actions = view.locator('.choices button')
  async function checkFooter() {
    await advance(100)
    const bounds = await view.boundingBox()
    assert.equal(await actions.count(), 2)
    for (const button of await actions.all()) {
      const box = await button.boundingBox()
      assert.ok(box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width)
      assert.ok(box.y >= bounds.y && box.y + box.height <= bounds.y + bounds.height)
    }
    assert.ok(await view.evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth))
  }
  await checkFooter()
  await scroll.evaluate(el => { el.scrollTop = 240 })
  await checkFooter()
  assert.ok(await scroll.evaluate(el => el.scrollTop > 0))
  for (const [width, height] of [[1200, 800], [320, 480], [320, 540]]) {
    await page.setViewportSize({ width, height })
    await checkFooter()
  }
  await actions.first().focus()
  await key('Tab')
  assert.ok(await actions.last().evaluate(el => el.matches(':focus-visible')))
  await key('Escape')
  await view.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})
