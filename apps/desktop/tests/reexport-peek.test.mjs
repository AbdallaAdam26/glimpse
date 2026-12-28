import assert from 'node:assert/strict'
import test from 'node:test'
import { definition, link, openReferenceWorkspace, source } from './referenceFixture.mjs'

const command = 'peek_workspace_import'
const barrel = { relativePath: 'lib/index.ts', text: "export { helper } from './impl';" }
const target = { relativePath: 'lib/impl.js', text: definition }
const args = { id: 'root', fromPath: '/project/api.ts', specifier: './lib' }
const pair = [args, { ...args, reexport: 'helper' }]

async function open(t) {
  const app = await openReferenceWorkspace(t, 1040, 'api.ts', source, barrel)
  const { page, primary, key, requests } = app
  await page.evaluate(({ command, target }) => {
    window.finalFile = target
    window.batch = [window.definition.relativePath]
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== command || !Object.hasOwn(args, 'reexport')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (window.defer) await new Promise(resolve => { window.resume = resolve })
      if (window.denied) throw 'Unavailable'
      return window.finalFile
    }
  }, { command, target })
  const reads = () => requests(command)
  const show = page.getByRole('button', { name: 'Peek work' })
  async function context() {
    await primary.getByText('run', { exact: true }).click()
    await key('F8')
    await show.waitFor()
  }
  return { ...app, context, reads, show }
}

test('explicit alias Peek resolves once from the immediate index and refresh pins both paths', async t => {
  const { context, show, peek, reads, page, reference, pane, selected, refresh, primary, errors } = await open(t)
  await context()
  assert.deepEqual(await reads(), [])
  await show.press('Enter')
  await peek.getByText(target.relativePath, { exact: true }).waitFor()
  assert.equal(await peek.locator('.peek-line code').textContent(), definition)
  assert.deepEqual(await reads(), pair)
  await link(peek).press('Enter')
  assert.equal(await selected(), 'helper')
  assert.deepEqual(await reads(), [...pair, ...pair])
  await page.evaluate(() => { window.finalFile.text = '\n' + window.finalFile.text.replace('7', '42') })
  await refresh()
  await reference.getByText('42', { exact: true }).waitFor()
  assert.equal(await selected(), 'helper')
  await page.evaluate(() => { window.finalFile.relativePath = 'lib/impl.ts' })
  await refresh()
  await pane.getByRole('alert').filter({ hasText: /target changed/ }).waitFor()
  assert.equal(await reference.count(), 0)
  assert.deepEqual(await reads(), Array(4).fill(pair).flat())
  await page.evaluate(() => { window.definition.relativePath = 'lib.ts' })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.deepEqual(await reads(), [...Array(4).fill(pair).flat(), args])
  assert.equal(await primary.innerText(), source)
  assert.deepEqual(errors, [])
})

test('Dependencies keeps the direct path and a dismissed second read cannot revive a Peek', async t => {
  const { page, click, context, peek, reads, requests, errors } = await open(t)
  await context()
  await click('Diagram')
  await click('Dependencies')
  const map = page.getByRole('region', { name: /Dependencies for run/ })
  await map.getByText(barrel.relativePath, { exact: true }).waitFor()
  await map.getByRole('button', { name: /helper as work/ }).click()
  assert.deepEqual(await reads(), [])
  await page.evaluate(() => { window.defer = true })
  await click('Peek')
  await page.waitForFunction(() => !!window.resume)
  await click('Evidence')
  await peek.waitFor({ state: 'hidden' })
  await page.evaluate(() => { window.defer = false; window.resume() })
  await click('Diagram')
  await click('Dependencies')
  await map.getByText(barrel.relativePath, { exact: true }).waitFor()
  assert.equal(await peek.count(), 0)
  await map.getByRole('button', { name: /helper as work/ }).click()
  await click('Peek')
  await peek.getByText(target.relativePath, { exact: true }).waitFor()
  assert.equal(await map.getByText(barrel.relativePath, { exact: true }).count(), 1)
  assert.deepEqual(await reads(), [...pair, ...pair])
  assert.deepEqual(await requests('read_import_attachment'), [])
  assert.deepEqual(errors, [])
})

test('Alt+F12 and F12 use the final definition and cancel before following a stale first reply', async t => {
  const { primary, page, key, reads, selected, refresh, pane, errors } = await open(t)
  await primary.getByText('work', { exact: true }).last().click()
  await page.evaluate(cmd => { window.delay = cmd }, command)
  await key('Alt+F12')
  await page.waitForFunction(() => !!window.release)
  await key('Escape')
  await page.evaluate(() => { window.delay = null; window.release() })
  await key('Alt+F12')
  await page.getByRole('tooltip').getByText('lib/impl.js · Line 1').waitFor()
  assert.deepEqual(await reads(), [args, ...pair])
  await key('Escape')
  await key('F12')
  assert.equal(await selected(), 'helper')
  await page.evaluate(() => { window.definition.text = 'export function helper() { return 99 }' })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.deepEqual(await reads(), [args, ...pair, ...pair, args])
  assert.deepEqual(errors, [])
})

test('unverified forwards, cycles, unrelated paths, additional hops and ambiguous declarations stay unavailable', async t => {
  const { context, page, peek, show, reads, errors } = await open(t)
  await context()
  for (const text of ["export * from './impl'", "export { other as helper } from './impl'", "export { helper } from 'pkg'"]) {
    await page.evaluate(value => { window.definition.text = value }, text)
    await show.click()
    await peek.getByText(/No matching definition/).waitFor()
    await show.click()
  }
  await page.evaluate(() => { window.definition.text = "export { helper } from '../api'" })
  await show.click()
  await peek.getByText(/Couldn’t read/).waitFor()
  await show.click()
  assert.deepEqual(await reads(), Array(4).fill(args))
  await page.evaluate(value => { window.definition = value }, barrel)
  for (const file of [
    { ...target, relativePath: 'api.ts' }, { ...target, relativePath: barrel.relativePath },
    { ...target, relativePath: 'other/impl.js' }, { ...target, text: "export { helper } from './next'" },
    { ...target, text: definition + '\n' + definition }, null,
  ]) {
    await page.evaluate(value => { window.finalFile = value; window.denied = value === null }, file)
    await show.click()
    await peek.getByText(/Couldn’t read/).waitFor()
    assert.equal(await peek.locator('.peek-line').count(), 0)
    assert.equal(await link(peek).count(), 0)
    await show.click()
  }
  assert.deepEqual(await reads(), [...Array(4).fill(args), ...Array(6).fill(pair).flat()])
  assert.deepEqual(errors, [])
})
