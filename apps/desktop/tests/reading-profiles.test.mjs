import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { store } from './profileFixture.mjs'

const current = { defaultLevel: 4, fontSize: 14 }
const review = { name: 'Review', settings: { defaultLevel: 1, fontSize: 18, focusDimming: 'medium', contextLimitKiB: 8 } }

test('Reading profiles load on demand and require confirmation to replace or delete', async t => {
  const { page, key, click, errors } = await start(t, '', 320, current)
  const log = await store(page, [review])
  await click('Reading')
  assert.deepEqual(await log(), [])
  await key('Shift+Tab')
  await key('Enter')
  const panel = page.getByRole('dialog', { name: 'Reading profiles' })
  const field = panel.getByLabel('New profile name')
  const save = panel.getByRole('button', { name: 'Save current' })
  const list = panel.getByLabel('Saved profile')
  await field.waitFor()
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
  const name = '📖'.repeat(40)
  for (const invalid of ['  ', ' Review ', 'a\u007fb', name + 'x']) {
    await field.fill(invalid)
    assert.ok(await save.isDisabled())
  }
  await field.fill(' ' + name + ' ')
  await key('Enter')
  await page.waitForFunction(() => window.record.revision === '1')
  assert.deepEqual(await log(), [
    ['load_reader_profiles', {}],
    ['save_reader_profiles', { revision: '0', profiles: [review, { name, settings: current }] }],
  ])
  assert.equal(await list.inputValue(), name)
  await list.selectOption('Review')
  for (const action of ['Replace', 'Delete']) {
    await click(action)
    const confirm = page.getByRole('dialog', { name: action + ' “Review”?' })
    await confirm.waitFor()
    const actions = confirm.locator('.choices')
    assert.ok(await actions.evaluate(row =>
      Math.abs(row.lastElementChild.getBoundingClientRect().right - row.getBoundingClientRect().right) <= 1))
    await key('Escape')
    await confirm.waitFor({ state: 'hidden' })
    assert.equal((await log()).length, action === 'Replace' ? 2 : 3)
    await click(action)
    await confirm.getByRole('button', { name: action }).click()
    await confirm.waitFor({ state: 'hidden' })
  }
  const added = { name, settings: current }
  assert.deepEqual((await log()).slice(2), [
    ['save_reader_profiles', { revision: '1', profiles: [{ name: 'Review', settings: current }, added] }],
    ['save_reader_profiles', { revision: '2', profiles: [added] }],
  ])
  assert.equal(await page.evaluate(() => window.preferences.length), 1)
  await key('Escape')
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Profiles')
  assert.deepEqual(errors, [])
})

test('Apply saves preferences alone and preserves the active level, buffer and undo on write failure', async t => {
  const { page, click, editor, errors, calls, status } = await launch(t, 'function read() {}', 900, current)
  const log = await store(page, [review])
  await page.keyboard.type('export ')
  await status('Unsaved')
  await click('Reading')
  const localOnly = page.getByLabel('Local explanations only')
  await localOnly.check()
  await click('Profiles')
  await page.evaluate(() => { window.failSave = true })
  await click('Apply')
  await page.getByText(/Couldn’t save settings/).waitFor()
  assert.equal(await page.getByLabel('Default level').inputValue(), '1')
  await page.evaluate(() => { window.failSave = false })
  await click('Retry save')
  assert.ok(await localOnly.isChecked())
  await click('Done')
  assert.deepEqual(await log(), [['load_reader_profiles', {}]])
  assert.deepEqual(await page.evaluate(() => window.preferences.slice(1)), Array(2).fill(['save_reader_settings', { settings: review.settings }]))
  assert.equal(await page.evaluate(() => window.appearances.length), 1)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_file'])
  assert.equal(await page.locator('[data-level][aria-pressed=true]').getAttribute('data-level'), '4')
  assert.equal(await editor.evaluate(el => getComputedStyle(el).fontSize), '18px')
  assert.match(await editor.innerText(), /^export function/)
  await status('Unsaved')
  await click('Undo')
  await status('Saved')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), ['function read() {}'])
  assert.deepEqual(errors, [])
})

test('Stale profile writes require a fresh review and explicit retry', async t => {
  const { page, click, key, errors } = await start(t, '', 360, current)
  const log = await store(page, [])
  await click('Reading')
  await click('Profiles')
  const input = page.getByLabel('New profile name')
  await input.fill('Desk')
  await page.evaluate(review => {
    window.record = { revision: '2', profiles: [review] }
    window.delayWrite = true
  }, review)
  await click('Save current')
  await page.getByText('Saving profiles…').waitFor()
  await key('Escape')
  await page.getByText('Saving profiles…').waitFor()
  await page.evaluate(() => { window.delayWrite = false; window.resumeWrite() })
  await page.getByRole('alert').waitFor()
  assert.equal((await log()).length, 2)
  await click('Reload profiles')
  await input.waitFor()
  assert.equal(await input.inputValue(), 'Desk')
  assert.equal((await log()).length, 3)
  await click('Save current')
  await page.waitForFunction(() => window.record.revision === '3')
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '2', profiles: [review, { name: 'Desk', settings: current }] }])
  assert.deepEqual(errors, [])
})

test('Late or invalid profile loads cannot overwrite a full list or cause writes', async t => {
  const { page, click, key, errors } = await start(t, '', 360, current)
  const log = await store(page, [review])
  await page.evaluate(() => { window.delayRead = true })
  await click('Reading')
  await click('Profiles')
  await page.waitForFunction(() => !!window.resumeRead)
  await key('Escape')
  await page.evaluate(() => {
    window.delayRead = false
    window.record.profiles[0].settings.path = 'invalid'
  })
  await click('Profiles')
  await page.getByRole('alert').waitFor()
  await page.evaluate(current => {
    window.record.profiles = Array.from({ length: 12 }, (_, i) => ({ name: String(i), settings: current }))
  }, current)
  await click('Reload profiles')
  await page.getByText(/12 profiles saved/).waitFor()
  await page.evaluate(() => {
    window.resumeRead()
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  assert.equal(await page.getByLabel('Saved profile').locator('option').count(), 12)
  assert.equal(await page.getByLabel('New profile name').count(), 0)
  assert.deepEqual((await log()).map(([cmd]) => cmd), Array(3).fill('load_reader_profiles'))
  assert.deepEqual(errors, [])
})

test('Profiles is the sole modal and returns to the filtered Settings trigger', async t => {
  const { page, click, key } = await start(t, '', 720, current)
  await store(page, [])
  await click('Reading')
  const search = page.getByRole('searchbox')
  await search.fill('profiles')
  for (const back of [() => key('Escape'), () => click('Back')]) {
    await click('Profiles')
    await page.getByLabel('New profile name').waitFor()
    assert.deepEqual(await page.locator('dialog[open]').evaluateAll(nodes => nodes.map(n => n.id)), ['profiles'])
    await back()
    await search.waitFor()
    assert.equal(await search.inputValue(), 'profiles')
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Profiles')
  }
  await click('Done')
  await page.locator('#reading').waitFor({ state: 'detached' })
})

test('profile writes focus the saved selection or the empty name field', async t => {
  const { page, click } = await start(t, '', 360, current)
  await store(page, [])
  await click('Reading')
  await click('Profiles')
  const field = page.getByLabel('New profile name')
  await field.fill('Audit')
  await click('Save current')
  const list = page.getByLabel('Saved profile')
  const focused = async control => page.waitForFunction(
    node => node === document.activeElement, await control.elementHandle(), { timeout: 2000 })
  await focused(list)
  assert.equal(await list.inputValue(), 'Audit')
  for (const action of ['Replace', 'Delete']) {
    await click(action)
    await page.getByRole('dialog', { name: action + ' “Audit”?' }).getByRole('button', { name: action }).click()
    await focused(action === 'Delete' ? field : list)
  }
  assert.equal(await list.count(), 0)
})
