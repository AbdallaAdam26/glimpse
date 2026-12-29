import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, sample } from './sampleFixture.mjs'

async function checkClipboardInput(editor) {
  const received = await editor.evaluate(node => {
    const seen = []
    function dispatch(event) {
      node.addEventListener(event.type, input => {
        if (!input.defaultPrevented) seen.push(input.key ?? input.type)
        input.preventDefault()
        input.stopImmediatePropagation()
      }, { capture: true, once: true })
      node.dispatchEvent(event)
    }
    const options = { bubbles: true, cancelable: true }
    for (const key of ['c', 'x', 'v']) {
      dispatch(new KeyboardEvent('keydown', { ...options, key, metaKey: true }))
      dispatch(new KeyboardEvent('keydown', { ...options, key, ctrlKey: true }))
    }
    for (const type of ['copy', 'cut', 'paste']) dispatch(new ClipboardEvent(type, options))
    return seen
  })
  assert.deepEqual(received, ['c', 'c', 'x', 'x', 'v', 'v', 'copy', 'cut', 'paste'])
}

async function changeBoundary(editor, key) {
  await editor.locator('.cm-line').filter({ hasText: 'return expiry > now' }).click()
  await key('End')
  for (let i = 0; i < 4; i++) await key('ArrowLeft')
  await key('=')
}

async function edit(t, width) {
  const app = await sample(t, width)
  const { page, key, editor, active, summaries } = app
  await page.getByRole('button', { name: 'Edit copy' }).press('Enter')
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'true')
  await changeBoundary(editor, key)
  await page.getByText('Temporary · Unsaved', { exact: true }).waitFor()
  assert.equal(await active.textContent(), '  return expiry >= now')
  await summaries.filter({ hasText: 'expiry >= now.' }).waitFor()
  return app
}

test('editable sample updates the live explanation, baseline and Flow, with Back and undo', async t => {
  const { page, key, click, active, summaries, panel, editor, requests, errors } = await edit(t, 1050)
  await key('F8')
  const summary = panel.getByRole('button', { name: /^Block summary · .*expiry >= now\./ })
  await summary.waitFor()
  await click('Changes from original')
  const comparison = panel.getByRole('region', { name: 'Changes from original' })
  await comparison.getByRole('list', { name: 'Removed · Original' }).getByText('return expiry > now').waitFor()
  await comparison.getByRole('button', { name: 'Added return expiry >= now, current line 12' }).waitFor()
  assert.match(await comparison.innerText(), /Original · L8\s+Returns true only if .*expiry > now\./)
  assert.doesNotMatch(await comparison.innerText(), /saved/i)
  await comparison.getByRole('button', { name: /^Current summary · .*expiry >= now\./ }).press('Enter')
  assert.match(await active.innerText(), /typeof session/)
  await key('Alt+ArrowLeft')
  await active.filter({ hasText: 'return expiry >= now' }).waitFor()
  assert.ok(await focused(editor))
  await click('Diagram')
  await click('Flow')
  await panel.getByRole('button', { name: 'return expiry >= now, line 12' }).waitFor()
  await editor.focus()
  await key('ControlOrMeta+z')
  await page.getByText('Temporary copy', { exact: true }).waitFor()
  await click('Flow')
  await panel.getByRole('button', { name: 'return expiry > now, line 12' }).waitFor()
  await summaries.filter({ hasText: 'expiry > now.' }).waitFor()
  await click('Evidence')
  await panel.getByRole('button', { name: /^Block summary · .*expiry > now\./ }).waitFor()
  assert.equal(await panel.getByText('Changes from original').count(), 0)
  await click('Close sample')
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('320px sample protects temporary changes on escape, window close, reset and exit', async t => {
  const { page, key, click, active, editor, launch, requests, errors } = await edit(t, 320)
  assert.ok(await page.locator('.sample-bar').evaluate(n => n.clientHeight < 56 && document.body.scrollWidth <= innerWidth))
  for (const shortcut of ['Control+s', 'Meta+s', 'Control+o', 'Meta+o', 'Control+n', 'Control+p']) await key(shortcut)
  await checkClipboardInput(editor)
  assert.equal(await active.textContent(), '  return expiry >= now')
  await key('F8')
  await click('Preview context')
  await page.getByLabel('Copy limit').selectOption('8')
  const preview = await page.getByLabel('Selected source').textContent()
  assert.match(preview, /return expiry >= now/)
  assert.deepEqual(await page.evaluate(() => window.copies), [])
  await click('Copy selected context')
  assert.deepEqual(await page.evaluate(() => window.copies), [preview])
  await key('Escape')
  await key('Escape')
  const dialog = page.getByRole('dialog', { name: /Discard unsaved changes to the temporary sample/ })
  await key('Escape')
  await dialog.waitFor()
  assert.ok(await focused(dialog.getByRole('button', { name: 'Cancel' })))
  await key('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await page.evaluate(() => { void window.closeRequest({ event: 'tauri://close-requested' }) })
  await dialog.waitFor()
  await click('Cancel')
  await click('Reset')
  await click('Cancel')
  assert.match(await active.innerText(), /expiry >= now/)
  await click('Reset')
  await dialog.getByRole('button', { name: 'Discard and reset' }).press('Enter')
  await page.getByText('Sample · Read-only').waitFor()
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  await click('Edit copy')
  await key('ControlOrMeta+z')
  assert.match(await editor.innerText(), /return expiry > now/)
  await key('x')
  await click('Close sample')
  await dialog.getByRole('button', { name: 'Discard and close' }).press('Enter')
  await launch.waitFor()
  assert.deepEqual(await page.evaluate(() => window.copies), [preview])
  assert.ok(await focused(launch))
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('editing with Context open refreshes the current block and drops an obsolete comparison', async t => {
  const { page, panel, key, click, editor, requests, errors } = await sample(t, 768)
  await key('F8')
  const original = panel.getByRole('button', { name: /^Block summary · .*expiry > now\./ })
  await original.waitFor()
  await click('Edit copy')
  assert.ok(await focused(editor))
  await changeBoundary(editor, key)
  await panel.getByRole('button', { name: /^Block summary · .*expiry >= now\./ }).waitFor()
  await click('Changes from original')
  const comparison = panel.getByRole('region', { name: 'Changes from original' })
  await comparison.getByRole('button', { name: /^Current summary · .*expiry >= now\./ }).waitFor()
  await editor.focus()
  await key('Backspace')
  await original.waitFor()
  await comparison.waitFor({ state: 'detached' })
  await page.getByText('Temporary copy', { exact: true }).waitFor()
  await key('Escape')
  await key('Escape')
  await page.getByRole('button', { name: 'Explore sample' }).waitFor()
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})
