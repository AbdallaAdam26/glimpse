import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch } from './fixture.mjs'

const settings = { defaultLevel: 4, fontSize: 14 }

test('Editorial links the expiry example to the source and preserves position across header views', async t => {
  const code = await readFile('../../tests/fixtures/reader/session.ts', 'utf8')
  const { page, editor, key, errors } = await launch(t, code, 1120, settings)
  await editor.locator('.cm-line').nth(5).click({ position: { x: 45, y: 8 } })
  await key('F8')
  const panel = page.locator('#context')
  const button = name => panel.getByRole('button', { name, exact: true })
  await panel.locator('.editorial .expiry-example').waitFor()
  await panel.locator('.editorial-steps button').first().click()
  await editor.locator('.cm-activeLine').filter({ hasText: 'readCache' }).waitFor()
  const section = panel.locator(':scope > section')
  const top = await section.evaluate(el => { el.scrollTop = 60; return el.scrollTop })
  await button('Connections').click()
  await panel.locator('.function-details').waitFor()
  await button('Source evidence').click()
  await panel.locator('ol.source-facts').waitFor()
  await key('Escape')
  await panel.locator('.editorial').waitFor()
  assert.equal(await section.evaluate(el => el.scrollTop), top)
  assert.ok(await button('Source evidence').evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
})

test('Interactive falls back to writing for an unsupported function', async t => {
  const { page, key, errors } = await launch(t, 'function read(name) { return name.trim() }', 1120,
    { ...settings, explainStyle: 'interactive' })
  await key('F8')
  await page.locator('#context .example-unavailable').waitFor()
  await page.locator('#context .editorial').waitFor()
  assert.equal(await page.locator('#context').getByRole('slider').count(), 0)
  assert.deepEqual(errors, [])
})
