import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const path = '/project/api.ts'
const source = "import { helper as work } from './lib'\nexport function run() { return work() }"
const definition = 'export function helper() { return 7 }'
const caller = 'import { run as exec } from "./api"\r\n"🌙";\texec(); exec()'
const link = region => region.getByRole('button', { name: /Open in reference/ })

async function setup(t, width = 1200) {
  const app = await start(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, key, calls, click } = app
  await page.evaluate(({ path, definition, caller }) => {
    window.definition = { relativePath: 'lib.ts', text: definition }
    window.caller = caller
    window.verified = true
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.includes('workspace')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return { id: 'root', name: 'project' }
      if (cmd === 'workspace_files') return { files: ['api.ts'], truncated: false }
      if (cmd === 'open_workspace_file') return { ...window.next, path }
      if (cmd === 'search_workspace') return { matches: [{ relativePath: 'user.ts' }], truncated: false, skipped: 0 }
      if (window.delay === cmd) await new Promise(resolve => { window.release = resolve })
      if (cmd === 'peek_workspace_import') return window.definition
      if (cmd === 'peek_workspace_file' || cmd === 'read_workspace_reference') {
        return { relativePath: 'user.ts', text: window.caller }
      }
      if (cmd === 'verify_workspace_import') return window.verified
      throw Error(cmd)
    }
  }, { path, definition, caller })
  const requests = async cmd => (await calls()).filter(([name]) => name === cmd).map(([, args]) => args)
  const primary = page.locator('.source-pane .cm-content')
  const pane = page.getByRole('region', { name: 'Read-only reference' })
  const reference = pane.locator('.cm-content')
  const peek = page.getByRole('region', { name: 'Imported source' })
  const results = page.getByRole('region', { name: 'Workspace callers' })
  async function selected() {
    await page.waitForFunction(() => {
      const selection = getSelection()
      return !selection.isCollapsed && document.querySelector('#reference .cm-content')?.contains(selection.anchorNode)
    })
    return page.evaluate(() => getSelection().toString())
  }
  const refresh = () => pane.getByRole('button', { name: 'Refresh' }).click()
  async function scan() {
    await click('Find workspace callers')
    await results.getByText('2 verified calls').waitFor()
  }
  await key('Control+p')
  await page.getByRole('option').first().click()
  await primary.waitFor()
  await key('ArrowDown')
  await key('F8')
  await page.getByRole('button', { name: 'Peek work' }).waitFor()
  return { ...app, requests, primary, pane, reference, peek, results, selected, refresh, scan }
}

test('import links select the fresh export, keep unsaved edits and reject moved paths or renamed exports', async t => {
  const { page, key, click, primary, pane, reference, peek, requests, selected, refresh, status, errors } = await setup(t)
  await primary.focus()
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await click('Peek work')
  await link(peek).waitFor()
  await page.evaluate(() => { window.definition.text = '// changed\r\n' + window.definition.text })
  await link(peek).press('Enter')
  await reference.waitFor()
  assert.equal(await selected(), 'helper')
  assert.equal(await reference.innerText(), '// changed\n' + definition)
  assert.deepEqual(await requests('peek_workspace_import'), Array(2).fill({ id: 'root', fromPath: path, specifier: './lib' }))
  assert.deepEqual(await requests('read_workspace_reference'), [])
  await page.evaluate(() => { window.definition.relativePath = 'other.ts' })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  await page.evaluate(() => { window.definition = { relativePath: 'lib.ts', text: 'export const changed = 0' } })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  await click('Close reference')
  assert.equal(await primary.innerText(), source.replace('export', ' export'))
  await status('Unsaved')
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'e')
  await click('Undo')
  assert.equal(await primary.innerText(), source)
  await status('Saved')
  assert.equal((await requests('open_workspace_file')).length, 1)
  assert.deepEqual(errors, [])
})

test('caller links recheck alias, UTF-16 coordinates and resolution before selecting the second site on mobile', async t => {
  const { page, reference, pane, scan, results, requests, selected, refresh, primary, errors } = await setup(t, 360)
  await scan()
  assert.equal(await link(results).count(), 2)
  await page.evaluate(() => { window.caller += '\nconst fresh = true' })
  await link(results).last().press('Space')
  await reference.waitFor()
  assert.equal(await selected(), 'exec')
  assert.match(await reference.innerText(), /fresh/)
  assert.equal(await page.evaluate(() => {
    const range = getSelection().getRangeAt(0)
    const prefix = document.createRange()
    prefix.selectNodeContents(range.startContainer.parentElement.closest('.cm-line'))
    prefix.setEnd(range.startContainer, range.startOffset)
    return prefix.toString().length
  }), 14)
  assert.equal(await results.count(), 0)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await requests('read_workspace_reference'), [{ id: 'root', path, relativePath: 'user.ts' }])
  assert.deepEqual(await requests('verify_workspace_import'), Array(2).fill({
    id: 'root', path, relativePath: 'user.ts', specifier: './api',
  }))
  await page.evaluate(() => { window.caller = window.caller.replace('run as', 'other as') })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal((await requests('verify_workspace_import')).length, 2)
  await page.evaluate(caller => { window.caller = caller; window.verified = false }, caller)
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal((await requests('verify_workspace_import')).length, 3)
  assert.equal(await reference.count(), 0)
  assert.equal(await primary.innerText(), source)
  assert.deepEqual(errors, [])
})

test('late caller verification and import reads cannot replace a newer target or reopen a closed pane', async t => {
  const { page, click, pane, reference, peek, results, scan, selected, errors } = await setup(t)
  await scan()
  await click('Peek work')
  await page.evaluate(() => { window.delay = 'verify_workspace_import' })
  await link(results).first().click()
  await page.waitForFunction(() => !!window.release)
  await link(peek).click()
  await reference.waitFor()
  await page.evaluate(() => { window.release(); delete window.release; window.delay = 'peek_workspace_import' })
  assert.equal(await selected(), 'helper')
  await link(peek).click()
  await page.waitForFunction(() => !!window.release)
  await click('Close reference')
  await page.evaluate(() => window.release())
  assert.equal(await pane.count(), 0)
  assert.deepEqual(errors, [])
})

test('editing the primary cancels a pending caller read before any further verification', async t => {
  const { page, primary, pane, results, scan, status, requests, errors } = await setup(t)
  await scan()
  await page.evaluate(() => { window.delay = 'read_workspace_reference' })
  await link(results).first().click()
  await page.waitForFunction(() => !!window.release)
  await primary.focus()
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await pane.waitFor({ state: 'hidden' })
  await page.evaluate(() => window.release())
  assert.equal((await requests('verify_workspace_import')).length, 1)
  assert.equal(await pane.count(), 0)
  assert.deepEqual(errors, [])
})
