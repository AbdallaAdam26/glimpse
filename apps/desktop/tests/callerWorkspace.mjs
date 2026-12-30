import { start } from './fixture.mjs'

export async function callerWorkspace(t, width, current, sources, specifier, duplicate) {
  const app = await start(t, sources[current], width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, editor, calls } = app
  await page.evaluate(({ sources, current, specifier, duplicate }) => {
    window.root = { id: 'root', name: 'project' }
    window.sources = sources
    window.pending = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'workspace_files') return { files: [current], truncated: false }
      if (cmd === 'load_notes') return { revision: 'abc', notes: [] }
      if (cmd === 'open_workspace_file') {
        if (window.failOpen) throw 'Caller unavailable'
        return { path: '/project/' + args.relativePath, text: window.sources[args.relativePath] }
      }
      if (window.hold === cmd) await new Promise(resolve => window.pending.push(resolve))
      if (cmd === 'open_workspace_caller') {
        if (window.failOpen) throw 'Caller unavailable'
        if (args.id !== 'root' || args.path !== '/project/' + current || args.specifier !== specifier ||
          args.relativePath === window.denied) throw 'Import no longer resolves'
        const text = window.sources[args.relativePath]
        if (text !== args.reviewed) throw 'Caller changed since review'
        return { path: '/project/' + args.relativePath, text }
      }
      if (cmd === 'search_workspace') {
        if (window.failSearch) throw 'Workspace unavailable'
        const matches = (window.paths ?? [...Object.keys(window.sources), duplicate]).map(relativePath =>
          ({ relativePath, line: 1, column: 1, preview: 'search-only' }))
        return { matches, truncated: !!window.truncated, skipped: window.skipped ?? 0 }
      }
      if (cmd === 'peek_workspace_file' || cmd === 'read_workspace_reference') {
        const text = window.sources[args.relativePath]
        if (text === undefined) throw 'Unreadable'
        return { relativePath: window.returnedPath ?? args.relativePath, text }
      }
      if (cmd === 'verify_workspace_import') {
        if (window.verifyError) throw 'Cannot check'
        return args.specifier === specifier && args.relativePath !== window.denied
      }
      throw Error(cmd)
    }
  }, { sources, current, specifier, duplicate })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const find = panel.getByRole('button', { name: 'Find workspace callers' })
  const results = panel.getByRole('region', { name: 'Workspace callers' })
  const requests = async name => (await calls()).filter(([cmd]) => cmd === name).map(([, args]) => args)
  await key('Control+p')
  await page.getByRole('option').first().click()
  await editor.waitFor()
  await key('F8')
  await find.waitFor()
  return { ...app, panel, find, results, requests }
}
