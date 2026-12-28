import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const source = [
  'def display(value):',
  '    return format_value(value)',
  '',
  'def format_value(value):',
  '    return str(value)',
  '',
  'def custom(format_value, value):',
  '    return format_value(value)',
].join('\n')

async function direct(t, level = 4, width = 960) {
  const app = await start(t, source, width, { defaultLevel: level, fontSize: 14 })
  const { page, key, editor } = app
  await page.evaluate(() => { window.next.path = '/project/display.py' })
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const active = editor.locator('.cm-activeLine')
  const button = name => panel.getByRole('button', { name, exact: true })
  const definition = button('Go to definition of format_value at line 4')
  const caller = button('Caller display at line 2')
  await definition.waitFor()
  return { ...app, panel, button, active, definition, caller }
}

test('F8 follows Python definitions and folded callers by keyboard without opening a workspace', async t => {
  const { editor, active, definition, caller, panel, key, click, status, calls, errors } = await direct(t, 2)
  assert.doesNotMatch(await editor.innerText(), /return format_value/)
  await definition.focus()
  await key('Enter')
  await caller.waitFor()
  assert.match(await active.innerText(), /def format_value/)
  assert.equal(await panel.getByRole('button', { name: /^Caller / }).count(), 1)
  assert.equal(await panel.getByRole('button', { name: 'Find workspace callers' }).count(), 0)
  await caller.focus()
  await key('Space')
  await definition.waitFor()
  assert.match(await active.innerText(), /return format_value/)
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await click('Back')
  await caller.waitFor()
  assert.match(await active.innerText(), /def format_value/)
  await click('Back')
  await definition.waitFor()
  assert.match(await active.innerText(), /return format_value/)
  assert.equal(await panel.getByRole('button', { name: 'Back' }).count(), 0)
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Python relationships keep the call origin and incoming links on narrow screens', async t => {
  const { panel, click, key, active, button, caller, calls, errors } = await direct(t, 4, 360)
  await click('Diagram')
  await button('function display').focus()
  await key('ArrowDown')
  await key('Enter')
  await click('Go to definition at line 4 from line 2')
  await button('function format_value').waitFor()
  assert.match(await active.innerText(), /def format_value/)
  assert.equal(await panel.locator('.callers').count(), 1)
  await click('call str')
  assert.equal(await panel.getByRole('button', { name: /^Go to definition/ }).count(), 0)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await caller.click()
  await button('function display').waitFor()
  assert.match(await active.innerText(), /return format_value/)
  await click('Back')
  await button('function format_value').waitFor()
  assert.match(await active.innerText(), /def format_value/)
  await click('Back')
  await button('function display').waitFor()
  assert.match(await active.innerText(), /return format_value/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Python edits invalidate links and Back, and shadowed calls stay unlinked in both views', async t => {
  const { page, editor, panel, click, key, definition, button, caller, status, calls, errors } = await direct(t)
  await definition.click()
  await caller.waitFor()
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('def display(value)', 'def display(format_value, value)'))
  await status('Unsaved')
  await button('call format_value, line 8').waitFor()
  await editor.getByText('display', { exact: true }).click()
  await button('call format_value, line 2').waitFor()
  assert.equal(await button('Back').count(), 0)
  assert.equal(await definition.count(), 0)
  await click('Diagram')
  await click('call format_value')
  await button('Show source at line 2').waitFor()
  assert.equal(await panel.getByRole('button', { name: /^Go to definition/ }).count(), 0)
  await click('Evidence')
  await editor.getByText('str', { exact: true }).click()
  await button('Show format_value at line 4').waitFor()
  assert.equal(await panel.locator('.callers').count(), 0)
  await click('Undo')
  await status('Saved')
  await editor.getByText('str', { exact: true }).click()
  await caller.waitFor()
  await caller.click()
  await definition.waitFor()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a moved Python definition without outgoing calls opens evidence and Back returns to its diagram', async t => {
  const { editor, page, key, click, button, active, caller, calls, errors } = await direct(t)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('def format_value', '# helper\ndef format_value').replace('str(value)', 'value'))
  await editor.getByText('display', { exact: true }).click()
  await button('Go to definition of format_value at line 5').waitFor()
  await click('Diagram')
  await click('call format_value')
  await click('Go to definition at line 5 from line 2')
  await caller.waitFor()
  assert.match(await active.innerText(), /def format_value/)
  assert.equal(await button('Diagram').count(), 0)
  await click('Back')
  await button('function display').waitFor()
  assert.match(await active.innerText(), /return format_value/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
