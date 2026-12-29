import { initialLoad, start } from './fixture.mjs'

export const a = 'src/main.ts'
export const b = 'tests/main.ts'
const text = 'const Target = 1\nconst title = "🌙 Moon"\nconst end = 3'
export const focused = locator => locator.evaluate(node => document.activeElement === node)

export async function setup(t, width = 960) {
  const app = await start(t, 'direct', width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(({ a, b, text }) => {
    window.root = { id: 'project', name: 'project' }
    window.files = { [a]: text, [b]: 'const other = 2' }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'workspace_files') return { files: Object.keys(window.files), truncated: false }
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'load_notes') return { revision: 'v1', notes: [] }
      if (cmd === 'search_workspace') return {
        matches: [{ relativePath: a, line: 1, column: 7, preview: 'const Target = 1' }], truncated: false, skipped: 0,
      }
      if (cmd === 'open_workspace_file') {
        if (window.delay) await new Promise(resolve => { window.finish = resolve })
        if (window.failure) throw window.failure
        return { path: '/' + args.id + '/' + args.relativePath, text: window.files[args.relativePath] }
      }
      throw Error(cmd)
    }
  }, { a, b, text })
  const row = page.getByRole('navigation', { name: 'Pinned files' })
  const pin = path => row.getByRole('button', { name: path, exact: true })
  const opens = async () => (await calls()).filter(([cmd]) => cmd === 'open_workspace_file')
  async function quick(path) {
    const firstMount = await page.locator('main.start').isVisible()
    await key('Control+p')
    await page.getByRole('option', { name: path, exact: true }).click()
    await page.getByRole('dialog', { name: 'Quick Open' }).waitFor({ state: 'hidden' })
    await page.getByLabel('/project/' + path, { exact: true }).waitFor(firstMount ? initialLoad : undefined)
  }
  async function toggle(pinned = false) {
    await key('Control+k')
    const command = (pinned ? 'Unpin' : 'Pin') + ' current file'
    await page.getByRole('combobox').fill(command)
    await page.getByRole('option').getByText(command, { exact: true }).waitFor()
    await key('Enter')
  }
  return { ...app, row, pin, opens, quick, toggle }
}
