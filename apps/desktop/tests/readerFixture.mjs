import assert from 'node:assert/strict'
import { initialLoad, start } from './fixture.mjs'

export async function openReader(t, path, text, locked = false) {
  const app = await start(t, text, 360, { defaultLevel: 4, fontSize: 14 }, undefined, locked)
  const { page, editor, key } = app
  const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name))
  assert.ok(!(await scripts()).some(url => /editor\/(Editor.tsx|languages.ts)|lang-python|lang-rust/.test(url)))
  await page.evaluate(path => { window.next.path = path }, path)
  await key('Control+o')
  await editor.waitFor(initialLoad)
  assert.ok((await scripts()).some(url => url.includes('editor/Editor.tsx')))
  const picker = page.getByRole('dialog', { name: 'Go to Symbol' })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  async function command(name) {
    await key('Control+k')
    await palette.getByRole('combobox').fill(name)
    await palette.getByRole('option').first().getByText(name, { exact: true }).waitFor()
    await key('Enter')
    await palette.waitFor({ state: 'hidden' })
  }
  return { ...app, command, picker, active: editor.locator('.cm-activeLine') }
}
