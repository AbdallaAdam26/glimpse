import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const source = [
  'function price(user: User) {',
  '  if (!user) {',
  '    throw new Error("Missing user")',
  '  }',
  '  if (user.member) return discount(user)',
  '  return standard(user)',
  '}',
  'function other() { audit() }',
].join('\n')

const current = page => page.locator('.flow-tree [data-current=true] .flow-node')
const pressed = page => page.locator('.flow-route [aria-pressed=true]').allTextContents()
const focused = locator => locator.evaluate(el => el === document.activeElement)

test('trace both guard exits and fallback independently of relationships, then jump by keyboard', async t => {
  const { page, click, key, editor, errors, status } = await launch(t, source, 1150, { defaultLevel: 4, fontSize: 14 })
  await key('F8')
  await click('Diagram')
  await page.getByRole('region', { name: 'Direct relationships for price' }).waitFor()
  await click('Flow')
  const flow = page.getByRole('region', { name: 'Branch flow for price' })
  await flow.waitFor()
  assert.deepEqual(await pressed(page), [])
  await click('Yes · !user, to line 3')
  assert.match(await current(page).innerText(), /throw new Error/)
  await click('No · !user, to line 5')
  assert.match(await current(page).innerText(), /if \(user.member\)/)
  await click('Yes · user.member, to line 5')
  assert.deepEqual(await pressed(page), ['No', 'Yes'])
  assert.match(await current(page).innerText(), /return discount/)
  await click('No · user.member, to line 6')
  assert.deepEqual(await pressed(page), ['No', 'No'])
  assert.match(await current(page).innerText(), /return standard/)
  await key('End')
  assert.ok(await focused(current(page)))
  await key('Space')
  await key('Tab')
  assert.ok(await focused(flow.getByRole('button', { name: 'Show source at line 6' })))
  await key('Escape')
  assert.deepEqual(await pressed(page), [])
  assert.ok(await focused(flow.getByRole('button', { name: /return standard/ })))
  await key('Home')
  await key('Enter')
  await key('Tab')
  await key('Enter')
  assert.ok(await focused(editor))
  assert.match(await editor.locator('.cm-activeLine').innerText(), /if \(!user\)/)
  await click('throw new Error("Missing user"), line 3')
  await click('Show source at line 3')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /throw new Error/)
  await click('Relationships')
  await click('call discount')
  await page.getByRole('button', { name: 'Show source at line 5' }).waitFor()
  await click('Undo')
  await status('Saved')
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(errors, [])
})

test('edits and block switches reset flow and unsupported blocks have no Flow choice', async t => {
  const { page, key, click, editor, errors, status } = await launch(t, source, 1060, { defaultLevel: 4, fontSize: 14 })
  await key('F8')
  await click('Diagram')
  await click('Flow')
  await click('Yes · !user, to line 3')
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('user.member', 'user.trial'))
  await status('Unsaved')
  await page.getByRole('region', { name: 'Direct relationships for other' }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
  for (let i = 0; i < 3; i++) await key('ArrowUp')
  await click('Flow')
  assert.deepEqual(await pressed(page), [])
  await click('Yes · user.trial, to line 5')
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('discount(user)', 'newPrice(user)').split('\nfunction other')[0])
  await page.getByRole('region', { name: 'Direct relationships for price' }).waitFor()
  await click('Flow')
  assert.deepEqual(await pressed(page), [])
  assert.doesNotMatch(await page.locator('.branch-flow').innerText(), /trial|discount/)
  await click('return newPrice(user), line 5')
  await click('Show source at line 5')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /newPrice/)
  assert.deepEqual(errors, [])
})

test('light theme, long labels, selected routes and SVG arrows survive narrow resizing', async t => {
  const long = 'member'.repeat(12)
  const { page, editor, key, click, errors } = await start(t, source.replaceAll('member', long), 980,
    { defaultLevel: 4, fontSize: 24 }, { mode: 'light', dark: {}, light: {} })
  await key('Control+o')
  await editor.waitFor()
  await key('F8')
  await click('Diagram')
  await click('Flow')
  const yes = page.getByRole('button', { name: 'Yes · !user, to line 3' })
  await yes.click()
  await yes.hover()
  assert.ok(await yes.evaluate(el => getComputedStyle(el).color !== getComputedStyle(el).backgroundColor))
  for (const width of [360, 720, 1080, 320]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(await focused(yes))
    assert.deepEqual(await pressed(page), ['Yes'])
    assert.ok(await page.locator('.branch-flow').evaluate(el =>
      el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth &&
      [...el.querySelectorAll('.flow-node span')].every(label =>
        label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight)))
    const routes = page.locator('.flow-route svg line')
    assert.equal(await routes.count(), 4)
    assert.ok(await routes.evaluateAll(lines => lines.every(line => {
      const route = line.closest('.flow-route')
      const step = route.parentElement
      const next = route.classList.contains('yes') ? step.querySelector('.flow-exit') : step.nextElementSibling
      const tip = line.getBoundingClientRect()
      const box = next.getBoundingClientRect()
      const marker = line.getAttribute('marker-end').slice(5, -1)
      return document.getElementById(marker) && tip.x > box.left && tip.x < box.right && Math.abs(tip.bottom + 5 - box.top) < 1
    })))
  }
  assert.deepEqual(errors, [])
})
