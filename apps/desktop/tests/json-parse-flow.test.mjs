import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const focused = item => item.evaluate(node => node === document.activeElement)
const labels = flow => flow.locator('.flow-node span').allTextContents()
const rows = [
  'function decode(raw: string) {',
  '  try {',
  '    return JSON.parse(raw)',
  '  } catch (error) {',
  '    return null',
  '  }',
  '}',
]

async function diagram(app) {
  await app.key('F8')
  await app.click('Diagram')
  const flow = app.page.getByRole('region', { name: 'Branch flow for decode' })
  await app.click('Flow')
  await flow.waitFor()
  return flow
}

test('folded TS parse traces normal null and thrown fallback separately at narrow and wide widths', async t => {
  const app = await openReader(t, '/demo/decode.ts', rows.join('\r\n'), true)
  const { page, editor, command, active, key, click, calls, errors } = app
  await page.setViewportSize({ width: 320, height: 560 })
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  const flow = await diagram(app)
  assert.deepEqual(await labels(flow), ['Did JSON.parse(raw) return normally?', 'return JSON.parse(raw)', 'return null'])
  assert.match(await flow.locator(':scope > p').innerText(), /Yes .*including null.*No .*threw/)
  const condition = flow.locator('.flow-condition button')
  const selected = flow.locator('[data-current=true] .flow-node span')
  const details = flow.locator('.branch-details')
  await condition.press('Enter')
  assert.match(await details.innerText(), /once.*even for null or false.*catch return on line 5/)
  assert.equal(await details.locator('code').textContent(), rows[2])
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Escape')
  assert.ok(await focused(condition))
  await key('ArrowRight')
  assert.ok(await focused(flow.getByRole('button', { name: 'No · JSON.parse(raw) threw, to line 5' })))
  await key('Space')
  assert.equal(await selected.textContent(), 'return null')
  await key('ArrowRight')
  assert.ok(await focused(flow.getByRole('button', { name: 'Yes · JSON.parse(raw) returned normally, to line 3' })))
  await key('Enter')
  assert.equal(await selected.textContent(), 'return JSON.parse(raw)')
  assert.match(await active.innerText(), /function decode/)
  assert.ok(await editor.locator('.glimpse-fold').count())
  await click('Expand diagram')
  await page.setViewportSize({ width: 1200, height: 720 })
  await page.waitForFunction(() => document.querySelectorAll('.flow-route[data-across]').length === 2)
  assert.equal(await selected.textContent(), 'return JSON.parse(raw)')
  await flow.getByRole('button', { name: 'return JSON.parse(raw), line 3', exact: true }).press('Enter')
  assert.match(await details.innerText(), /same parse call.*valid JSON null/)
  assert.equal(await details.locator('code').textContent(), rows[2])
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await click('Show source at line 3')
  assert.ok(await focused(editor))
  assert.equal(await active.textContent(), rows[2])
  await flow.getByRole('button', { name: 'return null, line 5', exact: true }).press('Space')
  assert.match(await details.innerText(), /catch block returns this literal when parsing raw throws/)
  assert.equal(await details.locator('code').textContent(), rows[4])
  await key('Tab')
  await key('Enter')
  assert.ok(await focused(editor))
  assert.equal(await active.textContent(), rows[4])
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('JS parse preserves the actual call spelling and drops stale routes after edits or shadowing', async t => {
  const text = 'function decode(input) { try { return JSON.parse( input ); } catch { return 0; } }'
  const app = await openReader(t, '/demo/decode.js', text)
  const { page, editor, click, key, status, errors } = app
  const flow = await diagram(app)
  await flow.locator('.flow-condition button').press('Enter')
  assert.equal(await flow.locator('.branch-details code').textContent(), text)
  await click('Show source at line 1')
  assert.ok(await focused(editor))
  await flow.locator('.flow-route.no button').press('Enter')
  assert.equal(await flow.locator('[data-current=true] .flow-node span').textContent(), 'return 0;')
  await flow.locator('.flow-exit button.flow-node').last().press('Enter')
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('return 0;', 'return false;'))
  await status('Unsaved')
  await click('Flow')
  assert.deepEqual(await labels(flow), ['Did JSON.parse( input ) return normally?', 'return JSON.parse( input );', 'return false;'])
  assert.equal(await flow.locator('.branch-details, [data-current=true], [aria-pressed=true]').count(), 0)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('decode(input)', 'decode(input, JSON)'))
  await flow.waitFor({ state: 'detached' })
  await page.getByRole('region', { name: 'Direct relationships for decode' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
  assert.deepEqual(errors, [])
})
