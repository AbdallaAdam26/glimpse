import assert from 'node:assert/strict'
import test from 'node:test'
import { editorSource, setup } from './appearanceFixture.mjs'

const bold = { bold: true, italic: false }
const italic = { bold: false, italic: true }
const normal = { bold: false, italic: false }
const legacy = {
  mode: 'dark',
  dark: { type: '#BBDDEE', variable: '#FFCCAA', ink: '#F0EEDD' },
  darkStyles: { type: bold, variable: italic },
  light: { type: '#234455', variable: '#451122', ink: '#121314' },
  lightStyles: { type: italic, variable: bold },
}

test('missing keys follow personalized colors and styles independently in each palette', async t => {
  const { open, field, click, dialog, color, writes, errors } = await setup(t, legacy, 320)
  await open()
  for (const mode of ['dark', 'light']) {
    if (mode === 'light') await click('Light')
    for (const [label, key, parent] of [
      ['Classes', 'class', 'type'], ['Parameters', 'parameter', 'variable'], ['Punctuation', 'punctuation', 'ink'],
    ]) {
      const style = legacy[mode + 'Styles'][parent] ?? normal
      assert.equal(await field(label).inputValue(), legacy[mode][parent])
      assert.equal(await color(key), legacy[mode][parent])
      assert.equal(await color(key + '-weight'), style.bold ? 'bold' : 'normal')
      assert.equal(await color(key + '-style'), style.italic ? 'italic' : 'normal')
      assert.equal(await field('Bold ' + label).getAttribute('aria-pressed'), String(style.bold))
      assert.equal(await field('Italic ' + label).getAttribute('aria-pressed'), String(style.italic))
      assert.equal(await field('Reset ' + label).count(), 0)
    }
  }
  await field('Type').fill('#114433')
  await click('Bold Type')
  assert.equal(await color('class'), '#114433')
  assert.equal(await color('class-weight'), 'bold')
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual((await writes()).at(-1)[1].settings, {
    ...legacy, mode: 'light', light: { ...legacy.light, type: '#114433' },
    lightStyles: { ...legacy.lightStyles, type: { bold: true, italic: true } },
  })
  assert.deepEqual(errors, [])
})

test('normal overrides, independent color inheritance, contrast and Reset survive undo and Apply', async t => {
  const { open, click, dialog, field, color, writes, errors } = await setup(t, legacy)
  await open()
  await click('Bold Classes')
  await click('Italic Parameters')
  await click('Italic Punctuation')
  await field('Classes').fill('#111316')
  await dialog.getByText(/Low contrast/).click()
  await dialog.getByText(/Classes on background/).waitFor()
  await field('Type').fill('#AAEEFF')
  await field('Variable').fill('#CCFFDD')
  assert.equal(await color('parameter'), '#CCFFDD')
  assert.equal(await color('parameter-style'), 'normal')
  assert.equal(await color('class'), '#111316')
  await click('Reset Classes')
  assert.equal(await color('class'), '#AAEEFF')
  assert.equal(await color('class-weight'), 'bold')
  assert.equal(await dialog.getByText(/Classes on background/).count(), 0)
  await click('Undo')
  assert.equal(await color('class'), '#111316')
  assert.equal(await color('class-weight'), 'normal')
  await click('Redo')
  assert.equal(await color('class-weight'), 'bold')
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual((await writes()).at(-1)[1].settings, {
    ...legacy, dark: { ...legacy.dark, type: '#AAEEFF', variable: '#CCFFDD' },
    darkStyles: { ...legacy.darkStyles, parameter: normal, punctuation: italic },
  })
  assert.deepEqual(errors, [])
})

test('live TypeScript preview distinguishes declarations from uses and preserves editing undo', async t => {
  const { page, open, key, editor, field, click, status, errors } = await setup(t, legacy)
  const source = 'class Page {}\nfunction title(page: Page) { return page }'
  await page.evaluate(text => { window.next.text = text }, source)
  await key('Control+o')
  await editor.waitFor()
  const original = await editor.elementHandle()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await open()
  await field('Classes').fill('#EEFFCC')
  await field('Parameters').fill('#EE77FF')
  await field('Punctuation').fill('#FF9988')
  await click('Bold Punctuation')
  const style = (name, last = false) => {
    const tokens = editor.getByText(name, { exact: true })
    return (last ? tokens.last() : tokens.first()).evaluate(el => {
      const { color, fontWeight, fontStyle } = getComputedStyle(el)
      return [color, fontWeight, fontStyle]
    })
  }
  assert.deepEqual(await style('Page'), ['rgb(238, 255, 204)', '700', 'normal'])
  assert.deepEqual(await style('Page', true), ['rgb(187, 221, 238)', '700', 'normal'])
  assert.deepEqual(await style('page'), ['rgb(238, 119, 255)', '400', 'italic'])
  assert.deepEqual(await style('page', true), ['rgb(255, 204, 170)', '400', 'italic'])
  assert.deepEqual(await style('('), ['rgb(255, 153, 136)', '700', 'normal'])
  await click('Cancel')
  assert.deepEqual(await style('Page'), ['rgb(187, 221, 238)', '700', 'normal'])
  assert.ok(await original.evaluate(el => el.isConnected))
  await click('Undo')
  await status('Saved')
  assert.equal(await editorSource(editor), source)
  assert.deepEqual(errors, [])
})
