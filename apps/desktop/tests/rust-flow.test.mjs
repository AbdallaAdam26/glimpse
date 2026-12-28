import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const guard = [
  'fn clamp(x: i32) -> i32 {',
  '    if x < 0 {',
  '        return 0;',
  '    }',
  '    if (x > 10) { return 10 }',
  '    x + 1',
  '}',
].join('\r\n')

async function open(t, source, folded = false) {
  const app = await openReader(t, '/project/lib.rs', source)
  const { page, key, click, command } = app
  if (folded) await command('Summary')
  await key('F8')
  await click('Diagram')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const flow = panel.getByRole('region', { name: /^Branch flow for / })
  const nodes = flow.locator('.flow-node span')
  const current = flow.locator('[data-current=true] .flow-node span')
  const routes = () => flow.locator('.flow-route [aria-pressed=true]').allTextContents()
  return { ...app, panel, flow, nodes, current, routes }
}

test('call-free Rust Flow traces exact exits and jumps into folded source by keyboard', async t => {
  const { page, key, click, editor, panel, flow, nodes, current, routes, active, status, calls, errors } = await open(t, guard, true)
  await flow.waitFor()
  assert.equal(await panel.getByRole('group', { name: 'Diagram type' }).count(), 0)
  assert.equal(await panel.getByRole('button', { name: 'Relationships' }).count(), 0)
  assert.deepEqual(await nodes.allTextContents(), ['if x < 0', 'return 0;', 'if (x > 10)', 'return 10', 'x + 1'])
  await flow.getByRole('button', { name: 'if x < 0, line 2' }).focus()
  await key('ArrowDown')
  await key('Space')
  assert.deepEqual(await routes(), ['No'])
  assert.equal(await current.innerText(), 'if (x > 10)')
  await key('ArrowRight')
  await key('Enter')
  assert.deepEqual(await routes(), ['Yes'])
  assert.equal(await current.innerText(), 'return 0;')
  assert.doesNotMatch(await editor.innerText(), /return 0;/)
  await key('ArrowDown')
  await key('Enter')
  await key('Tab')
  await key('Enter')
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  assert.match(await active.innerText(), /return 0;/)
  await click('No · (x > 10), to line 6')
  assert.deepEqual(await routes(), ['No', 'No'])
  assert.equal(await current.innerText(), 'x + 1')
  await key('End')
  await key('Enter')
  assert.equal(await flow.locator('.branch-details code').textContent(), '    x + 1')
  await click('Show source at line 6')
  assert.match(await active.innerText(), /x \+ 1/)
  assert.ok(await page.getByRole('button', { name: 'Evidence' }).isVisible())
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Unresolved Rust calls offer Relationships and Flow without Call path and keep long conditions readable', async t => {
  const predicate = 'account.' + 'membership_'.repeat(4) + 'expired'
  const code = 'fn price(account: Account) -> i32 {\n    if ' + predicate + ' { return 0; }\n    return standard(account);\n}'
  const { page, panel, click, flow, current, active, errors } = await open(t, code)
  await panel.getByRole('region', { name: 'Direct relationships for price' }).waitFor()
  assert.deepEqual(await panel.getByRole('group', { name: 'Diagram type' }).getByRole('button').allTextContents(),
    ['Relationships', 'Flow'])
  await click('Flow')
  await flow.getByText('if ' + predicate, { exact: true }).waitFor()
  await click('No · ' + predicate + ', to line 3')
  assert.equal(await current.innerText(), 'return standard(account);')
  for (const width of [320, 960, 360]) {
    await page.setViewportSize({ width, height: 640 })
    assert.ok(await flow.evaluate(el => document.body.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('.flow-node span')].every(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight)))
  }
  await click('Relationships')
  await click('call standard')
  await click('Show source at line 3')
  assert.match(await active.innerText(), /return standard\(account\);/)
  assert.deepEqual(errors, [])
})

test('live Rust edits reset the selected route and remove unsupported flow without hiding real calls', async t => {
  const { page, key, editor, click, panel, flow, routes, status, calls, errors } = await open(t, guard)
  await click('return 0;, line 3')
  await flow.getByText('Show source · L3').waitFor()
  async function replace(text) {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(text)
  }
  await replace('fn clamp(x: i32) -> i32 { if x == 2 { return 5; } x }')
  await status('Unsaved')
  await flow.getByText('if x == 2').waitFor()
  assert.deepEqual(await routes(), [])
  assert.doesNotMatch(await flow.innerText(), /x < 0|Show source|return 0;/)
  await replace('fn clamp(x: i32) -> i32 { if x == 2 { audit(); return 5; } x }')
  await panel.getByRole('region', { name: 'Direct relationships for clamp' }).waitFor()
  assert.equal(await panel.getByRole('button', { name: /Flow|Call path/ }).count(), 0)
  await replace('fn clamp(x: i32) -> i32 { if x == 2 { return 5; } else { return 0; } }')
  await panel.getByRole('button', { name: 'Show clamp at line 1' }).waitFor()
  assert.equal(await flow.count(), 0)
  assert.equal(await panel.getByRole('button', { name: 'Diagram' }).count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
