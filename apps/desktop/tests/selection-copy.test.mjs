import assert from 'node:assert/strict'
import test from 'node:test'
import { assertCleanReadOnly } from './assertCleanReadOnly.mjs'
import { openReader } from './readerFixture.mjs'

const visible = 'Copy visible selection'
const exact = 'Copy exact selection including folds'

async function setup(t, source, path = '/tmp/file.ts', locked = false) {
  const app = await openReader(t, path, source, locked)
  const { page } = app
  await page.evaluate(() => {
    window.writes = []
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) {
        window.writes.push(text)
        if (window.deny) throw new DOMException('Denied', 'NotAllowedError')
      },
    } })
  })
  return { ...app, writes: () => page.evaluate(() => window.writes) }
}

test('visible copy separates folded fragments while exact copy preserves hidden edits and mixed endings', async t => {
  const source = 'function total() {\r\n  const fee = 2\r  return fee\n}'
  const { page, editor, key, command, writes, calls, status, errors } = await setup(t, source)
  await key('ArrowDown')
  await key('End')
  await page.keyboard.insertText('0')
  await status('Unsaved')
  await command('Summary')
  await key('Escape')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await key('ControlOrMeta+a')
  const folded = await editor.innerText()
  assert.doesNotMatch(folded, /fee/)
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('clipboard')
  await palette.getByText(exact, { exact: true }).waitFor()
  assert.ok(await palette.evaluate(node => node.scrollWidth <= node.clientWidth))
  await key('Escape')
  assert.deepEqual(await writes(), [])
  await command(visible)
  assert.match(await page.locator('.glimpse-copy-status').innerText(), /Copied visible selection · Lines 1–4 · 1 fold omitted/)
  const [excerpt] = await writes()
  assert.match(excerpt, /^function total\(\) \{(?:\r\n?|\n)\}$/)
  await command(exact)
  assert.match(await page.locator('.glimpse-copy-status').innerText(), /Copied exact selection · Lines 1–4 · 0 folds omitted/)
  assert.deepEqual(await writes(), [excerpt, source.replace('2', '20')])
  assert.equal(await editor.innerText(), folded)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await status('Unsaved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('read-only plain text copies just the selection and ordinary copy stays independent', async t => {
  const { page, click, editor, key, command, writes, errors } = await setup(t, 'first\nsecond\nthird', '/tmp/notes.txt', true)
  await key('ArrowDown')
  await key('Home')
  await key('Shift+End')
  const ordinary = await editor.evaluate(el => {
    const clipboardData = new DataTransfer()
    el.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }))
    return clipboardData.getData('text/plain')
  })
  assert.equal(ordinary, 'second')
  assert.deepEqual(await writes(), [])
  await click('Commands')
  await page.getByRole('option', { name: /Copy exact selection including folds/ }).click()
  await command(visible)
  assert.deepEqual(await writes(), ['second', 'second'])
  await assertCleanReadOnly(editor, 'first\nsecond\nthird')
  assert.deepEqual(errors, [])
})

test('empty and multiple selections give feedback without attempting a write', async t => {
  const { page, command, writes, errors } = await setup(t, 'item + item')
  await command(visible)
  await page.getByRole('status').filter({ hasText: 'Select text to copy' }).waitFor()
  await command('Select next occurrence')
  await command('Select next occurrence')
  await command(exact)
  await page.getByRole('status').filter({ hasText: 'Select a single range' }).waitFor()
  assert.deepEqual(await writes(), [])
  assert.deepEqual(errors, [])
})

test('clipboard denial leaves selection available for an explicit retry', async t => {
  const { page, key, command, writes, errors } = await setup(t, 'const item = 1')
  await key('ControlOrMeta+a')
  await page.evaluate(() => { window.deny = true })
  await command(exact)
  await page.getByRole('status').filter({ hasText: 'Clipboard write failed' }).waitFor()
  assert.deepEqual(await writes(), ['const item = 1'])
  await page.evaluate(() => { window.deny = false })
  await command(visible)
  assert.deepEqual(await writes(), ['const item = 1', 'const item = 1'])
  assert.deepEqual(errors, [])
})
