import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { start } from './fixture.mjs'
import { folders } from './folderFixture.mjs'

const root = new URL('./fixtures/atlas-api/', import.meta.url)

async function atlas(page) {
  const files = new Map()
  for (const path of ['README.md', ...['index', 'middleware', 'session', 'cache'].map(name => 'src/' + name + '.ts')]) {
    files.set(path, await readFile(new URL(path, root), 'utf8'))
  }
  const browser = await folders(page)
  await page.evaluate(entries => {
    const files = new Map(entries)
    const paths = [...files.keys()]
    window.root.name = 'atlas-api'
    window.listings[''].truncated = false
    window.guide = { paths, readme: { relativePath: 'README.md', text: files.get('README.md') }, skipped: 0, truncated: false }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!['open_workspace_file', 'peek_workspace_import'].includes(cmd)) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (args.id !== window.root.id) throw Error('Unknown workspace')
      if (cmd === 'open_workspace_file' && files.has(args.relativePath)) {
        return { path: '/atlas-api/' + args.relativePath, text: files.get(args.relativePath) }
      }
      const relativePath = 'src/' + args.specifier?.slice(2) + '.ts'
      if (cmd === 'peek_workspace_import' && files.has(relativePath)) return { relativePath, text: files.get(relativePath) }
      throw Error('Unknown fixture path')
    }
  }, [...files])
  return browser.getByRole('region', { name: 'Reading guide' })
}

test('Atlas reading guide leads to middleware, session validation and the cache parse warning', async t => {
  const { page, editor, key, calls, errors, status } = await start(t, '', 1280)
  await page.setViewportSize({ width: 1280, height: 900 })
  const guide = await atlas(page)
  const peek = page.getByRole('region', { name: 'Imported source' })
  const imported = peek.getByRole('group', { name: 'Imported function', exact: true })
  const active = editor.locator('.cm-activeLine')
  const preview = page.getByRole('button', { name: 'Preview', exact: true, pressed: true })
  const peekCount = async () => (await calls()).filter(([cmd]) => cmd === 'peek_workspace_import').length
  await key('Control+Shift+o')
  await guide.getByText(/Atlas API checks a session cookie/).waitFor()
  assert.match(await guide.innerText(), /From README.md/)
  assert.deepEqual(await guide.locator('li bdi').allTextContents(), ['README.md', 'src/index.ts', 'src/middleware.ts'])
  await guide.getByRole('button', { name: /src\/middleware.ts/ }).press('Enter')
  await editor.getByText('requireAuth', { exact: true }).click()
  await preview.waitFor()
  assert.match(await editor.innerText(), /validateSession\(cookie, cache, now\)/)
  await key('F8')
  const session = page.getByRole('button', { name: 'Peek validateSession' })
  await session.waitFor()
  assert.equal(await peekCount(), 0)
  await session.press('Enter')
  await peek.getByText('src/session.ts', { exact: true }).waitFor()
  const summary = 'Returns true only if session has a numeric expiresAt and expiry > now.'
  await imported.getByRole('button', { name: 'Imported summary · ' + summary + ' · line 5', exact: true }).press('Enter')
  assert.match(await peek.locator('.peek-line:focus').innerText(), /if \(!session/)
  assert.match(await active.innerText(), /function requireAuth/)
  const behavior = imported.getByText('Behavior', { exact: true })
  const observations = imported.getByRole('button', { name: /^Imported Behavior/ })
  await behavior.waitFor()
  assert.equal(await observations.count(), 0)
  await behavior.press('Space')
  const firstGuard = 'Returns false if session is falsy or its type is not object.'
  const firstCheck = 'if (!session || typeof session !== "object") return false'
  for (const [line, text, code] of [
    [5, firstGuard, firstCheck],
    [6, 'Returns false if session lacks the expiresAt property.', 'if (!("expiresAt" in session)) return false'],
    [8, 'Returns false if expiry is not a number.', 'if (typeof expiry !== "number") return false'],
    [9, 'Returns expiry > now.', 'return expiry > now'],
  ]) {
    await imported.getByRole('button', { name: 'Imported Behavior · ' + text + ' · line ' + line, exact: true }).press('Enter')
    assert.equal(await peek.locator('.peek-line:focus small').textContent(), String(line))
    assert.equal(await peek.locator('.peek-line:focus code').textContent(), '  ' + code)
    assert.match(await active.innerText(), /function requireAuth/)
  }
  assert.equal(await peekCount(), 1)
  const open = peek.getByRole('button', { name: 'Open file · src/session.ts', exact: true })
  await open.focus()
  assert.deepEqual((await calls()).filter(([cmd]) => cmd === 'open_workspace_file').map(([, args]) => args.relativePath),
    ['src/middleware.ts'])
  await key('Enter')
  await editor.getByText('requireAuth', { exact: true }).waitFor({ state: 'hidden' })
  await editor.getByText('validateSession', { exact: true }).waitFor()
  assert.match(await active.innerText(), /function validateSession/)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await preview.waitFor()
  await page.getByRole('button', { name: 'Show validateSession at line 3' }).waitFor()
  assert.equal(await peek.count(), 0)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await local.getByRole('button', { name: 'Block summary · ' + summary + ' · line 5', exact: true }).waitFor()
  const localBehavior = local.getByText('Behavior (5)', { exact: true })
  await localBehavior.waitFor()
  assert.equal(await local.getByRole('button', { name: /^Behavior ·/ }).count(), 0)
  await localBehavior.click()
  await page.getByRole('button', { name: 'Behavior · ' + firstGuard + ' · line 5', exact: true }).press('Enter')
  const fold = await active.locator('.glimpse-fold').textContent()
  assert.match(fold, /lines 6–8/)
  assert.equal(await active.textContent(), '  ' + firstCheck + fold)
  await page.getByRole('button', { name: /Behavior .*lacks the expiresAt property.*line 6/ }).press('Enter')
  assert.match(await active.innerText(), /"expiresAt" in session/)
  assert.equal(await peekCount(), 1)
  await page.getByRole('button', { name: 'Peek readCache' }).press('Enter')
  await peek.getByText('src/cache.ts', { exact: true }).waitFor()
  assert.match(await peek.innerText(), /if \(entry === undefined\) return null/)
  await imported.getByText('Trade-offs', { exact: true }).press('Space')
  await imported.getByRole('button', { name: /Malformed input can make JSON[.]parse throw a SyntaxError.*line 4/ }).press('Enter')
  assert.equal(await peek.locator('.peek-line:focus code').textContent(), '  return JSON.parse(entry)')
  assert.match(await active.innerText(), /"expiresAt" in session/)
  await status('Saved')
  const id = 'opaque-42'
  assert.deepEqual(await calls(), [
    ['open_workspace', {}],
    ['list_workspace', { id, relativePath: '' }],
    ['workspace_overview', { id }],
    ['open_workspace_file', { id, relativePath: 'src/middleware.ts' }],
    ['peek_workspace_import', { id, fromPath: '/atlas-api/src/middleware.ts', specifier: './session' }],
    ['open_workspace_file', { id, relativePath: 'src/session.ts' }],
    ['peek_workspace_import', { id, fromPath: '/atlas-api/src/session.ts', specifier: './cache' }],
  ])
  assert.deepEqual(errors, [])
})
