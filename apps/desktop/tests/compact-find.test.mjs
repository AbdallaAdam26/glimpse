import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const settings = { defaultLevel: 4, fontSize: 14 }
const source = 'const count = 1\nconst next = count + 1'
const focused = node => node.evaluate(el => document.activeElement === el)

async function setup(t, width, locked = false) {
  const app = await start(t, source, width, settings, undefined, locked)
  const { page, editor, key } = app
  await key('Control+o')
  await editor.waitFor(initialLoad)
  const panel = page.locator('.cm-search')
  const find = panel.getByRole('textbox', { name: 'Find' })
  const toggle = panel.getByRole('button', { name: 'Replace', exact: true })
  const replace = panel.getByRole('textbox', { name: 'Replace' })
  const shortcut = await page.evaluate(() => navigator.platform.includes('Mac')) ? 'Alt+Meta+f' : 'Control+h'
  return { ...app, panel, find, toggle, replace, shortcut }
}

test('compact Find keeps options and a keyboard disclosure in two rows', async t => {
  const { page, panel, key, editor, find, toggle, replace, shortcut, errors } = await setup(t, 320)
  const scroller = page.locator('.cm-scroller')
  const height = (await scroller.boundingBox()).height
  const original = await editor.innerText()
  await key('ControlOrMeta+f')
  await find.waitFor()
  assert.ok(await focused(find))
  assert.ok(height - (await scroller.boundingBox()).height <= 72)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await panel.getByRole('checkbox').count(), 3)
  assert.ok(await replace.isHidden())
  await page.keyboard.type('count')
  const word = panel.getByRole('checkbox', { name: 'by word' })
  await word.check()
  await word.focus()
  await key(page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab')
  assert.ok(await focused(toggle))
  await key('Space')
  assert.ok(await focused(replace))
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  await replace.fill('total')
  await toggle.click()
  assert.ok(await focused(toggle))
  assert.ok(await replace.isHidden())
  await key(shortcut)
  assert.ok(await focused(replace))
  assert.equal(await replace.inputValue(), 'total')
  assert.equal(await find.inputValue(), 'count')
  assert.ok(await word.isChecked())
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await editor.innerText(), original)
  assert.deepEqual(errors, [])
})

test('direct Replace retains focus across widths and returns to a compact Find on reopen', async t => {
  const { page, panel, key, editor, find, toggle, replace, shortcut, errors } = await setup(t, 320)
  await key(shortcut)
  await replace.waitFor()
  assert.ok(await focused(replace))
  for (const width of [1120, 541, 540, 420, 360, 320]) {
    await page.setViewportSize({ width, height: 540 })
    assert.equal(await toggle.isVisible(), width <= 540)
    assert.ok(await focused(replace))
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.offsetHeight <= 104), String(width))
  }
  await key('Escape')
  await key('ControlOrMeta+f')
  await find.waitFor()
  assert.ok(await replace.isHidden())
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('read-only Find exposes no replacement actions', async t => {
  const { panel, find, key, shortcut, editor, errors } = await setup(t, 320, true)
  await key('ControlOrMeta+f')
  await find.waitFor()
  await key(shortcut)
  assert.equal(await panel.locator('[name^=replace], .replace-toggle').count(), 0)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('single replacement keeps the next match, undo and a clean baseline', async t => {
  const { key, editor, find, replace, shortcut, status, errors } = await setup(t, 320)
  await key('ControlOrMeta+f')
  await find.pressSequentially('count')
  await key('Enter')
  await key(shortcut)
  await replace.pressSequentially('value')
  await key('Enter')
  await status('Unsaved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['const value = 1', 'const next = count + 1'])
  assert.equal(await editor.locator('.cm-searchMatch-selected').innerText(), 'count')
  await key('Escape')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), source.split('\n'))
  assert.deepEqual(errors, [])
})

test('Find distinguishes invalid patterns from missing matches and clears feedback', async t => {
  const { panel, find, key, errors } = await setup(t, 320)
  await key('ControlOrMeta+f')
  await panel.locator('[name=re]').check()
  await find.pressSequentially('[')
  assert.equal(await find.getAttribute('aria-invalid'), 'true')
  const feedback = panel.getByRole('status')
  assert.equal(await feedback.innerText(), 'Invalid regular expression')
  await panel.locator('[name=re]').uncheck()
  assert.equal(await find.getAttribute('aria-invalid'), null)
  await panel.locator('[name=prev]').click()
  assert.equal(await feedback.innerText(), 'No matches')
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  await find.focus()
  await key('Enter')
  assert.equal(await feedback.innerText(), 'No matches')
  await key('ControlOrMeta+a')
  await find.pressSequentially('count')
  await key('Enter')
  assert.equal(await panel.locator('[role=status]').textContent(), '')
  assert.deepEqual(errors, [])
})
