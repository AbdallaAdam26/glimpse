import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const source = 'first\r\nconst second = `\r\t🌙 Target and Target\nlast`'
const hit = { relativePath: 'src/main.ts', line: 3, column: 5, preview: '\t🌙 Target and Target' }
const other = { relativePath: 'other.txt', line: 1, column: 1, preview: 'Target <b>word</b>' }

async function setup(t, existing = false, width = 920) {
  const app = await (existing ? launch : start)(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(({ source, hit, other }) => {
    window.root = { id: 'opaque', name: 'project' }
    window.response = { matches: [other, hit], truncated: true, skipped: 2 }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'workspace_files') return { files: [hit.relativePath], truncated: false }
      if (cmd === 'load_notes') return { revision: 'notes', notes: [] }
      if (cmd === 'search_workspace') {
        if (window.slow) return new Promise(resolve => { window.finishSearch = resolve })
        if (window.fail) throw 'Folder unavailable'
        return structuredClone(window.response)
      }
      if (cmd === 'open_workspace_file') {
        if (window.unreadable) throw 'File no longer available'
        return { path: '/' + window.root.name + '/' + args.relativePath, text: args.relativePath === hit.relativePath ? source : other.preview }
      }
      throw Error(cmd)
    }
  }, { source, hit, other })
  const dialog = page.getByRole('dialog', { name: 'Find in Files' })
  const input = dialog.getByRole('combobox')
  const options = dialog.getByRole('option')
  const scans = async () => (await calls()).filter(([cmd]) => cmd === 'search_workspace')
  const opens = async () => (await calls()).filter(([cmd]) => cmd === 'open_workspace_file')
  async function search() {
    await key('Control+Shift+f')
    await input.fill('Target')
    await key('Enter')
    await options.first().waitFor()
  }
  return { ...app, dialog, input, options, search, scans, opens }
}

test('palette search is explicit, reports partial disk scope and opens the UTF-16 hit by keyboard', async t => {
  const { page, editor, key, dialog, input, options, calls, errors } = await setup(t, false, 360)
  await key('Control+k')
  await page.getByRole('combobox').fill('find in files')
  await key('Enter')
  await input.fill('Target')
  assert.deepEqual(await calls(), [['open_workspace', {}]])
  assert.match(await dialog.innerText(), /project · On disk · Literal · Case-sensitive/)
  await key('Enter')
  await dialog.getByText(/Partial results.*2 entries skipped/).waitFor()
  assert.equal(await options.count(), 2)
  assert.equal(await options.locator('b').count(), 0)
  assert.equal(await options.first().locator('mark').innerText(), 'Target')
  assert.match(await options.last().innerText(), /L3 · Col 5/)
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('ArrowDown')
  assert.equal(await input.getAttribute('aria-activedescendant'), 'match-1')
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  await editor.waitFor()
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /🌙 Target/)
  assert.deepEqual(await calls(), [
    ['open_workspace', {}], ['search_workspace', { id: 'opaque', query: 'Target' }],
    ['open_workspace_file', { id: 'opaque', relativePath: hit.relativePath }],
  ])
  assert.deepEqual(errors, [])
})

test('query validation counts UTF-8 bytes, preserves spaces and ignores late responses after edits and dismissal', async t => {
  const { page, key, dialog, input, options, scans, errors } = await setup(t)
  await key('Meta+Shift+f')
  await input.waitFor()
  await key('Enter')
  await dialog.getByText(/Enter text/).waitFor()
  const prevented = await input.evaluate(el => {
    const data = new DataTransfer()
    data.setData('text/plain', 'first\r\nsecond')
    return !el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })
  assert.ok(prevented)
  await dialog.getByText(/one line/).waitFor()
  await input.fill('🌙'.repeat(33))
  await key('Enter')
  await dialog.getByText(/128 UTF-8 bytes/).waitFor()
  assert.deepEqual(await scans(), [])
  await page.evaluate(() => { window.slow = true })
  await input.fill('🌙'.repeat(32))
  await key('Enter')
  await page.waitForFunction(() => !!window.finishSearch)
  await input.fill('  ')
  await page.evaluate(() => {
    window.slow = false
    window.response = { matches: [], truncated: false, skipped: 0 }
  })
  await dialog.getByRole('button', { name: 'Search', exact: true }).click()
  await dialog.getByText('No matches').waitFor()
  await page.evaluate(hit => window.finishSearch({ matches: [hit], truncated: true, skipped: 0 }), hit)
  assert.deepEqual((await scans()).map(([, args]) => args.query), ['🌙'.repeat(32), '  '])
  assert.equal(await options.count(), 0)
  await page.evaluate(() => { window.slow = true; window.finishSearch = undefined })
  await input.fill('Target')
  await key('Enter')
  await page.waitForFunction(() => !!window.finishSearch)
  await key('Escape')
  await key('Control+Shift+f')
  await input.waitFor()
  await page.evaluate(hit => window.finishSearch({ matches: [hit], truncated: false, skipped: 0 }), hit)
  await input.fill('target')
  assert.equal(await options.count(), 0)
  await page.evaluate(() => { window.slow = false; window.fail = true })
  await key('Enter')
  await dialog.getByText(/Folder unavailable/).waitFor()
  assert.equal(await input.inputValue(), 'target')
  assert.deepEqual(errors, [])
})

test('same workspace path reuses dirty source and drafts and reports a stale match without reopening', async t => {
  const { page, editor, key, search, options, opens, status, dialog, click, errors } = await setup(t)
  await key('Control+p')
  await page.getByRole('option').first().click()
  await editor.waitFor()
  const initial = await editor.elementHandle()
  await page.keyboard.insertText('// edited ')
  await key('F9')
  await page.getByRole('button', { name: /New · L1/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep me')
  await search()
  await options.last().click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  assert.equal(await draft.inputValue(), 'Keep me')
  await page.keyboard.insertText('changed')
  await search()
  await options.last().click()
  await page.getByRole('alert').getByText(/no longer matches/).waitFor()
  assert.equal((await opens()).length, 1)
  assert.ok(await initial.evaluate(el => el.isConnected))
  assert.match(await editor.innerText(), /changed and Target/)
  assert.equal(await draft.inputValue(), 'Keep me')
  await status('Unsaved')
  await click('Undo')
  assert.match(await editor.innerText(), /Target and Target/)
  assert.deepEqual(errors, [])
})

test('canceling a folder or discard and failing to open another file keep unsaved work and draft focus', async t => {
  const { page, key, editor, click, input, dialog, scans, search, options, opens, errors } = await setup(t, true)
  await page.evaluate(() => { window.root = null })
  await key('Control+Shift+f')
  await page.waitForFunction(() => window.calls.some(([cmd]) => cmd === 'open_workspace'))
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await scans(), [])
  await page.evaluate(() => { window.root = { id: 'another', name: 'project' } })
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await page.keyboard.insertText('// local ')
  await key('F9')
  await page.getByRole('button', { name: /New · L1/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Draft')
  await search()
  await key('Enter')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal(await input.inputValue(), 'Target')
  assert.ok(await input.evaluate(el => el === document.activeElement))
  assert.deepEqual(await opens(), [])
  await page.evaluate(() => { window.unreadable = true })
  await options.first().click()
  await click('Discard and open…')
  await dialog.getByText(/File no longer available/).waitFor()
  await key('Escape')
  assert.equal(await draft.inputValue(), 'Draft')
  assert.ok(await draft.evaluate(el => el === document.activeElement))
  assert.match(await editor.innerText(), /local first/)
  assert.deepEqual(errors, [])
})

test('a new workspace with the same relative path requires a guarded open and selects the new match', async t => {
  const { page, key, click, editor, search, options, scans, opens, status, errors } = await setup(t)
  await search()
  await options.last().click()
  await editor.waitFor()
  await page.keyboard.insertText('modified')
  await status('Unsaved')
  await page.evaluate(() => { window.root = { name: 'second', id: 'next' } })
  await click('Folder')
  await click('Change folder…')
  await page.getByRole('navigation', { name: 'Folder path' }).getByText('second').waitFor()
  await click('Close')
  await search()
  await key('PageDown')
  await key('Enter')
  await page.getByText(/Discard unsaved changes/).waitFor()
  assert.equal((await opens()).length, 1)
  await click('Discard and open…')
  await page.locator('.cm-content[aria-label="/second/src/main.ts"]').waitFor()
  await status('Saved')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  assert.deepEqual((await scans()).at(-1), ['search_workspace', { id: 'next', query: 'Target' }])
  assert.deepEqual((await opens()).at(-1), ['open_workspace_file', { id: 'next', relativePath: hit.relativePath }])
  assert.deepEqual(errors, [])
})
