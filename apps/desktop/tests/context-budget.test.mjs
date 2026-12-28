import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, block, helper, excerpt } from './attachmentFixture.mjs'

const limit = preview => preview.getByRole('combobox', { name: 'Copy limit' })
const legacy = { defaultLevel: 4, fontSize: 14 }
const large = 'function read() {\r\n  return "' + '🌙'.repeat(2048) + '"\r}'
const saved = page => page.evaluate(() => window.preferences.at(-1)[1].settings)

test('exact UTF-8 boundary includes both separators, optional ranges and a mixed-ending excerpt', async t => {
  const preferences = { ...legacy, contextLimitKiB: 8 }
  const { page, preview, copy, source, reads, copies, include, click, errors } = await setup(t, { width: 360, preferences })
  const extra = 'a'.repeat(8192 - Buffer.byteLength(block + '\n\n' + excerpt))
  await page.evaluate(extra => { window.disk = window.disk.replace('α', extra + 'α') }, extra)
  await include()
  const exact = block + '\n\n' + extra + excerpt
  assert.equal(await source.textContent(), exact)
  await preview.getByText(/8192 \/ 8192 UTF-8 bytes/).waitFor()
  await copy.click()
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [exact])
  await preview.getByRole('checkbox').check()
  await preview.getByText(Buffer.byteLength(helper) + 2 + ' bytes over limit.', { exact: false }).waitFor()
  assert.equal(await source.textContent(), [block, helper, extra + excerpt].join('\n\n'))
  assert.ok(await copy.isDisabled())
  await copy.evaluate(button => button.click())
  assert.deepEqual(await page.evaluate(() => window.attempts), ['write'])
  assert.equal((await reads()).length, 2)
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await click('Remove excerpt')
  assert.ok(await copy.isEnabled())
  assert.deepEqual(errors, [])
})

test('keyboard limit changes persist alongside prior preferences and unlimited omits the key', async t => {
  const prior = { ...legacy, blockSummaries: false, focusDimming: 'medium',
    display: { wrap: true, lineNumbers: 'relative', activeLine: false, whitespace: 'off' } }
  const { page, preview, copy, source, key, copies, errors } = await setup(t, { direct: true, source: large, preferences: prior })
  const choice = limit(preview)
  assert.equal(await choice.inputValue(), '0')
  await choice.focus()
  await key('8')
  await preview.getByText(/bytes over limit/).waitFor()
  assert.deepEqual(await saved(page), { ...prior, contextLimitKiB: 8 })
  assert.ok(await copy.isDisabled())
  assert.equal(await source.textContent(), large)
  assert.deepEqual(await copies(), [])
  await choice.selectOption('32')
  assert.deepEqual(await saved(page), { ...prior, contextLimitKiB: 32 })
  await copy.click()
  assert.deepEqual(await copies(), [large])
  await choice.selectOption('0')
  assert.deepEqual(await saved(page), prior)
  assert.deepEqual(errors, [])
})

test('changing the limit cancels a pending excerpt recheck even when the new limit fits', async t => {
  const { page, preview, copy, copies, include, errors } = await setup(t)
  await include()
  await page.evaluate(() => { window.delayRead = true })
  await copy.click()
  await page.waitForFunction(() => !!window.resume)
  await limit(preview).selectOption('128')
  await page.waitForFunction(() => window.rejections === 1)
  await page.evaluate(() => window.resume())
  assert.deepEqual(await copies(), [])
  assert.deepEqual(await page.evaluate(() => window.attempts), ['write'])
  assert.equal(await preview.getByText(/copied|failed/i).count(), 0)
  assert.deepEqual(errors, [])
})

test('copy waits for persisted settings and a failed save still enforces the local choice', async t => {
  const { page, preview, source, copy, copies, errors } = await setup(t, { direct: true, preferences: 'pending', source: large })
  assert.ok(await copy.isDisabled())
  await page.evaluate(prefs => { window.loaded(prefs); window.failSave = true }, { ...legacy, contextLimitKiB: 32 })
  await preview.getByText(/32768 UTF-8 bytes/).waitFor()
  assert.ok(await copy.isEnabled())
  await limit(preview).selectOption('8')
  await preview.getByText(/Retry saving in Reading/).waitFor()
  assert.ok(await copy.isDisabled())
  assert.equal(await source.textContent(), large)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('invalid persisted strings fall back without writing, and one extra byte blocks direct copy', async t => {
  const prefix = 'function read() { return "é'
  const suffix = '" }'
  const text = prefix + 'x'.repeat(8193 - Buffer.byteLength(prefix + suffix)) + suffix
  const preferences = { ...legacy, contextLimitKiB: '8' }
  const { page, preview, source, copy, errors } = await setup(t, { direct: true, preferences, source: text })
  await preview.getByText(/Couldn’t load settings/).waitFor()
  assert.equal(await limit(preview).inputValue(), '0')
  assert.equal(await page.evaluate(() => window.preferences.length), 1)
  await limit(preview).selectOption('8')
  await preview.getByText(/1 byte over limit/).waitFor()
  assert.equal(await source.textContent(), text)
  assert.ok(await copy.isDisabled())
  await copy.evaluate(button => button.click())
  assert.deepEqual(await page.evaluate(() => window.attempts), [])
  assert.deepEqual(errors, [])
})
