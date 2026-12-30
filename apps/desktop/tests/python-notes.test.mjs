import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const source = [
  'total = 7',
  'class Café:',
  '    def 計算(self):',
  '        return total',
  '    def other(self):',
  '        return total',
].join('\n')

test('F9 distinguishes identical Python lines by method and preserves legacy line anchors', async t => {
  const { page, editor, key, click, calls, errors, status } = await start(t, source, 1000, { defaultLevel: 4, fontSize: 14 })
  const path = '/tmp/例.py'
  const legacy = await page.evaluate(async path => {
    const { lineAnchor } = await import('/src/editor/noteAnchor.ts')
    window.next.path = path
    const note = {
      id: crypto.randomUUID(), kind: 'note', body: 'Earlier note',
      anchor: lineAnchor(1, 'total = 7', '', 0),
    }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'load_notes' && cmd !== 'save_notes') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (cmd === 'load_notes') return { revision: 'old', notes: [structuredClone(note)] }
      return { revision: 'new', notes: structuredClone(args.notes) }
    }
    return note
  }, path)
  assert.equal(legacy.anchor.fingerprint, '1034f40c07d696350d811c9dc500001505')
  await key('Control+o')
  await editor.waitFor(initialLoad)
  for (let i = 0; i < 3; i++) await key('ArrowDown')
  await key('F9')
  const panel = page.getByRole('complementary', { name: 'Notes' })
  await click('New · L4')
  await panel.getByLabel('Note text').fill('Method note')
  await key('Control+Enter')
  await panel.getByText('Café.計算', { exact: true }).waitFor()
  const history = await calls()
  const saved = history.at(-1)[1].notes
  assert.deepEqual(history.slice(0, 2), [['open_file', {}], ['load_notes', { path }]])
  assert.deepEqual(history.at(-1), ['save_notes', { path, revision: 'old', notes: saved }])
  assert.equal(saved.length, 2)
  assert.deepEqual(saved.find(note => note.id === legacy.id), legacy)
  const method = saved.find(note => note.body === 'Method note')
  assert.deepEqual(method.anchor, {
    line: 4, excerpt: 'return total', symbol: 'Café.計算', fingerprint: '15d7b479950dbc8c0d4274c577ddb37b39',
  })
  assert.equal(await editor.innerText(), source)
  await editor.focus()
  await key('ControlOrMeta+Home')
  await page.keyboard.insertText('# moved\n')
  await status('Unsaved')
  await click('Jump · L5')
  assert.equal(await editor.locator('.cm-activeLine').innerText(), '        return total')
  assert.equal(await editor.locator('.cm-activeLine').evaluate(el => [...el.parentElement.children].indexOf(el)), 4)
  await click('Jump · L2')
  assert.equal(await editor.locator('.cm-activeLine').innerText(), 'total = 7')
  assert.deepEqual(await calls(), history)
  assert.deepEqual(errors, [])
})
