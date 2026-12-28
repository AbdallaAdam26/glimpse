export async function folders(page) {
  await page.evaluate(() => {
    window.root = { name: 'project', id: 'opaque-42' }
    const entry = (relativePath, directory = false) => ({
      name: relativePath.split('/').at(-1), relativePath, directory,
    })
    window.listings = {
      '': { entries: [entry('src', true), entry('README.md')], truncated: true },
      src: { entries: [entry('src/lib', true), entry('src/index.ts')], truncated: false },
      'src/lib': { entries: [], truncated: false },
    }
    const fileInvoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_notes') return { revision: 'local', notes: [] }
      if (cmd === 'load_workspace_level') return fileInvoke(cmd, args)
      if (!cmd.includes('workspace')) return fileInvoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') {
        if (window.pickerError) throw 'Picker unavailable'
        return window.root
      }
      if (cmd === 'search_workspace') {
        if (window.delaySearch) return new Promise(resolve => { window.releaseSearch = resolve })
        return { matches: [], skipped: 0, truncated: false }
      }
      if (cmd === 'workspace_overview') {
        if (window.overviewError) throw 'Unavailable'
        if (window.delayGuide) return new Promise(resolve => { window.releaseGuide = resolve })
        return window.guide ?? { paths: [], readme: null, skipped: 0, truncated: false }
      }
      if (cmd === 'list_workspace') {
        if (window.listError) throw 'Folder unavailable'
        if (window.delayPath === args.relativePath) return new Promise(resolve => { window.release = resolve })
        return window.listings[args.relativePath]
      }
      if (cmd === 'open_workspace_file') {
        if (window.fileError) throw 'Unreadable file'
        if (window.delayFile) await new Promise(resolve => { window.finishOpen = resolve })
        return { path: '/actual/' + args.relativePath, text: 'loaded' }
      }
      throw Error(cmd)
    }
  })
  return page.getByRole('dialog', { name: 'Browse folder' })
}
