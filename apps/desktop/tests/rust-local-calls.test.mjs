import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const lines = [
  'pub fn total(net: u32) -> u32 {',
  '    net + tax(net)',
  '}',
  '',
  'fn tax(net: u32) -> u32 {',
  '    percent(net, 5)',
  '}',
  '',
  'fn percent(value: u32, rate: u32) -> u32 {',
  '    value * rate / 100',
  '}',
  '',
  'pub fn quote(net: u32) -> u32 {',
  '    tax(net)',
  '}',
]

async function open(t, text = lines.join('\n'), locked = false) {
  const app = await openReader(t, '/project/pricing.rs', text, locked)
  const panel = app.page.getByRole('complementary', { name: 'Context' })
  const button = name => panel.getByRole('button', { name, exact: true })
  const tax = app.editor.getByText('tax', { exact: true })
  const peek = app.page.getByRole('tooltip')
  return { ...app, panel, button, tax, peek }
}

test('Rust evidence follows a definition and folded callers, with Back to the exact call line', async t => {
  const { editor, active, command, key, panel, button, calls, errors } = await open(t)
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  await key('Escape')
  await key('F8')
  const definition = button('Go to definition of tax at line 5')
  await definition.focus()
  await key('Enter')
  await button('Show tax at line 5').waitFor()
  assert.match(await active.innerText(), /fn tax/)
  const caller = button('Caller total at line 2')
  await panel.locator('.callers summary').press('Enter')
  await caller.waitFor()
  await button('Caller quote at line 14').focus()
  await key('Space')
  await button('Show quote at line 13').waitFor()
  assert.equal((await active.innerText()).trim(), 'tax(net)')
  await button('Back').click()
  await panel.locator('.callers summary').press('Enter')
  await caller.waitFor()
  await button('Back').click()
  await definition.waitFor()
  assert.match(await active.innerText(), /net \+ tax/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust Relationships offer linked definitions and incoming calls in a narrow panel', async t => {
  const { panel, button, active, key, errors } = await open(t)
  await key('F8')
  await button('Diagram').click()
  await button('function total').focus()
  await key('ArrowDown')
  await key('Enter')
  await button('Go to definition at line 5 from line 2').click()
  await button('function tax').waitFor()
  await button('call percent').click()
  await button('Go to definition at line 9 from line 6').waitFor()
  assert.equal(await button('Call path').getAttribute('aria-pressed'), 'false')
  await panel.locator('.callers summary').press('Enter')
  await button('Caller total at line 2').click()
  await button('function total').waitFor()
  assert.match(await active.innerText(), /net \+ tax/)
  await button('Back').click()
  await button('function tax').waitFor()
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
})

test('Rust read-only reference shortcuts peek, follow and cycle verified call sites', async t => {
  const { key, editor, tax, active, peek, calls, errors } = await open(t, lines.join('\r\n'), true)
  await tax.first().click()
  await key('Alt+F12')
  assert.equal(await peek.locator('pre').textContent(), lines.slice(4, 7).join('\r\n'))
  assert.match(await active.innerText(), /net \+ tax/)
  await key('Escape')
  await peek.waitFor({ state: 'hidden' })
  await key('F12')
  assert.match(await active.innerText(), /fn tax/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /net \+ tax/)
  await key('F12')
  await key('Shift+F12')
  assert.match(await active.innerText(), /net \+ tax/)
  await key('Shift+F12')
  assert.equal((await active.innerText()).trim(), 'tax(net)')
  await key('Shift+F12')
  assert.match(await active.innerText(), /net \+ tax/)
  await tax.nth(1).dblclick()
  assert.deepEqual(await editor.locator('.glimpse-reference-highlight').allTextContents(), ['tax', 'tax'])
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('unsaved Rust shadowing removes links from evidence, relationships and keyboard navigation until undo', async t => {
  const { editor, page, active, key, panel, button, peek, tax, status, click, errors } = await open(t)
  await key('F8')
  await button('Go to definition of tax at line 5').waitFor()
  await editor.getByText('net', { exact: true }).first().dblclick()
  await page.keyboard.insertText('tax: fn(u32) -> u32, net')
  await status('Unsaved')
  await tax.nth(1).click()
  await button('call tax, line 2').waitFor()
  assert.equal(await button('Go to definition of tax at line 5').count(), 0)
  await key('Alt+F12')
  assert.equal(await peek.count(), 0)
  await key('F12')
  await key('Shift+F12')
  assert.match(await active.innerText(), /net \+ tax/)
  await button('Diagram').click()
  await button('call tax').click()
  await button('Show source at line 2').waitFor()
  assert.equal(await button('Call path').count(), 0)
  assert.equal(await button('Go to definition at line 5 from line 2').count(), 0)
  await button('Evidence').click()
  await tax.nth(2).click()
  await panel.locator('.callers summary').press('Enter')
  await button('Caller quote at line 14').waitFor()
  assert.equal(await button('Caller total at line 2').count(), 0)
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await tax.nth(1).click()
  await panel.locator('.callers summary').press('Enter')
  await button('Caller total at line 2').waitFor()
  assert.deepEqual(errors, [])
})

test('Rust qualified calls stay outside reference navigation even with a matching free function', async t => {
  const text = lines.join('\n').replace('net + tax(net)', 'net + self::tax(net)')
  const { key, editor, tax, active, peek, panel, button, errors } = await open(t, text)
  await tax.first().click()
  await key('Alt+F12')
  assert.equal(await peek.count(), 0)
  await key('F12')
  assert.match(await active.innerText(), /self::tax/)
  await key('Shift+F12')
  assert.match(await active.innerText(), /self::tax/)
  await key('F8')
  await button('Show total at line 1').waitFor()
  assert.equal(await panel.getByRole('button', { name: /Go to definition/ }).count(), 0)
  await tax.nth(1).click()
  await panel.locator('.callers summary').press('Enter')
  await button('Caller quote at line 14').waitFor()
  assert.equal(await button('Caller total at line 2').count(), 0)
  await editor.focus()
  await key('Shift+F12')
  assert.equal((await active.innerText()).trim(), 'tax(net)')
  assert.deepEqual(errors, [])
})
