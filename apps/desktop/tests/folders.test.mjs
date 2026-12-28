import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

async function folders(page) {
  await page.evaluate(() => {
    window.root = { name: 'project', id: 'opaque-42' }
    const entry = (relativePath, directory = false) => ({
      name: relativePath.split('/').at(-1), relativePath, directory,
    })
    window.listings = {
      '': { entries: [entry('src', true), entry('README.md')], truncated: true },
      src: { entries: [entry('src/lib', true), entry('src/index.ts')], truncated: false },
      'src/lib': { entries: [], truncated: false },
    }
    const fileInvoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace')) return fileInvoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') {
        if (window.pickerError) throw 'Picker unavailable'
        return window.root
      }
      if (cmd === 'list_workspace') {
        if (window.listError) throw 'Folder unavailable'
        if (window.delayPath === args.relativePath) return new Promise(resolve => { window.release = resolve })
        return window.listings[args.relativePath]
      }
      if (cmd === 'open_workspace_file') {
        if (window.fileError) throw 'Unreadable file'
        if (window.delayFile) await new Promise(resolve => { window.finishOpen = resolve })
        return { path: '/actual/' + args.relativePath, text: 'loaded' }
      }
      throw Error(cmd)
    }
  })
  return page.getByRole('dialog', { name: 'Browse folder' })
}

test('startup lists only the requested folder, navigates by keyboard and saves to the returned path', async t => {
  const { page, key, calls, editor, click, status, errors } = await start(t, '', 390, { defaultLevel: 3, fontSize: 14 })
  const browser = await folders(page)
  assert.deepEqual(await calls(), [])
  await key('Control+Shift+o')
  await browser.getByText(/Partial listing/).waitFor()
  const id = 'opaque-42'
  assert.deepEqual(await calls(), [['open_workspace', {}], ['list_workspace', { id, relativePath: '' }]])
  await key('ArrowDown')
  await key('ArrowRight')
  await browser.getByRole('button', { name: 'src', exact: true }).waitFor()
  await key('Enter')
  await browser.getByText('No visible entries.').waitFor()
  await key('Alt+ArrowUp')
  await browser.getByText('index.ts').waitFor()
  await click('project')
  await browser.getByText('README.md').waitFor()
  await click('src, folder')
  await browser.getByRole('searchbox').fill('INDEX')
  await key('Enter')
  await editor.waitFor()
  assert.equal(await editor.innerText(), 'loaded')
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  assert.deepEqual((await calls()).at(-1), ['open_workspace_file', { id, relativePath: 'src/index.ts' }])
  await page.keyboard.type('x')
  await key('Control+s')
  await status('Saved')
  assert.deepEqual((await calls()).at(-1), ['save_file', { path: '/actual/src/index.ts', original: 'loaded', text: 'xloaded' }])
  await click('Folder')
  await browser.getByText('index.ts').waitFor()
  assert.deepEqual((await calls()).at(-1), ['list_workspace', { id, relativePath: 'src' }])
  assert.equal(await browser.evaluate(node => node.scrollWidth <= node.clientWidth), true)
  await key('Escape')
  assert.equal(await browser.count(), 0)
  assert.deepEqual(errors, [])
})

test('browsing preserves dirty edits through picker cancellation, rejected opens and discard cancellation', async t => {
  const { page, editor, key, calls, click, status, errors } = await launch(t, 'original')
  const browser = await folders(page)
  await page.keyboard.type('x')
  await page.evaluate(() => { window.root = null })
  await click('Folder')
  await browser.waitFor({ state: 'hidden' })
  await status('Unsaved')
  await page.evaluate(() => { window.root = { name: 'new', id: 'new-id' } })
  await click('Folder')
  await click('README.md, file')
  await click('Cancel')
  assert.equal((await calls()).some(([cmd]) => cmd === 'open_workspace_file'), false)
  await page.evaluate(() => { window.fileError = true })
  await click('README.md, file')
  await click('Discard and open…')
  await browser.getByText(/Unreadable file/).waitFor()
  await key('Escape')
  await status('Unsaved')
  assert.equal(await editor.innerText(), 'xoriginal')
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await page.evaluate(() => { window.fileError = false; window.delayFile = true })
  await click('Folder')
  await click('README.md, file')
  await click('Discard and open…')
  await page.waitForFunction(() => !!window.finishOpen)
  await key('Escape')
  assert.ok(await browser.isVisible())
  await page.evaluate(() => window.finishOpen())
  await browser.waitFor({ state: 'hidden' })
  await status('Saved')
  await click('Undo')
  assert.equal(await editor.innerText(), 'loaded')
  assert.deepEqual(errors, [])
})

test('back ignores late listings and a failed or canceled reselection retains the original grant', async t => {
  const { page, click, calls, errors } = await launch(t, '', 960)
  const browser = await folders(page)
  await page.evaluate(() => { window.delayPath = 'src' })
  await click('Folder')
  await click('src, folder')
  await browser.getByText('Loading folder…').waitFor()
  await page.waitForFunction(() => !!window.release)
  await click('Back')
  await browser.getByText('README.md').waitFor()
  await page.evaluate(() => {
    window.release(window.listings.src)
    window.pickerError = true
  })
  await click('Change folder…')
  await browser.getByText(/Picker unavailable/).waitFor()
  assert.equal(await browser.getByText('index.ts').count(), 0)
  await page.evaluate(() => { window.root = null; window.pickerError = false })
  await click('Change folder…')
  await browser.getByText('README.md').waitFor()
  await page.evaluate(() => { window.listError = true })
  await click('Refresh')
  await browser.getByText(/Folder unavailable/).waitFor()
  await page.evaluate(() => { window.listError = false })
  await click('Refresh')
  await browser.getByText('README.md').waitFor()
  assert.deepEqual((await calls()).at(-1), ['list_workspace', { id: 'opaque-42', relativePath: '' }])
  await page.evaluate(() => { window.root = { id: 'next', name: 'other' } })
  await click('Change folder…')
  await browser.getByText('other').waitFor()
  await browser.getByText('README.md').waitFor()
  assert.deepEqual((await calls()).at(-1), ['list_workspace', { id: 'next', relativePath: '' }])
  assert.deepEqual(errors, [])
})

test('a dismissed listing cannot replace a later one, even at the same path', async t => {
  const { page, click, key, calls, errors } = await launch(t, 'keep', 340)
  const browser = await folders(page)
  await page.evaluate(() => { window.delayPath = '' })
  await click('Folder')
  await page.waitForFunction(() => !!window.release)
  await key('Escape')
  await page.evaluate(() => {
    window.delayPath = null
    const name = 'new'.repeat(60) + '.ts'
    window.listings[''] = { entries: [{ name, directory: false, relativePath: name }], truncated: false }
  })
  await click('Folder')
  const latest = browser.getByRole('button', { name: /^new/ })
  await latest.waitFor()
  await page.evaluate(() => window.release({ entries: [], truncated: false }))
  await browser.getByRole('searchbox').fill('missing')
  await browser.getByText('No matches in this listing.').waitFor()
  await browser.getByRole('searchbox').clear()
  await latest.waitFor()
  assert.equal(await browser.evaluate(node => node.scrollWidth <= node.clientWidth), true)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 340)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_file', 'open_workspace', 'list_workspace', 'list_workspace'])
  assert.deepEqual(errors, [])
})
