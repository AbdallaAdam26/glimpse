import assert from 'node:assert/strict'
import test from 'node:test'
import { definition, link, openReferenceWorkspace } from './referenceFixture.mjs'

const source = [
  "import { helper as work } from './lib'",
  'export function run(value: string) {',
  '  if (!value) return null',
  '  return work(value)',
  '}',
].join('\n')

test('workspace callers, import Peek and Walkthrough retain independent identities across jumps', async t => {
  const target = { relativePath: 'lib.ts', text: definition }
  const { page, primary, key, click, scan, results, selected, peek, requests, errors } =
    await openReferenceWorkspace(t, 1200, 'api.ts', source, target)
  const consoleErrors = []
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  const steps = page.getByRole('region', { name: 'Walkthrough' })
  const active = primary.locator('.cm-activeLine')
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  await scan()
  assert.deepEqual(consoleErrors, [])
  await click('Peek work')
  await peek.getByText(/export function helper/).waitFor()
  await click('Walkthrough')
  await key('ArrowRight')
  await steps.getByText('return work(value)').waitFor()

  await key('Control+k')
  await page.getByRole('combobox', { name: 'Search commands' }).fill('Start block walkthrough')
  await key('Enter')
  await steps.getByText('if (!value) return null').waitFor()
  assert.ok(await results.isVisible())
  assert.ok(await peek.isVisible())
  await steps.getByRole('button', { name: 'Next step' }).press('Enter')
  await steps.getByRole('button', { name: 'Show source' }).press('Enter')
  await active.filter({ hasText: 'return work(value)' }).waitFor()
  await results.waitFor({ state: 'hidden' })
  await steps.getByText('Step 2 of 2').waitFor()

  await scan()
  await link(results).last().press('Enter')
  assert.equal(await selected(), 'exec')
  assert.match(await active.innerText(), /return work\(value\)/)
  assert.equal((await requests('search_workspace')).length, 2)
  assert.equal((await requests('peek_workspace_import')).length, 1)
  assert.deepEqual(consoleErrors, [])
  assert.deepEqual(errors, [])
})
