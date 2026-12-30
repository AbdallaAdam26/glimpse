import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'
import { setup } from './pinFixture.mjs'

const context = page => page.getByRole('complementary', { name: 'Context' })

test('folded Rust method previews exact attributes and optional docs and jumps to the signature', async t => {
  const docs = '/// Read <b>data</b> 🌙.'
  const source = [
    '#[allow(', '        unused_variables', '    )]', '    pub async fn read(&self) -> u32 {',
    '        if empty() { return 0; }', '        return fetch().await;', '    }',
  ].join('\r\n')
  const text = 'impl Meter {\n    ' + docs + '\r    ' + source + '\n}'
  const { page, editor, active, command, key, click, errors } = await openReader(t, '/tmp/lib.rs', text)
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  const panel = context(page)
  await panel.locator('.documentation').getByText('Read <b>data</b> 🌙.').waitFor()
  assert.equal(await panel.locator('.documentation b').count(), 0)
  await click('Preview context')
  const preview = panel.getByLabel('Selected source')
  assert.equal(await preview.textContent(), source)
  await panel.getByRole('checkbox', { name: /Attached documentation/ }).check()
  assert.equal(await preview.textContent(), docs + '\n\n' + source)
  assert.doesNotMatch(await editor.innerText(), /return fetch/)
  await click('Close preview')
  await click('Show read at line 6')
  assert.match(await active.innerText(), /pub async fn read/)
  await click('Show source evidence (6)')
  await click('guard if empty(), line 7')
  assert.match(await active.innerText(), /if empty/)
  assert.ok(await panel.getByRole('button', { name: 'Hide source evidence (6)' }).isVisible())
  await click('.await, line 8')
  assert.match(await active.innerText(), /return fetch/)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
})

test('Rust workspace evidence and call diagram track unsaved edits without unrelated analysis', async t => {
  const { page, quick, editor, key, click, calls, errors, status } = await setup(t)
  const text = '#[inline] pub fn run() {\n    use crate::fetch;\n    return fetch();\n}'
  await page.evaluate(text => { window.files = { 'lib.rs': text } }, text)
  await quick('lib.rs')
  await editor.waitFor(initialLoad)
  await key('F8')
  const panel = context(page)
  await panel.getByRole('button', { name: 'return fetch(), line 3' }).waitFor()
  assert.doesNotMatch(await panel.innerText(), /Peek|workspace callers|Definition/i)
  await click('Diagram')
  const graph = panel.getByRole('region', { name: 'Direct relationships for run' })
  await graph.getByRole('button', { name: 'call fetch' }).click()
  assert.doesNotMatch(await panel.innerText(), /Call path|Flow|Definition|import/)
  await click('Show source at line 3')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /return fetch/)
  await click('Evidence')
  await click('Preview context')
  const preview = panel.getByLabel('Selected source')
  assert.equal(await preview.textContent(), text)
  await editor.locator('.cm-activeLine').getByText('fetch', { exact: true }).dblclick()
  await page.keyboard.insertText('load')
  await status('Unsaved')
  await panel.getByRole('button', { name: 'call load, line 3' }).waitFor()
  assert.equal(await preview.count(), 0)
  assert.doesNotMatch(await panel.innerText(), /call fetch|Peek|workspace callers/i)
  await click('Since last save')
  const comparison = panel.getByRole('region', { name: 'Since last save' })
  await comparison.getByRole('button', { name: 'Added call load, current line 3' }).waitFor()
  await comparison.getByRole('button', { name: 'Added return load(), current line 3' }).waitFor()
  const removed = comparison.getByRole('list', { name: 'Removed · Saved' })
  assert.match(await removed.innerText(), /return fetch\(\)[\s\S]*Saved L3/)
  assert.equal(await removed.getByRole('button').count(), 0)
  await click('Since last save')
  await click('Preview context')
  assert.equal(await preview.textContent(), text.replace('fetch()', 'load()'))
  await click('Diagram')
  await graph.getByRole('button', { name: 'call load' }).waitFor()
  assert.equal(await graph.getByRole('button', { name: 'call fetch' }).count(), 0)
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_workspace', 'workspace_files', 'open_workspace_file'])
  assert.deepEqual(errors, [])
})

test('Rust preview rejects stale signature, line, extra items and signatures inside attribute strings', async t => {
  const { page } = await openReader(t, '/tmp/lib.rs', 'fn read() {}')
  const results = await page.evaluate(async () => {
    const { manifest } = await import('/src/context/preview/manifest.ts')
    const check = (source, line = 1, filename = 'lib.rs') => {
      const endLine = source.split('\n').length
      const range = { kind: 'block', from: 0, to: source.length, line: 1, endLine }
      return !!manifest(source, { signature: 'fn read()', line, endLine, revision: 1, sourceRanges: [range] }, filename)
    }
    const valid = '#[inline] fn read() {}'
    return [
      check(valid), check(valid, 1, 'file.ts'), check('#[inline]\nfn read() {}'),
      check('#[inline] fn write() {}'), check(valid + ' fn extra() {}'),
      check('#[doc = "fn read()"] fn other() {}'),
    ]
  })
  assert.deepEqual(results, [true, false, false, false, false, false])
})

test('Rust summary opens source insights, follows edits and clears outside a function', async t => {
  const text = 'fn read(done: bool) {\n    if done { return; }\n    load();\n}\nstruct Empty;'
  const { page, editor, key, active, errors } = await openReader(t, '/tmp/lib.rs', text)
  const summary = page.locator('.block-summary button')
  await summary.getByText(/done/).waitFor()
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await summary.focus()
  await key('Enter')
  const panel = context(page)
  await panel.getByRole('button', { name: /Block summary .*done.*line 2/ }).click()
  assert.match(await active.innerText(), /if done/)
  await panel.getByText('Strengths').click()
  await panel.getByRole('button', { name: /Strength .*load.*line 3/ }).click()
  assert.match(await active.innerText(), /load\(\)/)
  await editor.getByText('done', { exact: true }).last().dblclick()
  await page.keyboard.insertText('finished')
  await panel.getByRole('button', { name: /Block summary .*finished.*line 2/ }).waitFor()
  await editor.getByText('Empty', { exact: true }).click()
  await panel.getByText(/Place the caret in a Rust function or method/).waitFor()
  assert.equal(await panel.getByRole('button', { name: /Block summary|Diagram|Preview context/ }).count(), 0)
  assert.deepEqual(errors, [])
})
