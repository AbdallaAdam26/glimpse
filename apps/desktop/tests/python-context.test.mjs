import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

async function setup(t, text, { name = 'reader.py', level = 4, width = 960, workspace = false, blockSummaries = true } = {}) {
  const app = await start(t, text, width, { defaultLevel: level, fontSize: 14, blockSummaries })
  const { page, key, editor } = app
  await page.evaluate(name => {
    window.next.path = '/project/' + name
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return { id: 'local', name: 'project' }
      if (cmd === 'workspace_files') return { files: [name], truncated: false }
      if (cmd === 'open_workspace_file') return window.next
      throw Error(cmd)
    }
  }, name)
  if (workspace) {
    await key('Control+p')
    await page.getByRole('option', { name }).click()
  } else await key('Control+o')
  await editor.waitFor(initialLoad)
  const panel = page.getByRole('complementary', { name: 'Context' })
  const active = editor.locator('.cm-activeLine')
  const sentence = page.locator('.block-summary button')
  const preview = panel.getByLabel('Selected source')
  return { ...app, panel, active, sentence, preview }
}

test('folded Python exposes its docstring, exact preview and summary evidence without shifting focus', async t => {
  const block = 'def count():\r\n    """Count <b>items</b> 🌙."""\r\n    return current_count()'
  const { page, key, click, editor, active, sentence, panel, preview, status, errors } =
    await setup(t, block + '\r\n\r\ndef private_neighbor():\r\n    return 0', { level: 2, width: 360 })
  await sentence.getByText(/current_count/).waitFor()
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.doesNotMatch(await editor.innerText(), /return current_count()/)
  await sentence.focus()
  await key('Enter')
  await panel.locator('.documentation').getByText(/Count <b>items<\/b> 🌙/).waitFor()
  assert.equal(await panel.locator('.documentation b').count(), 0)
  assert.equal(await sentence.count(), 0)
  await click('Preview context')
  assert.equal(await preview.textContent(), block)
  assert.equal(await panel.getByRole('checkbox', { name: /Attached documentation/ }).count(), 0)
  await click('Close preview')
  assert.doesNotMatch(await editor.innerText(), /return current_count()/)
  await panel.getByRole('button', { name: /Block summary .*line 3$/ }).click()
  assert.match(await active.innerText(), /return current_count()/)
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /def count/)
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('Python relationships jump to actual call sites without automatically reading sibling modules', async t => {
  const text = 'from .helper import send\n\ndef notify(value):\n    if not value:\n        raise ValueError()\n    return send(value)'
  const { page, editor, panel, click, key, active, calls, errors } = await setup(t, text, { workspace: true })
  await key('Control+k')
  await page.getByRole('combobox', { name: 'Search commands' }).fill('Toggle block context')
  await key('Enter')
  await panel.getByText(/Place the caret in a Python/).waitFor()
  await editor.getByText('notify', { exact: true }).click()
  await panel.getByRole('button', { name: /^raise .*line 5$/ }).click()
  assert.match(await active.innerText(), /raise ValueError/)
  await panel.getByRole('button', { name: 'Peek send' }).waitFor()
  await panel.getByRole('button', { name: 'Find workspace callers' }).waitFor()
  assert.doesNotMatch(await panel.innerText(), /Go to definition/)
  await click('Diagram')
  const graph = panel.getByRole('region', { name: 'Direct relationships for notify' })
  await graph.getByRole('button', { name: 'call send' }).click()
  assert.equal(await graph.getByRole('button', { name: /definition/i }).count(), 0)
  await click('Show source at line 6')
  assert.match(await active.innerText(), /return send/)
  await click('Evidence')
  await panel.getByRole('button', { name: 'call send, line 6' }).waitFor()
  assert.deepEqual((await calls()).map(([cmd]) => cmd), ['open_workspace', 'workspace_files', 'open_workspace_file'])
  assert.deepEqual(errors, [])
})

test('unsaved Python edits replace summary, documentation and preview, and undo restores the original', async t => {
  const initial = 'def result():\n    """Original."""\n    return current_count()'
  const { page, key, click, editor, panel, preview, sentence, status, calls, errors } = await setup(t, initial)
  await key('F8')
  await click('Preview context')
  assert.equal(await preview.textContent(), initial)
  await editor.focus()
  await key('ControlOrMeta+a')
  const edited = 'def result():\n    """Edited."""\n    return updated_count()'
  await page.keyboard.insertText(edited)
  await status('Unsaved')
  await panel.locator('.documentation').getByText('Edited.').waitFor()
  await preview.waitFor({ state: 'hidden' })
  assert.doesNotMatch(await panel.innerText(), /Original|current_count/)
  await click('Preview context')
  assert.equal(await preview.textContent(), edited)
  await click('Close context')
  await sentence.getByText(/updated_count/).waitFor()
  await editor.press('ControlOrMeta+z')
  await sentence.getByText(/current_count/).waitFor()
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('stub methods offer manual Context with summaries disabled and no invented implementation', async t => {
  const text = 'class Client:\n    def send(self, value: str) -> bool: ...'
  const { page, editor, panel, key, click, preview, errors } =
    await setup(t, text, { name: 'client.pyi', blockSummaries: false })
  await key('ArrowDown')
  assert.equal(await page.locator('.block-summary').count(), 0)
  await key('F8')
  await panel.getByRole('button', { name: 'Show send at line 2' }).waitFor()
  assert.match(await panel.locator('.declaration').getAttribute('aria-description'), /method/i)
  await click('Show signature')
  assert.equal(await panel.locator('.declaration-signature').textContent(), 'def send(self, value: str) -> bool:')
  assert.doesNotMatch(await panel.innerText(), /Returns|Peek|callers|Definition/)
  await click('Preview context')
  assert.equal((await preview.textContent()).trim(), text.split('\n')[1].trim())
  await click('Close context')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  assert.deepEqual(errors, [])
})

test('decorated method preview includes only its decorators and body while source jumps land on def', async t => {
  const method = '@staticmethod\r\n    @trace\n    async def fetch(key):\r\n        return await load(key)'
  const text = 'class Service:\n    ' + method + '\n\n    def other(self):\n        pass'
  const { editor, click, panel, preview, active, errors } = await setup(t, text)
  await editor.getByText('fetch', { exact: true }).click()
  await click('Context')
  await click('Preview context')
  await preview.waitFor()
  assert.equal(await preview.textContent(), method)
  await click('Close preview')
  await panel.getByRole('button', { name: /^await .*line 5$/ }).click()
  assert.match(await active.innerText(), /return await load/)
  await click('Show fetch at line 4')
  assert.match(await active.innerText(), /async def fetch/)
  assert.deepEqual(errors, [])
})

test('decorator ranges require a Python signature on the declared line', async t => {
  const { page } = await setup(t, 'def count(): return count_value')
  const rejected = await page.evaluate(async () => {
    const { manifest } = await import('/src/context/preview/manifest.ts')
    const text = '@cache\n@wrap\ndef read():\n    return current'
    const range = { kind: 'block', from: 0, to: text.length, line: 1, endLine: 4 }
    const block = { line: 3, endLine: 4, signature: 'def read():', sourceRanges: [range] }
    return [
      manifest(text, block),
      manifest(text, { ...block, line: 2 }, 'reader.py'),
      manifest(text, { ...block, signature: 'def changed():' }, 'reader.py'),
      manifest(text.replace('@cache', 'secret'), block, 'reader.py'),
    ]
  })
  assert.ok(rejected.every(result => result === null))
})

test('a generator return shows its call once and keeps the source jump', async t => {
  const text = 'def total(items):\n    return sum(item.price for item in items)'
  const { page, key, panel, editor, active } = await setup(t, text, { width: 1120 })
  await key('F8')
  const list = panel.getByRole('list', { name: 'Source evidence' })
  await list.waitFor()
  const row = list.getByRole('button')
  assert.equal(await row.count(), 1)
  assert.equal(await row.locator('code').textContent(), 'sum(…)')
  await row.hover()
  await editor.locator('.cm-evidenceLine').filter({ hasText: 'return sum' }).waitFor({ timeout: 2000 })
  await row.press('Enter')
  assert.match(await active.textContent(), /return sum/)
  await page.setViewportSize({ width: 320, height: 540 })
  if (!await panel.isVisible()) await key('F8')
  await list.waitFor()
  assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth))
  await row.hover()
  const header = await panel.locator('header').first().boundingBox()
  const heading = await panel.locator('.declaration-heading').boundingBox()
  assert.ok(heading.y >= header.y + header.height)
})
