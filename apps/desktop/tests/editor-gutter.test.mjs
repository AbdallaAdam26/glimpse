import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

test('line numbers align on file open even when animation frames are suspended', async t => {
  const text = Array.from({ length: 16 }, (_, i) => 'const item' + i + ' = ' + i).join('\n')
  const { page, key } = await start(t, text, 720, { defaultLevel: 4, fontSize: 14 })
  await page.evaluate(() => { window.requestAnimationFrame = () => 1 })
  await key('Control+o')
  await page.waitForFunction(() => document.querySelectorAll('.cm-line').length >= 15, null, { polling: 50 })
  const offset = await page.evaluate(() => {
    const number = [...document.querySelectorAll('.cm-lineNumbers .cm-gutterElement')]
      .find(el => el.textContent === '15')
    const center = node => {
      const box = node.getBoundingClientRect()
      return box.top + box.height / 2
    }
    return center(number) - center(document.querySelectorAll('.cm-line')[14])
  })
  assert.ok(Math.abs(offset) < 2, 'Line 15 gutter offset was ' + offset)
})
