import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const title = 'Start block walkthrough'
const text = 'function first() {\n  audit()\n  return 42\n}\nfunction second() {\n  track()\n  return 7\n}'
const focused = locator => locator.evaluate(node => node === document.activeElement)

function controls({ page, key }) {
  const panel = page.getByRole('complementary', { name: 'Context' })
  const steps = panel.getByRole('region', { name: 'Walkthrough' })
  const toggle = panel.getByRole('button', { name: 'Walkthrough', exact: true })
  const next = steps.getByRole('button', { name: 'Next step' })
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  async function search() {
    await key('Control+k')
    await palette.getByRole('combobox').fill('walkthrough')
  }
  async function start() {
    await search()
    await palette.getByRole('option', { selected: true }).getByText(title).waitFor()
    await key('Enter')
    await steps.getByText('Step 1 of 2').waitFor()
    assert.ok(await focused(next))
  }
  return { panel, steps, toggle, next, palette, search, start }
}

test('summaries off allows starting and restarting over folds, Escape returns to the selection', async t => {
  const app = await launch(t, text, 360, { defaultLevel: 2, fontSize: 14, blockSummaries: false })
  const { editor, key, page, calls, errors } = app
  const { panel, steps, toggle, next, start } = controls(app)
  const folds = editor.locator('.glimpse-fold')
  await folds.nth(1).waitFor()
  await key('ArrowRight')
  await key('Shift+ArrowRight')
  await start()
  await next.press('Enter')
  await steps.getByText('return 42', { exact: true }).waitFor()
  await start()
  await steps.getByText('audit()', { exact: true }).waitFor()
  assert.equal(await folds.count(), 2)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Escape')
  assert.ok(await focused(toggle))
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  assert.equal(await page.evaluate(() => getSelection().toString()), 'u')
  await key('F8')
  await toggle.waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('command starts from Diagram, resumes quietly only on explicit steps and expires on edits', async t => {
  const app = await openReader(t, '/project/read.ts', text)
  const { command, editor, page, key, status, calls, errors } = app
  const { panel, steps, toggle, start } = controls(app)
  await command('Open block diagram')
  await panel.getByRole('button', { name: 'Evidence', exact: true }).waitFor()
  await start()
  const forward = panel.getByRole('button', { name: 'Next block' })
  await forward.press('Enter')
  await steps.getByText('track()', { exact: true }).waitFor()
  assert.ok(await focused(forward))
  await editor.getByText('first', { exact: true }).click()
  await steps.waitFor({ state: 'hidden' })
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await start()
  await editor.getByText('42', { exact: true }).dblclick()
  await page.keyboard.insertText('81')
  await status('Unsaved')
  await steps.waitFor({ state: 'hidden' })
  await start()
  await key('End')
  await steps.getByText('return 81', { exact: true }).waitFor()
  await key('Escape')
  await key('Escape')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.equal(await editor.innerText(), text)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('read-only loop steps qualify but a single cited line and outside code do not', async t => {
  const code = 'fn run() {\n    while ready {}\n    loop { break; }\n}\nfn short() { return; }\nconst OUTSIDE: i32 = 1;'
  const app = await openReader(t, '/project/read.rs', code, true)
  const { key, editor, errors } = app
  const { palette, search, steps, start } = controls(app)
  await start()
  await steps.getByText('While loop', { exact: true }).waitFor()
  await key('Escape')
  await key('Escape')
  for (const name of ['short', 'OUTSIDE']) {
    await editor.getByText(name, { exact: true }).click()
    await search()
    await palette.getByText('No matches').waitFor()
    await key('Escape')
    assert.ok(await focused(editor))
  }
  assert.deepEqual(errors, [])
})
