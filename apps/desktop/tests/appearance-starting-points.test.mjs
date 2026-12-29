import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './appearanceFixture.mjs'

const saved = {
  mode: 'system', dark: { keyword: '#D1BEDC', strength: '#DDDDDD' }, light: { ink: '#232425' },
  darkStyles: { keyword: { bold: true, italic: true } },
  lightStyles: { string: { bold: true, italic: false } },
}
const picker = dialog => dialog.getByRole('combobox', { name: 'Palette starting point' })

test('narrow keyboard preview, comparison and a single undo preserve draft colors and styles', async t => {
  const { page, open, dialog, key, click, field, color, writes, errors } = await setup(t, saved, 320)
  await page.emulateMedia({ colorScheme: 'dark' })
  await open()
  const select = picker(dialog)
  await field('Keyword').fill('#DDBBFF')
  await dialog.getByRole('searchbox').focus()
  await key('Shift+Tab')
  assert.ok(await select.evaluate(node => node === document.activeElement))
  await key('i')
  assert.equal(await select.inputValue(), 'Ink Blue')
  assert.equal(await color('bg'), '#101928')
  assert.equal(await color('strength'), await color('ink'))
  assert.equal(await color('keyword-weight'), 'bold')
  assert.equal(await color('keyword-style'), 'italic')
  assert.ok(await dialog.locator('.studio').evaluate(node => node.scrollWidth <= node.clientWidth))
  const header = dialog.locator('.studio-base [aria-live]')
  assert.equal(await header.innerText(), 'Ink Blue · dark palette')
  await field('Keyword').fill('#DDEEFF')
  assert.equal(await header.innerText(), 'Custom · dark palette')
  await click('Compare')
  assert.equal(await header.innerText(), 'Applied · dark palette')
  assert.ok(await select.isDisabled())
  assert.equal(await color('keyword'), saved.dark.keyword)
  await click('Show draft')
  assert.equal(await header.innerText(), 'Custom · dark palette')
  assert.equal(await color('keyword'), '#DDEEFF')
  await click('Undo')
  assert.equal(await header.innerText(), 'Ink Blue · dark palette')
  assert.equal(await select.inputValue(), 'Ink Blue')
  await click('Undo')
  assert.equal(await select.inputValue(), '')
  assert.equal(await color('keyword'), '#DDBBFF')
  assert.equal(await color('strength'), saved.dark.strength)
  await click('Redo')
  assert.equal(await select.inputValue(), 'Ink Blue')
  await click('Cancel')
  assert.equal(await color('keyword'), saved.dark.keyword)
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})

test('all starting points pass Studio contrast checks and defaults restore sparse colors', async t => {
  const { open, dialog, root, color, click, writes, errors } = await setup(t, saved)
  await open()
  for (const [mode, choices] of [
    ['Dark', [['Graphite', '#1b1b1e'], ['Ink Blue', '#101928'], ['Midnight', '#111316']]],
    ['Light', [['Warm Paper', '#fbf6ed'], ['Silver Mist', '#f1f4f8'], ['Porcelain', '#fcfcfd']]],
  ]) {
    await click(mode)
    for (const [name, bg] of choices) {
      await picker(dialog).selectOption(name)
      await dialog.getByText(`${name} · ${mode.toLowerCase()} palette`, { exact: true }).waitFor()
      assert.equal(await color('bg'), bg)
      assert.equal(await root.getAttribute('data-low-contrast'), null, name)
      assert.equal(await dialog.getByText(/Low contrast/).count(), 0)
    }
  }
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual((await writes()).slice(1), [['save_appearance', {
    settings: { ...saved, mode: 'light', dark: {}, light: {} },
  }]])
  assert.deepEqual(errors, [])
})

test('System saves only active colors and recognizes the starting point on a fresh launch', async t => {
  const app = await setup(t, saved)
  await app.page.emulateMedia({ colorScheme: 'light' })
  await app.open()
  await picker(app.dialog).selectOption('Warm Paper')
  await app.click('Apply')
  await app.dialog.waitFor({ state: 'hidden' })
  const writes = await app.writes()
  const { settings } = writes[1][1]
  assert.deepEqual(writes.slice(1), [['save_appearance', { settings: { ...saved, light: settings.light } }]])
  assert.equal(settings.light.bg, '#fbf6ed')
  assert.ok(Object.values(settings.light).every(value => /^#[0-9a-f]{6}$/i.test(value)))
  const fresh = await setup(t, settings)
  await fresh.page.emulateMedia({ colorScheme: 'light' })
  await fresh.open()
  assert.equal(await picker(fresh.dialog).inputValue(), 'Warm Paper')
  assert.equal(await fresh.color('bg'), settings.light.bg)
  await fresh.page.emulateMedia({ colorScheme: 'dark' })
  await fresh.page.locator('html[data-theme=dark]').waitFor()
  assert.equal(await fresh.color('keyword'), saved.dark.keyword)
  assert.deepEqual(await fresh.writes(), [['load_appearance', {}]])
  assert.deepEqual([...app.errors, ...fresh.errors], [])
})
