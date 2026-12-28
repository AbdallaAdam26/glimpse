import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const focused = locator => locator.evaluate(node => node === document.activeElement)

async function open(t, extension, text) {
  const app = await openReader(t, '/project/read.' + extension, text)
  const { page } = app
  const requests = []
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
  })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const toggle = panel.getByRole('button', { name: 'Walkthrough', exact: true })
  const steps = panel.getByRole('region', { name: /walkthrough/i })
  const next = steps.getByRole('button', { name: 'Next step' })
  const previous = steps.getByRole('button', { name: 'Previous step' })
  const show = steps.getByRole('button', { name: /Show source/ })
  async function check() {
    assert.deepEqual(await app.calls(), [['open_file', {}]])
    assert.deepEqual(requests, [])
    assert.deepEqual(app.errors, [])
  }
  return { ...app, panel, toggle, steps, next, previous, show, check }
}

test('F8 walks folded TypeScript in source order and only Show source reveals the chosen line', async t => {
  const text = 'function read(id: string) {\r\n  if (!id) return null\r\n  audit(id)\r\n  return lookup(id)\r\n}'
  const { key, command, editor, active, toggle, steps, next, previous, show, check } = await open(t, 'ts', text)
  await command('Summary')
  const fold = editor.locator('.glimpse-fold').first()
  await fold.waitFor()
  await key('F8')
  await toggle.waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await steps.count(), 0)
  await toggle.press('Enter')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  assert.ok(await focused(next))
  await steps.getByText('Local parser · Source order').waitFor()
  await steps.getByText('Step 1 of 3').waitFor()
  assert.equal(await steps.locator('code').count(), 1)
  await next.press('Enter')
  await steps.getByText('audit(id)', { exact: true }).waitFor()
  await steps.getByText('Call to audit', { exact: true }).waitFor()
  await steps.getByText('L3', { exact: true }).waitFor()
  await previous.press('Space')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  await show.focus()
  await key('End')
  await steps.getByText('return lookup(id)', { exact: true }).waitFor()
  await steps.getByText('Step 3 of 3').waitFor()
  await key('Home')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  await key('ArrowRight')
  await steps.getByText('audit(id)', { exact: true }).waitFor()
  assert.ok(await fold.isVisible())
  assert.doesNotMatch(await editor.innerText(), /audit/)
  assert.ok(await steps.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await show.press('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /audit\(id\)/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /function read/)
  await check()
})

test('an edit or block change discards Python steps and Escape restores keyboard focus', async t => {
  const text = 'def first():\n    audit()\n    return 42\n\ndef second():\n    track()\n    return 7'
  const { key, page, editor, panel, toggle, steps, next, status, check } = await open(t, 'py', text)
  await key('F8')
  await toggle.press('Space')
  await next.click()
  await steps.getByText('return 42', { exact: true }).waitFor()
  await editor.getByText('42', { exact: true }).dblclick()
  await page.keyboard.insertText('71')
  await status('Unsaved')
  await steps.waitFor({ state: 'hidden' })
  await toggle.press('Enter')
  await steps.getByText('audit()', { exact: true }).waitFor()
  await next.click()
  await steps.getByText('return 71', { exact: true }).waitFor()
  await editor.getByText('second', { exact: true }).click()
  await panel.getByRole('button', { name: 'Show second at line 5' }).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.press('Enter')
  await steps.getByText('track()', { exact: true }).waitFor()
  assert.doesNotMatch(await steps.innerText(), /audit|71/)
  await next.focus()
  await key('Escape')
  assert.ok(await focused(toggle))
  assert.equal(await steps.count(), 0)
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await status('Unsaved')
  await check()
})

test('Rust skips imports and closing the walkthrough returns to the original mid-line caret', async t => {
  const text = 'fn read() {\n    use crate::fetch;\n    audit();\n    return fetch();\n}'
  const { page, editor, key, toggle, steps, next, check } = await open(t, 'rs', text)
  await editor.focus()
  await key('Control+Home')
  await key('ArrowRight')
  await key('F8')
  await toggle.press('Enter')
  await steps.getByText('audit();', { exact: true }).waitFor()
  await next.press('Enter')
  await steps.getByText('return fetch();', { exact: true }).waitFor()
  await key('Escape')
  assert.ok(await focused(toggle))
  await key('Escape')
  assert.ok(await focused(editor))
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'n')
  await check()
})

test('a single cited line keeps ordinary source evidence without a Walkthrough', async t => {
  const { key, panel, toggle, check } = await open(t, 'js', 'function read() { return lookup() }')
  await key('F8')
  const evidence = panel.getByRole('list', { name: 'Source evidence' })
  await evidence.getByRole('button', { name: /call lookup/ }).waitFor()
  assert.equal(await toggle.count(), 0)
  await check()
})

test('partial blocks with several evidence lines do not offer a walkthrough', async t => {
  const text = '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  audit()\n  return 42\n}'
  const { editor, key, panel, toggle, check } = await open(t, 'js', text)
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await panel.getByText(/Partial context/).waitFor()
  assert.equal(await panel.getByRole('list', { name: 'Source evidence' }).getByRole('listitem').count(), 2)
  assert.equal(await toggle.count(), 0)
  await check()
})
