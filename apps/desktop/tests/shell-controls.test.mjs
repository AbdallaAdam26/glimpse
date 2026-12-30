import assert from 'node:assert/strict'
import test from 'node:test'
import { a, focused, setup } from './pinFixture.mjs'

const background = button => button.evaluate(el => getComputedStyle(el).backgroundColor)

test('file controls distinguish pressed, open and disabled states and Reading stays centered on resize', async t => {
  const { page, quick, key, editor, errors } = await setup(t, 1120)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await quick(a)
  const tool = name => page.locator('.filebar').getByRole('button', { name, exact: true })
  assert.ok(await tool(/^Save\b/).isDisabled())
  const context = tool('Context')
  await context.hover()
  const hover = await background(context)
  await page.mouse.down()
  const pressed = await background(context)
  await page.mouse.up()
  assert.notEqual(pressed, hover)
  assert.equal(await context.getAttribute('aria-expanded'), 'true')
  assert.notEqual(await background(context), pressed)
  await key('Escape')
  assert.ok(await focused(editor))

  const reading = tool('Reading')
  await reading.press('Enter')
  const panel = page.getByRole('dialog', { name: 'Reading settings' })
  await panel.waitFor()
  const done = panel.getByRole('button', { name: 'Done' })
  for (const width of [320, 768, 1120, 320]) {
    await page.setViewportSize({ width, height: 500 })
    assert.ok(await panel.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return Math.abs(rect.left + rect.right - innerWidth) <= 1 &&
        Math.abs(rect.top + rect.bottom - innerHeight) <= 1 &&
        rect.left >= 0 && rect.top >= 0 && el.scrollWidth <= el.clientWidth
    }), String(width))
    if (width === 1120) await done.focus()
  }
  const content = panel.locator('.reading-content')
  const top = await done.boundingBox()
  await content.hover()
  await page.mouse.wheel(0, 500)
  await page.waitForFunction(() => document.querySelector('#reading .reading-content').scrollTop > 0)
  assert.ok(await done.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return el === document.activeElement && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }))
  assert.deepEqual(await done.boundingBox(), top)
  assert.equal(await panel.evaluate(el => el.scrollTop), 0)
  assert.ok(await content.evaluate(el => el.scrollTop > 0 && getComputedStyle(el).scrollbarColor !== 'auto'))
  await key('Escape')
  assert.ok(await focused(reading))
  assert.deepEqual(errors, [])
})

test('narrow Quick Open scrolls with keyboard selection and cancels without switching files', async t => {
  const { page, quick, key, editor, opens, errors } = await setup(t, 320)
  await quick(a)
  await page.evaluate(() => {
    for (let i = 0; i < 40; i++) window.files['src/handlers/handler-' + i + '.ts'] = ''
  })
  await editor.focus()
  await key('Control+p')
  const list = page.getByRole('listbox', { name: 'Quick Open' })
  await list.getByRole('option').nth(40).waitFor()
  await key('End')
  await list.locator('li:last-child[aria-selected=true]').waitFor()
  assert.ok(await list.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    const row = el.lastElementChild.getBoundingClientRect()
    return el.scrollTop > 0 && el.scrollWidth <= el.clientWidth && getComputedStyle(el).scrollbarColor !== 'auto' &&
      row.top >= bounds.top && row.bottom <= bounds.bottom + 1
  }))
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal((await opens()).length, 1)
  assert.deepEqual(errors, [])
})
