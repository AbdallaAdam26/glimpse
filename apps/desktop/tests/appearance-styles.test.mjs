import assert from 'node:assert/strict'
import test from 'node:test'
import { editorSource, setup, source } from './appearanceFixture.mjs'

const legacy = { mode: 'dark', dark: { keyword: '#DDBBFF' }, light: {} }
const tokens = ['Classes', 'Parameters', 'Punctuation', 'Keyword', 'Function', 'Variable', 'Property', 'Type', 'String', 'Number', 'Comment', 'Operator', 'Constant']
const font = locator => locator.evaluate(node => {
  const { fontWeight, fontStyle } = getComputedStyle(node)
  return [fontWeight, fontStyle]
})

test('legacy palettes show all thirteen keyboard style pairs and preview every token at narrow width', async t => {
  const { open, dialog, field, key, color, click, writes, errors } = await setup(t, legacy, 360)
  await open()
  const sample = dialog.getByRole('region', { name: 'Sample code' })
  assert.equal(await color('keyword'), '#DDBBFF')
  assert.equal(await dialog.locator('.token-buttons').count(), tokens.length)
  await dialog.getByRole('searchbox').fill('italic')
  assert.equal(await dialog.locator('input[type=text]').count(), tokens.length)
  for (const name of tokens) {
    const property = name === 'Classes' ? 'class' : name === 'Parameters' ? 'parameter' : name.toLowerCase()
    const token = sample.locator('span[style*="var(--' + property + '-weight)"]').first()
    const comment = name === 'Comment'
    assert.deepEqual(await font(token), ['400', comment ? 'italic' : 'normal'], name)
    await field('Bold ' + name).focus()
    await key('Space')
    await key('Tab')
    await key('Enter')
    assert.equal(await field('Bold ' + name).getAttribute('aria-pressed'), 'true')
    assert.equal(await field('Italic ' + name).getAttribute('aria-pressed'), String(!comment))
    assert.deepEqual(await font(token), ['700', comment ? 'normal' : 'italic'], name)
  }
  assert.ok(await dialog.locator('.palette-fields').evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('Cancel')
  assert.equal(await color('comment-style'), 'italic')
  assert.equal(await color('keyword-weight'), 'normal')
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})

test('code field reset, undo and redo include the color and style in one step', async t => {
  const { open, dialog, click, field, color, key, writes, errors } = await setup(t, legacy)
  await open()
  await dialog.getByRole('searchbox').fill('bold keyword')
  assert.equal(await dialog.locator('.color-field').count(), 1)
  await click('Bold Keyword')
  await click('Italic Keyword')
  await click('Reset Keyword')
  assert.ok(await field('Keyword').evaluate(node => node === document.activeElement))
  assert.equal(await color('keyword'), '#c5a5eb')
  assert.equal(await color('keyword-weight'), 'normal')
  assert.equal(await color('keyword-style'), 'normal')
  await click('Undo')
  assert.equal(await field('Keyword').inputValue(), '#DDBBFF')
  assert.equal(await color('keyword-weight'), 'bold')
  assert.equal(await color('keyword-style'), 'italic')
  await key('Control+Shift+z')
  await dialog.getByRole('searchbox').fill('comment')
  await click('Italic Comment')
  assert.equal(await color('comment-style'), 'normal')
  await click('Reset Comment')
  await click('Apply')
  assert.deepEqual((await writes()).at(-1), ['save_appearance', { settings: { mode: 'dark', dark: {}, light: {} } }])
  assert.deepEqual(errors, [])
})

test('applying live token styles preserves the primary editor, unsaved text and undo', async t => {
  const { page, open, editor, click, key, status, dialog, errors } = await setup(t, legacy)
  await key('Control+o')
  await editor.waitFor()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  const before = await editor.elementHandle()
  const keyword = editor.getByText('function', { exact: true })
  await open()
  await click('Bold Keyword')
  await click('Italic Keyword')
  assert.deepEqual(await font(keyword), ['700', 'italic'])
  await dialog.getByRole('button', { name: 'Undo' }).click()
  assert.deepEqual(await font(keyword), ['700', 'normal'])
  await click('Apply')
  assert.ok(await before.evaluate(node => node === document.querySelector('.cm-content')))
  assert.equal(await editorSource(editor), 'export ' + source)
  await status('Unsaved')
  await open()
  await click('Reset Keyword')
  await key('Escape')
  assert.deepEqual(await font(keyword), ['700', 'normal'])
  await click('Undo')
  await status('Saved')
  assert.equal(await editorSource(editor), source)
  assert.deepEqual(errors, [])
})

test('system switches styles by palette and writes only non-default overrides after a failed save', async t => {
  const loaded = {
    ...legacy, mode: 'system',
    darkStyles: { keyword: { bold: true, italic: false } },
    lightStyles: { comment: { bold: false, italic: false } },
  }
  const { page, open, dialog, field, click, color, writes, errors } = await setup(t, loaded)
  async function scheme(colorScheme) {
    await page.emulateMedia({ colorScheme })
    await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, colorScheme)
  }
  await scheme('dark')
  await open()
  assert.equal(await field('Bold Keyword').getAttribute('aria-pressed'), 'true')
  assert.equal(await color('comment-style'), 'italic')
  await click('Italic Keyword')
  await scheme('light')
  assert.equal(await field('Bold Keyword').getAttribute('aria-pressed'), 'false')
  assert.equal(await color('keyword-style'), 'normal')
  assert.equal(await color('comment-style'), 'normal')
  await click('Italic Comment')
  await click('Bold Function')
  await page.evaluate(() => { window.failAppearance = true })
  await click('Apply')
  await dialog.getByText(/Couldn’t save/).waitFor()
  assert.equal(await color('function-weight'), 'bold')
  await page.evaluate(() => { window.failAppearance = false })
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  const expected = ['save_appearance', { settings: {
    ...legacy, mode: 'system',
    darkStyles: { keyword: { bold: true, italic: true } },
    lightStyles: { function: { bold: true, italic: false } },
  } }]
  assert.deepEqual((await writes()).slice(1), [expected, expected])
  await scheme('dark')
  assert.equal(await color('keyword-weight'), 'bold')
  assert.equal(await color('keyword-style'), 'italic')
  assert.equal(await color('function-weight'), 'normal')
  assert.deepEqual(errors, [])
})

for (const [name, styles] of [
  ['surface keys', { bg: { bold: true, italic: true } }],
  ['missing flags', { keyword: { bold: true } }],
  ['non-boolean flags', { keyword: { bold: true, italic: 'false' } }],
  ['unknown flags', { keyword: { bold: true, italic: false, size: 20 } }],
]) {
  test('invalid styles in the inactive theme reject ' + name + ' without rewriting settings', async t => {
    const { open, dialog, click, writes, color, errors } = await setup(t, { ...legacy, lightStyles: styles })
    await open()
    await dialog.getByText(/Using defaults/).waitFor()
    assert.equal(await color('keyword'), '#c5a5eb')
    await click('Light')
    assert.equal(await color('keyword-weight'), 'normal')
    await click('Cancel')
    assert.deepEqual(await writes(), [['load_appearance', {}]])
    assert.deepEqual(errors, [])
  })
}
