import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const path = '/tmp/lib.rs'
const original = [
  'impl Other { fn read(&self) { unrelated(); } }',
  'impl Reader for Café {', '    #[inline]', '    fn read(&self) {', '        before();', '    }', '}',
].join('\r\n')

async function setup(t) {
  const app = await openReader(t, path, original)
  const panel = app.page.getByRole('complementary', { name: 'Context' })
  const toggle = panel.getByRole('button', { name: 'Since last save' })
  const result = panel.getByRole('region', { name: 'Since last save' })
  const added = result.getByRole('list', { name: 'Added · Current' })
  const removed = result.getByRole('list', { name: 'Removed · Saved' })
  await app.editor.getByText('before', { exact: true }).click()
  await app.key('F8')
  await panel.getByRole('button', { name: 'call before, line 5' }).waitFor()
  assert.equal(await toggle.count(), 0)
  return { ...app, panel, toggle, result, added, removed }
}

test('Rust F8 compares a folded method, jumps to added evidence and updates the baseline on save and undo', async t => {
  const { page, editor, active, key, click, command, panel, toggle, added, removed, status, calls, errors } = await setup(t)
  await editor.getByText('before', { exact: true }).dblclick()
  await page.keyboard.insertText('after')
  await status('Unsaved')
  await click('Show read at line 4')
  await command('Summary')
  await editor.locator('.glimpse-fold').first().waitFor()
  assert.doesNotMatch(await editor.innerText(), /after\(/)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.focus()
  await key('Space')
  const target = added.getByRole('button', { name: 'Added call after, current line 5' })
  await target.waitFor()
  assert.match(await removed.innerText(), /before[\s\S]*Saved L5/)
  assert.equal(await removed.locator('button, a, [tabindex]').count(), 0)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Tab')
  assert.ok(await target.evaluate(el => el === document.activeElement))
  await key('Enter')
  assert.match(await active.innerText(), /after\(\)/)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(await calls(), [['open_file', {}]])
  await key('Control+s')
  await status('Saved')
  await toggle.waitFor({ state: 'detached' })
  assert.deepEqual((await calls()).at(-1), ['save_file', { path, original, text: original.replace('before()', 'after()') }])
  await click('Undo')
  await status('Unsaved')
  await toggle.click()
  await added.getByRole('button', { name: 'Added call before, current line 5' }).waitFor()
  assert.match(await removed.innerText(), /after[\s\S]*Saved L5/)
  await click('Redo')
  await status('Saved')
  await toggle.waitFor({ state: 'detached' })
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_file', 'save_file'])
  assert.deepEqual(errors, [])
})

test('Rust F8 distinguishes moved evidence from renamed, duplicate, unsupported and partial targets', async t => {
  const { page, key, editor, toggle, result, calls, errors } = await setup(t)
  async function compare(source, token = 'after') {
    await editor.focus()
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(source)
    await editor.getByText(token, { exact: true }).first().click()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    await toggle.click()
  }
  const method = 'fn read(&self) { after(); }'
  const changed = 'impl Reader for Café { ' + method + ' }'
  await compare(changed)
  await result.getByRole('button', { name: 'Added call after, current line 1' }).waitFor()
  assert.match(await result.innerText(), /before[\s\S]*Saved L5/)
  await compare(changed.replace('after', 'before'), 'before')
  await result.getByText('No added or removed source evidence in this block.').waitFor()
  assert.equal(await result.getByRole('list').count(), 0)
  for (const source of [
    changed.replace('Café', 'Cafe'), changed.replace('Reader', 'Writer'), changed + '\n' + changed,
    changed.replace('Café', '&Café'), changed.replace('after();', 'after();'.repeat(33)),
  ]) {
    await compare(source)
    await result.getByText('Can’t compare this block with the saved version.').waitFor()
    assert.equal(await result.getByRole('button').count(), 0)
    assert.equal(await result.getByRole('list').count(), 0)
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
