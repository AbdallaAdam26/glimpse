import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const reason = 'Choose a UTF-8 text file or convert a copy to UTF-8.'

async function setup(t, width, mode) {
  const app = await start(t, 'const value = 42', width, undefined, { mode, dark: {}, light: {} })
  await app.page.evaluate(reason => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    let reject = true
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'open_file' && reject) {
        reject = false
        throw reason
      }
      return invoke(cmd, args)
    }
  }, reason)
  return app
}

for (const [width, mode] of [[320, 'dark'], [360, 'light'], [720, 'dark']]) {
  test('Open failure supports dismissal and keyboard retry at ' + width, async t => {
    const { page, key, editor, errors } = await setup(t, width, mode)
    await page.setViewportSize({ width, height: width === 320 ? 360 : 420 })
    await key('Control+o')
    const alert = page.getByRole('alert')
    await alert.waitFor()
    assert.ok((await alert.textContent()).includes(reason))
    assert.ok(await alert.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight))
    assert.ok(await page.locator('.start').evaluate(el => el.scrollHeight <= el.clientHeight))
    const dismiss = alert.getByRole('button', { name: 'Dismiss' })
    assert.ok(await dismiss.evaluate(el => el === document.activeElement))
    await key('Enter')
    await alert.waitFor({ state: 'hidden' })
    assert.ok(await page.locator('.open-file').evaluate(el => el === document.activeElement))
    await key('Enter')
    await editor.waitFor()
    assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['const value = 42'])
    assert.deepEqual(errors, [])
  })
}

test('Entering the sample retires a previous file error', async t => {
  const { page, click, key } = await setup(t, 720, 'dark')
  await key('Control+o')
  await page.getByRole('alert').waitFor()
  await click('Explore sample')
  await page.locator('.start').waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('alert').count(), 0)
})

test('A failed replacement leaves the document intact and Dismiss returns to it', async t => {
  const { page, key, editor, click } = await start(t, 'const value = 42', 720)
  await key('Control+o')
  await editor.waitFor()
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'open_file') throw 'Check that you have permission to read this file.'
      return invoke(cmd, args)
    }
  })
  await key('Control+o')
  await page.getByText(/Check that you have permission/).waitFor()
  await click('Dismiss')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['const value = 42'])
})

test('Canceling the welcome picker returns to Open file without leaving an old error', async t => {
  const { page, key } = await setup(t, 720, 'dark')
  await key('Control+o')
  await page.getByRole('alert').waitFor()
  await page.evaluate(() => { window.next = null })
  await key('Control+o')
  await page.waitForFunction(() => window.calls.some(([cmd]) => cmd === 'open_file'))
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.ok(await page.locator('.open-file').evaluate(el => el === document.activeElement))
})

test('Canceling an editor retry clears the previous picker warning and preserves the document', async t => {
  const { page, key, editor } = await start(t, 'const value = 42', 720)
  await key('Control+o')
  await editor.waitFor()
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    let failed = false
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'open_file') return invoke(cmd, args)
      if (failed) return null
      failed = true
      throw 'Check that you have permission to read this file.'
    }
  })
  await key('Control+o')
  await page.getByRole('alert').waitFor()
  await key('Control+o')
  assert.equal(await page.getByRole('alert').count(), 0)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['const value = 42'])
})
