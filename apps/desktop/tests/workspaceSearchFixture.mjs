import { launch, start } from './fixture.mjs'

const sample = 'first\r\nconst second = `\r\t🌙 Target and Target\nlast`'
export const hit = { relativePath: 'src/main.ts', line: 3, column: 5, preview: '\t🌙 Target and Target' }
const other = { relativePath: 'other.txt', line: 1, column: 1, preview: 'Target <b>word</b>' }

export async function setup(t, existing = false, width = 920, source = sample) {
  const app = await (existing ? launch : start)(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(({ source, hit, other }) => {
    window.root = { id: 'opaque', name: 'project' }
    window.response = { matches: [other, hit], truncated: true, skipped: 2 }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'workspace_files') return { files: [hit.relativePath], truncated: false }
      if (cmd === 'load_notes') return { revision: 'notes', notes: [] }
      if (cmd === 'search_workspace') {
        if (window.slow) return new Promise(resolve => { window.finishSearch = resolve })
        if (window.fail) throw 'Folder unavailable'
        return structuredClone(window.response)
      }
      if (cmd === 'open_workspace_file') {
        if (window.unreadable) throw 'File no longer available'
        return { path: '/' + window.root.name + '/' + args.relativePath, text: args.relativePath === hit.relativePath ? source : other.preview }
      }
      throw Error(cmd)
    }
  }, { source, hit, other })
  const dialog = page.getByRole('dialog', { name: 'Find in Files' })
  const input = dialog.getByRole('combobox')
  const options = dialog.getByRole('option')
  const scans = async () => (await calls()).filter(([cmd]) => cmd === 'search_workspace')
  const opens = async () => (await calls()).filter(([cmd]) => cmd === 'open_workspace_file')
  async function search() {
    await key('Control+Shift+f')
    await input.fill('Target')
    await key('Enter')
    await options.first().waitFor()
  }
  return { ...app, dialog, input, options, search, scans, opens }
}
