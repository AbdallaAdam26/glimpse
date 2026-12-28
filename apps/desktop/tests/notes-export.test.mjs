import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

async function setup(t, empty = false) {
  const app = await launch(t, 'const local = 1', 360)
  const { page, key, calls } = app
  await page.evaluate(empty => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.saved = { revision: 'opaque:1', notes: empty ? [] : [{
      id: crypto.randomUUID(), kind: 'note', body: 'Review this line',
      anchor: { line: 1, symbol: 'local', excerpt: 'const local = 1', fingerprint: '01234567' },
    }] }
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_notes')) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') return structuredClone(window.saved)
      if (cmd === 'save_notes') {
        await new Promise(resolve => { window.finishSave = resolve })
        window.saved = { revision: args.revision === 'opaque:1' ? 'saved:1' : 'saved:2', notes: args.notes }
        return structuredClone(window.saved)
      }
      if (cmd !== 'export_notes') throw Error(cmd)
      if (args.revision !== window.saved.revision) throw 'Notes changed. Reload notes and try again.'
      if (window.failure) throw window.failure
      return new Promise(resolve => { window.finishExport = resolve })
    }
  }, empty)
  const panel = page.getByRole('complementary', { name: 'Notes' })
  const button = panel.getByRole('button', { name: 'Export Markdown' })
  const draft = panel.getByLabel('Note text')
  const exports = async () => (await calls()).filter(([cmd]) => cmd === 'export_notes')
  const finish = value => page.evaluate(value => window.finishExport(value), value)
  await key('F9')
  await panel.getByText(empty ? /No notes yet/ : 'Review this line').waitFor()
  return { ...app, panel, draft, button, exports, finish }
}

test('keyboard export discloses saved excerpts, ignores the draft and retains focus after cancel', async t => {
  const { panel, button, key, click, draft, exports, calls, path, finish, errors } = await setup(t)
  await click('Edit')
  await draft.fill('Private draft')
  assert.deepEqual(await exports(), [])
  await key('F9')
  await key('Tab')
  assert.ok(await button.evaluate(el => el === document.activeElement))
  assert.match(await panel.locator('#export-scope').innerText(), /saved notes and excerpts. Drafts excluded/)
  assert.ok(await panel.locator('.note-scroll').evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  await panel.getByText('Exporting notes…').waitFor()
  assert.ok(await button.isDisabled())
  await key('Space')
  await finish(false)
  await panel.getByText('Export canceled.').waitFor()
  assert.ok(await button.evaluate(el => el === document.activeElement))
  assert.equal(await draft.inputValue(), 'Private draft')
  await key('Space')
  await panel.getByText('Exporting notes…').waitFor()
  await finish(true)
  await panel.getByText('Markdown exported.').waitFor()
  assert.deepEqual(await exports(), Array(2).fill(['export_notes', { path, revision: 'opaque:1' }]))
  assert.equal((await calls()).some(([cmd]) => cmd.startsWith('save_')), false)
  assert.equal(await draft.inputValue(), 'Private draft')
  assert.deepEqual(errors, [])
})

test('empty and pending collections cannot export, a successful save supplies the next revision', async t => {
  const { page, panel, click, draft, button, exports, path, finish, errors } = await setup(t, true)
  await panel.getByRole('button', { name: /New ·/ }).click()
  await draft.fill('First')
  assert.equal(await button.count(), 0)
  await click('Save note')
  await panel.getByText('Saving notes…').waitFor()
  await page.evaluate(() => window.finishSave())
  await click('Edit')
  await draft.fill('Second')
  await click('Save note')
  await panel.getByText('Saving notes…').waitFor()
  assert.ok(await button.isDisabled())
  await page.evaluate(() => window.finishSave())
  await button.click()
  await panel.getByText('Exporting notes…').waitFor()
  assert.deepEqual(await exports(), [['export_notes', { path, revision: 'saved:2' }]])
  await finish(true)
  await panel.getByText('Markdown exported.').waitFor()
  assert.deepEqual(errors, [])
})

test('revision conflict and destination errors preserve edits through reload and retry', async t => {
  const { page, panel, click, draft, button, exports, path, finish, errors } = await setup(t)
  await click('Edit')
  await draft.fill('Keep me')
  await page.evaluate(() => {
    window.saved.revision = 'changed'
    window.saved.notes[0].body = 'Another edit'
  })
  await button.click()
  await panel.getByText(/Notes changed/).waitFor()
  assert.match(await panel.innerText(), /Notes changed/)
  await click('Reload notes')
  await panel.getByRole('button', { name: 'Save as new' }).waitFor()
  await page.evaluate(() => { window.failure = 'Destination already exists' })
  await button.click()
  await panel.getByText(/Destination already exists/).waitFor()
  await page.evaluate(() => { window.failure = '' })
  await button.click()
  await panel.getByText('Exporting notes…').waitFor()
  assert.deepEqual((await exports()).at(-1), ['export_notes', { path, revision: 'changed' }])
  await finish(true)
  await panel.getByText('Markdown exported.').waitFor()
  assert.equal(await draft.inputValue(), 'Keep me')
  assert.deepEqual(errors, [])
})

test('pending export survives panel toggles and late completion never follows file navigation', async t => {
  const { page, panel, button, key, finish, exports, errors } = await setup(t)
  await button.click()
  await panel.getByText('Exporting notes…').waitFor()
  await key('Escape')
  await key('F9')
  await panel.getByText('Review this line').waitFor()
  assert.ok(await button.isDisabled())
  await page.evaluate(() => {
    window.next = { path: '/next.txt', text: 'Next file' }
    window.saved.notes[0].body = 'Next note'
  })
  await key('Control+o')
  await page.locator('.cm-content[aria-label="/next.txt"]').waitFor()
  await key('F9')
  await panel.getByText('Next note').waitFor()
  await finish(true)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.doesNotMatch(await panel.innerText(), /exported|Exporting/)
  assert.ok(await button.isEnabled())
  assert.equal((await exports()).length, 1)
  assert.deepEqual(errors, [])
})

test('a late export result cannot describe a newly saved collection', async t => {
  const { page, path, panel, button, click, draft, finish, exports, errors } = await setup(t)
  await button.click()
  await panel.getByText('Exporting notes…').waitFor()
  await click('Edit')
  await draft.fill('Updated while pending')
  await click('Save note')
  await panel.getByText('Saving notes…').waitFor()
  await page.evaluate(() => window.finishSave())
  await panel.getByText('Updated while pending').waitFor()
  await finish(true)
  await panel.getByText('Exporting notes…').waitFor({ state: 'hidden' })
  assert.doesNotMatch(await panel.innerText(), /Markdown exported/)
  await button.click()
  await panel.getByText('Exporting notes…').waitFor()
  assert.deepEqual(await exports(), [
    ['export_notes', { path, revision: 'opaque:1' }],
    ['export_notes', { path, revision: 'saved:1' }],
  ])
  await finish(false)
  await panel.getByText('Export canceled.').waitFor()
  assert.deepEqual(errors, [])
})
