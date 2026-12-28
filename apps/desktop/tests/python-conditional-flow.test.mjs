import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

test('Python conditional labels and keyboard routes follow the literal condition and both values', async t => {
  const text = 'def label(ready): return "café" if not ready else None'
  const { page, key, click, calls, errors } = await openReader(t, '/demo/label.py', text)
  await key('F8')
  await click('Diagram')
  const flow = page.getByRole('region', { name: 'Branch flow for label' })
  await flow.waitFor()
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(), ['not ready', '"café"', 'None'])
  const condition = flow.getByRole('button', { name: 'not ready, line 1' })
  await condition.press('Enter')
  const details = flow.getByRole('region', { name: 'Branch details at line 1' })
  assert.match(await details.locator('p').innerText(), /Yes selects .*truthy.*No selects .*falsy/)
  assert.equal(await details.locator('code').textContent(), text)
  await key('Escape')
  assert.ok(await condition.evaluate(node => node === document.activeElement))
  const current = flow.locator('[data-current=true] .flow-node span')
  for (const [route, value] of [['No', 'None'], ['Yes', '"café"']]) {
    await key('ArrowRight')
    await key('Space')
    const button = flow.getByRole('button', { name: route + ' · not ready, to line 1' })
    assert.equal(await button.getAttribute('aria-pressed'), 'true')
    assert.equal(await current.textContent(), value)
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('folded Python conditional calls keep their spelling and jump to the return line', async t => {
  const row = '    return load( item ) if item is not None else fallback()'
  const { page, key, click, command, editor, active, status, errors } =
    await openReader(t, '/demo/read.py', 'def read(item):\r\n' + row)
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  await key('F8')
  await click('Diagram')
  await click('Flow')
  const flow = page.getByRole('region', { name: 'Branch flow for read' })
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(), ['item is not None', 'load( item )', 'fallback()'])
  for (const [label, meaning] of [['load( item )', 'truthy'], ['fallback()', 'falsy']]) {
    await flow.getByRole('button', { name: label + ', line 2' }).press('Enter')
    const details = flow.getByRole('region', { name: 'Branch details at line 2' })
    assert.ok((await details.locator('p').innerText()).includes(meaning))
    assert.equal(await details.locator('code').textContent(), row)
    await key('Tab')
    await key('Enter')
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    assert.equal(await active.textContent(), row)
  }
  await status('Saved')
  assert.deepEqual(errors, [])
})
