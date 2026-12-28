import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, hit } from './workspaceSearchFixture.mjs'

const report = (...matches) => ({ matches, truncated: false, skipped: 0 })
const request = { id: 'opaque', query: 'Target' }

async function open(t) {
  const app = await setup(t, false, 320)
  const { page, dialog, input, key } = app
  await key('Control+Shift+f')
  await input.fill(request.query)
  const path = dialog.getByRole('textbox', { name: 'Path contains' })
  const respond = (...matches) => page.evaluate(response => { window.response = response }, report(...matches))
  return { ...app, path, respond }
}

test('keyboard path filtering stays case sensitive alongside both text options and opens the exact hit', async t => {
  const { page, dialog, input, path, key, options, scans, respond, opens, errors } = await open(t)
  const match = { ...hit, matched: 'Target' }
  await respond({ ...match, relativePath: 'SRC/main.ts' }, match)
  await input.fill('target')
  await dialog.getByLabel('Ignore case').check()
  await dialog.getByLabel('Whole word').check()
  await key('Tab')
  assert.ok(await path.evaluate(el => el === document.activeElement))
  await page.keyboard.type('src/')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  await dialog.getByText(/1 matching line · Partial results/).waitFor()
  assert.match(await options.innerText(), /src\/main.ts/)
  assert.ok(await input.evaluate(el => el === document.activeElement))
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await scans(), [['search_workspace', {
    id: request.id, query: 'target', pathContains: 'src/', ignoreCase: true, wholeWord: true,
  }]])
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => getSelection().toString() === 'Target')
  assert.deepEqual(await opens(), [['open_workspace_file', { id: request.id, relativePath: hit.relativePath }]])
  await key('Control+Shift+f')
  assert.equal(await path.inputValue(), '')
  assert.deepEqual(errors, [])
})

test('literal filters preserve spaces, invalidate stale replies and omit only the empty string', async t => {
  const { page, dialog, input, path, options, scans, respond, errors } = await open(t)
  await page.evaluate(() => { window.slow = true })
  await path.fill('.rs')
  await path.press('Enter')
  await page.waitForFunction(() => !!window.finishSearch)
  const literal = ' ../*.rs '
  await path.fill(literal)
  await page.evaluate(() => { window.slow = false })
  assert.equal((await scans()).length, 1)
  await respond(hit, { ...hit, relativePath: 'abc' + literal + 'xyz' })
  await path.press('Enter')
  await dialog.getByText(/1 matching line · Partial results/).waitFor()
  await page.evaluate(result => window.finishSearch(result), report({ ...hit, relativePath: 'old.rs' }))
  assert.match(await options.innerText(), /abc.*xyz/)
  await path.fill(' ')
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  assert.equal(await options.count(), 0)
  await respond(hit)
  await path.press('Enter')
  await dialog.getByText(/No matches · Partial results/).waitFor()
  await path.fill('')
  await path.press('Enter')
  await dialog.getByText('1 matching line', { exact: true }).waitFor()
  assert.deepEqual((await scans()).map(([, args]) => args), [
    { ...request, pathContains: '.rs' }, { ...request, pathContains: literal }, { ...request, pathContains: ' ' }, request,
  ])
  assert.deepEqual(errors, [])
})

test('path validation rejects invalid Unicode, null, pasted line breaks and over-limit bytes before IPC', async t => {
  const { path, dialog, scans, errors } = await open(t)
  const limit = '🌙'.repeat(32)
  await path.fill(limit + 'a')
  await path.press('Enter')
  await dialog.getByText(/128 UTF-8 bytes/).waitFor()
  assert.equal(await path.getAttribute('aria-invalid'), 'true')
  await path.fill('')
  for (const value of ['a\rb', 'a\nb', 'a\0b', '\ud800']) {
    const prevented = await path.evaluate((el, codes) => {
      const data = new DataTransfer()
      data.setData('text/plain', String.fromCharCode(...codes))
      return !el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    }, value.split('').map(char => char.charCodeAt(0)))
    assert.ok(prevented)
    await dialog.getByRole('alert').waitFor()
  }
  assert.deepEqual(await scans(), [])
  await path.fill(limit)
  await path.press('Enter')
  await dialog.getByText(/No matches · Partial results/).waitFor()
  assert.deepEqual(await scans(), [['search_workspace', { ...request, pathContains: limit }]])
  assert.deepEqual(errors, [])
})
