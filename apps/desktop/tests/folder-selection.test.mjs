import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { folders } from './folderFixture.mjs'

test('compact folder results preserve suffixes and Escape returns to filtering before dismissal', async t => {
  const { page, key, calls, errors } = await start(t, '', 320, { defaultLevel: 4, fontSize: 14 })
  const dialog = await folders(page)
  const names = Array.from({ length: 32 }, (_, i) => 'resolveCustomerAccountPermissionsForDepartment' + i + '.ts')
  await page.evaluate(names => {
    const entries = names.map(name => ({ name, relativePath: name, directory: false }))
    window.listings[''] = { entries, truncated: false }
  }, names)
  await key('Control+Shift+o')
  const input = dialog.getByRole('searchbox')
  const last = dialog.getByRole('button', { name: names.at(-1) + ', file' })
  await last.waitFor()
  await input.fill('resolve')
  await key('ArrowDown')
  await key('End')
  assert.ok(await last.evaluate(row => row === document.activeElement))
  const label = last.locator('bdi')
  assert.equal(await label.textContent(), names.at(-1))
  assert.ok(await label.evaluate(node => {
    const prefix = node.querySelector('span')
    if (!prefix || prefix.scrollWidth <= prefix.clientWidth) return false
    const suffix = document.createRange()
    suffix.selectNodeContents(node.lastChild)
    const bounds = suffix.getBoundingClientRect()
    return bounds.width > 30 && bounds.right <= node.getBoundingClientRect().right + 1
  }))
  await key('Escape')
  assert.ok(await input.isVisible())
  assert.equal(await input.inputValue(), '')
  assert.ok(await input.evaluate(node => node === document.activeElement))
  await input.fill('missing')
  await dialog.getByRole('button', { name: 'Clear filter' }).focus()
  await key('Escape')
  assert.ok(await input.evaluate(node => node === document.activeElement && node.value === ''))
  await input.fill('31.ts')
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal((await calls()).find(([cmd]) => cmd === 'open_workspace_file')[1].relativePath, names.at(-1))
  assert.deepEqual(errors, [])
})
