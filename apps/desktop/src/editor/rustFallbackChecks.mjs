import assert from 'node:assert/strict'

export async function rustFallbackChecks(t, page, { mountRust, current, open, omitted, click }) {
  await t.test('Rust folded fallback methods cite their own lines once and distinguish values from callbacks', async () => {
    const source = [
      'fn choose() {', '    let x = clé', '        .unwrap_or(1);', '    a.unwrap_or(1);',
      '    let y = data.value.unwrap_or_default();', '    return item', '        .unwrap_or_else(Config::new);', '}',
    ].join('\r\n')
    await mountRust(source, 2)
    const block = await current()
    assert.deepEqual(block.summary, { line: 3, text: 'Calls unwrap_or on clé with explicit value 1.' })
    assert.deepEqual(block.insights, [
      { kind: 'behavior', ...block.summary },
      { kind: 'behavior', line: 5, text: 'Calls unwrap_or_default() on data.value.' },
      { kind: 'behavior', line: 7, text: 'Calls unwrap_or_else on item with Config::new in callback position.' },
    ])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    await click('Source')
    assert.deepEqual((await current()).insights, block.insights)
  })

  await t.test('Rust fallback summaries describe syntax without asserting custom method behavior', async () => {
    for (const [expression, text] of [
      ['a.unwrap_or(1)', 'Calls unwrap_or on a with explicit value 1.'],
      ['x.unwrap_or(-1)', 'Calls unwrap_or on x with explicit value -1.'],
      ['item.unwrap_or(backup)', 'Calls unwrap_or on item with explicit value backup.'],
      ['item.unwrap_or("hidden")', 'Calls unwrap_or on item with a string literal.'],
      ['item.unwrap_or_else(make,)', 'Calls unwrap_or_else on item with make in callback position.'],
      ['value.unwrap_or_default()', 'Calls unwrap_or_default() on value.'],
    ]) {
      const block = await open('fn pick() {\n    ' + expression + '\n}')
      assert.deepEqual(block.summary, { line: 2, text })
      assert.deepEqual(block.insights, [{ kind: 'behavior', line: 2, text }])
    }
  })

  await t.test('Rust fallback summaries skip chains, nested scopes, ambiguous arguments and malformed calls', async () => {
    for (const body of [
      'value.unwrap_or()', 'value.unwrap_or_default(0)', 'value.unwrap_or_else()', 'value.unwrap_or_else(1)',
      'value.unwrap_or_else(make())', 'value.unwrap_or_else(|| make())', 'value.unwrap_or_else(a, b)',
      'value.unwrap_or(compute())', 'value.unwrap_or(1 + 2)', 'value.unwrap_or_else(make).finish()',
      'value.map(f).unwrap_or(0)', 'value.unwrap_or_default().unwrap_or(0)', 'items[i].unwrap_or(0)',
      'let f = || value.unwrap_or(3);', 'wrap!(a.unwrap_or_default());', 'fn inner() { x.unwrap_or(2); }',
      'let s = "x.unwrap_or(2)"; // x.unwrap_or_default()\n', 'unwrap_or(x, 1)',
      'x.unwrap_or(' + 'a'.repeat(49) + ')', 'a.unwrap_or(1);' + 'next();'.repeat(33),
    ]) omitted(await open('fn test() { ' + body + ' }'))
    await mountRust('fn bad() { x.unwrap_or(,); }')
    assert.equal(await current(), null)
  })

  await t.test('Rust fallback summaries refresh and clear on edits and follow undo', async () => {
    const before = await open('fn f() {\n    x.unwrap_or(value)\n}')
    const edit = insert => page.evaluate(insert => {
      const row = view.state.doc.line(2)
      view.dispatch({ changes: { from: row.from, to: row.to, insert } })
    }, insert)
    await edit('    x.unwrap_or_else(make)')
    assert.deepEqual((await current()).summary,
      { line: 2, text: 'Calls unwrap_or_else on x with make in callback position.' })
    await click('Undo')
    assert.deepEqual((await current()).summary, before.summary)
    await edit('    x.unwrap_or_else(make())')
    omitted(await current())
  })
}
