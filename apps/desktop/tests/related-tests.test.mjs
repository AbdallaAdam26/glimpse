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
  await find()
  await dialog.getByText('No related filenames found').waitFor()
  await key('Escape')
  await quick('calc.pyi')
  await find(false)
  await key('Control+o')
  await page.getByLabel('/tmp/example.ts', { exact: true }).waitFor()
  await find(false)
  assert.equal((await scans()).length, 3)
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

test('Rust links nested module tests and integration mirrors only within the same crate prefix', async t => {
  const { page, key, quick, find, files, calls, input, editor, errors } = await project(t, 360)
  const module = 'crates/one/src/auth/session/mod.rs'
  const local = 'crates/one/src/auth/session/tests.rs'
  const mirror = 'crates/one/tests/auth/session.rs'
  await page.evaluate(paths => {
    window.files = Object.fromEntries(paths.map(path => [path, 'fn check() {}']))
  }, [module, mirror, local, 'crates/two/tests/auth/session.rs', 'crates/two/src/auth/session/mod.rs',
    'crates/one/tests/session.rs', 'crates/one/src/session.rs', 'tests/auth/session.rs', 'crates/one/Cargo.toml'])
  await quick(module)
  const listing = ['workspace_files', { id: 'project' }]
  async function choose(expected, index = 0) {
    const before = (await calls()).length
    await find()
    await files.first().waitFor()
    assert.ok(await focused(input))
    assert.deepEqual(await files.evaluateAll(rows => rows.map(row => row.ariaLabel)), expected)
    assert.deepEqual((await calls()).slice(before), [listing])
    if (index) await key('ArrowDown')
    await key('Enter')
    const relativePath = expected[index]
    await page.getByLabel('/project/' + relativePath, { exact: true }).waitFor()
    assert.ok(await focused(editor))
    assert.deepEqual((await calls()).slice(before), [listing, ['open_workspace_file', { id: 'project', relativePath }]])
  }
  await choose([local, mirror])
  await choose([module])
  await choose([local, mirror], 1)
  await choose([module])
  assert.deepEqual(errors, [])
})
