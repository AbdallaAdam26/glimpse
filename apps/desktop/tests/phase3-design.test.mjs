import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const focused = locator => locator.evaluate(el => el === document.activeElement)
const settings = { defaultLevel: 4, fontSize: 14 }

for (const [mode, width, separator] of [['light', 320, '/'], ['dark', 1280, '\\']]) {
  test(mode + ' launch and path disclosure keep the editor and file actions stable', async t => {
    const { page, editor, key, errors, status } = await start(t, 'const sample = 1', width, settings, { mode, dark: {}, light: {} })
    const file = (separator === '/' ? '/' : 'C:\\') + ('Project. One' + separator).repeat(75) + 'session.ts'
    await page.evaluate(path => { window.next.path = path }, file)
    const startup = page.locator('.start')
    assert.ok(await startup.evaluate(el => {
      const buttons = [...el.querySelectorAll(':scope > button:not(.reading-toggle)')]
      const rects = buttons.map(node => node.getBoundingClientRect())
      const columns = innerWidth >= 761 && innerHeight >= 510 ? 2 : 1
      return rects.length === 4 && rects.every((r, i) => r.width === rects[0].width && r.left === rects[i % columns].left &&
        buttons[i].contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) &&
        r.height >= 40 && r.right <= innerWidth && r.bottom <= innerHeight && (i < columns || r.top > rects[i - columns].bottom) &&
        (i % columns === 0 || (r.left > rects[i - 1].right && r.top === rects[i - 1].top)))
    }))
    await page.setViewportSize({ width, height: 265 })
    const sample = startup.getByRole('button', { name: 'Explore sample' })
    await sample.focus()
    assert.ok(await startup.evaluate(el => el.scrollTop > 0))
    const open = startup.getByRole('button', { name: /Open file/ })
    assert.ok(await open.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(rect.right - 16, rect.top + 5))
    }))
    await page.setViewportSize({ width, height: 540 })
    await open.click()
    await editor.waitFor(initialLoad)
    const header = page.locator('.filebar')
    const trigger = header.getByRole('button', { name: 'Full path for session.ts' })
    const detail = header.getByRole('region', { name: 'Full file path' })
    const save = header.getByRole('button', { name: /^Save/ })
    assert.ok(await save.isDisabled())
    await page.keyboard.insertText('export ')
    await status('Unsaved')
    const original = await header.boundingBox()
    await trigger.press('Enter')
    assert.ok(await focused(detail))
    assert.equal(await detail.textContent(), file)
    assert.deepEqual(await header.boundingBox(), original)
    assert.ok(await detail.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight > el.clientHeight))
    await key('End')
    await page.waitForFunction(() => document.querySelector('.path-detail').scrollTop > 0)
    await key('Escape')
    assert.ok(await focused(trigger))
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false')
    await trigger.click()
    await detail.waitFor()
    await page.setViewportSize({ width: width === 320 ? 1280 : 320, height: 460 })
    assert.ok(await detail.evaluate(el => el.getBoundingClientRect().right <= innerWidth && el.scrollWidth <= el.clientWidth))
    await trigger.click()
    await detail.waitFor({ state: 'hidden' })
    await trigger.click()
    await editor.click()
    assert.ok(await focused(editor))
    assert.ok(await detail.isHidden())
    await save.hover()
    await header.getByRole('tooltip').filter({ hasText: /Save changes/ }).waitFor()
    await save.click()
    await status('Saved')
    assert.deepEqual(errors, [])
  })
}

test('the read-only action stays beside Open across toolbar breakpoints', async t => {
  const { page, editor, errors } = await start(t, 'const sample = 1', 320, settings, undefined, true)
  await page.getByRole('button', { name: /Open file/ }).click()
  await editor.waitFor(initialLoad)
  const bar = page.locator('.filebar')
  const lock = bar.getByRole('button', { name: /Read-only/ })
  const open = bar.getByRole('button', { name: /^Open/ })
  for (const width of [320, 336, 337, 375, 376, 420, 421, 460, 461, 599, 600, 640, 720, 721, 1280]) {
    await page.setViewportSize({ width, height: 540 })
    await bar.getByRole('button', { name: 'More' }).waitFor({ state: width <= 336 ? 'visible' : 'hidden' })
    assert.equal((await lock.boundingBox()).y, (await open.boundingBox()).y, String(width))
    assert.ok(await bar.evaluate(el => el.offsetHeight <= (innerWidth >= 600 ? 52 : 80) && el.scrollWidth <= el.clientWidth))
  }
  assert.deepEqual(errors, [])
})
