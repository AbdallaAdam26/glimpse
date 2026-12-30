import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const source = 'function check(value) {\n  if (!value) return false\n  return format(value)\n}\nfunction format(value) { return String(value) }'

function paint(control) {
  return control.evaluate(node => {
    const style = getComputedStyle(node)
    return [style.backgroundColor, style.borderColor, style.color, style.boxShadow]
  })
}

async function feedback(control) {
  const mouse = control.page().mouse
  await mouse.move(2, 2)
  const idle = await paint(control)
  await control.hover()
  const over = await paint(control)
  assert.notDeepEqual(over, idle)
  await mouse.down()
  assert.notDeepEqual(await paint(control), over)
  await mouse.up()
}

for (const [mode, width] of [['dark', 1120], ['light', 320]]) {
  test('Context feedback distinguishes hover, press and selection in ' + mode, async t => {
    const { page, key, click, errors } = await launch(t, source, width,
      { defaultLevel: 4, fontSize: 14 }, { mode, light: {}, dark: {} })
    await key('F8')
    const panel = page.locator('#context')
    const previous = panel.getByRole('button', { name: 'Previous block' })
    await previous.waitFor()
    const idle = await paint(previous)
    await previous.hover()
    assert.deepEqual(await paint(previous), idle)
    await click('Preview context')
    const range = panel.locator('label.preview-range').first()
    await feedback(range)
    assert.ok(await range.locator('input').isChecked())
    await click('Close preview')
    await click('Diagram')
    const call = panel.getByRole('button', { name: 'call format', exact: true })
    await feedback(call)
    assert.equal(await call.getAttribute('aria-expanded'), 'true')
    await feedback(call)
    await click('Flow')
    const yes = panel.getByRole('button', { name: /^Yes ·/ })
    await feedback(yes)
    assert.ok(await yes.evaluate(el => document.activeElement === el))
    assert.equal(await yes.getAttribute('aria-pressed'), 'true')
    await feedback(yes)
    await feedback(panel.locator('.flow-condition .flow-node'))
    await panel.locator('.branch-details').waitFor()
    assert.deepEqual(errors, [])
  })
}

test('diagram selection changes with the visible view even with motion enabled', async t => {
  const { page, key, click } = await launch(t, source, 720)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await key('F8')
  await click('Diagram')
  const tabs = page.getByRole('group', { name: 'Diagram type' })
  const relationships = tabs.getByRole('button', { name: 'Relationships' })
  const flow = tabs.getByRole('button', { name: 'Flow', exact: true })
  await relationships.waitFor()
  await page.mouse.move(2, 2)
  const selected = await paint(relationships)
  const idle = await paint(flow)
  assert.notDeepEqual(selected, idle)
  await flow.press('Enter')
  assert.deepEqual(await paint(flow), selected)
  assert.deepEqual(await paint(relationships), idle)
  await click('Expand diagram')
  assert.deepEqual(await paint(flow), selected)
  await flow.hover()
  assert.notDeepEqual(await paint(flow), selected)
})
