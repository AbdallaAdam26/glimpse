import assert from 'node:assert/strict'
import { openReader } from './readerFixture.mjs'

export async function openBlockPicker(t, text, locked = false, path = '/tmp/read.ts') {
  const app = await openReader(t, path, text, locked)
  const { page, command } = app
  const dialog = page.getByRole('dialog', { name: 'Block summaries' })
  const mode = name => dialog.getByRole('radio', { name, exact: true })
  const input = dialog.getByRole('combobox')
  const rows = dialog.getByRole('option')
  async function browse() {
    await command('Browse block summaries')
    await rows.first().waitFor()
    assert.ok(await input.evaluate(node => node === document.activeElement))
  }
  return { ...app, browse, dialog, mode, input, rows }
}
