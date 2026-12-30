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
      window.listCount++
      const entries = names.map(name => ({ name, relativePath: 'src/' + name, directory: false }))
      return Promise.resolve({ entries, truncated: false })
    }
  }, ['main.ts', ...Array.from({ length: 75 }, (_, i) => name(i))])
  const panel = page.getByRole('navigation', { name: 'Project files' })
  const filter = panel.getByRole('searchbox')
  const resize = async width => {
    await page.setViewportSize({ width, height: 540 })
    await panel.waitFor({ state: width < 940 ? 'hidden' : 'visible' })
  }
  await key('Control+b')
  await panel.getByRole('button', { name: 'main.ts' }).waitFor()
  return { ...app, panel, filter, resize }
}

test('the full name follows keyboard focus and scroll without covering project rows', async t => {
  const { page, panel, filter, key, errors } = await project(t)
  const tip = panel.getByRole('tooltip')
  await filter.focus()
  await key('ArrowDown')
  assert.equal(await tip.count(), 0)
  await key('End')
  await tip.waitFor()
  assert.equal(await tip.innerText(), name(74))
  const row = panel.getByRole('button', { name: name(74), exact: true })
  assert.ok(await focused(row))
  assert.ok(await row.evaluate(el => {
    const prefix = el.querySelector('bdi span')
    return prefix.scrollWidth > prefix.clientWidth && prefix.getBoundingClientRect().right < el.getBoundingClientRect().right - 30
  }))
  const box = await tip.boundingBox()
  const rail = await panel.boundingBox()
  assert.ok(box.x >= rail.x + rail.width && box.y + box.height <= page.viewportSize().height)
  await panel.getByRole('list').evaluate(el => { el.scrollTop = 0 })
  await tip.waitFor({ state: 'hidden' })
  await key('ArrowUp')
  await tip.waitFor()
  assert.equal(await tip.innerText(), name(73))
  await key('Escape')
  assert.equal(await tip.count(), 0)
  assert.deepEqual(errors, [])
})

test('a narrow window yields focus to source and preserves the filtered project position', async t => {
  const { page, panel, filter, key, resize, editor, errors } = await project(t)
  const offset = () => panel.getByRole('list').evaluate(el => el.scrollTop)
  await filter.fill('resolve')
  await key('ArrowDown')
  await key('End')
  const bottom = await offset()
  assert.ok(bottom > 0)
  await resize(939)
  assert.ok(await focused(editor))
  await resize(940)
  assert.equal(await filter.inputValue(), 'resolve')
  assert.equal(await offset(), bottom)
  assert.ok(await focused(editor))
  assert.equal(await panel.getByRole('tooltip').count(), 0)
  await filter.focus()
  await resize(720)
  assert.ok(await focused(editor))
  await resize(940)
  assert.equal(await page.evaluate(() => window.listCount), 1)
  assert.deepEqual(errors, [])
})
