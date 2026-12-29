import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const original = 'const red = "red"\r\nconst next = red + red'
const changed = original.replaceAll('red', 'blue')
const contents = editor => editor.locator('.cm-line').allTextContents().then(lines => lines.join('\n'))
const focused = locator => locator.evaluate(node => node === document.activeElement)

async function setup(t, width) {
  const app = await launch(t, original, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls } = app
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
  const review = page.getByRole('region', { name: 'Review replacements' })
  const trigger = page.getByRole('button', { name: 'replace all', exact: true })
  const cancel = review.getByRole('button', { name: 'Cancel' })
  const apply = review.getByRole('button', { name: 'Apply all' })
  const saves = async () => (await calls()).filter(([cmd]) => cmd === 'save_file')
  async function preview() {
    await key('ControlOrMeta+f')
    await page.getByRole('textbox', { name: 'Find', exact: true }).fill('red')
    if (width <= 540) await page.getByRole('button', { name: 'Replace', exact: true }).click()
    await page.getByRole('textbox', { name: 'Replace', exact: true }).fill('blue')
    await key(tab)
    await key(tab)
    assert.ok(await focused(trigger))
    await key('Enter')
    await review.waitFor()
    assert.ok(await focused(cancel))
  }
  return { ...app, tab, review, trigger, apply, preview, saves }
}

test('narrow Replace All review cancels cleanly, then keyboard approval enables discard protection and one-step undo', async t => {
  const { page, editor, review, trigger, apply, preview, key, tab, status, saves, errors } = await setup(t, 360)
  await preview()
  await status('Saved')
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.ok(await page.locator('.cm-scroller').evaluate(el => el.clientHeight >= parseFloat(getComputedStyle(el).lineHeight)))
  await key('Escape')
  await review.waitFor({ state: 'hidden' })
  assert.ok(await focused(trigger))
  await key('ControlOrMeta+s')
  await status('Saved')
  assert.equal(await contents(editor), original.replaceAll('\r\n', '\n'))
  await key('Space')
  await key(tab)
  assert.ok(await focused(apply))
  await key('Enter')
  await status('Unsaved')
  await key('ControlOrMeta+o')
  await page.getByText(/Discard unsaved changes/).waitFor()
  await key('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(await contents(editor), changed.replaceAll('\r\n', '\n'))
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await contents(editor), original.replaceAll('\r\n', '\n'))
  assert.deepEqual(await saves(), [])
  assert.deepEqual(errors, [])
})

test('Save during review writes only prior edits and an in-flight save cannot mark newly applied replacements saved', async t => {
  const { page, path, key, preview, apply, status, click, saves, errors } = await setup(t, 960)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await preview()
  assert.deepEqual(await saves(), [])
  await page.evaluate(() => { window.delay = true })
  await key('ControlOrMeta+s')
  await status('Saving…')
  await page.waitForFunction(() => !!window.finish)
  const before = 'export ' + original
  const after = 'export ' + changed
  const first = ['save_file', { path, original, text: before }]
  assert.deepEqual(await saves(), [first])
  await apply.click()
  await page.evaluate(() => { window.delay = false; window.finish() })
  await status('Unsaved')
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await status('Unsaved')
  assert.deepEqual(await saves(), [first])
  await key('ControlOrMeta+s')
  await status('Saved')
  assert.deepEqual(await saves(), [first, ['save_file', { path, original: before, text: after }]])
  assert.deepEqual(errors, [])
})

test('opening a different file while review is pending discards the proposal without a source write', async t => {
  const { page, key, preview, review, editor, status, calls, errors } = await setup(t, 720)
  await preview()
  await page.evaluate(() => { window.next = { path: '/tmp/second.ts', text: 'const red = 2' } })
  await key('ControlOrMeta+o')
  await page.getByLabel('/tmp/second.ts', { exact: true }).waitFor()
  await review.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await key('ControlOrMeta+s')
  await status('Saved')
  assert.equal(await contents(editor), 'const red = 2')
  assert.deepEqual(await calls(), [['open_file', {}], ['open_file', {}]])
  assert.deepEqual(errors, [])
})
