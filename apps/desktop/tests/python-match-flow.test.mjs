import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

async function open(t, text, folded = false) {
  const app = await openReader(t, '/demo/pick.py', text)
  if (folded) await app.command('Summary')
  await app.key('F8')
  await app.click('Diagram')
  const flow = app.page.getByRole('region', { name: 'Branch flow for pick' })
  const details = flow.locator('.branch-details')
  const routes = () => flow.locator('.flow-route [aria-pressed=true]').allTextContents()
  return { ...app, flow, details, routes }
}

test('Python match traces literal cases and jumps to folded case, raise and wildcard return lines', async t => {
  const lines = [
    'def pick(mode):',
    '    """Read a mode."""',
    '    match mode:',
    '        case "fast":',
    '            return first()',
    "        case 'bad':",
    '            raise ValueError(mode)',
    '        case _:',
    '            return other()',
  ]
  const { page, key, click, editor, active, flow, details, routes, calls, errors } = await open(t, lines.join('\r\n'), true)
  await page.getByRole('region', { name: 'Direct relationships for pick' }).waitFor()
  await click('Flow')
  await flow.waitFor()
  assert.match(await flow.innerText(), /match mode.*first matching case.*case _:/)
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(),
    ['case "fast":', 'return first()', "case 'bad':", 'raise ValueError(mode)', 'return other()'])
  const first = flow.getByRole('button', { name: 'case "fast": line 4' })
  await first.press('Enter')
  assert.match(await details.innerText(), /mode matches "fast".*return statement on line 5.*line 6/)
  await key('Escape')
  assert.ok(await first.evaluate(el => el === document.activeElement))
  await key('ArrowDown')
  await key('Space')
  assert.deepEqual(await routes(), ['No'])
  await click("Yes · mode matches 'bad', to line 7")
  assert.deepEqual(await routes(), ['No', 'Yes'])
  await key('ArrowDown')
  await key('Enter')
  assert.match(await details.innerText(), /raise statement.*mode matches 'bad'/)
  await click("No · mode matches 'bad', to line 9")
  assert.deepEqual(await routes(), ['No', 'No'])
  await key('End')
  await key('Enter')
  assert.match(await details.innerText(), /case _:.*return statement.*no earlier pattern/)
  assert.doesNotMatch(await editor.innerText(), /raise ValueError/)
  await key('Escape')
  for (const [label, line] of [["case 'bad': line 6", 6], ['raise ValueError(mode), line 7', 7], ['return other(), line 9', 9]]) {
    await flow.getByRole('button', { name: label, exact: true }).press('Enter')
    assert.equal(await details.locator('code').textContent(), lines[line - 1])
    await key('Tab')
    await key('Enter')
    assert.equal(await active.innerText(), lines[line - 1])
    assert.ok(await editor.evaluate(el => el === document.activeElement))
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Python integer match clips at actual keywords and clears stale traces on unsupported edits', async t => {
  const gap = ' '.repeat(180)
  const text = [
    'def pick(mode):',
    '    match mode:',
    '        case 1:' + gap + 'return 10',
    '        case _:' + gap + 'raise Missing',
  ].join('\n')
  const { page, key, click, flow, details, routes, editor, status, errors } = await open(t, text)
  await flow.waitFor()
  await page.setViewportSize({ width: 320, height: 480 })
  const excerpt = async () => (await details.locator('code').textContent()).trim()
  await click('case 1: line 3')
  assert.equal(await excerpt(), 'case 1:')
  await click('return 10, line 3')
  assert.equal(await excerpt(), 'return 10')
  await click('raise Missing, line 4')
  assert.equal(await excerpt(), 'raise Missing')
  assert.match(await details.innerText(), /case _:.*raise statement/)
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('case 1:', 'case 1 if ready:'))
  await status('Unsaved')
  await flow.waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('button', { name: 'Diagram', exact: true }).count(), 0)
  await key('ControlOrMeta+z')
  await status('Saved')
  await flow.waitFor()
  assert.deepEqual(await routes(), [])
  assert.equal(await details.count(), 0)
  assert.deepEqual(errors, [])
})
