import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const existing = 'function old() { return 1 }'
const created = { path: '/tmp/new.ts', text: '' }
const focused = locator => locator.evaluate(el => el === document.activeElement)

async function setup(t, defaultLevel = 4, mode = false) {
  const app = await start(t, existing, 720, { defaultLevel, fontSize: 16 }, undefined, mode)
  const { page, key, calls } = app
  await page.evaluate(created => {
    window.created = created
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'save_file') {
        await invoke(cmd, args)
        window.previous = args.original
        return
      }
      if (!['create_file', 'load_notes', 'list_history', 'read_history'].includes(cmd)) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'load_notes') return { revision: 'one', notes: [] }
      if (cmd === 'list_history') return window.previous === undefined ? [] :
        [{ id: 'old', savedAt: 1700000000000, size: window.previous.length }]
      if (cmd === 'read_history') return window.previous
      if (window.hold) await new Promise(resolve => { window.resume = resolve })
      if (window.failure) throw window.failure
      return window.created
    }
  }, created)
  const creates = async () => (await calls()).filter(([cmd]) => cmd === 'create_file')
  const command = page.getByRole('option', { name: /New File/ })
  async function palette() {
    await key('Control+k')
    await page.getByLabel('Search commands').fill('New File')
  }
  return { ...app, creates, command, palette }
}

test('startup New File overrides Outline once, takes immediate input and saves against empty history', async t => {
  const { page, key, click, palette, command, editor, status, calls, errors } = await setup(t, 1)
  await palette()
  await command.waitFor()
  await key('Enter')
  await editor.waitFor()
  assert.ok(await focused(editor))
  await page.keyboard.type('const first = 1')
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'const first = 1')
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
  assert.deepEqual(await calls(), [['create_file', {}]])
  await click('History')
  await page.getByText('No saved revisions for this file.').waitFor()
  await key('Escape')
  await key('Meta+s')
  await status('Saved')
  await click('History')
  await page.getByText('Empty file', { exact: true }).waitFor()
  await key('Escape')
  assert.deepEqual((await calls()).slice(1), [
    ['list_history', { path: created.path }],
    ['save_file', { ...created, original: '', text: 'const first = 1' }],
    ['list_history', { path: created.path }],
    ['read_history', { path: created.path, id: 'old' }],
  ])
  await key('Control+o')
  await page.locator('[data-reading-level="1"]').waitFor()
  await click('Reading')
  assert.equal(await page.getByLabel('Default level').inputValue(), '1')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})

test('discard cancellation, native cancel and refusal preserve dirty source, undo and a note draft', async t => {
  const { page, editor, key, click, status, creates, errors } = await setup(t)
  await key('Control+o')
  await editor.waitFor()
  const initial = await editor.elementHandle()
  await page.keyboard.insertText('export ')
  await key('F9')
  await click('New · L1')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this')
  await key('Meta+n')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.deepEqual(await creates(), [])
  await page.evaluate(() => { window.created = null; window.hold = true })
  await key('Control+n')
  await click('Discard and create…')
  await page.waitForFunction(() => !!window.resume)
  await page.evaluate(() => { window.resume(); window.hold = false })
  await status('Unsaved')
  assert.ok(await focused(draft))
  await page.evaluate(() => { window.failure = 'File already exists' })
  await key('Control+n')
  await click('Discard and create…')
  await page.getByRole('alert').getByText(/File already exists/).waitFor()
  assert.equal(await draft.inputValue(), 'Keep this')
  assert.equal(await editor.innerText(), 'export ' + existing)
  assert.ok(await initial.evaluate(el => el.isConnected))
  await click('Undo')
  await status('Saved')
  await page.evaluate(created => { window.failure = ''; window.created = created }, created)
  await key('Meta+n')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Discard and create…')
  await page.getByLabel(created.path).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await draft.count(), 0)
  assert.equal((await creates()).length, 3)
  assert.deepEqual(errors, [])
})

test('creation remains single-flight during delayed dialogs and blocks concurrent changes', async t => {
  const { page, key, editor, calls, errors } = await setup(t)
  await key('Control+o')
  await editor.waitFor()
  await page.evaluate(() => {
    window.hold = true
    for (const key of ['n', 'n', 'o']) document.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true }))
  })
  await page.waitForFunction(() => !!window.resume && document.querySelector('.shell').inert)
  for (const input of ['Meta+n', 'Control+o', 'Control+p', 'Meta+s', 'Control+k', 'x']) await key(input)
  await page.evaluate(() => window.closeRequest({ event: 'tauri://close-requested' }))
  assert.equal(await page.evaluate(() => !!window.destroyed), false)
  assert.equal(await editor.innerText(), existing)
  assert.deepEqual(await calls(), [['open_file', {}], ['create_file', {}]])
  await page.evaluate(() => window.resume())
  await page.getByLabel(created.path).waitFor()
  assert.ok(await focused(editor))
  await page.keyboard.type('only new text')
  assert.equal(await editor.innerText(), 'only new text')
  assert.deepEqual(errors, [])
})

test('checking, locked and changing source mode withhold New File and block both shortcuts', async t => {
  const { page, key, click, command, palette, creates, editor, errors } = await setup(t, 4, 'pending')
  async function blocked() {
    await key('Control+n')
    await key('Meta+n')
    await palette()
    assert.equal(await command.count(), 0)
    await key('Escape')
    assert.deepEqual(await creates(), [])
  }
  await blocked()
  await page.evaluate(() => window.finishGet(true))
  await key('Control+o')
  await editor.waitFor()
  await blocked()
  await page.evaluate(() => { window.delayMode = true })
  await click('Read-only · Enable editing')
  await blocked()
  await page.evaluate(() => window.finishMode(false))
  await page.locator('.cm-content[contenteditable="true"]').waitFor()
  await key('Control+n')
  await page.getByLabel(created.path).waitFor()
  assert.equal((await creates()).length, 1)
  assert.deepEqual(errors, [])
})

test('New File inside the selected root stays standalone and keeps workspace pins', async t => {
  const { page, key, editor, palette, command, calls, errors } = await setup(t)
  await page.evaluate(() => {
    window.created = { path: '/project/new.py', text: '' }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return { id: 'root', name: 'project' }
      if (cmd === 'workspace_files') return { files: ['old.ts'], truncated: false }
      if (cmd === 'open_workspace_file') return { ...window.next, path: '/project/old.ts' }
      throw Error(cmd)
    }
  })
  await key('Control+p')
  await page.getByRole('option', { name: 'old.ts' }).click()
  await editor.waitFor()
  await key('Control+k')
  await page.getByLabel('Search commands').fill('Pin current file')
  await key('Enter')
  const pins = page.getByRole('navigation', { name: 'Pinned files' })
  await pins.locator('[aria-current]').waitFor()
  await palette()
  await command.click()
  await page.getByLabel('/project/new.py').waitFor()
  assert.ok(await focused(editor))
  assert.equal(await pins.locator('[aria-current]').count(), 0)
  assert.ok(await pins.isVisible())
  await key('Control+k')
  assert.equal(await page.getByRole('option', { name: /Pin current file|Open reference file/ }).count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd),
    ['open_workspace', 'workspace_files', 'open_workspace_file', 'create_file'])
  assert.deepEqual(errors, [])
})
