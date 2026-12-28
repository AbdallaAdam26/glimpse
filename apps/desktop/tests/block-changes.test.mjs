import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const saved = 'function read() {\n  oldCall()\n  return 1\n}'
const edited = 'function read() {\n  const n = 1\n  nextCall()\n  return n\n}'

async function setup(t, text = saved, { width = 960, path = '/project/app.ts' } = {}) {
  const app = await start(t, text, width, { defaultLevel: 4, fontSize: 14, blockSummaries: false })
  const { page, key, editor, status } = app
  await page.evaluate(path => { window.next.path = path }, path)
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  const toggle = panel.getByRole('button', { name: 'Since last save' })
  const result = panel.getByRole('region', { name: 'Since last save' })
  const added = result.getByRole('list', { name: 'Added · Current' })
  const removed = result.getByRole('list', { name: 'Removed · Saved' })
  async function replace(value, state = 'Unsaved') {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(value)
    await status(state)
    await toggle.waitFor()
  }
  return { ...app, panel, toggle, result, added, removed, replace }
}

test('only unsaved blocks offer comparison, current evidence jumps and saved lines are inert', async t => {
  const { page, key, editor, panel, toggle, result, added, removed, replace, calls, errors } = await setup(t, saved, { width: 360 })
  await panel.getByRole('button', { name: 'call oldCall, line 2' }).waitFor()
  assert.equal(await toggle.count(), 0)
  await replace(edited)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.focus()
  await key('Space')
  const jump = added.getByRole('button', { name: 'Added call nextCall, current line 3' })
  await jump.waitFor()
  assert.ok(await jump.evaluate(button => {
    const panel = button.closest('section').getBoundingClientRect()
    const row = button.getBoundingClientRect()
    return row.top >= panel.top && row.bottom <= panel.bottom
  }))
  assert.match(await removed.innerText(), /oldCall/)
  assert.match(await removed.innerText(), /Saved L2/)
  assert.equal(await removed.locator('button, a, [tabindex]').count(), 0)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Tab')
  assert.ok(await jump.evaluate(el => el === document.activeElement))
  await key('Enter')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /nextCall/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await jump.focus()
  await key('Escape')
  await result.waitFor({ state: 'hidden' })
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('edits and save completion invalidate an open comparison even if newer text stays dirty', async t => {
  const { page, key, toggle, result, added, removed, replace, status, calls, errors } = await setup(t)
  await replace(edited)
  await toggle.click()
  await added.getByText('nextCall').waitFor()
  await page.evaluate(() => { window.delay = true })
  await key('Control+s')
  await status('Saving…')
  await replace(edited.replace('nextCall', 'latestCall'), 'Saving…')
  await result.waitFor({ state: 'hidden' })
  await toggle.click()
  await removed.getByText('oldCall').waitFor()
  await page.evaluate(() => { window.delay = false; window.finish() })
  await status('Unsaved')
  await result.waitFor({ state: 'hidden' })
  await toggle.click()
  await removed.getByText('nextCall').waitFor()
  assert.doesNotMatch(await result.innerText(), /oldCall/)
  assert.match(await added.innerText(), /latestCall/)
  await key('Control+s')
  await status('Saved')
  assert.equal(await toggle.count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_file', 'save_file', 'save_file'])
  assert.deepEqual(errors, [])
})

test('switching blocks resets the disclosure and distinguishes no evidence changes from an unavailable match', async t => {
  const other = 'function other() { stay() }'
  const { editor, toggle, result, added, replace, errors } = await setup(t, saved + '\n' + other)
  await replace(edited + '\n' + other)
  await toggle.click()
  await result.getByText(/No added or removed/).waitFor()
  await editor.getByText('read', { exact: true }).click()
  await result.waitFor({ state: 'hidden' })
  await toggle.click()
  await added.getByText('nextCall').waitFor()
  await replace('function renamed() { latest() }')
  await toggle.click()
  await result.getByText(/Can’t compare/).waitFor()
  assert.equal(await result.getByRole('button').count(), 0)
  assert.deepEqual(errors, [])
})

test('Python changes show source keywords and disclose omitted rows for each version', async t => {
  const body = prefix => ['def run():', ...Array.from({ length: 8 }, (_, i) => '    ' + prefix + i + '()')].join('\n')
  const { toggle, result, added, removed, replace, errors } = await setup(t, body('prior'), { path: '/project/read.py' })
  await replace(body('fresh'))
  await toggle.click()
  await added.waitFor()
  assert.equal(await added.getByRole('listitem').count(), 6)
  assert.equal(await removed.getByRole('listitem').count(), 6)
  assert.equal(await result.getByText('2 more omitted').count(), 2)
  assert.doesNotMatch(await result.innerText(), /prior7|fresh7/)
  await replace('def run():\n    raise ValueError()')
  await toggle.click()
  await added.getByRole('button', { name: 'Added raise ValueError(), current line 2' }).waitFor()
  assert.doesNotMatch(await result.innerText(), /throw/)
  assert.deepEqual(errors, [])
})

test('a delayed first comparison cannot reopen after edits and a failed save keeps the prior evidence', async t => {
  const { page, key, toggle, result, added, removed, replace, status, errors } = await setup(t)
  const module = '**/src/editor/blockChanges.ts*'
  const release = Promise.withResolvers()
  await page.route(module, async route => {
    await release.promise
    await route.continue()
  })
  await replace(edited)
  const requested = page.waitForRequest(module)
  await toggle.click()
  await requested
  await result.getByText('Comparing source evidence…').waitFor()
  await replace(edited.replace('nextCall', 'finalCall'))
  await result.waitFor({ state: 'hidden' })
  release.resolve()
  await page.evaluate(() => { window.conflict = true })
  await key('Control+s')
  await page.getByText(/File changed on disk/).waitFor()
  await status('Unsaved')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  await added.getByText('finalCall').waitFor()
  assert.match(await removed.innerText(), /oldCall/)
  assert.doesNotMatch(await result.innerText(), /nextCall/)
  assert.deepEqual(errors, [])
})
