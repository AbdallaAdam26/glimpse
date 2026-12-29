import assert from 'node:assert/strict'
import test from 'node:test'
import { definition, link, source } from './referenceFixture.mjs'
import { args, barrel, open, pair, target } from './reexportFixture.mjs'

const via = { relativePath: 'lib/impl.ts', text: "export { helper } from './core';" }
const final = { relativePath: 'lib/core.js', text: definition, via }

test('two forwards use one follow-up request and reference refresh checks the intermediate path', async t => {
  const { context, page, show, peek, selected, reference, pane, refresh, reads, requests, errors } = await open(t)
  await page.evaluate(file => { window.finalFile = file }, { ...final, via: { ...via, text: via.text.padEnd(4096) } })
  await context()
  assert.deepEqual(await reads(), [])
  await show.press('Enter')
  await peek.getByText(final.relativePath, { exact: true }).waitFor()
  assert.equal(await peek.locator('.peek-line code').textContent(), definition)
  assert.doesNotMatch(await peek.innerHTML(), /export \{|impl\.ts|\.\/core/)
  await link(peek).press('Enter')
  assert.equal(await selected(), 'helper')
  assert.equal(await reference.innerText(), definition)
  await page.evaluate(() => { window.finalFile.via.relativePath = 'lib/impl.js' })
  await refresh()
  await pane.getByRole('alert').filter({ hasText: /target changed/ }).waitFor()
  assert.equal(await reference.count(), 0)
  assert.deepEqual(await reads(), [...pair, ...pair, ...pair])
  assert.deepEqual(await requests('read_import_attachment'), [])
  assert.deepEqual(errors, [])
})

test('Alt+F12 and F12 reveal only the final declaration and reject a moved final file', async t => {
  const { primary, page, key, selected, reference, refresh, pane, reads, errors } = await open(t)
  const nested = { relativePath: 'lib/impl/index.js', text: "export { helper } from '../core';" }
  await page.evaluate(file => { window.finalFile = file }, { ...final, via: nested })
  await primary.getByText('work', { exact: true }).last().click()
  await key('Alt+F12')
  const tooltip = page.getByRole('tooltip')
  await tooltip.getByText('lib/core.js · Line 1').waitFor()
  assert.doesNotMatch(await tooltip.innerText(), /export \{|impl\.ts/)
  await key('Escape')
  await key('F12')
  assert.equal(await selected(), 'helper')
  assert.equal(await reference.innerText(), definition)
  await page.evaluate(() => { window.finalFile.relativePath = 'lib/core.ts' })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  assert.equal(await primary.innerText(), source)
  assert.deepEqual(await reads(), [...pair, ...pair, ...pair])
  assert.deepEqual(errors, [])
})

test('a delayed two-hop F12 lookup cannot replace a newer reference', async t => {
  const { primary, page, key, selected, reference, reads, errors } = await open(t)
  await page.evaluate(file => { window.finalFile = file; window.defer = true }, final)
  await primary.getByText('work', { exact: true }).last().click()
  await key('F12')
  await page.waitForFunction(() => !!window.resume)
  await key('Escape')
  await page.evaluate(value => { window.definition = value; window.defer = false },
    { relativePath: 'lib.ts', text: definition.replace('7', '99') })
  await key('F12')
  assert.equal(await selected(), 'helper')
  await page.evaluate(() => window.resume())
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await reference.innerText(), definition.replace('7', '99'))
  assert.deepEqual(await reads(), [...pair, args])
  assert.deepEqual(errors, [])
})

test('unexpected or invalid intermediate replies never expose source or trigger another hop', async t => {
  const { context, page, show, peek, reads, errors } = await open(t)
  await context()
  async function reject(first, last) {
    await page.evaluate(([first, last]) => { window.definition = first; window.finalFile = last }, [first, last])
    await show.click()
    await peek.getByText(/Couldn’t read/).waitFor()
    assert.equal(await peek.locator('code').count(), 0)
    assert.equal(await link(peek).count(), 0)
    assert.doesNotMatch(await peek.innerHTML(), /export \{|impl\.ts|\.\/core/)
    await show.click()
  }
  await reject({ ...barrel, via }, target)
  await reject({ relativePath: 'lib.ts', text: definition, via }, target)
  const cases = [
    { ...target, via: null },
    { ...target, via: {} },
    { ...final, via: { ...via, relativePath: 'other/impl.ts' } },
    { ...final, relativePath: 'other/core.js' },
    { ...final, via: { ...via, relativePath: 'lib/impl/index.js' } },
    { ...final, via: { ...via, via } },
    { ...final, text: "export { helper } from './third'" },
    { ...final, text: definition + '\n' + definition },
    { ...final, relativePath: 'api.ts', via: { ...via, text: "export { helper } from '../api'" } },
    { ...final, relativePath: barrel.relativePath, via: { ...via, text: "export { helper } from './index'" } },
    ...[via.text.padEnd(4097), "export { helper } from './impl'", "export * from './core'",
      "export { other as helper } from './core'", "export { other } from './core'",
      "export { helper } from 'core'", via.text + ' sideEffect()'].map(text => ({ ...final, via: { ...via, text } })),
  ]
  for (const file of cases) await reject(barrel, file)
  assert.deepEqual(await reads(), [args, args, ...Array(cases.length).fill(pair).flat()])
  assert.deepEqual(errors, [])
})
