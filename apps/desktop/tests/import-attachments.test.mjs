import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, focused } from './attachmentFixture.mjs'

const block = 'function start() { return work() }'
const source = "import { helper as work } from './lib'\n" + block
const excerpt = 'export function helper() {\r\n  return "🌙"\r}'
const file = { relativePath: 'src/lib.ts', text: 'const before = 0\n' + excerpt + '\nconst after = 1' }
const command = 'read_import_attachment'
const args = { id: 'root', path: '/project/src/app.ts', specifier: './lib' }

async function open(t, options, disk = file) {
  const app = await setup(t, { file: 'src/app.ts', source, symbol: 'start', ...options })
  const { page, preview, calls } = app
  const setFile = value => page.evaluate(value => { window.importFile = value }, value)
  await setFile(disk)
  const trigger = preview.getByRole('button', { name: /Attach imported definition/ })
  const select = preview.getByRole('combobox', { name: 'Imported definition' })
  const include = preview.getByRole('button', { name: 'Include definition' })
  const remove = preview.getByRole('button', { name: 'Remove excerpt' })
  const imports = async () => (await calls()).filter(([cmd]) => cmd === command)
  return { ...app, trigger, select, includeImport: include, remove, imports, setFile }
}

test('only explicit keyboard selection attaches exact whole lines and allows another file at narrow width', async t => {
  const { page, key, trigger, select, includeImport, remove, preview, source, attach, include, copy, copies, imports, reads, errors } =
    await open(t, { width: 360 })
  await trigger.press('Enter')
  assert.ok(await focused(select))
  assert.match(await select.innerText(), /work \(helper\) · .\/lib/)
  await key('Escape')
  assert.ok(await focused(trigger))
  await trigger.press('Space')
  await key('Tab')
  assert.ok(await focused(includeImport))
  assert.deepEqual(await imports(), [])
  await key('Enter')
  await remove.waitFor()
  assert.ok(await focused(remove))
  assert.ok(await attach.isEnabled())
  assert.ok(await trigger.isEnabled())
  await preview.getByText(file.relativePath).waitFor()
  await preview.getByText('L2–4 · ' + Buffer.byteLength(excerpt) + ' bytes').waitFor()
  const combined = block + '\n\n' + excerpt
  assert.equal(await source.textContent(), combined)
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await imports(), [[command, args]])
  assert.deepEqual(await page.evaluate(() => window.attempts), [])
  await copy.click()
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [combined])
  assert.deepEqual(await imports(), Array(2).fill([command, args]))
  assert.deepEqual(await reads(), [])
  await remove.click()
  assert.ok(await focused(trigger))
  await include()
  await remove.waitFor()
  const manual = await source.textContent()
  await trigger.press('Enter')
  await includeImport.press('Enter')
  await preview.getByText('Workspace excerpts · 2 of 4 files').waitFor()
  assert.equal(await source.textContent(), manual + '\n\n' + excerpt)
  assert.equal((await reads()).length, 1)
  assert.deepEqual(errors, [])
})

for (const [path, text, specifier, relativePath, body] of [
  ['pkg/app.py', 'from .lib import helper as work\ndef start():\n    return work()', '.lib', 'pkg/lib.py', 'def helper():\n    return 7'],
  ['src/main.rs', 'mod helper;\nuse self::helper::run;\nfn start() { run(); }', 'self::helper', 'src/helper.rs', 'pub fn run() {}'],
]) {
  test(path + ' enforces sibling paths and blocks copy if the module moves or changes outside the definition', async t => {
    const disk = { relativePath, text: body + '\n' }
    const { trigger, includeImport, remove, preview, source, copy, imports, copies, setFile, page, errors } =
      await open(t, { file: path, source: text }, { ...disk, relativePath: 'other/' + relativePath })
    await trigger.click()
    await includeImport.click()
    await preview.getByRole('alert').waitFor()
    await setFile(disk)
    await includeImport.click()
    await remove.waitFor()
    assert.ok((await source.textContent()).endsWith('\n\n' + body))
    for (const changed of [{ ...disk, relativePath: 'other/' + relativePath }, { ...disk, text: body + '\n\n' }]) {
      await setFile(changed)
      await copy.click()
      await preview.getByText(/Nothing copied/).waitFor()
    }
    assert.deepEqual(await imports(), Array(4).fill([command, { ...args, path: '/project/' + path, specifier }]))
    assert.deepEqual(await copies(), [])
    assert.equal(await page.evaluate(() => window.rejections), 2)
    assert.deepEqual(errors, [])
  })
}

test('unverified paths, adjacent statements, ambiguous declarations and oversized modules leave selection intact', async t => {
  const { trigger, includeImport, preview, source, imports, setFile, copies, page, errors } = await open(t)
  const declaration = 'export function helper() {}'
  const cases = [
    { ...file, relativePath: 'src/app.ts' },
    { ...file, relativePath: 'src/other.ts' },
    { ...file, relativePath: '../lib.ts' },
    { ...file, text: declaration + ' const secret = 1' },
    { ...file, text: declaration + '\n' + declaration },
    { ...file, text: declaration + '\n//' + '🌙'.repeat(32768) },
  ]
  for (const response of cases) {
    await trigger.click()
    await setFile(response)
    await includeImport.click()
    await preview.getByRole('alert').waitFor()
    assert.equal(await source.textContent(), block)
    await preview.getByRole('button', { name: 'Cancel' }).click()
  }
  assert.equal((await imports()).length, cases.length)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(await page.evaluate(() => window.attempts), [])
  assert.deepEqual(errors, [])
})

test('selecting a second import stays local until Include and preserves the full over-budget preview', async t => {
  const text = "import { other } from './other'\nimport { helper as work } from '../lib'\nfunction start() { other(); return work() }"
  const body = 'export function helper() { return "' + 'é'.repeat(4100) + '" }'
  const { trigger, select, includeImport, remove, preview, source, imports, copy, copies, page, errors } =
    await open(t, { source: text }, { relativePath: 'lib/index.ts', text: body })
  await trigger.click()
  await select.selectOption({ label: 'work (helper) · ../lib' })
  assert.deepEqual(await imports(), [])
  await includeImport.click()
  await remove.waitFor()
  assert.deepEqual(await imports(), [[command, { ...args, specifier: '../lib' }]])
  await preview.getByLabel('Copy limit').selectOption('8')
  assert.ok(await copy.isDisabled())
  assert.equal(await source.textContent(), text.split('\n')[2] + '\n\n' + body)
  await preview.getByLabel('Copy limit').selectOption('32')
  await page.evaluate(() => { window.excluded = true })
  await copy.click()
  await preview.getByText(/Nothing copied/).waitFor()
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('Escape cancels a pending attachment and edits invalidate pending reads and clipboard payloads', async t => {
  const { trigger, includeImport, remove, preview, source, key, editor, copy, copies, page, status, errors } = await open(t)
  async function delay(button) {
    await page.evaluate(() => { window.delayRead = true })
    await button.press('Enter')
    await page.waitForFunction(() => !!window.resume)
  }
  async function resume() {
    await page.evaluate(() => {
      window.delayRead = false
      window.resume()
      delete window.resume
    })
  }
  await trigger.click()
  await delay(includeImport)
  await key('Escape')
  assert.ok(await focused(trigger))
  await resume()
  await trigger.click()
  await includeImport.click()
  await remove.waitFor()
  await delay(copy)
  await remove.click()
  await resume()
  await page.waitForFunction(() => window.rejections === 1)
  assert.equal(await source.textContent(), block)
  await trigger.click()
  await delay(includeImport)
  await editor.focus()
  await key('Home')
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await preview.waitFor({ state: 'hidden' })
  await resume()
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('a direct open offers no attachment actions and issues no import reads', async t => {
  const { trigger, attach, imports, copies, errors } = await open(t, { direct: true })
  assert.equal(await trigger.count(), 0)
  assert.equal(await attach.count(), 0)
  assert.deepEqual(await imports(), [])
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})
