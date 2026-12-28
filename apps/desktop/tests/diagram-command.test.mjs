import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'Open block diagram'
const focused = locator => locator.evaluate(node => node === document.activeElement)

async function search({ key, page }) {
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.getByRole('combobox').fill('diagram')
  return palette
}

test('a keyboard diagram opens with summaries off, preserves folds and returns to the same caret', async t => {
  const text = 'function read() {\n  audit()\n  return lookup()\n}'
  const app = await launch(t, text, 360, { defaultLevel: 2, fontSize: 14, blockSummaries: false })
  const { editor, key, page, calls, errors } = app
  const panel = page.getByRole('complementary', { name: 'Context' })
  const fold = editor.locator('.glimpse-fold').first()
  await fold.waitFor()
  await key('ArrowRight')
  const palette = await search(app)
  await palette.getByRole('option', { selected: true }).getByText(title).waitFor()
  assert.equal(await panel.count(), 0)
  await key('Enter')
  await panel.getByRole('region', { name: 'Direct relationships for read' }).waitFor()
  assert.ok(await panel.evaluate(el => el.contains(document.activeElement)))
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  assert.ok(await fold.isVisible())
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'u')
  await key('F8')
  await panel.getByRole('list', { name: 'Source evidence' }).waitFor()
  await search(app)
  await palette.getByText(title).waitFor()
  await key('Enter')
  await panel.getByRole('button', { name: 'call audit' }).waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a read-only guard with no calls opens Flow directly', async t => {
  const text = 'function size(value) {\n  if (!value) return 0\n  return 1\n}'
  const { command, page, key, editor, errors } = await openReader(t, '/project/read.js', text, true)
  await command(title)
  await page.getByRole('region', { name: 'Branch flow for size' }).waitFor()
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.deepEqual(errors, [])
})

test('the command disappears after the last call is removed and outside a block', async t => {
  const app = await openReader(t, '/project/read.ts', 'function read() { audit() }\nconst outside = 1')
  const { editor, page, key, status, errors } = app
  const palette = await search(app)
  await palette.getByText(title).waitFor()
  await key('Escape')
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function read() { return 1 }\nconst outside = 1')
  await status('Unsaved')
  for (const name of ['read', 'outside']) {
    await editor.getByText(name, { exact: true }).click()
    await search(app)
    await palette.getByText('No matches').waitFor()
    await key('Escape')
    assert.ok(await focused(editor))
  }
  await status('Unsaved')
  assert.deepEqual(errors, [])
})
