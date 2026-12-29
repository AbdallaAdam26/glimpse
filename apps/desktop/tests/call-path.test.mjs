import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const source = [
  'function start() {',
  '  middle()',
  '  return middle()',
  '}',
  'function middle() {',
  '  return finish()',
  '}',
  'function finish() { return beyond() }',
  'function beyond() { return 1 }',
].join('\r\n')

async function diagram(t, text, ext, width = 980, level = 4) {
  const app = await start(t, text, width, { defaultLevel: level, fontSize: 14 })
  const { editor, page, key, click } = app
  await page.evaluate(ext => { window.next.path = '/project/example.' + ext }, ext)
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  await click('Diagram')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const graph = panel.getByRole('region', { name: 'Call path for start' })
  const active = editor.locator('.cm-activeLine')
  const button = name => graph.getByRole('button', { name, exact: true })
  return { ...app, panel, graph, active, button }
}

test('TypeScript paths group repeated sites, reveal folded second-hop calls and return to the root', async t => {
  const { page, editor, graph, button, click, key, active, calls, status, errors } = await diagram(t, source, 'ts', 980, 2)
  assert.equal(await graph.count(), 0)
  assert.doesNotMatch(await editor.innerText(), /return finish/)
  await click('Call path')
  const root = button('Go to definition of start at line 1')
  await root.focus()
  assert.equal(await graph.getByRole('button', { name: /^Go to definition/ }).count(), 3)
  assert.equal(await graph.getByRole('button', { name: /^Call from start to middle/ }).count(), 2)
  assert.doesNotMatch(await graph.innerText(), /beyond/)
  await key('End')
  assert.ok(await button('Call from middle to finish at line 6').evaluate(el => document.activeElement === el))
  await key('Enter')
  await page.getByRole('region', { name: 'Direct relationships for middle' }).waitFor()
  assert.match(await active.innerText(), /return finish/)
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await click('Back')
  await graph.locator('button:focus').waitFor()
  assert.ok(await button('Call from middle to finish at line 6').evaluate(el => document.activeElement === el))
  assert.match(await active.innerText(), /function start/)
  await button('Call from start to middle at line 3').click()
  assert.match(await active.innerText(), /return middle/)
  await click('Back')
  await root.focus()
  await key('End')
  await key('ArrowUp')
  await key('Space')
  await page.getByRole('region', { name: 'Direct relationships for finish' }).waitFor()
  assert.match(await active.innerText(), /function finish/)
  await click('Back')
  assert.match(await active.innerText(), /function start/)
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Python cycles stay finite and long names wrap on a narrow screen', async t => {
  const name = 'repeat_' + 'value'.repeat(12)
  const text = 'def start():\n    return ' + name + '()\n\ndef ' + name + '():\n    return start()'
  const { graph, button, click, active, calls, errors } = await diagram(t, text, 'py', 360)
  await click('Call path')
  await button('Go to definition of start at line 1, cycle').waitFor()
  assert.equal(await graph.getByRole('button').count(), 5)
  assert.ok(await graph.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await button('Call from ' + name + ' to start at line 5').click()
  assert.match(await active.innerText(), /return start/)
  await click('Back')
  assert.match(await active.innerText(), /def start/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('JavaScript reports bounded paths and drops old links on edits and undo', async t => {
  const text = ['function start() {', ...Array.from({ length: 9 }, (_, i) => '  step' + i + '()'), '}',
    ...Array.from({ length: 9 }, (_, i) => 'function step' + i + '() {}')].join('\n')
  const { page, editor, key, graph, click, panel, status, errors } = await diagram(t, text, 'js')
  await click('Call path')
  await graph.getByText(/Partial path/).waitFor()
  assert.equal(await graph.getByRole('button', { name: /^Go to definition/ }).count(), 8)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function start() { external() }')
  await status('Unsaved')
  await panel.getByRole('button', { name: 'call external' }).waitFor()
  assert.equal(await graph.count(), 0)
  await click('Call path')
  await graph.getByText(/No verified local call path/).waitFor()
  assert.equal(await graph.getByRole('button').count(), 0)
  await click('Undo')
  await status('Saved')
  assert.equal(await graph.count(), 0)
  assert.deepEqual(errors, [])
})

test('call paths load only on request and a late module cannot reopen a previous block', async t => {
  const { page, panel, click, editor, calls, errors } = await diagram(t, source, 'ts')
  const module = /\/src\/editor\/callPath\.ts(?:\?|$)/
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
    .some(entry => new URL(entry.name).pathname.endsWith('/callPath.ts'))), false)
  const pending = Promise.withResolvers()
  await page.route(module, route => pending.resolve(route))
  await click('Call path')
  await panel.getByText('Reading local calls…').waitFor()
  const route = await pending.promise
  await editor.locator('.cm-line').filter({ hasText: 'function middle' }).click()
  await panel.getByRole('region', { name: 'Direct relationships for middle' }).waitFor()
  await route.continue()
  await click('Call path')
  const path = panel.getByRole('region', { name: 'Call path for middle' })
  await path.getByRole('button', { name: 'Call from finish to beyond at line 8' }).waitFor()
  assert.doesNotMatch(await path.innerText(), /start/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust purposes use the current second hop, clear on view changes and follow edits and undo', async t => {
  const text = 'fn start() -> bool { read() }\nfn read() -> bool { leaf() }\nfn leaf() -> bool { true }'
  const { page, editor, graph, button, click, key, status, calls, errors } = await diagram(t, text, 'rs')
  const tip = page.locator('.call-purpose')
  const leaf = button('Go to definition of leaf at line 3')
  await click('Call path')
  await leaf.dispatchEvent('pointermove', { pointerType: 'touch' })
  assert.equal(await tip.count(), 0)
  await leaf.focus()
  assert.equal(await tip.innerText(), 'Returns true.')
  await page.getByRole('button', { name: 'Relationships' }).evaluate(el => el.click())
  await tip.waitFor({ state: 'detached' })
  await click('Call path')
  await leaf.waitFor()
  assert.equal(await tip.count(), 0)
  await editor.focus()
  await leaf.hover()
  assert.equal(await tip.innerText(), 'Returns true.')
  await page.keyboard.insertText(' ')
  await graph.waitFor({ state: 'detached' })
  await tip.waitFor({ state: 'detached' })
  await editor.getByText('true', { exact: true }).dblclick()
  await page.keyboard.insertText('false')
  await status('Unsaved')
  await editor.getByText('start', { exact: true }).click()
  await click('Call path')
  await leaf.focus()
  assert.equal(await tip.innerText(), 'Returns false.')
  await editor.focus()
  await tip.waitFor({ state: 'detached' })
  await key('ControlOrMeta+z')
  await graph.waitFor({ state: 'detached' })
  await key('ControlOrMeta+z')
  await status('Saved')
  await editor.getByText('start', { exact: true }).click()
  await click('Call path')
  await leaf.focus()
  assert.equal(await tip.innerText(), 'Returns true.')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('cycles and unverified declarations never inherit a nearby purpose', async t => {
  const text = 'function start() { return read() }\n/**' + 'x'.repeat(805) + '*/\nfunction read() { return start() }'
  const { page, button, click, key, errors } = await diagram(t, text, 'js')
  await click('Call path')
  const tip = page.locator('.call-purpose')
  const root = button('Go to definition of start at line 1')
  await root.focus()
  assert.equal(await tip.innerText(), 'Returns the result of read.')
  await key('ArrowDown')
  assert.ok(await button('Go to definition of read at line 3').evaluate(el => el === document.activeElement))
  assert.equal(await tip.count(), 0)
  await root.focus()
  await button('Go to definition of start at line 1, cycle').hover()
  await tip.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})
