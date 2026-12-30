import assert from 'node:assert/strict'
import test from 'node:test'
import { symbolWorkspace } from './workspaceSymbolFixture.mjs'

const python = { relativePath: 'app/types.pyi', text: 'class Store:\r\n    def readItem(self): ...' }
const prefix = '\t/* 🌙 */ export function '
const ts = { relativePath: 'src/service.ts', text: '// read\r' + prefix + 'readValue() { return 1 }' }
const files = [python, ts, { relativePath: 'usage.js', text: 'readItem(); // readValue' }]

const setup = (t, width) => symbolWorkspace(t, files, width)

test('palette searches only on submit, filters references and opens the complete UTF-16 declaration by keyboard', async t => {
  const { page, key, input, dialog, options, calls, editor, errors } = await setup(t, 360)
  await key('Control+k')
  await page.getByRole('combobox').fill('Find Workspace Symbols')
  await key('Enter')
  await input.fill('ead')
  assert.deepEqual(await calls(), [['open_workspace', {}]])
  assert.match(await dialog.innerText(), /On disk.*Case-sensitive/)
  assert.equal(await dialog.getByLabel('Ignore case').isChecked(), false)
  assert.equal(await dialog.getByLabel('Whole word').count(), 0)
  assert.equal(await dialog.getByLabel('Path contains').inputValue(), '')
  assert.equal(await dialog.getByLabel('Kind').inputValue(), 'all')
  await key('Enter')
  await dialog.getByText('2 symbols').waitFor()
  assert.equal(await options.count(), 2)
  assert.match(await options.first().innerText(), /readItem.*method.*app\/types.pyi/s)
  assert.equal(await options.last().locator('mark').innerText(), 'ead')
  assert.match(await options.last().innerText(), new RegExp('function.*src/service.ts.*L2 · Col ' + (prefix.length + 1), 's'))
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('ArrowDown')
  assert.equal(await input.getAttribute('aria-activedescendant'), 'match-1')
  await key('Enter')
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'readValue')
  assert.deepEqual(await calls(), [
    ['open_workspace', {}], ['workspace_symbol_candidates', { id: 'root', query: 'ead' }],
    ['open_workspace_file', { id: 'root', relativePath: ts.relativePath }],
  ])
  assert.deepEqual(errors, [])
})

test('partial scans, incomplete parses and the combined result limit are disclosed', async t => {
  const { page, key, input, dialog, options, search, errors } = await setup(t, 360)
  await page.evaluate(() => {
    window.symbols.files.push({ relativePath: 'broken.ts', text: 'function read() {} function unfinished(' })
    window.symbols.skipped = 2
    window.symbols.truncated = true
  })
  await search()
  await dialog.getByText(/2 symbols · Partial results · 2 entries skipped · 1 file could not be parsed/).waitFor()
  await page.evaluate(() => {
    window.symbols = { skipped: 0, truncated: false, files: ['a', 'b'].map(letter => ({
      relativePath: letter + '.js',
      text: Array.from({ length: 51 }, (_, i) => 'function read' + letter + i + '() {}').join('\n'),
    })) }
  })
  await dialog.getByRole('button', { name: 'Search', exact: true }).click()
  await dialog.getByText(/100 symbols · Partial results · 100-result limit/).waitFor()
  assert.equal(await options.count(), 100)
  await key('ArrowUp')
  assert.equal(await input.getAttribute('aria-activedescendant'), 'match-99')
  assert.equal(await options.last().locator('code').innerText(), 'readb48')
  await input.fill('Read')
  await key('Enter')
  await dialog.getByText('No matches').waitFor()
  assert.equal(await options.count(), 0)
  assert.deepEqual(errors, [])
})

test('invalid queries, edited requests, dismissal and scan failures cannot surface stale symbols', async t => {
  const { page, key, input, dialog, options, scans, errors } = await setup(t)
  await key('Meta+t')
  await input.fill('🌙'.repeat(33))
  await key('Enter')
  await dialog.getByText(/128 UTF-8 bytes/).waitFor()
  assert.deepEqual(await scans(), [])
  for (const close of [false, true]) {
    await page.evaluate(() => { window.delay = true; window.finishSymbols = undefined })
    await input.fill('read')
    await key('Enter')
    await page.waitForFunction(() => !!window.finishSymbols)
    if (close) {
      await key('Escape')
      await key('Control+t')
    }
    await input.fill('other')
    await page.evaluate(() => { window.delay = false; window.finishSymbols(window.symbols) })
    await key('Enter')
    await dialog.getByText('No matches').waitFor()
    assert.equal(await options.count(), 0)
  }
  await page.evaluate(() => { window.fail = true })
  await input.fill('read')
  await key('Enter')
  await dialog.getByText(/Workspace unavailable/).waitFor()
  assert.equal(await options.count(), 0)
  assert.deepEqual(errors, [])
})

test('same-file stale symbols keep edits and notes, and guarded switches preserve both on cancel or exclusion', async t => {
  const { page, key, editor, dialog, options, search, click, calls, status, errors } = await setup(t)
  await search()
  await options.first().click()
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'readItem')
  await page.keyboard.insertText('readOther')
  await status('Unsaved')
  await key('F9')
  await page.getByRole('button', { name: /New · L2/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('keep this')
  await search()
  await key('Enter')
  await page.getByText(/no longer matches/).waitFor()
  assert.equal((await calls()).filter(([cmd]) => cmd === 'open_workspace_file').length, 1)
  await search()
  await options.last().click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  await page.evaluate(() => { window.blocked = true })
  await key('Enter')
  await click('Discard and open…')
  await dialog.getByText(/File excluded/).waitFor()
  await key('Escape')
  assert.match(await editor.innerText(), /readOther/)
  assert.equal(await draft.inputValue(), 'keep this')
  assert.deepEqual(errors, [])
})

test('keyboard selection stays in view when a symbol list shrinks', async t => {
  const text = Array.from({ length: 24 }, (_, i) => 'function readEntry' + i + '() {}').join('\n')
  const { page, search, key, dialog } = await symbolWorkspace(t, [{ relativePath: 'src/main.ts', text }], 1080)
  await search()
  await key('PageDown')
  await page.setViewportSize({ width: 320, height: 480 })
  await page.waitForFunction(() => {
    const row = document.querySelector('#file-matches [aria-selected=true]')
    const bounds = row.parentElement.getBoundingClientRect()
    const selected = row.getBoundingClientRect()
    return selected.top >= bounds.top && selected.bottom <= bounds.bottom
  })
  assert.match(await dialog.locator('[aria-selected=true]').innerText(), /readEntry10/)
})
