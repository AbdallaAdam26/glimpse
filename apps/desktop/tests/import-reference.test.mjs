import assert from 'node:assert/strict'
import test from 'node:test'
import { openReferenceWorkspace, source, definition, path } from './referenceFixture.mjs'

const command = 'peek_workspace_import'
const target = { relativePath: 'lib.ts', text: definition }
const call = primary => primary.getByText('work', { exact: true }).last()
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))

test('F12 uses the edited import and keeps folds, caret and undo across a reference visit', async t => {
  const text = source.replace('./lib', './old') + '\nfunction hidden() {\n  return 99\n}'
  const { page, key, click, primary, reference, requests, selected, status, refresh, errors } =
    await openReferenceWorkspace(t, 960, 'api.ts', text, target)
  await primary.getByText('hidden', { exact: true }).click()
  await key('F6')
  await key('Space')
  await key('Escape')
  await primary.locator('.glimpse-fold').waitFor()
  await key('ControlOrMeta+Home')
  await key('Shift+End')
  await page.keyboard.insertText(source.split('\n')[0])
  await status('Unsaved')
  await call(primary).click()
  await key('End')
  for (let i = 0; i < 6; i++) await key('ArrowLeft')
  const folded = await primary.innerText()
  assert.doesNotMatch(folded, /return 99/)
  assert.deepEqual(await requests(command), [])
  await key('F12')
  assert.equal(await selected(), 'helper')
  assert.equal(await reference.innerText(), definition)
  assert.deepEqual(await requests(command), [{ id: 'root', fromPath: path, specifier: './lib' }])
  await page.evaluate(() => { window.definition.text = '// newer\n' + window.definition.text })
  await refresh()
  await reference.getByText('// newer').waitFor()
  assert.equal(await selected(), 'helper')
  await click('Close reference')
  assert.equal(await primary.innerText(), folded)
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'r')
  await key('ControlOrMeta+z')
  await status('Saved')
  assert.match(await primary.innerText(), /\.\/old/)
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.deepEqual(await requests('save_file'), [])
  assert.deepEqual(errors, [])
})

test('F12 keeps the last verified reference on failure and cannot reopen it after close', async t => {
  const { page, primary, reference, pane, key, selected, requests, errors } =
    await openReferenceWorkspace(t, 720, 'api.ts', source, target)
  await call(primary).click()
  await key('F12')
  assert.equal(await selected(), 'helper')
  const previous = await reference.elementHandle()
  await call(primary).click()
  for (const response of [null, { ...target, text: 'export function other() {}' }, { ...target, relativePath: '../lib.ts' }]) {
    await page.evaluate(value => { window.definition = value }, response)
    await key('F12')
    await settle(page)
    assert.ok(await previous.evaluate(node => node.isConnected))
    assert.equal(await reference.innerText(), definition)
  }
  await page.evaluate(({ target, command }) => { window.definition = target; window.delay = command }, { target, command })
  await key('F12')
  await page.waitForFunction(() => !!window.release)
  await pane.getByRole('button', { name: 'Close reference' }).evaluate(button => button.click())
  await page.evaluate(() => window.release())
  await settle(page)
  assert.equal(await pane.count(), 0)
  assert.equal((await requests(command)).length, 5)
  assert.deepEqual(errors, [])
})

test('local F12 and Shift+F12 stay in source and Escape, selection or edits cancel a pending import', async t => {
  const text = source.replace('export function', 'function local() { return 1 }\nexport function').replace('return work()', 'return local() + work()')
  const { page, primary, pane, key, requests, errors } = await openReferenceWorkspace(t, 980, 'api.ts', text, target)
  const active = primary.locator('.cm-activeLine')
  await primary.getByText('local', { exact: true }).last().click()
  await key('F12')
  assert.match(await active.innerText(), /function local/)
  await key('Shift+F12')
  assert.match(await active.innerText(), /return local/)
  assert.deepEqual(await requests(command), [])
  await page.evaluate(cmd => { window.delay = cmd }, command)
  for (const action of ['Escape', 'Shift+ArrowRight', 'Space']) {
    await call(primary).click()
    await key('F12')
    await page.waitForFunction(() => !!window.release)
    await key(action)
    await page.evaluate(() => { window.release(); delete window.release })
    await settle(page)
    assert.equal(await pane.count(), 0)
  }
  assert.equal((await requests(command)).length, 3)
  assert.deepEqual(errors, [])
})

for (const [file, text, name, relativePath, body, symbol] of [
  ['pkg/main.py', 'from .lib import helper as work\ndef start():\n    return work()', 'work', 'pkg/lib.py', 'def helper():\n    return 7', 'helper'],
  ['src/main.rs', 'mod helper;\nuse self::helper::run;\nfn start() { run(); }', 'run', 'src/helper.rs', 'pub fn run() {}', 'run'],
]) {
  test(file + ' opens the sibling declaration in the narrow read-only pane', async t => {
    const { primary, pane, key, selected, reference, errors } = await openReferenceWorkspace(t, 360, file, text, { relativePath, text: body })
    await primary.getByText(name, { exact: true }).last().click()
    await key('F12')
    assert.equal(await selected(), symbol)
    assert.equal(await reference.innerText(), body)
    assert.equal(await reference.getAttribute('contenteditable'), 'false')
    await pane.getByText(relativePath, { exact: true }).waitFor()
    assert.deepEqual(errors, [])
  })
}

test('an older F12 response cannot replace a newer reference', async t => {
  const { page, primary, key, reference, selected, requests, errors } =
    await openReferenceWorkspace(t, 900, 'api.ts', source, target)
  await page.evaluate(cmd => { window.delay = cmd }, command)
  await call(primary).click()
  await key('F12')
  await page.waitForFunction(() => !!window.release)
  await page.evaluate(() => { window.delay = null })
  await key('F12')
  assert.equal(await selected(), 'helper')
  await page.evaluate(() => {
    window.definition.text = 'export function helper() { return 0 }'
    window.release()
  })
  await settle(page)
  assert.equal(await reference.innerText(), definition)
  assert.equal((await requests(command)).length, 2)
  assert.deepEqual(errors, [])
})
