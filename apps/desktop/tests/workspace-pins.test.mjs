import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const a = 'src/main.ts'
const b = 'tests/main.ts'
const text = 'const Target = 1\nconst title = "🌙 Moon"\nconst end = 3'
const focused = locator => locator.evaluate(node => document.activeElement === node)

async function setup(t, width = 960) {
  const app = await start(t, 'direct', width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  await page.evaluate(({ a, b, text }) => {
    window.root = { id: 'project', name: 'project' }
    window.files = { [a]: text, [b]: 'const other = 2' }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'workspace_files') return { files: Object.keys(window.files), truncated: false }
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'load_notes') return { revision: 'v1', notes: [] }
      if (cmd === 'search_workspace') return {
        matches: [{ relativePath: a, line: 1, column: 7, preview: 'const Target = 1' }], truncated: false, skipped: 0,
      }
      if (cmd === 'open_workspace_file') {
        if (window.delay) await new Promise(resolve => { window.finish = resolve })
        if (window.failure) throw window.failure
        return { path: '/' + args.id + '/' + args.relativePath, text: window.files[args.relativePath] }
      }
      throw Error(cmd)
    }
  }, { a, b, text })
  const row = page.getByRole('navigation', { name: 'Pinned files' })
  const pin = path => row.getByRole('button', { name: path, exact: true })
  const opens = async () => (await calls()).filter(([cmd]) => cmd === 'open_workspace_file')
  async function quick(path) {
    await key('Control+p')
    await page.getByRole('option', { name: path, exact: true }).click()
    await page.getByRole('dialog', { name: 'Quick Open' }).waitFor({ state: 'hidden' })
    await page.getByLabel('/project/' + path, { exact: true }).waitFor()
  }
  async function toggle(pinned = false) {
    await key('Control+k')
    const command = (pinned ? 'Unpin' : 'Pin') + ' current file'
    await page.getByRole('combobox').fill(command)
    await page.getByRole('option').getByText(command, { exact: true }).waitFor()
    await key('Enter')
  }
  return { ...app, row, pin, opens, quick, toggle }
}

test('pins restore caret and level on fresh disk text, with keyboard switching and distinct narrow labels', async t => {
  const { page, editor, key, click, row, pin, quick, toggle, opens, errors } = await setup(t, 360)
  await quick(a)
  assert.equal(await row.count(), 0)
  await key('ArrowDown')
  await key('End')
  await key('ArrowLeft')
  await toggle()
  assert.equal(await pin(a).innerText(), 'main.ts')
  await click('Preview')
  await quick(b)
  await toggle()
  assert.equal(await pin(a).innerText(), a)
  assert.equal(await pin(b).innerText(), b)
  assert.equal(await pin(b).getAttribute('aria-current'), 'page')
  await page.evaluate(a => { window.files[a] += '\nconst fresh = true' }, a)
  await pin(b).focus()
  await key('ArrowLeft')
  assert.ok(await focused(pin(a)))
  await key('Enter')
  await editor.getByText('fresh', { exact: true }).waitFor()
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '3')
  assert.ok(await focused(editor))
  assert.equal(await editor.count(), 1)
  await page.keyboard.insertText('!')
  assert.match(await editor.innerText(), /🌙 Moon!"/)
  await click('Undo')
  await pin(a).click()
  assert.ok(await focused(editor))
  assert.deepEqual((await opens()).map(([, args]) => args), [a, b, a].map(relativePath => ({ id: 'project', relativePath })))
  assert.ok(await row.evaluate(node => node.clientWidth <= innerWidth && document.body.scrollWidth <= innerWidth))
  await toggle(true)
  assert.equal(await pin(a).count(), 0)
  await click('Unpin ' + b)
  assert.equal(await row.count(), 0)
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('canceled, excluded and delayed pin opens preserve unsaved source and F9 draft until success', async t => {
  const { page, editor, key, click, pin, quick, toggle, opens, status, errors } = await setup(t)
  await quick(a)
  await toggle()
  await quick(b)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F9')
  await click('New · L1')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this')
  await pin(a).click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal((await opens()).length, 2)
  assert.ok(await focused(pin(a)))
  await page.evaluate(() => { window.failure = 'Excluded by workspace rules'; window.delay = true })
  await key('Enter')
  await click('Discard and open…')
  await page.waitForFunction(() => !!window.finish)
  assert.ok(await pin(a).isDisabled())
  await pin(a).evaluate(node => node.click())
  await page.evaluate(() => window.finish())
  await page.getByRole('alert').getByText(/Excluded by workspace rules/).waitFor()
  assert.equal((await opens()).length, 3)
  assert.equal(await draft.inputValue(), 'Keep this')
  assert.equal(await editor.innerText(), 'export const other = 2')
  await status('Unsaved')
  await page.evaluate(() => { window.delay = false; window.failure = '' })
  await pin(a).click()
  await click('Discard and open…')
  await editor.getByText('Target', { exact: true }).waitFor()
  assert.equal(await draft.count(), 0)
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('search takes priority over an outline pin and records a new position for Quick Open', async t => {
  const { page, editor, key, click, pin, quick, toggle, errors } = await setup(t)
  await quick(a)
  await key('ArrowDown')
  await toggle()
  await click('Symbol outline')
  await quick(b)
  await pin(a).click()
  await page.locator('.glimpse-editor[data-reading-level="1"]').waitFor()
  await quick(b)
  await key('Control+Shift+f')
  await page.getByRole('combobox').fill('Target')
  await key('Enter')
  await page.getByRole('option').first().click()
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  await key('ArrowRight')
  await key('ArrowDown')
  await key('ArrowDown')
  await quick(b)
  await quick(a)
  assert.equal(await editor.locator('.cm-activeLine').innerText(), 'const end = 3')
  assert.deepEqual(errors, [])
})

test('direct files stay unpinned, rejected reads keep pins, and replacing the workspace clears the row', async t => {
  const { page, editor, key, row, pin, quick, toggle, click, errors } = await setup(t)
  await quick(a)
  await toggle()
  await key('Control+o')
  await editor.getByText('direct').waitFor()
  assert.equal(await row.locator('[aria-current]').count(), 0)
  await key('Control+k')
  assert.equal(await page.getByRole('option', { name: /pin current file/i }).count(), 0)
  await key('Escape')
  await page.evaluate(() => { window.failure = 'Stale workspace' })
  await pin(a).click()
  await page.getByText(/Stale workspace/).waitFor()
  assert.equal(await editor.innerText(), 'direct')
  await key('Control+Shift+o')
  await page.evaluate(() => { window.root = { id: 'replacement', name: 'other' } })
  await click('Change folder…')
  await row.waitFor({ state: 'hidden' })
  await key('Escape')
  assert.equal(await page.getByText(/Stale workspace/).count(), 0)
  assert.equal(await editor.innerText(), 'direct')
  assert.deepEqual(errors, [])
})

test('the pin limit keeps all existing paths and remains keyboard accessible on narrow screens', async t => {
  const { page, key, row, pin, quick, toggle, errors } = await setup(t, 360)
  const paths = Array.from({ length: 13 }, (_, i) => 'folder-' + i + '/main.ts')
  await page.evaluate(paths => { window.files = Object.fromEntries(paths.map(path => [path, 'const example = 1'])) }, paths)
  for (const path of paths) {
    await quick(path)
    await toggle()
  }
  await page.getByRole('alert').getByText(/Unpin a file first/).waitFor()
  assert.equal(await row.getByRole('button', { name: /^Unpin/ }).count(), 12)
  assert.equal(await pin(paths[12]).count(), 0)
  await pin(paths[0]).focus()
  await key('End')
  assert.ok(await focused(pin(paths[11])))
  assert.ok(await row.evaluate(el => el.scrollWidth > el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Home')
  assert.ok(await focused(pin(paths[0])))
  await key('Tab')
  await key('Space')
  assert.ok(await focused(pin(paths[1])))
  await toggle()
  await pin(paths[12]).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})
