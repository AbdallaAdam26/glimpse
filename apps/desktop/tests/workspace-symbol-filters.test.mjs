import assert from 'node:assert/strict'
import test from 'node:test'
import { symbolWorkspace } from './workspaceSymbolFixture.mjs'

const file = {
  relativePath: 'src/read.ts',
  text: 'class readStore { readItem() {} }\nfunction readValue() {}\nconst readLimit = 3',
}
const args = { id: 'root', query: 'read' }

async function open(t, files = [file]) {
  const app = await symbolWorkspace(t, files, 320)
  const { dialog, key, input } = app
  await key('Control+t')
  await input.fill(args.query)
  const kind = dialog.getByRole('combobox', { name: 'Kind' })
  const path = dialog.getByRole('textbox', { name: 'Path contains' })
  return { ...app, kind, path }
}

test('keyboard filters exclude wrong paths before parsing and open the selected callable', async t => {
  const { key, page, dialog, input, options, kind, path, scans, editor, errors } = await open(t, [
    { relativePath: 'SRC/broken.ts', text: 'function read(' },
    { relativePath: 'other/read.ts', text: 'function readOther() {}' }, file,
  ])
  await key('Tab')
  await key('Tab')
  assert.ok(await kind.evaluate(el => document.activeElement === el))
  await key('c')
  assert.equal(await kind.inputValue(), 'callable')
  await key('Tab')
  assert.ok(await path.evaluate(el => document.activeElement === el))
  await page.keyboard.type('src/')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  await dialog.getByText('2 symbols · Partial results', { exact: true }).waitFor()
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await input.evaluate(el => document.activeElement === el))
  assert.deepEqual(await options.locator('code').allTextContents(), ['readItem', 'readValue'])
  assert.deepEqual(await scans(), [['workspace_symbol_candidates', { ...args, pathContains: 'src/' }]])
  await key('ArrowDown')
  await key('Enter')
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'readValue')
  assert.deepEqual(errors, [])
})

test('kind filters precede the declaration cap and retain native partial reports', async t => {
  const functions = Array.from({ length: 105 }, (_, i) => 'function read' + i + '() {}')
  const { page, input, kind, dialog, options, scans, errors } = await open(t, [
    { ...file, text: [...functions, file.text].join('\n') },
  ])
  await kind.selectOption('type')
  await input.press('Enter')
  await dialog.getByText('1 symbol', { exact: true }).waitFor()
  assert.equal(await options.locator('code').innerText(), 'readStore')
  await kind.selectOption('other')
  assert.equal(await options.count(), 0)
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  await page.evaluate(() => { window.symbols.truncated = true; window.symbols.skipped = 1 })
  await input.press('Enter')
  await dialog.getByText('1 symbol · Partial results · 1 entry skipped').waitFor()
  assert.equal(await options.locator('code').innerText(), 'readLimit')
  assert.deepEqual((await scans()).map(([, payload]) => payload), [args, args])
  assert.deepEqual(errors, [])
})

test('path and kind changes invalidate pending scans without submitting and preserve literal spaces', async t => {
  const { page, dialog, key, input, kind, path, options, scans, errors } = await open(t)
  await path.fill('🌙'.repeat(33))
  await input.press('Enter')
  await dialog.getByText(/128 UTF-8 bytes/).waitFor()
  assert.deepEqual(await scans(), [])
  await path.fill(' src/ ')
  for (const change of [() => path.fill('src/'), () => kind.selectOption('type')]) {
    await page.evaluate(() => { window.delay = true; window.finishSymbols = undefined })
    await input.press('Enter')
    await page.waitForFunction(() => !!window.finishSymbols)
    await change()
    await page.evaluate(() => window.finishSymbols({ files: [], truncated: true, skipped: 2 }))
    assert.equal(await options.count(), 0)
    assert.equal(await dialog.getByRole('status').innerText(), '')
  }
  assert.deepEqual((await scans()).map(([, payload]) => payload.pathContains), [' src/ ', 'src/'])
  await key('Escape')
  await key('Control+t')
  assert.equal(await path.inputValue(), '')
  assert.equal(await kind.inputValue(), 'all')
  assert.deepEqual(errors, [])
})
