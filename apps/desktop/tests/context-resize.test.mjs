import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = 'function read() {\n  audit()\n  return lookup()\n}'
const focused = locator => locator.evaluate(el => el === document.activeElement)

async function open(t, width = 1120) {
  const app = await launch(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key } = app
  await key('ArrowRight')
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const handle = panel.getByRole('separator', { name: 'Resize Context' })
  const primary = page.locator('#primary-source')
  await panel.getByRole('list', { name: 'Source evidence' }).waitFor()
  return { ...app, panel, handle, primary }
}

async function drag(page, handle, dx, dy) {
  const box = await handle.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
}

test('F8 divider is keyboard reachable, bounded, resettable and returns to the original caret', async t => {
  const { page, key, panel, editor, handle, primary, calls, errors } = await open(t)
  const width = async () => (await panel.boundingBox()).width
  const initial = await width()
  assert.equal(await handle.getAttribute('aria-orientation'), 'vertical')
  assert.ok(await focused(panel.getByRole('button', { name: 'Close context' })))
  await key('Shift+Tab')
  await key('Shift+Tab')
  assert.ok(await focused(handle))
  await key('ArrowLeft')
  assert.equal(await width(), initial + 24)
  await key('Shift+ArrowRight')
  assert.equal(await width(), initial + 20)
  await key('Home')
  assert.equal(await handle.getAttribute('aria-valuenow'), await handle.getAttribute('aria-valuemin'))
  assert.ok((await primary.boundingBox()).width >= await width())
  await key('End')
  assert.equal(await handle.getAttribute('aria-valuenow'), await handle.getAttribute('aria-valuemax'))
  assert.ok(await width() < initial)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  assert.equal(await width(), initial)
  await drag(page, handle, -90, 0)
  assert.equal(await width(), initial + 90)
  assert.ok(await focused(handle))
  await handle.dblclick()
  assert.equal(await width(), initial)
  await key('ArrowLeft')
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'u')
  await key('F8')
  assert.equal(await width(), initial)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('diagram selection survives drag, stacking and bounds while narrow code stays readable', async t => {
  const { page, key, click, panel, handle, primary, status, errors } = await open(t)
  await key('Escape')
  await key('Home')
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F8')
  await click('Diagram')
  await click('call audit')
  const details = panel.getByRole('region', { name: 'Evidence for audit' })
  await details.waitFor()
  await drag(page, handle, -500, 0)
  const wide = (await panel.boundingBox()).width
  assert.equal(wide, 560)
  await page.setViewportSize({ width: 360, height: 540 })
  await panel.locator('[aria-orientation=horizontal]').waitFor()
  const height = async () => (await panel.boundingBox()).height
  const initial = await height()
  assert.equal((await panel.boundingBox()).width, 360)
  assert.ok(await focused(handle))
  await key('ArrowUp')
  assert.ok(await height() > initial)
  await key('ArrowDown')
  assert.equal(await height(), initial)
  await drag(page, handle, 0, -200)
  assert.equal(await handle.getAttribute('aria-valuenow'), await handle.getAttribute('aria-valuemin'))
  assert.ok((await primary.boundingBox()).height > await height())
  assert.ok(await details.isVisible())
  await key('End')
  assert.ok(await height() < initial)
  await key('Enter')
  assert.equal(await height(), initial)
  await page.setViewportSize({ width: 360, height: 390 })
  await page.waitForFunction(() => document.querySelector('#context').offsetHeight < 130)
  await key('End')
  const call = panel.getByRole('button', { name: 'call audit' })
  await call.focus()
  assert.ok(await call.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2))
  }))
  assert.ok((await primary.boundingBox()).height > await height())
  await page.setViewportSize({ width: 1120, height: 540 })
  await panel.locator('[aria-orientation=vertical]').waitFor()
  assert.ok(await details.isVisible())
  await handle.press('ArrowLeft')
  const resized = (await panel.boundingBox()).width
  await click('Evidence')
  await panel.getByRole('list', { name: 'Source evidence' }).waitFor()
  assert.equal((await panel.boundingBox()).width, resized)
  await status('Unsaved')
  assert.deepEqual(errors, [])
})
