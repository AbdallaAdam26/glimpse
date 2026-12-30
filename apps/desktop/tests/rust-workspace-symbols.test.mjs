import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad } from './fixture.mjs'
import { symbolWorkspace } from './workspaceSymbolFixture.mjs'

const prefix = '\t/* 🌙 */ pub fn '
const name = 'café_记录'
const rust = {
  relativePath: 'src/lib.rs',
  text: ['struct Meter;', 'impl Meter {', prefix + name + '(&self) -> u32 { 1 }', '}'].join('\r\n'),
}
const usage = {
  relativePath: 'src/usage.rs',
  text: [
    'use crate::café_记录;',
    '// fn café_记录() {}',
    'const SAMPLE: &str = r#"fn café_记录() {}"#;',
    'fn run() { café_记录(); }',
  ].join('\n'),
}

test('Rust workspace search selects a Unicode method and excludes imports, calls, comments and strings', async t => {
  const { page, key, dialog, input, options, calls, editor, errors } = await symbolWorkspace(t, [usage, rust], 360)
  await key('Control+k')
  await page.getByRole('combobox').fill('Rust')
  await page.getByRole('option', { name: /Find Workspace Symbols/ }).click()
  await dialog.getByText(/On disk.*Rust.*Case-sensitive/).waitFor()
  await input.fill('记录')
  await key('Enter')
  await dialog.getByText('1 symbol', { exact: true }).waitFor()
  assert.equal(await options.count(), 1)
  assert.equal(await options.locator('code').innerText(), name)
  assert.match(await options.innerText(), new RegExp('method.*src/lib.rs.*L3 · Col ' + (prefix.length + 1), 's'))
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Enter')
  await editor.waitFor(initialLoad)
  assert.equal(await page.evaluate(() => getSelection().toString()), name)
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: 'Show ' + name + ' at line 3' }).waitFor()
  assert.equal(await panel.getByRole('button', { name: 'Diagram' }).count(), 0)
  assert.deepEqual(await calls(), [
    ['open_workspace', {}], ['workspace_symbol_candidates', { id: 'root', query: '记录' }],
    ['open_workspace_file', { id: 'root', relativePath: rust.relativePath }],
  ])
  assert.deepEqual(errors, [])
})

test('a Rust declaration moved after search reports a stale target without selecting another occurrence', async t => {
  const { page, key, editor, search, errors } = await symbolWorkspace(t, [rust])
  await search('café')
  await page.evaluate(() => { window.symbols.files[0].text = '\n' + window.symbols.files[0].text })
  await key('Enter')
  await page.getByText(/no longer matches/).waitFor()
  assert.match(await editor.innerText(), /café_记录/)
  assert.equal(await page.evaluate(() => getSelection().toString()), '')
  await search('café')
  await key('Enter')
  await page.waitForFunction(name => getSelection().toString() === name, name)
  assert.deepEqual(errors, [])
})
