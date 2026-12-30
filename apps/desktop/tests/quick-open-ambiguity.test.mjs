import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, setup } from './pinFixture.mjs'

const tail = 'packages/platform/services/authentication/transport/client/internal/session.ts'
const roots = ['desktop', 'gateway', 'mobile']
const paths = roots.map(root => root + '/' + tail)

async function open(t, width = 320) {
  const app = await setup(t, width)
  const { page, key } = app
  const files = [...paths, 'tools/session.ts', 'session.ts',
    ...Array.from({ length: 75 }, (_, i) => 'folders/area-' + i + '/code.ts')]
  await page.evaluate(files => {
    window.files = Object.fromEntries(files.map(path => [path, 'const item = 1']))
  }, files)
  await key('Control+p')
  const dialog = page.getByRole('dialog', { name: 'Quick Open' })
  const input = dialog.getByRole('combobox')
  const option = name => dialog.getByRole('option', { name, exact: true })
  const active = dialog.locator('[aria-selected=true]')
  await option(paths[0]).waitFor()
  return { ...app, dialog, input, option, active }
}

test('Quick Open shows each distinct folder at 320px and keeps full paths for matching and keyboard selection', async t => {
  const { dialog, input, option, active, key, opens, errors } = await open(t)
  await input.fill('session.ts')
  assert.deepEqual(await dialog.getByRole('option').evaluateAll(rows => rows.map(row => row.ariaLabel)),
    ['session.ts', 'tools/session.ts', paths[2], paths[0], paths[1]])
  for (const [index, path] of paths.entries()) {
    const row = option(path)
    const folder = row.locator('small')
    assert.equal(await row.getAttribute('title'), path)
    assert.equal(await folder.textContent(), path.slice(0, -'session.ts'.length))
    const root = folder.locator(':scope > bdi')
    assert.equal(await root.textContent(), roots[index] + '/')
    assert.ok(await root.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.ok(await folder.evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  assert.equal(await option('tools/session.ts').locator('small').innerText(), 'tools/')
  await input.fill('gateway authentication')
  assert.equal(await active.getAttribute('aria-label'), paths[1])
  await input.fill('session.ts')
  await key('End')
  await key('ArrowUp')
  assert.equal(await active.getAttribute('aria-label'), paths[0])
  assert.ok(await focused(input))
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await opens(), [['open_workspace_file', { id: 'project', relativePath: paths[0] }]])
  assert.deepEqual(errors, [])
})

test('Quick Open keeps the selected row visible through resize, scrolling, dismissal and a pending pointer open', async t => {
  const { page, dialog, input, active, option, key, opens, errors } = await open(t, 960)
  await input.fill('session')
  await key('End')
  await page.setViewportSize({ width: 320, height: 540 })
  await page.waitForFunction(() => {
    const row = document.querySelector('#picker-list [aria-selected=true]')
    const list = row.parentElement.getBoundingClientRect()
    const rect = row.getBoundingClientRect()
    return rect.bottom <= list.bottom + 1 && rect.top >= list.top - 1
  }, null, { timeout: 1200 })
  assert.equal(await active.getAttribute('aria-label'), paths[1])
  await input.clear()
  await key('End')
  assert.equal(await active.getAttribute('aria-label'), 'folders/area-74/code.ts')
  await key('Home')
  await key('Escape')
  assert.deepEqual(await opens(), [])
  await key('Control+p')
  await option(paths[2]).hover()
  assert.ok(await focused(input))
  await page.evaluate(() => { window.delay = true })
  await option(paths[2]).click()
  await page.waitForFunction(() => !!window.finish)
  assert.equal(await option(paths[2]).getAttribute('aria-disabled'), 'true')
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await page.evaluate(() => window.finish())
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await opens(), [['open_workspace_file', { id: 'project', relativePath: paths[2] }]])
  assert.deepEqual(errors, [])
})

const variants = ['desktop', 'browser', 'mobile']
const deep = variants.map(name => 'packages/shared/service-definitions/' + name +
  '/authentication/sessions/v2/internal/components/accounts/preferences/settings.ts')

test('Quick Open keeps a short filename and its distinguishing middle folder visible', async t => {
  const { page, key, opens } = await setup(t, 720)
  await page.evaluate(paths => {
    window.files = Object.fromEntries(paths.map(path => [path, 'const settings = true']))
  }, [...deep, 'settings.ts', 'tools/settings.ts', 'packages/shared/service-definitions/other/preferences/settings.ts'])
  await key('Control+p')
  const input = page.getByRole('combobox')
  await input.fill('settings.ts')
  for (const width of [720, 320]) {
    await page.setViewportSize({ width, height: 540 })
    for (const [i, path] of deep.entries()) {
      const row = page.getByRole('option', { name: path, exact: true })
      assert.equal(await row.getAttribute('title'), path)
      assert.ok(await row.locator(':scope > bdi').evaluate(el => el.offsetHeight < 26))
      const branch = row.locator('small > bdi')
      assert.ok((await branch.textContent()).includes(variants[i] + '/'))
      assert.ok(await branch.evaluate(el => el.scrollWidth <= el.clientWidth))
    }
  }
  await input.fill('service-definitions desktop')
  await key('Enter')
  await input.waitFor({ state: 'hidden' })
  assert.deepEqual(await opens(), [['open_workspace_file', { id: 'project', relativePath: deep[0] }]])
})

test('a failed Quick Open clears its warning on a new selection or search', async t => {
  const { page, input, key, dialog, active } = await open(t)
  await page.evaluate(() => { window.failure = 'File moved' })
  const warning = dialog.getByRole('alert')
  await key('Enter')
  await warning.waitFor()
  await key('ArrowDown')
  assert.equal(await warning.count(), 0)
  await key('Enter')
  await warning.waitFor()
  await input.fill('tools/session.ts')
  assert.equal(await warning.count(), 0)
  assert.equal(await active.getAttribute('aria-label'), 'tools/session.ts')
  assert.ok(await focused(input))
})

test('root filenames use the space available when there is no folder label', async t => {
  const { page, key } = await setup(t, 720)
  const name = 'resolveCustomerAccountPermissionsForDepartment74.ts'
  await page.evaluate(name => { window.files = { [name]: 'const item = 1' } }, name)
  await key('Control+p')
  const label = page.getByRole('option', { name, exact: true }).locator('bdi').first()
  await label.waitFor()
  assert.ok(await label.evaluate(node => {
    const range = document.createRange()
    range.selectNodeContents(node)
    return range.getClientRects().length === 1 && node.scrollWidth <= node.clientWidth
  }))
})
