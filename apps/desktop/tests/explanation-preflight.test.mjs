import assert from 'node:assert/strict'
import test from 'node:test'
import { a, b, setup } from './pinFixture.mjs'

const source = 'function first() { return 42 }\nfunction second() { return 7 }'
const identity = relativePath => ({ id: 'project', path: '/project/' + relativePath, relativePath })

async function workspace(t, text = source) {
  const app = await setup(t, 360)
  const { page, quick, key, calls } = app
  const network = []
  const origin = new URL(page.url()).origin
  await page.route('**/*', route => {
    const request = route.request()
    if (new URL(request.url()).origin === origin && !['fetch', 'xhr'].includes(request.resourceType())) return route.continue()
    network.push(request.url())
    return route.abort()
  })
  await page.evaluate(({ a, b, text }) => {
    window.clipboardWrites = 0
    const record = async () => { window.clipboardWrites++ }
    Object.defineProperty(navigator, 'clipboard', { value: { write: record, writeText: record } })
    window.files = { [a]: text, [b]: text }
    window.next = { path: '/project/' + a, text }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      window.reviewCommands?.push(cmd)
      if (cmd !== 'explanation_preflight') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (window.holdReview) await new Promise(resolve => { window.releaseReview = resolve })
      if (window.excluded) throw 'Workspace file excluded'
      return { providers: [
        { id: 'chatgpt', status: 'disabled' },
        { id: 'claude', status: 'unsupported' },
        { id: 'opencode', status: 'unsupported' },
        { id: 'opencode-go', status: 'disabled' },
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
  await page.evaluate(() => { window.reviewCommands = [] })
  await review.press('Enter')
  await access.getByText('OpenCode Go', { exact: true }).waitFor()
  assert.deepEqual(await access.locator('dt, dd').allTextContents(), [
    'ChatGPT', 'Disabled', 'Claude', 'Unsupported', 'OpenCode ACP', 'Unsupported', 'OpenCode Go', 'Disabled',
  ])
  assert.equal(await access.locator('dl :is(a, button, input, select, textarea, [tabindex], [role="button"])').count(), 0)
  assert.deepEqual(await access.getByRole('button').allTextContents(), ['Review source'])
  assert.equal(await access.getByRole('link').count(), 0)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await page.keyboard.press('Escape')
  await access.waitFor({ state: 'hidden' })
  assert.ok(await review.evaluate(el => el === document.activeElement))
  assert.deepEqual(await page.evaluate(() => window.reviewCommands), ['explanation_preflight'])
  assert.deepEqual(await checks(), [identity(a)])
  assert.deepEqual((await calls()).map(([cmd]) => cmd), [
    'open_workspace', 'workspace_files', 'open_workspace_file', 'explanation_preflight',
  ])
  assert.equal(await page.locator('.cm-content').innerText(), source)
})

test('keyboard review shows only the complete folded block with LF byte count and absolute warning lines', async t => {
  const block = 'function sample(input: string) {\r\n  const password = "fixture 🌙"\r  const apiKey = ""\n  const accessToken = input\r\n  const header = "-----BEGIN PRIVATE KEY-----"\n  return header\n}'
  const text = 'const before = 1\r\n\n' + block + '\rconst after = 2'
  const expected = block.replace(/\r\n?/g, '\n')
  const { page, key, click, editor, panel, review, access, calls } = await workspace(t, text)
  await editor.getByText('sample', { exact: true }).click()
  await click('Summary')
  await key('Escape')
  assert.doesNotMatch(await editor.innerText(), /fixture|PRIVATE KEY/)
  await key('F8')
  await review.waitFor()
  const beforeReview = await calls()
  await review.press('Enter')
  await access.getByText('ChatGPT', { exact: true }).waitFor()
  await access.getByText('L3–9 · ' + Buffer.byteLength(expected) + ' UTF-8 bytes (LF)').waitFor()
  const toggle = access.getByRole('button', { name: 'Review source' })
  const content = access.getByLabel('Reviewed source')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await content.count(), 0)
  await key('Tab')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await key('Space')
  await access.getByText('Local only · Saved').waitFor()
  await access.getByText(/Local checks may miss sensitive text/).waitFor()
  assert.equal(await content.textContent(), expected)
  assert.equal(await access.locator('.review-lines [aria-hidden="true"]').textContent(), '3\n4\n5\n6\n7\n8\n9')
  const warnings = access.getByRole('list', { name: 'Sensitive text warnings' })
  assert.deepEqual(await warnings.getByRole('listitem').allTextContents(), [
    'L4 · Possible credential', 'L7 · Possible private key',
  ])
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Tab')
  assert.ok(await content.evaluate(el => el === document.activeElement))
  await key('Escape')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  assert.equal(await content.count(), 0)
  await access.getByText('OpenCode Go', { exact: true }).waitFor()
  await key('Escape')
  assert.ok(await review.evaluate(el => el === document.activeElement))
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.evaluate(() => window.clipboardWrites), 0)
  assert.deepEqual(await calls(), [...beforeReview, ['explanation_preflight', identity(a)]])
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
  const { page, editor, context, hold, release, local, status, review, access, checks, click } = await workspace(t)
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
  await access.getByRole('button', { name: 'Review source' }).press('Enter')
  await access.getByText('Local only · Unsaved changes').waitFor()
  assert.equal(await access.getByLabel('Reviewed source').textContent(), 'function first() { return 71 }')
  await click('Undo')
  await status('Saved')
  await access.waitFor({ state: 'hidden' })
  assert.equal(await review.getAttribute('aria-expanded'), 'false')
  assert.deepEqual(await checks(), [identity(a), identity(a)])
  assert.equal(await editor.innerText(), source)
})

test('Local explanations only follows file switches without checking access or saving settings', async t => {
  const { page, context, review, local, checks, quick, click, key, calls } = await workspace(t)
  const dialog = page.getByRole('dialog', { name: 'Reading settings' })
  const toggle = dialog.getByRole('checkbox', { name: 'Local explanations only' })
  const summary = local.getByRole('button', { name: /^Block summary/ })
  await context()
  await review.waitFor()
  const before = await summary.innerText()
  await click('Reading')
  await dialog.getByRole('searchbox').fill('ai access')
  await key('Enter')
  assert.ok(await toggle.evaluate(node => document.activeElement === node && !node.checked))
  await dialog.getByText(/until the app reloads/).waitFor()
  await key('Space')
  await click('Done')
  assert.equal(await review.count(), 0)
  assert.equal(await summary.innerText(), before)
  await quick(b)
  await context()
  assert.equal(await review.count(), 0)
  assert.equal(await summary.innerText(), before)
  await click('Reading')
  assert.ok(await toggle.isChecked())
  await toggle.uncheck()
  await click('Done')
  await review.waitFor()
  assert.equal(await summary.innerText(), before)
  assert.deepEqual(await checks(), [])
  assert.deepEqual((await calls()).map(([cmd]) => cmd), [
    'open_workspace', 'workspace_files', 'open_workspace_file', 'workspace_files', 'open_workspace_file',
  ])
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
})

test('local-only mode dismisses pending review and resets on reload', async t => {
  const { page, context, click, review, access, local, hold, release, checks } = await workspace(t)
  const toggle = page.getByRole('checkbox', { name: 'Local explanations only' })
  await context()
  await hold()
  await click('Reading')
  await toggle.check()
  await click('Done')
  await release()
  assert.equal(await access.count(), 0)
  assert.equal(await review.count(), 0)
  assert.ok(await local.isVisible())
  assert.deepEqual(await checks(), [identity(a)])
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  await page.reload()
  await click('Reading')
  assert.equal(await toggle.isChecked(), false)
})

test('source review keeps supporting text private and refreshes keyboard jumps after edits', async t => {
  const block = 'function calculate() {\n  return adjust(7)\n}'
  const helper = 'function adjust(value) { return value + 314159 }'
  const text = ['/** DocumentationSentinel */', block, helper].join('\n')
  const { page, key, editor, context, review, access, calls, status } = await workspace(t, text)
  await editor.getByText('calculate', { exact: true }).click()
  await context()
  const before = await calls()
  await page.evaluate(() => { window.reviewCommands = [] })
  const region = access.getByRole('region', { name: 'Source review' })
  const content = region.getByLabel('Reviewed source')
  const definition = region.getByRole('button', { name: /definition/i })

  async function inspect(expected, line) {
    await review.press('Enter')
    await access.getByRole('button', { name: 'Review source' }).press('Enter')
    assert.equal(await content.textContent(), expected)
    assert.equal(await definition.count(), 0)
    const disclosure = region.getByRole('button', { expanded: false })
    await content.focus()
    await key('Tab')
    assert.ok(await disclosure.evaluate(node => node === document.activeElement))
    await key('Enter')
    const ranges = region.getByRole('region')
    assert.equal(await ranges.getByRole('button').count(), 2)
    assert.doesNotMatch(await ranges.innerHTML(), /adjust/)
    assert.match(await ranges.getByRole('button', { name: /doc/i }).innerText(), /\bL?1\b/)
    assert.match(await definition.innerText(), new RegExp('\\bL?' + line + '\\b'))
    assert.doesNotMatch(await region.innerHTML(), /DocumentationSentinel|314159|adjust\(value\)/)
    assert.equal(await content.textContent(), expected)
  }

  await inspect(block, 5)
  const old = await definition.elementHandle()
  const addition = '\n  const factor = 2'
  await editor.getByText('calculate', { exact: true }).click()
  await key('End')
  await page.keyboard.insertText(addition)
  await status('Unsaved')
  await access.waitFor({ state: 'hidden' })
  assert.ok(await old.evaluate(node => !node.isConnected))
  await inspect(block.replace('{', '{' + addition), 6)
  await key('Tab')
  await key('Tab')
  assert.ok(await definition.evaluate(node => node === document.activeElement))
  await key('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: helper }).waitFor()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.deepEqual(await calls(), [...before, ['explanation_preflight', identity(a)], ['explanation_preflight', identity(a)]])
  assert.deepEqual(await page.evaluate(() => window.reviewCommands), ['explanation_preflight', 'explanation_preflight'])
  assert.equal(await page.evaluate(() => window.clipboardWrites), 0)
})
