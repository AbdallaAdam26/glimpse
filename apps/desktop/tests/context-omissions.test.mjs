import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, setup } from './attachmentFixture.mjs'

const review = preview => preview.getByRole('checkbox', { name: 'I reviewed the new selection' })
const warning = preview => preview.getByRole('alert').filter({ hasText: 'Omissions were cleared' })

async function blocked(app, attempts = []) {
  const { page, preview, copy, copies } = app
  assert.ok(await warning(preview).isVisible())
  assert.equal(await review(preview).isChecked(), false)
  assert.ok(await copy.isDisabled())
  await copy.evaluate(node => node.click())
  assert.deepEqual(await page.evaluate(() => window.attempts), attempts)
  assert.deepEqual(await copies(), [])
}

const flagged = '  const password = "fixture-only 🌙"'
const block = 'function read() {\r\n' + flagged + '\r  return 42\n}'
const masked = block.replace(flagged, '[omitted]')
const omit = (preview, line) => preview.getByRole('checkbox', { name: 'Omit preview line ' + line, exact: true })

test('manual keyboard omission preserves mixed endings and leaves the editor unchanged', async t => {
  const { preview, source, copy, copies, editor, calls, errors, click, status } = await setup(t, {
    direct: true, source: '/** Example */\n' + block, symbol: 'read', width: 360,
  })
  const line = omit(preview, 2)
  assert.equal(await source.textContent(), block)
  assert.ok(!await line.isChecked())
  assert.doesNotMatch(await preview.getByRole('group', { name: 'Omit from copy' }).innerText(), /fixture-only/)
  await line.press('Space')
  assert.ok(await focused(line))
  assert.equal(await source.textContent(), masked)
  await preview.getByText(Buffer.byteLength(masked) + ' UTF-8 bytes · 1 optional range omitted').waitFor()
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await copies(), [])
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [masked])
  await line.uncheck()
  assert.equal(await source.textContent(), block)
  await line.check()
  const docs = preview.getByRole('checkbox', { name: /Attached documentation/ })
  await docs.check()
  assert.equal(await source.textContent(), '/** Example */\n\n' + block)
  assert.ok(!await omit(preview, 4).isChecked())
  await omit(preview, 4).check()
  await docs.uncheck()
  assert.equal(await source.textContent(), block)
  await click('Close preview')
  await status('Saved')
  assert.match(await editor.innerText(), /fixture-only 🌙/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('combined line numbers and budget track attachments while limit changes and canceled picks retain omissions', async t => {
  const app = await setup(t, { source: block })
  const { page, preview, source, attach, picker, key, include, reads, copy, copies, errors } = app
  const header = '-----BEGIN PRIVATE KEY-----fixture-----END PRIVATE KEY-----'
  const padding = 'α'.repeat(4066)
  const excerpt = padding + '\r\n' + header + '\r尾'
  await page.evaluate(value => { window.disk = 'before\n' + value + '\nafter' }, excerpt)
  await omit(preview, 2).check()
  await include()
  assert.equal(await source.textContent(), block + '\n\n' + excerpt)
  const limit = preview.getByLabel('Copy limit')
  await limit.selectOption('8')
  await blocked(app)
  await review(preview).check()
  assert.ok(await copy.isDisabled())
  await review(preview).uncheck()
  await omit(preview, 7).check()
  await omit(preview, 2).check()
  const expected = masked + '\n\n' + excerpt.replace(header, '[omitted]')
  assert.equal(await source.textContent(), expected)
  await preview.getByText(Buffer.byteLength(expected) + ' / 8192 UTF-8 bytes · 0 optional ranges omitted').waitFor()
  await blocked(app)
  await review(preview).press('Space')
  assert.ok(await focused(review(preview)))
  assert.ok(await copy.isEnabled())
  await limit.selectOption('32')
  await attach.press('Enter')
  await picker.waitFor()
  await key('Escape')
  assert.ok(await omit(preview, 2).isChecked())
  assert.ok(await omit(preview, 7).isChecked())
  assert.equal((await reads()).length, 1)
  await copy.click()
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [expected])
  assert.equal((await reads()).length, 2)
  await preview.getByRole('button', { name: 'Remove excerpt' }).click()
  assert.equal(await source.textContent(), block)
  assert.equal(await omit(preview, 7).count(), 0)
  assert.ok(await warning(preview).isVisible())
  assert.ok(await copy.isDisabled())
  assert.deepEqual(errors, [])
})

test('only included imported lines are flagged and their module is rechecked before copying', async t => {
  const primary = 'function read() { return run() }'
  const { page, preview, source, copy, copies, calls, errors } = await setup(t, {
    source: "import { run } from './lib'\n" + primary, symbol: 'read',
  })
  const definition = 'export function run() {\r\n' + flagged + '\r\n  return 7\r\n}'
  await page.evaluate(text => {
    window.importFile = { relativePath: 'lib.ts', text: text + '\nconst password = "outside-fixture"' }
  }, definition)
  assert.equal(await preview.getByRole('group', { name: 'Omit from copy' }).count(), 0)
  await preview.getByRole('button', { name: /Attach imported/ }).click()
  await preview.getByRole('button', { name: 'Include definition' }).click()
  await omit(preview, 4).check()
  assert.equal(await preview.getByRole('checkbox', { name: /^Omit preview line/ }).count(), 1)
  const expected = primary + '\n\n' + definition.replace(flagged, '[omitted]')
  assert.equal(await source.textContent(), expected)
  await copy.click()
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [expected])
  assert.equal((await calls()).filter(([cmd]) => cmd === 'read_import_attachment').length, 2)
  assert.deepEqual(errors, [])
})

test('toggling during a deferred copy aborts it and omitted lines still require a fresh file', async t => {
  const { page, preview, include, copy, copies, reads, source, errors } = await setup(t)
  await page.evaluate(() => { window.disk = 'before\none\napi_key = "fixture"\nthree' })
  await include()
  const line = omit(preview, 4)
  await page.evaluate(() => { window.delayRead = true })
  await copy.press('Enter')
  await page.waitForFunction(() => !!window.resume)
  await line.press('Space')
  await page.waitForFunction(() => window.rejections === 1)
  await page.evaluate(() => { window.delayRead = false; window.resume() })
  assert.deepEqual(await copies(), [])
  await page.evaluate(() => { window.disk = window.disk.replace('fixture', 'changed') })
  await copy.press('Enter')
  await preview.getByText(/Nothing copied/).waitFor()
  assert.ok(await line.isChecked())
  assert.match(await source.textContent(), /one\n\[omitted\]\nthree$/)
  assert.equal((await reads()).length, 3)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('same-file changes require keyboard review even after restoring the original ranges', async t => {
  const app = await setup(t, { direct: true, source: '/** Example */\n' + block, symbol: 'read', width: 320 })
  const { preview, copy, copies, source, errors } = app
  const docs = preview.getByRole('checkbox', { name: /Attached documentation/ })
  await docs.check()
  assert.equal(await review(preview).count(), 0)
  assert.ok(await copy.isEnabled())
  await omit(preview, 4).check()
  await docs.uncheck()
  assert.equal(await source.textContent(), block)
  await blocked(app)
  await docs.check()
  await blocked(app)
  await omit(preview, 4).press('Space')
  await blocked(app)
  await review(preview).press('Space')
  assert.equal(await warning(preview).count(), 0)
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await copies(), [])
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), ['/** Example */\n\n' + masked])
  assert.deepEqual(errors, [])
})

test('removing a flagged attachment aborts pending copy and keeps review across clean selections', async t => {
  const app = await setup(t)
  const { page, preview, copy, copies, include, reads, errors } = app
  await page.evaluate(() => { window.disk = 'before\none\napi_key = "fixture"\nthree' })
  await include()
  await omit(preview, 4).check()
  await page.evaluate(() => { window.delayRead = true })
  await copy.press('Enter')
  await page.waitForFunction(() => !!window.resume)
  await preview.getByRole('button', { name: 'Remove excerpt' }).press('Enter')
  await page.waitForFunction(() => window.rejections === 1)
  await page.evaluate(() => {
    window.delayRead = false
    window.resume()
    window.disk = 'before\none\ntwo\nthree'
  })
  assert.equal(await preview.getByRole('group', { name: 'Omit from copy' }).count(), 0)
  await blocked(app, ['write'])
  await include()
  await blocked(app, ['write'])
  assert.equal((await reads()).length, 3)
  await review(preview).check()
  await page.evaluate(() => { window.disk += ' changed' })
  await copy.press('Enter')
  await preview.getByText(/Nothing copied/).waitFor()
  assert.equal((await reads()).length, 4)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

async function delayedImport(t) {
  const primary = block.replace('return 42', 'return run()')
  const definition = 'export function run() { return 7 }'
  const app = await setup(t, { source: "import { run } from './lib'\n" + primary, symbol: 'read' })
  const { page, preview } = app
  await page.evaluate(text => {
    window.importFile = { relativePath: 'lib.ts', text }
    window.delayRead = true
  }, definition)
  await preview.getByRole('button', { name: /Attach imported/ }).click()
  await preview.getByRole('button', { name: 'Include definition' }).click()
  await page.waitForFunction(() => !!window.resume)
  async function finish() {
    await page.evaluate(() => { window.delayRead = false; window.resume() })
    await preview.getByRole('button', { name: 'Remove excerpt' }).waitFor()
  }
  return { ...app, primary, definition, finish }
}

test('a delayed import clears newly checked omissions only behind a fresh review gate', async t => {
  const app = await delayedImport(t)
  const { preview, source, copy, copies, calls, errors, primary, definition, finish } = app
  const line = omit(preview, 2)
  await line.press('Space')
  assert.equal(await source.textContent(), primary.replace(flagged, '[omitted]'))
  await finish()
  assert.equal(await source.textContent(), primary + '\n\n' + definition)
  assert.equal(await line.isChecked(), false)
  await copy.evaluate(node => node.click())
  assert.deepEqual(await copies(), [])
  await blocked(app)
  const reads = async () => (await calls()).filter(([cmd]) => cmd === 'read_import_attachment').length
  assert.equal(await reads(), 1)
  await line.check()
  await blocked(app)
  await review(preview).press('Space')
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [primary.replace(flagged, '[omitted]') + '\n\n' + definition])
  assert.equal(await reads(), 2)
  assert.deepEqual(errors, [])
})

test('reviewing a range change while an import is pending cannot approve the later attachment', async t => {
  const app = await delayedImport(t)
  const { preview, finish, errors } = app
  await omit(preview, 2).check()
  await preview.getByRole('checkbox', { name: /Referenced import/ }).check()
  await review(preview).check()
  assert.ok(await review(preview).isChecked())
  await finish()
  await blocked(app)
  assert.deepEqual(errors, [])
})

test('omitting a credential key also masks its later quoted value without consuming blank lines', async t => {
  const before = 'function read() {\r\n  const label = "keep 🌙"\n'
  const gap = '\r\n\r\n\n'
  const after = '\r  return label\n}'
  const original = before + '  const password =' + gap + '    "synthetic-only"' + after
  const expected = before + '[omitted]' + gap + '[omitted]' + after
  const { page, preview, source, copy, copies, editor, click, status, calls, errors } = await setup(t, {
    direct: true, source: original, symbol: 'read',
  })
  assert.equal(await source.textContent(), original)
  const key = omit(preview, 3)
  await key.press('Space')
  assert.ok(await key.isChecked())
  const displayed = await source.textContent()
  assert.deepEqual(await page.evaluate(() => window.attempts), [])
  await copy.press('Enter')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual({ displayed, copies: await copies() }, { displayed: expected, copies: [expected] })
  await key.uncheck()
  assert.equal(await source.textContent(), original)
  await click('Close preview')
  await status('Saved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), original.split(/\r\n?|\n/))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

for (const [name, python, opening, closing] of [
  ['template', false, '  const password = `fixture', 'end`'],
  ['triple quote', true, '    password = """fixture', 'end"""'],
  ['private key', false, '  const data = `-----BEGIN RSA PRIVATE KEY-----', '-----END RSA PRIVATE KEY-----`'],
]) {
  test('omitting the ' + name + ' masks the entire value in the preview and copy', async t => {
    const start = python ? 'def read():' : 'function read() {'
    const end = python ? '    return 42' : '  return 42\n}'
    const original = [start, opening, 'fixture payload 🌙', closing, end].join('\r\n')
    const expected = [start, '[omitted]', '[omitted]', '[omitted]', end].join('\r\n')
    const { preview, source, copy, copies, errors } = await setup(t, {
      direct: true, python, width: 320, symbol: 'read', source: original,
    })
    const toggle = omit(preview, 2)
    await toggle.press('Space')
    assert.ok(await focused(toggle))
    assert.equal(await source.textContent(), expected)
    assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth))
    await copy.press('Enter')
    await preview.getByText('Selected source copied.').waitFor()
    assert.deepEqual(await copies(), [expected])
    await toggle.click()
    assert.equal(await source.textContent(), original)
    assert.deepEqual(errors, [])
  })
}

test('an incomplete key blocks copying while keeping the omission reversible', async t => {
  const original = 'function read() {\n  const data = `-----BEGIN PRIVATE KEY-----\nfixture\n`\n}'
  const { page, preview, source, copy, copies, errors } = await setup(t, {
    direct: true, source: original, symbol: 'read', width: 320,
  })
  const toggle = omit(preview, 2)
  await toggle.press('Space')
  assert.ok(await focused(toggle))
  assert.ok(await copy.isDisabled())
  assert.match(await preview.getByRole('alert').innerText(), /Copy blocked/)
  assert.doesNotMatch(await preview.innerText(), /fixture/)
  await copy.evaluate(button => button.click())
  assert.deepEqual(await page.evaluate(() => attempts), [])
  assert.deepEqual(await copies(), [])
  await toggle.press('Space')
  assert.equal(await source.textContent(), original)
  assert.equal(await preview.getByRole('alert').count(), 0)
  assert.deepEqual(errors, [])
})
