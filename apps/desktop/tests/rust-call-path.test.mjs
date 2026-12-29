import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

async function open(t, text, locked = false) {
  const app = await openReader(t, '/project/lib.rs', text, locked)
  const panel = app.page.getByRole('complementary', { name: 'Context' })
  const button = name => panel.getByRole('button', { name, exact: true })
  return { ...app, panel, button }
}

test('Rust Call path stops at cycles and reveals folded second-hop sites alongside Flow', async t => {
  const parity = [
    'fn even(n: u32) -> bool {', '    if n == 0 { return true; }', '    odd(n - 1)', '}',
    'fn odd(n: u32) -> bool {', '    if n == 0 { return false; }', '    even(n - 1)', '}',
  ]
  const { editor, panel, active, key, command, button, calls, errors } = await open(t, parity.join('\r\n'), true)
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  await key('Escape')
  await key('F8')
  await button('Diagram').click()
  await button('function even').waitFor()
  await button('Flow').click()
  await button('Call path').click()
  const tree = panel.getByRole('region', { name: 'Call path for even' })
  await button('Go to definition of even at line 1, cycle').waitFor()
  assert.equal(await tree.getByRole('button').count(), 5)
  assert.ok(await tree.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.doesNotMatch(await editor.innerText(), /even\(n - 1\)/)
  await button('Go to definition of even at line 1').focus()
  await key('End')
  assert.ok(await button('Call from odd to even at line 7').evaluate(el => document.activeElement === el))
  await key('Enter')
  await button('function odd').waitFor()
  assert.match(await active.innerText(), /even\(n - 1\)/)
  await button('Back').click()
  await tree.locator('button:focus').waitFor()
  assert.ok(await button('Call from odd to even at line 7').evaluate(el => document.activeElement === el))
  assert.match(await active.innerText(), /fn even/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a Rust edit behind an unchanged first hop invalidates the path and redirects definition jumps', async t => {
  const source = [
    'fn base() -> u32 { 25 }',
    'fn retail() -> u32 { base() * 2 }',
    'fn wholesale() -> u32 { base() }',
    'fn price() -> u32 { retail() }',
    'pub fn total() -> u32 { price() }',
  ].join('\n')
  const { page, editor, panel, button, key, active, click, status, calls, errors } = await open(t, source)
  const tree = panel.getByRole('region', { name: 'Call path for total' })
  const old = button('Go to definition of retail at line 2')
  const fresh = button('Go to definition of wholesale at line 3')
  await editor.getByText('total', { exact: true }).click()
  await key('F8')
  await button('Diagram').click()
  await button('Call path').click()
  await old.waitFor()
  assert.doesNotMatch(await tree.innerText(), /wholesale|base/)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('{ retail() }', '{ wholesale() }'))
  await status('Unsaved')
  await button('function total').waitFor()
  assert.equal(await tree.count(), 0)
  await button('Call path').click()
  await fresh.waitFor()
  assert.equal(await old.count(), 0)
  assert.doesNotMatch(await tree.innerText(), /base/)
  await fresh.click()
  assert.match(await active.innerText(), /fn wholesale/)
  await button('Back').click()
  assert.match(await active.innerText(), /fn total/)
  await click('Undo')
  await status('Saved')
  await editor.getByText('total', { exact: true }).click()
  await button('function total').waitFor()
  await button('Call path').click()
  await old.waitFor()
  assert.equal(await fresh.count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
