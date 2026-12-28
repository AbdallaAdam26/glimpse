import assert from 'node:assert/strict'
import test from 'node:test'
import { callerWorkspace } from './callerWorkspace.mjs'

const target = 'export function run() {}'
const caller = 'import { run as go } from "./lib"\r\ngo()'
const relativePath = 'client.ts'
const review = { id: 'root', path: '/project/lib.ts', relativePath }
const command = 'open_workspace_caller'

async function lookup(t) {
  const app = await callerWorkspace(t, 940, 'lib.ts', { 'lib.ts': target, [relativePath]: caller }, './lib', relativePath)
  await app.find.click()
  const site = app.results.locator('.source-link')
  await site.waitFor()
  return { ...app, site }
}

test('primary caller review rejects changed bindings, non-calls, moved paths and oversized UTF-8 before activation', async t => {
  const { page, site, results, requests, editor, errors } = await lookup(t)
  const initial = await editor.elementHandle()
  for (const [text, path] of [
    [caller.replace('run as', 'other as')],
    [caller.replace('./lib', './alt')],
    [caller.replace('go()', 'go.value')],
    [caller, 'other.ts'],
    [caller + '\n//' + '🌙'.repeat(131072)],
  ]) {
    await page.evaluate(({ text, path }) => {
      window.sources['client.ts'] = text
      window.returnedPath = path
    }, { text, path })
    await site.press('Enter')
    await results.getByRole('alert').filter({ hasText: text.length > 131072 ? /512 KiB/ : /no longer matches/ }).waitFor()
  }
  assert.deepEqual(await requests('read_workspace_reference'), Array(5).fill(review))
  assert.deepEqual(await requests(command), [])
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.ok(await initial.evaluate(node => node.isConnected))
  assert.deepEqual(errors, [])
})

test('changes between review and activation or revoked resolution keep the session and never fall back', async t => {
  const { page, site, results, requests, editor, errors } = await lookup(t)
  const fresh = caller + '\r\n// fresh'
  await page.evaluate(text => {
    window.sources['client.ts'] = text
    window.hold = 'open_workspace_caller'
  }, fresh)
  await site.press('Enter')
  await page.waitForFunction(() => window.pending.length === 1)
  assert.deepEqual(await requests(command), [{ ...review, specifier: './lib', reviewed: fresh }])
  await page.evaluate(() => {
    window.sources['client.ts'] += ' changed'
    window.hold = ''
    window.pending.shift()()
  })
  await results.getByText(/Caller changed since review/).waitFor()
  await page.evaluate(() => { window.denied = 'client.ts' })
  await site.press('Enter')
  await results.getByText(/Import no longer resolves/).waitFor()
  assert.equal(await editor.innerText(), target)
  assert.equal((await requests('open_workspace_file')).length, 1)
  await page.evaluate(() => { window.denied = null })
  await site.press('Enter')
  await page.getByLabel('/project/client.ts', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'go')
  assert.match(await editor.innerText(), /fresh changed/)
  assert.deepEqual(errors, [])
})

test('editing the export during a held reread cancels the primary switch and preserves undo', async t => {
  const { page, site, requests, editor, status, key, click, errors } = await lookup(t)
  await page.evaluate(() => { window.hold = 'read_workspace_reference' })
  await site.press('Enter')
  await page.waitForFunction(() => window.pending.length === 1)
  await editor.focus()
  await key('End')
  await page.keyboard.insertText(' // keep')
  await status('Unsaved')
  await site.waitFor({ state: 'detached' })
  await page.evaluate(() => window.pending.shift()())
  assert.deepEqual(await requests(command), [])
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.match(await editor.innerText(), /keep/)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})
