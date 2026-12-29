import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { start } from './fixture.mjs'

const source = await readFile(new URL('../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
const focused = item => item.evaluate(node => node === document.activeElement)

async function sample(t, width) {
  const app = await start(t, 'standalone', width, { defaultLevel: 1, fontSize: 14, blockSummaries: false },
    { mode: 'light', dark: {}, light: {} })
  const { page, editor, key } = app
  const launch = page.getByRole('button', { name: 'Explore sample' })
  const panel = page.getByRole('complementary', { name: 'Context' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light' && window.closeRequest)
  await page.evaluate(() => {
    window.sampleCalls = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (command, args) => {
      window.sampleCalls.push(command)
      return invoke(command, args)
    }
  })
  const requests = () => page.evaluate(() => window.sampleCalls)
  assert.ok(await page.evaluate(() => !performance.getEntriesByType('resource').some(entry =>
    /session\.ts\?raw|editor\/Editor\.tsx/.test(entry.name))))
  await launch.focus()
  await key('Enter')
  await page.getByText('Sample · Read-only', { exact: true }).waitFor()
  const summaries = editor.locator('.glimpse-file-summary')
  await summaries.nth(2).waitFor()
  assert.equal(await summaries.count(), 3)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.ok(await focused(editor))
  const active = editor.locator('.cm-activeLine')
  assert.match(await active.innerText(), /function validateSession/)
  return { ...app, launch, panel, active, summaries, requests }
}

test('sample uses local Context, branch evidence and folded source without native actions', async t => {
  const { page, editor, key, click, panel, active, launch, requests, errors } = await sample(t, 1140)
  await key('F8')
  await panel.getByRole('button', { name: 'Show validateSession at line 6' }).waitFor()
  assert.equal(await panel.getByText('Review AI access').count(), 0)
  await click('Diagram')
  await click('Flow')
  const flow = panel.getByRole('region', { name: 'Branch flow for validateSession' })
  await flow.getByRole('button', { name: 'const expiry = session.expiresAt, line 10' }).press('Enter')
  await key('Tab')
  await key('Enter')
  assert.equal(await active.innerText(), source.split('\n')[9])
  assert.ok(await focused(editor))
  await click('Evidence')
  await click('Preview context')
  await panel.getByLabel('Copy limit').selectOption('8')
  await key('Escape')
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  await click('Source')
  await key('Escape')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), source.split('\n'))
  await click('Close sample')
  await launch.waitFor()
  assert.ok(await focused(launch))
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('narrow sample keeps keyboard navigation local and restores startup shortcuts and preferences', async t => {
  const { page, editor, key, summaries, panel, launch, requests, errors } = await sample(t, 320)
  assert.ok(await page.locator('.sample-bar').evaluate(node => node.clientHeight < 56 && document.body.scrollWidth <= innerWidth))
  assert.ok(await page.locator('.glimpse-tools').evaluate(node => node.clientHeight < 48))
  await key('x')
  for (const shortcut of ['Control+o', 'Control+Shift+o', 'Control+p', 'Control+k', 'Control+s', 'Control+n',
    'Control+Shift+f', 'Control+t', 'Meta+p', 'Meta+o', 'F9']) await key(shortcut)
  assert.equal(await page.locator('dialog[open]').count(), 0)
  assert.ok(await focused(editor))
  await summaries.first().focus()
  await key('ArrowDown')
  await key('ArrowDown')
  await key('Enter')
  await panel.getByRole('button', { name: 'Show readCache at line 15' }).waitFor()
  await panel.getByText('Trade-offs', { exact: true }).press('Space')
  await panel.getByRole('button', { name: /Malformed input can make JSON.parse throw/ }).waitFor()
  assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  await key('ControlOrMeta+f')
  await page.locator('.cm-search').waitFor()
  await key('Escape')
  await page.locator('.cm-search').waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await key('Escape')
  await launch.waitFor()
  assert.ok(await focused(launch))
  assert.deepEqual(await requests(), [])
  await key('Control+o')
  await page.locator('.glimpse-editor[data-reading-level="1"]').waitFor()
  assert.equal(await summaries.count(), 0)
  assert.deepEqual(errors, [])
})
