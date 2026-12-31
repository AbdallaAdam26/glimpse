import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, a, focused } from './pinFixture.mjs'

const name = index => 'resolveCustomerAccountPermissionsForDepartment' + index + '.ts'

async function project(t) {
  const app = await setup(t, 940)
  const { page, key, quick } = app
  await quick(a)
  await page.evaluate(names => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.listCount = 0
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd !== 'list_workspace') return invoke(cmd, args)
      if (!args.relativePath) return Promise.resolve({ entries: [{ name: 'src', relativePath: 'src', directory: true }], truncated: false })
      window.listCount++
      const entries = names.map(name => ({ name, relativePath: 'src/' + name, directory: false }))
      return Promise.resolve({ entries, truncated: false })
    }
  }, ['main.ts', ...Array.from({ length: 75 }, (_, i) => name(i))])
  const panel = page.getByRole('navigation', { name: 'Project files' })
  const resize = async width => {
    await page.setViewportSize({ width, height: 540 })
    await panel.waitFor({ state: 'visible' })
  }
  await key('Control+b')
  await panel.getByRole('treeitem', { name: 'main.ts' }).waitFor()
  return { ...app, panel, resize }
}

test('the full name follows keyboard focus and scroll without covering project rows', async t => {
  const { page, panel, key, errors } = await project(t)
  const tip = panel.getByRole('tooltip')
  await panel.locator('[aria-current]').focus()
  assert.equal(await tip.count(), 0)
  await key('End')
  await tip.waitFor()
  assert.equal(await tip.innerText(), name(74))
  const row = panel.getByRole('treeitem', { name: name(74), exact: true })
  assert.ok(await focused(row))
  assert.ok(await row.evaluate(el => {
    const prefix = el.querySelector('bdi span')
    return prefix.scrollWidth > prefix.clientWidth && prefix.getBoundingClientRect().right < el.getBoundingClientRect().right - 30
  }))
  const box = await tip.boundingBox()
  const rail = await panel.boundingBox()
  assert.ok(box.x >= rail.x + rail.width && box.y + box.height <= page.viewportSize().height)
  await panel.getByRole('tree').evaluate(el => { el.scrollTop = 0 })
  await tip.waitFor({ state: 'hidden' })
  await key('ArrowUp')
  await tip.waitFor()
  assert.equal(await tip.innerText(), name(73))
  await key('Escape')
  assert.equal(await tip.count(), 0)
  assert.deepEqual(errors, [])
})

test('resizing, resetting and reopening preserve the scroll position', async t => {
  const { page, panel, key, resize, errors } = await project(t)
  const offset = () => panel.getByRole('tree').evaluate(el => el.scrollTop)
  const width = async () => (await panel.boundingBox()).width
  assert.equal(await width(), 210)
  const handle = panel.getByRole('separator')
  await handle.focus()
  await key('ArrowRight')
  assert.equal(await width(), 220)
  const box = await handle.boundingBox()
  await page.mouse.move(box.x + 3, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(500, box.y + 10)
  await page.mouse.up()
  assert.equal(await width(), 420)
  await handle.dblclick()
  await resize(1100)
  await page.waitForFunction(() => document.querySelector('#project-files')?.offsetWidth === 240)
  assert.equal(await width(), 240)
  await panel.locator('[aria-current]').focus()
  await key('End')
  const bottom = await offset()
  assert.ok(bottom > 0)
  await page.waitForFunction(() => document.querySelector('#project-files ul').scrollTop > 0)
  await key('Control+b')
  await panel.waitFor({ state: 'hidden' })
  await key('Control+b')
  await panel.locator('[aria-current]').waitFor()
  assert.equal(await offset(), bottom)
  assert.deepEqual(errors, [])
})

test('overlay and drawer dismiss with Escape or outside click', async t => {
  const { page, panel, key, resize, editor, errors } = await project(t)
  await resize(720)
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await page.setViewportSize({ width: 390, height: 540 })
  await key('Control+b')
  await panel.locator('[aria-current]').waitFor()
  assert.equal((await panel.boundingBox()).width, 320)
  await page.mouse.click(365, 260)
  await panel.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})
