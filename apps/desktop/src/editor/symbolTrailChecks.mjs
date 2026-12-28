import assert from 'node:assert/strict'

export async function symbolTrailChecks(t, page, { mount, click }) {
  let id = 20000
  async function open(text, path, level = 4) {
    await mount(text, path, ++id, false, level)
    await page.evaluate(() => breadcrumbs())
  }
  const at = (line, offset = 0) => page.evaluate(([line, offset]) => {
    const pos = view.state.doc.line(line).from + offset
    select([[pos, pos]])
    return trails.at(-1)
  }, [line, offset])
  const item = (name, kind, line, endLine = line) => ({ name, kind, line, endLine })

  await t.test('symbol trails distinguish same-line TS methods, nested functions and gaps with no redundant updates', async () => {
    const row = '  first() {}  second() { const inner = () => 42; }'
    const text = ['export class Box {', row, '}', '', 'const one = () => 1, two = () => 2'].join('\r\n')
    await open(text, 'box.ts')
    const box = item('Box', 'class', 1, 3)
    const method = name => item(name, 'method', 2)
    assert.deepEqual(await at(1), [box])
    assert.deepEqual(await at(2), [box, method('first')])
    assert.deepEqual(await at(2, 13), [box])
    assert.deepEqual(await at(2, 15), [box, method('second')])
    assert.deepEqual(await at(2, row.indexOf('42')), [box, method('second'), item('inner', 'function', 2)])
    const count = await page.evaluate(() => trails.length)
    await page.evaluate(() => {
      const start = view.state.doc.line(2).from + 39
      for (let i = 0; i < 80; i++) {
        const pos = start + i % 3
        select([[pos, pos]])
      }
      jump()
    })
    assert.equal(await page.evaluate(() => trails.length), count)
    assert.deepEqual(await at(4), [])
    assert.deepEqual(await at(5), [item('one', 'function', 5)])
    assert.deepEqual(await at(5, 27), [item('two', 'function', 5)])
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
  })

  await t.test('JSX trails follow the primary head, skip unchanged names after editing and track shifted lines', async () => {
    await open('export const Card = () => <span/>; function Other() {}', 'ui.tsx')
    const card = item('Card', 'function', 1)
    assert.deepEqual(await page.evaluate(() => trails), [[card]])
    const trail = () => page.evaluate(() => trails.at(-1))
    await page.evaluate(() => select([[1, 46]]))
    assert.deepEqual(await trail(), [item('Other', 'function', 1)])
    await page.evaluate(() => select([[46, 1]]))
    assert.deepEqual(await trail(), [card])
    const count = await page.evaluate(() => trails.length)
    await page.evaluate(() => view.dispatch({ changes: { from: 28, insert: 'x' } }))
    assert.equal(await page.evaluate(() => trails.length), count)
    assert.deepEqual(await trail(), [card])
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '\n' } }))
    assert.deepEqual(await trail(), [item('Card', 'function', 2)])
  })

  await t.test('Python decorated methods and Rust module, impl method and local function use outline ranges through folds', async () => {
    await open('class Café:\n    @staticmethod\n    def read():\n        def nested():\n            return 1\n        return nested()', 'x.py')
    const python = [item('Café', 'class', 1, 6), item('read', 'method', 3, 6)]
    assert.deepEqual(await at(2), python)
    assert.deepEqual(await at(5), [...python, item('nested', 'function', 4, 5)])
    await click('Summary')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => trails.at(-1)), [...python, item('nested', 'function', 4, 5)])
    await open('mod api {\n impl Data {\n  #[inline]\n  fn read() { fn café() {} }\n }\n}', 'src/lib.rs')
    const rust = [item('api', 'module', 1, 6), item('read', 'method', 4)]
    assert.deepEqual(await at(3), rust)
    assert.deepEqual(await at(4, 19), [...rust, item('café', 'function', 4)])
    assert.deepEqual(await at(5), rust.slice(0, 1))
  })

  await t.test('undo follows the restored syntax after a replacement and a separate malformed edit', async () => {
    await open('class Reader {}', 'read.ts')
    await page.evaluate(() => view.focus())
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText('function renamed() { return 2 }')
    const renamed = [item('renamed', 'function', 1)]
    assert.deepEqual(await page.evaluate(() => trails.at(-1)), renamed)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await page.evaluate(() => trails.at(-1)), [])
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => [sourceState()[0], trails.at(-1)]), ['function renamed() { return 2 }', renamed])
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => [sourceState()[0], trails.at(-1)]), ['class Reader {}', [item('Reader', 'class', 1)]])
  })

  await t.test('symbol trails refresh after edits, undo and re-enabling and clear on malformed or unsupported input', async () => {
    await open('function original() { return 1 }', 'read.js')
    const rename = name => page.evaluate(name => view.dispatch({ changes: { from: 9, to: 17, insert: name } }), name)
    await rename('modified')
    assert.deepEqual(await at(1), [item('modified', 'function', 1)])
    await click('Undo')
    assert.deepEqual(await at(1), [item('original', 'function', 1)])
    await page.evaluate(() => breadcrumbs(false))
    const count = await page.evaluate(() => trails.length)
    await rename('modified')
    await at(1, 12)
    assert.equal(await page.evaluate(() => trails.length), count)
    await page.evaluate(() => breadcrumbs())
    assert.deepEqual(await at(1), [item('modified', 'function', 1)])
    await rename('broken(')
    assert.deepEqual(await at(1), [])
    for (const [text, path] of [['function f() {}', 'plain.txt'], ['const { a, b } = data', 'x.js'],
      ['fn bad( {}', 'x.rs'], ['def bad(:', 'x.py'], ['function huge() {}' + ' '.repeat(128000), 'huge.ts']]) {
      await open(text, path)
      assert.deepEqual(await page.evaluate(() => trails), [[]], path)
    }
  })
}
