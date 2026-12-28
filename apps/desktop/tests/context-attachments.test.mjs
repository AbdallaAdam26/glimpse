import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const block = 'function read() { return helper() }'
const helper = 'function helper() { return 7 }'
const target = 'docs/example.txt'
const excerpt = 'α\r\n<b>🌙</b>\rthree'
const disk = 'private\n' + excerpt + '\nlast\n'
const request = { id: 'root', path: '/project/app.ts', relativePath: target }
const focused = locator => locator.evaluate(node => node === document.activeElement)

async function setup(t, { width = 960, python = false, direct = false } = {}) {
  const file = python ? 'app.py' : 'app.ts'
  const text = python ? 'def read():\n    return helper()' : block + '\n' + helper
  const app = await start(t, text, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, editor, click, calls } = app
  await page.evaluate(({ disk, file, target }) => {
    window.root = { id: 'root', name: 'project' }
    window.next.path = '/project/' + file
    window.disk = disk
    window.copies = []
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) { window.copies.push(text) },
    } })
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace') && cmd !== 'read_context_attachment') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'workspace_files') return { files: [file, 'other.md', target], truncated: true }
      if (cmd === 'open_workspace_file') return window.next
      if (cmd === 'read_context_attachment') {
        if (window.delayRead) await new Promise(resolve => { window.resume = resolve })
        if (window.excluded) throw 'Excluded'
        return { relativePath: args.relativePath, text: window.disk }
      }
      throw Error(cmd)
    }
  }, { disk, file, target })
  if (direct) await key('Control+o')
  else {
    await key('Control+p')
    await page.getByRole('option', { name: file }).click()
  }
  await editor.waitFor()
  await key('F8')
  await click('Preview context')
  const preview = page.getByRole('region', { name: 'Context preview' })
  const source = preview.getByLabel('Selected source')
  const attach = preview.getByRole('button', { name: /Attach workspace excerpt/ })
  const copy = preview.getByRole('button', { name: 'Copy selected context' })
  const picker = page.getByRole('dialog', { name: 'Attach workspace excerpt' })
  const first = preview.getByLabel('First line')
  const last = preview.getByLabel('Last line')
  const copies = () => page.evaluate(() => window.copies)
  const reads = async () => (await calls()).filter(([cmd]) => cmd === 'read_context_attachment')
  async function choose() {
    await attach.focus()
    await key('Enter')
    await picker.getByRole('combobox').fill('example')
    await picker.getByRole('option', { name: target }).waitFor()
    await key('Enter')
  }
  async function include() {
    await choose()
    await first.fill('2')
    await last.fill('4')
    await click('Include excerpt')
  }
  return { ...app, preview, source, attach, copy, picker, first, last, copies, reads, choose, include }
}

test('keyboard selection includes only confirmed whole lines, counts exact bytes and removes cleanly', async t => {
  const { page, key, click, calls, copies, reads, preview, source, attach, copy, picker, first, last, choose, errors } =
    await setup(t, { width: 360 })
  assert.deepEqual(await reads(), [])
  await attach.click()
  await picker.getByText(/Partial results/).waitFor()
  assert.equal(await picker.getByRole('option', { name: 'app.ts' }).count(), 0)
  await key('Escape')
  assert.ok(await focused(attach))
  assert.deepEqual(await reads(), [])
  await choose()
  await first.waitFor()
  assert.ok(await focused(first))
  assert.equal((await calls()).filter(([cmd]) => cmd === 'workspace_files').length, 3)
  assert.deepEqual(await reads(), [['read_context_attachment', request]])
  assert.equal(await source.textContent(), block)
  await page.keyboard.type('2')
  await key('Tab')
  assert.ok(await focused(last))
  await page.keyboard.type('6')
  await preview.getByRole('alert').waitFor()
  assert.ok(await preview.getByRole('button', { name: 'Include excerpt' }).isDisabled())
  await last.fill('4')
  assert.equal(await preview.getByLabel('Excerpt preview').textContent(), excerpt)
  assert.equal(await source.textContent(), block)
  await key('Enter')
  await preview.getByText(target, { exact: true }).waitFor()
  await preview.getByText('L2–4 · ' + Buffer.byteLength(excerpt) + ' bytes').waitFor()
  const combined = block + '\n\n' + excerpt
  assert.equal(await source.textContent(), combined)
  assert.equal(await source.locator('b').count(), 0)
  await preview.getByText(Buffer.byteLength(combined) + ' UTF-8 bytes · 1 optional range omitted').waitFor()
  await preview.getByRole('checkbox', { name: /Local definition/ }).check()
  const full = [block, helper, excerpt].join('\n\n')
  assert.equal(await source.textContent(), full)
  assert.deepEqual(await copies(), [])
  assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await copy.focus()
  await key('Space')
  await preview.getByText('Selected source copied.').waitFor()
  assert.deepEqual(await copies(), [full])
  assert.deepEqual(await reads(), Array(2).fill(['read_context_attachment', request]))
  await click('Remove excerpt')
  assert.ok(await focused(attach))
  await copy.click()
  assert.deepEqual(await copies(), [full, block + '\n\n' + helper])
  assert.equal((await reads()).length, 2)
  assert.deepEqual(errors, [])
})

test('changed text outside the excerpt and revoked access both block clipboard writes', async t => {
  const { page, include, preview, copy, copies, source, reads, errors } = await setup(t, { python: true })
  await include()
  const before = await source.textContent()
  await page.evaluate(() => { window.disk += 'new line' })
  await copy.click()
  await preview.getByText(/Nothing copied/).waitFor()
  await page.evaluate(() => { window.excluded = true })
  await copy.click()
  await preview.getByText(/Nothing copied/).waitFor()
  assert.equal((await reads()).length, 3)
  assert.deepEqual(await copies(), [])
  assert.equal(await source.textContent(), before)
  assert.deepEqual(errors, [])
})

test('pending rechecks cannot copy after excerpt removal or source edits', async t => {
  const { page, editor, status, click, copy, copies, preview, source, include, errors } = await setup(t)
  for (const remove of [true, false]) {
    await include()
    await page.evaluate(() => { window.delayRead = true })
    await copy.click()
    await page.waitForFunction(() => !!window.resume)
    assert.ok(await copy.isDisabled())
    if (remove) await click('Remove excerpt')
    else {
      await editor.focus()
      await page.keyboard.insertText('export ')
      await status('Unsaved')
      await preview.waitFor({ state: 'hidden' })
      await click('Preview context')
    }
    await page.evaluate(() => { window.delayRead = false; window.resume(); delete window.resume })
    assert.equal(await source.textContent(), (remove ? '' : 'export ') + block)
    assert.deepEqual(await copies(), [])
  }
  assert.deepEqual(errors, [])
})

test('read cancellation, block navigation and folder changes clear attachment state', async t => {
  const { page, key, click, choose, include, attach, preview, source, copies, errors } = await setup(t)
  await page.evaluate(() => { window.delayRead = true })
  await choose()
  await page.waitForFunction(() => !!window.resume)
  await key('Escape')
  await page.evaluate(() => { window.delayRead = false; window.resume(); window.excluded = true })
  assert.ok(await focused(attach))
  await choose()
  await preview.getByRole('alert').waitFor()
  await click('Cancel')
  await page.evaluate(() => { window.excluded = false })
  await include()
  await click('Go to definition of helper at line 2')
  await click('Preview context')
  assert.equal(await source.textContent(), helper)
  await include()
  await page.evaluate(() => { window.root = { id: 'replacement', name: 'other' } })
  await key('Control+Shift+o')
  await click('Change folder…')
  await key('Escape')
  await preview.waitFor({ state: 'hidden' })
  await click('Preview context')
  assert.equal(await attach.count(), 0)
  assert.equal(await source.textContent(), helper)
  assert.deepEqual(await copies(), [])
  assert.deepEqual(errors, [])
})

test('direct opens do not offer workspace attachments or enumerate files', async t => {
  const { attach, calls, errors } = await setup(t, { direct: true })
  assert.equal(await attach.count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
