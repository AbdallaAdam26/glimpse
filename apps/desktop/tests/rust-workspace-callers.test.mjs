import assert from 'node:assert/strict'
import test from 'node:test'
import { callerWorkspace } from './callerWorkspace.mjs'

const current = 'src/helper.rs'
const path = '/project/' + current
const main = 'src/main.rs'
const specifier = 'self::helper'
const target = 'pub fn run() {}\nfn private() {}'
const prefix = 'fn start() { "🌙";\t'
const caller = 'mod helper;\r\nuse self::helper::run;\r\n' + prefix + 'run(); }'
const verified = relativePath => ({ id: 'root', path, relativePath, specifier })

function setup(t, files = {}, width = 1100) {
  return callerWorkspace(t, width, current, { [current]: target, [main]: caller, ...files }, specifier, main)
}

test('Rust checks only distinct sibling entry files on demand and opens the verified UTF-16 call', async t => {
  const { page, results, find, requests, errors } = await setup(t, {
    'src/lib.rs': caller.replaceAll('helper', 'other'),
    'src/mod.rs': caller,
    'src/other.rs': caller,
    'src/MAIN.rs': caller,
    'src/other/mod.rs': caller,
    'src/nested/main.rs': caller,
    'src/other\\main.rs': caller,
    'src/../src/lib.rs': caller,
    'src2/main.rs': caller,
    'src/main.ts': caller,
    'main.rs': caller,
  }, 360)
  await page.evaluate(() => { window.denied = 'src/mod.rs' })
  assert.deepEqual(await requests('search_workspace'), [])
  assert.deepEqual(await requests('peek_workspace_file'), [])
  await find.press('Enter')
  await results.getByText(/1 verified call.*Sibling main.rs, lib.rs or mod.rs only/).waitFor()
  assert.deepEqual(await requests('search_workspace'), [{ id: 'root', query: 'run', callerFor: current }])
  assert.deepEqual((await requests('peek_workspace_file')).map(file => file.relativePath),
    [main, 'src/lib.rs', 'src/mod.rs'])
  assert.deepEqual(await requests('verify_workspace_import'), [verified(main), verified('src/mod.rs')])
  assert.equal(await results.getByRole('group').count(), 1)
  assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth))
  const site = results.getByRole('group', { name: main }).locator('.source-link')
  assert.equal(await site.locator('small').innerText(), 'L3:' + (prefix.length + 1))
  assert.equal(await site.locator('mark').innerText(), 'run')
  await site.press('Enter')
  await page.getByLabel('/project/' + main, { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'run')
  assert.deepEqual(await requests('open_workspace_caller'), [{ ...verified(main), reviewed: caller }])
  assert.deepEqual(errors, [])
})

test('Rust references recheck call position, import and native resolution without switching source', async t => {
  const { page, results, find, requests, errors } = await setup(t)
  await find.click()
  await results.getByRole('button', { name: /Open in reference/ }).press('Space')
  const pane = page.getByRole('region', { name: 'Read-only reference' })
  const editor = pane.locator('.cm-content')
  await page.waitForFunction(() => getSelection().toString() === 'run' &&
    document.querySelector('#reference .cm-content')?.contains(getSelection().anchorNode))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.equal(await editor.locator('.cm-activeLine').innerText(), prefix + 'run(); }')
  assert.deepEqual(await requests('read_workspace_reference'), [{ id: 'root', path, relativePath: main }])
  assert.deepEqual(await requests('verify_workspace_import'), [verified(main), verified(main)])
  const refresh = pane.getByRole('button', { name: 'Refresh' })
  for (const changed of ['\n' + caller, caller.replaceAll('helper', 'other')]) {
    await page.evaluate(({ main, changed }) => { window.sources[main] = changed }, { main, changed })
    await refresh.click()
    await pane.getByRole('alert').filter({ hasText: /target changed/ }).waitFor()
    assert.equal(await editor.count(), 0)
    assert.equal((await requests('verify_workspace_import')).length, 2)
  }
  await page.evaluate(({ main, caller }) => { window.sources[main] = caller; window.denied = main }, { main, caller })
  await refresh.click()
  await pane.getByRole('alert').waitFor()
  assert.equal((await requests('verify_workspace_import')).length, 3)
  assert.equal(await editor.count(), 0)
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})

test('Rust excludes aliases and attributes and catches a stale result on guarded open', async t => {
  const { page, results, find, requests, errors } = await setup(t, {
    'src/lib.rs': caller.replace('::run;', '::run as go;').replace('run()', 'go()'),
    'src/mod.rs': '#[path="other.rs"] ' + caller,
  })
  await find.click()
  await results.getByText(/Partial results/).waitFor()
  assert.deepEqual(await requests('verify_workspace_import'), [verified(main)])
  await page.evaluate(main => { window.sources[main] = window.sources[main].replace('run()', 'old()') }, main)
  await results.locator('.source-link').click()
  await page.getByText(/no longer matches/).waitFor()
  assert.deepEqual(errors, [])
})

test('a private Rust function and dirty source suppress lookup and edits invalidate pending verification', async t => {
  const { page, editor, panel, find, results, requests, status, click, errors } = await setup(t, { 'src/lib.rs': caller })
  await editor.getByText('private', { exact: true }).click()
  await panel.getByRole('button', { name: /Show private at line/ }).waitFor()
  assert.equal(await find.count(), 0)
  await editor.getByText('run', { exact: true }).click()
  await page.evaluate(() => { window.hold = 'verify_workspace_import' })
  await find.click()
  await page.waitForFunction(() => window.pending.length === 1)
  await editor.press('End')
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await page.evaluate(() => { window.hold = ''; window.pending.shift()() })
  assert.equal(await find.count(), 0)
  assert.equal(await results.count(), 0)
  await click('Undo')
  await find.waitFor()
  assert.equal(await results.count(), 0)
  assert.equal((await requests('peek_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})
