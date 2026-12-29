import assert from 'node:assert/strict'

export async function switchFlowChecks(t, page, { open, flow, click, jump }) {
  await t.test('Folded TS switch preserves literal spelling, case lines and independent exit lines', async () => {
    const source = ['function pick(état: unknown) {', '  switch (état) {', '    case',
      '      "🌿":', '      return leaf();', "    case 'x': throw new Error('x');", '    case 2.5: return;',
      '    case false: return 0', '    default:', '      throw unknown', '  }', '}'].join('\r\n')
    await open(source, 'pick.ts', 2)
    assert.deepEqual(await flow(), {
      form: 'switch', subject: 'état',
      guards: [
        { condition: '"🌿"', line: 3, column: 4, exit: { kind: 'return', label: 'return leaf();', line: 5, column: 6 } },
        { condition: "'x'", line: 6, column: 4, exit: { kind: 'throw', label: "throw new Error('x');", line: 6, column: 14 } },
        { condition: '2.5', line: 7, column: 4, exit: { kind: 'return', label: 'return;', line: 7, column: 14 } },
        { condition: 'false', line: 8, column: 4, exit: { kind: 'return', label: 'return 0', line: 8, column: 16 } },
      ],
      fallback: { kind: 'throw', label: 'throw unknown', line: 10, column: 6 },
    })
    const block = await page.evaluate(() => contexts.at(-1))
    assert.deepEqual(block.summary, { line: 2, text: 'Compares état with 4 literals and throws if none match.' })
    assert.deepEqual(block.insights, [
      { kind: 'strength', line: 10, text: 'The default stops unmatched values from producing a normal return.' },
      { kind: 'tradeoff', line: 10, text: 'The exception propagates to the caller.' },
    ])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
  })

  await t.test('Async switch throws reject the promise and preserve independent case evidence', async () => {
    await open(['async function read(mode, raw) {', '  switch (mode) {',
      '    case 1: return JSON.parse(raw);', '    default: throw new Error("fixture")', '  }', '}'].join('\n'), 'read.js')
    const block = await page.evaluate(() => contexts.at(-1))
    assert.deepEqual(block.summary, { line: 2, text: 'Compares mode with 1 literal and throws if none match.' })
    assert.deepEqual(block.insights.filter(i => i.kind === 'tradeoff'), [
      { kind: 'tradeoff', line: 3, text: 'Malformed input can make JSON.parse throw a SyntaxError.' },
      { kind: 'tradeoff', line: 4, text: 'The throw rejects the returned promise.' },
    ])
  })

  await t.test('JS switch arrows and methods distinguish literal types and ignore commented cases', async () => {
    await open(['const pick = x => { switch (x) { /* case 1: break */ case null: return 0; default: return x } }',
      'class Reader {', '  read(key) { switch(key) { case "1": return a; case 1: return b; default: throw err } }', '}'].join('\n'), 'pick.js')
    assert.deepEqual(await flow(), {
      form: 'switch', subject: 'x',
      guards: [{ condition: 'null', line: 1, column: 53, exit: { kind: 'return', label: 'return 0;', line: 1, column: 64 } }],
      fallback: { kind: 'return', label: 'return x', line: 1, column: 83 },
    })
    await jump(3)
    assert.deepEqual((await flow()).guards.map(g => g.condition), ['"1"', '1'])
  })

  await t.test('Switch summaries keep literal payloads private and distinguish bare returns', async () => {
    for (const [fallback, outcome] of [
      ['return "fixture"', 'uses the default return'],
      ['return /* fixture */', 'returns without a value'],
      ['return lookup(key)', 'uses the default return'],
    ]) {
      await open('function pick(key) { switch (key) { case "fixture": return 1; default: ' + fallback + ' } }')
      assert.deepEqual(await page.evaluate(() => contexts.at(-1).summary),
        { text: 'Compares key with 1 literal and ' + outcome + ' if none match.', line: 1 })
    }
  })

  await t.test('Switch flow rejects fallthrough, duplicate values, complex tests, incomplete and excessive evidence', async () => {
    const wrap = cases => 'switch (x) { ' + cases + ' }'
    const valid = 'case 1: return 1; default: return 0;'
    for (const body of [
      ...['', 'default: return 1;', 'case 1: return 1;', 'case 0: ' + valid, 'case 0: break; ' + valid,
        'default: return 2; ' + valid, valid + 'case 2: return 2;', valid + 'default: throw err;',
        'case 1.0: throw err; ' + valid, "case 'a': return 1; case \"a\": return 2; default: return 0;",
        'case 0: run(); return x; ' + valid, 'case 0: { return x } ' + valid, 'case 0: if (ok) return x; ' + valid,
        'case 0: return x ? a : b; ' + valid, 'case 0: return list.map(x => x); ' + valid,
        'case 0: throw\nerr; ' + valid, 'case : return 1; ' + valid, 'case 1: return x; default:',
        ...['key', 'get()', 'obj.x', 'x++', 'x = 2', '1 + 1', '`a`', 'undefined', '/x/', '"\\x61"',
          '"' + 'a'.repeat(100) + '"'].map(test => 'case ' + test + ': return 3; ' + valid),
        ...['return x; break;', 'log(); return x;', 'return ' + 'a'.repeat(110)].map(exit => 'case 0: return 1; default: ' + exit),
        [1, 2, 3, 4, 5].map(n => 'case ' + n + ': return x;').join('') + 'default: throw err;',
      ].map(wrap),
      ...['x.y', 'get()', 'x++', '(x)', 'x, y', '🌿', 'x'.repeat(101)].map(test => 'switch (' + test + ') { ' + valid + ' }'),
      'log(); ' + wrap(valid), wrap(valid) + ' return 3;', ' '.repeat(4096) + wrap(valid),
    ]) {
      await open('function pick(x) { ' + body + ' }')
      const block = await page.evaluate(() => contexts.at(-1))
      assert.equal(block?.branchFlow, undefined, body.slice(0, 120))
      assert.equal(block?.summary, undefined, body.slice(0, 120))
      assert.deepEqual(block?.insights?.filter(i => i.kind !== 'behavior') ?? [], [], body.slice(0, 120))
    }
    await open('function pick(x) { ' + wrap(valid) + ' }\nfunction broken(')
    assert.equal(await flow(), undefined)
  })

  await t.test('Switch flow invalidates duplicate edits and restores original evidence through undo', async () => {
    await open('function f(x) { switch (x) {\n case 1: return a;\n case 2: return b;\n default: throw err;\n} }')
    const current = () => page.evaluate(() => contexts.at(-1))
    const original = await current()
    assert.ok(original.summary && original.insights)
    const before = await flow()
    assert.equal(before.form, 'switch')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('2:')
      view.dispatch({ changes: { from, to: from + 1, insert: '1' } })
    })
    assert.equal(await flow(), undefined)
    assert.equal((await current()).summary, undefined)
    assert.equal((await current()).insights, undefined)
    await click('Undo')
    assert.deepEqual((await current()).summary, original.summary)
    assert.deepEqual((await current()).insights, original.insights)
    assert.deepEqual(await flow(), before)
    await click('Redo')
    assert.equal(await flow(), undefined)
  })
}
