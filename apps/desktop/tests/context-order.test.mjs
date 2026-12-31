import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'
import { a, focused, setup } from './pinFixture.mjs'

const atlas = await readFile(new URL('./fixtures/atlas-api/src/session.ts', import.meta.url), 'utf8')

async function visibleFocus(item) {
  await item.waitFor()
  assert.ok(await focused(item))
  assert.ok(await item.evaluate(node => {
    const box = node.getBoundingClientRect()
    return node.contains(document.elementFromPoint(box.x + 12, box.y + 12))
  }))
}

for (const [width, height] of [[1280, 860], [320, 540]]) {
  test('Atlas walkthrough, isolation and preview keep visible keyboard focus at ' + width, async t => {
    const { page, key, command, editor, errors, calls } = await openReader(t, '/demo/session.ts', atlas)
    await page.setViewportSize({ width, height })
    await editor.getByText('validateSession', { exact: true }).click()
    await command('Start block walkthrough')
    const panel = page.getByRole('complementary', { name: 'Context' })
    const button = name => panel.getByRole('button', { name, exact: true })
    await visibleFocus(button('Next step'))
    await key('ArrowRight')
    await panel.getByText(/Step 2 of/).waitFor()
    await key('Escape')
    await visibleFocus(button('Walkthrough'))
    await key('Tab')
    await visibleFocus(button('Isolate block'))
    await key('Enter')
    const isolated = page.getByLabel('Isolated source', { exact: true })
    await visibleFocus(isolated)
    await key('Escape')
    await isolated.waitFor({ state: 'hidden' })
    await visibleFocus(button('Isolate block'))
    await key('Tab')
    await visibleFocus(button('Preview context'))
    await key('Enter')
    await visibleFocus(button('Close preview'))
    await key('Tab')
    await visibleFocus(panel.getByLabel('Selected source'))
    assert.ok(await panel.locator('section').evaluate(node => node.scrollWidth <= node.clientWidth))
    await key('Escape')
    await visibleFocus(button('Preview context'))
    const row = button('return false, line 5')
    assert.ok(await row.isHidden())
    await panel.getByRole('button', { name: 'Source evidence', exact: true }).press('Enter')
    await row.waitFor()
    assert.equal(await row.locator('code').textContent(), 'false')
    await key('Escape')
    await key('Escape')
    await panel.waitFor({ state: 'hidden' })
    assert.ok(await focused(editor))
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('a long edited block opens with its documentation, before walkthrough, changes and evidence', async t => {
  const { page, editor, quick, key, errors, status } = await setup(t)
  const source = [
    "import { send } from './out'",
    '/** Report the current result. */',
    'function report(value: number) {',
    ...Array.from({ length: 15 }, (_, i) => '  send(value + ' + i + ')'),
    '  return value',
    '}',
    'function run() { report(1) }',
  ].join('\n')
  await page.evaluate(({ a, source }) => { window.files[a] = source }, { a, source })
  await quick(a)
  await editor.getByText('report', { exact: true }).first().click()
  await key('Home')
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F8')
  const panel = page.locator('#context')
  await panel.getByRole('button', { name: 'Connections', exact: true }).click()
  await panel.getByRole('button', { name: 'Peek send' }).waitFor()
  await panel.locator('.callers').waitFor()
  await panel.getByRole('button', { name: 'Source evidence', exact: true }).click()
  await panel.locator('ol.source-facts').waitFor()
  await key('Escape')
  await panel.locator('.inspector-fallback').filter({ hasText: 'Report the current result.' }).waitFor()
  const order = ['.declaration', '.inspector-fallback', '.block-walkthrough',
    '.block-changes']
  assert.deepEqual(await panel.locator(order.join(',')).evaluateAll((nodes, order) =>
    nodes.map(node => order.find(selector => node.matches(selector))), order), order)
  await panel.getByRole('button', { name: 'Since last save' }).press('Enter')
  await visibleFocus(panel.getByRole('button', { name: 'Since last save' }))
  await key('Escape')
  await page.setViewportSize({ width: 340, height: 560 })
  await panel.getByRole('separator', { name: 'Resize Context' }).and(page.locator('[aria-orientation=horizontal]')).waitFor()
  await key('Shift+Tab')
  await visibleFocus(panel.getByRole('button', { name: 'Preview context' }))
  await key('Enter')
  await key('Tab')
  await visibleFocus(panel.getByLabel('Selected source'))
  assert.match(await panel.getByLabel('Selected source').textContent(), /send\(value \+ 14\)/)
  await key('Escape')
  await key('Escape')
  assert.ok(await focused(editor))
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.deepEqual(errors, [])
})
