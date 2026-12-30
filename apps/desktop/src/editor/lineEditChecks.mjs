import assert from 'node:assert/strict'

export async function lineEditChecks(t, page, { mount, selection, sample }) {
  let id = 9700
  const run = (action, requestId = ++id) => page.evaluate(command =>
    jump(undefined, false, command), { action, requestId })
  const selectRanges = ranges => page.evaluate(ranges => select(ranges), ranges)
  const source = () => page.evaluate(() => sourceState()[0])
  const folds = () => page.evaluate(() => foldCount())
  const positions = () => page.evaluate(() => view.state.selection.ranges.map(r => [r.anchor, r.head]))
  const focused = () => page.evaluate(() => view.hasFocus)
  const edits = ['toggleComment', 'moveLineUp', 'moveLineDown', 'copyLineUp', 'copyLineDown', 'indentMore', 'indentLess']

  await t.test('select next occurrence scrolls to distant visible and folded matches', async () => {
    const padding = 'const n = 0\n'.repeat(100)
    const text = 'const token = 1\n' + padding + 'use(token)\n' + padding +
      'function f() {\n  return token\n}\nfunction other() {\n  unrelated()\n}'
    const style = await page.addStyleTag({ content: '.glimpse-editor { height: 200px }' })
    try {
      await mount(text, 'scroll.ts', ++id, false, 2)
      await selectRanges([[6, 11]])
      assert.equal(await folds(), 2)
      for (const [index, offset] of [text.indexOf('token', 12), text.lastIndexOf('token')].entries()) {
        await run('selectNextOccurrence')
        assert.deepEqual((await positions()).at(-1), [offset, offset + 5])
        assert.equal(await folds(), 2 - index)
        await page.waitForFunction(offset => {
          const match = view.coordsAtPos(offset)
          const bounds = view.scrollDOM.getBoundingClientRect()
          return match && match.top >= bounds.top && match.bottom <= bounds.bottom && view.scrollDOM.scrollTop > 0
        }, offset)
      }
      assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
    } finally {
      await style.evaluate(node => node.remove())
    }
  })

  await t.test('palette line edits preserve CRLF, selection direction, focus and one-step undo', async () => {
    const original = 'a\r\n  bb\r\nc'
    const expected = {
      toggleComment: 'a\r\n  // bb\r\nc',
      moveLineUp: '  bb\r\na\r\nc',
      moveLineDown: 'a\r\nc\r\n  bb',
      copyLineUp: 'a\r\n  bb\r\n  bb\r\nc',
      copyLineDown: 'a\r\n  bb\r\n  bb\r\nc',
      indentMore: 'a\r\n    bb\r\nc',
      indentLess: 'a\r\nbb\r\nc',
    }
    for (const action of edits) {
      await mount(original, 'edit.ts', ++id, false, 4)
      await selectRanges([[6, 4]])
      await run(action)
      assert.equal(await source(), expected[action], action)
      assert.ok(await focused())
      const [[anchor, head]] = await positions()
      assert.ok(anchor > head, action)
      if (action === 'copyLineUp') assert.equal(head, 4)
      if (action === 'copyLineDown') assert.equal(head, 9)
      await run(action, id)
      assert.equal(await source(), expected[action])
      await run('undo')
      assert.equal(await source(), original)
      assert.deepEqual(await positions(), [[6, 4]])
      await run('redo')
      assert.equal(await source(), expected[action])
    }
  })

  await t.test('adjacent palette edits have independent undo and redo steps', async () => {
    const original = '  middle\nfirst\nlast'
    const moved = 'first\n  middle\nlast'
    const edited = 'first\nmiddle\nlast'
    await mount(original, 'move.ts', ++id, false, 4)
    await selectRanges([[0, 2]])
    await run('moveLineDown')
    await run('indentLess')
    assert.equal(await source(), edited)
    await run('undo')
    assert.equal(await source(), moved)
    assert.deepEqual(await positions(), [[6, 8]])
    await run('undo')
    assert.equal(await source(), original)
    await run('redo')
    assert.equal(await source(), moved)
    await run('redo')
    assert.equal(await source(), edited)
  })

  await t.test('palette uses language comments from Outline and keeps plain text actions available', async () => {
    for (const [path, text, prefix] of [
      ['a.py', 'def f(): pass', '# '], ['a.rs', 'fn f() {}', '// '], ['a.js', 'function f() {}', '// '],
    ]) {
      await mount(text, path, ++id, false, 1)
      await run('toggleComment')
      assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
      assert.ok(await focused())
      assert.equal(await source(), prefix + text)
      await run('toggleComment')
      assert.equal(await source(), text)
    }
    await mount('a\nb', 'a.txt', ++id)
    await run('toggleComment')
    assert.equal(await source(), 'a\nb')
    await run('moveLineDown')
    assert.equal(await source(), 'b\na')
  })

  await t.test('multiple line selections edit atomically and never lose a cursor at a file boundary', async () => {
    const text = 'a\nb\nc\nd\ne'
    await mount(text, 'multi.txt', ++id)
    await selectRanges([[2, 2], [6, 6]])
    await run('moveLineUp')
    assert.equal(await source(), 'b\na\nd\nc\ne')
    assert.deepEqual(await positions(), [[0, 0], [4, 4]])
    await run('moveLineUp')
    assert.deepEqual(await positions(), [[0, 0], [4, 4]])
    await run('undo')
    assert.equal(await source(), text)
    assert.deepEqual(await positions(), [[2, 2], [6, 6]])
    await run('indentMore')
    assert.equal(await source(), 'a\n  b\nc\n  d\ne')
    await run('indentLess')
    assert.equal(await source(), text)
  })

  await t.test('line edits reveal selected and neighboring folds for review without expanding unrelated blocks', async () => {
    const text = 'top();\r\n' + sample.repeat(3)
    await mount(text, 'fold.ts', ++id, false, 2)
    assert.equal(await folds(), 3)
    await run('moveLineDown')
    assert.equal(await source(), text)
    assert.equal(await folds(), 2)
    await page.locator('.glimpse-review').waitFor()
    await run('moveLineDown')
    assert.equal(await source(), sample.split('\r\n')[0] + '\r\ntop();\r\n' + text.split('\r\n').slice(2).join('\r\n'))
    await run('undo')
    assert.equal(await source(), text)
    await run('summary')
    await page.evaluate(() => {
      const line = n => view.state.doc.line(n)
      select([[line(2).from, line(8).to], [line(15).to, line(9).from]])
    })
    const before = await selection()
    await run('outline')
    await run('copyLineDown')
    assert.ok(await focused())
    assert.equal(await source(), text)
    assert.equal(await folds(), 1)
    assert.deepEqual(await selection(), before)
    await run('copyLineDown')
    assert.equal(await source(), 'top();\r\n' + sample.repeat(5))
    await run('undo')
    assert.equal(await source(), text)
    assert.deepEqual(await selection(), before)
  })

  await t.test('read-only rejects every edit but selects the next occurrence inside folded source', async () => {
    const text = 'const key = 1\nfunction f() {\n  return key\n}\nfunction g() {\n  other()\n}'
    await mount(text, 'find.ts', ++id, false, 2)
    await selectRanges([[7, 7]])
    await page.evaluate(() => lock(true))
    await run('outline')
    for (const action of edits) await run(action)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '1')
    assert.equal(await folds(), 2)
    await run('selectNextOccurrence')
    assert.deepEqual(await positions(), [[6, 9]])
    assert.ok(await focused())
    await run('selectNextOccurrence')
    const next = text.lastIndexOf('key')
    assert.deepEqual(await positions(), [[6, 9], [next, next + 3]])
    assert.equal(await folds(), 1)
    for (const action of edits) await run(action)
    assert.deepEqual(await page.evaluate(() => [sourceState(), changes]), [[text, 0, 0], []])
    await page.evaluate(() => lock(false))
    await page.keyboard.type('x')
    assert.equal(await source(), text.replaceAll('key', 'x'))
    await run('undo')
    assert.equal(await source(), text)
  })
}
