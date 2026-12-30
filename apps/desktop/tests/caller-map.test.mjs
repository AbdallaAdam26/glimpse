import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const focused = button => button.evaluate(el => el === document.activeElement)
const sample = [
  'function leaf() { return 1 }',
  'function total() {',
  '  leaf(); leaf()',
  '  return leaf()',
  '}',
  'function shadow(leaf) { return leaf() }',
].join('\r\n')

async function open(t, source, extension, folded = false) {
  const app = await openReader(t, '/project/example.' + extension, source)
  const { page, key, click, command } = app
  if (folded) await command('Summary')
  await key('F8')
  await click('Diagram')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const graph = panel.getByRole('region', { name: 'Callers of leaf' })
  const callers = graph.getByRole('button', { name: /^Caller / })
  return { ...app, panel, graph, callers }
}

test('same-name callers retain distinct lines, inspect folded source by keyboard and jump only on Show source', async t => {
  const { key, click, panel, graph, callers, editor, active, calls, status, errors } = await open(t, sample, 'ts', true)
  await panel.getByRole('region', { name: 'Direct relationships for leaf' }).waitFor()
  await click('Callers')
  await graph.waitFor()
  assert.deepEqual(await callers.evaluateAll(nodes => nodes.map(el => el.ariaLabel)), ['Caller total at line 3', 'Caller total at line 4'])
  assert.equal(await graph.locator('svg path').count(), 2)
  await callers.first().focus()
  await key('Enter')
  assert.equal(await graph.locator('code').textContent(), 'leaf(); leaf()')
  await key('ArrowDown')
  await key('Space')
  assert.equal(await graph.locator('code').textContent(), 'return leaf()')
  assert.equal(await graph.locator('path.chosen').count(), 1)
  assert.doesNotMatch(await editor.innerText(), /return leaf/)
  await key('Tab')
  const show = graph.getByRole('button', { name: 'Show source at line 4' })
  assert.ok(await focused(show))
  await key('Escape')
  assert.ok(await focused(callers.last()))
  assert.equal(await graph.locator('code').count(), 0)
  await key('Enter')
  await show.press('Enter')
  await panel.getByRole('region', { name: 'Direct relationships for total' }).waitFor()
  assert.match(await active.innerText(), /return leaf/)
  assert.ok(await focused(editor))
  await click('Back')
  assert.match(await active.innerText(), /function leaf/)
  assert.equal(await graph.count(), 1)
  assert.ok(await focused(callers.last()))
  assert.equal(await graph.locator('code').textContent(), 'return leaf()')
  await key('Escape')
  assert.equal(await graph.locator('code').count(), 0)
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('caller-only Rust map wraps long names, resizes with focus and follows the edited buffer', async t => {
  const name = 'read_' + 'value'.repeat(10)
  const source = 'fn leaf() {}\nfn ' + name + '() {\n    leaf();\n}'
  const { page, graph, callers, editor, key, click, active, status, calls, errors } = await open(t, source, 'rs')
  await callers.click()
  assert.equal(await graph.locator('code').textContent(), 'leaf();')
  await callers.focus()
  for (const width of [320, 680, 1100]) {
    await page.setViewportSize({ width, height: 620 })
    await page.waitForFunction(wide => {
      const map = document.querySelector('.caller-map')
      const edge = map.querySelector('path.chosen')
      const origin = edge.ownerSVGElement.getBoundingClientRect()
      const end = map.querySelector('.relation-graph > .relation-item button').getBoundingClientRect()
      const tip = edge.getPointAtLength(edge.getTotalLength() - Math.hypot(4, 4))
      const x = origin.left + tip.x
      const y = origin.top + tip.y
      return wide ? x < end.left && x > end.left - 8 && y > end.top && y < end.bottom
        : y < end.top && y > end.top - 8 && x > end.left && x < end.right
    }, width === 680)
    assert.ok(await focused(callers))
    assert.equal(await callers.getAttribute('aria-expanded'), 'true')
    assert.ok(await graph.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth &&
      [...el.querySelectorAll('.relation-node span')].every(name => name.scrollHeight <= name.clientHeight)))
  }
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('fn leaf() {}\nfn changed() {\n\n    leaf(); // local\n}')
  await status('Unsaved')
  await editor.getByText('leaf', { exact: true }).first().click()
  await graph.getByRole('button', { name: 'Caller changed at line 4' }).waitFor()
  assert.equal(await graph.locator('code').count(), 0)
  assert.equal(await callers.count(), 1)
  await callers.click()
  assert.equal(await graph.locator('code').textContent(), 'leaf(); // local')
  await click('Show source at line 4')
  assert.match(await active.innerText(), /leaf\(\); \/\/ local/)
  await click('Back')
  assert.match(await active.innerText(), /fn leaf/)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('JavaScript discloses partial evidence and limits the map to twelve sites in source order', async t => {
  const source = ['function leaf() {}', ...Array.from({ length: 13 }, (_, i) => 'function use' + i + '() { leaf() }')]
  const { graph, callers, click, errors } = await open(t, source.join('\n'), 'js')
  await click('Callers')
  await graph.getByText(/Partial map/).waitFor()
  assert.equal(await callers.count(), 12)
  assert.equal(await callers.last().getAttribute('aria-label'), 'Caller use11 at line 13')
  assert.deepEqual(errors, [])
})
