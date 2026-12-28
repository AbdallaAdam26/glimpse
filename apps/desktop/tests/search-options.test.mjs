import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, hit } from './workspaceSearchFixture.mjs'

const checkedHit = { ...hit, matched: 'Target' }
const report = (...matches) => ({ matches, truncated: false, skipped: 0 })

async function open(t, text) {
  const app = await setup(t, false, 320, text)
  const { page, dialog, key, input } = app
  await key('Control+Shift+f')
  await input.waitFor()
  const ignore = dialog.getByRole('checkbox', { name: 'Ignore case' })
  const whole = dialog.getByRole('checkbox', { name: 'Whole word' })
  const submit = dialog.getByRole('button', { name: 'Search', exact: true })
  const respond = data => page.evaluate(data => { window.response = data }, data)
  return { ...app, ignore, whole, submit, respond }
}

test('keyboard options open the first qualifying Unicode spelling at its UTF-16 column', async t => {
  const prefix = '\t🌙 $K.+ K.+_ K.+\u200D 𐐀K.+ '
  const preview = prefix + 'K.+ and K.+'
  const { page, key, dialog, input, options, ignore, whole, scans, respond, errors } =
    await open(t, 'first\r\nsecond\r' + preview)
  await respond(report({ ...hit, preview, column: prefix.length + 1, matched: 'K.+' }))
  assert.equal(await ignore.isChecked(), false)
  assert.equal(await whole.isChecked(), false)
  await input.fill('k.+')
  await key('Tab')
  await key('Tab')
  await key('Space')
  assert.ok(await ignore.isChecked())
  await key('Tab')
  await key('Space')
  assert.ok(await whole.isChecked())
  assert.equal(await input.getAttribute('aria-describedby'), 'search-scope whole-word-label')
  assert.deepEqual(await scans(), [])
  await key('Enter')
  const mark = options.locator('mark')
  assert.equal(await mark.innerText(), 'K.+')
  assert.equal(await mark.evaluate(el => el.previousSibling.textContent), prefix)
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.match(await dialog.innerText(), /Literal · Case-insensitive/)
  assert.ok(await input.evaluate(el => el === document.activeElement))
  assert.deepEqual(await scans(), [['search_workspace', { id: 'opaque', query: 'k.+', ignoreCase: true, wholeWord: true }]])
  await key('Enter')
  await dialog.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => getSelection().toString() === 'K.+')
  assert.equal(await page.evaluate(() => {
    const range = getSelection().getRangeAt(0)
    const before = document.createRange()
    before.selectNodeContents(range.startContainer.parentElement.closest('.cm-line'))
    before.setEnd(range.startContainer, range.startOffset)
    return before.toString()
  }), prefix)
  await key('Control+Shift+f')
  assert.equal(await ignore.isChecked(), false)
  assert.equal(await whole.isChecked(), false)
  assert.deepEqual(errors, [])
})

test('option changes invalidate pending and completed results and send only enabled flags', async t => {
  const { page, input, options, ignore, whole, scans, submit, respond, errors } = await open(t)
  await input.fill('Target')
  await page.evaluate(() => { window.slow = true })
  await ignore.check()
  await submit.click()
  await page.waitForFunction(() => !!window.finishSearch)
  await ignore.uncheck()
  await whole.check()
  assert.equal((await scans()).length, 1)
  await page.evaluate(() => { window.slow = false })
  await respond(report(checkedHit))
  await submit.click()
  await options.first().waitFor()
  await page.evaluate(data => window.finishSearch(data), report())
  assert.equal(await options.count(), 1)
  await whole.uncheck()
  assert.equal(await input.getAttribute('aria-describedby'), 'search-scope')
  assert.equal(await options.count(), 0)
  assert.equal(await input.getAttribute('aria-activedescendant'), null)
  await respond(report(hit))
  await submit.click()
  await options.first().waitFor()
  const base = { id: 'opaque', query: 'Target' }
  assert.deepEqual((await scans()).map(([, args]) => args), [
    { ...base, ignoreCase: true }, { ...base, wholeWord: true }, base,
  ])
  assert.deepEqual(errors, [])
})

test('dirty buffers reject changed neighbors and spelling while exact substring mode remains available', async t => {
  const { page, editor, key, dialog, input, options, ignore, whole, respond, opens, status, errors } = await open(t)
  await respond(report(checkedHit))
  async function choose(word) {
    await input.fill('target')
    await ignore.check()
    if (word) await whole.check()
    await input.press('Enter')
    await options.first().click()
    await dialog.waitFor({ state: 'hidden' })
  }
  await choose(true)
  await editor.waitFor()
  const mounted = await editor.elementHandle()
  for (const row of ['\t🌙 Target\u0301', '\t🌙$Target', '\t🌙 Target\u200C', '\t🌙 target', '\t🌙 Target_']) {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText('a\nb\n' + row)
    await status('Unsaved')
    await key('Control+Shift+f')
    await choose(true)
    await page.getByRole('alert').getByText(/no longer matches/).waitFor()
    await page.getByRole('button', { name: 'Dismiss' }).click()
    assert.ok(await page.evaluate(() => getSelection().isCollapsed))
  }
  await key('Control+Shift+f')
  await choose(false)
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  assert.equal((await opens()).length, 1)
  assert.ok(await mounted.evaluate(el => el.isConnected))
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('configured search discloses partial results and never opens missing or oversized disk spellings', async t => {
  const { dialog, input, options, ignore, submit, respond, opens, errors } = await open(t)
  await ignore.check()
  await input.fill('k'.repeat(43))
  const matched = 'K'.repeat(43)
  await respond(report(hit, { ...hit, matched, preview: matched }))
  await submit.click()
  await dialog.getByText(/No matches · Partial results/).waitFor()
  assert.equal(await options.count(), 0)
  await respond({ ...report(), truncated: true })
  await submit.click()
  await dialog.getByText(/No matches · Partial results/).waitFor()
  assert.deepEqual(await opens(), [])
  assert.deepEqual(errors, [])
})
