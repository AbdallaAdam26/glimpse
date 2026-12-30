import assert from 'node:assert/strict'
import test from 'node:test'
import { callerWorkspace } from './callerWorkspace.mjs'

const target = 'export function run() {}'
const caller = 'import { run as work } from "../lib"\r\nwork(); work()'
const first = 'web/app.ts'
const second = 'cli/app.ts'
const focused = node => node.evaluate(el => el === document.activeElement)

async function setup(t, extra = {}) {
  const app = await callerWorkspace(t, 360, 'lib.ts', {
    'lib.ts': target, [first]: caller, [second]: caller, ...extra,
  }, '../lib', first)
  const { results } = app
  const list = results.getByRole('radio', { name: 'List' })
  const map = results.getByRole('radio', { name: 'Map' })
  const graph = results.getByRole('region', { name: 'Caller files for run' })
  const nodes = graph.getByRole('button', { name: /2 calls/ })
  return { ...app, list, map, graph, nodes }
}

test('keyboard map distinguishes paths and exposes exact guarded sites without further reads', async t => {
  const { find, calls, list, key, graph, nodes, results, page, requests, errors } = await setup(t)
  await find.click()
  await list.waitFor()
  assert.ok(await list.isChecked())
  const before = await calls()
  await list.focus()
  await key('ArrowRight')
  await graph.waitFor()
  assert.deepEqual(await nodes.locator('span').allTextContents(), [first, second])
  assert.equal(await graph.locator('svg path').count(), 2)
  await key('Tab')
  assert.ok(await focused(nodes.first()))
  await key('End')
  await key('Enter')
  const group = graph.getByRole('group', { name: second })
  assert.deepEqual(await group.locator('code').allTextContents(), ['work(); work()', 'work(); work()'])
  assert.equal(await graph.locator('path.chosen').count(), 1)
  await key('Tab')
  assert.ok(await focused(group.locator('.source-link').first()))
  await key('Escape')
  assert.ok(await focused(nodes.last()))
  assert.equal(await group.count(), 0)
  await key('Space')
  for (const width of [320, 680, 1050]) {
    await page.setViewportSize({ width, height: 640 })
    assert.ok(await focused(nodes.last()))
    assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  }
  assert.deepEqual(await calls(), before)
  await group.locator('.source-link').last().press('Enter')
  await page.getByLabel('/project/' + second, { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'work')
  assert.deepEqual(await requests('open_workspace_caller'), [{
    id: 'root', path: '/project/lib.ts', relativePath: second, specifier: '../lib', reviewed: caller,
  }])
  assert.deepEqual(errors, [])
})

test('map discloses omissions alongside scan limits and List retains every verified group', async t => {
  const extra = Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['tools/task' + i + '.ts', caller]))
  const { page, find, list, map, nodes, graph, results, calls, errors } = await setup(t, extra)
  await page.evaluate(() => { window.truncated = true; window.skipped = 1 })
  await find.click()
  await map.waitFor()
  const before = await calls()
  await map.check()
  await graph.getByText('1 more file in List.').waitFor()
  assert.equal(await nodes.count(), 12)
  assert.equal(await nodes.nth(2).locator('span').innerText(), 'task0.ts')
  await results.getByText(/Partial results.*Search limit reached.*1 entry skipped/).waitFor()
  await list.check()
  assert.equal(await results.getByRole('group').count(), 13)
  assert.equal(await graph.count(), 0)
  assert.deepEqual(await calls(), before)
  assert.deepEqual(errors, [])
})

test('changing map selection cancels delayed activation and reference navigation revalidates the selected file', async t => {
  const { page, find, map, nodes, graph, requests, editor, errors } = await setup(t)
  await find.click()
  await map.check()
  await nodes.first().click()
  await page.evaluate(() => { window.hold = 'read_workspace_reference' })
  await graph.locator('.source-link').first().click()
  await page.waitForFunction(() => window.pending.length === 1)
  await nodes.last().click()
  await page.evaluate(() => { window.hold = ''; window.pending.shift()() })
  await graph.getByRole('button', { name: /Open in reference/ }).first().click()
  await page.getByRole('region', { name: 'Read-only reference' }).locator('.cm-content').waitFor()
  await page.waitForFunction(() => getSelection().toString() === 'work')
  assert.equal((await requests('verify_workspace_import')).at(-1).relativePath, second)
  assert.deepEqual(await requests('open_workspace_caller'), [])
  assert.equal(await editor.first().innerText(), target)
  assert.deepEqual(errors, [])
})

test('edits clear the selected map and a new scan starts in List', async t => {
  const { page, editor, find, list, map, nodes, results, key, click, requests, errors } = await setup(t)
  await find.click()
  await map.check()
  await nodes.last().click()
  await results.getByRole('group', { name: second }).waitFor()
  await editor.focus()
  await key('End')
  await page.keyboard.insertText(' // local')
  await results.waitFor({ state: 'detached' })
  await click('Undo')
  await find.click()
  await list.waitFor()
  assert.ok(await list.isChecked())
  assert.equal(await nodes.count(), 0)
  assert.deepEqual(await requests('search_workspace'), Array(2).fill({ id: 'root', query: 'run', callerFor: 'lib.ts' }))
  assert.deepEqual(errors, [])
})

test('pointer selection keeps Escape on the selected workspace caller file', async t => {
  const { find, map, nodes, key } = await setup(t)
  await find.click()
  await map.click()
  const node = nodes.first()
  await node.click()
  assert.ok(await focused(node))
  assert.equal(await node.getAttribute('aria-expanded'), 'true')
  await key('Escape')
  assert.equal(await node.getAttribute('aria-expanded'), 'false')
  assert.ok(await focused(node))
})
