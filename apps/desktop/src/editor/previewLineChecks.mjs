import assert from 'node:assert/strict'

const js = [
  'function run(x) {', '  const alpha = 1', '  const beta = 2', '  if (!x) return 0',
  '  const gamma = 3', '  const answer = work(x)', '  const delta = 4', '  return answer', '}',
]
const python = [
  'def run(x):', '    alpha = 1', '    beta = 2', '    if not x: return 0',
  '    gamma = 3', '    answer = work(x)', '    delta = 4', '    return answer',
]
const rust = [
  'fn run(x: i32) -> i32 {', '    let alpha = 1;', '    let beta = 2;', '    if x == 0 { return 0; }',
  '    let gamma = 3;', '    let answer = work(x);', '    let delta = 4;', '    return answer;', '}',
]

export async function previewLineChecks(t, page, { mount, click, key, selection }) {
  let id = 17100
  const open = (source, path, limit, level = 3, locked = false) =>
    mount(source, path, ++id, false, level, true, false, undefined, undefined, locked,
      undefined, undefined, false, false, false, limit)
  const set = value => page.evaluate(n => setPreviewLines(n), value)
  const host = page.locator('.glimpse-editor .cm-content')
  const visible = () => host.locator('.cm-line').evaluateAll(rows => rows.map(row =>
    row.textContent.replace(/··· lines? \d+(?:–\d+)?/g, '')))
  const state = () => page.evaluate(() => sourceState())

  await t.test('Preview limits count semantic body lines separately from signatures and closing braces', async () => {
    for (const [path, rows] of [['a.js', js], ['a.ts', js], ['a.py', python], ['a.rs', rust]]) {
      const source = rows.join('\r\n')
      await open(source, path, 1)
      assert.deepEqual(await visible(), rows.filter((_, i) => i === 0 || i === 3 || i === 8))
      for (const count of [2, 3, 4, 5, 1]) {
        await set(count)
        const chosen = [3, 5, 7, 1, 2].slice(0, count)
        assert.deepEqual(await visible(), rows.filter((_, i) => !i || i === 8 || chosen.includes(i)), path + count)
        if (count === 1) assert.match(await host.innerText(), /lines 2–3[\s\S]*lines 5–8/)
        assert.deepEqual(await state(), [source, 0, 0])
        assert.equal(await page.evaluate(() => {
          const block = contexts.at(-1)
          return sliceSource(sourceState()[0], block.sourceRanges[0])
        }), source)
      }
    }
  })

  await t.test('Preview defaults, short blocks, multiline arrows and deferred settings respect level boundaries', async () => {
    await open(js.join('\n'), 'legacy.ts')
    const original = await visible()
    assert.deepEqual(original, [js[0], js[3], js[5], js[7], js[8]])
    for (const invalid of [0, 6, 1.5, '2', null]) {
      await set(1)
      await set(invalid)
      assert.deepEqual(await visible(), original)
    }
    await click('Summary')
    const summary = await host.innerText()
    await set(5)
    assert.equal(await host.innerText(), summary)
    await click('Preview')
    assert.equal((await visible()).length, 7)
    await click('Source')
    await set(2)
    assert.deepEqual(await visible(), js)
    await click('Symbol outline')
    await set(1)
    await click('Preview')
    assert.deepEqual(await visible(), [js[0], js[3], js[8]])
    const short = ['function short() {', '  one()', '  two()', '}']
    await open(short.join('\n'), 'short.ts', 2)
    assert.deepEqual(await visible(), short)
    await set(1)
    assert.match(await host.innerText(), /··· line 3/)
    const arrow = ['const fn = () => [', '  1,', '  2,', '  3,', '  4,', '  5,', '  6,', ']']
    await open(arrow.join('\n'), 'arrow.js', 3)
    assert.deepEqual(await visible(), [arrow[0], arrow[1], arrow[2], arrow[6], arrow[7]])
    await set(1)
    assert.deepEqual(await visible(), [arrow[0], arrow[1], arrow[7]])
    await set(5)
    assert.equal((await visible()).length, 7)
  })

  await t.test('Live Preview preserves unsaved edits, reverse selections, guarded folds and undo', async () => {
    const source = js.join('\r\n')
    await open(source, 'live.ts', 5)
    await page.evaluate(() => {
      view.focus()
      view.dispatch({ changes: { from: 9, to: 12, insert: 'updated' } })
      select([[view.state.doc.line(8).to, view.state.doc.line(2).from]])
    })
    const before = await selection()
    await set(1)
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await state(), [source.replace('run', 'updated'), 1, 0])
    assert.equal(await page.evaluate(() => view.hasFocus && contexts.at(-1).name === 'updated'), true)
    await key('Backspace')
    await page.locator('.glimpse-review').waitFor()
    assert.deepEqual(await state(), [source.replace('run', 'updated'), 1, 0])
    assert.deepEqual(await selection(), before)
    await click('Undo')
    assert.deepEqual(await state(), [source, 0, 1])
  })

  await t.test('Read-only Preview reflows independently of manual reference folds', async () => {
    const source = js.join('\n')
    await open(source, 'locked.js', 1, 3, true)
    const change = n => page.evaluate(([previewLines, text]) =>
      setPreviewLines(previewLines, { path: 'ref.ts', text, previewLines }), [n, source])
    await change(1)
    const ref = page.locator('.glimpse-reference')
    assert.equal(await ref.locator('.cm-content .cm-line').count(), js.length)
    await ref.locator('.cm-content').focus()
    await key('Control+Alt+[')
    await ref.locator('.glimpse-fold').waitFor()
    await change(5)
    assert.equal((await visible()).length, 7)
    assert.equal(await ref.locator('.glimpse-fold').count(), 1)
    await host.focus()
    await key('x')
    assert.deepEqual(await state(), [source, 0, 0])
    assert.equal(await page.evaluate(() => view.state.readOnly && !changes.length), true)
  })
}
