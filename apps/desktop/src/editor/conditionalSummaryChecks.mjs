import assert from 'node:assert/strict'

export async function conditionalSummaryChecks(t, page, { open, summary, jump, click }) {
  const flow = () => page.evaluate(() => contexts.at(-1)?.branchFlow)

  await t.test('ternary flow preserves exact single-line branch expressions and excludes adjacent source', async () => {
    await open('function pick(ok) { return ok ? get( a,b ) : (fallback()); } function other() {}', 'pick.js')
    assert.deepEqual(await flow(), {
      form: 'conditional',
      guards: [{ condition: 'ok', line: 1, exit: { kind: 'return', label: 'get( a,b )', line: 1 } }],
      fallback: { kind: 'return', label: '(fallback())', line: 1 },
    })
  })

  await t.test('folded ternary flow uses test and operand lines independently of the return anchor', async () => {
    await open(['function pick(state: State) {', '  return (', '    (!state.ready)', '      ?',
      '        start(', '          state.id', '        )', '      : "café"', '  );', '}'].join('\r\n'), 'pick.ts', 2)
    const expected = {
      form: 'conditional',
      guards: [{ condition: '(!state.ready)', line: 3,
        exit: { kind: 'return', label: 'start(\n          state.id\n        )', line: 5 } }],
      fallback: { kind: 'return', label: '"café"', line: 8 },
    }
    assert.equal((await summary()).line, 2)
    assert.deepEqual(await flow(), expected)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    assert.deepEqual(await flow(), expected)
  })

  await t.test('conditional returns cite the return and concise arrows cite the condition through folds', async () => {
    await open([
      'function run(ready) {', '  return ready ? start() : fallback()', '}',
      'const label = state => (', '  !state.ready ? "waiting" : state.name', ')',
      'const choose = n => n >= 2 ? load(n) : null',
      'function select(flag) {', '  return (', '    flag ? lookup(1) : lookup(2)', '  )', '}',
    ].join('\r\n'), 'choices.js', 2)
    assert.deepEqual(await summary(), { line: 2, text: 'Returns start() when ready is truthy and fallback() otherwise.' })
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await jump(4)
    assert.deepEqual(await summary(), { line: 5, text: 'Returns "waiting" when state.ready is falsy and state.name otherwise.' })
    await jump(7)
    assert.deepEqual(await summary(), { line: 7, text: 'Returns load(n) when n >= 2 and null otherwise.' })
    await jump(8)
    assert.deepEqual(await summary(), { line: 9, text: 'Returns lookup(1) when flag is truthy and lookup(2) otherwise.' })
  })

  await t.test('TypeScript conditional summaries follow unsaved negation and line edits through undo', async () => {
    await open('const pick = (ok: boolean) =>\n  ok ? api.get() : false', 'choices.tsx')
    const initial = { line: 2, text: 'Returns api.get() when ok is truthy and false otherwise.' }
    assert.deepEqual(await summary(), initial)
    await page.evaluate(() => {
      const from = view.state.doc.line(2).from + 2
      view.dispatch({ changes: { from, insert: '\n  !' } })
    })
    assert.deepEqual(await summary(), { line: 3, text: 'Returns api.get() when ok is falsy and false otherwise.' })
    assert.deepEqual(await flow(), {
      form: 'conditional',
      guards: [{ condition: '!ok', line: 3, exit: { kind: 'return', label: 'api.get()', line: 3 } }],
      fallback: { kind: 'return', label: 'false', line: 3 },
    })
    await click('Undo')
    assert.deepEqual(await summary(), initial)
    assert.deepEqual(await flow(), {
      form: 'conditional',
      guards: [{ condition: 'ok', line: 2, exit: { kind: 'return', label: 'api.get()', line: 2 } }],
      fallback: { kind: 'return', label: 'false', line: 2 },
    })
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length - 5, to: view.state.doc.length } }))
    assert.equal(await flow(), undefined)
  })

  await t.test('conditional summaries omit nested, indirect, unsafe and incomplete expressions', async () => {
    for (const expression of [
      'ok ? a ? 1 : 2 : 3', 'ok ? a : (b ? c : d)', '(a ? b : c) ? 1 : 2',
      'check() ? a : b', '++n ? a : b', '(ok = false) ? a : b', '!check() ? a : b',
      'ok ? update(n++) : b', 'ok ? f(g()) : b', 'ok ? fn?.() : b', 'ok ? f(...xs) : b',
      'ok ? f(x, ,y) : b', 'ok ? new Item() : null', 'ok ? list[i] : b', 'ok ? a : {}', 'ok ? a :',
      'ok ? "yes. Always works" : "no"', 'ok ? a : delete obj.key', 'ok ? ++n : b',
      'f(ok ? a : b)', 'ok ? () => a : b', 'ok ? a + b : c',
      'x'.repeat(45) + ' ? ' + 'a'.repeat(45) + ' : ' + 'b'.repeat(45),
    ]) {
      await open('function choose() { return ' + expression + ' }')
      assert.equal(await summary(), undefined, expression)
      assert.equal(await flow(), undefined, expression)
    }
  })
}
