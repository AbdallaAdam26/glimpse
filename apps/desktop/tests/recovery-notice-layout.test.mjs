import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { setup as diskSetup } from './diskStatusFixture.mjs'

const path = '/project/' + 'packages/checkout/client/'.repeat(18) + 'receipt.ts'
const denied = 'Permission denied (os error 13)'
const conflict = 'File changed on disk. Compare the versions before saving.'

async function failedSave(t, mode, file = path, reason = denied) {
  const app = await start(t, 'const total = 10', 320, { defaultLevel: 4, fontSize: 14 }, { mode, dark: {}, light: {} })
  const { page, editor, key, status } = app
  await page.evaluate(({ file, reason }) => {
    window.next.path = file
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'save_file') throw reason
      if (cmd === 'save_copy') return new Promise(resolve => { window.finishCopy = resolve })
      return invoke(cmd, args)
    }
  }, { file, reason })
  await page.getByRole('button', { name: /Open file/ }).click()
  await editor.waitFor()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('Control+s')
  const notice = page.locator('.recovery')
  await notice.getByRole('alert').waitFor()
  return { ...app, notice, summary: notice.locator('summary') }
}

async function fits(notice) {
  assert.ok(await notice.evaluate(node => {
    const actions = [...node.querySelectorAll('button')].map(button => button.getBoundingClientRect())
    return document.body.scrollWidth <= innerWidth && node.scrollWidth <= node.clientWidth &&
      actions.every(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height >= 24)
  }))
}

for (const mode of ['dark', 'light']) {
  test(mode + ' save failure keeps the cause and actions visible while the path expands and scrolls', async t => {
    const { page, editor, notice, key, summary, errors } = await failedSave(t, mode)
    const alert = notice.getByRole('alert')
    assert.ok(await editor.evaluate(el => el === document.activeElement))
    assert.match(await alert.innerText(), /Couldn’t save.*Permission denied/)
    assert.doesNotMatch(await notice.innerText(), /packages/)
    assert.equal(await summary.innerText(), 'receipt.ts')
    const detail = notice.getByRole('region', { name: 'Full path' })
    const compare = notice.getByRole('button', { name: 'Compare with Disk' })
    for (const width of [1120, 768, 320]) {
      await page.setViewportSize({ width, height: 540 })
      await fits(notice)
      assert.ok((await notice.boundingBox()).height <= (width === 320 ? 100 : 76))
      assert.equal((await compare.boundingBox()).y, (await notice.getByText('Dismiss').boundingBox()).y)
    }
    await summary.press('Enter')
    assert.equal(await detail.textContent(), path)
    await key('Tab')
    assert.ok(await detail.evaluate(el => el === document.activeElement))
    await key('End')
    await page.waitForFunction(() => document.querySelector('.recovery-path').scrollTop > 0)
    await fits(notice)
    await key('Escape')
    assert.ok(await detail.isHidden())
    assert.ok(await summary.evaluate(el => el === document.activeElement))
    await key('Tab')
    assert.ok(await compare.evaluate(el => el === document.activeElement && el.matches(':focus-visible')))
    await notice.evaluate(el => { el.style.fontSize = '18px' })
    await summary.click()
    await detail.waitFor()
    await fits(notice)
    await page.setViewportSize({ width: 1120, height: 540 })
    await fits(notice)
    assert.equal(await detail.textContent(), path)
    await notice.getByText('Dismiss').click()
    assert.ok(await notice.isHidden())
    assert.ok(await page.locator('.file-mark[data-dirty]').isVisible())
    assert.match(await editor.innerText(), /export const total/)
    assert.deepEqual(errors, [])
  })
}

test('conflict and pending copy keep the original dirty and suppress disabled feedback', async t => {
  const file = 'C:\\Project. One\\' + 'a'.repeat(170) + '.ts'
  const { page, notice, summary, status, errors } = await failedSave(t, 'dark', file, conflict)
  assert.ok((await notice.getByRole('alert').innerText()).includes(conflict))
  await summary.click()
  assert.equal(await notice.getByRole('region').textContent(), file)
  await summary.click()
  await fits(notice)
  const compare = notice.getByText('Compare with Disk')
  const background = () => compare.evaluate(el => getComputedStyle(el).backgroundColor)
  const idle = await background()
  await compare.hover()
  assert.notEqual(await background(), idle)
  await notice.getByText('Save a Copy').click()
  await notice.getByText('Saving a copy…').waitFor()
  assert.ok(await compare.isDisabled())
  await compare.hover()
  assert.equal(await background(), idle)
  await compare.press('Enter')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.evaluate(() => window.finishCopy(true))
  await notice.getByText(/Still editing the original/).waitFor()
  await status('Unsaved')
  assert.ok(await page.locator('.file-mark[data-dirty]').isVisible())
  assert.deepEqual(errors, [])
})

test('inaccessible and changed disk states retain retry, comparison and local edits', async t => {
  const { page, focus, notice, editor, errors } = await diskSetup(t, { width: 320 })
  await page.keyboard.insertText('export ')
  for (const result of ['missing', 'reject', 'modified']) {
    await focus(result)
    await notice.getByText({ missing: /missing from disk/, reject: /Couldn’t check/, modified: /changed on disk/ }[result]).waitFor()
    await fits(notice)
    assert.ok(await notice.getByText(result === 'modified' ? 'Compare with Disk' : 'Check again').isVisible())
    assert.ok(await notice.getByText('Save a Copy').isVisible())
    assert.ok(await page.locator('.file-mark[data-dirty]').isVisible())
    assert.ok(await editor.evaluate(el => el === document.activeElement))
  }
  assert.deepEqual(errors, [])
})

test('save errors keep punctuated paths separate from multi-sentence reasons', async t => {
  const name = 'receipt. final.ts'
  const file = '/project/Release. Candidate/' + 'checkout/'.repeat(30) + name
  const reason = 'Write failed. The volume is full. Free some space and try again.'
  const { page, notice, summary, key, errors } = await failedSave(t, 'light', file, reason)
  assert.equal(await notice.getByRole('alert').textContent(), 'Couldn’t save · ' + reason)
  assert.equal(await summary.innerText(), name)
  assert.doesNotMatch(await notice.innerText(), /Release|checkout/)
  await fits(notice)
  await summary.press('Space')
  const detail = notice.getByRole('region', { name: 'Full path' })
  assert.equal(await detail.textContent(), file)
  await fits(notice)
  await key('Escape')
  assert.ok(await detail.isHidden())
  assert.ok(await page.locator('.file-mark[data-dirty]').isVisible())
  assert.deepEqual(errors, [])
})
