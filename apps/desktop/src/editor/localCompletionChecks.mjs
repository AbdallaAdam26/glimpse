import assert from 'node:assert/strict'

export async function localCompletionChecks(t, page, { mount, key, latest, selection }) {
  let id = 30100
  const source = 'function readValue() {}\r\nfunction readOther() {}\r\nrea'
  const list = page.getByRole('listbox', { name: 'File symbols' })
  const command = () => page.evaluate(requestId =>
    jump(undefined, false, { action: 'completeSymbol', requestId }), ++id)
  const open = async (text = source, path = 'one.ts', enabled = true, level = 4) => {
    await mount(text, path, ++id, false, level)
    await page.evaluate(enabled => {
      if (enabled) setCompletions(true)
      view.focus()
      const head = view.state.doc.length
      select([[head, head]])
    }, enabled)
  }
  const suggest = async () => {
    await key('Control+Space')
    await list.waitFor()
    return page.evaluate(() => options())
  }
  const idle = async () => {
    await page.waitForFunction(() => completion() === null)
    assert.ok(await list.isHidden())
  }

  await t.test('file symbols are opt-in, explicit and keyboard accessible with isolated undo', async () => {
    await open(source, 'one.ts', false)
    await key('Control+Space')
    await command()
    await idle()
    await page.evaluate(() => { window.firstEditor = view; setCompletions(true) })
    await page.keyboard.type('d')
    assert.equal(await page.evaluate(() => completion()), null)
    const before = await selection()
    assert.deepEqual(await suggest(), ['readValue', 'readOther'])
    assert.equal(await list.getByRole('option').count(), 2)
    assert.match(await list.getByRole('option').first().innerText(), /File symbol/)
    await key('Escape')
    await idle()
    assert.deepEqual(await selection(), before)
    await command()
    await list.waitFor()
    await key('ArrowDown')
    await key('Enter')
    assert.equal(await latest(), source + 'dOther')
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source + 'd')
    await suggest()
    await key('Tab')
    await idle()
    assert.equal(await latest(), source.replace('\nrea', '\n  read'))
    assert.ok(await page.evaluate(() => firstEditor === view && view.hasFocus))
  })

  await t.test('live outlines deduplicate declarations across JS, Python and Rust and respect folds', async () => {
    for (const [path, text] of [
      ['a.jsx', 'function café() {}\nfunction café() {}\nca'],
      ['a.py', 'def café():\n    pass\nca'],
      ['a.rs', 'fn café() {}\nfn start() { ca }'],
    ]) {
      await open(text, path)
      if (path.endsWith('.rs')) await page.evaluate(() => {
        const pos = view.state.doc.length - 2
        select([[pos, pos]])
      })
      assert.deepEqual(await suggest(), ['café'])
      await key('Enter')
      assert.equal(await latest(), text.replace(/ca(?= }$|$)/, 'café'))
    }
    await open('function readValue() {\n  return 42\n}\nrea', 'fold.ts', true, 2)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await suggest(), ['readValue'])
    await key('Enter')
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.ok((await latest()).endsWith('\nreadValue'))
    await key('ControlOrMeta+z')
    await page.evaluate(() => view.dispatch({ changes: { from: 9, to: 18, insert: 'readNew' } }))
    assert.deepEqual(await suggest(), ['readNew'])
    await page.evaluate(() => view.dispatch({ changes: { from: 9, to: 16, insert: 'saveNew' } }))
    await idle()
    await key('Control+Space')
    await idle()
    assert.ok((await latest()).endsWith('\nrea'))
  })

  await t.test('pending and open completions clear on selection, fold, lock and preference changes', async () => {
    await open()
    await suggest()
    await page.evaluate(() => select([[0, 0]]))
    await idle()
    await key('ControlOrMeta+End')
    await suggest()
    await page.evaluate(() => setFold(view.state.doc.line(3).from, view.state.doc.length))
    await idle()
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await key('Control+Space')
    await idle()
    assert.equal(await latest(), undefined)
    await open()
    await suggest()
    await page.evaluate(() => lock(true))
    await command()
    await key('Control+Space')
    await idle()
    await page.evaluate(() => lock(false))
    await suggest()
    await page.evaluate(() => setCompletions(false))
    await idle()
    await page.evaluate(() => setCompletions(true))
    await command()
    await page.evaluate(() => setCompletions(false))
    await idle()
    assert.equal(await latest(), undefined)
  })

  await t.test('file completions stay out of Find, reference sources and composition', async () => {
    await open()
    await key('ControlOrMeta+f')
    const input = page.locator('.cm-search input[name=search]')
    await input.fill('rea')
    await key('Control+Space')
    await idle()
    assert.ok(await input.evaluate(node => node === document.activeElement))
    await key('Escape')
    await page.evaluate(() => view.contentDOM.dispatchEvent(new KeyboardEvent('keydown',
      { key: ' ', code: 'Space', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true })))
    assert.equal(await page.evaluate(() => completion()), null)
    await page.evaluate(text => jump(undefined, false, undefined, undefined, undefined,
      { path: 'other.ts', text }), source)
    const ref = page.locator('.glimpse-reference .cm-content')
    await ref.focus()
    await key('ControlOrMeta+End')
    await key('Control+Space')
    await idle()
    assert.ok(await ref.evaluate(el => {
      const editor = view.constructor.findFromDOM(el)
      return editor.hasFocus && editor.state.readOnly && editor.state.doc.eq(view.state.doc)
    }))
    assert.equal(await latest(), undefined)
  })

  await t.test('file completions skip malformed, oversized, unsupported and multiple selection cases and cap output', async () => {
    for (const [text, path] of [['function broken( {\n' + source, 'bad.js'], [source, 'plain.txt'],
      [' '.repeat(128000) + source, 'large.ts'], ['const note = "readValue"\nrea', 'string.ts']]) {
      await open(text, path)
      await command()
      await idle()
    }
    await open()
    await page.evaluate(() => select([[0, 0], [1, 1]]))
    await command()
    await idle()
    await page.evaluate(() => select([[2, 5]]))
    await command()
    await idle()
    await open(Array.from({ length: 110 }, (_, i) => 'function symbol' + i + '() {}\n').join('') + 'sym')
    assert.equal((await suggest()).length, 100)
    await key('Escape')
  })
}
