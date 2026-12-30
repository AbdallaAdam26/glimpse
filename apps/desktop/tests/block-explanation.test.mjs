import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'
import { openReferenceWorkspace, source } from './referenceFixture.mjs'

const focused = item => item.evaluate(el => el === document.activeElement)

async function open(t, extension, text) {
  const app = await openReader(t, '/project/read.' + extension, text)
  const { page } = app
  const panel = page.getByRole('complementary', { name: 'Context' })
  const local = panel.getByRole('group', { name: 'Local parser evidence' })
  const summary = panel.getByRole('button', { name: /^Block summary/ })
  const requests = []
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
  })
  async function check() {
    assert.equal(await panel.getByText('Provider explanation').count(), 0)
    assert.deepEqual(requests, [])
    assert.deepEqual(await app.calls(), [['open_file', {}]])
    assert.deepEqual(app.errors, [])
  }
  const evidence = local.locator('.explanation-evidence')
  return { ...app, panel, local, summary, evidence, check }
}

for (const [extension, text, line] of [
  ['js', 'function count() {\n  return 42\n}', 'return 42'],
  ['py', 'def count():\r\n    return current_count()', 'return current_count()'],
  ['rs', 'fn read(done: bool) {\n    if done { return; }\n    load();\n}', 'if done'],
]) {
  test(extension + ' shows one local summary and reveals its folded evidence by keyboard', async t => {
    const { page, editor, key, active, command, panel, local, summary, evidence, check } = await open(t, extension, text)
    await command('Summary')
    await editor.locator('.glimpse-fold').first().waitFor()
    assert.ok(!(await editor.innerText()).includes(line))
    await key('F8')
    await local.getByText('Local parser evidence', { exact: true }).waitFor()
    assert.equal(await summary.count(), 1)
    const sentence = await summary.locator('span').textContent()
    assert.equal(await panel.getByText(sentence, { exact: true }).count(), 1)
    assert.equal(await page.locator('.block-summary button, .glimpse-inline-summary').count(), 0)
    assert.match(await summary.getAttribute('aria-label'), /line 2$/)
    assert.equal(await evidence.count(), 0)
    await summary.focus()
    assert.equal(await evidence.locator('small').textContent(), 'L2')
    assert.equal(await evidence.locator('code').textContent(), text.split(/\r?\n/)[1].trim())
    assert.ok(await focused(summary))
    assert.ok(!(await editor.innerText()).includes(line))
    await key('Escape')
    await evidence.waitFor({ state: 'hidden' })
    assert.ok(await focused(summary))
    await summary.press('Enter')
    assert.ok((await active.innerText()).includes(line))
    assert.ok(await editor.evaluate(el => el === document.activeElement))
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    await key('Alt+ArrowLeft')
    assert.ok((await active.innerText()).includes(text.split(/\r?\n/)[0]))
    await check()
  })
}

test('TypeScript trade-offs respect the entry action and reset on unsaved changes', async t => {
  const text = 'function decode(raw: string) {\n  if (!raw) return null\n  return JSON.parse(raw)\n}'
  const { editor, page, key, local, summary, evidence, active, status, click, check } = await open(t, 'ts', text)
  const toggle = local.locator('summary').filter({ hasText: 'Trade-offs' })
  const warning = local.getByRole('button', { name: /^Trade-off .*SyntaxError.*line 3$/ })
  await key('F8')
  await toggle.waitFor()
  assert.equal(await warning.count(), 0)
  await toggle.press('Space')
  await warning.waitFor()
  await warning.hover()
  assert.equal(await evidence.locator('code').textContent(), 'return JSON.parse(raw)')
  assert.ok(await focused(toggle))
  await toggle.hover()
  await evidence.waitFor({ state: 'hidden' })
  await key('Tab')
  assert.ok(await focused(warning))
  await evidence.waitFor()
  await key('Shift+Tab')
  await evidence.waitFor({ state: 'hidden' })
  await toggle.press('Enter')
  assert.equal(await warning.count(), 0)
  await click('Close context')
  await page.locator('.block-summary [data-tradeoff]').press('Enter')
  await warning.press('Space')
  assert.match(await active.innerText(), /JSON\.parse/)
  await key('ControlOrMeta+a')
  await page.keyboard.insertText('function decode(raw: string) { return 42 }')
  await status('Unsaved')
  await summary.filter({ hasText: 'Returns 42.' }).waitFor()
  assert.equal(await toggle.count(), 0)
  assert.doesNotMatch(await local.textContent(), /JSON|SyntaxError/)
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await editor.getByText('decode', { exact: true }).click()
  await toggle.waitFor()
  assert.equal(await warning.count(), 0)
  await check()
})

test('partial local evidence keeps supported observations and clears outside the block', async t => {
  const text = '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  return 42\n}\nconst outside = 1'
  const { key, panel, local, summary, evidence, active, editor, check } = await open(t, 'js', text)
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await local.getByText('Local parser evidence · Partial').waitFor()
  await panel.getByText(/Partial context/).waitFor()
  assert.equal(await summary.count(), 0)
  const behavior = local.getByRole('button', { name: /Behavior .*Returns 42.*line 3/ })
  await behavior.focus()
  assert.equal(await evidence.count(), 0)
  await behavior.press('Enter')
  assert.match(await active.innerText(), /return 42/)
  await editor.getByText('outside', { exact: true }).click()
  await panel.getByText(/Place the caret/).waitFor()
  assert.equal(await local.count(), 0)
  await check()
})

test('hover stays inside a same-line block and expires on a live edit without moving the caret', async t => {
  const text = 'function read() { return 42 } function other() { return 7 }'
  const { editor, key, summary, page, evidence, status, check } = await open(t, 'js', text)
  await key('F8')
  await summary.waitFor()
  await editor.getByText('42', { exact: true }).dblclick()
  await summary.hover()
  assert.equal(await evidence.locator('code').textContent(), 'function read() { return 42 }')
  assert.ok(await focused(editor))
  await page.keyboard.insertText('71')
  await status('Unsaved')
  await summary.filter({ hasText: 'Returns 71.' }).waitFor()
  await evidence.waitFor({ state: 'hidden' })
  await page.mouse.move(0, 0)
  await summary.hover()
  assert.equal(await evidence.locator('code').textContent(), 'function read() { return 71 }')
  await key('Escape')
  await evidence.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await summary.click()
  assert.ok(await focused(editor))
  await check()
})

test('imported insights keep their own highlight action without local excerpts', async t => {
  const target = { relativePath: 'lib.ts', text: 'export function helper() { return 7 }' }
  const { primary, key, page, peek, requests, errors } = await openReferenceWorkspace(t, 960, 'api.ts', source, target)
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  await page.getByRole('button', { name: 'Peek work' }).press('Enter')
  const imported = peek.getByRole('button', { name: /^Imported summary/ })
  await imported.hover()
  await imported.focus()
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  await key('Enter')
  assert.match(await peek.locator('.peek-line:focus').innerText(), /return 7/)
  assert.equal((await requests('peek_workspace_import')).length, 1)
  assert.deepEqual(errors, [])
})
