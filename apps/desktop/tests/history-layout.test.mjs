import assert from 'node:assert/strict'
import test from 'node:test'
import { setup as checkpoint, draft } from './checkpointFixture.mjs'
import { setup as local } from './localRevisionFixture.mjs'
import { setup as notes } from './notesFixture.mjs'

async function inView(element) {
  assert.ok(await element.evaluate(node => {
    const rect = node.getBoundingClientRect()
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (getComputedStyle(parent).overflowY === 'visible') continue
      const bounds = parent.getBoundingClientRect()
      if (rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1) return false
    }
    return rect.top >= 0 && rect.bottom <= window.innerHeight
  }))
}

test('History keeps the selected section focused when navigating by keyboard', async t => {
  const { page, click, key } = await checkpoint(t)
  await click('History')
  const section = page.getByRole('button', { name: 'Local checkpoint' })
  await section.press('Enter')
  assert.ok(await section.evaluate(node => node === document.activeElement))
  await key('Tab')
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Recovery draft')
})

for (const [name, setup] of [['checkpoint', checkpoint], ['local revisions', local]]) {
  test(name + ' comparison keeps restore actions visible in short windows', async t => {
    const { page, view, open, click } = await setup(t, { width: 360, text: draft })
    await page.setViewportSize({ width: 360, height: 420 })
    await open()
    await inView(view.locator('pre'))
    await click('Compare with editor')
    await view.locator('.disk-legend').waitFor()
    await inView(view.getByRole('button', { name: 'Restore to editor' }))
    await inView(view.locator('.disk-legend'))
    if (name === 'local revisions') {
      await inView(view.locator('.cm-deletedLine').first())
      await inView(view.locator('.cm-changedLine').first())
      assert.ok(await view.locator('.disk-legend').evaluate(el => {
        const key = el.querySelector('.disk-new').getBoundingClientRect()
        const nav = el.querySelector('.disk-navigation').getBoundingClientRect()
        return key.top >= nav.top && key.bottom <= nav.bottom
      }))
    }
    await click(name === 'checkpoint' ? 'Clear checkpoint' : 'Delete revision')
    assert.ok(await page.locator('.confirm-history').evaluate(dialog => {
      const copy = dialog.querySelector('p').getBoundingClientRect()
      const actions = dialog.querySelector('.choices').getBoundingClientRect()
      return actions.top - copy.bottom >= 12
    }))
  })
}

test('compact Notes keeps the draft and failed-save feedback visible', async t => {
  const { page, panel, key, body, create, click } = await notes(t, 320)
  await page.setViewportSize({ width: 320, height: 480 })
  await key('F9')
  await create()
  await inView(panel.locator('.note-body'))
  await click('Edit')
  await body.fill('Draft')
  await inView(body)
  await inView(panel.locator('#note-count'))
  await page.evaluate(() => { window.failNotes = true })
  await key('Control+Enter')
  await panel.getByText(/Disk full/).waitFor()
  await inView(panel.getByText(/Disk full/))
  await inView(body)
  await inView(panel.locator('#note-count'))
  await page.evaluate(() => {
    window.failNotes = false
    window.stored.notes[0].body = 'Changed elsewhere'
    window.stored.revision = 'next'
  })
  await click('Reload notes')
  await panel.getByText(/This entry changed/).waitFor()
  await inView(panel.getByText(/This entry changed/))
  assert.equal(await body.inputValue(), 'Draft')
})

test('pending note save and export conflict keep the second line and count above the actions', async t => {
  const { page, panel, key, body, create, click } = await notes(t, 360)
  await key('ArrowDown')
  await key('F9')
  await create()
  await click('Edit')
  await body.fill('One\nTwo')
  await page.evaluate(() => { window.delayNotes = true })
  await key('Control+Enter')
  await panel.getByText('Saving notes…').waitFor()
  await inView(body)
  await inView(panel.locator('#note-count'))
  await inView(panel.getByRole('button', { name: /Move to caret/ }))
  await page.evaluate(() => window.finishNotes())
  await click('Edit')
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'export_notes') throw 'Notes changed. Reload notes and try again.'
      return invoke(cmd, args)
    }
  })
  await click('Export Markdown')
  await panel.getByText(/Notes changed/).waitFor()
  await inView(panel.getByRole('alert'))
  await inView(body)
  await inView(panel.locator('#note-count'))
  assert.equal(await body.inputValue(), 'One\nTwo')
})

test('saving a revision leaves the preview visible below the confirmation in a short window', async t => {
  const { page, open, click, preview, view } = await local(t, { width: 360, texts: [] })
  await page.setViewportSize({ width: 360, height: 420 })
  await open()
  await click('Save local revision')
  await click('Save locally')
  await view.getByText('Local revision saved.').waitFor()
  await inView(preview)
  await inView(view.getByRole('button', { name: 'Delete revision' }))
})

for (const [width, height] of [[320, 420], [320, 480], [600, 640], [720, 813], [1100, 760]]) {
  test(`Notes holds the editor and save action steady on failure at ${width} × ${height}`, async t => {
    const { page, panel, key, add, body } = await notes(t, width)
    await page.setViewportSize({ width, height })
    await key('F9')
    await add.click()
    await body.fill('Keep this draft')
    const save = panel.getByRole('button', { name: 'Save note' })
    const before = await panel.boundingBox()
    const button = await save.boundingBox()
    await page.evaluate(() => {
      window.failNotes = true
      window.noteError = 'Local storage unavailable.'
    })
    await save.click()
    await panel.getByText(/Local storage unavailable/).waitFor()
    await inView(panel.getByRole('button', { name: 'Reload notes' }))
    await inView(panel.getByRole('alert'))
    await inView(body)
    await inView(panel.locator('#note-count'))
    assert.equal((await panel.boundingBox()).y, before.y)
    assert.equal((await save.boundingBox()).y, button.y)
    assert.ok(before.y + before.height - button.y - button.height <= 8)
  })
}
