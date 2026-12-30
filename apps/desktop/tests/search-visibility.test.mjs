import assert from 'node:assert/strict'
import test from 'node:test'
import { symbolWorkspace } from './workspaceSymbolFixture.mjs'
import { setup } from './workspaceSearchFixture.mjs'

async function checkSelection(page, index) {
  await page.waitForFunction(id => {
    const selected = document.getElementById(id)
    const list = selected.closest('ul')
    const bounds = list.getBoundingClientRect()
    const target = selected.offsetHeight > list.clientHeight ? selected.querySelector('mark') : selected
    const rect = target.getBoundingClientRect()
    return selected.matches('[aria-selected=true]') && rect.top >= bounds.top && rect.bottom <= bounds.bottom
  }, 'match-' + index, { timeout: 1500 })
}

test('compact search retains the highlighted text across long paths, failed opens and resize', async t => {
  const { page, input, dialog, key, search, errors } = await setup(t, false, 320)
  await page.setViewportSize({ width: 320, height: 420 })
  await page.evaluate(() => {
    window.unreadable = true
    window.response.matches = Array.from({ length: 24 }, (_, index) => {
      const long = index % 3 === 1
      const preview = long ? '  return resolveCustomerAccountPermissionsForDepartment(user.accountId, request.Target, options)' : 'const Target = 1'
      const path = long ? 'components/warehouse/permissions/resolveCustomerAccountPermissionsForDepartment' : 'inventory'
      return { relativePath: 'src/' + path + index + '.ts', preview, column: preview.indexOf('Target') + 1, line: index + 100 }
    })
  })
  await search()
  await key('ArrowDown')
  await checkSelection(page, 1)
  await key('PageDown')
  await checkSelection(page, 11)
  await key('Enter')
  await dialog.getByRole('alert').waitFor()
  await checkSelection(page, 11)
  await key('ArrowUp')
  assert.equal(await dialog.getByRole('alert').count(), 0)
  await checkSelection(page, 10)
  for (const width of [720, 320]) {
    await page.setViewportSize({ width, height: 420 })
    await checkSelection(page, 10)
  }
  assert.ok(await input.evaluate(node => node === document.activeElement))
  assert.deepEqual(errors, [])
})

test('symbol matches stay visible when a failed open reduces the results area', async t => {
  const files = [{
    relativePath: 'src/components/warehouse/permissions/resolveCustomerAccountPermissionsForDepartment.ts',
    text: Array.from({ length: 24 }, (_, i) => 'function readEntry' + i + '() {}').join('\n'),
  }]
  const { page, dialog, key, search, errors } = await symbolWorkspace(t, files, 320)
  await page.setViewportSize({ width: 320, height: 420 })
  await page.evaluate(() => { window.blocked = true })
  await search()
  await key('PageDown')
  await checkSelection(page, 10)
  await key('Enter')
  await dialog.getByRole('alert').waitFor()
  await checkSelection(page, 10)
  await key('ArrowDown')
  await checkSelection(page, 11)
  assert.equal(await dialog.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})
