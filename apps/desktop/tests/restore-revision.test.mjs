import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const original = 'const now = 1\r\nconst end = 2\n'
const previous = 'const old = "🌙"\n// second\r\n// third\r'

async function setup(t, width = 980) {
  const app = await launch(t, original, width, { defaultLevel: 4, fontSize: 14 })
  const { page, calls } = app
  await page.evaluate(({ original, previous }) => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.revisions = { previous, same: original, empty: '' }
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!['list_history', 'read_history', 'clear_history', 'load_notes'].includes(cmd)) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') return { revision: 'opaque', notes: [] }
      if (cmd === 'list_history') return Object.entries(window.revisions).map(([id, text], index) => ({
        id, savedAt: 1700000000000 - index * 5000, size: new TextEncoder().encode(text).length,
      }))
      if (cmd === 'clear_history') {
        if (window.failClear) throw 'Unavailable'
        if (window.waitClear) await new Promise(resolve => { window.finishClear = resolve })
        window.revisions = {}
        return
      }
      if (window.delay === args.id) return new Promise(resolve => { window.finishRead = resolve })
      return window.revisions[args.id]
    }
  }, { original, previous })
  const history = page.getByRole('dialog', { name: 'Session history' })
  const preview = history.getByLabel('Revision preview')
  const select = history.getByLabel('Revision', { exact: true })
  const restore = history.getByRole('button', { name: 'Restore to editor' })
  const writes = async () => (await calls()).filter(([cmd]) => cmd.startsWith('save_') || cmd === 'clear_history')
  return { ...app, history, preview, select, restore, writes }
}

test('restore is one undoable change, preserves mixed endings and writes only on explicit Save', async t => {
  const { path, editor, click, key, history, preview, restore, status, writes, errors } = await setup(t)
  const before = await editor.elementHandle()
  await click('History')
  await preview.waitFor()
  await restore.focus()
  await key('Enter')
  await history.waitFor({ state: 'hidden' })
  await status('Unsaved')
  assert.ok(await before.evaluate(el => el === document.activeElement))
  assert.match(await editor.innerText(), /old.*🌙/)
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await status('Unsaved')
  assert.deepEqual(await writes(), [])
  await key('Control+s')
  await status('Saved')
  assert.deepEqual(await writes(), [['save_file', { path, original, text: previous }]])
  await click('Undo')
  await status('Unsaved')
  await key('Control+s')
  await status('Saved')
  assert.deepEqual((await writes()).at(-1), ['save_file', { path, original: previous, text: original }])
  assert.deepEqual(errors, [])
})

test('dirty restore defaults to Cancel and keeps note drafts through restore and undo at narrow width', async t => {
  const { page, click, key, editor, history, restore, writes, errors } = await setup(t, 360)
  await page.keyboard.insertText('export ')
  await key('F9')
  await page.getByRole('button', { name: /New ·/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this text')
  await click('History')
  await restore.click()
  const confirm = page.getByRole('dialog', { name: 'Replace unsaved edits?' })
  await confirm.waitFor()
  assert.ok(await confirm.getByRole('button', { name: 'Cancel' }).evaluate(el => el === document.activeElement))
  assert.ok(await confirm.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  await confirm.waitFor({ state: 'hidden' })
  assert.ok(await history.isVisible())
  assert.ok(await restore.evaluate(el => el === document.activeElement))
  assert.match(await editor.innerText(), /export const now/)
  await restore.click()
  await click('Replace unsaved edits')
  await history.waitFor({ state: 'hidden' })
  assert.match(await editor.innerText(), /old/)
  assert.equal(await draft.inputValue(), 'Keep this text')
  await click('Undo')
  assert.match(await editor.innerText(), /export const now/)
  assert.equal(await draft.inputValue(), 'Keep this text')
  assert.deepEqual(await writes(), [])
  assert.deepEqual(errors, [])
})

test('clear requires confirmation, exposes failures and removes previews without altering editor undo', async t => {
  const { page, path, key, click, preview, writes, status, editor, errors } = await setup(t)
  await page.keyboard.insertText('export ')
  await click('History')
  await preview.waitFor()
  await click('Clear history')
  await click('Cancel')
  assert.deepEqual(await writes(), [])
  await page.evaluate(() => { window.failClear = true })
  await click('Clear history')
  await click('Clear all revisions')
  await page.getByText(/Couldn’t clear history/).waitFor()
  assert.ok(await preview.isVisible())
  await page.evaluate(() => { window.failClear = false; window.waitClear = true })
  await click('Clear history')
  await click('Clear all revisions')
  await page.waitForFunction(() => !!window.finishClear)
  await key('Escape')
  await page.getByText('Clearing…').waitFor()
  await page.evaluate(() => window.finishClear())
  await page.getByText('No saved revisions for this file.').waitFor()
  assert.equal(await preview.count(), 0)
  assert.deepEqual(await writes(), Array(2).fill(['clear_history', { path }]))
  await key('Escape')
  await status('Unsaved')
  assert.match(await editor.innerText(), /export const now/)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('late reads cannot enable a different revision or follow navigation to a new document', async t => {
  const { page, click, key, history, restore, select, editor, writes, errors } = await setup(t)
  await page.evaluate(() => { window.delay = 'previous' })
  await click('History')
  await page.waitForFunction(() => !!window.finishRead)
  assert.ok(await restore.isDisabled())
  await select.selectOption('same')
  await history.getByText(/matches the editor/).waitFor()
  assert.ok(await restore.isDisabled())
  await select.selectOption('empty')
  await history.getByText('Empty file').waitFor()
  await page.evaluate(() => window.finishRead('unselected'))
  await restore.click()
  await history.waitFor({ state: 'hidden' })
  assert.equal(await editor.innerText().then(text => text.trim()), '')
  await click('Undo')
  await page.evaluate(() => { window.finishRead = undefined })
  await click('History')
  await page.waitForFunction(() => !!window.finishRead)
  await key('Escape')
  await page.evaluate(() => { window.next = { path: '/next.ts', text: 'next' }; window.revisions = {} })
  await key('Control+o')
  await page.locator('.cm-content[aria-label="/next.ts"]').waitFor()
  await click('History')
  await history.getByText(/No saved revisions/).waitFor()
  await page.evaluate(() => window.finishRead('from old file'))
  await key('Escape')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['next'])
  assert.deepEqual(await writes(), [])
  assert.deepEqual(errors, [])
})

test('restoring the saved text clears dirty state and undo brings back the draft without a save', async t => {
  const { page, key, click, select, restore, preview, history, editor, status, writes, errors } = await setup(t)
  await page.keyboard.insertText('export ')
  await click('History')
  await select.selectOption('same')
  await preview.waitFor()
  await restore.click()
  await key('Enter')
  await preview.waitFor()
  await status('Unsaved')
  await restore.click()
  await click('Replace unsaved edits')
  await history.waitFor({ state: 'hidden' })
  await status('Saved')
  await click('Undo')
  await status('Unsaved')
  assert.match(await editor.innerText(), /export const now/)
  assert.deepEqual(await writes(), [])
  assert.deepEqual(errors, [])
})
