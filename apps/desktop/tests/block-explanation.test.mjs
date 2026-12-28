import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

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
  return { ...app, panel, local, summary, check }
}

for (const [extension, text, line] of [
  ['js', 'function count() {\n  return 42\n}', 'return 42'],
  ['py', 'def count():\r\n    return current_count()', 'return current_count()'],
  ['rs', 'fn read(done: bool) {\n    if done { return; }\n    load();\n}', 'if done'],
]) {
  test(extension + ' shows one local summary and reveals its folded evidence by keyboard', async t => {
    const { page, editor, key, active, command, panel, local, summary, check } = await open(t, extension, text)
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
  const { editor, page, key, local, summary, active, status, click, check } = await open(t, 'ts', text)
  const toggle = local.getByText('Trade-offs', { exact: true })
  const warning = local.getByRole('button', { name: /^Trade-off .*SyntaxError.*line 3$/ })
  await key('F8')
  await toggle.waitFor()
  assert.equal(await warning.count(), 0)
  await toggle.press('Space')
  await warning.waitFor()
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
  await click('Undo')
  await status('Saved')
  await editor.getByText('decode', { exact: true }).click()
  await toggle.waitFor()
  assert.equal(await warning.count(), 0)
  await check()
})

test('partial local evidence keeps supported observations and clears outside the block', async t => {
  const text = '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  return 42\n}\nconst outside = 1'
  const { key, panel, local, summary, active, editor, check } = await open(t, 'js', text)
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await local.getByText('Local parser evidence · Partial').waitFor()
  await panel.getByText(/Partial context/).waitFor()
  assert.equal(await summary.count(), 0)
  await local.getByRole('button', { name: /Behavior .*Returns 42.*line 3/ }).press('Enter')
  assert.match(await active.innerText(), /return 42/)
  await editor.getByText('outside', { exact: true }).click()
  await panel.getByText(/Place the caret/).waitFor()
  assert.equal(await local.count(), 0)
  await check()
})
