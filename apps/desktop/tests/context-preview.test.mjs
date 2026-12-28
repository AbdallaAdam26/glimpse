import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const header = "import { publish } from './feed'"
const comment = '/** Announce changes. */'
const main = 'function announce() {\r\n  const title = "<b>🌙</b>"\r  publish(format(title))\n}'
const helper = 'function format(value) {\r  return value.trim()\r\n}'
const source = [header, 'const ignored = "🌍"', comment, main, helper].join('\r\n')

async function setup(t, text = source, width = 1040) {
  const app = await start(t, text, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, editor } = app
  await page.evaluate(() => {
    window.copies = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async writeText(text) {
        if (window.denied) throw new Error('Denied')
        window.copies.push(text)
        if (window.delayCopy) await new Promise(resolve => { window.finishCopy = resolve })
      },
    } })
  })
  await key('Control+o')
  await editor.waitFor()
  const panel = page.getByRole('complementary', { name: 'Context' })
  const preview = panel.getByRole('region', { name: 'Context preview' })
  const trigger = panel.getByRole('button', { name: 'Preview context' })
  const copy = preview.getByRole('button', { name: 'Copy selected context' })
  const copies = () => page.evaluate(() => window.copies)
  const content = preview.locator('pre')
  return { ...app, panel, preview, trigger, copy, copies, content }
}

test('folded source stays complete, mixed endings and UTF-8 counts match exactly, only chosen ranges copy', async t => {
  const { page, key, click, editor, preview, content, trigger, copy, copies, calls, errors } = await setup(t)
  await editor.getByText('announce', { exact: true }).click()
  await click('Summary')
  await key('Escape')
  assert.doesNotMatch(await editor.innerText(), /publish\(format/)
  await key('F8')
  await trigger.focus()
  await key('Enter')
  await content.waitFor()
  assert.equal(await content.textContent(), main)
  assert.equal(await content.locator('b').count(), 0)
  await preview.getByText(/example.ts · Revision 0/).waitFor()
  await preview.getByText(Buffer.byteLength(main) + ' UTF-8 bytes · 3 optional ranges omitted').waitFor()
  assert.equal(await preview.getByRole('checkbox', { checked: true }).count(), 0)
  await key('Tab')
  assert.ok(await content.evaluate(el => el === document.activeElement))
  await key('Tab')
  await key('Space')
  assert.ok(await preview.getByRole('checkbox', { name: /Referenced import/ }).isChecked())
  await preview.getByRole('checkbox', { name: /Local definition/ }).check()
  const selected = [header, main, helper].join('\n\n')
  assert.equal(await content.textContent(), selected)
  assert.match(await content.innerText(), /function format\(value\) \{\r?\n  return value.trim\(\)/)
  await preview.getByText(Buffer.byteLength(selected) + ' UTF-8 bytes · 1 optional range omitted').waitFor()
  assert.deepEqual(await copies(), [])
  await copy.focus()
  await key('Enter')
  await preview.getByText(/Selected source copied/).waitFor()
  assert.deepEqual(await copies(), [selected])
  await preview.getByRole('checkbox', { name: /Attached documentation/ }).check()
  await preview.getByRole('checkbox', { name: /Referenced import/ }).uncheck()
  await copy.click()
  assert.deepEqual(await copies(), [selected, [comment, main, helper].join('\n\n')])
  await key('Escape')
  assert.ok(await trigger.evaluate(el => document.activeElement === el))
  assert.doesNotMatch(await editor.innerText(), /publish\(format/)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('edits, navigation and switching blocks invalidate selection and late clipboard feedback', async t => {
  const { page, panel, preview, click, editor, trigger, content, copy, copies, status, errors } = await setup(t)
  await editor.getByText('announce', { exact: true }).click()
  await click('Context')
  await trigger.click()
  await preview.getByRole('checkbox', { name: /Local definition/ }).check()
  await panel.getByRole('button', { name: /call publish, line/ }).click()
  await preview.waitFor({ state: 'hidden' })
  await trigger.click()
  assert.equal(await content.textContent(), main)
  await page.evaluate(() => { window.delayCopy = true })
  await copy.click()
  assert.ok(await copy.isDisabled())
  await editor.getByText('announce', { exact: true }).click()
  await page.keyboard.press('Home')
  await page.keyboard.type('export ')
  await status('Unsaved')
  await preview.waitFor({ state: 'hidden' })
  await trigger.click()
  assert.equal(await content.textContent(), 'export ' + main)
  assert.doesNotMatch(await preview.innerText(), /Revision 0/)
  await page.evaluate(() => window.finishCopy())
  assert.doesNotMatch(await preview.innerText(), /Selected source copied/)
  await panel.getByRole('button', { name: /Go to definition of format/ }).click()
  await preview.waitFor({ state: 'hidden' })
  await trigger.click()
  assert.equal(await content.textContent(), helper)
  await click('Back')
  await preview.waitFor({ state: 'hidden' })
  await trigger.click()
  await editor.getByText('trim', { exact: true }).click()
  await preview.waitFor({ state: 'hidden' })
  assert.deepEqual(await copies(), [main])
  assert.deepEqual(errors, [])
})

test('narrow preview discloses omitted support and copies the entire long folded block', async t => {
  const extra = 'x'.repeat(33000)
  const full = 'function read() {\n  return helper("' + 'é'.repeat(1500) + '")\n}'
  const { panel, preview, editor, key, click, trigger, content, copies, copy, errors } =
    await setup(t, full + '\nfunction helper() { return "' + extra + '" }', 360)
  await click('Summary')
  await key('Escape')
  await key('F8')
  await trigger.click()
  await preview.getByText(/Partial range list/).waitFor()
  assert.equal(await preview.getByRole('checkbox').count(), 0)
  assert.equal(await content.textContent(), full)
  assert.ok(await panel.locator('section').evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.ok((await panel.boundingBox()).height < (await editor.locator('..').boundingBox()).height)
  assert.deepEqual(await copies(), [])
  await copy.click()
  assert.deepEqual(await copies(), [full])
  assert.deepEqual(errors, [])
})

test('clipboard errors are visible and no fallback writes or file requests are attempted', async t => {
  const code = 'function read() { return 1 }'
  const { page, key, trigger, copy, copies, calls, preview, errors } = await setup(t, code)
  await key('F8')
  await trigger.click()
  await page.evaluate(() => { window.denied = true })
  await copy.click()
  await preview.getByText(/Clipboard write failed/).waitFor()
  await page.evaluate(() => { delete navigator.clipboard.writeText })
  await copy.click()
  await preview.getByText(/Clipboard unavailable/).waitFor()
  assert.deepEqual(await copies(), [])
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('unavailable, overlapping, out-of-bounds and mismatched ranges fail closed', async t => {
  const { page, copies } = await setup(t)
  const results = await page.evaluate(async () => {
    const { manifest } = await import('/src/context/preview/manifest.ts')
    const code = 'function one() { return "🌙" }'
    const block = { line: 1, endLine: 1, signature: 'function one()' }
    const range = { kind: 'block', from: 0, to: code.length, line: 1, endLine: 1 }
    const bad = [
      undefined, [], [range, range], [{ ...range, from: 1 }], [{ ...range, to: code.length + 1 }],
      [{ ...range, to: code.indexOf('🌙') + 1 }], [{ ...range, endLine: 2 }],
      [range, { ...range, from: 2, kind: 'definition' }],
    ]
    return bad.map(sourceRanges => manifest(code, { ...block, sourceRanges }))
  })
  assert.ok(results.every(result => result === null))
  assert.deepEqual(await copies(), [])
})

test('unsupported syntax withholds Copy and undo restores only the current same-line declaration', async t => {
  const chosen = 'function run(){ return 42 }'
  const { editor, page, panel, preview, trigger, copy, copies, content, click, key, errors } =
    await setup(t, chosen + 'function privateNeighbor(){}')
  await key('F8')
  await trigger.click()
  assert.equal(await content.textContent(), chosen)
  await editor.getByText('return', { exact: true }).first().click()
  await key('Home')
  await page.keyboard.insertText('let = ; ')
  await preview.waitFor({ state: 'hidden' })
  await editor.getByText('run', { exact: true }).click()
  await trigger.click()
  await preview.getByRole('alert').waitFor()
  assert.equal(await copy.count(), 0)
  await click('Undo')
  await panel.getByRole('button', { name: /Show run/ }).waitFor()
  await trigger.click()
  assert.equal(await content.textContent(), chosen)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})
