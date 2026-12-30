import test from 'node:test'
import assert from 'node:assert/strict'
import { start } from './fixture.mjs'

const description = 'Calculates the invoice total after applying eligible discounts and taxes to every item in the shopping cart.'
const examples = {
  ts: ['/**', ' * ' + description, ' * @returns Total', ' */', 'function total() {', '  return 1', '}'],
  py: ['def total():', '    """' + description, '    Additional details.', '    """', '    return 1'],
  rs: ['/// ' + description, '/// Additional details.', 'fn total() -> u32 {', '    1', '}'],
}

for (const [extension, lines] of Object.entries(examples)) {
  test('folded documentation stays inside the code pane in ' + extension, async t => {
    const { page, editor, key, errors } = await start(t, lines.join('\n'), 720, { defaultLevel: 2, fontSize: 16 })
    await page.evaluate(ext => { window.next.path = '/demo/invoice.' + ext }, extension)
    await key('Control+o')
    const doc = editor.locator('.glimpse-doc')
    await doc.waitFor()
    assert.equal(await doc.textContent(), description)
    const scroll = page.locator('.cm-scroller')
    for (const width of [720, 320, 1100, 360]) {
      await page.setViewportSize({ width, height: 540 })
      const pane = await scroll.boundingBox()
      const button = await doc.boundingBox()
      assert.ok(button.x + button.width <= pane.x + pane.width, 'documentation overflows at ' + width)
      assert.ok(button.height < 85)
      await doc.hover()
      assert.equal(await scroll.evaluate(node => node.scrollLeft), 0)
    }
    await doc.press('Enter')
    await doc.waitFor({ state: 'hidden' })
    assert.ok(await editor.evaluate(node => document.activeElement === node))
    assert.ok((await editor.textContent()).includes(description))
    assert.deepEqual(errors, [])
  })
}

test('deep indentation leaves the folded comment reachable by keyboard', async t => {
  const text = examples.ts.map(line => ' '.repeat(30) + line).join('\n')
  const { page, editor, key } = await start(t, text, 320, { defaultLevel: 2, fontSize: 16 })
  await key('Control+o')
  const doc = editor.locator('.glimpse-doc')
  await doc.waitFor()
  await key('Escape')
  await key('Tab')
  assert.ok(await doc.evaluate(node => node === document.activeElement))
  const box = await doc.boundingBox()
  const pane = await page.locator('.cm-scroller').boundingBox()
  const gutter = await page.locator('.cm-gutters').boundingBox()
  assert.ok(box.width > 60 && box.x >= gutter.x + gutter.width && box.x + box.width <= pane.x + pane.width)
  await key('Enter')
  await doc.waitFor({ state: 'hidden' })
  assert.ok((await editor.textContent()).includes(description))
})
