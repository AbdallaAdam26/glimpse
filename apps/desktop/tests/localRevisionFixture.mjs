import { start } from './fixture.mjs'

export const original = 'const current = 1\r\n// end\n'
export const previous = 'const previous = "📚"\r// saved\r\n// end\n'

export async function setup(t, { texts = [previous], width = 900, source = original, locked = false } = {}) {
  const app = await start(t, source, width, { defaultLevel: 4, fontSize: 14 }, undefined, locked)
  const { page, click, key, editor, calls } = app
  await page.evaluate(texts => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    let serial = 0
    const make = text => ({ id: 'entry-' + ++serial, savedAt: 1700000000000, size: new TextEncoder().encode(text).length, text })
    window.local = { revision: 'opaque', rows: texts.map(make) }
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('_local_revision')) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      const record = window.local
      if (args.revision !== record.revision && cmd !== 'list_local_revisions') throw 'Stale revision'
      if (cmd === 'read_local_revision') {
        const row = record.rows.find(item => item.id === args.id)
        if (window.slowId === args.id) await new Promise(resolve => { window.release = resolve })
        return row.text
      }
      if (cmd === 'save_local_revision') record.rows.unshift(make(args.text))
      if (cmd === 'delete_local_revision') record.rows = record.rows.filter(row => row.id !== args.id)
      if (cmd !== 'list_local_revisions') record.revision += '+'
      return { revision: record.revision, entries: record.rows.map(({ id, savedAt, size }) => ({ id, savedAt, size })) }
    }
  }, texts)
  await key('Control+o')
  await editor.waitFor()
  const view = page.getByRole('dialog', { name: 'Local revisions', exact: true })
  const preview = view.getByLabel('Local revision preview')
  const select = view.getByRole('combobox', { name: 'Local revision' })
  const writes = async () => (await calls()).filter(([cmd]) => /^(save|delete|clear)_/.test(cmd))
  const open = async () => {
    await click('History')
    await click('Local revisions')
    await view.waitFor()
  }
  return { ...app, view, preview, select, writes, open }
}
