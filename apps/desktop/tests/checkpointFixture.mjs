import { start } from './fixture.mjs'

export const original = 'const now = 1\r\n// last\n'
export const draft = 'const old = "🌙"\r// second\r\n// third\n'

export async function setup(t, { text = null, width = 980, readOnly = false, source = original } = {}) {
  const app = await start(t, source, width, { defaultLevel: 4, fontSize: 14 }, undefined, readOnly)
  const { page, key, click, editor, calls } = app
  await page.evaluate(text => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.record = { revision: 'opaque', text, savedAt: text === null ? null : 1700000000000 }
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_checkpoint')) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      const snapshot = window.record
      if (window.delay === cmd) await new Promise(resolve => { window.resume = resolve })
      if (window.fail === cmd) throw 'Storage unavailable'
      if (cmd === 'load_checkpoint') return snapshot
      if (window.record.revision !== args.revision) throw 'Stale revision'
      const clear = cmd === 'clear_checkpoint'
      window.record = { revision: args.revision + '+', text: clear ? null : args.text, savedAt: clear ? null : 1700000001000 }
      return window.record
    }
  }, text)
  await key('Control+o')
  await editor.waitFor()
  const view = page.getByRole('dialog', { name: 'Local checkpoint', exact: true })
  const preview = view.getByLabel('Checkpoint preview')
  const restore = view.getByRole('button', { name: 'Restore to editor' })
  const writes = async () => (await calls()).filter(([cmd]) => /^(save|clear)_/.test(cmd))
  async function open() {
    await click('History')
    await click('Local checkpoint')
    await view.waitFor()
  }
  return { ...app, view, preview, restore, writes, open }
}
