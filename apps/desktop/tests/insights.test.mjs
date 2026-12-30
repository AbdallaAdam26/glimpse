import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = [
  'function read(id: string) {',
  '  if (!id) return null',
  '  return lookup(id)',
  '}',
  'function render() {',
  '  return read("active")',
  '}',
].join('\n')

const context = page => page.getByRole('complementary', { name: 'Context' })

test('caller links open the call site, Back restores the declaration and the diagram remains available', async t => {
  const { page, key, editor, click, status, calls, errors } = await launch(t, source, 1024)
  await click('Summary')
  await key('Escape')
  await key('F8')
  const panel = context(page)
  const caller = panel.getByRole('button', { name: 'Caller render at line 6' })
  await panel.getByText('Callers in this file (1)').press('Enter')
  await caller.focus()
  await key('Enter')
  const active = editor.locator('.cm-activeLine')
  assert.match(await active.innerText(), /return read\("active"\)/)
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  assert.equal(await panel.getByText(/Callers in this file/).count(), 0)
  await key('F8')
  await key('Enter')
  assert.match(await active.innerText(), /function read/)
  await panel.getByText('Callers in this file (1)').press('Enter')
  await caller.waitFor()
  await click('Diagram')
  await panel.getByRole('region', { name: 'Direct relationships for read' }).waitFor()
  assert.equal(await caller.count(), 0)
  await click('Evidence')
  await panel.getByText('Callers in this file (1)').press('Enter')
  await caller.waitFor()
  await panel.getByRole('list', { name: 'Source evidence' }).waitFor()
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('same-name edits, undo and reopen replace stale insights and callers', async t => {
  const { page, key, editor, click, errors } = await launch(t, source, 940, { defaultLevel: 4, fontSize: 14 })
  await click('Context')
  const panel = context(page)
  const insights = panel.getByRole('group', { name: 'Source insights' })
  const oldCaller = panel.getByRole('button', { name: /Caller render/ })
  await panel.getByText('Callers in this file (1)').press('Enter')
  await oldCaller.waitFor()
  const original = await insights.textContent()
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function read() { return 42 }')
  assert.equal(await oldCaller.count(), 0)
  assert.equal(await panel.getByText(/Callers in this file/).count(), 0)
  assert.doesNotMatch(await panel.textContent(), /lookup|render/)
  await insights.getByRole('button', { name: /Returns 42/ }).waitFor()
  assert.equal(await insights.locator('details').count(), 0)
  await editor.focus()
  await key('ControlOrMeta+z')
  assert.equal(await editor.innerText(), source)
  await editor.getByText('read', { exact: true }).first().click()
  await panel.getByText('Callers in this file (1)').press('Enter')
  await oldCaller.waitFor()
  assert.equal(await insights.textContent(), original)
  await oldCaller.click()
  await page.keyboard.type(' ')
  assert.equal(await panel.getByRole('button', { name: 'Back' }).count(), 0)
  await page.evaluate(() => { window.next.text = 'function read() {}' })
  await key('Control+o')
  await click('Discard and open…')
  await click('Context')
  await click('Show signature')
  await panel.getByText('function read()').waitFor()
  assert.equal(await panel.locator('details').count(), 0)
  assert.doesNotMatch(await panel.textContent(), /lookup|render/)
  assert.deepEqual(errors, [])
})

test('narrow context keeps the editor primary and wraps long in-file callers', async t => {
  const name = 'loadRecord'.repeat(8)
  const text = [
    'function target() { return 1 }',
    'function first() { target() }',
    'function second() { target() }',
    'function third() { target() }',
    'function ' + name + '() { target() }',
  ].join('\n')
  const { page, click, key, editor, errors } = await launch(t, text, 360, { defaultLevel: 4, fontSize: 24 })
  await click('Context')
  const panel = context(page)
  const summary = panel.getByText('Callers in this file (4)', { exact: true })
  const caller = panel.getByRole('button', { name: 'Caller ' + name + ' at line 5' })
  await summary.focus()
  assert.equal(await caller.count(), 0)
  await key('Space')
  await caller.waitFor()
  const body = panel.getByRole('region', { name: 'target' })
  assert.ok(await body.evaluate(node => node.scrollWidth <= node.clientWidth))
  assert.ok((await panel.boundingBox()).height < (await page.locator('.glimpse-editor').boundingBox()).height)
  await caller.click()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function loadRecord/)
  await click('Back')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function target/)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360)
  assert.deepEqual(errors, [])
})

test('local behavior precedes optional notes and each link reveals its evidence', async t => {
  const code = [
    'function decode(raw: string) {',
    '  if (!raw) return null',
    '  const value = normalize(raw)',
    '  return JSON.parse(value)',
    '}',
  ].join('\n')
  const { page, editor, key, click, status, errors } = await launch(t, code, 390)
  await click('Summary')
  await key('Escape')
  await key('F8')
  const panel = context(page)
  const insights = panel.getByRole('group', { name: 'Source insights' })
  const first = insights.getByRole('button').first()
  await first.waitFor()
  assert.match(await first.getAttribute('aria-label'), /^Behavior /)
  assert.equal(await insights.locator('details[open]').count(), 0)
  await first.click()
  const active = editor.locator('.cm-activeLine')
  const number = Number((await first.locator('small').innerText()).slice(1))
  assert.equal((await active.innerText()).trim(), code.split('\n')[number - 1].trim())
  for (const [heading, line] of [['Strengths', 2], ['Trade-offs', 4]]) {
    const summary = insights.locator('summary').filter({ hasText: heading })
    await summary.focus()
    await key('Enter')
    const link = insights.getByRole('button', { name: new RegExp('^' + heading.slice(0, -1) + ' .*line ' + line + '$') })
    await link.click()
    assert.equal((await active.innerText()).trim(), code.split('\n')[line - 1].trim())
    assert.ok(await editor.evaluate(node => document.activeElement === node))
  }
  assert.ok(await insights.evaluate(node => node.scrollWidth <= node.clientWidth))
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('changing a binding removes stale parse notes while retaining source evidence', async t => {
  const declaration = 'function decode(raw) { return JSON.parse(raw) }'
  const { page, editor, key, click, errors } = await launch(t, declaration, 960)
  await click('Context')
  const panel = context(page)
  const insights = panel.getByRole('group', { name: 'Source insights' })
  await insights.locator('summary').filter({ hasText: 'Trade-offs' }).click()
  await insights.getByRole('button', { name: /SyntaxError/ }).waitFor()
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('globalThis.JSON.parse = custom\n' + declaration)
  await panel.getByRole('button', { name: 'call JSON.parse, line 2' }).waitFor()
  assert.equal(await insights.count(), 0)
  assert.doesNotMatch(await panel.textContent(), /SyntaxError|Trade-offs/)
  assert.deepEqual(errors, [])
})
