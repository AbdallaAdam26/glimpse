import assert from 'node:assert/strict'
import test from 'node:test'
import { a, b, focused, setup } from './pinFixture.mjs'

const saved = { path: a, position: { line: 3, column: 7, level: 3 } }

async function snapshots(t, pins = [saved], width = 960) {
  const app = await setup(t, width)
  const { page, key, calls } = app
  await page.evaluate(pins => {
    window.snapshot = { revision: 'initial', pins }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_workspace_pins')) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      const previous = structuredClone(window.snapshot)
      if (window.pause === cmd) await new Promise(resolve => { window.release = resolve })
      if (window.rejectPins) throw 'Unavailable'
      if (cmd === 'load_workspace_pins') return previous
      if (args.revision !== window.snapshot.revision) throw 'Saved pins changed'
      window.snapshot = {
        revision: args.revision + '+',
        pins: args.pins.filter(pin => pin.path !== window.excluded),
      }
      return structuredClone(window.snapshot)
    }
  }, pins)
  const view = page.getByRole('dialog', { name: 'Workspace pins', exact: true })
  const snapshot = view.getByRole('region', { name: 'Saved snapshot' })
  const session = view.getByRole('region', { name: 'This session' })
  const requests = async () => (await calls()).filter(([cmd]) => cmd.endsWith('_workspace_pins'))
  const writes = async () => (await requests()).filter(([cmd]) => cmd === 'save_workspace_pins')
  async function manage() {
    await key('Control+k')
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Manage workspace pins')
    await key('Enter')
    await view.waitFor()
  }
  return { ...app, view, manage, requests, writes, snapshot, session }
}

test('save snapshots only after preview and confirmation, then forget without changing the pin row', async t => {
  const { page, quick, key, toggle, click, view, session, snapshot, writes, requests, opens, pin, errors } =
    await snapshots(t, [{ path: b }], 320)
  await quick(a)
  await key('ArrowDown')
  await key('End')
  await key('ArrowLeft')
  await toggle()
  await click('Preview')
  assert.deepEqual(await requests(), [])
  await click('Manage pins')
  await session.getByText(a).waitFor()
  await snapshot.getByText(b).waitFor()
  const position = { line: 2, column: 'const title = "🌙 Moon'.length + 1, level: 3 }
  await session.getByText('Line 2 · Column ' + position.column + ' · Level 3').waitFor()
  assert.ok(await view.evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('Save pins')
  await key('Escape')
  await view.waitFor()
  assert.deepEqual(await writes(), [])
  await page.evaluate(() => { window.pause = 'save_workspace_pins' })
  await click('Save pins')
  await click('Save snapshot')
  await page.waitForFunction(() => !!window.release)
  await key('Escape')
  await page.getByRole('button', { name: 'Working…' }).waitFor()
  await page.evaluate(() => { window.pause = ''; window.release() })
  await snapshot.getByText(a).waitFor()
  await click('Forget saved pins')
  await click('Cancel')
  assert.equal((await writes()).length, 1)
  await click('Forget saved pins')
  await click('Forget snapshot')
  await snapshot.getByText('No saved pins available.').waitFor()
  await click('Close')
  assert.ok(await focused(page.getByRole('button', { name: 'Manage pins' })))
  assert.deepEqual(await writes(), [
    ['save_workspace_pins', { id: 'project', revision: 'initial', pins: [{ path: a, position }] }],
    ['save_workspace_pins', { id: 'project', revision: 'initial+', pins: [] }],
  ])
  await pin(a).waitFor()
  assert.equal((await opens()).length, 1)
  assert.deepEqual(errors, [])
})

test('restore is session-only, preserving the dirty buffer and note draft until a guarded open', async t => {
  const { page, editor, key, click, manage, session, snapshot, quick, toggle, pin, writes, opens, status, errors } = await snapshots(t)
  await quick(b)
  await toggle()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F9')
  await click('New · L1')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep my note')
  await manage()
  await snapshot.getByText(a).waitFor()
  await session.getByText(b).waitFor()
  await click('Restore pins')
  await key('Enter')
  await session.getByText(b).waitFor()
  await click('Restore pins')
  await click('Replace session pins')
  await session.getByText(a).waitFor()
  await click('Close')
  await pin(a).waitFor()
  assert.equal(await pin(b).count(), 0)
  assert.equal((await opens()).length, 1)
  assert.deepEqual(await writes(), [])
  await pin(a).click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal(await draft.inputValue(), 'Keep my note')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['export const other = 2'])
  await status('Unsaved')
  await pin(a).click()
  await click('Discard and open…')
  await page.locator('.glimpse-editor[data-reading-level="3"]').waitFor()
  await page.keyboard.insertText('!')
  assert.match(await editor.innerText(), /const !end/)
  assert.equal((await opens()).length, 2)
  assert.deepEqual(await writes(), [])
  assert.deepEqual(errors, [])
})

test('startup restore never opens a file, stale loads cannot cross workspaces', async t => {
  const { page, key, click, row, pin, view, requests, snapshot, opens, errors } = await snapshots(t, [saved], 360)
  await key('Control+Shift+o')
  await page.getByRole('button', { name: 'Manage workspace pins' }).waitFor()
  assert.deepEqual(await requests(), [])
  await page.evaluate(() => { window.pause = 'load_workspace_pins' })
  await click('Manage workspace pins')
  await page.waitForFunction(() => !!window.release)
  await key('Escape')
  await view.waitFor({ state: 'hidden' })
  await page.evaluate(b => {
    window.pause = ''
    window.root = { id: 'other', name: 'other' }
    window.snapshot = { revision: 'other', pins: [{ path: b }] }
  }, b)
  await click('Change folder…')
  await page.getByRole('button', { name: 'other', exact: true }).waitFor()
  await click('Manage workspace pins')
  await snapshot.getByText(b).waitFor()
  await page.evaluate(() => window.release())
  await click('Restore pins')
  await click('Replace session pins')
  await view.getByText(/Session pins restored/).waitFor()
  await key('Escape')
  await key('Escape')
  await row.waitFor()
  const reading = await page.getByRole('button', { name: 'Reading', exact: true }).boundingBox()
  const bar = await row.boundingBox()
  assert.ok(bar.y + bar.height <= reading.y)
  assert.equal(await pin(a).count(), 0)
  await pin(b).waitFor()
  assert.deepEqual(await opens(), [])
  assert.deepEqual((await requests()).map(([, args]) => args.id), ['project', 'other', 'other'])
  assert.deepEqual(errors, [])
})

test('restore rechecks the preview, and stale saves require review instead of overwriting', async t => {
  const { page, key, click, quick, toggle, snapshot, session, view, writes, errors } = await snapshots(t)
  await quick(b)
  await toggle()
  await click('Manage pins')
  await snapshot.getByText(a).waitFor()
  await page.evaluate(() => { window.snapshot.pins = [] })
  await click('Restore pins')
  await click('Replace session pins')
  await view.getByText(/Review the updated preview/).waitFor()
  await session.getByText(b).waitFor()
  assert.ok(await view.getByRole('button', { name: 'Restore pins' }).isDisabled())
  assert.deepEqual(await writes(), [])
  await page.evaluate(saved => { window.snapshot = { revision: 'changed', pins: [saved] } }, saved)
  await click('Save pins')
  await click('Save snapshot')
  await view.getByRole('alert').waitFor()
  assert.equal(await snapshot.count(), 0)
  await click('Reload saved pins')
  await snapshot.getByText(a).waitFor()
  assert.equal((await writes()).length, 1)
  await page.evaluate(b => { window.excluded = b }, b)
  await click('Save pins')
  await click('Save snapshot')
  await view.getByText(/Skipped 1/).waitFor()
  await session.getByText(b).waitFor()
  await snapshot.getByText('No saved pins available.').waitFor()
  assert.deepEqual((await writes()).map(([, args]) => args.revision), ['initial', 'changed'])
  await key('Escape')
  assert.deepEqual(errors, [])
})

test('restoring an active path keeps its saved location for reopen without moving the live caret', async t => {
  const { page, editor, click, quick, manage, session, opens, requests, errors } = await snapshots(t)
  await quick(a)
  await manage()
  await click('Restore pins')
  await click('Replace session pins')
  await session.getByText('Line 3 · Column 7 · Level 3').waitFor()
  await click('Close')
  assert.equal((await opens()).length, 1)
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /Target/)
  await quick(b)
  await quick(a)
  await page.locator('.glimpse-editor[data-reading-level="3"]').waitFor()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /const end/)
  assert.deepEqual((await requests()).map(([cmd]) => cmd), ['load_workspace_pins', 'load_workspace_pins'])
  assert.deepEqual(errors, [])
})

test('empty and invalid pin lists never replace the session or issue automatic writes', async t => {
  const { page, click, quick, manage, snapshot, view, writes, opens, errors } = await snapshots(t, [])
  await quick(a)
  await page.evaluate(() => { window.rejectPins = true })
  await manage()
  await view.getByRole('alert').waitFor()
  for (const pins of [[{ path: '../outside' }], [{ ...saved, text: 'invalid' }], [saved, saved], [{ ...saved, position: { ...saved.position, column: 0 } }]]) {
    await page.evaluate(pins => { window.rejectPins = false; window.snapshot.pins = pins }, pins)
    await click('Reload saved pins')
    await view.getByText(/Invalid/).waitFor()
    assert.equal(await snapshot.count(), 0)
  }
  await page.evaluate(() => { window.snapshot.pins = [] })
  await click('Reload saved pins')
  await snapshot.getByText('No saved pins available.').waitFor()
  assert.ok(await view.getByRole('button', { name: 'Save pins' }).isDisabled())
  assert.ok(await view.getByRole('button', { name: 'Restore pins' }).isDisabled())
  assert.deepEqual(await writes(), [])
  assert.equal((await opens()).length, 1)
  assert.deepEqual(errors, [])
})

for (const pinned of [false, true]) {
  test('Quick Open keeps Next workspace file after returning to a ' + (pinned ? 'saved pin' : 'regular visit'), async t => {
    const { page, editor, quick, key, click, manage, opens, errors } = await snapshots(t)
    await quick(a)
    await key('ArrowDown')
    if (pinned) {
      await manage()
      await click('Restore pins')
      await click('Replace session pins')
      await click('Close')
    }
    await quick(b)
    await key('Control+p')
    await page.getByRole('option', { name: a, selected: true }).waitFor()
    await key('Enter')
    await page.getByLabel('/project/' + a, { exact: true }).waitFor()
    await page.locator('.glimpse-editor[data-reading-level="' + (pinned ? 3 : 4) + '"]').waitFor()
    assert.match(await editor.locator('.cm-activeLine').innerText(), pinned ? /const end/ : /Moon/)
    await key('Control+k')
    await page.getByLabel('Search commands').fill('Next workspace file')
    await page.getByRole('option').getByText('Next workspace file', { exact: true }).waitFor()
    await key('Enter')
    await page.getByLabel('/project/' + b, { exact: true }).waitFor()
    assert.deepEqual((await opens()).map(([, args]) => args.relativePath), [a, b, a, b])
    assert.deepEqual(errors, [])
  })
}

test('compact pin actions share one row and keep their full accessible names', async t => {
  const { quick, toggle, manage, view } = await snapshots(t, [saved], 320)
  await quick(a)
  await toggle()
  await manage()
  await view.getByText('Saved snapshot', { exact: false }).first().waitFor()
  const actions = ['Forget saved pins', 'Restore pins', 'Save pins']
  const bounds = await Promise.all(actions.map(name => view.getByRole('button', { name, exact: true }).boundingBox()))
  assert.ok(bounds.every(rect => rect.y === bounds[0].y))
})
