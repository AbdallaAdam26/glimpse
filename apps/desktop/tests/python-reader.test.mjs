import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { openReader as open } from './readerFixture.mjs'

const python = [
  'class Reader:',
  '    def load(self, path):',
  '        return path',
  '',
  'def normalize(text):',
  '    value = text.strip()',
  '    value = value.lower()',
  '    value = value.strip()',
  '    value = value.title()',
  '    value = value.strip()',
  '    return value',
].join('\n')

const stub = 'class Service:\n    def start(self) -> None: ...\n    def stop(self) -> None: ...'

test('Python outline and symbol search preserve final method scope, focus and location history', async t => {
  const { page, key, click, picker, command, active, editor, calls, errors } = await open(t, '/tmp/reader.py', python)
  await click('Outline')
  const sidebar = page.getByRole('navigation', { name: 'Outline' })
  await sidebar.getByText('load').waitFor()
  assert.deepEqual(await sidebar.locator('.symbol span').allTextContents(), ['Reader', 'load', 'normalize'])
  assert.equal(await sidebar.getByText('load').evaluate(node => getComputedStyle(node).marginLeft), '12px')
  await sidebar.getByText('normalize').click()
  assert.match(await active.innerText(), /def normalize/)
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  await command('Go to Symbol')
  await picker.getByRole('combobox').fill('Reader.load')
  assert.match(await picker.getByRole('option').first().innerText(), /load\s+method · Reader\s+L2/)
  await key('Enter')
  assert.match(await active.innerText(), /def load/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /def normalize/)
  await key('Alt+ArrowRight')
  assert.match(await active.innerText(), /def load/)
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: 'Show load at line 2' }).waitFor()
  assert.doesNotMatch(await panel.innerText(), /Peek|Find workspace callers|JavaScript|TypeScript/)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360)
  await click('Close context')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Python syntax, reading levels, folds and edited declarations use the same live buffer', async t => {
  const path = '/tmp/reader.py'
  const { page, click, key, editor, picker, status, calls, errors } = await open(t, path, python)
  const original = await editor.elementHandle()
  const keyword = editor.getByText('def', { exact: true }).first()
  assert.ok(await keyword.evaluate(el =>
    getComputedStyle(el).color !== getComputedStyle(el.closest('.cm-content')).color))
  await click('Symbol outline')
  await page.getByRole('group', { name: 'Symbols and line ranges' }).getByText('normalize').waitFor()
  await key('2')
  await page.locator('.glimpse-fold').first().waitFor()
  assert.doesNotMatch(await editor.innerText(), /return value/)
  await key('3')
  await page.locator('[data-reading-level="3"] .glimpse-fold').first().waitFor()
  await key('4')
  await key('Escape')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), python.split('\n'))
  const edited = python.replace('normalize', 'clean')
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(edited)
  await status('Unsaved')
  await key('Control+Shift+p')
  await picker.getByRole('combobox').fill('clean')
  await picker.getByRole('option').getByText('clean').waitFor()
  await key('Enter')
  assert.ok(await original.evaluate(node => node === document.activeElement))
  await key('Control+s')
  await status('Saved')
  assert.deepEqual((await calls()).at(-1), ['save_file', { path, original: python, text: edited }])
  await click('Undo')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), python.split('\n'))
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('Python stubs keep structural navigation available in read-only mode', async t => {
  const { page, key, command, picker, editor, active, calls, errors } = await open(t, '/tmp/service.pyi', stub, true)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await key('Meta+Shift+p')
  await picker.getByRole('combobox').fill('Service.stop')
  assert.match(await picker.getByRole('option').first().innerText(), /method · Service\s+L3/)
  await key('Enter')
  assert.match(await active.innerText(), /def stop/)
  await command('Previous block')
  assert.match(await active.innerText(), /def start/)
  await command('Next block')
  assert.match(await active.innerText(), /def stop/)
  await page.keyboard.type('oops')
  await key('Meta+s')
  await assertCleanReadOnly(editor, stub)
  assert.equal(await editor.innerText(), stub)
  await command('Fold all')
  await page.locator('.glimpse-fold').first().waitFor()
  await command('Source')
  assert.equal(await editor.innerText(), stub)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
