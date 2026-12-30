import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

async function picker({ page, calls }) {
  await page.evaluate(() => {
    window.root = { id: 'opaque', name: 'project' }
    window.listing = {
      files: ['lib/main.test.ts', 'lib/main.ts', 'main.ts', 'src/domain.ts', 'src/ui/QuickOpen.tsx'],
      truncated: true,
    }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'load_notes') return { revision: 'abc', notes: [] }
      if (cmd === 'workspace_files') {
        if (window.delayFiles) return new Promise(resolve => { window.finishFiles = resolve })
        if (window.failFiles) throw 'Folder unavailable'
        return window.listing
      }
      if (cmd === 'open_workspace_file') {
        if (window.unreadable) throw 'Cannot read file'
        return { path: '/actual/' + args.relativePath, text: 'new buffer' }
      }
      throw Error(cmd)
    }
  })
  const dialog = page.getByRole('dialog', { name: 'Quick Open' })
  const input = dialog.getByRole('combobox')
  const scans = async () => (await calls()).filter(([cmd]) => cmd === 'workspace_files')
  return { dialog, input, scans, options: dialog.getByRole('option') }
}

test('Quick Open asks for the root, scans once, ranks paths locally and opens only the chosen result', async t => {
  const app = await start(t, '', 360)
  const { page, key, editor, calls, errors } = app
  const { dialog, input, options, scans } = await picker(app)
  await key('Meta+k')
  await page.getByRole('combobox').fill('quick open')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  await dialog.getByText(/Partial results/).waitFor()
  assert.deepEqual(await calls(), [['open_workspace', {}], ['workspace_files', { id: 'opaque' }]])
  await input.fill('MAIN.ts')
  assert.equal(await options.first().getAttribute('aria-label'), 'main.ts')
  await key('ArrowDown')
  assert.equal(await input.getAttribute('aria-activedescendant'), 'choice-1')
  assert.equal(await dialog.locator('[aria-selected=true]').getAttribute('aria-label'), 'lib/main.ts')
  await input.fill('src q')
  assert.equal(await options.count(), 1)
  await input.fill('qop')
  assert.equal(await options.first().getAttribute('aria-label'), 'src/ui/QuickOpen.tsx')
  await input.fill('lib/main')
  await key('End')
  await key('Home')
  await key('ArrowUp')
  await key('ArrowDown')
  assert.equal(await dialog.locator('[aria-selected=true]').getAttribute('aria-label'), 'lib/main.ts')
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.equal((await scans()).length, 1)
  await key('Enter')
  await editor.waitFor()
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual((await calls()).at(-1), ['open_workspace_file', { id: 'opaque', relativePath: 'lib/main.ts' }])
  assert.equal(await editor.innerText(), 'new buffer')
  assert.deepEqual(errors, [])
})

test('canceled root choice, stale listings and read errors cannot reopen or replace the active picker', async t => {
  const app = await launch(t, 'original', 920)
  const { page, editor, key, errors } = app
  const { dialog, input, scans, options } = await picker(app)
  await page.evaluate(() => { window.root = null })
  await key('Control+p')
  await page.waitForFunction(() => window.calls.some(([cmd]) => cmd === 'open_workspace'))
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(await scans(), [])
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await page.evaluate(() => { window.root = { id: 'new', name: 'project' }; window.delayFiles = true })
  await key('Control+p')
  await page.waitForFunction(() => !!window.finishFiles)
  await input.fill('abc')
  await key('Escape')
  await page.evaluate(() => { window.delayFiles = false })
  await key('Control+p')
  await options.first().waitFor()
  await page.evaluate(() => window.finishFiles({ files: ['obsolete.ts'], truncated: false }))
  await input.fill('obsolete')
  await dialog.getByText('No matches').waitFor()
  await key('Escape')
  await page.evaluate(() => { window.failFiles = true })
  await key('Control+p')
  await dialog.getByRole('alert').waitFor()
  assert.equal(await options.count(), 0)
  await key('Escape')
  assert.equal((await scans()).length, 3)
  assert.equal(await editor.innerText(), 'original')
  assert.deepEqual(errors, [])
})

test('Quick Open preserves both source and a note draft through cancellation and rejected opens', async t => {
  const app = await launch(t, 'function main() {}', 1000)
  const { page, editor, key, click, status, errors } = app
  const { dialog, input, scans } = await picker(app)
  await page.keyboard.type('export ')
  await key('Control+k')
  await page.getByRole('combobox').fill('notes')
  await key('Enter')
  await page.getByRole('button', { name: /^New · L/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Retain this note')
  await key('Control+p')
  await input.fill('main.ts')
  await dialog.getByRole('option', { name: 'main.ts', exact: true }).click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal(await input.inputValue(), 'main.ts')
  assert.ok(await input.evaluate(node => node === document.activeElement))
  await page.evaluate(() => { window.unreadable = true })
  await key('Enter')
  await click('Discard and open…')
  await dialog.getByRole('alert').waitFor()
  await key('Escape')
  assert.equal(await draft.inputValue(), 'Retain this note')
  assert.ok(await draft.evaluate(node => node === document.activeElement))
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'export function main() {}')
  assert.equal((await scans()).length, 1)
  await page.evaluate(() => { window.unreadable = false })
  await key('Control+p')
  await dialog.getByRole('option').first().waitFor()
  await key('Enter')
  await click('Discard and open…')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await editor.innerText(), 'new buffer')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.deepEqual(errors, [])
})

test('listing failures offer keyboard retry and explicit folder change without replacing the editor', async t => {
  const app = await launch(t, 'original', 320)
  const { page, key, editor, errors } = app
  const { dialog, input, scans, options } = await picker(app)
  const retry = dialog.getByRole('button', { name: 'Retry' })
  const change = dialog.getByRole('button', { name: 'Change folder…' })
  await page.evaluate(() => { window.failFiles = true })
  await key('Control+p')
  await dialog.getByRole('alert').waitFor()
  assert.equal(await input.count(), 0)
  assert.ok(await retry.evaluate(el => document.activeElement === el))
  await page.evaluate(() => { window.failFiles = false })
  await key('Enter')
  await options.first().waitFor()
  assert.ok(await input.evaluate(el => document.activeElement === el))
  await key('Escape')
  await page.evaluate(() => { window.failFiles = true; window.root = null })
  await key('Control+p')
  await change.click()
  await dialog.getByRole('alert').waitFor()
  assert.equal((await scans()).length, 3)
  await page.evaluate(() => {
    window.root = { id: 'other', name: 'other' }
    window.listing = { files: ['other.ts'], truncated: false }
    window.failFiles = false
  })
  await change.click()
  await dialog.getByRole('option', { name: 'other.ts' }).waitFor()
  assert.deepEqual((await scans()).at(-1), ['workspace_files', { id: 'other' }])
  await key('Escape')
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  assert.equal(await editor.innerText(), 'original')
  assert.deepEqual(errors, [])
})

test('Quick Open keeps the clicked file marked during a slow open and after failure', async t => {
  const app = await start(t, '', 320)
  const { page, key } = app
  await page.setViewportSize({ width: 320, height: 360 })
  const { dialog, input, options } = await picker(app)
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'open_workspace_file' && !window.requested) {
        window.requested = args.relativePath
        await new Promise(resolve => { window.resumeOpen = resolve })
        window.unreadable = true
      }
      return invoke(cmd, args)
    }
  })
  await key('Meta+k')
  await page.getByRole('combobox').fill('quick open')
  await key('Enter')
  const row = options.nth(1)
  await row.waitFor()
  const path = await row.getAttribute('aria-label')
  const fill = () => row.evaluate(el => getComputedStyle(el).backgroundColor)
  const rest = await fill()
  await row.hover()
  assert.notEqual(await fill(), rest)
  await row.click()
  await dialog.getByText('Opening…').waitFor()
  assert.equal(await page.evaluate(() => window.requested), path)
  assert.equal(await row.getAttribute('aria-selected'), 'true')
  const opening = await fill()
  await options.first().hover()
  assert.equal(await fill(), opening)
  await page.evaluate(() => window.resumeOpen())
  await dialog.getByRole('alert').waitFor()
  assert.equal(await row.getAttribute('aria-selected'), 'true')
  assert.ok(await input.evaluate(el => el === document.activeElement))
  await key('ArrowDown')
  assert.equal(await options.nth(2).getAttribute('aria-selected'), 'true')
  assert.equal(await dialog.getByRole('alert').count(), 0)
  await key('ArrowUp')
  await page.evaluate(() => { window.unreadable = false })
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  const opens = (await app.calls()).filter(([cmd]) => cmd === 'open_workspace_file')
  assert.deepEqual(opens.map(([, args]) => args.relativePath), [path, path])
})
