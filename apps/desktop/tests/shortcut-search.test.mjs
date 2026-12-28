import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'

const source = 'function read() { return 1 }\nfunction F8() { return 2 }'

async function setup(t, platform, locked = false) {
  const app = await start(t, source, 900, { defaultLevel: 4, fontSize: 14 }, undefined, locked)
  const { page, key } = app
  await page.addInitScript(value => Object.defineProperty(navigator, 'platform', { value }), platform)
  await page.reload()
  await page.locator('h1').waitFor()
  const input = page.getByRole('combobox', { name: 'Search commands' })
  const options = page.getByRole('option')
  async function search(query, expected) {
    await input.fill(query)
    assert.deepEqual(await options.locator('> bdi').allTextContents(), expected, query)
    assert.ok(await input.evaluate(node => document.activeElement === node))
  }
  const open = () => key(platform === 'MacIntel' ? 'Meta+k' : 'Control+k')
  return { ...app, open, search, input, options }
}

for (const platform of ['MacIntel', 'Win32']) {
  test(platform + ' resolves shortcut aliases without mixing shifted and plain commands', async t => {
    const { key, editor, page, open, search, options, status, calls, errors } = await setup(t, platform)
    await key('Control+o')
    await editor.waitFor()
    await open()
    for (const query of ['Ctrl+P', 'cmd+p', '⌘P', 'Control + p']) await search(query, ['Quick Open'])
    assert.equal(await options.locator('kbd').innerText(), platform === 'MacIntel' ? '⌘P' : 'Ctrl+P')
    await search('Ctrl+S', [])
    await search('Cmd+F', ['Find in file'])
    await search('Ctrl+Shift+F', ['Find in Files'])
    await search('⇧⌘P', ['Go to Symbol'])
    await search('Shift+Cmd+P', ['Go to Symbol'])
    await key('Enter')
    const symbols = page.getByRole('combobox', { name: 'Search symbols in this file' })
    await symbols.fill('F8')
    assert.equal(await options.locator('> bdi').first().innerText(), 'F8')
    await key('Escape')
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    await open()
    await search('F8 context', ['Toggle block context'])
    await search('f8', ['Toggle block context'])
    await key('Enter')
    await page.getByRole('complementary', { name: 'Context' }).waitFor()
    await key('Escape')
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    await page.keyboard.insertText('export ')
    await status('Unsaved')
    await open()
    await search('Ctrl+S', ['Save file'])
    await search('Cmd+S', ['Save file'])
    await key('Escape')
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('unavailable shortcuts stay absent and shared F6 prefixes retain keyboard ordering', async t => {
  const { page, key, open, input, search, editor, calls, errors } = await setup(t, 'Win32', true)
  await open()
  await search('F8', [])
  await search('Ctrl+Shift+P', [])
  await search('Cmd+N', [])
  await key('Enter')
  await input.waitFor()
  await key('Escape')
  await key('Control+o')
  await editor.waitFor()
  await open()
  await search('Ctrl+Z', [])
  await search('Ctrl+S', [])
  await search('f6 j', ['Next block'])
  await search('F6', ['Next block', 'Previous block', 'Toggle fold', 'Symbol outline', 'Summary', 'Preview', 'Source'])
  await key('End')
  await key('ArrowUp')
  await key('Enter')
  await page.locator('[data-reading-level="3"]').waitFor()
  await open()
  await search('find', ['Find in Files', 'Find Workspace Symbols', 'Find in file'])
  await key('Escape')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
