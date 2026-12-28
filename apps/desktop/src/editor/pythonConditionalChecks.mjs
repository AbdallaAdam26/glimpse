import assert from 'node:assert/strict'

export async function pythonConditionalChecks(t, page, { open, current, at, click }) {
  function flow(line, yes, test, no) {
    return {
      form: 'conditional',
      guards: [{ condition: test, line, exit: { kind: 'return', label: yes, line } }],
      fallback: { kind: 'return', label: no, line },
    }
  }

  await t.test('Python conditional keeps yes, test and fallback anchored inside a folded decorated method', async () => {
    await open(['class Box:', '    @classmethod', '    def read(cls, clé):', '        """Read 🌱."""',
      '        return cls.start( clé ) if not cls.ready else fallback()  # outside'].join('\r\n'), 'box.py', 2)
    const block = await at(2)
    assert.deepEqual(block.branchFlow, flow(5, 'cls.start( clé )', 'not cls.ready', 'fallback()'))
    assert.deepEqual(block.summary, {
      text: 'Returns cls.start( clé ) when cls.ready is falsy and fallback() otherwise.', line: 5,
    })
    assert.equal(block.insights, undefined)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    assert.deepEqual((await current()).branchFlow, block.branchFlow)
  })

  await t.test('Python single-line conditionals retain comparison operators and exact literal spelling', async () => {
    for (const [yes, test, no, predicate] of [
      ['start()', 'ready', 'fallback()', 'ready is truthy'],
      ['x', 'x is not None', '0', 'x is not None'],
      ['"été"', 'n >= 2', 'None', 'n >= 2'],
      ['True', '(not enabled)', 'False', 'enabled is falsy'],
      ['None', 'not (state.ready)', 'x', 'state.ready is falsy'],
    ]) {
      await open('def pick(): return (' + yes + ' if ' + test + ' else ' + no + ')')
      const block = await current()
      assert.deepEqual(block.branchFlow, flow(1, yes, test, no))
      assert.deepEqual(block.summary, { text: 'Returns ' + yes + ' when ' + predicate + ' and ' + no + ' otherwise.', line: 1 })
    }
  })

  await t.test('Python conditional excludes nested, malformed, side-effecting and multiline forms', async () => {
    for (const expr of [
      'a if x else b if y else c', '(a if y else b) if x else c', 'a if (x if y else z) else b',
      'fn(a if x else b)', 'a if check() else b', 'a if (x := check()) else b', 'a if x and y else b',
      'a if x < y < z else b', 'f(g()) if x else b', 'f(*args) if x else b', 'a if x else obj[key]',
      'a if x else', 'a if else b', 'a if x else b, c', 'a if x else ...', 'lambda: a if x else b',
      '(a if x\n        else b)', 'a if x else f"{run()}"', '"a. Guess" if x else b',
      'a if x else ' + 'b'.repeat(49),
    ]) {
      await open('def pick():\n    return ' + expr)
      const block = await current()
      assert.equal(block?.branchFlow, undefined, expr)
      assert.equal(block?.summary, undefined, expr)
    }
    await open('def pick(): return a if x else b', 'pick.pyi')
    assert.equal((await current()).branchFlow, undefined)
    assert.equal((await current()).summary, undefined)
  })

  await t.test('Python conditional edits invalidate snapshots and restore exact lines on undo', async () => {
    await open('def pick():\n    return left if ready else right')
    const initial = await current()
    assert.deepEqual(initial.branchFlow, flow(2, 'left', 'ready', 'right'))
    assert.equal(await page.evaluate(() => {
      const old = contexts.at(-1)
      const from = view.state.doc.toString().indexOf('ready')
      view.dispatch({ changes: [{ from: view.state.doc.line(2).from, insert: '\n' }, { from, insert: 'not ' }] })
      return explanationSource('flow.py', sourceState()[0], old)
    }), undefined)
    const changed = await current()
    assert.deepEqual(changed.branchFlow, flow(3, 'left', 'not ready', 'right'))
    assert.deepEqual(changed.summary, { text: 'Returns left when ready is falsy and right otherwise.', line: 3 })
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, initial.branchFlow)
    assert.deepEqual((await current()).summary, initial.summary)
  })
}
