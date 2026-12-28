import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './attachmentFixture.mjs'

const main = 'pub fn total(net: u32) -> u32 {\r\n    tax(net) + tax(net) + fee()\r}'
const tax = 'fn tax(net: u32) -> u32 {\r    // café 🌙\n    percent(net, 5)\r\n}'
const fee = 'fn fee() -> u32 { 10 }'
const text = [main, '/// Local tax', tax, 'fn percent(n: u32, rate: u32) -> u32 { n * rate / 100 }', fee].join('\r\n')

async function previewRust(t, source = text, contextLimitKiB = 0) {
  const preferences = { defaultLevel: 4, fontSize: 14, contextLimitKiB }
  const app = await setup(t, { source, preferences, file: 'pricing.rs', direct: true, width: 360 })
  const definitions = app.preview.getByRole('checkbox', { name: /Local definition/ })
  const definition = name => app.preview.getByRole('checkbox', { name })
  return { ...app, definitions, definition }
}

test('Rust preview includes only explicitly selected direct definitions with exact mixed endings', async t => {
  const { preview, source, definitions, definition, key, copies, copy, calls, errors } = await previewRust(t)
  assert.equal(await source.textContent(), main)
  assert.equal(await definitions.count(), 2)
  assert.equal(await preview.getByRole('checkbox', { checked: true }).count(), 0)
  await preview.getByText(/2 optional ranges omitted/).waitFor()
  await definition(/fee/).focus()
  await key('Space')
  assert.equal(await source.textContent(), main + '\n\n' + fee)
  await definition(/tax/).check()
  const selected = [main, tax, fee].join('\n\n')
  assert.equal(await source.textContent(), selected)
  await preview.getByText(Buffer.byteLength(selected) + ' UTF-8 bytes · 0 optional ranges omitted').waitFor()
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await copies(), [])
  await copy.click()
  assert.deepEqual(await copies(), [selected])
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust preview clears selected definitions after edits even when offsets stay the same', async t => {
  const { editor, click, status, page, preview, definition, source, copy, copies, calls, errors } = await previewRust(t)
  await definition(/tax/).check()
  await editor.getByText('fee', { exact: true }).first().dblclick()
  await page.keyboard.insertText('tip')
  await status('Unsaved')
  await preview.waitFor({ state: 'hidden' })
  await click('Preview context')
  const edited = main.replace('fee', 'tip')
  assert.equal(await source.textContent(), edited)
  assert.equal(await definition(/fee/).count(), 0)
  assert.ok(!await definition(/tax/).isChecked())
  await definition(/tax/).check()
  await copy.click()
  assert.deepEqual(await copies(), [edited + '\n\n' + tax])
  await click('Undo')
  await status('Saved')
  await preview.waitFor({ state: 'hidden' })
  await click('Preview context')
  assert.equal(await source.textContent(), main)
  assert.ok(!await definition(/fee/).isChecked())
  assert.ok(!await definition(/tax/).isChecked())
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Rust definitions count toward the copy limit without shortening the preview', async t => {
  const block = 'fn read() -> u32 { value() }'
  const helper = 'fn value() -> u32 {\n    // ' + '🌙'.repeat(2048) + '\n    42\n}'
  const selected = block + '\n\n' + helper
  const { source, definition, preview, copy, copies, errors } = await previewRust(t, selected, 8)
  assert.ok(await copy.isEnabled())
  await definition(/value/).check()
  assert.equal(await source.textContent(), selected)
  await preview.getByText(Buffer.byteLength(selected) - 8192 + ' bytes over limit.', { exact: false }).waitFor()
  assert.ok(await copy.isDisabled())
  assert.deepEqual(await copies(), [])
  await definition(/value/).uncheck()
  await copy.click()
  assert.deepEqual(await copies(), [block])
  assert.deepEqual(errors, [])
})

test('Rust preview discloses omitted oversized support and keeps eligible definitions selectable', async t => {
  const block = 'fn amount() -> u32 { rate() + fee() }'
  const oversized = 'fn rate() -> u32 {\n    // ' + 'x'.repeat(33000) + '\n    5\n}'
  const { preview, source, definitions, definition, copy, copies, errors } =
    await previewRust(t, [block, oversized, fee].join('\n'))
  await preview.getByText(/Partial range list/).waitFor()
  assert.equal(await definitions.count(), 1)
  await definition(/fee/).check()
  assert.equal(await source.textContent(), block + '\n\n' + fee)
  await copy.click()
  assert.deepEqual(await copies(), [block + '\n\n' + fee])
  assert.deepEqual(errors, [])
})
