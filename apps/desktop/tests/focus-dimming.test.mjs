import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const settings = { defaultLevel: 4, fontSize: 16, blockSummaries: false,
  display: { wrap: true, lineNumbers: 'relative', activeLine: false, whitespace: 'off' } }
const source = 'function one() { return 1 }\nfunction two() { return 2 }'
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)
const opacity = line => line.evaluate(el => Number(getComputedStyle(el).opacity))
const lines = editor => editor.locator('.cm-line')

async function toggle({ page, key }, mode) {
  await key('Control+k')
  const dialog = page.getByRole('dialog', { name: 'Command palette' })
  await dialog.getByRole('combobox').fill('focus dimming')
  await dialog.getByRole('option', { name: /Toggle focus dimming/ }).filter({ hasText: 'Reading · ' + mode }).waitFor()
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
}

test('TypeScript focus follows live Reading and keyboard changes without replacing edits or preferences', async t => {
  const app = await launch(t, source, 360, settings)
  const { page, editor, key, click, status, errors } = app
  const initial = await editor.elementHandle()
  const other = lines(editor).last()
  assert.equal(await opacity(other), 1)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await toggle(app, 'off')
  const subtle = await opacity(other)
  assert.ok(subtle < 1 && subtle > 0.75)
  assert.deepEqual(await saved(page), { ...settings, focusDimming: 'subtle' })
  assert.ok(await initial.evaluate(el => el === document.activeElement))
  await click('Reading')
  const field = page.getByLabel('Focus dimming')
  assert.equal(await field.inputValue(), 'subtle')
  await field.selectOption('medium')
  const medium = await opacity(other)
  assert.ok(medium < subtle && medium > 0.7)
  await click('Done')
  await toggle(app, 'medium')
  assert.equal(await opacity(other), 1)
  assert.deepEqual(await saved(page), settings)
  await toggle(app, 'off')
  assert.equal(await opacity(other), medium)
  assert.deepEqual(await saved(page), { ...settings, focusDimming: 'medium' })
  await click('Reading')
  await click('Reset')
  assert.deepEqual(await saved(page), { defaultLevel: 3, fontSize: 14 })
  assert.equal(await field.inputValue(), 'off')
  await key('Escape')
  assert.equal(await opacity(other), 1)
  assert.ok(await initial.evaluate(el => el === document.querySelector('.cm-content')))
  await click('Undo')
  await status('Saved')
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(errors, [])
})

const examples = {
  js: source,
  py: 'class A:\n    def one(self):\n        return 1\n    def two(self):\n        return 2',
  rs: [
    'impl Store {', '    #[inline]', '    fn one(&self) -> u8 {', '        return 1;', '    }',
    '    fn two(&self) -> u8 {', '        return 2;', '    }', '}',
  ].join('\n'),
}

for (const [ext, text] of Object.entries(examples)) {
  test(ext + ' read-only focus follows the caret across themes and clears for selections and Find', async t => {
    const app = await start(t, text, 880, { ...settings, focusDimming: 'medium' }, undefined, true)
    const { page, key, click, editor, errors, calls } = app
    await page.evaluate(ext => { window.next.path = '/tmp/example.' + ext }, ext)
    await key('Control+o')
    await editor.waitFor()
    assert.equal(await editor.getAttribute('contenteditable'), 'false')
    assert.equal(await page.locator('.block-summary').count(), 0)
    const first = lines(editor).filter({ hasText: 'return 1' })
    const second = lines(editor).filter({ hasText: 'return 2' })
    await first.getByText('return', { exact: true }).click()
    assert.equal(await opacity(first), 1)
    const attribute = lines(editor).filter({ hasText: '#[inline]' })
    if (ext === 'rs') assert.equal(await opacity(attribute), 1)
    const dim = await opacity(second)
    assert.ok(dim > 0.7 && dim < 1)
    await click('Reading')
    await click('Appearance')
    for (const name of ['Light', 'Apply']) {
      if (ext === 'js') await click(name)
      else await page.getByRole('button', { name, exact: true }).press('Enter')
    }
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
    assert.equal(await opacity(second), dim)
    await second.getByText('return', { exact: true }).click()
    assert.equal(await opacity(first), dim)
    assert.equal(await opacity(second), 1)
    if (ext === 'rs') assert.equal(await opacity(attribute), dim)
    await key('Shift+ArrowLeft')
    assert.equal(await opacity(first), 1)
    await key('ArrowRight')
    assert.equal(await opacity(first), dim)
    await click('Find')
    await page.locator('.cm-search input[name=search]').pressSequentially('return')
    await editor.locator('.cm-searchMatch').first().waitFor()
    assert.equal(await opacity(first), 1)
    assert.equal(await opacity(page.getByRole('group', { name: 'Editor actions' })), 1)
    await key('Escape')
    assert.equal(await opacity(first), dim)
    await toggle(app, 'medium')
    assert.equal(await opacity(first), 1)
    assert.deepEqual(await saved(page), settings)
    assert.equal(await editor.innerText(), text)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('invalid focus values fall back without overwriting stored preferences', async t => {
  const { page, click, errors } = await start(t, source, 360, { ...settings, focusDimming: 'strong' })
  await click('Reading')
  await page.getByText(/Using defaults/).waitFor()
  assert.equal(await page.getByLabel('Focus dimming').inputValue(), 'off')
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})
