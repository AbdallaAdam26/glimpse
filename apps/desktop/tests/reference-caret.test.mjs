import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, link, source } from './referenceFixture.mjs'

const focused = locator => locator.evaluate(node => node === document.activeElement)
const prefix = 'export function ru'

async function recordTyping(primary) {
  await primary.evaluate(node => {
    node.addEventListener('keydown', event => {
      const selection = getSelection()
      if (event.key !== 'x' || !selection.isCollapsed || !node.contains(selection.anchorNode)) return
      const line = node.querySelectorAll('.cm-line')[1]
      if (!line.contains(selection.anchorNode)) return
      const range = document.createRange()
      range.selectNodeContents(line)
      range.setEnd(selection.anchorNode, selection.anchorOffset)
      window.beforeTyping = range.toString()
    }, { once: true, capture: true })
  })
}

for (const close of ['keyboard', 'button', 'button after failed refresh']) {
  test('typing immediately after reference close by ' + close + ' resumes mid-line', async t => {
    const { page, key, click, primary, peek, reference, pane, selected, refresh, status, errors } =
      await setup(t, close === 'button' ? 360 : 1200, prefix.length)
    const original = await primary.elementHandle()
    await click('Peek work')
    await link(peek).press('Enter')
    assert.equal(await selected(), 'helper')
    assert.ok(await focused(reference))
    await page.evaluate(() => { window.definition.text = '// refreshed\n' + window.definition.text })
    if (close === 'keyboard') {
      await key('Shift+Tab')
      await key('Shift+Tab')
      assert.ok(await focused(pane.getByRole('button', { name: 'Refresh' })))
      await key('Enter')
    } else await refresh()
    await reference.getByText('// refreshed').waitFor()
    assert.equal(await selected(), 'helper')
    assert.ok(await focused(reference))
    if (close === 'button after failed refresh') {
      await page.evaluate(() => { window.definition.text = 'export const changed = 1' })
      await refresh()
      await pane.getByRole('alert').waitFor()
    }
    await recordTyping(primary)
    const button = pane.getByRole('button', { name: 'Close reference' })
    if (close === 'keyboard') {
      await key('Shift+Tab')
      assert.ok(await focused(button))
      await key('Enter')
    } else await button.click()
    await key('x')
    assert.equal(await page.evaluate(() => window.beforeTyping), prefix)
    assert.ok(await original.evaluate(node => node === document.activeElement))
    assert.equal(await pane.count(), 0)
    assert.equal(await primary.innerText(), source.replace('run()', 'ruxn()'))
    await status('Unsaved')
    await key('ControlOrMeta+z')
    assert.equal(await primary.innerText(), source)
    await status('Saved')
    assert.deepEqual(errors, [])
  })
}
