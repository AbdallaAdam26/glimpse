import assert from 'node:assert/strict'
import test from 'node:test'
import { setup as goReview } from './intelligence-go-fixture.mjs'
import { original } from './diskStatusFixture.mjs'
import { reloadFixture } from './reloadFixture.mjs'
import { initialLoad, start } from './fixture.mjs'

async function contrast(page, selector) {
  const label = page.locator(selector)
  await label.waitFor()
  const hidden = await page.addStyleTag({ content: '* { -webkit-text-fill-color: transparent !important } .save-file::before { visibility: hidden }' })
  const screenshot = await page.screenshot()
  await hidden.evaluate(node => node.remove())
  return label.evaluate(async (node, png) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + png
    await image.decode()
    const { x, y, width, height } = node.getBoundingClientRect()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, Math.floor(x + width / 2), Math.floor(y + height / 2), 1, 1, 0, 0, 1, 1)
    const luminance = () => {
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, v =>
        v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
    }
    const background = luminance()
    ctx.fillStyle = getComputedStyle(node).color
    ctx.fillRect(0, 0, 1, 1)
    const ratio = background / luminance()
    return Math.max(ratio, 1 / ratio)
  }, screenshot.toString('base64'))
}

async function themeContrast(page) {
  const themes = await page.evaluate(async () => {
    const { startingPoints } = await import('/src/appearance/startingPoints.ts')
    return Object.entries(startingPoints).flatMap(([mode, list]) => list.map(item => ({ ...item, mode })))
  })
  const failures = []
  async function verify(selector) {
    for (const theme of themes) {
      await page.evaluate(async ({ mode, colors }) => {
        const { effective, variables } = await import('/src/appearance/palette.ts')
        const root = document.documentElement
        root.dataset.theme = mode
        root.style.background = mode === 'dark' ? 'white' : 'black'
        const values = variables(effective({ mode, dark: {}, light: {}, [mode]: colors }, mode))
        for (const [key, value] of Object.entries(values)) root.style.setProperty(key, value)
      }, theme)
      const ratio = await contrast(page, selector)
      if (ratio < 4.5) failures.push([theme.name, selector, ratio.toFixed(2)])
    }
  }
  return { failures, verify }
}

test('Mac frame labels stay readable over opposite brightness backdrops', async t => {
  const { page, editor, key } = await start(t, 'const value = 1', 320)
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }))
  await page.reload()
  await page.locator('.shell[data-mac-window] h1').waitFor(initialLoad)
  const { failures, verify } = await themeContrast(page)
  await verify('.start .reading-toggle')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await verify('.file-more button')
  await page.setViewportSize({ width: 720, height: 813 })
  await verify('.path-parent bdi')
  await editor.focus()
  await page.keyboard.insertText(' ')
  await verify('.save-file:enabled')
  await key('F8')
  const context = '.filebar [aria-controls="context"][aria-expanded=true]'
  await page.locator(context).hover()
  await verify(context)
  assert.deepEqual(failures, [])
})

test('highlighted comment changes stay readable in all starting palettes', async t => {
  const { page, compare } = await reloadFixture(t)
  await page.keyboard.insertText('// Local file\n')
  await page.evaluate(text => { window.disk = '// External file\r\n' + text }, original)
  await compare()
  const { failures, verify } = await themeContrast(page)
  await verify('.disk-diff .cm-deletedText')
  await verify('.disk-diff .cm-changedText span')
  assert.deepEqual(failures, [])
})

test('answer line badges remain legible at rest and on hover in all starting palettes', async t => {
  const { page, summary, send } = await goReview(t)
  await page.setViewportSize({ width: 1120, height: 720 })
  await summary.press('Enter')
  await send()
  await page.waitForFunction(() => go.replies.length === 1)
  await page.evaluate(() => go.replies[0].resolve(go.replies[0].answer))
  const selector = '.go-answer .source-link[aria-label^="Block summary"] small'
  const badge = page.locator(selector)
  await badge.waitFor()
  await page.mouse.move(1, 1)
  const { failures, verify } = await themeContrast(page)
  await verify(selector)
  await badge.hover()
  await verify(selector)
  assert.deepEqual(failures, [])
})
