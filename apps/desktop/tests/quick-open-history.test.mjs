import assert from 'node:assert/strict'
import test from 'node:test'
import { a, b, focused, setup } from './pinFixture.mjs'

async function project(t) {
  const app = await setup(t, 360)
  const { page, key } = app
  const dialog = page.getByRole('dialog', { name: 'Quick Open' })
  const input = dialog.getByRole('combobox')
  const options = dialog.getByRole('option')
  const paths = () => options.evaluateAll(rows => rows.map(row => row.ariaLabel))
  async function list() {
    await key('Control+p')
    await options.first().waitFor()
    assert.ok(await focused(input))
    return paths()
  }
  async function command(name) {
    await key('Control+k')
    await page.getByLabel('Search commands').fill(name)
    await page.getByRole('option').getByText(name, { exact: true }).waitFor()
    await key('Enter')
  }
  return { ...app, dialog, input, paths, list, command }
}

test('empty Quick Open promotes five eligible previous files without changing typed ties or scanning again', async t => {
  const { page, quick, list, input, paths, key, calls, editor, errors } = await project(t)
  const files = Array.from({ length: 9 }, (_, i) => 'file' + i + '.ts')
  await page.evaluate(files => {
    window.files = Object.fromEntries(files.map((path, i) => [path, 'const item = ' + i]))
  }, files)
  for (const file of files.slice(1)) await quick(file)
  await page.evaluate(() => { delete window.files['file7.ts'] })
  const before = await calls()
  const promoted = [6, 5, 4, 3, 2, 0, 1, 8].map(i => files[i])
  assert.deepEqual(await list(), promoted)
  await input.fill('file')
  assert.deepEqual(await paths(), files.filter(file => file !== 'file7.ts'))
  await input.fill('file1.ts')
  assert.deepEqual(await paths(), ['file1.ts'])
  await input.clear()
  assert.deepEqual(await paths(), promoted)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual((await calls()).slice(before.length), [['workspace_files', { id: 'project' }]])
  assert.deepEqual(errors, [])
})

test('keyboard selection restores a prior position and leaves forward visits out of the promoted group', async t => {
  const { page, quick, list, click, editor, calls, command, key, errors } = await project(t)
  const c = 'third.ts'
  await page.evaluate(path => { window.files[path] = 'const third = 3' }, c)
  await quick(a)
  await key('ArrowDown')
  await key('End')
  await key('ArrowLeft')
  await click('Preview')
  await quick(b)
  await quick(c)
  await page.evaluate(path => { window.files[path] += '\nconst fresh = 4' }, a)
  const before = await calls()
  assert.deepEqual(await list(), [b, a, c])
  await key('ArrowDown')
  await key('Enter')
  await editor.getByText('fresh', { exact: true }).waitFor()
  assert.ok(await focused(editor))
  assert.match(await editor.locator('.cm-activeLine').innerText(), /Moon/)
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '3')
  assert.deepEqual(await list(), [a, b, c])
  await key('Escape')
  await command('Next workspace file')
  await page.getByLabel('/project/' + b, { exact: true }).waitFor()
  await command('Next workspace file')
  await page.getByLabel('/project/' + c, { exact: true }).waitFor()
  assert.deepEqual((await calls()).slice(before.length), [
    ['workspace_files', { id: 'project' }],
    ['open_workspace_file', { id: 'project', relativePath: a }],
    ['workspace_files', { id: 'project' }],
    ['open_workspace_file', { id: 'project', relativePath: b }],
    ['open_workspace_file', { id: 'project', relativePath: c }],
  ])
  assert.deepEqual(errors, [])
})

test('cancel and failed opens keep the draft, dirty source and Quick Open selection', async t => {
  const { page, quick, list, key, click, editor, input, dialog, status, opens, errors } = await project(t)
  await quick(b)
  await quick(a)
  await page.keyboard.insertText('export ')
  await status('Unsaved')
  await key('F9')
  await click('New · L1')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this draft')
  assert.deepEqual(await list(), [b, a])
  await key('Enter')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.ok(await focused(input))
  assert.equal((await opens()).length, 2)
  await page.evaluate(() => { window.failure = 'Path excluded' })
  await key('Enter')
  await click('Discard and open…')
  await dialog.getByRole('alert').getByText(/Path excluded/).waitFor()
  assert.equal(await dialog.getByRole('option', { selected: true }).getAttribute('aria-label'), b)
  await key('Escape')
  assert.equal(await draft.inputValue(), 'Keep this draft')
  assert.ok(await focused(draft))
  assert.match(await editor.innerText(), /^export const Target/)
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('related suggestions and a replacement folder ignore the previous workspace order', async t => {
  const { page, quick, list, command, click, key, calls, errors } = await project(t)
  const colocated = 'src/main.test.ts'
  await page.evaluate(path => { window.files[path] = 'main()' }, colocated)
  await quick(b)
  await quick(a)
  assert.deepEqual(await list(), [b, a, colocated])
  await key('Escape')
  await command('Find related tests or source')
  const suggestions = page.getByRole('dialog', { name: 'Related tests or source' }).getByRole('option')
  await suggestions.first().waitFor()
  assert.deepEqual(await suggestions.evaluateAll(rows => rows.map(row => row.ariaLabel)), [colocated, b])
  await key('Escape')
  await key('Control+Shift+o')
  await page.evaluate(() => { window.root = { id: 'other', name: 'replacement' } })
  await click('Change folder…')
  await page.getByRole('dialog', { name: 'Browse folder' }).getByText('replacement', { exact: true }).waitFor()
  await key('Escape')
  assert.deepEqual(await list(), [a, b, colocated])
  await key('Enter')
  await page.getByLabel('/other/' + a, { exact: true }).waitFor()
  assert.deepEqual((await calls()).at(-1), ['open_workspace_file', { id: 'other', relativePath: a }])
  assert.deepEqual(errors, [])
})
