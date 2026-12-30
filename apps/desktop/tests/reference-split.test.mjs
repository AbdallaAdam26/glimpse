import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const main = 'src/app.ts'
const other = 'lib/helper.py'
const alternate = 'other.ts'
const text = 'function main() {\n  return helper()\n}'
const python = 'def helper():\n    return 42'
const focused = loc => loc.evaluate(el => el === document.activeElement)

async function setup(t, width = 1100) {
  const app = await start(t, 'direct', width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(({ main, other, alternate, text, python }) => {
    window.root = { id: 'scope', name: 'project' }
    window.files = { [main]: text, [other]: python, [alternate]: 'const other = true' }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'workspace_files') return { files: Object.keys(window.files), truncated: true }
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'load_notes') return { revision: 'one', notes: [] }
      const { relativePath } = args
      const text = window.files[relativePath]
      if (cmd === 'open_workspace_file') return { path: '/project/' + relativePath, text }
      if (cmd === 'read_workspace_reference') {
        if (window.defer) await new Promise(resolve => { window.release = resolve })
        if (window.deny) throw 'Excluded'
        return { relativePath: window.wrong ?? relativePath, text }
      }
      throw Error(cmd)
    }
  }, { main, other, alternate, text, python })
  const primary = page.locator('.source-pane .cm-content')
  const pane = page.getByRole('region', { name: 'Read-only reference' })
  const reference = pane.locator('.cm-content')
  const handle = page.getByRole('separator', { name: 'Resize source and reference' })
  const picker = page.getByRole('dialog', { name: 'Open reference file' })
  const reads = async () => (await calls()).filter(([cmd]) => cmd === 'read_workspace_reference')
  async function quick(path, load) {
    await key('Control+p')
    await page.getByRole('option', { name: path, exact: true }).click()
    await page.getByLabel('/project/' + path, { exact: true }).waitFor(load)
  }
  async function choose() {
    await key('Control+k')
    await page.getByLabel('Search commands').fill('open reference file')
    await page.getByRole('option', { name: /Open reference file/ }).waitFor()
    await key('Enter')
    await picker.getByText(/Partial results/).waitFor()
  }
  async function open(path = other) {
    await choose()
    await picker.getByRole('combobox').fill(path)
    await picker.getByRole('option', { name: path, exact: true }).waitFor()
    await key('Enter')
    await pane.waitFor()
  }
  await quick(main, initialLoad)
  return { ...app, primary, reference, pane, handle, reads, picker, quick, choose, open }
}

test('read-only reference isolates shortcuts and preserves unsaved source, undo, history and a note draft', async t => {
  const { page, key, click, calls, primary, pane, reference, picker, choose, reads, open, status, errors } = await setup(t, 1220)
  const original = await primary.elementHandle()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F9')
  await click('New · L1')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this')
  await choose()
  assert.equal(await picker.getByRole('option', { name: main }).count(), 0)
  await key('Escape')
  assert.ok(await focused(draft))
  assert.deepEqual(await reads(), [])
  await open()
  await reference.waitFor()
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  assert.deepEqual(await reads(), [['read_workspace_reference', { id: 'scope', path: '/project/' + main, relativePath: other }]])
  assert.ok(await focused(reference))
  await page.keyboard.type('x')
  for (const shortcut of ['Meta+n', 'Control+n', 'Meta+s', 'Control+s', 'Meta+z', 'Control+z', 'Control+Shift+p', 'F8']) await key(shortcut)
  assert.equal(await page.getByRole('dialog').count(), 0)
  for (const palette of [() => key('Control+k'), () => click('Commands')]) {
    await palette()
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor()
    assert.equal(await page.getByRole('option', { name: /New File|Save file|Undo|Redo|Go to Symbol|Move line|Copy line|Indent|Toggle comment|Select next occurrence|Select current block|Select matches in current block|syntax issue|Copy visible|Copy exact/ }).count(), 0)
    await key('Escape')
    assert.ok(await focused(reference))
  }
  assert.equal(await reference.innerText(), python)
  assert.equal(await primary.innerText(), 'export ' + text)
  assert.equal((await calls()).some(([cmd]) => cmd === 'save_file' || cmd === 'create_file'), false)
  await click('History')
  await page.getByText('No saved revisions for this file.').waitFor()
  assert.deepEqual((await calls()).at(-1), ['list_history', { path: '/project/' + main }])
  await key('Escape')
  await page.evaluate(path => { window.files[path] = 'updated' }, other)
  assert.equal(await reference.innerText(), python)
  await pane.getByRole('button', { name: 'Refresh' }).click()
  await reference.getByText('updated').waitFor()
  await click('Close reference')
  assert.ok(await focused(primary))
  assert.ok(await original.evaluate(el => el.isConnected))
  assert.equal(await draft.inputValue(), 'Keep this')
  await click('Undo')
  await status('Saved')
  assert.equal(await primary.innerText(), text)
  assert.deepEqual(errors, [])
})

test('the separator handles pointer and keyboard resizing across wide and stacked layouts', async t => {
  const { page, key, handle, primary, reference, open, errors } = await setup(t)
  await open()
  await reference.waitFor()
  for (const stacked of [false, true]) {
    await page.setViewportSize({ width: stacked ? 360 : 1100, height: 640 })
    const axis = stacked ? 'horizontal' : 'vertical'
    await page.locator('[role=separator][aria-orientation=' + axis + ']').waitFor()
    const size = async () => (await primary.boundingBox())[stacked ? 'height' : 'width']
    await handle.focus()
    await key('Home')
    const small = await size()
    await key(stacked ? 'ArrowDown' : 'ArrowRight')
    assert.ok(await size() > small)
    const { x, y, width, height } = await handle.boundingBox()
    const before = await size()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + (stacked ? 0 : 80), y + height / 2 + (stacked ? 60 : 0))
    await page.mouse.up()
    assert.ok(await size() > before)
    await key('End')
    assert.equal(await handle.getAttribute('aria-valuenow'), '65')
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.ok(await reference.isVisible())
  }
  assert.deepEqual(errors, [])
})

test('closing, replacing, changing files and changing workspaces discard pending reference reads', async t => {
  const { page, key, click, primary, pane, reference, quick, open, errors } = await setup(t)
  async function pending() {
    await page.evaluate(() => { window.defer = true })
    await open()
    await pane.getByRole('status').waitFor()
    await page.waitForFunction(() => !!window.release)
    assert.ok(await pane.getByRole('button', { name: 'Refresh' }).isDisabled())
    await page.evaluate(() => { window.defer = false })
  }
  const release = () => page.evaluate(() => { window.release(); delete window.release })
  await pending()
  await click('Close reference')
  await release()
  assert.equal(await pane.count(), 0)
  assert.ok(await focused(primary))
  await pending()
  await open(alternate)
  await reference.waitFor()
  await release()
  assert.equal(await reference.innerText(), 'const other = true')
  await pending()
  await quick(alternate)
  await release()
  assert.equal(await pane.count(), 0)
  await pending()
  await key('Control+Shift+o')
  await page.evaluate(() => { window.root = { id: 'new', name: 'other' } })
  await click('Change folder…')
  await pane.waitFor({ state: 'hidden' })
  await key('Escape')
  await release()
  assert.equal(await pane.count(), 0)
  assert.equal(await primary.innerText(), 'const other = true')
  await key('Control+k')
  assert.equal(await page.getByRole('option', { name: /Open reference file/ }).count(), 0)
  assert.deepEqual(errors, [])
})

test('explicit refresh rejects excluded, mismatched and oversized snapshots and can retry', async t => {
  const { page, pane, open, reference, reads, primary, click, errors } = await setup(t)
  await open()
  await reference.waitFor()
  await page.evaluate(() => { window.deny = true })
  await click('Refresh')
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  await page.evaluate(() => { window.deny = false; window.wrong = 'wrong.py' })
  await click('Refresh')
  await pane.getByRole('alert').waitFor()
  await page.evaluate(path => { window.wrong = undefined; window.files[path] = '🌙'.repeat(131073) }, other)
  await click('Refresh')
  await pane.getByRole('alert').waitFor()
  await page.evaluate(path => { window.files[path] = '' }, other)
  await click('Refresh')
  await reference.waitFor()
  assert.equal(await reference.textContent(), '')
  assert.equal((await reads()).length, 5)
  assert.equal(await primary.innerText(), text)
  assert.deepEqual(errors, [])
})

test('reference levels stay independent and live Preview lines preserve both buffers and primary undo', async t => {
  const { page, click, primary, reference, pane, open, reads, status, errors } = await setup(t)
  const code = 'function sum(n: number) {\n  if (!n) return 0\n  const a = n + 1\n  const b = a + n\n  record(b)\n  return b\n}'
  await primary.focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(code)
  await page.evaluate(({ alternate, code }) => { window.files[alternate] = code }, { alternate, code })
  await click('Preview')
  await open(alternate)
  const snapshot = await reference.elementHandle()
  const level = pane.getByRole('combobox', { name: 'Reference reading level' })
  assert.equal(await level.inputValue(), '4')
  assert.equal(await reference.innerText(), code)
  await level.selectOption('2')
  assert.doesNotMatch(await reference.innerText(), /return b/)
  assert.equal(await primary.locator('.cm-line').count(), 5)
  await level.selectOption('3')
  assert.equal(await reference.locator('.cm-line').count(), 5)
  await click('Source')
  assert.equal(await primary.innerText(), code)
  await click('Reading')
  await page.getByLabel('Preview lines').selectOption('1')
  await click('Done')
  assert.equal(await reference.locator('.cm-line').count(), 3)
  assert.equal(await primary.innerText(), code)
  await level.selectOption('4')
  assert.equal(await reference.innerText(), code)
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  assert.ok(await snapshot.evaluate(el => el.isConnected))
  assert.equal((await reads()).length, 1)
  await status('Unsaved')
  await click('Close reference')
  await click('Undo')
  await status('Saved')
  assert.equal(await primary.innerText(), text)
  assert.deepEqual(errors, [])
})

test('narrow reference selector is keyboard reachable, resets between files and skips plain text', async t => {
  const { page, pane, reference, key, open, click, errors } = await setup(t, 320)
  const plain = 'docs/notes.txt'
  await page.evaluate(path => { window.files[path] = 'notes' }, plain)
  await open()
  await reference.waitFor()
  const level = pane.getByRole('combobox', { name: 'Reference reading level' })
  assert.deepEqual(await level.locator('option').allTextContents(), ['Summary', 'Preview', 'Source'])
  for (let i = 0; i < 3; i++) await key('Shift+Tab')
  assert.ok(await focused(level))
  await page.keyboard.type('sum')
  assert.equal(await level.inputValue(), '2')
  assert.doesNotMatch(await reference.innerText(), /return 42/)
  assert.ok(await pane.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth &&
    el.querySelector('strong').clientWidth > 0 && document.body.scrollWidth <= innerWidth))
  await click('Refresh')
  await reference.waitFor()
  assert.equal(await level.inputValue(), '2')
  assert.doesNotMatch(await reference.innerText(), /return 42/)
  await open(alternate)
  await reference.getByText('other', { exact: true }).waitFor()
  assert.equal(await level.inputValue(), '4')
  await open(plain)
  await reference.getByText('notes').waitFor()
  assert.equal(await level.count(), 0)
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})

test('Reading switches live block treatments on both panes without reopening or changing source', async t => {
  const { page, click, primary, reference, open, reads, status, errors } = await setup(t, 410)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await open()
  await reference.waitFor()
  const panes = [primary, reference]
  const mounted = await Promise.all(panes.map(loc => loc.elementHandle()))
  await click('Reading')
  const select = page.getByRole('combobox', { name: 'Block treatment' })
  assert.equal(await select.inputValue(), 'minimal')
  for (const mode of ['minimal', 'bordered', 'guides', 'document', 'minimal']) {
    if (await select.inputValue() !== mode) {
      await select.selectOption(mode)
      const expected = { defaultLevel: 4, fontSize: 14 }
      if (mode !== 'minimal') expected.blockTreatment = mode
      assert.deepEqual(await page.evaluate(() => window.preferences.at(-1)[1].settings), expected)
    }
    for (const pane of panes) {
      for (const style of ['minimal', 'bordered', 'guides']) {
        assert.equal(await pane.locator('.glimpse-' + style).count() > 0, mode === style, mode + ' / ' + style)
      }
    }
  }
  await click('Done')
  for (const node of mounted) assert.ok(await node.evaluate(el => el.isConnected))
  assert.equal((await reads()).length, 1)
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  assert.equal(await reference.innerText(), python)
  assert.equal(await primary.innerText(), 'export ' + text)
  await click('Close reference')
  await click('Undo')
  await status('Saved')
  assert.equal(await primary.innerText(), text)
  assert.deepEqual(errors, [])
})

test('inline summaries stay in the primary pane and out of the source save', async t => {
  const { page, primary, reference, calls, status, open, key, click, errors } = await setup(t)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await open()
  await reference.waitFor()
  const snapshot = await reference.elementHandle()
  await click('Reading')
  await page.getByLabel('Summary placement').selectOption('inline')
  await click('Done')
  await primary.locator('.glimpse-inline-summary').waitFor()
  assert.equal(await page.locator('.glimpse-inline-summary').count(), 1)
  assert.equal(await reference.innerText(), python)
  assert.ok(await snapshot.evaluate(el => el.isConnected))
  await primary.focus()
  await key('Control+s')
  await status('Saved')
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'save_file'), [
    ['save_file', { path: '/project/' + main, original: text, text: 'export ' + text }],
  ])
  assert.deepEqual(errors, [])
})

test('compact reference Find keeps the first result in view at the smallest split', async t => {
  const { page, key, handle, reference, open, pane, errors } = await setup(t, 320)
  await open()
  await reference.waitFor()
  await handle.focus()
  await key('End')
  await reference.focus()
  await key('ControlOrMeta+f')
  await pane.locator('input[name=search]').fill('helper')
  await key('Enter')
  const match = pane.locator('.cm-searchMatch').first()
  await match.waitFor()
  for (const height of [540, 420, 320]) {
    await page.setViewportSize({ width: 320, height })
    assert.ok(await pane.locator('.cm-panels-top').evaluate(el => el.scrollHeight <= el.clientHeight))
    assert.ok(await match.evaluate(el => {
      const row = el.getBoundingClientRect()
      const view = el.closest('.cm-scroller').getBoundingClientRect()
      return row.top >= view.top && row.bottom <= view.bottom
    }))
    assert.ok(await pane.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight <= 36))
  }
  assert.deepEqual(errors, [])
})
