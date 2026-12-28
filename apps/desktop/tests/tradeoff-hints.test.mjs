import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const source = 'function decode(raw: string) {\n  if (!raw) return null\n  return JSON.parse(raw)\n}'
const settings = { defaultLevel: 4, fontSize: 14 }
const evidence = 'Malformed input can make JSON.parse throw a SyntaxError.'
const disclosure = page => page.locator('#context details').filter({ hasText: 'Trade-offs' })

for (const inline of [false, true]) {
  const placement = inline ? 'inline' : 'bottom'
  test(placement + ' hint opens only the marked block and links to folded evidence', async t => {
    const prefs = inline ? { ...settings, summaryPlacement: 'inline' } : settings
    const text = source + '\n\n' + source.replace('decode', 'read')
    const { page, click, key, editor, calls, errors } = await launch(t, text, 320, prefs)
    const sentence = page.locator(inline ? '.glimpse-inline-summary' : '.block-summary button')
    await click('Summary')
    await key('Escape')
    await sentence.waitFor()
    const title = await sentence.getAttribute('title')
    assert.ok(title.includes(evidence) && title.includes('line 3'), title)
    assert.equal(await sentence.getAttribute('aria-label'), title + ' Open Context')
    assert.ok(await sentence.evaluate(el =>
      getComputedStyle(el.querySelector('span') ?? el, '::before').content.includes('△') &&
      document.body.scrollWidth <= innerWidth))
    assert.equal(await editor.locator('.cm-line').filter({ hasText: 'JSON.parse' }).count(), 0)
    await sentence.press('Enter')
    const details = disclosure(page)
    await details.getByRole('button', { name: /SyntaxError.*line 3/ }).click()
    assert.match(await editor.locator('.cm-activeLine').innerText(), /JSON.parse/)
    await key('ControlOrMeta+End')
    await page.locator('#context').getByRole('region', { name: 'read' }).waitFor()
    assert.equal(await details.evaluate(el => el.open), false)
    await click('Close context')
    await sentence.waitFor()
    assert.match(await sentence.getAttribute('title'), /line 8/)
    await sentence.click()
    await details.getByRole('button', { name: /SyntaxError.*line 8/ }).waitFor()
    await click('Close context')
    await key('F8')
    assert.equal(await details.evaluate(el => el.open), false)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('dirty edits remove obsolete hints and undo restores them without source writes', async t => {
  const { page, key, click, status, calls, errors } = await launch(t, source, 800, settings)
  const marked = page.locator('.block-summary [data-tradeoff]')
  await marked.waitFor()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function value() { return 42 }')
  await status('Unsaved')
  await page.getByTitle('Returns 42.', { exact: true }).waitFor()
  assert.equal(await marked.count(), 0)
  await click('Undo')
  await marked.waitFor()
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('profiles retain literal false and Reset restores sparse defaults', async t => {
  const quiet = { ...settings, tradeoffHints: false }
  const { page, click, errors } = await launch(t, source, 360, quiet)
  const log = await store(page, [])
  const sentence = page.locator('.block-summary button')
  await sentence.click()
  assert.equal(await disclosure(page).evaluate(el => el.open), false)
  await click('Close context')
  await click('Reading')
  const toggle = page.getByLabel('Trade-off hints')
  assert.equal(await toggle.isChecked(), false)
  const saved = () => page.evaluate(() => window.preferences.at(-1)[1].settings)
  await toggle.check()
  assert.deepEqual(await saved(), settings)
  assert.match(await sentence.getAttribute('title'), /SyntaxError/)
  await toggle.uncheck()
  assert.deepEqual(await saved(), quiet)
  assert.doesNotMatch(await sentence.getAttribute('title'), /SyntaxError/)
  await click('Profiles')
  await page.getByLabel('New profile name').fill('Quiet')
  await click('Save current')
  await page.getByText(/Trade-off hints · Off/).waitFor()
  assert.deepEqual((await log()).at(-1)[1].profiles, [{ name: 'Quiet', settings: quiet }])
  await click('Apply')
  await click('Reset')
  assert.ok(await toggle.isChecked())
  assert.deepEqual(await saved(), { defaultLevel: 3, fontSize: 14 })
  await click('Done')
  await page.locator('.block-summary [data-tradeoff]').waitFor()
  assert.ok(await page.evaluate(async base => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return [true, null, 0, 'false', {}].every(tradeoffHints => !readSettings({ ...base, tradeoffHints }))
  }, settings))
  assert.deepEqual(errors, [])
})
