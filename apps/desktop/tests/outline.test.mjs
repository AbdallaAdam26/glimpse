import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

test('outline jumps repeatedly, follows edits and collapses on narrow windows', async t => {
  const text = 'class Session {\n  start() {}\n}\nfunction stop() {}'
  const { page, editor, key, click, status, errors } = await launch(t, text, 920)
  const outline = page.getByRole('navigation', { name: 'Outline' })
  assert.equal(await outline.count(), 0)
  await click('Outline')
  const target = outline.getByRole('button', { name: /stop/ })
  await target.click()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await key('ArrowRight')
  await target.click()
  await page.keyboard.type('export ')
  assert.match(await editor.innerText(), /export function stop/)
  await click('Undo')
  await status('Saved')
  await click('Outline')
  assert.equal(await outline.count(), 0)
  await page.setViewportSize({ width: 400, height: 500 })
  await click('Outline')
  await outline.getByRole('button', { name: /start/ }).click()
  assert.equal(await outline.count(), 0)
  await key('Enter')
  await click('Outline')
  assert.equal(await target.locator('small').textContent(), '5')
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 400)
  assert.deepEqual(errors, [])
})

test('outline keyboard focus stays visible below its sticky heading', async t => {
  const source = Array.from({ length: 40 }, (_, i) => 'function read' + i + '() {}').join('\n')
  const { page, key, click, editor } = await launch(t, source, 960)
  await click('Outline')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  const rows = outline.getByRole('button')
  await rows.first().focus()
  await key('End')
  assert.ok(await rows.last().evaluate(node => document.activeElement === node && getComputedStyle(node).outlineStyle === 'solid'))
  await key('Home')
  await key('ArrowDown')
  const header = await outline.getByRole('heading').boundingBox()
  const selected = await rows.nth(1).boundingBox()
  assert.ok(selected.y >= header.y + header.height)
  await key('Enter')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
})

for (const surface of ['sidebar', 'reading', 'picker']) {
  test(surface + ' separates declarations sharing a line and opens the exact UTF-16 position', async t => {
    const prefix = 'const note = "🌿"; const first = 1; const '
    const text = 'const ok = true;\r\n' + prefix + 'second = 2; const third = 3;'
    const { page, click, editor, key, errors } = await launch(t, text, 360, { defaultLevel: 4, fontSize: 14 })
    if (surface === 'sidebar') await click('Outline')
    if (surface === 'reading') await click('Symbol outline')
    if (surface === 'picker') await key('Control+Shift+p')
    const target = page.locator({ sidebar: '#outline button', reading: '.glimpse-symbols button', picker: '.picker [role=option]' }[surface]).filter({ hasText: 'second' })
    await target.waitFor()
    assert.ok((await target.innerText()).includes('2:' + (prefix.length + 1)))
    if (surface === 'picker') {
      await page.getByRole('combobox').fill('second')
      await key('Enter')
    } else {
      await target.focus()
      await key('Enter')
    }
    assert.ok(await editor.evaluate(el => document.activeElement === el))
    await page.keyboard.type('X')
    assert.equal(await editor.locator('.cm-line').last().textContent(), prefix + 'Xsecond = 2; const third = 3;')
    await click('Undo')
    await click('Symbol outline')
    await page.locator('.glimpse-symbols [aria-current=true]').filter({ hasText: 'second' }).waitFor()
    assert.deepEqual(errors, [])
  })
}

test('a distant outline jump keeps the declaration name in view', async t => {
  const text = 'const a = "' + 'x'.repeat(140) + '"; const targetName = 2;'
  const { page, click, errors } = await launch(t, text, 320, { defaultLevel: 4, fontSize: 14 })
  await click('Outline')
  await page.locator('#outline button').last().click()
  await page.waitForFunction(() => {
    const selection = getSelection()
    const range = selection.getRangeAt(0).cloneRange()
    if (range.startContainer.textContent.slice(range.startOffset) !== 'targetName') return false
    range.setEnd(range.startContainer, range.startOffset + 'targetName'.length)
    const rect = range.getBoundingClientRect()
    return rect.left >= document.querySelector('.cm-gutters').getBoundingClientRect().right &&
      rect.right <= document.querySelector('.cm-scroller').getBoundingClientRect().right
  }, undefined, { timeout: 2000 })
  assert.deepEqual(errors, [])
})
