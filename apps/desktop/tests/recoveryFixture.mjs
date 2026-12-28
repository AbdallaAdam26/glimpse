import { start } from './fixture.mjs'

export const original = 'const now = 1\r\n// last\n'
export const prior = 'const prior = 2\r// old\r\n'

export async function setup(t, { text = null, readOnly = false, delay, source = original } = {}) {
  const app = await start(t, source, 360, { defaultLevel: 4, fontSize: 14 }, undefined, readOnly)
  const { page, key, click, editor } = app
  await page.clock.install({ time: new Date('2025-01-01T12:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T12:00:10Z'))
  await page.evaluate(({ text, delay }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.drafts = []
    window.delayDraft = delay
    window.record = { revision: 'v1', text, savedAt: text === null ? null : 1700000000000 }
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_recovery')) return invoke(cmd, args)
      window.drafts.push([cmd, structuredClone(args)])
      const snapshot = window.record
      if (cmd === window.delayDraft) await new Promise(resolve => { window.resumeDraft = resolve })
      if (cmd === 'load_recovery') return snapshot
      if (window.record.revision !== args.revision) throw 'Stale revision'
      const clear = cmd === 'clear_recovery'
      window.record = { revision: args.revision + '+', text: clear ? null : args.text, savedAt: clear ? null : 1700000001000 }
      return window.record
    }
  }, { text, delay })
  await key('Control+o')
  await editor.waitFor()
  await page.waitForFunction(() => window.drafts.length > 0)
  const view = page.getByRole('dialog', { name: 'Recovery draft', exact: true })
  const preview = view.getByLabel('Recovery draft preview')
  const drafts = () => page.evaluate(() => window.drafts)
  async function review() {
    await click('History')
    await click('Recovery draft')
    await view.waitFor()
  }
  async function enable() {
    await review()
    await click('Enable recovery')
    await click('Close')
    await editor.focus()
  }
  return { ...app, view, preview, drafts, review, enable, advance: (ms = 2000) => page.clock.fastForward(ms) }
}
