import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, setup } from './pinFixture.mjs'

const command = 'Find related tests or source'
const source = 'src/price.ts'
const spec = 'src/price.test.ts'

async function project(t, width) {
  const app = await setup(t, width)
  const { page, key, calls } = app
  await page.evaluate(() => {
    window.files = {
      'src/price.ts': 'function price() { return 1 }',
      'src/price.test.ts': 'price()',
      'lib/start.js': 'start()',
      'test_calc.py': 'calc()',
      'calc.py': 'def calc(): pass',
      'calc.pyi': 'def calc(): ...',
      'lib.rs': 'fn sample() {}',
    }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      const result = await invoke(cmd, args)
      if (cmd !== 'workspace_files') return result
      if (window.holdListing) return new Promise(resolve => { window.releaseListing = resolve })
      return { ...result, truncated: !!window.partial }
    }
  })
  const dialog = page.getByRole('dialog', { name: 'Related tests or source' })
  const input = dialog.getByRole('combobox', { name: 'Filter filename suggestions' })
  const files = dialog.getByRole('option')
  const scans = async () => (await calls()).filter(([cmd]) => cmd === 'workspace_files')
  async function find(available = true) {
    await key('Control+k')
    await page.getByRole('combobox', { name: 'Search commands' }).fill(command)
    if (!available) {
      await page.getByText('No matches', { exact: true }).waitFor()
      await key('Escape')
      return
    }
    await page.getByRole('option').getByText(command).waitFor()
    await key('Enter')
    await input.waitFor()
  }
  return { ...app, dialog, input, files, scans, find }
}

test('filename suggestions require a choice, filter locally and navigate in both directions', async t => {
  const { page, key, editor, quick, opens, find, input, files, dialog, scans, errors } = await project(t, 360)
  await quick(source)
  await page.evaluate(() => { window.partial = true })
  await find()
  await dialog.getByText(/Partial results/).waitFor()
  assert.ok(await focused(input))
  assert.equal(await files.count(), 1)
  assert.equal(await files.first().getAttribute('aria-label'), spec)
  assert.equal((await opens()).length, 1)
  await input.fill('missing')
  await dialog.getByText('No matches').waitFor()
  await input.fill('test')
  assert.equal((await scans()).length, 2)
  await key('Enter')
  await page.getByLabel('/project/' + spec, { exact: true }).waitFor()
  assert.ok(await focused(editor))
  await find()
  await dialog.getByRole('option', { name: source }).waitFor()
  await key('Enter')
  await page.getByLabel('/project/' + source, { exact: true }).waitFor()
  assert.deepEqual((await opens()).map(([, args]) => args.relativePath), [source, spec, source])
  assert.deepEqual(errors, [])
})

test('cancellation and failed suggestions preserve the query, dirty edits and note draft', async t => {
  const { page, editor, key, quick, find, input, files, opens, click, dialog, status, errors } = await project(t)
  await quick(source)
  await page.keyboard.insertText('export ')
  await key('F9')
  await page.getByRole('button', { name: /^New · L/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this draft')
  await find()
  await input.fill('price')
  await files.first().waitFor()
  await key('Enter')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal((await opens()).length, 1)
  assert.ok(await focused(input))
  assert.equal(await input.inputValue(), 'price')
  await page.evaluate(() => { window.failure = 'File no longer available' })
  await key('Enter')
  await click('Discard and open…')
  await dialog.getByRole('alert').filter({ hasText: 'File no longer available' }).waitFor()
  await key('Escape')
  assert.ok(await focused(draft))
  assert.equal(await draft.inputValue(), 'Keep this draft')
  assert.match(await editor.innerText(), /^export function price/)
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('unavailable scopes, empty suggestions and a delayed Python listing leave the active file alone', async t => {
  const { page, key, editor, quick, find, files, opens, dialog, scans, errors } = await project(t)
  await find(false)
  await quick('lib.rs')
  await find(false)
  await quick('calc.pyi')
  await find(false)
  await key('Control+o')
  await page.getByLabel('/tmp/example.ts', { exact: true }).waitFor()
  await find(false)
  assert.equal((await scans()).length, 2)
  await quick('lib/start.js')
  await find()
  await dialog.getByText('No related filenames found').waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  await quick('test_calc.py')
  await page.evaluate(() => { window.holdListing = true })
  await find()
  await page.waitForFunction(() => !!window.releaseListing)
  await key('Escape')
  await page.evaluate(() => { window.holdListing = false })
  await find()
  await files.first().waitFor()
  await page.evaluate(() => window.releaseListing({ files: [], truncated: true }))
  await key('Enter')
  await page.getByLabel('/project/calc.py', { exact: true }).waitFor()
  assert.deepEqual((await opens()).map(([, args]) => args.relativePath), ['lib.rs', 'calc.pyi', 'lib/start.js', 'test_calc.py', 'calc.py'])
  assert.deepEqual(errors, [])
})
