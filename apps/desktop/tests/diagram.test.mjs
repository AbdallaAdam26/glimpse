import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const sample = [
  'function read(id: string) {',
  '  if (!id) return null',
  '  lookup(id); lookup(id)',
  '  audit(id)',
  '  function inner() { ignored() }',
  '  return lookup(id)',
  '}',
  'function lookup(id: string) { return id }',
].join('\n')

const focused = locator => locator.evaluate(element => element === document.activeElement)
const panel = page => page.getByRole('complementary', { name: 'Context' })

test('diagram is opt-in and keeps each direct call site and definition origin', async t => {
  const { page, editor, click, key, status, errors } = await launch(t, sample, 1120)
  const context = panel(page)
  await click('Summary')
  await key('Escape')
  await key('F8')
  const list = context.getByRole('list', { name: 'Source evidence' })
  await list.waitFor()
  await click('Show 2 more')
  assert.equal(await list.getByRole('button', { name: /^call lookup/ }).count(), 3)
  await click('Diagram')
  const diagram = context.getByRole('region', { name: 'Direct relationships for read' })
  await diagram.waitFor()
  assert.equal(await diagram.getByRole('button').count(), 3)
  assert.equal(await diagram.locator('svg path').count(), 2)
  assert.doesNotMatch(await diagram.innerText(), /ignored|inner|return|guard/)
  const lookup = diagram.getByRole('button', { name: 'call lookup, 3 occurrences' })
  const choice = context.getByRole('button', { name: 'Relationships', exact: true })
  await choice.focus()
  await key('ArrowRight')
  assert.ok(await focused(context.getByRole('button', { name: 'Call path' })))
  assert.equal(await choice.getAttribute('aria-pressed'), 'true')
  await key('Home')
  assert.ok(await focused(choice))
  await lookup.click()
  assert.equal(await lookup.getAttribute('aria-expanded'), 'true')
  assert.equal(await diagram.getByRole('button', { name: /^Show source/ }).count(), 2)
  assert.equal(await diagram.getByRole('button', { name: /^Go to definition/ }).count(), 2)
  assert.doesNotMatch(await editor.innerText(), /audit/)
  await click('Show source at line 3')
  const active = editor.locator('.cm-activeLine')
  assert.match(await active.innerText(), /lookup\(id\); lookup/)
  assert.ok(await focused(editor))
  await click('Go to definition at line 8 from line 6')
  await context.getByText(/No calls or imports/).waitFor()
  assert.match(await active.innerText(), /function lookup/)
  await click('Back')
  await lookup.waitFor()
  assert.ok(await focused(lookup))
  assert.match(await active.innerText(), /return lookup/)
  await click('call audit')
  assert.equal(await diagram.getByRole('button', { name: /definition/i }).count(), 0)
  await click('Evidence')
  await list.waitFor()
  await status('Saved')
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('keyboard selection, focus restoration, import source and Back', async t => {
  const code = "import { send } from './messages'\nfunction notify() { send() }"
  const { page, editor, click, key, errors } = await launch(t, code, 950)
  await key('ArrowDown')
  await click('Context')
  await click('Diagram')
  const context = panel(page)
  const root = context.getByRole('button', { name: 'function notify' })
  const imported = context.getByRole('button', { name: /^import / })
  await root.focus()
  await key('Enter')
  await context.getByText('function notify()', { exact: true }).waitFor()
  await key('ArrowDown')
  assert.ok(await focused(imported))
  await key('Space')
  assert.equal(await root.getAttribute('aria-expanded'), 'false')
  assert.equal(await imported.getAttribute('aria-expanded'), 'true')
  assert.equal(await context.getByRole('button', { name: /definition/i }).count(), 0)
  await key('Tab')
  assert.ok(await focused(context.getByRole('button', { name: 'Show source at line 1' })))
  await key('Escape')
  assert.ok(await focused(imported))
  assert.equal(await imported.getAttribute('aria-expanded'), 'false')
  await key('Enter')
  await click('Show source at line 1')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /import/)
  await context.getByText(/Place the caret/).waitFor()
  await click('Back')
  await root.waitFor()
  assert.ok(await focused(imported))
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await context.count(), 0)
  assert.deepEqual(errors, [])
})

test('partial graphs wrap long labels and retain focus, paths and details across resize', async t => {
  const long = 'longName'.repeat(11)
  const code = ['function ' + long + '() {', '  ' + long + '()', '  external()',
    ...Array.from({ length: 40 }, (_, i) => '  run' + i + '()'), '}'].join('\n')
  const { page, click, errors } = await launch(t, code, 980, { defaultLevel: 3, fontSize: 24 })
  await click('Context')
  await click('Diagram')
  const context = panel(page)
  await context.getByText(/Partial context/).waitFor()
  const node = context.getByRole('button', { name: 'call ' + long })
  await node.click()
  for (const width of [390, 720, 1080, 360]) {
    await page.setViewportSize({ width, height: 760 })
    await page.waitForFunction(() => {
      const target = document.querySelector('.relation-node[aria-expanded=true]')
      const path = document.querySelector('.relation-edges .chosen')
      if (!target || !path) return false
      const tip = path.getPointAtLength(path.getTotalLength() - Math.hypot(4, 4)).matrixTransform(path.getScreenCTM())
      const rect = target.getBoundingClientRect()
      return Math.abs(tip.x + 5 - rect.left) < 1 && Math.abs(tip.y - (rect.top + rect.height / 2)) < 1
    })
    assert.ok(await focused(node))
    assert.equal(await node.getAttribute('aria-expanded'), 'true')
    assert.equal(await context.locator('.relation-edges path:not(.chosen)').count(), 32)
    assert.equal(await context.locator('.block-diagram').evaluate(el => el.scrollWidth <= el.clientWidth), true)
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  assert.deepEqual(errors, [])
})

test('same-name edits invalidate selected evidence, empty states and undo follow the buffer', async t => {
  const { page, click, key, editor, errors } = await launch(t, 'function run() { first() }', 1030)
  await click('Context')
  await click('Diagram')
  await click('call first')
  const context = panel(page)
  const replace = async source => {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(source)
  }
  await replace('function run() { next() }')
  await replace('function run() { finalCall() }')
  const last = context.getByRole('button', { name: 'call finalCall' })
  await last.waitFor()
  assert.equal(await last.getAttribute('aria-expanded'), 'false')
  assert.doesNotMatch(await context.innerText(), /first|next|Source ·/)
  await last.click()
  await replace('function run() { return 42 }')
  await context.getByText(/No calls or imports/).waitFor()
  assert.equal(await context.locator('.relation-details').count(), 0)
  await editor.focus()
  await key('ControlOrMeta+z')
  const restored = await editor.innerText()
  const label = restored.match(/\{ (\w+)\(/)[1]
  await context.getByRole('button', { name: 'call ' + label }).waitFor()
  assert.deepEqual(errors, [])
})
