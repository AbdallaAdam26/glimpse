import { start } from './fixture.mjs'

export async function symbolWorkspace(t, files, width = 900) {
  const app = await start(t, '', width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(files => {
    window.symbols = { files, truncated: false, skipped: 0 }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'open_workspace') return { id: 'root', name: 'project' }
      if (cmd === 'load_notes') return { revision: 'notes', notes: [] }
      if (cmd === 'workspace_symbol_candidates') {
        if (window.fail) throw 'Workspace unavailable'
        if (window.delay) return new Promise(resolve => { window.finishSymbols = resolve })
        return structuredClone(window.symbols)
      }
      if (cmd === 'open_workspace_file') {
        if (window.blocked) throw 'File excluded'
        return { path: '/project/' + args.relativePath, text: files.find(file => file.relativePath === args.relativePath).text }
      }
      throw Error(cmd)
    }
  }, files)
  const dialog = page.getByRole('dialog', { name: 'Find Workspace Symbols' })
  const input = dialog.getByRole('combobox', { name: 'Symbol name' })
  const options = dialog.getByRole('listbox', { name: 'Matching declarations' }).getByRole('option')
  async function search(query = 'read') {
    await key('Control+t')
    await input.fill(query)
    await key('Enter')
    await options.first().waitFor()
  }
  const scans = async () => (await calls()).filter(([cmd]) => cmd === 'workspace_symbol_candidates')
  return { ...app, dialog, input, options, search, scans }
}
