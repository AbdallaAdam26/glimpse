import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

async function openWindow(t, platform) {
  const app = await start(t, 'function read() { return 1 }', 1100)
  await app.page.addInitScript(name => Object.defineProperty(navigator, 'platform', { value: name }), platform)
  await app.page.reload()
  await app.page.locator('h1').waitFor(initialLoad)
  return app
}

test('Mac window controls have space on launch, in the sample and while editing', async t => {
  const { page, click, editor, errors } = await openWindow(t, 'MacIntel')
  const drag = page.locator('.title-drag')
  await drag.waitFor()
  for (const width of [320, 460, 600, 720, 1100]) {
    await page.setViewportSize({ width, height: 570 })
    const title = await drag.boundingBox()
    const reading = await page.locator('.start .reading-toggle').boundingBox()
    assert.equal(title.height, 32)
    assert.ok(Math.abs(reading.y + reading.height / 2 - title.height / 2) <= 1, JSON.stringify({ width, reading }))
    assert.ok(reading.x >= title.x + title.width)
  }
  await click('Reading')
  await page.getByRole('dialog', { name: 'Reading settings' }).waitFor()
  await page.keyboard.press('Escape')
  const check = async () => {
    const bar = page.locator('.filebar')
    assert.equal(await bar.getAttribute('data-tauri-drag-region'), 'deep')
    for (const width of [1100, 940, 939, 761, 721, 720, 600, 599, 560, 460, 459, 320]) {
      await page.setViewportSize({ width, height: 570 })
      const merged = width >= 460 && width < 600 && await bar.evaluate(el => el.classList.contains('document-bar'))
      assert.equal(await drag.isVisible(), width < 600 && !merged)
      if (width >= 600) {
        const bounds = await bar.boundingBox()
        assert.equal(bounds.y, 0)
        assert.equal(bounds.height, 32)
      }
      assert.ok(await bar.evaluate(node => {
        const controls = node.querySelectorAll('button, .filepath, .sample-identity')
        return document.body.scrollWidth <= innerWidth && [...controls].every(el => {
          const r = el.getBoundingClientRect()
          return !r.width || !r.height || r.left >= 80 || r.top >= 32
        })
      }), String(width))
    }
  }
  await click('Explore sample')
  await editor.waitFor(initialLoad)
  await check()
  await click('Close sample')
  await page.getByRole('button', { name: /Open file/ }).click()
  await editor.waitFor(initialLoad)
  await check()
  assert.deepEqual(errors, [])
})

test('other desktops keep native title controls outside the reader', async t => {
  const { page, click, editor } = await openWindow(t, 'Win32')
  await click('Explore sample')
  await editor.waitFor(initialLoad)
  assert.equal(await page.locator('[data-tauri-drag-region]').count(), 0)
  assert.equal((await page.locator('.filebar').boundingBox()).y, 0)
})

test('compact preferences keep the native window controls clear', async t => {
  const { page, click } = await openWindow(t, 'MacIntel')
  await page.setViewportSize({ width: 320, height: 540 })
  await click('Reading')
  const panel = page.locator('#reading')
  const bounds = await panel.boundingBox()
  assert.ok(bounds.y >= 32)
  await click('Done')
  await panel.waitFor({ state: 'hidden' })
})

test('narrow Mac tooltips use the free title strip without covering window or reading controls', async t => {
  const { page, key, editor } = await openWindow(t, 'MacIntel')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  const context = page.locator('.filebar [aria-controls=context]')
  const hint = page.getByRole('tooltip')
  for (const width of [320, 459]) {
    await page.setViewportSize({ width, height: 500 })
    await page.mouse.move(0, 0)
    await context.hover()
    await hint.waitFor()
    assert.ok(await hint.evaluate(node => {
      const rect = node.getBoundingClientRect()
      const title = document.querySelector('.title-drag').getBoundingClientRect()
      return rect.top >= title.top && rect.bottom <= title.bottom && rect.left >= 88 && rect.right < innerWidth
    }))
  }
  await page.mouse.move(0, 0)
  await context.focus()
  await hint.waitFor()
  await page.setViewportSize({ width: 720, height: 500 })
  await page.waitForFunction(() => {
    const hint = document.querySelector('.file-hint')
    const button = document.querySelector('.filebar [aria-controls=context]')
    return hint && hint.getBoundingClientRect().top >= button.getBoundingClientRect().bottom
  })
  await key('Escape')
  await hint.waitFor({ state: 'hidden' })
})

test('Escape dismisses a hovered hint while focus stays in the editor until pointer reentry', async t => {
  const { page, key, editor } = await openWindow(t, 'MacIntel')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await editor.focus()
  const context = page.locator('.filebar [aria-controls=context]')
  const hint = page.locator('.filebar [role=tooltip]')
  await context.hover()
  await hint.waitFor()
  await key('Escape')
  assert.equal(await hint.count(), 0)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  const rect = await context.boundingBox()
  await page.mouse.move(rect.x + 4, rect.y + 5)
  assert.equal(await hint.count(), 0)
  await page.locator('.filebar [aria-controls=notes]').hover()
  await hint.waitFor()
  assert.match(await hint.innerText(), /Notes/)
  await context.hover()
  assert.match(await hint.innerText(), /Context/)
})

test('file hints leave the reading levels and edit actions visible', async t => {
  const { page, key, editor } = await openWindow(t, 'MacIntel')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await editor.focus()
  await page.keyboard.insertText(' ')
  const hint = page.locator('.filebar [role=tooltip]')
  for (const width of [460, 550, 600, 720, 940, 1120]) {
    await page.setViewportSize({ width, height: 540 })
    for (const selector of ['[aria-controls=context]', '.save-file', '[aria-controls=outline]', '.notes-toggle']) {
      await page.locator('.filebar ' + selector).hover()
      await hint.waitFor()
      assert.ok(await hint.evaluate(el => {
        const tip = el.getBoundingClientRect()
        return tip.left >= 0 && tip.right <= innerWidth && tip.bottom <= innerHeight &&
          [...document.querySelectorAll('#primary-source .glimpse-tools > div')].every(group => {
            const r = group.getBoundingClientRect()
            return tip.bottom <= r.top || tip.top >= r.bottom || tip.right <= r.left || tip.left >= r.right
          })
      }), width + ' ' + selector)
    }
  }
})

test('the parent folder icon only appears with room for its label', async t => {
  const { page, key, editor } = await openWindow(t, 'MacIntel')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  const folder = page.locator('.path-parent')
  await folder.waitFor()
  for (const width of [600, 615, 630, 650, 720, 721, 940]) {
    await page.setViewportSize({ width, height: 560 })
    const visible = await folder.evaluate(node => {
      const icon = node.querySelector('svg').getBoundingClientRect()
      const label = node.querySelector('bdi').getBoundingClientRect()
      return !icon.width && !label.width ? 'hidden' :
        icon.right <= node.getBoundingClientRect().right && label.width >= 16 ? 'visible' : 'clipped'
    })
    assert.notEqual(visible, 'clipped', String(width))
    if (width === 720) assert.equal(visible, 'visible')
  }
})
