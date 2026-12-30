import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const legacy = { defaultLevel: 4, fontSize: 20 }
const text = 'const ready = check => check !== null'
const system = 'ui-monospace, Menlo, monospace'

function rootType(page) {
  return page.evaluate(() => {
    const style = getComputedStyle(document.documentElement)
    return ['font', 'leading', 'ligatures'].map(key => style.getPropertyValue('--glimpse-code-' + key))
  })
}

test('live typography reaches the editor and reset preserves edits, level and undo', async t => {
  const { page, editor, key, click, status, errors } = await launch(t, text, 360, legacy)
  await page.setViewportSize({ width: 360, height: 540 })
  const initial = await editor.elementHandle()
  assert.deepEqual(await rootType(page), [system, '1.5', 'none'])
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await click('Reading')
  const group = page.getByRole('group', { name: 'Code typography' })
  await group.getByLabel('Font family').selectOption('monaco')
  await group.getByLabel('Line spacing').selectOption('relaxed')
  await group.getByLabel('Ligatures').focus()
  await key('Space')
  assert.deepEqual(await rootType(page), ['Monaco, ' + system, '1.9', 'normal'])
  assert.deepEqual(await editor.evaluate(el => {
    const style = getComputedStyle(el)
    return [style.fontFamily, style.lineHeight, style.fontVariantLigatures]
  }), ['Monaco, ' + system, '38px', 'normal'])
  assert.deepEqual(await page.evaluate(() => window.preferences.at(-1)), ['save_reader_settings',
    { settings: { ...legacy, fontFamily: 'monaco', lineSpacing: 'relaxed', ligatures: true } }])
  assert.ok(await group.evaluate(el => el.scrollWidth <= el.clientWidth))
  await click('Reset')
  assert.deepEqual(await rootType(page), [system, '1.5', 'none'])
  assert.deepEqual(await page.evaluate(() => window.preferences.at(-1)), ['save_reader_settings',
    { settings: { defaultLevel: 3, fontSize: 14 } }])
  await click('Done')
  assert.ok(await initial.evaluate(el => el === document.querySelector('.cm-content')))
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
  assert.equal(await editor.innerText(), 'export ' + text)
  await click('Undo')
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('stored typography loads at startup and each default drops independently', async t => {
  const prior = { ...legacy, focusDimming: 'medium', contextLimitKiB: 8, blockSummaries: false,
    display: { wrap: true, activeLine: false, lineNumbers: 'relative', whitespace: 'all' } }
  const { page, click, errors } = await start(t, text, 720,
    { ...prior, fontFamily: 'courier', lineSpacing: 'compact', ligatures: true })
  const saved = () => page.evaluate(() => window.preferences.at(-1)[1].settings)
  await click('Reading')
  assert.deepEqual(await rootType(page), ['Courier, "Courier New", ' + system, '1.4', 'normal'])
  const family = page.getByLabel('Font family')
  assert.equal(await family.inputValue(), 'courier')
  await family.selectOption('menlo')
  assert.deepEqual(await rootType(page), ['Menlo, ui-monospace, monospace', '1.4', 'normal'])
  await page.getByLabel('Line spacing').selectOption('standard')
  assert.deepEqual(await saved(), { ...prior, fontFamily: 'menlo', ligatures: true })
  await page.getByLabel('Ligatures').uncheck()
  assert.deepEqual(await saved(), { ...prior, fontFamily: 'menlo' })
  await family.selectOption('system')
  assert.deepEqual(await saved(), prior)
  assert.deepEqual(errors, [])
})

test('invalid typography falls back without injecting arbitrary CSS or rewriting settings', async t => {
  const { page, click, errors } = await start(t, text, 720, { ...legacy, fontFamily: 'serif' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.deepEqual(await rootType(page), [system, '1.5', 'none'])
  assert.ok(await page.evaluate(async base => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return [{ fontFamily: 'constructor' }, { fontFamily: ['menlo'] }, { fontFamily: null },
      { lineSpacing: 1.65 }, { lineSpacing: 'Compact' }, { lineSpacing: '__proto__' },
      { ligatures: 0 }, { ligatures: 'false' }].every(value => !readSettings({ ...base, ...value }))
  }, legacy))
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})

test('standard source fits 33 aligned lines at half width and keeps a single gutter focus cue', async t => {
  const source = Array.from({ length: 33 }, (_, i) => 'const row' + i + ' = ' + i).join('\n')
  const { page, editor, errors } = await launch(t, source, 720, { defaultLevel: 4, fontSize: 14 })
  await page.setViewportSize({ width: 720, height: 813 })
  await editor.locator('.cm-line').nth(32).waitFor()
  const layout = await editor.evaluate(node => {
    const frame = node.closest('.cm-editor')
    const scroller = frame.querySelector('.cm-scroller').getBoundingClientRect()
    const rows = Array.from(node.querySelectorAll('.cm-line'), line => line.getBoundingClientRect())
    const numbers = Array.from(frame.querySelectorAll('.cm-lineNumbers .cm-gutterElement'))
      .filter(line => line.offsetHeight > 0 && line.style.visibility !== 'hidden')
    const active = frame.querySelector('.cm-lineNumbers .cm-activeLineGutter')
    return {
      visible: rows.filter(row => row.top >= scroller.top && row.bottom <= scroller.bottom).length,
      aligned: numbers.length === rows.length && numbers.every((line, i) =>
        Math.abs(line.getBoundingClientRect().top - rows[i].top) < 1),
      marker: getComputedStyle(active).boxShadow,
      top: getComputedStyle(frame, '::after').content,
    }
  })
  assert.equal(layout.visible, 33)
  assert.ok(layout.aligned)
  assert.notEqual(layout.marker, 'none')
  assert.equal(layout.top, 'none')
  assert.deepEqual(errors, [])
})

for (const [lineNumbers, activeLine] of [['off', true], ['absolute', false]]) {
  test('source keeps a focus mark without an active gutter number · ' + lineNumbers, async t => {
    const display = { lineNumbers, activeLine, wrap: false, whitespace: 'off' }
    const { page, errors } = await launch(t, text, 720, { defaultLevel: 4, fontSize: 14, display })
    assert.equal(await page.locator('.cm-lineNumbers .cm-activeLineGutter').count(), 0)
    const mark = await page.locator('.cm-editor.cm-focused').evaluate(el => {
      const style = getComputedStyle(el, '::after')
      return [style.content, style.height, style.pointerEvents]
    })
    assert.notEqual(mark[0], 'none')
    assert.deepEqual(mark.slice(1), ['2px', 'none'])
    assert.deepEqual(errors, [])
  })
}
