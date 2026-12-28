import { start } from './fixture.mjs'

export const original = 'const current = 1\r\n'

export async function setup(t, { width = 960, readOnly = false } = {}) {
  const app = await start(t, original, width, { defaultLevel: 4, fontSize: 14 }, undefined, readOnly)
  const { page, key, editor, calls } = app
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.checks = []
    window.result = 'unchanged'
    window.disk = 'const external = 2\r\n'
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'open_file' && window.holdOpen) await new Promise(resolve => { window.finishOpen = resolve })
      if (cmd !== 'check_active_disk' && cmd !== 'read_active_disk') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'read_active_disk') return window.disk
      if (window.holdCheck) return new Promise(resolve => window.checks.push(resolve))
      if (window.result === 'reject') throw 'Check failed'
      return window.result
    }
  })
  const focus = (result, count = 1) => page.evaluate(({ result, count }) => {
    window.result = result
    for (let i = 0; i < count; i++) window.events['tauri://focus']({ event: 'tauri://focus' })
  }, { result, count })
  const check = async () => {
    await key('Control+k')
    await page.getByLabel('Search commands').fill('Check for external changes')
    await page.getByRole('option', { name: /Check for external changes/ }).waitFor()
    await key('Enter')
  }
  const notice = page.locator('.recovery')
  const requests = async () => (await calls()).filter(([cmd]) => cmd === 'check_active_disk')
  const hold = () => page.evaluate(() => { window.holdCheck = true })
  const release = result => page.evaluate(result => {
    window.holdCheck = false
    window.checks.shift()(result)
  }, result)
  await focus('missing')
  await key('Control+o')
  await editor.waitFor()
  return { ...app, notice, focus, check, requests, hold, release }
}
