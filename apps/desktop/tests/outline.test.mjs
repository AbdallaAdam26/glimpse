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
  assert.match(await target.innerText(), /5$/)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 400)
  assert.deepEqual(errors, [])
})
