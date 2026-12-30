import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './appearanceFixture.mjs'

const text = 'function decode(raw: string) {\n  if (!raw) return null\n  return JSON.parse(raw)\n}'
const saved = { mode: 'dark', dark: { ink: '#dddddd' }, light: {} }
const theme = {
  mode: 'light',
  dark: { explanation: '#abcdef', strength: '#eeeeff', tradeoff: '#ffccaa' },
  light: { explanation: '#112233', strength: '#334455', tradeoff: '#552211' },
}

async function context(t) {
  const app = await setup(t, saved, 1280)
  const { page, editor, key } = app
  await page.evaluate(source => { window.next.text = source }, text)
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  const panel = page.locator('#context')
  await panel.getByText('Behavior (1)', { exact: true }).press('Enter')
  await panel.getByText('Strengths', { exact: true }).press('Enter')
  await panel.locator('summary').filter({ hasText: 'Trade-offs' }).press('Enter')
  const links = ['Block summary', 'Behavior', 'Strength', 'Trade-off'].map(label =>
    panel.getByRole('button', { name: new RegExp('^' + label + ' .*line [23]$') }))
  for (const link of links) await link.waitFor()
  const colors = () => Promise.all(links.map(link => link.locator('span').evaluate(node => getComputedStyle(node).color)))
  return { ...app, colors, links }
}

test('F8 links follow Text, preview imported Context colors, compare and export both palettes', async t => {
  const { page, open, click, key, dialog, writes, calls, errors, colors, links, editor } = await context(t)
  const inherited = Array(4).fill('rgb(221, 221, 221)')
  assert.deepEqual(await colors(), inherited)
  const accent = () => links[3].locator('small').evaluate(node => getComputedStyle(node).color)
  const originalAccent = await accent()
  await page.evaluate(theme => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      const result = await invoke(cmd, args)
      if (cmd === 'import_appearance') return theme
      if (cmd === 'export_appearance') return true
      return result
    }
  }, theme)
  await open()
  await click('Import theme')
  await dialog.getByText(/Previewing imported theme/).waitFor()
  const light = ['rgb(17, 34, 51)', 'rgb(17, 34, 51)', 'rgb(51, 68, 85)', 'rgb(85, 34, 17)']
  assert.deepEqual(await colors(), light)
  await click('Compare')
  assert.deepEqual(await colors(), inherited)
  await key('Space')
  assert.deepEqual(await colors(), light)
  await click('Dark')
  assert.deepEqual(await colors(), ['rgb(171, 205, 239)', 'rgb(171, 205, 239)', 'rgb(238, 238, 255)', 'rgb(255, 204, 170)'])
  assert.equal(await accent(), originalAccent)
  await key('Control+z')
  await click('Export theme')
  await dialog.getByText('Theme exported.').waitFor()
  assert.deepEqual(await writes(), [['load_appearance', {}], ['import_appearance', {}], ['export_appearance', { appearance: theme }]])
  await click('Apply')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual((await writes()).at(-1), ['save_appearance', { settings: theme }])
  assert.deepEqual(await colors(), light)
  await links[3].press('Enter')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /JSON.parse/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Context fields are color-only, warn about contrast and reset to personalized Text', async t => {
  const { open, field, dialog, color, click, colors, writes, errors } = await context(t)
  await open()
  await field('Search colors and styles').fill('context')
  assert.equal(await dialog.locator('.color-field').count(), 3)
  assert.equal(await dialog.locator('.token-buttons').count(), 0)
  for (const name of ['Explanation', 'Strength', 'Trade-off']) {
    assert.equal(await field(name).inputValue(), '#dddddd')
    await field(name).fill('#181b1f')
  }
  await dialog.getByText(/Low contrast/).click()
  for (const name of ['Explanation', 'Strength', 'Trade-off']) {
    await dialog.getByText(name + ' on panel (1.0:1)').waitFor()
    await click('Reset ' + name)
    assert.equal(await color(name.toLowerCase().replace('-', '')), '#dddddd')
  }
  assert.equal(await dialog.getByText(/Low contrast/).count(), 0)
  await click('Cancel')
  assert.deepEqual(await colors(), Array(4).fill('rgb(221, 221, 221)'))
  assert.deepEqual(await writes(), [['load_appearance', {}]])
  assert.deepEqual(errors, [])
})
