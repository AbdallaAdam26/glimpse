import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = [
  'function readMore() { return 0 }',
  'class Reader {',
  '  read() {',
  '    function nested() { return 1 }',
  '    return nested()',
  '  }',
  '}',
  'function read() { return 2 }',
].join('\n')

async function setup(t, text = source, width = 360) {
  const app = await launch(t, text, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, editor } = app
  const picker = page.getByRole('dialog', { name: 'Go to Symbol' })
  const input = picker.getByRole('combobox')
  const active = editor.locator('.cm-activeLine')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  async function command(query) {
    await key('Control+k')
    await palette.getByRole('combobox').fill(query)
    await key('Enter')
    await palette.waitFor({ state: 'hidden' })
  }
  async function symbol(name) {
    await key('Control+Shift+p')
    await input.fill(name)
    await key('Enter')
    await picker.waitFor({ state: 'hidden' })
  }
  return { ...app, picker, input, active, palette, command, symbol }
}

test('symbol picker ranks declarations, shows nested scope and jumps to duplicate names by keyboard', async t => {
  const { page, editor, key, picker, input, active, command, errors, calls } = await setup(t)
  await key('Meta+Shift+p')
  await input.fill('read')
  const results = picker.getByRole('option')
  assert.match(await results.nth(0).innerText(), /read\s+method · Reader\s+L3–6/)
  assert.match(await results.nth(1).innerText(), /read\s+function\s+L8/)
  assert.ok(await picker.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('ArrowDown')
  assert.equal(await input.getAttribute('aria-activedescendant'), 'choice-1')
  await key('Enter')
  assert.match(await active.innerText(), /return 2/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await command('Go to Symbol')
  await input.fill('Reader.read.nested')
  assert.match(await results.first().innerText(), /function · Reader · read\s+L4/)
  await key('Enter')
  assert.match(await active.innerText(), /function nested/)
  assert.equal(await page.locator('#outline').isVisible(), false)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('empty and unsaved symbols refresh on demand and cancellation restores focus without a jump', async t => {
  const { page, editor, key, picker, input, active, symbol, errors, status, command } = await setup(t, '// blank')
  await key('Control+Shift+p')
  await picker.getByText('No symbols found').waitFor()
  await key('Escape')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await page.keyboard.insertText('function draft() {}\n')
  await status('Unsaved')
  await key('Control+Shift+p')
  await input.fill('absent')
  await picker.getByText('No matches').waitFor()
  await key('Escape')
  assert.match(await active.innerText(), /blank/)
  await symbol('draft')
  assert.match(await active.innerText(), /draft/)
  await status('Unsaved')
  await command('Undo')
  await status('Saved')
  await key('Control+Shift+p')
  await picker.getByText('No symbols found').waitFor()
  assert.deepEqual(errors, [])
})

test('symbol history works through shortcuts and palette without replacing Context Back', async t => {
  const text = 'function first() {\n  return other()\n}\nfunction other() { return 3 }\nfunction last() {}'
  const { page, key, active, symbol, command, palette, errors } = await setup(t, text, 980)
  await key('Control+k')
  assert.doesNotMatch(await palette.innerText(), /Go Back|Go Forward/)
  await key('Escape')
  await symbol('last')
  assert.match(await active.innerText(), /last/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /first/)
  await command('Go Forward')
  assert.match(await active.innerText(), /last/)
  await command('Go Back')
  assert.match(await active.innerText(), /first/)
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: /Go to definition/ }).click()
  assert.match(await active.innerText(), /function other/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /first/)
  await key('Alt+ArrowRight')
  assert.match(await active.innerText(), /function other/)
  await panel.getByRole('button', { name: 'Back', exact: true }).click()
  assert.match(await active.innerText(), /return other/)
  assert.deepEqual(errors, [])
})

test('symbol cancellation restores draft focus and a narrow jump keeps the draft', async t => {
  const { page, key, symbol, active, errors, input } = await setup(t)
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (cmd, args) =>
      cmd === 'load_notes' ? { revision: 'r', notes: [] } : invoke(cmd, args)
  })
  await symbol('nested')
  await key('F9')
  await page.getByRole('button', { name: /New · L4/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this draft')
  await key('Alt+ArrowLeft')
  await key('Control+Shift+p')
  await input.fill('reader')
  await key('Escape')
  assert.ok(await draft.evaluate(el => document.activeElement === el))
  assert.match(await active.innerText(), /nested/)
  await symbol('readMore')
  await draft.waitFor({ state: 'hidden' })
  assert.match(await active.innerText(), /readMore/)
  await key('F9')
  assert.equal(await draft.inputValue(), 'Keep this draft')
  assert.deepEqual(errors, [])
})

test('sidebar and picker share updated declarations, and edits clear location commands', async t => {
  const { click, page, key, editor, symbol, active, palette, errors } = await setup(t, source, 1050)
  await click('Outline')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  await outline.getByText('Reader', { exact: true }).waitFor()
  await symbol('nested')
  assert.match(await active.innerText(), /function nested/)
  await page.keyboard.insertText('function extra() {}\n')
  await outline.getByText('extra', { exact: true }).waitFor()
  await key('Control+k')
  assert.doesNotMatch(await palette.innerText(), /Go Back|Go Forward/)
  await key('Escape')
  await symbol('extra')
  assert.match(await active.innerText(), /function extra/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.ok(await outline.isVisible())
  assert.deepEqual(errors, [])
})

test('plain text offers neither symbol search nor locations from a previous file', async t => {
  const { page, key, picker, symbol, palette, errors } = await setup(t)
  await symbol('nested')
  await page.evaluate(() => { window.next = { path: '/plain.txt', text: 'No declarations' } })
  await key('Control+o')
  await page.locator('.cm-content[aria-label="/plain.txt"]').waitFor()
  await key('Control+Shift+p')
  assert.equal(await picker.count(), 0)
  await key('Control+k')
  await palette.waitFor()
  assert.doesNotMatch(await palette.innerText(), /Go to Symbol|Go Back|Go Forward/)
  assert.deepEqual(errors, [])
})
