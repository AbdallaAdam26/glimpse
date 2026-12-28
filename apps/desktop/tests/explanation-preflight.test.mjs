import assert from 'node:assert/strict'
import test from 'node:test'
import { a, b, setup } from './pinFixture.mjs'

const source = 'function first() { return 42 }\nfunction second() { return 7 }'
const identity = relativePath => ({ id: 'project', path: '/project/' + relativePath, relativePath })

async function workspace(t, text = source) {
  const app = await setup(t, 360)
  const { page, quick, key, calls } = app
  const network = []
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType())) network.push(request.url())
  })
  await page.evaluate(({ a, b, text }) => {
    window.files = { [a]: text, [b]: text }
    window.next = { path: '/project/' + a, text }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'explanation_preflight') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (window.holdReview) await new Promise(resolve => { window.releaseReview = resolve })
      if (window.excluded) throw 'Workspace file excluded'
      return { providers: [
        { id: 'chatgpt', status: 'disabled' },
        { id: 'claude', status: 'unsupported' },
        { id: 'opencode', status: 'unsupported' },
      ] }
    }
  }, { a, b, text })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const review = panel.getByRole('button', { name: 'Review AI access' })
  const access = panel.getByRole('region', { name: 'AI access', exact: true })
  const local = panel.getByRole('group', { name: 'Local parser evidence' })
  const checks = async () => (await calls()).filter(([cmd]) => cmd === 'explanation_preflight').map(([, args]) => args)
  async function context() {
    await key('F8')
    await local.waitFor()
  }
  async function hold() {
    await page.evaluate(() => { window.holdReview = true })
    await review.press('Enter')
    await page.waitForFunction(() => !!window.releaseReview)
  }
  async function release() {
    await page.evaluate(() => {
      window.holdReview = false
      window.releaseReview()
      delete window.releaseReview
    })
  }
  t.after(() => {
    assert.deepEqual(network, [])
    assert.deepEqual(app.errors, [])
  })
  await quick(a)
  return { ...app, panel, review, access, local, checks, context, hold, release }
}

test('F8 and Preview context stay passive, explicit review passes only current workspace identity', async t => {
  const { context, page, panel, review, access, checks, calls, click } = await workspace(t)
  await context()
  await click('Preview context')
  const preview = panel.getByRole('region', { name: 'Context preview' })
  assert.equal(await preview.getByLabel('Selected source').textContent(), source.split('\n')[0])
  assert.equal(await preview.getByText('Review AI access').count(), 0)
  await click('Close preview')
  assert.deepEqual(await checks(), [])
  await review.press('Enter')
  await access.getByText('ChatGPT', { exact: true }).waitFor()
  assert.deepEqual(await access.locator('dt, dd').allTextContents(), [
    'ChatGPT', 'Disabled', 'Claude', 'Unsupported', 'OpenCode', 'Unsupported',
  ])
  assert.equal(await access.getByRole('button').count(), 0)
  assert.equal(await access.getByRole('link').count(), 0)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await checks(), [identity(a)])
  assert.deepEqual((await calls()).map(([cmd]) => cmd), [
    'open_workspace', 'workspace_files', 'open_workspace_file', 'explanation_preflight',
  ])
  assert.equal(await page.locator('.cm-content').innerText(), source)
})

test('late policy replies cannot follow a block switch or direct reopening of the same absolute path', async t => {
  const { context, panel, editor, key, review, checks, hold, release } = await workspace(t)
  await context()
  await hold()
  await editor.getByText('second', { exact: true }).click()
  await panel.getByRole('button', { name: 'Show second at line 2' }).waitFor()
  await release()
  await review.waitFor()
  assert.doesNotMatch(await panel.innerText(), /ChatGPT|Claude|OpenCode/)
  await hold()
  await key('Control+o')
  await panel.waitFor({ state: 'hidden' })
  await context()
  await release()
  assert.equal(await review.count(), 0)
  assert.doesNotMatch(await panel.innerText(), /ChatGPT|Claude|OpenCode/)
  assert.deepEqual(await checks(), [identity(a), identity(a)])
})

test('a partial workspace block retains local evidence without offering an access check', async t => {
  const { context, panel, review, checks, editor } = await workspace(t, '/** ' + 'x'.repeat(810) + ' */\n' + source)
  await editor.getByText('first', { exact: true }).click()
  await context()
  await panel.getByText(/Partial context/).waitFor()
  assert.equal(await review.count(), 0)
  assert.deepEqual(await checks(), [])
})

test('dismissal discards a pending check and denied workspace access leaves evidence usable', async t => {
  const { page, local, key, hold, release, checks, context, access, review } = await workspace(t)
  await context()
  await hold()
  await key('Escape')
  await access.waitFor({ state: 'hidden' })
  assert.ok(await review.evaluate(el => el === document.activeElement))
  await release()
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  await page.evaluate(() => { window.excluded = true })
  await review.press('Space')
  await access.getByText(/Unable to verify AI access/).waitFor()
  assert.equal(await access.locator('dt').count(), 0)
  await local.getByRole('button', { name: /^Block summary/ }).press('Enter')
  assert.deepEqual(await checks(), [identity(a), identity(a)])
})

test('switching workspace files and replacing a folder cannot carry over a policy result', async t => {
  const { page, key, quick, panel, click, context, access, review, checks, local } = await workspace(t)
  await context()
  await review.click()
  await access.getByText('ChatGPT', { exact: true }).waitFor()
  await quick(b)
  await context()
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  assert.deepEqual(await checks(), [identity(a)])
  await review.click()
  await access.getByText('ChatGPT', { exact: true }).waitFor()
  await key('Control+Shift+o')
  await page.evaluate(() => { window.root = { id: 'different', name: 'other' } })
  await click('Change folder…')
  await page.getByRole('navigation', { name: 'Folder path' }).getByText('other').waitFor()
  await key('Escape')
  await local.waitFor()
  assert.equal(await review.count(), 0)
  assert.doesNotMatch(await panel.innerText(), /ChatGPT|Claude|OpenCode/)
  assert.deepEqual(await checks(), [identity(a), identity(b)])
})

test('editing the same block invalidates a pending review and keeps unsaved source out of IPC', async t => {
  const { page, editor, key, context, hold, release, local, status, review, access, checks, click } = await workspace(t)
  await context()
  await hold()
  await editor.getByText('42', { exact: true }).dblclick()
  await page.keyboard.insertText('71')
  await status('Unsaved')
  await local.getByText('Returns 71.', { exact: true }).waitFor()
  await release()
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  await review.press('Enter')
  await access.getByText('ChatGPT', { exact: true }).waitFor()
  assert.deepEqual(await checks(), [identity(a), identity(a)])
  await key('Escape')
  await click('Undo')
  await status('Saved')
  assert.equal(await editor.innerText(), source)
})
