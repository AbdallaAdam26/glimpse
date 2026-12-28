import assert from 'node:assert/strict'
import test from 'node:test'
import { openReferenceWorkspace, source, definition } from './referenceFixture.mjs'

const command = 'peek_workspace_import'
const target = { relativePath: 'lib.ts', text: definition }
const tooltip = page => page.getByRole('tooltip').and(page.locator('.glimpse-definition-peek'))
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))

test('Alt+F12 prefers local source and previews imported calls on demand with summaries off', async t => {
  const text = source.replace('export function', 'function local() { return 42 }\nexport function').replace('return work()', 'return local() + work()')
  const lines = ['export function helper() {', ...Array.from({ length: 7 }, (_, i) => '  step(' + i + ')'), '}']
  const { page, primary, key, click, requests, errors } = await openReferenceWorkspace(t, 420, 'api.ts', text,
    { ...target, text: '// header\r' + lines.join('\r\n') })
  await click('Reading')
  await page.getByLabel('Block summaries').uncheck()
  await click('Done')
  const tip = tooltip(page)
  await primary.getByText('local', { exact: true }).last().click()
  await key('Alt+F12')
  await tip.getByText(/return 42/).waitFor()
  await key('Escape')
  await primary.getByText('work', { exact: true }).last().click()
  assert.deepEqual(await requests(command), [])
  await key('Alt+F12')
  await tip.getByText('lib.ts · Line 2 · Truncated').waitFor()
  assert.equal(await tip.locator('pre').textContent(), lines.slice(0, 7).join('\r\n'))
  assert.deepEqual(await requests(command), [{ id: 'root', fromPath: '/project/api.ts', specifier: './lib' }])
  await key('Escape')
  await tip.waitFor({ state: 'hidden' })
  const prefix = 'export function helper() { return "'.padEnd(479, 'x')
  await page.evaluate(prefix => { window.definition.text = prefix + '🌙" }' }, prefix)
  await key('Alt+F12')
  await tip.getByText(/Line 1 · Truncated/).waitFor()
  assert.equal(await tip.locator('pre').textContent(), prefix)
  assert.deepEqual(errors, [])
})

for (const [file, text, name, specifier, relativePath, body] of [
  ['pkg/main.py', 'from .lib import helper as work\ndef start():\n    return work()', 'work', '.lib', 'pkg/lib.py', 'def helper():\n    return 7'],
  ['src/main.rs', 'mod helper;\nuse self::helper::run;\nfn start() { run(); }', 'run', 'self::helper', 'src/helper.rs', 'pub fn run() {}'],
]) {
  test(file + ' previews a sibling and rejects changed paths and missing definitions', async t => {
    const { page, primary, key, requests, errors } = await openReferenceWorkspace(t, 720, file, text, { relativePath, text: body })
    const tip = tooltip(page)
    await primary.getByText(name, { exact: true }).last().click()
    await key('Alt+F12')
    await tip.getByText(relativePath + ' · Line 1').waitFor()
    assert.equal(await tip.locator('pre').textContent(), body)
    await key('Escape')
    for (const response of [{ relativePath: 'other/' + relativePath, text: body }, { relativePath, text: '' }, null]) {
      await page.evaluate(value => { window.definition = value }, response)
      await key('Alt+F12')
      await settle(page)
      assert.equal(await tip.count(), 0)
    }
    assert.deepEqual(await requests(command), Array(4).fill({ id: 'root', fromPath: '/project/' + file, specifier }))
    assert.deepEqual(errors, [])
  })
}

test('Escape and edits invalidate pending imports and direct opens remove workspace lookup', async t => {
  const { page, primary, key, requests, errors } = await openReferenceWorkspace(t, 780, 'api.ts', source, target)
  const tip = tooltip(page)
  const call = primary.getByText('work', { exact: true }).last()
  await call.click()
  await key('Alt+F12')
  await tip.waitFor()
  await key('Escape')
  await page.evaluate(cmd => { window.delay = cmd }, command)
  for (const action of ['Escape', 'Space']) {
    await call.click()
    await key('Alt+F12')
    await page.waitForFunction(() => !!window.release)
    await key(action)
    await page.evaluate(() => { window.release(); delete window.release })
    await settle(page)
    assert.equal(await tip.count(), 0)
  }
  await key('ControlOrMeta+z')
  await page.evaluate(() => { window.delay = null })
  await key('Control+o')
  await page.getByText('example.ts', { exact: true }).waitFor()
  await call.click()
  await key('Alt+F12')
  await settle(page)
  assert.equal(await tip.count(), 0)
  assert.equal((await requests(command)).length, 3)
  assert.deepEqual(errors, [])
})
