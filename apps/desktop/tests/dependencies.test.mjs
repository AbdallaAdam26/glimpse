import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { definition, link, openReferenceWorkspace } from './referenceFixture.mjs'

const resolve = 'resolve_workspace_imports'
const peekCommand = 'peek_workspace_import'
const source = [
  "import { helper as work, size } from './lib'",
  "import { other } from './absent'",
  "import { external } from 'package'",
  'function run() { return work(size(other(external()))) }',
  'function next() { return size() }',
].join('\n')
const target = { relativePath: 'lib.ts', text: definition }

async function setup(t, text = source, path = 'api.ts', file = target, width = 1120) {
  const app = await openReferenceWorkspace(t, width, path, text, file)
  const { page, primary, key, click } = app
  await page.evaluate(() => {
    window.paths = { './lib': 'lib.ts', '.lib': 'pkg/lib.py' }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'open_workspace') return { id: 'new', name: 'new' }
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd !== 'resolve_workspace_imports') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (window.fail) throw Error('Unavailable')
      const result = window.batch ?? args.specifiers.map(key => window.paths[key] ?? null)
      if (window.hold) await new Promise(resolve => { window.resume = resolve })
      return result
    }
  })
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  await click('Diagram')
  const panel = page.locator('#context')
  const map = panel.getByRole('region', { name: /Dependencies for/ })
  const choice = panel.getByRole('button', { name: 'Dependencies', exact: true })
  return { ...app, panel, map, choice }
}

test('workspace diagram resolves unique relative modules only on request and rechecks Peek and reference', async t => {
  const { map, choice, requests, key, click, peek, selected, primary, errors } = await setup(t)
  await choice.focus()
  assert.deepEqual(await requests(resolve), [])
  await key('Enter')
  await map.getByText('Unresolved').waitFor()
  assert.deepEqual(await requests(resolve), [{ id: 'root', fromPath: '/project/api.ts', specifiers: ['./lib', './absent'] }])
  assert.equal(await map.getByText('lib.ts').count(), 1)
  assert.doesNotMatch(await map.innerText(), /external|package/)
  await map.getByRole('button', { name: /other/ }).click()
  assert.equal(await map.getByRole('button', { name: 'Peek' }).count(), 0)
  await map.getByRole('button', { name: /helper as work/ }).press('Enter')
  assert.deepEqual(await requests(peekCommand), [])
  await click('Peek')
  await peek.getByText(definition).waitFor()
  const args = { id: 'root', fromPath: '/project/api.ts', specifier: './lib' }
  assert.deepEqual(await requests(peekCommand), [args])
  await link(peek).click()
  assert.equal(await selected(), 'helper')
  assert.deepEqual(await requests(peekCommand), [args, args])
  assert.equal(await primary.innerText(), source)
  assert.deepEqual(errors, [])
})

test('Python sibling alias at narrow width supports Peek and import jumps with Back', async t => {
  const text = 'from .lib import helper as work\n\ndef run():\n    return work()'
  const file = { relativePath: 'pkg/lib.py', text: 'def helper():\n    return 3' }
  const { map, choice, requests, click, peek, primary, errors } = await setup(t, text, 'pkg/main.py', file, 360)
  await choice.click()
  await map.getByRole('button', { name: /helper as work/ }).click()
  assert.deepEqual(await requests(resolve), [{ id: 'root', fromPath: '/project/pkg/main.py', specifiers: ['.lib'] }])
  await click('Peek')
  await link(peek).waitFor()
  assert.equal(await peek.locator('bdi').innerText(), file.relativePath)
  assert.ok(await map.evaluate(node => node.scrollWidth <= node.clientWidth))
  await click('Show import at line 1')
  await primary.locator('.cm-activeLine').filter({ hasText: 'from .lib' }).waitFor()
  await click('Back')
  await primary.locator('.cm-activeLine').filter({ hasText: 'def run' }).waitFor()
  assert.equal((await requests(resolve)).length, 1)
  assert.deepEqual(errors, [])
})

test('failures and malformed batches allow retry and changed targets never expose source', async t => {
  const { page, click, choice, map, panel, peek, errors } = await setup(t)
  await page.evaluate(() => { window.fail = true })
  await choice.click()
  await panel.getByRole('alert').waitFor()
  await page.evaluate(() => { window.fail = false; window.batch = ['../escape.ts', null] })
  await click('Retry')
  await panel.getByRole('alert').waitFor()
  await page.evaluate(() => { window.batch = null; window.definition.relativePath = 'changed.ts' })
  await click('Retry')
  await map.getByRole('button', { name: /helper as work/ }).click()
  await click('Peek')
  await peek.getByText(/changed or unavailable/).waitFor()
  assert.equal(await link(peek).count(), 0)
  assert.doesNotMatch(await peek.innerText(), /return 7|changed.ts/)
  assert.deepEqual(errors, [])
})

test('one bounded batch distinguishes unchecked modules from checked unresolved imports', async t => {
  const names = Array.from({ length: 17 }, (_, i) => 'fn' + i)
  const text = names.map(name => "import { " + name + " } from './" + name + "'").join('\n') +
    '\nfunction run() { return [' + names.join(', ') + '] }'
  const { choice, map, requests, errors } = await setup(t, text)
  await choice.click()
  await map.getByText(/Partial dependencies/).waitFor()
  assert.deepEqual((await requests(resolve)).map(batch => batch.specifiers), [names.slice(0, 16).map(name => './' + name)])
  assert.equal(await map.getByText('Unresolved').count(), 16)
  assert.equal(await map.getByText('Not checked').count(), 1)
  assert.deepEqual(await requests(peekCommand), [])
  assert.deepEqual(errors, [])
})

test('block and workspace changes discard pending batches and edits dismiss a pending Peek', async t => {
  const { page, choice, panel, primary, map, click, key, requests, errors } = await setup(t)
  async function delay() {
    await page.evaluate(() => { window.hold = true; window.resume = undefined })
    await choice.click()
    await page.waitForFunction(() => !!window.resume)
    await page.evaluate(() => { window.hold = false })
  }
  await delay()
  await primary.getByText('next', { exact: true }).click()
  await panel.getByRole('region', { name: 'Direct relationships for next' }).waitFor()
  await choice.click()
  await map.getByRole('button', { name: /size/ }).waitFor()
  await page.evaluate(() => window.resume())
  assert.equal(await map.getByRole('button', { name: /helper/ }).count(), 0)
  await primary.getByText('run', { exact: true }).click()
  await choice.click()
  await map.getByRole('button', { name: /helper as work/ }).click()
  await page.evaluate(() => { window.delay = 'peek_workspace_import' })
  await click('Peek')
  await page.waitForFunction(() => !!window.release)
  await primary.focus()
  await key('Home')
  await page.keyboard.insertText(' ')
  await panel.getByRole('region', { name: 'Direct relationships for run' }).waitFor()
  await page.evaluate(() => window.release())
  assert.equal(await panel.getByText(definition).count(), 0)
  assert.equal((await requests(resolve)).length, 3)
  await delay()
  await click('Folder')
  await click('Change folder…')
  await choice.waitFor({ state: 'detached' })
  await key('Escape')
  await page.evaluate(() => window.resume())
  assert.equal(await map.count(), 0)
  assert.equal(await choice.count(), 0)
  assert.equal((await requests(resolve)).length, 4)
  assert.deepEqual(errors, [])
})

test('a directly opened file has no dependency lookup even with supported imports', async t => {
  const { editor, page, key, click, calls, errors } = await launch(t, source, 960, { defaultLevel: 4, fontSize: 14 })
  await editor.getByText('run', { exact: true }).click()
  await key('F8')
  await click('Diagram')
  await page.getByRole('region', { name: 'Direct relationships for run' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Dependencies' }).count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
