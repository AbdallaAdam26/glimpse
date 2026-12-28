import assert from 'node:assert/strict'
import test from 'node:test'
import { setup } from './attachmentFixture.mjs'

const statement = 'from .feed import publish as send'
const block = 'def announce(value):\r\n    """Send updates."""\n    return send(clean(value))'
const helper = 'def clean(\r\n    value,\n):\r    """Keep café 🌙."""\r\n    return normalize(value)'
const file = [statement, helper, 'def normalize(value): return value.strip()', block].join('\r\n\r\n')

async function open(t, source = file, preferences = { defaultLevel: 4, fontSize: 14 }) {
  const app = await setup(t, { python: true, direct: true, width: 360, source, preferences, symbol: 'announce' })
  const imported = app.preview.getByRole('checkbox', { name: /Referenced import · send/ })
  const definition = app.preview.getByRole('checkbox', { name: /Local definition · clean/ })
  return { ...app, imported, definition }
}

test('folded Python helpers and sibling import statements opt in independently in file order', async t => {
  const { editor, preview, source, key, imported, definition, copy, copies, calls, errors } =
    await open(t, file, { defaultLevel: 2, fontSize: 14 })
  assert.doesNotMatch(await editor.innerText(), /return normalize/)
  assert.equal(await source.textContent(), block)
  assert.equal(await preview.getByRole('checkbox').count(), 2)
  assert.equal(await preview.getByRole('checkbox', { checked: true }).count(), 0)
  await definition.focus()
  await key('Space')
  assert.equal(await source.textContent(), helper + '\n\n' + block)
  await imported.check()
  const all = [statement, helper, block].join('\n\n')
  assert.equal(await source.textContent(), all)
  await preview.getByText(Buffer.byteLength(all) + ' UTF-8 bytes · 0 optional ranges omitted').waitFor()
  assert.deepEqual(await copies(), [])
  await copy.click()
  await definition.uncheck()
  const onlyImport = statement + '\n\n' + block
  assert.equal(await source.textContent(), onlyImport)
  await copy.click()
  assert.deepEqual(await copies(), [all, onlyImport])
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('same-length Python edits invalidate the helper and clear all choices through undo', async t => {
  const { preview, page, editor, definition, imported, click, source, status, copy, copies, errors } = await open(t)
  await definition.check()
  await imported.check()
  await editor.getByText('clean', { exact: true }).last().dblclick()
  await page.keyboard.insertText('scrub')
  await status('Unsaved')
  await preview.waitFor({ state: 'hidden' })
  await click('Preview context')
  assert.equal(await definition.count(), 0)
  assert.ok(!await imported.isChecked())
  const edited = block.replace('clean', 'scrub')
  assert.equal(await source.textContent(), edited)
  await imported.check()
  await copy.click()
  assert.deepEqual(await copies(), [statement + '\n\n' + edited])
  await click('Undo')
  await status('Saved')
  await preview.waitFor({ state: 'hidden' })
  await click('Preview context')
  assert.ok(!await definition.isChecked())
  assert.ok(!await imported.isChecked())
  assert.equal(await source.textContent(), block)
  assert.deepEqual(errors, [])
})

test('Python helper bytes and separators count exactly at the 8 KiB clipboard boundary', async t => {
  const base = helper.replace('🌙', '🌙'.repeat(2000))
  const padding = 'x'.repeat(8192 - Buffer.byteLength(base + '\n\n' + block))
  const large = base.replace('café', 'café' + padding)
  const { preview, definition, imported, source, copy, copies, errors } =
    await open(t, file.replace(helper, large), { defaultLevel: 4, fontSize: 14, contextLimitKiB: 8 })
  await definition.check()
  const exact = large + '\n\n' + block
  assert.equal(await source.textContent(), exact)
  await preview.getByText(/8192 \/ 8192 UTF-8 bytes/).waitFor()
  await copy.click()
  await imported.check()
  await preview.getByText(Buffer.byteLength(statement) + 2 + ' bytes over limit.', { exact: false }).waitFor()
  assert.ok(await copy.isDisabled())
  assert.equal(await source.textContent(), statement + '\n\n' + exact)
  await definition.uncheck()
  assert.ok(await copy.isEnabled())
  assert.deepEqual(await copies(), [exact])
  assert.deepEqual(errors, [])
})

test('Python preview excludes recursive, shadowed, decorated, stub and attribute calls', async t => {
  const caller = 'def announce(clean, obj):\n    return clean(), obj.read(), wrapped(), stub(), announce(clean, obj)'
  const text = [caller, 'def clean(): return 1', 'def read(): return 2', '@trace\ndef wrapped(): return 3', 'def stub(): ...'].join('\n\n')
  const { preview, source, copy, copies, calls, errors } =
    await setup(t, { python: true, direct: true, source: text })
  assert.equal(await source.textContent(), caller)
  assert.equal(await preview.getByRole('checkbox').count(), 0)
  await copy.click()
  assert.deepEqual(await copies(), [caller])
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('an oversized Python definition reports partial support without hiding the import', async t => {
  const large = helper.replace('café', 'x'.repeat(33000))
  const { preview, source, imported, definition, errors } = await open(t, file.replace(helper, large))
  await preview.getByText(/Partial range list/).waitFor()
  assert.equal(await definition.count(), 0)
  await imported.check()
  assert.equal(await source.textContent(), statement + '\n\n' + block)
  assert.deepEqual(errors, [])
})
