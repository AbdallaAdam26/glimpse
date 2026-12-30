import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

export const initialLoad = { timeout: 12000 }

export async function start(t, text, width, preferences, appearance, sourceMode = false) {
  const server = await createServer({ server: { port: 0, hmr: false } })
  t.after(() => server.close())
  await server.listen()
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width, height: 540 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const path = '/tmp/example.ts'
  await page.addInitScript(({ file, preferences, appearance, sourceMode }) => {
    window.modeCalls = []
    window.appearances = []
    window.preferences = []
    window.next = file
    window.calls = []
    window.isTauri = true
    const callbacks = []
    window.events = {}
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener(event) { delete window.events[event] },
    }
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' } },
      transformCallback(fn) { return callbacks.push(fn) },
      async invoke(cmd, args) {
        if (cmd === 'plugin:event|listen') {
          const callback = callbacks[args.handler - 1]
          window.events[args.event] = callback
          if (args.event === 'tauri://close-requested') window.closeRequest = callback
          return args.handler
        }
        if (cmd === 'plugin:event|unlisten') return
        if (cmd === 'plugin:window|destroy') { window.destroyed = true; return }
        if (cmd.endsWith('_source_read_only')) {
          window.modeCalls.push([cmd, args])
          if (cmd === 'get_source_read_only') {
            if (sourceMode === 'pending') return new Promise(resolve => { window.finishGet = resolve })
            return sourceMode
          }
          if (window.delayMode) return new Promise(resolve => { window.finishMode = resolve })
          if (window.failMode) throw 'Unavailable'
          return args.readOnly
        }
        if (cmd.endsWith('_appearance')) {
          window.appearances.push([cmd, args])
          if (cmd === 'load_appearance') {
            if (appearance === 'reject') throw 'Unavailable'
            return appearance ?? { mode: 'dark', dark: {}, light: {} }
          }
          if (window.delayAppearance) await new Promise(resolve => { window.finishAppearance = resolve })
          if (window.failAppearance) throw 'Unavailable'
          return
        }
        if (cmd.endsWith('_reader_settings')) {
          window.preferences.push([cmd, args])
          if (cmd === 'load_reader_settings') {
            if (preferences === 'pending') return new Promise(resolve => { window.loaded = resolve })
            if (preferences === 'reject') throw 'Unreadable'
            return preferences
          }
          if (window.waitForSave) await new Promise(resolve => { window.saved = resolve })
          if (window.failSave) throw 'Storage unavailable'
          return
        }
        if (cmd === 'load_workspace_level') return { revision: 'initial', level: null }
        if (cmd === 'load_recovery') return { revision: 'empty', text: null, savedAt: null }
        window.calls.push([cmd, args])
        if (cmd === 'open_file') return window.next
        if (cmd === 'list_history') return window.entries ?? []
        if (cmd === 'read_history') {
          if (args.id === 'slow') return new Promise(resolve => { window.finishRead = resolve })
          if (args.id === 'missing') throw 'Revision unavailable'
          return '<b>previous</b>'
        }
        if (cmd === 'save_file') {
          if (window.conflict) throw 'File changed on disk'
          if (window.delay) await new Promise(resolve => { window.finish = resolve })
          return
        }
        throw Error(cmd)
      },
    }
  }, { file: { path, text }, preferences, appearance, sourceMode })
  await page.goto(server.resolvedUrls.local[0], initialLoad)
  const key = value => page.keyboard.press(value)
  const click = async name => {
    const target = name === 'Outline' ? page.locator('.filebar [aria-controls=outline]') : page.getByRole('button', { name, exact: true })
    if (['History', 'Folder'].includes(name) && !await target.isVisible()) {
      await page.getByRole('button', { name: 'File menu', exact: true }).click()
    }
    await target.click()
  }
  const status = value => page.locator('.status').getByText(value, { exact: true }).waitFor()
  const calls = () => page.evaluate(() => window.calls)
  const editor = page.locator('.cm-content')
  await page.locator('h1').waitFor(initialLoad)
  return { page, path, editor, key, click, status, calls, errors }
}

export async function launch(t, text, width = 440, preferences = { defaultLevel: 3, fontSize: 14 }, appearance) {
  const app = await start(t, text, width, preferences, appearance)
  const { key, editor } = app
  await key('Control+o')
  await editor.waitFor(initialLoad)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  return app
}
