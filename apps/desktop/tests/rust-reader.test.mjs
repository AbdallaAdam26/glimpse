import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'
import { setup } from './pinFixture.mjs'

const path = '/tmp/lib.rs'
const rust = [
  'pub struct Meter {',
  '    count: u32,',
  '}',
  '',
  'impl Meter {',
  '    pub fn read(&self) -> u32 {',
  '        self.count',
  '    }',
  '}',
  '',
  'pub fn adjust(input: u32) -> u32 {',
  '    let mut value = input;',
  '    value += 2;',
  '    value *= 3;',
  '    value -= 1;',
  '    value /= 2;',
  '    value + 1',
  '}',
].join('\n')

test('Rust current-file symbols and sidebar jumps work without Context or workspace requests', async t => {
  const { page, key, click, editor, active, command, picker, calls, errors } = await openReader(t, path, rust)
  await page.getByRole('group', { name: 'Reading level' }).waitFor()
  assert.equal(await page.locator('.block-summary').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Context' }).count(), 0)
  await key('F8')
  assert.equal(await page.getByRole('complementary', { name: 'Context' }).count(), 0)
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('Toggle block context')
  await palette.getByText('No matches').waitFor()
  await key('Escape')
  await click('Outline')
  const sidebar = page.getByRole('navigation', { name: 'Outline' })
  await sidebar.getByText('read', { exact: true }).waitFor()
  await sidebar.getByText('adjust', { exact: true }).click()
  assert.match(await active.innerText(), /fn adjust/)
  await command('Go to Symbol')
  await picker.getByRole('combobox').fill('read')
  const method = picker.getByRole('option').first()
  assert.match(await method.innerText(), /read.*L6/s)
  await key('Enter')
  assert.match(await active.innerText(), /fn read/)
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /fn adjust/)
  await key('Alt+ArrowRight')
  assert.match(await active.innerText(), /fn read/)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust reading levels and folds keep syntax, unsaved declarations, undo and exact CRLF saves', async t => {
  const original = rust.replaceAll('\n', '\r\n')
  const { page, click, key, editor, picker, active, status, calls, errors } = await openReader(t, path, original)
  const mounted = await editor.elementHandle()
  const keyword = editor.getByText('fn', { exact: true }).first()
  assert.ok(await keyword.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el.closest('.cm-content')).color))
  await key('F6')
  await key('1')
  await page.getByRole('group', { name: 'Symbols and line ranges' }).getByText('adjust').waitFor()
  await key('2')
  await page.locator('[data-reading-level="2"] .glimpse-fold').first().waitFor()
  assert.doesNotMatch(await editor.innerText(), /value \+= 2/)
  await key('3')
  await page.locator('[data-reading-level="3"] .glimpse-fold').first().waitFor()
  await key('4')
  await key('Escape')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), rust.split('\n'))
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(rust.replace('adjust', 'scale'))
  await status('Unsaved')
  await key('Control+Shift+p')
  await picker.getByRole('combobox').fill('scale')
  await picker.getByRole('option').getByText('scale').waitFor()
  await key('Enter')
  assert.match(await active.innerText(), /fn scale/)
  assert.ok(await mounted.evaluate(el => document.activeElement === el))
  assert.deepEqual(await calls(), [['open_file', {}]])
  await key('Control+s')
  await status('Saved')
  assert.deepEqual((await calls()).at(-1), ['save_file', { path, original, text: original.replace('adjust', 'scale') }])
  await click('Undo')
  await status('Unsaved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), rust.split('\n'))
  assert.deepEqual(errors, [])
})

test('Rust remains navigable in read-only mode', async t => {
  const { page, key, editor, active, command, picker, calls, errors } = await openReader(t, path, rust, true)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await key('Meta+Shift+p')
  await picker.getByRole('combobox').fill('adjust')
  await picker.getByRole('option').first().waitFor()
  await key('Enter')
  assert.match(await active.innerText(), /fn adjust/)
  await command('Previous block')
  assert.match(await active.innerText(), /fn read/)
  await command('Next block')
  assert.match(await active.innerText(), /fn adjust/)
  await command('Fold all')
  await editor.locator('.glimpse-fold').first().waitFor()
  await command('Source')
  await editor.focus()
  await page.keyboard.type('oops')
  await key('Meta+s')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), rust.split('\n'))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Quick Open routes a Rust workspace file to the same local reader', async t => {
  const { page, quick, key, editor, calls, errors } = await setup(t)
  await page.evaluate(text => { window.files = { 'src/lib.rs': text } }, rust)
  await quick('src/lib.rs')
  await key('Control+Shift+p')
  await page.getByRole('combobox', { name: 'Search symbols in this file' }).fill('adjust')
  await page.getByRole('option').getByText('adjust').waitFor()
  await key('Enter')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /fn adjust/)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_workspace', 'workspace_files', 'open_workspace_file'])
  assert.deepEqual(errors, [])
})
