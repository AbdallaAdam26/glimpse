import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'

async function start(t, text, width, preferences) {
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
  await page.addInitScript(({ file, preferences }) => {
    window.preferences = []
    window.next = file
    window.calls = []
    window.isTauri = true
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' } },
      transformCallback(fn) { window.closeRequest = fn; return 1 },
      async invoke(cmd, args) {
        if (cmd === 'plugin:event|listen') return 1
        if (cmd === 'plugin:window|destroy') { window.destroyed = true; return }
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
  }, { file: { path, text }, preferences })
  await page.goto(server.resolvedUrls.local[0])
  const key = value => page.keyboard.press(value)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const status = value => page.locator('.status').getByText(value, { exact: true }).waitFor()
  const calls = () => page.evaluate(() => window.calls)
  const editor = page.locator('.cm-content')
  await page.locator('h1').waitFor()
  return { page, path, editor, key, click, status, calls, errors }
}

async function launch(t, text, width = 440, preferences = { defaultLevel: 3, fontSize: 14 }) {
  const app = await start(t, text, width, preferences)
  const { key, editor } = app
  await key('Control+o')
  await editor.waitFor()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  return app
}

test('file commands preserve unsaved edits and advance only confirmed writes', async t => {
  const text = 'const msg = "🌙"\r\n'
  const { page, path, editor, key, click, status, calls, errors } = await launch(t, text)
  await page.keyboard.type('x')
  await status('Unsaved')
  await page.evaluate(() => { void window.closeRequest({ event: 'tauri://close-requested' }) })
  await page.getByRole('dialog').waitFor()
  await key('Escape')
  assert.equal(await page.evaluate(() => !!window.destroyed), false)
  await page.evaluate(() => { window.delay = true })
  await key('Meta+s')
  await status('Saving…')
  await editor.focus()
  await key('ArrowLeft')
  await page.keyboard.type('y')
  await page.evaluate(() => window.finish())
  await status('Unsaved')
  await page.evaluate(() => { window.delay = false; window.conflict = true })
  await key('Control+s')
  await page.getByText(/File changed on disk/).waitFor()
  assert.deepEqual(await calls(), [
    ['open_file', {}],
    ['save_file', { path, original: text, text: 'x' + text }],
    ['save_file', { path, original: 'x' + text, text: 'yx' + text }],
  ])
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await status('Unsaved')
  await key('Control+o')
  await click('Cancel')
  assert.equal((await calls()).length, 3)
  await page.evaluate(() => { window.next = null })
  await key('Control+o')
  await click('Discard and open…')
  await status('Unsaved')
  assert.match(await editor.innerText(), /^yx/)
  await page.evaluate(() => { window.next = { path: window.calls[1][1].path, text: 'external' } })
  await key('Control+o')
  await click('Discard and open…')
  await status('Saved')
  await click('Undo')
  assert.equal(await editor.innerText(), 'external')
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 440)
  await page.evaluate(() => { window.conflict = false })
  await editor.focus()
  await page.keyboard.type('z')
  await click('Save')
  await status('Saved')
  assert.deepEqual((await calls()).at(-1), ['save_file', { path, original: 'external', text: 'zexternal' }])
  await page.evaluate(() => { void window.closeRequest({ event: 'tauri://close-requested' }) })
  await page.waitForFunction(() => window.destroyed)
  assert.deepEqual(errors, [])
})

test('outline jumps repeatedly, follows edits and collapses on narrow windows', async t => {
  const text = 'class Session {\n  start() {}\n}\nfunction stop() {}'
  const { page, editor, key, click, status, errors } = await launch(t, text, 920)
  const outline = page.getByRole('navigation', { name: 'Outline' })
  assert.equal(await outline.count(), 0)
  await click('Outline')
  const target = outline.getByRole('button', { name: /stop/ })
  await target.click()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await key('ArrowRight')
  await target.click()
  await page.keyboard.type('export ')
  assert.match(await editor.innerText(), /export function stop/)
  await click('Undo')
  await status('Saved')
  await click('Outline')
  assert.equal(await outline.count(), 0)
  await page.setViewportSize({ width: 400, height: 500 })
  await click('Outline')
  await outline.getByRole('button', { name: /start/ }).click()
  assert.equal(await outline.count(), 0)
  await key('Enter')
  await click('Outline')
  assert.match(await target.innerText(), /5$/)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 400)
  assert.deepEqual(errors, [])
})

test('history previews are isolated from edits, file commands and stale replies', async t => {
  const { page, path, editor, click, key, status, calls, errors } = await launch(t, 'current')
  await page.keyboard.type('x')
  await click('History')
  await page.getByText(/Cleared when you open another file/).waitFor()
  await page.getByText('No saved revisions for this file.').waitFor()
  await click('Close')
  await page.evaluate(() => {
    window.entries = [
      { id: 'slow', savedAt: 1700000005000, size: 12 },
      { id: 'missing', savedAt: 1700000002000, size: 16 },
      { id: 'old', savedAt: 1700000000000, size: 15 },
    ]
  })
  await click('History')
  await page.waitForFunction(() => !!window.finishRead)
  const select = page.getByRole('combobox', { name: 'Revision' })
  const preview = page.getByLabel('Revision preview')
  await select.selectOption('old')
  assert.equal(await preview.textContent(), '<b>previous</b>')
  await page.evaluate(() => window.finishRead('stale'))
  await preview.focus()
  await page.keyboard.type('oops')
  await key('Meta+s')
  await key('Control+o')
  assert.equal(await preview.textContent(), '<b>previous</b>')
  assert.deepEqual(await calls(), [
    ['open_file', {}], ['list_history', { path }], ['list_history', { path }],
    ['read_history', { path, id: 'slow' }], ['read_history', { path, id: 'old' }],
  ])
  await select.selectOption('missing')
  await page.getByText(/Revision unavailable/).waitFor()
  assert.equal(await preview.count(), 0)
  await key('Escape')
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'xcurrent')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('reading settings validate preferences, serialize writes, retry and reset', async t => {
  const { page, click, key, errors } = await start(t, 'text', 400, { defaultLevel: 5, fontSize: 13.5 })
  await click('Reading')
  const panel = page.getByRole('dialog', { name: 'Reading settings' })
  const level = panel.getByLabel('Default level')
  const size = panel.getByLabel('Text size')
  const preferences = () => page.evaluate(() => window.preferences)
  await panel.getByText(/Using defaults/).waitFor()
  assert.ok(await level.evaluate(node => node === document.activeElement))
  assert.equal(await level.inputValue(), '3')
  assert.equal(await size.inputValue(), '14')
  assert.equal(await size.locator('option').count(), 13)
  assert.deepEqual(await preferences(), [['load_reader_settings', {}]])
  const bounds = await panel.boundingBox()
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 400)
  await page.evaluate(() => { window.waitForSave = true })
  await level.selectOption('2')
  await size.selectOption('24')
  assert.equal((await preferences()).length, 2)
  await page.evaluate(() => { window.waitForSave = false; window.saved() })
  await page.waitForFunction(() => window.preferences.length === 3)
  assert.deepEqual((await preferences()).slice(1), [
    ['save_reader_settings', { settings: { defaultLevel: 2, fontSize: 14 } }],
    ['save_reader_settings', { settings: { defaultLevel: 2, fontSize: 24 } }],
  ])
  await page.evaluate(() => { window.failSave = true })
  await size.selectOption('12')
  await panel.getByRole('alert').waitFor()
  assert.equal(await size.inputValue(), '12')
  await click('Done')
  assert.equal(await page.getByRole('button', { name: 'Reading' }).getAttribute('aria-describedby'), 'settings-error')
  await click('Reading')
  await page.evaluate(() => { window.failSave = false })
  await click('Retry save')
  await panel.getByRole('alert').waitFor({ state: 'hidden' })
  assert.deepEqual((await preferences()).at(-1), ['save_reader_settings', { settings: { defaultLevel: 2, fontSize: 12 } }])
  await click('Reset')
  assert.deepEqual((await preferences()).at(-1), ['save_reader_settings', { settings: { defaultLevel: 3, fontSize: 14 } }])
  await key('Escape')
  assert.equal(await panel.count(), 0)
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Reading')
  assert.deepEqual(errors, [])
})

test('late preferences cannot replace a local settings choice', async t => {
  const { page, click } = await start(t, 'text', 930, 'pending')
  await click('Reading')
  const level = page.getByLabel('Default level')
  await level.selectOption('1')
  await page.evaluate(() => window.loaded({ defaultLevel: 4, fontSize: 24 }))
  await click('Done')
  await click('Reading')
  assert.equal(await level.inputValue(), '1')
  assert.equal(await page.getByLabel('Text size').inputValue(), '14')
})

test('late load and font changes preserve the live level, edits and undo until reopen', async t => {
  const { page, key, click, editor, status, errors } = await launch(t, 'function hello() {}', 900, 'pending')
  const activeLevel = () => page.locator('[data-level][aria-pressed=true]').getAttribute('data-level')
  assert.equal(await activeLevel(), '3')
  await key('F6')
  await key('2')
  await key('Escape')
  await page.keyboard.type('export ')
  await status('Unsaved')
  await page.evaluate(() => window.loaded({ defaultLevel: 4, fontSize: 19 }))
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.cm-scroller')).fontSize === '19px')
  assert.equal(await activeLevel(), '2')
  await click('Reading')
  assert.equal(await page.getByLabel('Default level').inputValue(), '4')
  await page.getByLabel('Text size').selectOption('24')
  await click('Done')
  assert.equal(await activeLevel(), '2')
  assert.match(await editor.innerText(), /^export function hello/)
  assert.equal(await editor.evaluate(node => getComputedStyle(node).fontSize), '24px')
  await click('Undo')
  await status('Saved')
  await key('Control+o')
  await page.locator('[data-level="4"][aria-pressed=true]').waitFor()
  assert.deepEqual(errors, [])
})

test('failed load uses defaults and a level-one open focuses navigation', async t => {
  const { page, click, key } = await start(t, 'function hello() {}', 920, 'reject')
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await page.getByLabel('Text size').inputValue(), '14')
  await page.getByLabel('Default level').selectOption('1')
  await click('Done')
  await key('Control+o')
  const outline = page.locator('[data-level="1"][aria-pressed=true]')
  await outline.waitFor()
  assert.ok(await outline.evaluate(node => node === document.activeElement))
  await key('4')
  await key('Escape')
  assert.ok(await page.locator('.cm-content').evaluate(node => node === document.activeElement))
})
