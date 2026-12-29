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

test('Rust match traces the first matching arm or wildcard and jumps to folded patterns and results', async t => {
  const lines = [
    'fn pick(mode: i32) -> i32 {',
    '    match mode {',
    '        1 => first(),',
    '        2 =>',
    '            second(),',
    '        _ => other(),',
    '    }',
    '}',
  ]
  const { page, key, click, editor, active, panel, flow, nodes, current, routes, calls, errors } =
    await open(t, lines.join('\r\n'), true)
  await panel.getByRole('region', { name: 'Direct relationships for pick' }).waitFor()
  await click('Flow')
  await flow.waitFor()
  assert.match(await flow.innerText(), /match mode.*first matching arm.*_/)
  assert.deepEqual(await nodes.allTextContents(), ['1', 'first()', '2', 'second()', 'other()'])
  await flow.getByRole('button', { name: '1, line 3' }).focus()
  await key('ArrowDown')
  await key('Space')
  assert.deepEqual(await routes(), ['No'])
  assert.equal(await current.innerText(), '2')
  await flow.getByRole('button', { name: 'Yes · mode matches 2, to line 5' }).press('Enter')
  assert.deepEqual(await routes(), ['No', 'Yes'])
  assert.equal(await current.innerText(), 'second()')
  await click('No · mode matches 2, to line 6')
  assert.deepEqual(await routes(), ['No', 'No'])
  await key('End')
  await key('Enter')
  const details = flow.locator('.branch-details')
  assert.match(await details.innerText(), /wildcard _.*mode matches no earlier pattern/)
  assert.equal(await details.locator('code').textContent(), lines[5])
  assert.ok(await editor.locator('.glimpse-fold').first().isVisible())
  await key('Escape')
  assert.deepEqual(await routes(), [])
  for (const [label, line] of [['2', 4], ['second()', 5], ['other()', 6]]) {
    await flow.getByRole('button', { name: label + ', line ' + line, exact: true }).press('Enter')
    assert.equal(await details.locator('code').textContent(), lines[line - 1])
    await key('Tab')
    await key('Enter')
    assert.equal(await active.innerText(), lines[line - 1])
    assert.ok(await editor.evaluate(el => el === document.activeElement))
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust string patterns keep literal spelling and clipped source, then invalidate on edits', async t => {
  const gap = ' '.repeat(180)
  const row = '    match mode { "on" => 1,' + gap + '"off" => 2,' + gap + '_ => 1 }'
  const text = 'fn pick(mode: &str) -> i32 {\n' + row + '\n}'
  const { page, key, click, editor, panel, flow, nodes, routes, status, errors } = await open(t, text)
  await flow.waitFor()
  assert.deepEqual(await nodes.allTextContents(), ['"on"', '1', '"off"', '2', '1'])
  await page.setViewportSize({ width: 320, height: 480 })
  await click('"off", line 2')
  const excerpt = flow.locator('.branch-details code')
  assert.equal((await excerpt.textContent()).trim(), '"off" => 2,')
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('End')
  await key('Enter')
  assert.equal((await excerpt.textContent()).trim(), '_ => 1 }')
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('"off"', '"off" if ready'))
  await status('Unsaved')
  await flow.waitFor({ state: 'hidden' })
  assert.equal(await panel.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
  await key('ControlOrMeta+z')
  await status('Saved')
  await flow.waitFor()
  assert.deepEqual(await routes(), [])
  assert.equal(await excerpt.count(), 0)
  assert.deepEqual(errors, [])
})

test('unsupported Rust match patterns keep call evidence without offering Flow', async t => {
  const arms = ['x', 'Some(1)', '1 | 2', '1 if ready', '1u32', '"one"']
  const text = arms.map((pattern, i) =>
    'fn pick' + i + '(mode: i32) -> i32 { match mode { ' + pattern + ' => first(), 2 => second(), _ => other() } }'
  ).join('\n')
  const { panel, editor, flow, errors } = await open(t, text)
  for (const i of arms.keys()) {
    if (i) await editor.getByText('pick' + i, { exact: true }).click()
    await panel.getByRole('region', { name: 'Direct relationships for pick' + i }).waitFor()
    assert.equal(await panel.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
    assert.equal(await flow.count(), 0)
  }
  assert.deepEqual(errors, [])
})
