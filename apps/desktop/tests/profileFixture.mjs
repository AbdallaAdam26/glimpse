export async function store(page, profiles) {
  await page.evaluate(profiles => {
    window.record = { revision: '0', profiles }
    window.profileCalls = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_reader_profiles') && !cmd.endsWith('_reader_profile')) return invoke(cmd, args)
      window.profileCalls.push([cmd, structuredClone(args)])
      if (cmd.endsWith('_reader_profile')) {
        if (window.delayDialog) await new Promise(resolve => { window.finishDialog = resolve })
        if (window.failDialog) throw 'File unavailable'
        return structuredClone(cmd === 'import_reader_profile' ? window.incoming : window.exported)
      }
      if (cmd === 'load_reader_profiles') {
        const snapshot = structuredClone(window.record)
        if (window.delayRead) await new Promise(resolve => { window.resumeRead = resolve })
        return snapshot
      }
      if (window.delayWrite) await new Promise(resolve => { window.resumeWrite = resolve })
      if (args.revision !== window.record.revision) throw 'Stale revision'
      window.record = { revision: String(Number(args.revision) + 1), profiles: args.profiles }
      return structuredClone(window.record)
    }
  }, profiles)
  return () => page.evaluate(() => window.profileCalls)
}
