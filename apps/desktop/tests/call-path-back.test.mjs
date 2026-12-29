import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const focused = node => node.evaluate(el => el === document.activeElement)
const scroll = graph => graph.evaluate(el => el.scrollTop)

test('sample Context Back restores the scrolled Call path and keyboard focus, then Escape returns to source', async t => {
  const { page, editor, click, key, calls, errors } = await start(t, '', 320)
  await click('Explore sample')
  await editor.locator('.glimpse-file-summary').nth(2).waitFor()
  await key('F8')
  await click('Diagram')
  await click('Call path')
  const graph = page.getByRole('region', { name: 'Call path for validateSession' })
  const node = graph.getByRole('button', { name: 'Go to definition of readCache at line 15' })
  await node.focus()
  await graph.evaluate(el => { el.scrollTop = el.scrollHeight })
  const top = await scroll(graph)
  assert.ok(top > 0)
  await key('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: 'function readCache' }).waitFor()
  await page.getByRole('button', { name: 'Back', exact: true }).press('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: 'function validateSession' }).waitFor()
  await graph.locator('button:focus').waitFor()
  assert.ok(await focused(node))
  assert.equal(await scroll(graph), top)
  await key('ArrowDown')
  assert.ok(await focused(graph.getByRole('button', { name: 'Call from validateSession to readCache at line 7' })))
  await key('Escape')
  assert.ok(await focused(editor))
  await key('F8')
  await click('Diagram')
  assert.equal(await graph.count(), 0)
  assert.deepEqual(await calls(), [])
  assert.deepEqual(errors, [])
})

const chain = [
  'function start() {', '  left()', '  right()', '}',
  'function left() { return leaf() }',
  'function right() { return leaf() }',
  'function leaf() { return done() }',
  'function done() { return true }',
].join('\n')

async function pathReader(t) {
  const app = await start(t, chain, 1120, { defaultLevel: 4, fontSize: 14 })
  const { page, editor, key, click } = app
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  await click('Diagram')
  await click('Call path')
  const graph = page.locator('.call-path')
  const definition = name => graph.getByRole('button', { name: new RegExp('^Go to definition of ' + name + ' ') })
  const at = name => editor.locator('.cm-activeLine').filter({ hasText: 'function ' + name }).waitFor()
  return { ...app, graph, definition, at }
}

test('nested Back restores each branch and the exact repeated leaf after resizing', async t => {
  const { page, click, graph, definition, at, errors } = await pathReader(t)
  const leaf = definition('leaf')
  await leaf.nth(1).click()
  await at('leaf')
  await click('Call path')
  await definition('done').click()
  await at('done')
  await page.setViewportSize({ width: 320, height: 420 })
  await click('Back')
  await at('leaf')
  await graph.locator('button:focus').waitFor()
  assert.ok(await focused(definition('done')))
  await click('Back')
  await at('start')
  await graph.locator('button:focus').waitFor()
  assert.ok(await focused(leaf.nth(1)))
  assert.ok(await leaf.nth(1).evaluate(el => {
    const rect = el.getBoundingClientRect()
    const panel = el.closest('#context').getBoundingClientRect()
    return rect.top >= panel.top && rect.bottom <= panel.bottom && document.body.scrollWidth <= innerWidth
  }))
  assert.deepEqual(errors, [])
})

test('editing a destination discards the previous graph even after undo and revisiting the origin', async t => {
  const { page, editor, key, graph, definition, at, status, calls, errors } = await pathReader(t)
  await definition('left').click()
  await at('left')
  await page.locator('.context-back').waitFor()
  await key('End')
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await page.locator('.context-back').waitFor({ state: 'detached' })
  await key('ControlOrMeta+z')
  await status('Saved')
  await key('ControlOrMeta+Home')
  await at('start')
  await page.getByRole('region', { name: 'Direct relationships for start' }).waitFor()
  assert.equal(await graph.count(), 0)
  assert.equal(await page.locator('.context-back').count(), 0)
  assert.ok(await focused(editor))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a call site in the current block regains focus without remounting the path', async t => {
  const { page, graph, click, key, errors, at } = await pathReader(t)
  const site = graph.getByRole('button', { name: 'Call from start to right at line 3' })
  await site.press('Enter')
  await page.locator('.cm-activeLine').filter({ hasText: 'right()' }).waitFor()
  await click('Back')
  await at('start')
  await graph.locator('button:focus').waitFor()
  assert.ok(await focused(site))
  await key('Escape')
  assert.deepEqual(errors, [])
})
