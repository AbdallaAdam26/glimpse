import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = [
  '/** Read <b>only</b> from this session. */',
  'function read(id: string) {',
  '  if (!id) return null',
  '  const value = lookup(id)',
  '  audit(value)',
  '  return value',
  '}',
  '',
  'function lookup(key: string) {',
  '  return key',
  '}',
].join('\n')

test('context follows source, opens only resolved definitions and returns to the call', async t => {
  const { page, editor, click, key, calls, errors, status } = await launch(t, source, 1100)
  const panel = page.getByRole('complementary', { name: 'Context' })
  assert.equal(await panel.count(), 0)
  await key('ArrowDown')
  await key('F8')
  await panel.getByText(/Read <b>only<\/b>/).waitFor()
  assert.equal(await panel.locator('b').count(), 0)
  assert.doesNotMatch(await panel.innerText(), /read\(id: string\)/)
  await click('Show signature')
  assert.match(await panel.innerText(), /read\(id: string\)/)
  await panel.getByRole('button', { name: /^guard .*line 3$/i }).waitFor()
  await panel.getByRole('button', { name: /^return .*line 6$/i }).waitFor()
  await panel.getByRole('button', { name: /^call .*lookup.*line 4$/i }).click()
  const active = editor.locator('.cm-activeLine')
  assert.match(await active.innerText(), /const value = lookup/)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  const definition = panel.getByRole('button', { name: /Go to definition/ })
  assert.equal(await definition.count(), 1)
  await definition.click()
  await panel.getByRole('button', { name: 'Show lookup at line 9' }).waitFor()
  await click('Show signature')
  await panel.getByText(/function lookup/).waitFor()
  await editor.focus()
  assert.match(await active.innerText(), /function lookup/)
  await key('F8')
  await key('Enter')
  assert.match(await active.innerText(), /const value = lookup/)
  assert.equal(await panel.getByRole('button', { name: 'Back' }).count(), 0)
  await definition.click()
  await page.keyboard.type('export ')
  await status('Unsaved')
  assert.equal(await panel.getByRole('button', { name: 'Back' }).count(), 0)
  await click('Undo')
  await status('Saved')
  await key('F8')
  await key('Escape')
  assert.equal(await panel.count(), 0)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('context stays compact, refreshes after edits and clears outside a block', async t => {
  const { page, click, editor, key, errors } = await launch(t, 'function greet() { return hello() }\n\n', 390)
  const panel = page.getByRole('complementary', { name: 'Context' })
  await click('Context')
  await panel.getByRole('button', { name: /^call .*hello/i }).waitFor()
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  assert.ok((await panel.boundingBox()).height < (await page.locator('.glimpse-editor').boundingBox()).height)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function greet() { return next() }\n\n')
  await panel.getByText(/Place the caret/).waitFor()
  assert.doesNotMatch(await panel.innerText(), /hello/)
  await key('ArrowUp')
  await key('ArrowUp')
  await panel.getByRole('button', { name: /^call .*next/i }).waitFor()
  await click('Close context')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.deepEqual(errors, [])
})

test('partial results are labeled and evidence jumps expose folded source without edits', async t => {
  const text = ['function many() {', ...Array.from({ length: 50 }, (_, i) => '  step' + i + '()'), '}'].join('\n')
  const { page, editor, key, click, status, errors } = await launch(t, text, 950)
  await click('Summary')
  await key('Escape')
  assert.doesNotMatch(await editor.innerText(), /step8/)
  await click('Context')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByText(/Partial context/).waitFor()
  await click('Show 27 more')
  await panel.getByRole('button', { name: /call step8, line 10/i }).click()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /step8/)
  await status('Saved')
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  await key('ControlOrMeta+z')
  assert.match(await editor.innerText(), /step8/)
  await key('Control+o')
  await panel.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('import evidence can leave a block and return without guessing a definition', async t => {
  const text = "import { send } from './messages'\nfunction notify() { send() }"
  const { page, editor, key, click } = await launch(t, text, 900)
  await key('ArrowDown')
  await click('Context')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: /^call send/i }).waitFor()
  assert.equal(await panel.getByRole('button', { name: /definition/i }).count(), 0)
  await panel.getByRole('button', { name: /^import .*line 1$/i }).click()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /import/)
  await click('Back')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function notify/)
})

test('after rapid edits and undo the panel matches the restored buffer', async t => {
  const { page, editor, click, key, errors } = await launch(t, 'function first() { original() }', 980)
  await click('Context')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await editor.focus()
  for (const code of ['function last() { latest() }', 'function now() { changed() }']) {
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(code)
  }
  await panel.getByRole('button', { name: /^call changed/i }).waitFor()
  await click('Undo')
  const restored = await editor.innerText()
  assert.doesNotMatch(restored, /changed/)
  const call = restored.includes('original()') ? 'original' : 'latest'
  assert.ok(restored.includes(call + '()'))
  await panel.getByRole('button', { name: new RegExp('^call ' + call, 'i') }).waitFor()
  assert.doesNotMatch(await panel.innerText(), /changed/)
  assert.deepEqual(errors, [])
})
