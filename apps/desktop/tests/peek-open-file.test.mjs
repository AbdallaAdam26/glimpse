import assert from 'node:assert/strict'
import test from 'node:test'
import { a, focused, setup } from './pinFixture.mjs'

const target = 'src/lib.ts'
const source = "import { helper } from './lib'\nexport function run() { return helper() }"

async function workspace(t, width = 1080) {
  const app = await setup(t, width)
  const { page, quick, key, editor, click } = app
  await page.evaluate(({ a, target, source }) => {
    window.files[a] = source
    window.files[target] = 'const n = 1\nexport function helper() { return n }'
    window.modulePath = target
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'resolve_workspace_imports') return [target]
      if (cmd !== 'peek_workspace_import') return invoke(cmd, args)
      window.calls.push([cmd, args])
      const relativePath = args.reexport ? 'src/implementation.ts' : window.modulePath
      const result = { relativePath, text: window.files[args.reexport ? relativePath : target] }
      if (window.hold) await new Promise(resolve => { window.release = resolve })
      return result
    }
  }, { a, target, source })
  await quick(a)
  await editor.getByText('run', { exact: true }).click()
  const peek = page.getByRole('region', { name: 'Imported source' })
  const open = peek.getByRole('button', { name: /^Open file ·/ })
  async function show() {
    await key('F8')
    await click('Peek helper')
  }
  async function command(name) {
    await key('Control+k')
    await page.getByRole('combobox', { name: 'Search commands' }).fill(name)
    await page.getByRole('option').getByText(name, { exact: true }).waitFor()
    await key('Enter')
  }
  const panel = page.getByRole('complementary', { name: 'Context' })
  return { ...app, peek, open, show, command, panel }
}

test('Peek opens only on request, falls back to a normal open when the export disappears and preserves read-only workspace history', async t => {
  const { page, command, key, editor, show, peek, open, opens, panel, errors } = await workspace(t, 320)
  await command('Enable read-only mode')
  await page.getByRole('button', { name: 'Read-only · Enable editing' }).waitFor()
  await show()
  await peek.getByText('export function helper() { return n }').waitFor()
  assert.equal((await opens()).length, 1)
  assert.equal(await open.getAttribute('aria-label'), 'Open file · ' + target)
  assert.ok(await peek.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await peek.getByRole('button', { name: /Open in reference/ }).focus()
  await key('Tab')
  assert.ok(await focused(open))
  await page.evaluate(path => { window.files[path] = 'const fresh = 2\nconst next = 3' }, target)
  await key('Enter')
  await editor.getByText('fresh', { exact: true }).waitFor()
  assert.equal(await editor.locator('.cm-activeLine').innerText(), 'const fresh = 2')
  assert.equal(await panel.count(), 0)
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.ok(await focused(editor))
  await command('Previous workspace file')
  await editor.getByText('run', { exact: true }).waitFor()
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function run/)
  assert.deepEqual((await opens()).map(([, args]) => args), [a, target, a].map(relativePath => ({ id: 'project', relativePath })))
  assert.deepEqual(errors, [])
})

test('cancel and a rejected stale path retain edits, note draft and the resolved Peek', async t => {
  const { page, key, editor, click, status, show, open, opens, errors } = await workspace(t)
  await key('End')
  await page.keyboard.insertText(' // unsaved')
  await status('Unsaved')
  await editor.getByText('run', { exact: true }).click()
  await key('F9')
  await click('New · L2')
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep the draft')
  await key('Escape')
  await show()
  await open.press('Enter')
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.equal((await opens()).length, 1)
  assert.ok(await focused(open))
  await page.evaluate(() => { window.delay = true; window.failure = 'Path excluded' })
  await open.press('Enter')
  await click('Discard and open…')
  await page.waitForFunction(() => !!window.finish)
  assert.ok(await page.locator('.peek-links button[aria-label^="Open file"]').isDisabled())
  await key('Control+o')
  await page.evaluate(() => window.finish())
  await page.getByRole('alert').getByText(/src\/lib.ts.*Path excluded/).waitFor()
  assert.ok(await open.isEnabled())
  assert.ok(await focused(open))
  assert.equal((await opens()).length, 2)
  assert.equal(await editor.innerText(), source + ' // unsaved')
  await status('Unsaved')
  await click('Notes')
  assert.equal(await draft.inputValue(), 'Keep the draft')
  assert.deepEqual(errors, [])
})

test('missing, same-file and superseded Peek results cannot open a file', async t => {
  const { page, editor, click, key, show, peek, open, opens, errors } = await workspace(t)
  await page.evaluate(path => { window.files[path] = 'export const other = 2' }, target)
  await show()
  await peek.getByText(/No matching definition/).waitFor()
  assert.equal(await open.count(), 0)
  await click('Peek helper')
  await page.evaluate(({ a, target }) => {
    window.files[target] = 'export function helper() {}'
    window.modulePath = a
  }, { a, target })
  await click('Peek helper')
  await peek.getByText('export function helper() {}').waitFor()
  assert.equal(await open.count(), 0)
  await click('Peek helper')
  await page.evaluate(path => { window.modulePath = path; window.hold = true }, target)
  await click('Peek helper')
  await page.waitForFunction(() => !!window.release)
  await editor.focus()
  await key('ControlOrMeta+Home')
  await peek.waitFor({ state: 'hidden' })
  await page.evaluate(() => window.release())
  await page.getByText(/Place the caret in/).waitFor()
  assert.equal(await open.count(), 0)
  assert.equal((await opens()).length, 1)
  assert.deepEqual(errors, [])
})

test('Dependencies opens the displayed re-export destination rather than the forwarding module', async t => {
  const { page, key, click, open, opens, editor, errors } = await workspace(t)
  await page.evaluate(path => {
    window.files[path] = "export { helper } from './implementation'"
    window.files['src/implementation.ts'] = 'export function helper() { return 42 }'
  }, target)
  await key('F8')
  await click('Diagram')
  await click('Dependencies')
  await page.getByRole('region', { name: 'Dependencies for run' }).getByRole('button', { name: /helper/ }).press('Enter')
  await click('Peek')
  await open.waitFor()
  assert.equal(await open.getAttribute('aria-label'), 'Open file · src/implementation.ts')
  assert.equal((await opens()).length, 1)
  await open.press('Enter')
  await page.getByLabel('/project/src/implementation.ts', { exact: true }).waitFor()
  assert.equal(await editor.innerText(), 'export function helper() { return 42 }')
  assert.deepEqual((await opens()).at(-1)[1], { id: 'project', relativePath: 'src/implementation.ts' })
  assert.deepEqual(errors, [])
})

test('fresh resolution skips decoys and preserves the pinned level and both workspace visits', async t => {
  const { page, editor, quick, key, command, click, toggle, show, open, calls, panel, errors } = await workspace(t)
  await quick(target)
  await click('Preview')
  await toggle()
  await quick(a)
  await editor.getByText('run', { exact: true }).click()
  await command('Enable read-only mode')
  await show()
  await open.waitFor()
  const fresh = [
    "import { load } from './store'",
    "const example = 'function helper() {}'",
    'export function other() {} export function helper() { return load() }',
  ].join('\r\n')
  await page.evaluate(({ target, fresh }) => {
    window.files[target] = fresh
    window.delay = true
  }, { target, fresh })
  async function finishOpen(from, to) {
    await page.waitForFunction(() => typeof window.finish === 'function')
    await page.getByLabel('/project/' + from, { exact: true }).waitFor()
    await page.evaluate(() => {
      window.finish()
      window.finish = undefined
    })
    await page.getByLabel('/project/' + to, { exact: true }).waitFor()
  }

  const before = (await calls()).length
  await open.press('Enter')
  await finishOpen(a, target)
  const active = editor.locator('.cm-activeLine')
  await active.getByText('helper', { exact: true }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '3')
  await panel.getByRole('button', { name: 'Show helper at line 3' }).waitFor()
  await panel.getByRole('button', { name: 'call load, line 3' }).waitFor()
  assert.ok(await focused(editor))
  await click('Close context')
  await command('Previous workspace file')
  await finishOpen(target, a)
  await active.getByText('run', { exact: true }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await panel.count(), 0)
  await key('F8')
  await page.getByRole('button', { name: 'Show run at line 2' }).waitFor()
  await click('Close context')
  await command('Next workspace file')
  await finishOpen(a, target)
  await active.getByText('helper', { exact: true }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await panel.count(), 0)
  await key('F8')
  await page.getByRole('button', { name: 'Show helper at line 3' }).waitFor()
  assert.deepEqual((await calls()).slice(before), [target, a, target].map(relativePath =>
    ['open_workspace_file', { id: 'project', relativePath }]))
  assert.deepEqual(errors, [])
})

test('an ambiguous export in fresh source opens normally without choosing either declaration', async t => {
  const { page, editor, show, open, panel, errors } = await workspace(t)
  await show()
  await open.waitFor()
  await page.evaluate(path => {
    window.files[path] = 'const start = 0\nexport function helper() {}\nexport function helper() {}'
  }, target)
  await open.press('Enter')
  await editor.getByText('start', { exact: true }).waitFor()
  assert.equal(await editor.locator('.cm-activeLine').innerText(), 'const start = 0')
  assert.equal(await panel.count(), 0)
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('a narrow Peek follows the current function at the active reading level without extra reads', async t => {
  const { page, key, editor, show, open, panel, click, calls, errors } = await workspace(t, 320)
  await click('Summary')
  await show()
  await open.waitFor()
  const before = (await calls()).length
  await open.press('Enter')
  await page.getByLabel('/project/' + target, { exact: true }).waitFor()
  await panel.getByRole('button', { name: 'Show helper at line 2' }).waitFor()
  assert.ok(await focused(editor))
  assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.ok(await editor.evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector('#context').getBoundingClientRect().top))
  await key('F8')
  assert.ok(await panel.evaluate(el => el.contains(document.activeElement)))
  await key('Escape')
  assert.ok(await focused(editor))
  assert.equal(await panel.count(), 0)
  assert.deepEqual((await calls()).slice(before), [['open_workspace_file', { id: 'project', relativePath: target }]])
  assert.deepEqual(errors, [])
})

test('a fresh non-function export does not open Context now or when moving to a different function', async t => {
  const { page, key, editor, show, open, panel, errors } = await workspace(t)
  await show()
  await open.waitFor()
  await page.evaluate(path => {
    window.files[path] = 'export const helper = 4\nexport function unrelated() { return helper }'
  }, target)
  await open.press('Enter')
  await editor.getByText('unrelated', { exact: true }).waitFor()
  assert.equal(await panel.count(), 0)
  await key('ArrowDown')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function unrelated/)
  assert.equal(await panel.count(), 0)
  assert.deepEqual(errors, [])
})
