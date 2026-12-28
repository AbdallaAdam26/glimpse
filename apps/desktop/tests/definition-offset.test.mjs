import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = [
  '// 🌙',
  'const first = () => 1, helper = () => 2;',
  'function read() {',
  '  return helper()',
  '}',
].join('\r\n')

async function caretPrefix(page) {
  return page.evaluate(() => {
    const selection = getSelection()
    const line = document.querySelector('.cm-content .cm-activeLine')
    if (!selection.isCollapsed || !line.contains(selection.anchorNode)) return null
    const prefix = document.createRange()
    prefix.selectNodeContents(line)
    prefix.setEnd(selection.anchorNode, selection.anchorOffset)
    return prefix.toString()
  })
}

test('Context Definition follows the second declarator on a shared line and Back returns to the call', async t => {
  const { page, editor, key, click, status, calls, errors } = await launch(t, source, 1100)
  const panel = page.locator('#context')
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await panel.getByRole('button', { name: 'Go to definition of helper at line 2' }).press('Enter')
  await panel.getByRole('button', { name: 'Show helper at line 2' }).waitFor()
  await panel.getByText('Returns 2.', { exact: true }).waitFor()
  assert.equal(await caretPrefix(page), 'const first = () => 1, ')
  await click('Back')
  await panel.getByRole('button', { name: 'Show read at line 3' }).waitFor()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /return helper/)
  assert.equal(await caretPrefix(page), '')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Relationships uses the live offset after unsaved UTF-16 edits and keeps ordinary line jumps', async t => {
  const { page, editor, key, click, status, errors } = await launch(t, source, 960)
  await key('ArrowDown')
  await key('Home')
  await page.keyboard.insertText('/* 🌊 */ ')
  await status('Unsaved')
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await click('Diagram')
  await click('call helper')
  await click('Go to definition at line 2 from line 4')
  assert.equal(await caretPrefix(page), '/* 🌊 */ const first = () => 1, ')
  await click('Evidence')
  await page.getByRole('button', { name: 'Show helper at line 2' }).waitFor()
  await click('Back')
  await click('Show read at line 3')
  assert.equal(await caretPrefix(page), '')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function read/)
  await status('Unsaved')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})
