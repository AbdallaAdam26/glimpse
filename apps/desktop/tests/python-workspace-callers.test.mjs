import assert from 'node:assert/strict'
import test from 'node:test'
import { callerWorkspace } from './callerWorkspace.mjs'

const current = 'pkg/helpers.py'
const path = '/project/' + current
const target = [
  'def foo(value):',
  '    return value',
  '',
  '@wrap',
  'def decorated(): pass',
  '',
  'class Reader:',
  '    def method(self): pass',
  '',
  'def outer():',
  '    def nested(): pass',
  '    return nested()',
].join('\n')
const alias = 'pkg/client.py'
const prefix = '    return "🌙", bar(1), '
const caller = 'from .helpers import foo as bar\r\ndef run():\r\n' + prefix + 'bar(2)'
const direct = 'from .helpers import foo\ndef run(): return foo(3)'
const verified = relativePath => ({ id: 'root', path, relativePath, specifier: '.helpers' })

async function setup(t, width = 1100) {
  const app = await callerWorkspace(t, width, current, {
    [current]: target,
    [alias]: caller,
    'pkg/direct.py': direct,
    'pkg/blocked.py': direct,
    'pkg/other.py': caller.replace('.helpers', '.different'),
    'pkg/shadow.py': 'from .helpers import foo as bar\ndef run(bar): return bar(0)',
    'pkg/noncall.py': 'from .helpers import foo\ndef run(): return obj.foo(), foo',
    'pkg/external.py': direct.replace('.helpers', 'external'),
    'pkg/nested/file.py': direct,
    'pkg2/client.py': direct,
    'pkg/stub.pyi': direct,
    'pkg/web.ts': 'import { foo } from "./helpers"; foo()',
    'root.py': direct,
  }, '.helpers', alias)
  await app.page.evaluate(() => { window.denied = 'pkg/blocked.py' })
  const group = app.results.getByRole('group', { name: alias })
  return { ...app, group }
}

test('Python checks distinct sibling sources on demand and opens the exact UTF-16 alias by keyboard', async t => {
  const { page, key, find, requests, results, group, errors } = await setup(t, 360)
  assert.deepEqual(await requests('search_workspace'), [])
  assert.deepEqual(await requests('peek_workspace_file'), [])
  await find.press('Enter')
  await results.getByText(/3 verified calls.*Sibling .py files only/).waitFor()
  assert.deepEqual(await requests('search_workspace'), [{ id: 'root', query: 'foo', callerFor: current }])
  assert.deepEqual((await requests('peek_workspace_file')).map(file => file.relativePath),
    [alias, 'pkg/direct.py', 'pkg/blocked.py', 'pkg/other.py', 'pkg/shadow.py', 'pkg/noncall.py', 'pkg/external.py'])
  assert.deepEqual(await requests('verify_workspace_import'), [alias, 'pkg/direct.py', 'pkg/blocked.py'].map(verified))
  assert.equal(await results.getByRole('group').count(), 2)
  assert.equal(await results.getByRole('group', { name: 'pkg/direct.py' }).locator('mark').innerText(), 'foo')
  assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth))
  const site = group.locator('.source-link').last()
  assert.equal(await site.locator('mark').innerText(), 'bar')
  assert.equal(await site.locator('small').innerText(), 'L3:' + (prefix.length + 1))
  await site.focus()
  await key('Enter')
  await page.getByLabel('/project/' + alias, { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'bar')
  assert.deepEqual(await requests('open_workspace_caller'), [{ ...verified(alias), reviewed: caller }])
  assert.deepEqual(errors, [])
})

test('Python reference rereads the caller, checks binding and position, and revalidates the sibling on refresh', async t => {
  const { page, find, requests, group, errors } = await setup(t)
  await find.click()
  const link = group.getByRole('button', { name: /Open in reference/ }).last()
  await link.press('Space')
  const pane = page.getByRole('region', { name: 'Read-only reference' })
  const reference = pane.locator('.cm-content')
  await reference.waitFor()
  await page.waitForFunction(() => {
    const selection = getSelection()
    return !selection.isCollapsed && document.querySelector('#reference .cm-content')?.contains(selection.anchorNode)
  })
  assert.equal(await page.evaluate(() => getSelection().toString()), 'bar')
  assert.equal(await page.evaluate(() => {
    const selection = getSelection().getRangeAt(0)
    const before = document.createRange()
    before.selectNodeContents(selection.startContainer.parentElement.closest('.cm-line'))
    before.setEnd(selection.startContainer, selection.startOffset)
    return before.toString()
  }), prefix)
  assert.deepEqual(await requests('read_workspace_reference'), [{ id: 'root', path, relativePath: alias }])
  assert.deepEqual((await requests('verify_workspace_import')).at(-1), verified(alias))
  await page.evaluate(alias => { window.sources[alias] = window.sources[alias].replace('.helpers', '.different') }, alias)
  await pane.getByRole('button', { name: 'Refresh' }).click()
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  assert.equal((await requests('verify_workspace_import')).length, 4)
  await page.evaluate(({ alias, caller }) => { window.sources[alias] = caller; window.denied = alias }, { alias, caller })
  await pane.getByRole('button', { name: 'Refresh' }).click()
  await pane.getByRole('alert').waitFor()
  assert.equal((await requests('verify_workspace_import')).length, 5)
  assert.equal(await reference.count(), 0)
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})

test('Python caller lookup rejects decorated, method and nested targets and cancels pending verification on edits', async t => {
  const { page, editor, panel, find, results, requests, status, click, errors } = await setup(t)
  for (const name of ['decorated', 'method', 'nested']) {
    await editor.getByText(name, { exact: true }).first().click()
    await panel.getByRole('button', { name: new RegExp('Show ' + name + ' at line') }).waitFor()
    assert.equal(await find.count(), 0)
  }
  await editor.getByText('foo', { exact: true }).click()
  await page.evaluate(() => { window.hold = 'verify_workspace_import' })
  await find.click()
  await page.waitForFunction(() => window.pending.length > 0)
  await editor.focus()
  await page.keyboard.press('End')
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await page.evaluate(() => { window.hold = ''; window.pending.shift()() })
  assert.equal(await find.count(), 0)
  assert.equal(await results.count(), 0)
  await click('Undo')
  await find.waitFor()
  assert.equal((await requests('peek_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})
