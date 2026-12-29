import assert from 'node:assert/strict'

export async function revealBlockChecks(t, page, { mount, run }) {
  let id = 75500
  const reveal = () => run('revealCurrentBlock')
  const eligible = path => page.evaluate(path => canRevealCurrentBlock(view.state, path), path)
  const snapshot = () => page.evaluate(() => ({
    selection: view.state.selection.toJSON(), folds: foldOffsets(), source: sourceState(), changes, locations,
    level: view.dom.closest('.glimpse-editor').dataset.readingLevel,
  }))

  await t.test('Reveal current block keeps Preview gaps outside the block, reversed selection and unsaved undo through Outline', async () => {
    const body = ['  const n = 1', '  const t = 2', '  if (!n) return 0', '  const u = 3',
      '  log(t)', '  log(u)', '  return n', '}']
    const text = ['function first() {', ...body, 'function other() {', ...body].join('\r\n')
    await mount(text, 'sample.ts', ++id, false, 4)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: view.state.doc.line(2).to, insert: '0' } })
      select([[14, 9]])
    })
    await run('preview')
    const before = await snapshot()
    const other = text.replaceAll('\r', '').indexOf('function other')
    const kept = before.folds.filter(([from]) => from >= other)
    assert.ok(kept.length && before.folds.length - kept.length >= 2)
    assert.equal(await eligible('sample.ts'), true)
    await run('outline')
    await reveal()
    assert.deepEqual(await snapshot(), { ...before, folds: kept })
    assert.equal(await page.evaluate(() => view.hasFocus), true)
    assert.equal(await eligible('sample.ts'), false)
    await reveal()
    assert.deepEqual(await snapshot(), { ...before, folds: kept })
    await run('undo')
    assert.deepEqual((await snapshot()).source, [text, 0, 1])
  })

  await t.test('Reveal current block opens folded methods in locked Summary readers without selecting source', async () => {
    for (const [path, lines] of [
      ['sample.py', ['class Reader:', '    @staticmethod', '    def read():', '        return "🌿"',
        '    def other(self):', '        return 2']],
      ['sample.rs', ['impl Reader {', '    #[inline]', '    fn read(&self) {', '        work();', '    }',
        '    fn other(&self) {', '        next();', '    }', '}']],
      ['sample.js', ['class Reader {', '  read() {', '    return "🌿"', '  }', '  other() {', '    return 2', '  }', '}']],
    ]) {
      const text = lines.join('\n')
      await mount(text, path, ++id, false, 2, true, false, undefined, undefined, true)
      await page.evaluate(pos => select([[pos, pos]]), text.indexOf('read('))
      const before = await snapshot()
      assert.equal(before.folds.length, 2, path)
      assert.ok(await eligible(path), path)
      await reveal()
      assert.deepEqual(await snapshot(), { ...before, folds: before.folds.slice(1) }, path)
      assert.ok(await page.evaluate(() => view.hasFocus && view.state.readOnly))
      assert.equal(await eligible(path), false)
    }
  })

  await t.test('Reveal current block opens containing and nested folds but preserves adjacent and sibling folds', async () => {
    const text = ['function outer() {', '  function inner() {', '    run()', '  }',
      '  function sibling() {', '    log()', '  }', '}', 'function last() {', '  next()', '}'].join('\n')
    await mount(text, 'nested.ts', ++id, false, 4)
    await page.evaluate(() => {
      const line = n => view.state.doc.line(n)
      select([[line(2).from + 12, line(2).from + 17]])
      for (const [a, b] of [[2, 4], [5, 7], [1, 8], [9, 11]]) setFold(line(a).to, line(b).from)
    })
    const before = await snapshot()
    assert.equal(before.folds.length, 4)
    assert.ok(await eligible('nested.ts'))
    await reveal()
    assert.deepEqual(await snapshot(), { ...before, folds: before.folds.slice(2) })
    assert.equal(await eligible('nested.ts'), false)
    await page.evaluate(() => select([[10, 10]]))
    assert.ok(await eligible('nested.ts'))
    await reveal()
    assert.deepEqual((await snapshot()).folds, before.folds.slice(-1))
  })

  await t.test('Reveal current block ignores folds that only touch the exact declaration boundaries', async () => {
    const text = 'function a() {} function b() { return 2 } function c() {}'
    await mount(text, 'edge.ts', ++id, false, 4)
    const from = text.indexOf('function b')
    const to = text.indexOf(' function c')
    await page.evaluate(([from, to]) => {
      select([[from + 10, from + 10]])
      setFold(0, from)
      setFold(to, view.state.doc.length)
    }, [from, to])
    const before = await snapshot()
    assert.equal(before.folds.length, 2)
    assert.equal(await eligible('edge.ts'), false)
    await page.evaluate(to => setFold(to - 11, to - 1), to)
    assert.ok(await eligible('edge.ts'))
    await reveal()
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('Reveal current block rejects partial, stale, unsupported and cross-block requests', async () => {
    const body = 'function first() { return 1 }\nfunction other() { return 2 }'
    for (const [path, source, pairs] of [
      ['a.ts', body, [[10, 10], [43, 43]]],
      ['a.ts', body, [[10, 43]]],
      ['a.js', body + '\nfunction broken(', [[10, 10]]],
      ['a.js', 'function busy() { ' + 'work();'.repeat(34) + ' }', [[10, 10]]],
      ['a.txt', body, [[10, 10]]],
    ]) {
      await mount(source, path, ++id, false, 2)
      await page.evaluate(pairs => select(pairs), pairs)
      const before = await snapshot()
      if (path !== 'a.txt') assert.ok(before.folds.length)
      assert.equal(await eligible(path), false)
      await reveal()
      assert.deepEqual(await snapshot(), before)
    }
    for (const edit of [true, false]) {
      await mount(body, 'stale.js', ++id, false, 2)
      const unchanged = await page.evaluate(edit => {
        const apply = revealCurrentBlock(view.state, 'stale.js')
        if (edit) view.dispatch({ changes: { from: view.state.doc.length, insert: '\nfunction broken(' } })
        else select([[43, 43]])
        const before = view.state
        apply(view)
        return view.state === before
      }, edit)
      assert.ok(unchanged)
      const before = await snapshot()
      await reveal()
      assert.deepEqual((await snapshot()).folds, edit ? before.folds : before.folds.slice(0, 1))
    }
  })
}
