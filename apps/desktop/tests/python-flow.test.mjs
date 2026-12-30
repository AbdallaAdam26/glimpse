import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const source = [
  'def price(user):',
  '    if user is None:',
  '        raise ValueError("Missing user")',
  '    if user.member:',
  '        return discount(user)',
  '    return standard(user)',
].join('\r\n')

async function open(t, text, { level = 4, width = 1040, fontSize = 14 } = {}) {
  const app = await start(t, text, width, { defaultLevel: level, fontSize })
  const { page, editor, key, click } = app
  await page.evaluate(() => { window.next.path = '/tmp/example.py' })
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await key('F8')
  await click('Diagram')
  const flow = page.getByRole('region', { name: /^Branch flow for / })
  const pressed = () => flow.locator('.flow-route [aria-pressed=true]').allTextContents()
  const current = flow.locator('[data-current=true] .flow-node span')
  return { ...app, flow, pressed, current, active: editor.locator('.cm-activeLine') }
}

const focused = button => button.evaluate(el => el === document.activeElement)

test('Python keyboard traces use source syntax and reveal folded raise and predicate lines', async t => {
  const { page, editor, key, click, status, flow, pressed, current, active, errors } = await open(t, source, { level: 2 })
  await click('Flow')
  const first = flow.getByRole('button', { name: 'if user is None: line 2' })
  await first.focus()
  await key('ArrowDown')
  await key('Space')
  assert.deepEqual(await pressed(), ['No'])
  assert.equal(await current.innerText(), 'if user.member:')
  await key('ArrowRight')
  const yes = flow.getByRole('button', { name: 'Yes · user is None, to line 3' })
  assert.ok(await focused(yes))
  assert.equal(await yes.evaluate(node => document.getElementById(node.getAttribute('aria-describedby')).getAttribute('aria-label')),
    'raise ValueError("Missing user"), line 3')
  await key('Enter')
  assert.deepEqual(await pressed(), ['Yes'])
  assert.equal(await current.innerText(), 'raise ValueError("Missing user")')
  assert.doesNotMatch(await flow.innerText(), /throw|if \(/)
  assert.doesNotMatch(await editor.innerText(), /ValueError/)
  await key('ArrowDown')
  await key('Enter')
  await key('Tab')
  await key('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /raise ValueError/)
  await click('if user.member: line 4')
  await click('Show source at line 4')
  assert.match(await active.innerText(), /if user.member:/)
  await click('No · user.member, to line 6')
  assert.deepEqual(await pressed(), ['No', 'No'])
  assert.equal(await current.innerText(), 'return standard(user)')
  await key('Escape')
  assert.deepEqual(await pressed(), [])
  await click('Relationships')
  await click('call discount')
  await click('Show source at line 5')
  assert.match(await active.innerText(), /return discount/)
  await click('Evidence')
  await page.getByRole('button', { name: 'raise ValueError("Missing user"), line 3' }).waitFor()
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('call-free Python guards open Flow directly and edits discard old selections and jumps', async t => {
  const code = 'def valid(value):\n    if not value:\n        return False\n    return True'
  const { page, key, editor, click, flow, pressed, current, status, calls, errors } = await open(t, code)
  await flow.waitFor()
  await click('Yes · not value, to line 3')
  assert.equal(await current.innerText(), 'return False')
  await click('return False, line 3')
  await flow.getByText('Show source · L3').waitFor()
  async function replace(next) {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(next)
  }
  await replace(code.replace('not value', 'value is None').replace('return False', 'raise Missing'))
  await status('Unsaved')
  await flow.getByText('if value is None:').waitFor()
  assert.deepEqual(await pressed(), [])
  assert.doesNotMatch(await flow.innerText(), /not value|False|Show source/)
  await click('Yes · value is None, to line 3')
  assert.equal(await current.innerText(), 'raise Missing')
  await replace('def valid(value):\n    return value')
  assert.equal(await flow.count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Diagram' }).count(), 0)
  await page.getByRole('button', { name: 'Show valid at line 1' }).waitFor()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('narrow Python diagrams keep long predicates and exits readable across resize', async t => {
  const predicate = 'account.' + 'membership_'.repeat(4) + 'expired'
  const text = source.replace('user.member', predicate).replace('return standard(user)', 'raise PermissionError("No matching account")')
  const { page, click, flow, pressed, current, errors } = await open(t, text, { width: 360, fontSize: 24 })
  await click('Flow')
  await flow.getByText('if ' + predicate + ':', { exact: true }).waitFor()
  const no = flow.getByRole('button', { name: 'No · ' + predicate + ', to line 6' })
  await no.click()
  assert.equal(await current.innerText(), 'raise PermissionError("No matching account")')
  for (const width of [320, 1040, 390]) {
    await page.setViewportSize({ width, height: 760 })
    assert.ok(await focused(no))
    assert.deepEqual(await pressed(), ['No', 'No'])
    assert.ok(await flow.evaluate(node => document.body.scrollWidth <= innerWidth && node.scrollWidth <= node.clientWidth &&
      [...node.querySelectorAll('.flow-node span')].every(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)))
  }
  assert.deepEqual(errors, [])
})

test('decorated methods keep elif syntax and mixed line endings aligned with evidence', async t => {
  const text = 'class Reader:\n    @staticmethod\r\n    def choose(value):\r        if value is None:\n            return 0\r\n        elif value < 0:\n            raise Negative\n        else:\n            return value'
  const { page, key, click, editor, errors } = await start(t, text, 390, { defaultLevel: 4, fontSize: 14 })
  await page.evaluate(() => { window.next.path = '/tmp/method.py' })
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await editor.getByText('choose', { exact: true }).click()
  await key('F8')
  await click('Diagram')
  await click('No · value is None, to line 6')
  await click('elif value < 0: line 6')
  assert.equal(await page.locator('.branch-details code').textContent(), '        elif value < 0:')
  await click('Show source at line 6')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /elif value < 0:/)
  await click('No · value < 0, to line 9')
  await click('return value, line 9')
  await click('Show source at line 9')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /return value/)
  assert.deepEqual(errors, [])
})

test('stub declarations and branches with intervening work never offer a speculative trace', async t => {
  const app = await start(t, source, 820, { defaultLevel: 4, fontSize: 14 })
  const { page, editor, key, click, errors } = app
  for (const [path, text] of [
    ['/tmp/price.pyi', source],
    ['/tmp/price.py', source.replace('return discount(user)', 'audit(user)\n        return discount(user)')],
  ]) {
    await page.evaluate(next => { window.next = next }, { path, text })
    await key('Control+o')
    await editor.and(page.getByLabel(path, { exact: true })).waitFor(initialLoad)
    await key('F8')
    await click('Diagram')
    await page.getByRole('region', { name: 'Direct relationships for price' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
  }
  assert.deepEqual(errors, [])
})
