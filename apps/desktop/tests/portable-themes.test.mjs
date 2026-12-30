import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, source } from './appearanceFixture.mjs'

const theme = {
  mode: 'light', dark: { keyword: '#EFEFEF' }, light: { keyword: '#453467', class: '#243587', parameter: '#642195', punctuation: '#003355' },
  darkStyles: { comment: { bold: false, italic: false } },
  lightStyles: {
    keyword: { bold: true, italic: true }, class: { bold: false, italic: true },
    parameter: { bold: true, italic: false }, punctuation: { bold: true, italic: true },
  },
}

async function studio(t, width = 360) {
  const app = await setup(t, undefined, width)
  await app.page.evaluate(theme => {
    window.theme = theme
    window.written = true
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!['import_appearance', 'export_appearance'].includes(cmd)) return invoke(cmd, args)
      window.appearances.push([cmd, structuredClone(args)])
      if (window.pauseTheme) await new Promise(resolve => { window.completeTheme = resolve })
      if (window.themeError) throw window.themeError
      return cmd === 'import_appearance' ? structuredClone(window.theme) : window.written
    }
  }, theme)
  const button = name => app.dialog.getByRole('button', { name, exact: true })
  return { ...app, button }
}

test('keyboard import previews both palettes and styles as one undoable step before separate Apply', async t => {
  const { open, key, button, field, click, dialog, root, color, writes, errors } = await studio(t, 320)
  await open()
  await field('Accent').fill('#112233')
  await button('Import theme').focus()
  await key('Enter')
  await dialog.getByText(/Previewing imported theme/).waitFor()
  assert.equal(await root.getAttribute('data-theme'), 'light')
  for (const key of Object.keys(theme.light)) {
    assert.equal(await color(key), theme.light[key])
    assert.equal(await color(key + '-weight'), theme.lightStyles[key].bold ? 'bold' : 'normal')
    assert.equal(await color(key + '-style'), theme.lightStyles[key].italic ? 'italic' : 'normal')
  }
  assert.equal(await color('keyword-weight'), 'bold')
  assert.equal(await color('keyword-style'), 'italic')
  assert.ok(await dialog.locator('.studio').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await dialog.locator('footer').evaluate(el => {
    const rects = Array.from(el.querySelectorAll('button'), button => button.getBoundingClientRect())
    return rects.every(rect => rect.top < rects[0].bottom && rect.bottom <= innerHeight)
  }))
  await key('Control+z')
  assert.equal(await root.getAttribute('data-theme'), 'dark')
  assert.equal(await color('accent'), '#112233')
  await key('Control+Shift+z')
  await click('Dark')
  assert.equal(await color('keyword'), theme.dark.keyword)
  assert.equal(await color('comment-style'), 'normal')
  await click('Undo')
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_appearance', {}]])
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual((await writes()).at(-1), ['save_appearance', { settings: theme }])
  assert.deepEqual(errors, [])
})

test('export captures the exact preview without applying, saving source or replacing editor undo', async t => {
  const { page, editor, open, click, key, field, color, dialog, writes, calls, status, errors } = await studio(t, 960)
  await key('Control+o')
  await editor.waitFor()
  const original = await editor.elementHandle()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await open()
  await click('Import theme')
  await dialog.getByText(/Previewing imported theme/).waitFor()
  await field('Accent').fill('#223344')
  await click('Export theme')
  await dialog.getByText('Theme exported.').waitFor()
  const appearance = { ...theme, light: { ...theme.light, accent: '#223344' } }
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_appearance', {}], ['export_appearance', { appearance }]])
  await click('Cancel')
  assert.equal(await color('keyword'), '#c5a5eb')
  assert.ok(await original.evaluate(el => el.isConnected))
  await status('Unsaved')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), source.split('\n'))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('malformed imports, dialog cancellations and export errors preserve an editable draft', async t => {
  const { page, open, click, field, dialog, button, writes, errors } = await studio(t)
  await open()
  await field('Text').fill('invalid')
  assert.ok(await button('Export theme').isDisabled())
  await click('Light')
  assert.ok(await button('Export theme').isDisabled())
  await click('Dark')
  await field('Text').fill('#abcdef')
  await page.evaluate(() => { window.theme.darkStyles.class = { bold: true } })
  await click('Import theme')
  await dialog.getByText(/Invalid Glimpse theme/).waitFor()
  await page.evaluate(() => { window.themeError = 'Expected version 1' })
  await click('Import theme')
  await dialog.getByText(/Expected version 1/).waitFor()
  await page.evaluate(() => { window.themeError = ''; window.theme = null; window.written = false })
  await click('Import theme')
  await dialog.getByText('Import canceled.').waitFor()
  await click('Export theme')
  await dialog.getByText('Export canceled.').waitFor()
  await page.evaluate(() => { window.themeError = 'Destination exists' })
  await click('Export theme')
  await dialog.getByText(/Destination exists/).waitFor()
  assert.equal(await field('Text').inputValue(), '#abcdef')
  assert.ok(await button('Apply').isEnabled())
  assert.ok(!(await writes()).some(([cmd]) => cmd === 'save_appearance'))
  assert.deepEqual(errors, [])
})

test('pending native dialogs lock edits and Escape, then restore keyboard focus', async t => {
  const { page, open, field, key, dialog, button, writes, errors } = await studio(t)
  await open()
  await field('Accent').fill('#445566')
  for (const action of ['Import theme', 'Export theme']) {
    await page.evaluate(() => { window.pauseTheme = true; window.completeTheme = undefined })
    await button(action).click()
    await page.waitForFunction(() => !!window.completeTheme)
    await key('Escape')
    await key('Control+z')
    assert.ok(await dialog.isVisible())
    assert.ok(await dialog.locator('.palette-fields').evaluate(el => el.inert))
    for (const name of ['Cancel', 'Apply', 'Undo', 'Import theme', 'Export theme']) assert.ok(await button(name).isDisabled())
    await page.evaluate(() => window.completeTheme())
    await page.waitForFunction(label => document.activeElement?.textContent === label, action)
  }
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_appearance', {}], ['export_appearance', { appearance: theme }]])
  assert.deepEqual(errors, [])
})
