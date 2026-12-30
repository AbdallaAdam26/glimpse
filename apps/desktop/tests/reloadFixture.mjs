import { setup as direct } from './diskStatusFixture.mjs'
import { setup as folder } from './pinFixture.mjs'

export const reviewed = 'const external = 2\r\nconst last = 3\r'
export const relativePath = 'src/main.ts'

export async function reloadFixture(t, { workspace = false, readOnly = false } = {}) {
  const app = workspace ? await folder(t) : await direct(t, { width: 360, readOnly })
  const { page, key, calls, editor } = app
  if (workspace) await app.quick(relativePath)
  await editor.waitFor()
  await page.evaluate(text => {
    window.disk = text
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!['reload_active_file', 'read_active_disk', 'load_notes', 'save_notes'].includes(cmd)) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') return { revision: 'notes', notes: [] }
      if (cmd === 'save_notes') return new Promise(resolve => { window.finishNotes = () => resolve(args) })
      if (cmd === 'read_active_disk') {
        if (window.failRead) throw 'Not readable'
        return window.disk
      }
      if (window.pause) await new Promise(resolve => { window.release = resolve })
      if (window.rejectReload) throw 'Workspace file is no longer eligible'
      if (window.disk !== args.reviewed) throw 'File changed since review.'
      return { path: args.path, text: window.disk }
    }
  }, reviewed)
  const dialog = page.getByRole('dialog', { name: 'Compare with Disk' })
  const confirm = page.getByRole('dialog', { name: 'Reload from Disk?' })
  const reload = dialog.getByRole('button', { name: 'Reload from Disk' })
  const source = page.locator('#primary-source .cm-content')
  const reloads = async () => (await calls()).filter(([cmd]) => cmd === 'reload_active_file').map(([, args]) => args)
  async function command(name) {
    await key('Control+k')
    await page.getByLabel('Search commands').fill(name)
    await page.getByRole('option').getByText(name, { exact: true }).waitFor()
    await key('Enter')
  }
  async function compare() {
    await command('Compare with Disk')
    await dialog.waitFor()
  }
  return { ...app, dialog, confirm, reload, source, reloads, command, compare }
}
