import assert from 'node:assert/strict'

export async function rustMatchChecks(t, page, { open, current, mount, click }) {
  await t.test('Rust match cites folded patterns, results and wildcard separately in a Unicode method', async () => {
    const text = ['impl Reader {', '  fn pick(&self, clé: &str) -> u8 {', '    match clé {',
      '      "🌿" =>', '        leaf(),', '      "" => 2,', '      _ =>', '        0,', '    }', '  }', '}'].join('\r\n')
    await mount(text, 'lib.rs', 8591, false, 2, true)
    await page.evaluate(() => jump({ line: 2, requestId: 8591 }))
    const block = await current()
    assert.deepEqual(block.branchFlow, {
      form: 'match', subject: 'clé',
      guards: [
        { condition: '"🌿"', line: 4, exit: { kind: 'return', label: 'leaf()', line: 5 } },
        { condition: '""', line: 6, exit: { kind: 'return', label: '2', line: 6 } },
      ],
      fallback: { kind: 'return', label: '0', line: 8 },
    })
    assert.deepEqual(block.summary, { text: 'Matches clé against 2 literals and falls back to 0.', line: 3 })
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    assert.deepEqual((await current()).branchFlow, block.branchFlow)
  })

  await t.test('Rust match keeps long-line UTF-16 columns and distinct large integers', async () => {
    const row = '  match n { /* 🌿 1 => first(), _ => other ' + ' '.repeat(180) +
      '*/ 1 => first(), 2 => next(), 9007199254740992 => a, 9007199254740993 => b, _ => other }'
    const { branchFlow: flow } = await open('\r\n' + row + '\r\n')
    assert.equal(flow.guards.length, 4)
    assert.equal(flow.guards[0].column, row.lastIndexOf('1 => first'))
    assert.equal(flow.guards[0].exit.column, row.lastIndexOf('first()'))
    assert.equal(flow.fallback.column, row.lastIndexOf('other'))
  })

  await t.test('Rust match rejects non-tail, mixed, duplicate, guarded, indirect and partial forms', async () => {
    const valid = 'match n { 1 => a, _ => b }'
    for (const body of [
      valid + ';', 'let x = 0; ' + valid, 'return ' + valid, 'match get() { 1 => a, _ => b }',
      'match obj.n { 1 => a, _ => b }', ' '.repeat(4100) + valid,
      ...['', '_ => a', '1 => a', '_ => a, 1 => b', '1 => a, _ => b, _ => c', '1 => a, 01 => b, _ => c',
        '"x" => a, "x" => b, _ => c', '"x" => a, 1 => b, _ => c', '1 => a, 2 => a, 3 => a, 4 => a, 5 => a, _ => b',
        ...['1 if ready', 'x', 'Some(1)', '1 | 2', '1..4', '-1', '1u8', '0x1', 'true', 'b"x"', 'r"x"',
          '"a\\n"', '"' + 'x'.repeat(100) + '"', '#[cfg(test)] 1'].map(pattern => pattern + ' => a, _ => b'),
        ...['{ a }', 'return a', 'if x { a } else { b }', 'match x { _ => a }', 'get()?', 'm!()', '|| a',
          'x'.repeat(101)].map(value => '1 => a, _ => ' + value),
      ].map(arms => 'match n { ' + arms + ' }'),
    ]) {
      const block = await open(body)
      assert.equal(block.branchFlow, undefined, body.slice(0, 90))
      assert.equal(block.summary, undefined, body.slice(0, 90))
    }
    await mount('/// doc\n'.repeat(257) + 'fn pick() { ' + valid + ' }', 'lib.rs', 8592, false, 4, true)
    await page.evaluate(() => jump({ line: 258, requestId: 8592 }))
    const clipped = await current()
    assert.equal(clipped.rangesPartial, true)
    assert.equal(clipped.branchFlow, undefined)
    assert.equal(clipped.summary, undefined)
    const partial = await open(valid, 'fn pick(' + ' '.repeat(330) + ')')
    assert.ok(partial.partial)
    assert.equal(partial.branchFlow, undefined)
    assert.equal(partial.summary, undefined)
  })

  await t.test('Rust match clears stale evidence on unsupported and malformed edits and restores it on undo', async () => {
    const original = await open('match n { 1 => yes, _ => no }')
    assert.deepEqual(original.summary, { text: 'Matches n against 1 literal and falls back to no.', line: 1 })
    for (const insert of ['no?', 'bad(']) {
      const block = await page.evaluate(insert => {
        const from = view.state.doc.toString().indexOf('no')
        view.dispatch({ changes: { from, to: from + 2, insert } })
        return contexts.at(-1)
      }, insert)
      assert.equal(block?.branchFlow, undefined)
      assert.equal(block?.summary, undefined)
      await click('Undo')
      assert.deepEqual((await current()).branchFlow, original.branchFlow)
    }
  })
}
