import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { link, setup } from './referenceFixture.mjs'

const source = 'function read(first: string, second: string, third: string, fourth: string, fifth: string) {\n  return first\n}'
const settings = { defaultLevel: 2, fontSize: 16 }
const display = { wrap: true, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' }
const writes = page => page.evaluate(() => window.preferences.filter(([cmd]) => cmd === 'save_reader_settings').map(([, args]) => args.settings))
const search = page => page.getByRole('combobox', { name: 'Search commands' })
const focused = node => node.evaluate(el => el === document.activeElement)

async function open(t, platform, prefs = settings, locked = false) {
  const app = await start(t, source, 360, prefs, undefined, locked)
  const { page, key, editor } = app
  await page.addInitScript(value => Object.defineProperty(navigator, 'platform', { value }), platform)
  await page.reload()
  await page.locator('h1').waitFor()
  await key('Control+o')
  await editor.waitFor()
  return app
}

function snapshot(editor) {
  return editor.evaluate(async node => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { doc, selection } = EditorView.findFromDOM(node).state
    return { source: doc.toString(), selection: selection.toJSON(), folds: node.querySelectorAll('.glimpse-fold').length }
  })
}

test('narrow F8 wrap command and Alt+Z keep the dirty source, selection, folds and undo', async t => {
  const { page, key, editor, status, calls, errors } = await open(t, 'Win32')
  await editor.locator('.glimpse-fold').waitFor()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('Shift+ArrowRight')
  await key('F8')
  const context = page.getByRole('complementary', { name: 'Context' })
  await context.waitFor()
  await editor.focus()
  const before = await snapshot(editor)
  assert.equal(before.source, 'export ' + source)
  assert.equal(before.folds, 1)
  assert.deepEqual(before.selection.ranges, [{ anchor: 7, head: 8 }])
  const height = () => editor.locator('.cm-line').first().evaluate(el => el.offsetHeight)
  const single = await height()
  const option = page.getByRole('option')
  await key('Control+k')
  await search(page).fill('wrap long lines')
  assert.equal(await option.locator('> bdi').innerText(), 'Toggle word wrap · Off')
  assert.equal(await option.locator('kbd').innerText(), 'Alt+Z')
  await key('Enter')
  assert.deepEqual(await snapshot(editor), before)
  assert.ok(await focused(editor))
  assert.ok(await height() > single)
  assert.ok(await context.isVisible())
  assert.deepEqual(await writes(page), [{ ...settings, display }])
  await key('Control+k')
  await search(page).fill('Alt+Z')
  assert.match(await option.innerText(), /On/)
  await key('Escape')
  await key('Alt+z')
  assert.deepEqual(await snapshot(editor), before)
  assert.equal(await height(), single)
  assert.ok(await focused(editor))
  assert.deepEqual(await writes(page), [{ ...settings, display }, settings])
  await key('Control+z')
  await status('Saved')
  assert.equal((await snapshot(editor)).source, source)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('macOS keeps Option text entry and offers wrap without a shortcut in read-only code', async t => {
  const prefs = { ...settings, display: { ...display, lineNumbers: 'relative' } }
  const { page, key, editor, errors } = await open(t, 'MacIntel', prefs, true)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.ok(await editor.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'z', altKey: true, bubbles: true, cancelable: true,
  }))))
  await key('Meta+k')
  await search(page).fill('Alt+Z')
  assert.equal(await page.getByRole('option').count(), 0)
  await search(page).fill('word wrap')
  const option = page.getByRole('option')
  assert.equal(await option.locator('kbd').count(), 0)
  assert.match(await option.innerText(), /On/)
  await key('Enter')
  assert.ok(await focused(editor))
  assert.equal((await snapshot(editor)).source, source)
  assert.deepEqual(await writes(page), [{ ...prefs, display: { ...prefs.display, wrap: false } }])
  assert.deepEqual(errors, [])
})

test('Linux wrap shortcut ignores composing input, other modifiers, dialogs and Find', async t => {
  const { page, key, editor, errors } = await open(t, 'Linux x86_64')
  await editor.evaluate(el => {
    for (const extra of [{ isComposing: true }, { keyCode: 229 }, { ctrlKey: true }, { shiftKey: true }, { repeat: true }, { key: 'Dead' }]) {
      el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'z', altKey: true, ...extra }))
    }
  })
  await key('Control+k')
  await search(page).fill('wrap')
  await key('Alt+z')
  assert.ok(await focused(search(page)))
  await key('Escape')
  await key('Control+f')
  await page.locator('.cm-search input:focus').waitFor()
  await key('Alt+z')
  await key('Escape')
  assert.deepEqual(await writes(page), [])
  await key('Alt+z')
  assert.equal((await snapshot(editor)).source, source)
  assert.deepEqual(await writes(page), [{ ...settings, display }])
  assert.deepEqual(errors, [])
})

test('Alt+Z leaves a note draft alone', async t => {
  const { page, key, errors } = await open(t, 'Win32')
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) =>
      cmd === 'load_notes' ? { revision: 'v1', notes: [] } : invoke(cmd, args)
  })
  await key('F9')
  await page.getByRole('button', { name: /^New · L/ }).click()
  const body = page.getByRole('textbox', { name: 'Note text' })
  await body.fill('Keep this draft')
  await key('Alt+z')
  assert.ok(await focused(body))
  assert.equal(await body.inputValue(), 'Keep this draft')
  assert.deepEqual(await writes(page), [])
  assert.deepEqual(errors, [])
})

test('wrap from a reference retains the target selection and updates both panes', async t => {
  const { page, key, click, primary, reference, peek, selected, errors } = await setup(t)
  await click('Peek work')
  await link(peek).click()
  assert.equal(await selected(), 'helper')
  const before = await snapshot(primary)
  await key('Control+k')
  await search(page).fill('word wrap')
  await key('Enter')
  await page.locator('#reference .cm-lineWrapping').waitFor()
  assert.ok(await focused(reference))
  assert.equal(await selected(), 'helper')
  assert.ok(await page.locator('#primary-source .cm-lineWrapping').isVisible())
  assert.deepEqual(await snapshot(primary), before)
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  assert.deepEqual(errors, [])
})
