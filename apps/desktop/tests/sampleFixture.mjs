import assert from 'node:assert/strict'
import { start } from './fixture.mjs'

export const focused = item => item.evaluate(node => node === document.activeElement)

export async function sample(t, width) {
  const app = await start(t, 'standalone', width, { defaultLevel: 1, fontSize: 14, blockSummaries: false },
    { mode: 'light', dark: {}, light: {} })
  const { page, editor, key } = app
  const launch = page.getByRole('button', { name: 'Explore sample' })
  const panel = page.getByRole('complementary', { name: 'Context' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light' && window.closeRequest)
  await page.evaluate(() => {
    window.copies = []
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) { window.copies.push(text) },
    } })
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
