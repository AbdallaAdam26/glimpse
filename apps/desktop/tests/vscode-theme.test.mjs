import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './appearanceFixture.mjs'

const action = 'Import VS Code theme'
const bold = { bold: true, italic: false }
const regular = { bold: false, italic: false }
const saved = {
  mode: 'system', dark: { bg: '#112233' }, darkStyles: { keyword: bold },
  light: { nodeBg: '#ffeecc', keyword: '#111111' }, lightStyles: { number: bold, keyword: bold },
}
const mapped = {
  colors: { bg: '#fffaf0', keyword: '#663399', class: '#112244', parameter: '#543210', punctuation: '#313131' },
  styles: { comment: regular, keyword: regular, string: bold, type: bold, class: bold, parameter: bold, punctuation: bold }, skipped: 4,
}

async function studio(t) {
  const app = await setup(t, saved, 320)
  await app.page.emulateMedia({ colorScheme: 'light' })
  await app.page.evaluate(result => {
    window.result = result
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'import_vscode_theme') return invoke(cmd, args)
      window.appearances.push([cmd, args])
      if (window.pending) await new Promise(resolve => { window.finish = resolve })
      if (window.failure) throw window.failure
      return structuredClone(window.result)
    }
  }, mapped)
  await app.open()
  await app.dialog.getByText('Custom · light palette').waitFor()
  const button = name => app.dialog.getByRole('button', { name, exact: true })
  return { ...app, button }
}

test('VS Code import merges only the previewed palette in one keyboard undo step until Apply', async t => {
  const { button, click, color, dialog, field, key, writes, errors } = await studio(t)
  await field('Accent').fill('#345678')
  assert.ok(await field('Accent').evaluate(element => {
    const viewport = element.closest('.palette-fields').getBoundingClientRect()
    const field = element.getBoundingClientRect()
    return field.top >= viewport.top + 3 && field.bottom <= viewport.bottom - 3
  }))
  await button(action).focus()
  await key('Enter')
  await dialog.getByRole('status').filter({ hasText: /light palette.*Skipped 4 unsupported entries.*Apply/ }).waitFor()
  assert.ok(await button(action).evaluate(el => document.activeElement === el))
  assert.ok(await dialog.locator('.studio').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok(await button('Apply').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  assert.equal(await color('bg'), mapped.colors.bg)
  assert.equal(await color('keyword'), mapped.colors.keyword)
  assert.equal(await color('comment-style'), 'normal')
  assert.equal(await color('keyword-weight'), 'normal')
  assert.equal(await color('string-weight'), 'bold')
  for (const key of ['class', 'parameter', 'punctuation']) {
    assert.equal(await color(key), mapped.colors[key])
    assert.equal(await color(key + '-weight'), 'bold')
  }
  await key('Control+z')
  assert.equal(await color('accent'), '#345678')
  assert.equal(await color('keyword'), saved.light.keyword)
  assert.equal(await color('keyword-weight'), 'bold')
  assert.equal(await color('comment-style'), 'italic')
  await key('Control+Shift+z')
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_vscode_theme', {}]])
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  const settings = {
    ...saved, light: { ...saved.light, accent: '#345678', ...mapped.colors },
    lightStyles: { number: bold, comment: regular, string: bold, type: bold, class: bold, parameter: bold, punctuation: bold },
  }
  assert.deepEqual((await writes()).at(-1), ['save_appearance', { settings }])
  assert.deepEqual(errors, [])
})

test('cancel, empty mapping, malformed payloads and native errors leave prior draft and undo intact', async t => {
  const { page, click, field, dialog, button, writes, errors } = await studio(t)
  await field('Accent').fill('#345678')
  async function check(result, message) {
    await page.evaluate(value => { window.result = value }, result)
    await click(action)
    await dialog.getByText(message).waitFor()
    assert.equal(await field('Accent').inputValue(), '#345678')
  }
  await check(null, 'Import canceled.')
  await check({ colors: {}, styles: {}, skipped: 1 }, /No supported.*Skipped 1 unsupported entry/)
  for (const patch of [
    { colors: { parameter: '#abc' } }, { styles: { punctuation: { bold: 1, italic: false } } },
    { colors: { nodeLabel: '#123456' } }, { colors: { ink: '#12345678' } }, { colors: [] },
    { styles: { comment: { bold: true } } }, { styles: { bg: regular } }, { styles: null },
    { skipped: -1 }, { skipped: 0.5 }, { skipped: '4' }, { mode: 'dark' },
  ]) await check({ ...mapped, ...patch }, /Invalid VS Code theme response/)
  await page.evaluate(() => { window.failure = 'Expected strict JSON' })
  await check(null, /Expected strict JSON/)
  await click('Undo')
  assert.ok(await button('Undo').isDisabled())
  assert.ok(!(await writes()).some(([cmd]) => cmd === 'save_appearance'))
  assert.deepEqual(errors, [])
})

test('pending VS Code import locks the studio and rejects a system palette change', async t => {
  const { page, click, button, dialog, key, root, color, errors } = await studio(t)
  await page.evaluate(() => { window.pending = true })
  await click(action)
  await page.waitForFunction(() => !!window.finish)
  await key('Escape')
  for (const name of [action, 'Cancel', 'Apply', 'Dark', 'Import theme']) assert.ok(await button(name).isDisabled())
  await page.emulateMedia({ colorScheme: 'dark' })
  await root.and(page.locator('[data-theme="dark"]')).waitFor()
  await page.evaluate(() => window.finish())
  await dialog.getByRole('alert').filter({ hasText: /preview palette changed/ }).waitFor()
  assert.ok(await button('Undo').isDisabled())
  assert.equal(await color('bg'), saved.dark.bg)
  assert.deepEqual(errors, [])
})

test('styles alone can preview with zero skipped entries and Cancel discards the import', async t => {
  const { page, click, color, dialog, writes, errors } = await studio(t)
  await page.evaluate(() => {
    window.result = { colors: {}, styles: { comment: { bold: true, italic: false } }, skipped: 0 }
  })
  await click(action)
  await dialog.getByText(/Skipped 0 unsupported entries/).waitFor()
  assert.equal(await color('comment-weight'), 'bold')
  assert.equal(await color('comment-style'), 'normal')
  await click('Cancel')
  assert.equal(await color('comment-weight'), 'normal')
  assert.equal(await color('comment-style'), 'italic')
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_vscode_theme', {}]])
  assert.deepEqual(errors, [])
})
