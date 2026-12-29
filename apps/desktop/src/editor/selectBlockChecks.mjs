import assert from 'node:assert/strict'

export async function selectBlockChecks(t, page, { mount, run }) {
  let id = 56000
  const selectBlock = () => run('selectCurrentBlock')
  const snapshot = () => page.evaluate(() => {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    return { selection: selection.toJSON(), text: doc.sliceString(from, to), source: sourceState(),
      folds: foldOffsets(), changes, locations }
  })

  await t.test('Select current block reveals only intersecting folds and restores reversed selection on Back', async () => {
    const inner = 'function inner() {\n    return "🌿"\n  }'
    const outer = 'function outer() {\n  ' + inner + '\n  return inner()\n}'
    const text = outer + '\nfunction other() {\n  return 2\n}'
    await mount(text, 'nested.js', ++id, false, 4)
    await page.evaluate(() => {
      const line = n => view.state.doc.line(n)
      select([[line(2).from + 16, line(2).from + 11]])
      setFold(line(2).to, line(4).from)
      setFold(line(1).to, line(6).from)
      setFold(line(7).to, line(9).from)
    })
    const before = await snapshot()
    assert.equal(before.folds.length, 3)
    await selectBlock()
    const selected = await snapshot()
    assert.equal(selected.text, inner)
    assert.deepEqual(selected.folds, before.folds.slice(-1))
    assert.deepEqual(selected.source, before.source)
    assert.deepEqual(selected.changes, [])
    assert.equal(await page.evaluate(() => view.hasFocus), true)
    await run('back')
    assert.deepEqual((await snapshot()).selection, before.selection)
    await run('forward')
    assert.deepEqual((await snapshot()).selection, selected.selection)
  })

  await t.test('Select current block matches F8 ranges for same-line TS, decorated Python and attributed Rust when locked', async () => {
    for (const [path, prefix, block, suffix] of [
      ['pick.ts', 'function prior() {} ', 'export const pick = () => "🌿";', ' function next() {}'],
      ['pick.py', 'class Reader:\n    ', '@staticmethod\n    def pick():\n        return "🌿"', '\n    def next(): pass'],
      ['pick.rs', 'impl Reader {\n  ', '#[inline]\n  fn pick() {\n    work();\n  }', '\n  fn next() {}\n}'],
    ]) {
      const text = (prefix + block + suffix).replaceAll('\n', '\r\n')
      await mount(text, path, ++id, false, 2, true, false, undefined, undefined, true)
      const range = await page.evaluate(pos => {
        select([[pos, pos]])
        return contexts.at(-1).sourceRanges.find(item => item.kind === 'block')
      }, prefix.length + block.indexOf('pick'))
      await selectBlock()
      const selected = await snapshot()
      assert.equal(selected.text, block, path)
      assert.deepEqual(selected.selection.ranges, [{ anchor: range.from, head: range.to }])
      assert.deepEqual(selected.source, [text, 0, 0])
      assert.deepEqual(selected.changes, [])
    }
  })

  await t.test('Select current block uses unsaved source without Context and preserves undo through Outline', async () => {
    await mount('function pick() { return 1 }', 'pick.ts', ++id, false, 4)
    await page.evaluate(() => view.dispatch({ changes: { from: 25, to: 26, insert: '123' } }))
    await run('outline')
    await selectBlock()
    assert.equal((await snapshot()).text, 'function pick() { return 123 }')
    await run('undo')
    assert.deepEqual((await snapshot()).source, ['function pick() { return 1 }', 0, 1])
  })

  await t.test('Select current block leaves invalid, ambiguous, unsupported and multiple selections untouched', async () => {
    const text = 'function pick() { return 1 }'
    for (const [path, source, ranges] of [
      ['pick.ts', text, [[2, 2], [18, 18]]],
      ['pick.js', text + ' function next() {}', [[3, 34]]],
      ['pick.txt', text, [[3, 3]]],
      ['pick.py', 'def pick():\n    return (', [[4, 4]]],
      ['pick.rs', 'fn pick() { incomplete( }', [[4, 4]]],
      ['pick.ts', 'const outside = 1\n' + text, [[3, 3]]],
    ]) {
      await mount(source, path, ++id, false, 4)
      await page.evaluate(ranges => select(ranges), ranges)
      const before = await snapshot()
      await selectBlock()
      assert.deepEqual(await snapshot(), before, path)
    }
    await mount(text, 'stale.js', ++id, false, 4, true)
    await page.evaluate(() => view.dispatch({ changes: { from: 27, to: 28 } }))
    const before = await snapshot()
    await selectBlock()
    assert.deepEqual(await snapshot(), before)
  })
}
