import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const original = 'const value = "🌙"\r\n'
const external = 'const value = "external"\r\n'

async function setup(t, width = 1050) {
  const app = await launch(t, original, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key } = app
  await page.evaluate(external => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.disk = external
    window.reads = []
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!['read_active_disk', 'save_copy', 'load_notes'].includes(cmd)) return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') return { revision: 'test', notes: [] }
      if (cmd === 'read_active_disk') {
        if (window.slow) return new Promise(resolve => window.reads.push(resolve))
        if (window.readError) throw 'File unavailable'
        return window.disk
      }
      if (window.copyError) throw 'Destination already exists'
      if (window.pending) return new Promise(resolve => { window.finishCopy = resolve })
      return !window.cancelCopy
    }
  }, external)
  const dialog = page.getByRole('dialog', { name: 'Compare with Disk' })
  const notice = page.locator('.recovery')
  const source = page.locator('.glimpse-buffer .cm-content')
  async function command(name) {
    await key('Control+k')
    const picker = page.getByRole('combobox', { name: 'Search commands' })
    await picker.fill(name)
    await key('Enter')
    await picker.waitFor({ state: 'hidden' })
  }
  return { ...app, dialog, notice, source, command }
}

test('failed save compares the live source, copies its original endings and keeps the undo baseline', async t => {
  const { page, source, key, path, dialog, notice, calls, status, click, errors } = await setup(t)
  const editor = await source.elementHandle()
  await page.keyboard.insertText('export ')
  await page.evaluate(() => { window.conflict = true })
  await key('Control+s')
  await notice.getByText(/File changed on disk/).waitFor()
  assert.match(await notice.innerText(), /example.ts/)
  assert.equal((await calls()).length, 2)
  const compare = notice.getByRole('button', { name: 'Compare with Disk' })
  await compare.focus()
  await key('Enter')
  await dialog.getByText('Read-only', { exact: true }).waitFor()
  const readOnly = dialog.locator('[aria-readonly=true]')
  await readOnly.focus()
  assert.equal(await readOnly.evaluate(el => el.isContentEditable), false)
  await dialog.getByText(/external/).first().waitFor()
  assert.match(await dialog.innerText(), /export/)
  await key('Control+s')
  await dialog.getByRole('button', { name: 'Save a Copy' }).click()
  await dialog.getByText(/Copy saved/).waitFor()
  await key('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await compare.evaluate(el => el === document.activeElement))
  assert.ok(await editor.evaluate(el => el.isConnected))
  await status('Unsaved')
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await status('Unsaved')
  await key('Control+s')
  await notice.getByText(/File changed on disk/).waitFor()
  await status('Unsaved')
  const text = 'export ' + original
  assert.deepEqual(await calls(), [
    ['open_file', {}], ['save_file', { path, original, text }],
    ['read_active_disk', { path }], ['save_copy', { path, text }],
    ['save_file', { path, original, text }],
  ])
  assert.deepEqual(errors, [])
})

test('refresh, dismissal and same-path reopen reject late disk responses', async t => {
  const { page, key, dialog, command, source, calls, errors } = await setup(t)
  await page.evaluate(() => { window.slow = true })
  await command('Compare with Disk')
  await dialog.getByText(/Reading from disk/).waitFor()
  await dialog.getByRole('button', { name: 'Refresh' }).click()
  await page.waitForFunction(() => window.reads.length === 2)
  await page.evaluate(text => window.reads[1](text), original)
  await dialog.getByText(/matches the file/).waitFor()
  await page.evaluate(() => window.reads[0]('obsolete'))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.match(await dialog.innerText(), /matches the file/)
  await dialog.getByRole('button', { name: 'Refresh' }).click()
  await page.waitForFunction(() => window.reads.length === 3)
  await key('Escape')
  assert.ok(await source.evaluate(el => el === document.activeElement))
  await page.evaluate(() => { window.next.text = 'reopened'; window.slow = false; window.disk = 'reopened' })
  await key('Control+o')
  await source.getByText('reopened').waitFor()
  await command('Compare with Disk')
  await dialog.getByText(/matches the file/).waitFor()
  await page.evaluate(() => window.reads[2]('stale'))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.match(await dialog.innerText(), /matches the file/)
  await dialog.getByRole('button', { name: 'Close' }).click()
  assert.ok(await source.evaluate(el => el === document.activeElement))
  assert.deepEqual(await source.locator('.cm-line').allTextContents(), ['reopened'])
  assert.equal((await calls()).filter(([cmd]) => cmd === 'read_active_disk').length, 4)
  assert.deepEqual(errors, [])
})

test('read failure still allows a copy, cancellation and a failed destination leave a clean buffer clean', async t => {
  const { page, dialog, key, command, status, errors, calls, path } = await setup(t, 360)
  await page.evaluate(() => { window.readError = true; window.cancelCopy = true })
  await command('Compare with Disk')
  await dialog.getByText(/File unavailable/).waitFor()
  const copy = dialog.getByRole('button', { name: 'Save a Copy' })
  await copy.click()
  await dialog.getByText('Copy canceled.').waitFor()
  await page.evaluate(() => { window.copyError = true })
  await copy.click()
  await dialog.getByText(/Destination already exists/).waitFor()
  await page.evaluate(() => { window.readError = false })
  await dialog.getByRole('button', { name: 'Refresh' }).click()
  await dialog.getByText(/external/).first().waitFor()
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  await status('Saved')
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'save_copy'),
    Array(2).fill(['save_copy', { path, text: original }]))
  assert.deepEqual(errors, [])
})

test('copy from Commands preserves the note draft and blocks competing file requests until settled', async t => {
  const { page, path, key, status, calls, command, notice, errors } = await setup(t)
  await page.keyboard.insertText('export ')
  await key('F9')
  await page.getByRole('button', { name: /New ·/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Private draft')
  await command('Compare with Disk')
  await key('Escape')
  assert.ok(await draft.evaluate(el => el === document.activeElement))
  await page.evaluate(() => { window.pending = true })
  await command('Save a Copy')
  await status('Copying…')
  await key('Control+o')
  await key('Control+k')
  await page.evaluate(() => window.finishCopy(true))
  await notice.getByText(/Copy saved/).waitFor()
  await status('Unsaved')
  assert.equal(await draft.inputValue(), 'Private draft')
  assert.deepEqual(await calls(), [
    ['open_file', {}], ['load_notes', { path }], ['read_active_disk', { path }], ['save_copy', { path, text: 'export ' + original }],
  ])
  await key('Control+o')
  await page.getByText(/unsaved note draft/).waitFor()
  await key('Escape')
  assert.equal(await draft.inputValue(), 'Private draft')
  assert.deepEqual(errors, [])
})

test('the recovery notice saves one snapshot and later edits remain unsaved', async t => {
  const { page, path, key, notice, source, calls, status, errors } = await setup(t, 360)
  await page.keyboard.insertText('export ')
  await page.evaluate(() => { window.conflict = true; window.pending = true })
  await key('Control+s')
  const copy = notice.getByRole('button', { name: 'Save a Copy' })
  await copy.click()
  await status('Copying…')
  assert.ok(await copy.isDisabled())
  await key('Enter')
  await source.focus()
  await page.keyboard.insertText('/* edit */')
  await page.evaluate(() => window.finishCopy(true))
  await notice.getByText(/Copy saved/).waitFor()
  await status('Unsaved')
  assert.match(await source.innerText(), /edit/)
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'save_copy'),
    [['save_copy', { path, text: 'export ' + original }]])
  await notice.getByRole('button', { name: 'Dismiss' }).click()
  await notice.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('change arrows respond only when a further change is available', async t => {
  const { page, dialog, command } = await setup(t, 360)
  const middle = Array.from({ length: 30 }, (_, i) => 'line ' + i).join('\n')
  await page.evaluate(text => { window.disk = 'old start\r\n' + text + '\r\nold end' }, middle.replaceAll('\n', '\r\n'))
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('new start\n' + middle + '\nnew end')
  await command('Compare with Disk')
  const previous = dialog.getByRole('button', { name: 'Previous change' })
  const next = dialog.getByRole('button', { name: 'Next change' })
  const border = button => button.evaluate(node => getComputedStyle(node).borderColor)
  await dialog.getByText('Change 1 of 2').waitFor()
  for (const [inactive, active] of [[previous, next], [next, previous]]) {
    await page.mouse.move(1, 1)
    const idle = await border(inactive)
    await inactive.hover()
    assert.equal(await border(inactive), idle)
    const ready = await border(active)
    await active.hover()
    assert.notEqual(await border(active), ready)
    await active.click()
  }
  await dialog.getByText('Change 1 of 2').waitFor()
})

test('comparison clears prior copy feedback on refresh and reload review', async t => {
  const { page, dialog, command, key, errors } = await setup(t, 360)
  await page.evaluate(() => { window.cancelCopy = true })
  await command('Compare with Disk')
  for (const action of ['Refresh', 'Reload from Disk']) {
    const copy = dialog.getByRole('button', { name: 'Save a Copy' })
    await copy.click()
    const message = dialog.getByText('Copy canceled.')
    await message.waitFor()
    assert.ok(await copy.evaluate(el => el === document.activeElement))
    const trigger = dialog.getByRole('button', { name: action })
    await trigger.click()
    if (action === 'Reload from Disk') await key('Escape')
    assert.equal(await message.count(), 0)
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
  }
  assert.deepEqual(errors, [])
})

test('disk status fits its message and expands only for differences', async t => {
  const { page, dialog, command, errors } = await setup(t, 720)
  const refresh = dialog.getByRole('button', { name: 'Refresh' })
  const reload = dialog.getByRole('button', { name: 'Reload from Disk' })
  await page.evaluate(() => { window.readError = true })
  await command('Compare with Disk')
  await dialog.getByText(/File unavailable/).waitFor()
  assert.equal(await reload.count(), 0)
  assert.ok((await dialog.boundingBox()).height < 240)
  await page.setViewportSize({ width: 320, height: 420 })
  await page.evaluate(text => { window.readError = false; window.disk = text }, original)
  await refresh.click()
  await dialog.getByText(/matches the file/).waitFor()
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight < 265))
  assert.ok(await reload.isVisible())
  await page.evaluate(text => { window.disk = text }, external)
  await refresh.click()
  await dialog.getByText(/external/).first().waitFor()
  assert.ok(await dialog.evaluate(el => el.offsetHeight >= innerHeight - 76))
  assert.ok(await refresh.evaluate(el => document.activeElement === el))
  assert.deepEqual(errors, [])
})
