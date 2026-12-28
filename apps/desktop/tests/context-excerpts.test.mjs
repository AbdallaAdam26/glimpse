import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, focused } from './attachmentFixture.mjs'

const primary = 'function start() { return run() }'
const definition = 'export function run() {\r\n  return "🌙"\r}'
const files = { 'first.txt': 'α\r\nprivate', 'lib.ts': definition + '\n// outside', 'third.txt': 'β', 'last.txt': 'end', 'extra.txt': 'extra' }
const join = (...parts) => [primary, ...parts].join('\n\n')

async function open(t) {
  const app = await setup(t, { width: 360, source: "import { run } from './lib'\n" + primary, symbol: 'start' })
  const { page, preview, attach, picker, first, last, key } = app
  await page.evaluate(files => {
    window.files = files
    window.reads = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'workspace_files') return { files: Object.keys(files), truncated: false }
      if (cmd !== 'read_context_attachment' && cmd !== 'read_import_attachment') return invoke(cmd, args)
      const relativePath = cmd === 'read_import_attachment' ? 'lib.ts' : args.relativePath
      window.reads.push(args.specifier ?? relativePath)
      if (relativePath === window.hold) await new Promise(resolve => { window.resume = resolve })
      return { relativePath, text: files[relativePath] }
    }
  }, files)
  const trigger = preview.getByRole('button', { name: /Attach imported/ })
  const remove = preview.getByRole('button', { name: 'Remove excerpt' })
  async function manual(path) {
    await attach.press('Enter')
    await picker.getByRole('option', { name: path }).click()
    await first.fill('1')
    await last.fill('1')
    await key('Enter')
    assert.ok(await focused(remove.last()))
  }
  async function imported() {
    await trigger.press('Enter')
    await preview.getByRole('button', { name: 'Include definition' }).press('Enter')
  }
  return { ...app, manual, imported, remove, trigger }
}

test('four mixed files retain order and exact bytes, and removing a middle entry frees one slot', async t => {
  const { manual, imported, remove, trigger, preview, source, page, picker, attach, copy, copies, errors } = await open(t)
  await manual('first.txt')
  await imported()
  await preview.getByText('lib.ts', { exact: true }).waitFor()
  await attach.click()
  await picker.getByRole('option', { name: 'third.txt' }).waitFor()
  assert.equal(await picker.getByRole('option').count(), 3)
  await page.keyboard.press('Escape')
  assert.ok(await focused(attach))
  await manual('third.txt')
  const extra = 'x'.repeat(8193 - Buffer.byteLength(join('α', definition, 'β', '')))
  await page.evaluate(value => { window.files['last.txt'] = value }, extra)
  await manual('last.txt')
  assert.equal(await attach.count() + await trigger.count(), 0)
  assert.equal(await source.textContent(), join('α', definition, 'β', extra))
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
  await preview.getByLabel('Copy limit').selectOption('8')
  await preview.getByText(/1 byte over limit/).waitFor()
  assert.ok(await copy.isDisabled())
  await preview.getByLabel('Copy limit').selectOption('32')
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [join('α', definition, 'β', extra)])
  assert.deepEqual(await page.evaluate(() => window.reads), Array(2).fill(['first.txt', './lib', 'third.txt', 'last.txt']).flat())
  await remove.nth(1).press('Space')
  assert.ok(await focused(trigger))
  assert.equal(await source.textContent(), join('α', 'β', extra))
  await manual('extra.txt')
  assert.equal(await source.textContent(), join('α', 'β', extra, 'extra'))
  assert.deepEqual(errors, [])
})

test('duplicate imports, changed siblings and superseded deferred copies never release partial text', async t => {
  const { manual, imported, page, preview, trigger, source, key, copies, copy, remove, errors } = await open(t)
  await manual('lib.ts')
  await imported()
  await preview.getByText(/Already attached/).waitFor()
  assert.equal(await source.textContent(), join('export function run() {'))
  await key('Escape')
  assert.ok(await focused(trigger))
  await remove.click()
  await manual('first.txt')
  await imported()
  await preview.getByText('lib.ts', { exact: true }).waitFor()
  await page.evaluate(() => { window.files['lib.ts'] += 'changed' })
  await copy.click()
  await preview.getByText(/Nothing copied/).waitFor()
  assert.deepEqual(await copies(), [])
  await page.evaluate(text => { window.files['lib.ts'] = text; window.hold = 'lib.ts' }, files['lib.ts'])
  await copy.click()
  await page.waitForFunction(() => !!window.resume)
  await remove.first().press('Enter')
  await page.waitForFunction(() => window.rejections === 2)
  await page.evaluate(() => window.resume())
  assert.equal(await source.textContent(), join(definition))
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('starting and canceling another selection invalidates a pending copy even with the same final paths', async t => {
  const { page, manual, imported, preview, source, copy, copies, attach, picker, key, errors } = await open(t)
  await manual('first.txt')
  await imported()
  await preview.getByText('lib.ts', { exact: true }).waitFor()
  await page.evaluate(() => { window.reads = []; window.hold = 'first.txt' })
  await copy.press('Enter')
  await page.waitForFunction(() => !!window.resume)
  assert.deepEqual(await page.evaluate(() => window.reads), ['first.txt'])
  await attach.press('Enter')
  await picker.waitFor()
  await key('Escape')
  await page.waitForFunction(() => window.rejections === 1)
  assert.ok(await focused(attach))
  await page.evaluate(() => { window.hold = null; window.resume() })
  assert.deepEqual(await page.evaluate(() => window.reads), ['first.txt'])
  assert.deepEqual(await copies(), [])
  assert.equal(await source.textContent(), join('α', definition))
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await page.evaluate(() => window.reads), ['first.txt', 'first.txt', './lib'])
  assert.deepEqual(await copies(), [join('α', definition)])
  assert.deepEqual(errors, [])
})
