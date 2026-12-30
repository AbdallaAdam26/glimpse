import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'

const up = 'Move line up'
const down = 'Move line down'
const less = 'Indent less'
const complete = 'Show file completions'

async function expectActions({ page, key, editor }, expected) {
  await key('Control+k')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await palette.waitFor()
  const titles = await palette.getByRole('option').locator('> bdi').allTextContents()
  assert.ok(titles.includes('Indent more'))
  assert.deepEqual(titles.filter(title => [up, down, less, complete].includes(title)), expected)
  await key('Escape')
  assert.ok(await editor.evaluate(el => document.activeElement === el))
}

test('line actions respect file boundaries and the exclusive end of a selection in plain text', async t => {
  const app = await start(t, 'first\n  middle\nlast', 320)
  const { page, editor, key, errors, status } = app
  await page.evaluate(() => { window.next.path = '/tmp/lines.txt' })
  await key('Control+o')
  await editor.waitFor()
  await expectActions(app, [down])
  await key('Shift+ArrowDown')
  await expectActions(app, [down])
  await key('Shift+ArrowRight')
  await expectActions(app, [down, less])
  await key('ArrowRight')
  await expectActions(app, [up, down, less])
  await key('ArrowDown')
  await expectActions(app, [up])
  await key('ControlOrMeta+a')
  await expectActions(app, [less])
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('a single line offers completions only at an eligible caret and never offers moves', async t => {
  const app = await launch(t, 'function paintSky() {}', 680, { defaultLevel: 4, fontSize: 14, localCompletions: true })
  const { key, status, errors } = app
  await expectActions(app, [])
  await key('End')
  await expectActions(app, [complete])
  await key('Shift+ArrowLeft')
  await expectActions(app, [])
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('moves stay atomic when one of multiple selections reaches a boundary', async t => {
  const app = await launch(t, 'tag\n  tag\ntag', 520)
  const { page, key, status, errors } = app
  async function addMatch() {
    await key('Control+k')
    await page.getByRole('combobox', { name: 'Search commands' }).fill('Select next occurrence')
    await key('Enter')
  }
  await addMatch()
  await addMatch()
  await expectActions(app, [down, less])
  await addMatch()
  await expectActions(app, [less])
  await status('Saved')
  assert.deepEqual(errors, [])
})
