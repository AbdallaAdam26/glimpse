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
  assert.ok(await dialog.getByLabel('Ignore case').evaluate(el => document.activeElement === el))
  await key('Tab')
  assert.ok(await dialog.getByLabel('Exact name').evaluate(el => document.activeElement === el))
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

test('keyboard Ignore case folds literal names only and opens exact Unicode spelling at the UTF-16 column', async t => {
  const prefix = '\t/* 🌙 */ function '
  const { dialog, input, key, page, path, options, scans, editor, errors } = await open(t, [
    { relativePath: 'Src/other.ts', text: 'function $SaveOther() {}' },
    { relativePath: 'src/service.ts', text: 'class $SaveType {}\r\n' + prefix + '$ſaveItem() {}\nfunction save() {}' },
  ])
  const ignore = dialog.getByLabel('Ignore case')
  await input.fill('$SAVE')
  await key('Tab')
  await key('Tab')
  await key('c')
  await key('Tab')
  await key('Space')
  assert.ok(await ignore.isChecked())
  await key('Tab')
  await key('Tab')
  await page.keyboard.type('src/')
  assert.equal(await path.inputValue(), 'src/')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  await dialog.getByText('1 symbol · Partial results', { exact: true }).waitFor()
  assert.equal(await options.locator('mark').innerText(), '$ſave')
  assert.equal(await options.locator('code').innerText(), '$ſaveItem')
  assert.match(await options.innerText(), new RegExp('L2 · Col ' + (prefix.length + 1)))
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await scans(), [['workspace_symbol_candidates', {
    id: 'root', query: '$SAVE', pathContains: 'src/', ignoreCase: true,
  }]])
  await key('Enter')
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), '$ſaveItem')
  assert.deepEqual(errors, [])
})

test('changing case discards delayed and visible results and never relaxes stale target validation', async t => {
  const { dialog, input, options, key, page, editor, status, scans, calls, errors } = await open(t, [
    { relativePath: 'read.ts', text: 'function ReadValue() {}' },
  ])
  const ignore = dialog.getByLabel('Ignore case')
  await page.evaluate(() => { window.delay = true })
  await ignore.check()
  await ignore.press('Enter')
  await page.waitForFunction(() => !!window.finishSymbols)
  await ignore.uncheck()
  await page.evaluate(() => { window.delay = false; window.finishSymbols(window.symbols) })
  assert.equal(await dialog.getByRole('status').innerText(), '')
  assert.equal((await scans()).length, 1)
  await input.press('Enter')
  await dialog.getByText('No matches').waitFor()
  await ignore.check()
  await ignore.press('Enter')
  await options.first().waitFor()
  await ignore.uncheck()
  assert.equal(await options.count(), 0)
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  assert.deepEqual((await scans()).map(([, payload]) => payload), [{ ...args, ignoreCase: true }, args, { ...args, ignoreCase: true }])
  await ignore.check()
  await ignore.press('Enter')
  await options.first().click()
  await editor.waitFor()
  await page.keyboard.insertText('readValue')
  await status('Unsaved')
  await key('Control+t')
  assert.equal(await ignore.isChecked(), false)
  await input.fill(args.query)
  await ignore.check()
  await ignore.press('Enter')
  await options.first().click()
  await page.getByText(/no longer matches/).waitFor()
  assert.equal(await editor.innerText(), 'function readValue() {}')
  assert.equal((await calls()).filter(([cmd]) => cmd === 'open_workspace_file').length, 1)
  assert.deepEqual(errors, [])
})

test('Exact name combines with Unicode Ignore case by keyboard before the 100-symbol limit', async t => {
  const longer = Array.from({ length: 101 }, (_, i) => 'function $SAVE' + i + '() {}')
  const { page, key, input, dialog, editor, options, scans, errors } = await open(t, [
    { ...file, text: [...longer, 'function $ſave() {}', 'function save() {}'].join('\n') },
  ])
  const exact = dialog.getByRole('checkbox', { name: 'Exact name' })
  assert.equal(await exact.isChecked(), false)
  await input.fill('$SAVE')
  await dialog.getByLabel('Ignore case').focus()
  await key('Tab')
  assert.ok(await exact.evaluate(el => el === document.activeElement))
  await key('Space')
  assert.ok(await exact.isChecked())
  assert.equal(await input.getAttribute('aria-describedby'), 'search-scope exact-name-label')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  await dialog.getByText('No matches', { exact: true }).waitFor()
  await dialog.getByLabel('Ignore case').press('Space')
  await key('Enter')
  await dialog.getByText('1 symbol', { exact: true }).waitFor()
  assert.equal(await options.locator('mark').innerText(), '$ſave')
  assert.match(await options.innerText(), /L102 · Col 10/)
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  const query = { id: 'root', query: '$SAVE' }
  assert.deepEqual((await scans()).map(([, payload]) => payload), [query, { ...query, ignoreCase: true }])
  await key('Enter')
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), '$ſave')
  assert.deepEqual(errors, [])
})

test('Exact name clears stale and visible substring matches without starting another scan', async t => {
  const { page, key, dialog, input, options, scans, errors } = await open(t, [
    { ...file, text: 'function reader() {}\nfunction read() {}' },
  ])
  const exact = dialog.getByLabel('Exact name')
  await page.evaluate(() => { window.delay = true })
  await input.press('Enter')
  await page.waitForFunction(() => !!window.finishSymbols)
  await exact.check()
  await page.evaluate(() => { window.delay = false; window.finishSymbols(window.symbols) })
  assert.equal(await dialog.getByRole('status').innerText(), '')
  assert.equal(await options.count(), 0)
  assert.equal((await scans()).length, 1)
  await exact.press('Enter')
  await dialog.getByText('1 symbol', { exact: true }).waitFor()
  assert.equal(await options.locator('code').innerText(), 'read')
  await exact.uncheck()
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  assert.equal(await options.count(), 0)
  await input.press('Enter')
  await dialog.getByText('2 symbols', { exact: true }).waitFor()
  await exact.check()
  assert.equal(await options.count(), 0)
  assert.deepEqual((await scans()).map(([, payload]) => payload), [args, args, args])
  await key('Escape')
  await key('Control+t')
  assert.equal(await exact.isChecked(), false)
  await key('Escape')
  await key('Control+Shift+f')
  const textSearch = page.getByRole('dialog', { name: 'Find in Files' })
  assert.equal(await textSearch.getByLabel('Whole word').isChecked(), false)
  assert.equal(await textSearch.getByLabel('Exact name').count(), 0)
  assert.deepEqual(errors, [])
})
