import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = 'function read() {\n  return value\n}\nfunction write() { save() }'

async function setup(t, width = 1000, text = source) {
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
      if (window.failNotes) throw 'Disk full'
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

test('F9 creates, finds, edits and explicitly removes local entries without changing source', async t => {
  const { page, panel, key, body, stored, click, editor, calls, create, path, errors } = await setup(t)
  assert.deepEqual(await calls(), [['open_file', {}]])
  await key('ArrowDown')
  await key('F9')
  await panel.getByText(/Stored locally/).waitFor()
  await panel.getByText(/No notes yet/).waitFor()
  await key('F9')
  await key('Enter')
  assert.ok(await body.evaluate(node => document.activeElement === node))
  await body.fill('Review')
  await key('Meta+s')
  await panel.getByText('Review').waitFor()
  const [note] = await stored()
  assert.match(note.id, /^[0-9a-f-]{36}$/)
  assert.equal(note.anchor.line, 2)
  assert.equal(note.anchor.symbol, 'read')
  assert.equal(note.anchor.excerpt, 'return value')
  assert.deepEqual((await calls()).slice(1), [
    ['load_notes', { path }],
    ['save_notes', { path, revision: 'opaque:v1', notes: [note] }],
  ])
  await click('Edit')
  await body.fill('Review today')
  await click('Save note')
  await create('Why here?', 'question')
  await create('', 'bookmark')
  assert.deepEqual((await stored()).map(n => n.kind), ['note', 'question', 'bookmark'])
  const filter = panel.getByRole('searchbox')
  await filter.fill('TODAY')
  assert.equal(await panel.getByRole('listitem').count(), 1)
  await click('Remove')
  await click('Keep')
  assert.equal((await stored()).length, 3)
  await click('Remove')
  await click('Confirm removal')
  await panel.getByText('No matches.').waitFor()
  await filter.fill('question')
  await panel.getByText('Why here?').waitFor()
  await key('Escape')
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  assert.equal(await editor.innerText(), source)
  assert.equal((await calls()).some(([cmd]) => cmd === 'save_file'), false)
  assert.deepEqual(errors, [])
})

test('Jump resolves against unsaved text, refuses deleted evidence and relocates only on request', async t => {
  const { page, panel, editor, key, create, stored, click, errors } = await setup(t)
  await key('ArrowDown')
  await key('F9')
  await create()
  await editor.focus()
  await key('ControlOrMeta+Home')
  await key('Enter')
  const jump = panel.getByRole('button', { name: /Jump/ })
  await jump.click()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /return value/)
  await key('Home')
  await page.keyboard.type(' ')
  await panel.getByText(/Unresolved/).waitFor()
  assert.equal((await stored())[0].anchor.line, 2)
  await editor.getByText('write', { exact: true }).click()
  await click('Edit')
  await click('Move to caret · L5')
  await click('Save note')
  await jump.waitFor()
  assert.equal((await stored())[0].anchor.line, 5)
  await editor.focus()
  await key('ControlOrMeta+Home')
  await jump.click()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function write/)
  assert.deepEqual(errors, [])
})

test('failed and stale saves retain the draft, reload preserves external edits and prevents replacement', async t => {
  const { page, panel, click, create, stored, body, key, errors } = await setup(t)
  await click('Notes')
  await create()
  await click('Edit')
  await body.fill('Personal change')
  await page.evaluate(() => { window.failNotes = true })
  await click('Save note')
  await panel.getByText(/Disk full/).waitFor()
  assert.equal(await body.inputValue(), 'Personal change')
  await page.evaluate(() => {
    window.failNotes = false
    window.stored.revision = 'next'
    window.stored.notes[0].body = 'Changed elsewhere'
  })
  await key('Control+Enter')
  await panel.getByText(/Notes changed elsewhere/).waitFor()
  await click('Reload notes')
  await click('Save as new')
  await panel.getByText('Personal change').waitFor()
  const notes = await stored()
  assert.deepEqual(notes.map(n => n.body), ['Changed elsewhere', 'Personal change'])
  assert.notEqual(notes[0].id, notes[1].id)
  assert.deepEqual(errors, [])
})

test('draft survives closing, panel changes and canceled opens, and a pending save blocks switching', async t => {
  const { page, panel, click, body, key, add, calls, errors } = await setup(t)
  await key('F9')
  await add.click()
  await body.fill('Stay here')
  await key('Escape')
  await key('F8')
  await click('Notes')
  assert.equal(await body.inputValue(), 'Stay here')
  await page.evaluate(() => { void window.closeRequest({ event: 'tauri://close-requested' }) })
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  await page.evaluate(() => { window.next = null })
  await key('Control+o')
  await click('Discard and open…')
  assert.equal(await body.inputValue(), 'Stay here')
  await page.evaluate(() => { window.delayNotes = true })
  await click('Save note')
  await panel.getByText('Saving notes…').waitFor()
  await key('Control+o')
  await page.evaluate(() => { void window.closeRequest({ event: 'tauri://close-requested' }) })
  await page.evaluate(() => window.finishNotes())
  await panel.getByText('Stay here').waitFor()
  assert.equal((await calls()).filter(([cmd]) => cmd === 'open_file').length, 2)
  assert.equal(await page.evaluate(() => !!window.destroyed), false)
  assert.deepEqual(errors, [])
})

test('a slow load cannot transfer notes across file opens, and a failed load never saves an empty list', async t => {
  const { page, panel, add, key, click, calls, errors } = await setup(t)
  await page.evaluate(() => { window.delayLoad = true })
  await key('F9')
  await page.waitForFunction(() => window.finishLoad !== undefined)
  await page.evaluate(() => {
    window.delayLoad = false
    window.badLoad = true
    window.next = { path: '/next.txt', text: 'New document' }
  })
  await key('Control+o')
  await page.locator('.cm-content[aria-label="/next.txt"]').waitFor()
  await key('F9')
  await panel.getByText(/Couldn’t load/).waitFor()
  assert.ok(await add.isDisabled())
  await page.evaluate(() => { window.badLoad = false })
  await click('Reload notes')
  await panel.getByText(/No notes yet/).waitFor()
  await page.evaluate(() => window.finishLoad({ revision: 'old', notes: [{
    id: crypto.randomUUID(), kind: 'note', body: 'Previous file',
    anchor: { line: 1, excerpt: 'previous', symbol: '', fingerprint: '01234567' },
  }] }))
  assert.doesNotMatch(await panel.innerText(), /Previous file/)
  assert.deepEqual((await calls()).at(-1), ['load_notes', { path: '/next.txt' }])
  assert.deepEqual(errors, [])
})

test('narrow notes handle Unicode limits, wrap long content and return to the editor on jump', async t => {
  const { page, panel, editor, click, body, add, key, stored, errors } = await setup(t, 360)
  await key('F9')
  await add.click()
  const save = await panel.getByRole('button', { name: 'Save note' }).boundingBox()
  assert.ok(save.y + save.height <= 540)
  await body.fill('🌙'.repeat(4001))
  assert.ok(await panel.getByRole('button', { name: 'Save note' }).isDisabled())
  await body.fill('🌙'.repeat(4000))
  await click('Save note')
  await panel.getByRole('listitem').waitFor()
  assert.equal(Array.from((await stored())[0].body).length, 4000)
  assert.ok(await panel.locator('.note-scroll').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok((await page.locator('.glimpse-editor').boundingBox()).height > (await panel.boundingBox()).height)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360)
  await panel.getByRole('button', { name: /Jump/ }).click()
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  await page.evaluate(() => {
    window.stored.notes = Array.from({ length: 200 }, () => ({
      ...window.stored.notes[0], body: '', id: crypto.randomUUID(),
    }))
  })
  await key('F9')
  await panel.getByText(/Limit reached/).waitFor()
  assert.ok(await add.isDisabled())
  assert.deepEqual(errors, [])
})

test('large files wait for a pause before offering a fresh caret and resolve only on Jump', async t => {
  const { panel, page, editor, add, key, create, stored, errors } = await setup(t, 980, source + '\n' + ' '.repeat(210000))
  await key('F9')
  await create()
  const saved = panel.getByRole('button', { name: 'Saved L1 · Jump' })
  await saved.waitFor()
  await editor.focus()
  await page.keyboard.type('export ')
  assert.ok(await panel.getByRole('button', { name: 'New', exact: true }).isDisabled())
  await add.waitFor()
  await saved.click()
  await panel.getByText(/Unresolved/).waitFor()
  assert.equal((await stored())[0].anchor.excerpt, 'function read() {')
  assert.deepEqual(errors, [])
})

test('read-only exploration preserves note drafts and allows note saves', async t => {
  const { page, panel, key, add, body, stored, editor, errors } = await setup(t)
  await key('F9')
  await add.click()
  await body.fill('Keep this draft')
  await key('Control+k')
  await page.getByRole('dialog').getByRole('combobox').fill('Enable read-only mode')
  await key('Enter')
  await page.getByText('Read-only', { exact: true }).waitFor()
  assert.equal(await body.inputValue(), 'Keep this draft')
  await body.focus()
  await key('Meta+s')
  await panel.getByText('Keep this draft').waitFor()
  assert.equal((await stored())[0].body, 'Keep this draft')
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.deepEqual(errors, [])
})
