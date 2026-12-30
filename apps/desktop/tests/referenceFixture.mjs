import { initialLoad, start } from './fixture.mjs'

const path = '/project/api.ts'
const source = "import { helper as work } from './lib'\nexport function run() { return work() }"
const definition = 'export function helper() { return 7 }'
const caller = 'import { run as exec } from "./api"\r\n"🌙";\texec(); exec()'
const link = region => region.getByRole('button', { name: /Open in reference/ })

export async function openReferenceWorkspace(t, width, relativePath, text, target) {
  const app = await start(t, text, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls, click } = app
  await page.evaluate(({ relativePath, target, caller }) => {
    window.definition = target
    window.caller = caller
    window.verified = true
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return { id: 'root', name: 'project' }
      if (cmd === 'workspace_files') return { files: [relativePath], truncated: false }
      if (cmd === 'open_workspace_file') return { ...window.next, path: '/project/' + relativePath }
      if (cmd === 'search_workspace') return { matches: [{ relativePath: 'user.ts' }], truncated: false, skipped: 0 }
      if (window.delay === cmd) await new Promise(resolve => { window.release = resolve })
      if (cmd === 'resolve_workspace_imports') return window.batch
      if (cmd === 'peek_workspace_import') return window.definition
      if (cmd === 'peek_workspace_file' || cmd === 'read_workspace_reference') {
        return { relativePath: 'user.ts', text: window.caller }
      }
      if (cmd === 'verify_workspace_import') return window.verified
      throw Error(cmd)
    }
  }, { relativePath, target, caller })
  const requests = async cmd => (await calls()).filter(([name]) => name === cmd).map(([, args]) => args)
  const primary = page.locator('.source-pane .cm-content')
  const pane = page.getByRole('region', { name: 'Read-only reference' })
  const reference = pane.locator('.cm-content')
  const peek = page.getByRole('region', { name: 'Imported source' })
  const results = page.getByRole('region', { name: 'Workspace callers' })
  async function selected() {
    await page.waitForFunction(() => {
      const selection = getSelection()
      return !selection.isCollapsed && document.querySelector('#reference .cm-content')?.contains(selection.anchorNode)
    })
    return page.evaluate(() => getSelection().toString())
  }
  const refresh = () => pane.getByRole('button', { name: 'Refresh' }).click()
  async function scan() {
    await click('Find workspace callers')
    await results.getByText('2 verified calls').waitFor()
  }
  await key('Control+p')
  await page.getByRole('option').first().click()
  await primary.waitFor(initialLoad)
  return { ...app, requests, primary, pane, reference, peek, results, selected, refresh, scan }
}

async function setup(t, width = 1200, offset = 0) {
  const app = await openReferenceWorkspace(t, width, 'api.ts', source, { relativePath: 'lib.ts', text: definition })
  const { key, page } = app
  await key('ArrowDown')
  for (let i = 0; i < offset; i++) await key('ArrowRight')
  await key('F8')
  await page.getByRole('button', { name: 'Peek work' }).waitFor()
  return app
}

export { setup, link, path, source, definition, caller }
