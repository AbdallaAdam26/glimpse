import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const source = [
  'function run() {',
  '  begin(); read()',
  '  check()',
  '  parse()',
  '  log()',
  '  finish()',
  '}',
  'function finish() { return true }',
].join('\n')

const focused = item => item.evaluate(node => node === document.activeElement)

async function setup(t) {
  const app = await openReader(t, '/demo/run.ts', source)
  const { page, key } = app
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const list = panel.getByRole('list', { name: 'Source evidence' })
  const more = panel.getByRole('button', { name: 'Show 1 more', exact: true })
  const fewer = panel.getByRole('button', { name: 'Show fewer', exact: true })
  await more.waitFor()
  return { ...app, list, more, fewer, panel }
}

test('keyboard disclosure preserves rows, focuses the sixth call and keeps its source and definition reachable', async t => {
  const { page, key, editor, active, list, more, fewer, panel, calls, errors } = await setup(t)
  const labels = () => list.locator('code').allTextContents()
  const first = ['begin', 'read', 'check', 'parse', 'log']
  const extra = list.getByRole('button', { name: 'call finish, line 6' })
  const definition = list.getByRole('button', { name: 'Go to definition of finish at line 8' })
  assert.deepEqual(await labels(), first)
  assert.equal(await definition.count(), 0)
  assert.equal(await more.getAttribute('aria-controls'), await list.getAttribute('id'))
  assert.equal(await more.getAttribute('aria-expanded'), 'false')
  await more.press('Enter')
  assert.deepEqual(await labels(), [...first, 'finish'])
  assert.ok(await focused(extra))
  assert.equal(await fewer.getAttribute('aria-expanded'), 'true')
  assert.match(await active.innerText(), /function run/)
  await key('Tab')
  assert.ok(await focused(definition))
  await key('Tab')
  assert.ok(await focused(fewer))
  await key('Space')
  assert.ok(await focused(more))
  assert.deepEqual(await labels(), first)
  assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Space')
  await key('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /finish\(\)/)
  await definition.press('Enter')
  assert.match(await active.innerText(), /function finish/)
  assert.equal(await fewer.count(), 0)
  await panel.getByRole('button', { name: 'Back' }).press('Enter')
  await more.waitFor()
  assert.equal(await extra.count(), 0)
  assert.match(await active.innerText(), /finish\(\)/)
  assert.equal(await page.locator('.cm-content').count(), 1)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('editing the same block, undo and opening another file reset disclosure while five rows need no toggle', async t => {
  const { page, editor, more, fewer, key, list, panel, status, errors } = await setup(t)
  await more.click()
  await editor.focus()
  await key('Home')
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await more.waitFor()
  assert.ok(await focused(editor))
  await more.click()
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await more.waitFor()
  await more.click()
  await page.evaluate(() => { window.next.path = '/demo/other.ts' })
  await key('Control+o')
  await panel.waitFor({ state: 'hidden' })
  await key('F8')
  await more.waitFor()
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.split('  finish()')[0] + '}')
  await status('Unsaved')
  await list.waitFor()
  assert.equal(await list.getByRole('listitem').count(), 5)
  assert.equal(await more.count(), 0)
  assert.equal(await fewer.count(), 0)
  assert.deepEqual(errors, [])
})
