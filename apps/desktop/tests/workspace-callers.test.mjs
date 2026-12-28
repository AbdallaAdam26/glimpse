import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const target = 'export function run() { return 42 }\nfunction internal() { return 0 }\nexport const next = () => 5'
const path = '/project/lib.ts'
const importer = [
  'import { run as exec } from "../lib"',
  'function hidden(exec) { exec() }',
  '"🌙";\texec(); exec()',
  'const text = "<b>exec()</b>"',
].join('\r\n')

async function setup(t, width = 990) {
  const app = await start(t, target, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, editor, calls } = app
  await page.evaluate(({ target, importer }) => {
    window.sources = {
      'lib.ts': target,
      'src/app.ts': importer,
      'other.ts': 'import { run } from "./other"; run()',
      'shadow.ts': 'import { run } from "./lib"; function f(run) { run() }',
      'comment.ts': '// run()',
      'readme.md': 'run()',
    }
    window.pending = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace') && cmd !== 'load_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'open_workspace') return window.root ?? { id: 'root', name: 'project' }
      if (cmd === 'list_workspace') return { entries: [], truncated: false }
      if (cmd === 'workspace_files') return { files: ['lib.ts'], truncated: false }
      if (cmd === 'load_notes') return { revision: 'abc', notes: [] }
      if (cmd === 'open_workspace_file') {
        if (window.failOpen) throw 'Caller unavailable'
        return { path: '/project/' + args.relativePath, text: window.sources[args.relativePath] }
      }
      if (window.hold === cmd) await new Promise(resolve => window.pending.push(resolve))
      if (cmd === 'search_workspace') {
        if (window.failSearch) throw 'Workspace unavailable'
        const matches = (window.paths ?? [...Object.keys(window.sources), 'src/app.ts']).map(relativePath =>
          ({ relativePath, line: 1, column: 1, preview: 'search-only' }))
        return { matches, truncated: !!window.truncated, skipped: window.skipped ?? 0 }
      }
      if (cmd === 'peek_workspace_file') {
        const text = window.sources[args.relativePath]
        if (text === undefined) throw 'Unreadable'
        return { relativePath: args.relativePath, text }
      }
      if (cmd === 'verify_workspace_import') {
        if (window.verifyError) throw 'Cannot check'
        return args.specifier === '../lib'
      }
      throw Error(cmd)
    }
  }, { target, importer })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const find = panel.getByRole('button', { name: 'Find workspace callers' })
  const results = panel.getByRole('region', { name: 'Workspace callers' })
  const requests = async name => (await calls()).filter(([cmd]) => cmd === name).map(([, args]) => args)
  await key('Control+p')
  await page.getByRole('option').first().click()
  await editor.waitFor()
  await key('F8')
  await find.waitFor()
  return { ...app, panel, find, results, requests }
}

test('explicit lookup deduplicates files, verifies imports and opens the exact alias at its UTF-16 column', async t => {
  const { page, find, key, results, requests, editor, errors } = await setup(t, 360)
  assert.deepEqual(await requests('search_workspace'), [])
  assert.deepEqual(await requests('peek_workspace_file'), [])
  await find.focus()
  await key('Enter')
  await results.getByText(/2 verified calls/).waitFor()
  assert.deepEqual(await requests('search_workspace'), [{ id: 'root', query: 'run' }])
  assert.deepEqual((await requests('peek_workspace_file')).map(item => item.relativePath),
    ['src/app.ts', 'other.ts', 'shadow.ts', 'comment.ts'])
  assert.deepEqual(await requests('verify_workspace_import'), [
    { id: 'root', path, relativePath: 'src/app.ts', specifier: '../lib' },
    { id: 'root', path, relativePath: 'other.ts', specifier: './other' },
  ])
  assert.equal(await results.getByRole('group').count(), 1)
  assert.match(await results.innerText(), /src\/app.ts/)
  assert.doesNotMatch(await results.innerText(), /hidden|other.ts|shadow|comment|search-only/)
  assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth))
  const sites = results.getByRole('button', { name: /L3:/ })
  assert.equal(await sites.count(), 2)
  assert.equal(await sites.first().locator('code').textContent(), '"🌙";\texec(); exec()')
  assert.equal(await sites.last().locator('small').textContent(), 'L3:15')
  assert.equal(await sites.last().locator('mark').evaluate(el => el.previousSibling.textContent.length), 14)
  assert.ok(await results.evaluate(el => el.getBoundingClientRect().top < innerHeight))
  await sites.last().focus()
  await key('Enter')
  await page.locator('.cm-content[aria-label="/project/src/app.ts"]').waitFor()
  assert.equal(await page.evaluate(() => getSelection().toString()), 'exec')
  assert.deepEqual((await requests('open_workspace_file')).at(-1), { id: 'root', relativePath: 'src/app.ts' })
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
})

test('cancel, block switch, edits and closing Context abandon pending requests', async t => {
  const { page, find, panel, editor, key, requests, results, click, errors } = await setup(t)
  async function pause(cmd) {
    await page.evaluate(cmd => { window.hold = cmd }, cmd)
    await find.click()
    await page.waitForFunction(() => window.pending.length > 0)
  }
  async function release() {
    await page.evaluate(() => { window.hold = ''; window.pending.shift()() })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  }
  await pause('search_workspace')
  await click('Cancel caller search')
  await release()
  assert.deepEqual(await requests('peek_workspace_file'), [])
  await pause('peek_workspace_file')
  await editor.getByText('internal', { exact: true }).click()
  await panel.getByRole('button', { name: /Show internal/ }).waitFor()
  await release()
  assert.equal(await find.count(), 0)
  assert.deepEqual(await requests('verify_workspace_import'), [])
  await editor.getByText('run', { exact: true }).click()
  await pause('verify_workspace_import')
  await editor.focus()
  await key('Home')
  await page.keyboard.insertText(' ')
  await release()
  assert.equal(await results.count(), 0)
  assert.equal(await find.count(), 0)
  assert.equal((await requests('peek_workspace_file')).length, 2)
  await click('Undo')
  await pause('search_workspace')
  await click('Close context')
  await release()
  await key('F8')
  await find.waitFor()
  assert.equal((await requests('peek_workspace_file')).length, 2)
  assert.deepEqual(errors, [])
})

test('search failure, failed verification and skipped candidates report incomplete results without unverified calls', async t => {
  const { page, find, click, results, errors } = await setup(t)
  await page.evaluate(() => { window.failSearch = true })
  await find.click()
  await results.getByText(/Workspace unavailable/).waitFor()
  await click('Hide workspace callers')
  await page.evaluate(() => {
    window.failSearch = false
    window.verifyError = true
    window.skipped = 3
    window.truncated = true
    window.sources['broken.ts'] = 'function broken('
    window.paths = ['src/app.ts', 'missing.ts', 'broken.ts']
  })
  await find.click()
  await results.getByText(/Partial results/).waitFor()
  assert.match(await results.innerText(), /No verified calls/)
  assert.match(await results.innerText(), /3 entries skipped/)
  assert.match(await results.innerText(), /Search limit/)
  assert.match(await results.innerText(), /Incomplete parsing/)
  assert.match(await results.innerText(), /imports could not be checked/)
  assert.equal(await results.getByRole('button').count(), 0)
  assert.deepEqual(errors, [])
})

test('caller opening keeps a hidden draft on cancellation and errors and rejects stale source positions', async t => {
  const { page, key, click, find, results, errors } = await setup(t)
  await key('F9')
  await page.getByRole('button', { name: /New · L1/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep this draft')
  await key('F8')
  await find.click()
  const site = results.getByRole('button').first()
  await site.click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  await page.evaluate(() => { window.failOpen = true })
  await site.click()
  await click('Discard and open…')
  await results.getByText(/Caller unavailable/).waitFor()
  await key('F9')
  assert.equal(await draft.inputValue(), 'Keep this draft')
  await click('Discard draft')
  await key('F8')
  await find.click()
  await site.waitFor()
  await page.evaluate(() => { window.failOpen = false; window.sources['src/app.ts'] = 'changed' })
  await site.click()
  await page.getByText(/no longer matches/).waitFor()
  assert.deepEqual(errors, [])
})

test('file and UTF-8 byte budgets stop candidate peeks and disclose incomplete coverage', async t => {
  const { page, find, results, requests, click, errors } = await setup(t)
  await page.evaluate(() => {
    window.sources = Object.fromEntries(Array.from({ length: 25 }, (_, i) => ['source' + i + '.ts', '// run()']))
    window.paths = Object.keys(window.sources)
  })
  await find.click()
  await results.getByText(/24-file limit/).waitFor()
  assert.equal((await requests('peek_workspace_file')).length, 24)
  await click('Hide workspace callers')
  await page.evaluate(() => {
    const large = '🌙'.repeat(131072)
    window.paths = window.paths.slice(0, 5)
    for (const path of window.paths) window.sources[path] = large
  })
  await find.click()
  await results.getByText(/2 MiB budget/).waitFor()
  assert.equal((await requests('peek_workspace_file')).length, 28)
  assert.deepEqual(await requests('verify_workspace_import'), [])
  assert.deepEqual(errors, [])
})

test('saved direct function exports alone offer the action, scoped to the current workspace', async t => {
  const { page, key, find, editor, panel, results, requests, click, status, errors } = await setup(t)
  await editor.getByText('next', { exact: true }).click()
  await panel.getByRole('button', { name: /Show next/ }).waitFor()
  await page.evaluate(() => { window.paths = [] })
  await find.click()
  await results.getByText(/No verified calls/).waitFor()
  assert.deepEqual(await requests('search_workspace'), [{ id: 'root', query: 'next' }])
  await editor.getByText('run', { exact: true }).click()
  await key('Home')
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  assert.equal(await find.count(), 0)
  await key('Control+s')
  await status('Saved')
  await find.waitFor()
  await page.evaluate(() => { window.next = { path: '/project/lib.ts', text: 'export function run() {}' } })
  await key('Control+o')
  await panel.waitFor({ state: 'hidden' })
  await click('Context')
  await panel.getByRole('button', { name: /Show run/ }).waitFor()
  assert.equal(await find.count(), 0)
  assert.deepEqual(errors, [])
})

test('replacing the workspace revokes an in-flight verification and prevents further peeks', async t => {
  const { page, click, results, requests, find, errors } = await setup(t)
  await page.evaluate(() => { window.hold = 'verify_workspace_import' })
  await find.click()
  await page.waitForFunction(() => window.pending.length > 0)
  await page.evaluate(() => { window.root = { name: 'different', id: 'next' } })
  await click('Folder')
  await click('Change folder…')
  await page.getByRole('navigation', { name: 'Folder path' }).getByText('different').waitFor()
  await click('Close')
  await page.evaluate(() => { window.hold = ''; window.pending.shift()() })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await results.count(), 0)
  assert.equal(await find.count(), 0)
  assert.equal((await requests('peek_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})
