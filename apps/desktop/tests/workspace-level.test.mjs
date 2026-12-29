import assert from 'node:assert/strict'
import test from 'node:test'
import { a, b, focused, setup } from './pinFixture.mjs'

async function project(t, level = 2) {
  const app = await setup(t, 920)
  const { page, click, key } = app
  await page.evaluate(level => {
    window.levelCalls = []
    window.snapshot = { revision: 'v1', level }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.endsWith('_workspace_level')) return invoke(cmd, args)
      window.levelCalls.push([cmd, args])
      if (window.hold === cmd) return new Promise(resolve => { window.finishLevel = resolve })
      if (window.reject === cmd) throw 'Workspace changed'
      if (cmd === 'save_workspace_level') {
        if (args.revision !== window.snapshot.revision) throw 'Stale revision'
        window.snapshot = { revision: 'v' + window.levelCalls.length, level: args.level }
      }
      return structuredClone(window.snapshot)
    }
  }, level)
  const select = page.getByRole('combobox', { name: 'Workspace level', exact: true })
  const calls = () => page.evaluate(() => window.levelCalls)
  const active = level => page.locator('[data-level="' + level + '"][aria-pressed=true]').waitFor()
  async function switchRoot() {
    await page.evaluate(() => {
      window.root = { id: 'next', name: 'another' }
      window.snapshot = { revision: 'other', level: 3 }
      window.hold = ''
    })
    await key('Control+Shift+o')
    await click('Change folder…')
    await page.getByRole('button', { name: 'another', exact: true }).waitFor()
    await key('Escape')
  }
  return { ...app, select, calls, active, switchRoot }
}

test('slow grant resolves before mount and fresh files inherit the global level while recent visits retain theirs', async t => {
  const { page, key, click, active, calls, editor, quick, select, status, errors } = await project(t)
  await click('Reading')
  assert.equal(await select.count(), 0)
  await click('Done')
  const fresh = 'src/fresh.ts'
  await page.evaluate(path => {
    window.files[path] = 'const fresh = 3'
    window.hold = 'load_workspace_level'
  }, fresh)
  await key('Control+p')
  await page.getByRole('option', { name: a }).click()
  await page.getByText('Opening…', { exact: true }).first().waitFor()
  assert.equal(await editor.count(), 0)
  await page.evaluate(() => window.finishLevel(window.snapshot))
  await active(2)
  assert.deepEqual(await calls(), [['load_workspace_level', { id: 'project' }]])
  const original = await editor.elementHandle()
  await editor.focus()
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await click('Reading')
  await key('Control+f')
  await page.keyboard.type('workspace opening')
  await key('Enter')
  assert.ok(await focused(select))
  assert.equal(await select.inputValue(), '2')
  await select.selectOption('3')
  await page.locator('#workspace-level-hint').filter({ hasText: 'Next open in project' }).waitFor()
  await click('Done')
  await active(2)
  assert.ok(await original.evaluate(el => el.isConnected))
  assert.match(await editor.innerText(), /^export /)
  await click('Undo')
  await status('Saved')
  await quick(b)
  await active(3)
  await click('Reading')
  assert.equal(await page.getByLabel('Default level').inputValue(), '4')
  await select.selectOption('')
  await click('Done')
  await active(3)
  await quick(a)
  await active(2)
  await quick(fresh)
  await active(4)
  assert.deepEqual(await calls(), [
    ['load_workspace_level', { id: 'project' }],
    ['save_workspace_level', { id: 'project', revision: 'v1', level: 3 }],
    ['save_workspace_level', { id: 'project', revision: 'v2', level: null }],
  ])
  assert.deepEqual(await page.evaluate(() => window.preferences), [['load_reader_settings', {}]])
  assert.deepEqual(errors, [])
})

test('malformed and failed loads use global level, conflicts require reload before another save', async t => {
  const { page, click, calls, select, active, quick, errors } = await project(t, '1')
  await quick(a)
  await active(4)
  await click('Reading')
  const reload = page.getByRole('button', { name: 'Reload level' })
  await reload.waitFor()
  assert.ok(await select.isDisabled())
  await page.evaluate(() => { window.reject = 'load_workspace_level' })
  await reload.click()
  await reload.waitFor()
  await page.evaluate(() => { window.reject = ''; window.snapshot.level = 2 })
  await reload.click()
  await page.locator('#workspace-level-hint').filter({ hasText: 'Next open in project' }).waitFor()
  await page.evaluate(() => { window.snapshot = { revision: 'changed', level: 3 } })
  await select.selectOption('1')
  await page.getByText(/Couldn’t save workspace level/).waitFor()
  assert.ok(await select.isDisabled())
  assert.equal(await select.inputValue(), '2')
  await reload.click()
  await page.locator('#workspace-level-hint').filter({ hasText: 'Next open in project' }).waitFor()
  assert.equal(await select.inputValue(), '3')
  await select.selectOption('2')
  await click('Done')
  await active(4)
  await quick(b)
  await active(2)
  assert.deepEqual((await calls()).filter(([cmd]) => cmd.startsWith('save')), [
    ['save_workspace_level', { id: 'project', revision: 'v1', level: 1 }],
    ['save_workspace_level', { id: 'project', revision: 'changed', level: 2 }],
  ])
  assert.deepEqual(errors, [])
})

for (const operation of ['load', 'save']) {
  test('a late ' + operation + ' cannot cross grants or affect a standalone file', async t => {
    const { page, click, key, editor, select, active, switchRoot, errors } = await project(t)
    await page.evaluate(operation => { window.hold = operation + '_workspace_level' }, operation)
    await key('Control+p')
    await page.getByRole('option').first().waitFor()
    await key('Escape')
    if (operation === 'save') {
      await click('Reading')
      await select.selectOption('1')
      await click('Done')
    }
    await page.waitForFunction(() => !!window.finishLevel)
    await switchRoot()
    await page.evaluate(() => window.finishLevel({ revision: 'stale', level: 1 }))
    await click('Reading')
    assert.equal(await select.inputValue(), '3')
    await click('Done')
    await key('Control+o')
    await editor.waitFor()
    await active(4)
    await key('Control+p')
    await page.getByRole('option', { name: a }).click()
    await page.getByLabel('/next/' + a, { exact: true }).waitFor()
    await active(3)
    assert.deepEqual(errors, [])
  })
}

test('pins, history and explicit search targets take precedence over the folder default', async t => {
  const { page, editor, key, click, active, pin, toggle, errors } = await project(t, 1)
  async function quick(path) {
    await key('Control+p')
    await page.getByRole('option', { name: path, exact: true }).click()
    await page.getByLabel('/project/' + path, { exact: true }).waitFor({ state: 'attached' })
    await active(1)
  }
  await quick(a)
  await click('Preview')
  await quick(b)
  await key('Control+k')
  await page.getByLabel('Search commands').fill('Previous workspace file')
  await key('Enter')
  await active(3)
  await toggle()
  await quick(b)
  await pin(a).click()
  await active(3)
  await quick(b)
  await key('Control+Shift+f')
  await page.getByRole('combobox').fill('Target')
  await key('Enter')
  await page.getByRole('option').first().click()
  await editor.waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'Target')
  assert.deepEqual(errors, [])
})

test('a pending save settles before opening, and global Reset leaves the override alone', async t => {
  const { page, quick, click, active, select, calls, errors } = await project(t, null)
  await quick(a)
  await active(4)
  await page.evaluate(() => { window.hold = 'save_workspace_level' })
  await click('Reading')
  await select.selectOption('2')
  await click('Done')
  await page.keyboard.press('Control+p')
  await page.getByRole('option', { name: b }).click()
  await page.getByText('Opening…', { exact: true }).first().waitFor()
  await page.evaluate(() => window.finishLevel({ revision: 'v2', level: 2 }))
  await active(2)
  await click('Reading')
  await click('Reset')
  assert.equal(await page.getByLabel('Default level').inputValue(), '3')
  assert.equal(await select.inputValue(), '2')
  await click('Done')
  assert.equal((await calls()).length, 2)
  assert.deepEqual(errors, [])
})
