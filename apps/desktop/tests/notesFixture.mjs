import { launch } from './fixture.mjs'

export const source = 'function read() {\n  return value\n}\nfunction write() { save() }'

export async function setup(t, width = 1000, text = source) {
  const app = await launch(t, text, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key } = app
  await page.evaluate(() => {
    window.stored = { revision: 'opaque:v1', notes: [] }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_notes')) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') {
        if (window.badLoad) throw 'Unavailable'
        if (window.delayLoad) return new Promise(resolve => { window.finishLoad = resolve })
        return structuredClone(window.stored)
      }
      if (cmd !== 'save_notes') throw Error(cmd)
      if (window.delayNotes) await new Promise(resolve => { window.finishNotes = resolve })
      if (window.failNotes) throw window.noteError ?? 'Disk full'
      if (args.revision !== window.stored.revision) throw 'Notes changed elsewhere'
      window.stored = { revision: crypto.randomUUID(), notes: args.notes }
      return structuredClone(window.stored)
    }
  })
  const panel = page.getByRole('complementary', { name: 'Notes' })
  const body = panel.getByRole('textbox', { name: 'Note text' })
  const add = panel.getByRole('button', { name: /^New · L/ })
  const stored = () => page.evaluate(() => window.stored.notes)
  async function create(value = 'Review', kind = 'note') {
    await add.click()
    await panel.getByLabel('Kind').selectOption(kind)
    await body.fill(value)
    await key('Control+Enter')
    await body.waitFor({ state: 'hidden' })
  }
  return { ...app, panel, body, add, create, stored }
}
