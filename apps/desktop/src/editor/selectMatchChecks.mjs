import assert from 'node:assert/strict'

export async function selectMatchChecks(t, page, { mount, run }) {
  let id = 58000
  const matches = () => run('selectBlockMatches')
  const select = ranges => page.evaluate(ranges => select(ranges), ranges)
  const snapshot = () => page.evaluate(() => ({
    selection: view.state.selection.toJSON(), source: sourceState(), folds: foldOffsets(), changes, locations,
  }))

  await t.test('Block matches preserve reversed primary, include string and comment literals and undo typing once', async () => {
    const token = '🌿.A+'
    const lines = ['function pick() {', '  // 🌿.A+ 🌿.a+', '  return "🌿.A+ 🌿.A+"', '} function other() { return "🌿.A+" }']
    const text = lines.join('\n')
    const disk = lines.join('\r\n')
    const offsets = [text.indexOf(token), text.indexOf(token, text.indexOf('return')), text.indexOf(token + '"')]
    const ranges = offsets.map((from, i) => i === 1
      ? { anchor: from + token.length, head: from } : { anchor: from, head: from + token.length })
    await mount(disk, 'pick.ts', ++id, false, 4)
    await select([[ranges[1].anchor, ranges[1].head]])
    const before = await snapshot()
    await matches()
    const result = await snapshot()
    assert.deepEqual(result.selection, { ranges, main: 1 })
    assert.deepEqual(result.source, before.source)
    assert.deepEqual(result.changes, [])
    await run('back')
    assert.deepEqual((await snapshot()).selection, before.selection)
    await run('forward')
    assert.deepEqual((await snapshot()).selection, result.selection)
    await page.keyboard.type('z')
    assert.deepEqual((await snapshot()).source, [disk.replace(token, 'z').replace(token, 'z').replace(token, 'z'), 1, 0])
    await run('undo')
    assert.deepEqual((await snapshot()).source, [disk, 0, 1])
  })

  await t.test('Locked block matches reveal only folds containing hits in Python and Rust', async () => {
    for (const [path, lines] of [
      ['pick.py', ['def pick(item):', '    work()', '    return item', 'def other(item):', '    return item']],
      ['pick.rs', ['fn pick(item: i32) {', '    work();', '    send(item);', '} fn other(item: i32) {', '    send(item); }']],
    ]) {
      const text = lines.join('\n')
      await mount(text, path, ++id, false, 4, false, false, undefined, undefined, true)
      await select([[text.indexOf('item'), text.indexOf('item') + 4]])
      const before = await page.evaluate(() => {
        for (const n of [2, 3, 5]) {
          const line = view.state.doc.line(n)
          setFold(line.from, line.to)
        }
        return foldOffsets()
      })
      assert.equal(before.length, 3)
      await matches()
      const result = await snapshot()
      assert.deepEqual(result.folds, [before[0], before[2]])
      assert.equal(result.selection.ranges.length, 2)
      assert.equal(result.selection.ranges[1].anchor, text.indexOf('item', text.indexOf('work')))
      assert.deepEqual(result.source, [text, 0, 0])
      assert.equal(await page.evaluate(() => view.hasFocus), true)
    }
  })

  await t.test('Block matches distinguish adjacent hits from overlaps and never truncate at 100', async () => {
    for (const [needle, content, expected] of [
      ['ab', 'abab', 2], ['a', 'a'.repeat(100), 100], ['a', 'a'.repeat(101), 0],
      ['aa', 'aaa aa', 0], ['aba', 'aba ababa', 0], ['AB', 'AB ab', 0],
    ]) {
      const prefix = 'function f() { /* '
      await mount(prefix + content + ' */ }', 'limit.js', ++id, false, 4)
      await select([[prefix.length, prefix.length + needle.length]])
      const before = await snapshot()
      assert.equal(await page.evaluate(() => !!selectBlockMatches(view.state, 'limit.js')), !!expected)
      await matches()
      if (expected) assert.equal((await snapshot()).selection.ranges.length, expected)
      else assert.deepEqual(await snapshot(), before)
    }
  })

  await t.test('Block matches reject invalid selections and stale document or selection snapshots', async () => {
    const source = 'function f() {\n  return "🌿🌿"\n} function g() { return "🌿" }'
    const start = source.indexOf('🌿')
    await mount(source, 'stale.js', ++id, false, 4)
    for (const ranges of [[[start, start]], [[start, start + 1]], [[2, start]], [[start, source.length - 1]],
      [[start, start + 2], [start + 2, start + 4]]]) {
      await select(ranges)
      const before = await snapshot()
      await matches()
      assert.deepEqual(await snapshot(), before)
    }
    for (const edit of [false, true]) {
      await select([[start, start + 2]])
      const result = await page.evaluate(edit => {
        const apply = selectBlockMatches(view.state, 'stale.js')
        if (edit) view.dispatch({ changes: { from: view.state.doc.length, insert: ' ' } })
        else select([[1, 1]])
        const before = view.state
        apply(view)
        return before === view.state
      }, edit)
      assert.ok(result)
    }
  })
}
